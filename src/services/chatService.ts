import type { User } from 'firebase/auth';
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type {
  ConversationMember,
  Message,
  MessageType,
  PublicProfile,
  ReactionKey,
  SignupRequest,
  UserAccount,
} from '../types';
import {
  LIMITS,
  generateUserCode,
  getDirectConversationId,
  normalizeUsername,
  truncate,
} from '../utils/helpers';

function isTransientNetworkError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'auth/network-request-failed' ||
    msg.includes('client is offline') ||
    msg.includes('network-request-failed') ||
    msg.includes('could not reach cloud firestore')
  );
}

async function withTransientRetry<T>(fn: () => Promise<T>, user?: User): Promise<T> {
  const delays = [600, 1400];
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt < delays.length && isTransientNetworkError(err)) {
        if (user) {
          await user.getIdToken(false).catch(() => {});
        }
        await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
        continue;
      }
      throw err;
    }
  }
}

export type EnsureProfilesResult =
  | { status: 'ready'; publicProfile: PublicProfile; account: UserAccount }
  | { status: 'pending_approval'; request: SignupRequest }
  | { status: 'rejected_approval'; request: SignupRequest };

export function isAdminEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === 'm9847178896@gmail.com';
}

export async function submitSignupRequest(
  user: User,
  preferredDisplayName?: string,
  preferredUsername?: string,
  authProvider: 'email' | 'google' = 'email',
): Promise<SignupRequest> {
  const uid = user.uid;
  const reqRef = doc(db, 'signupRequests', uid);

  try {
    const existingSnap = await withTransientRetry(() => getDoc(reqRef), user);
    if (existingSnap.exists()) {
      return existingSnap.data() as SignupRequest;
    }
  } catch {
    // Proceed to create if initial read fails cleanly
  }

  const displayName = truncate(
    preferredDisplayName?.trim() ||
      user.displayName?.trim() ||
      user.email?.split('@')[0] ||
      'TO SAY User',
    LIMITS.DISPLAY_NAME_MAX,
  );
  const username = normalizeUsername(
    preferredUsername?.trim() || user.email?.split('@')[0] || `user_${uid.slice(0, 6)}`,
  );
  const photoUrl = truncate(user.photoURL || '', LIMITS.URL_MAX);
  const email = truncate(user.email || '', 254);

  const payload = {
    uid,
    email,
    displayName,
    username,
    photoUrl,
    authProvider,
    status: 'pending' as const,
    reviewedBy: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(reqRef, payload);
    const createdSnap = await withTransientRetry(() => getDoc(reqRef), user);
    if (createdSnap.exists()) {
      return createdSnap.data() as SignupRequest;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `signupRequests/${uid}`);
  }

  return {
    uid,
    email,
    displayName,
    username,
    photoUrl,
    authProvider,
    status: 'pending',
    reviewedBy: '',
    createdAt: null,
    updatedAt: null,
  };
}

export async function approveSignupRequest(requestUid: string, adminEmail: string) {
  try {
    await updateDoc(doc(db, 'signupRequests', requestUid), {
      status: 'approved',
      reviewedBy: truncate(adminEmail || 'admin', 254),
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `signupRequests/${requestUid}`);
  }
}

export async function rejectSignupRequest(requestUid: string, adminEmail: string) {
  try {
    await updateDoc(doc(db, 'signupRequests', requestUid), {
      status: 'rejected',
      reviewedBy: truncate(adminEmail || 'admin', 254),
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `signupRequests/${requestUid}`);
  }
}

export async function ensureUserProfiles(
  user: User,
  preferredDisplayName?: string,
  preferredUsername?: string,
  isAdminHint = false,
): Promise<EnsureProfilesResult> {
  const uid = user.uid;
  const publicRef = doc(db, 'publicProfiles', uid);
  const accountRef = doc(db, 'users', uid);

  let existingPublic: PublicProfile | null = null;
  let existingAccount: UserAccount | null = null;

  try {
    const accSnap = await withTransientRetry(() => getDoc(accountRef), user);
    if (accSnap.exists()) {
      existingAccount = accSnap.data() as UserAccount;
      const pubSnap = await withTransientRetry(() => getDoc(publicRef), user);
      if (pubSnap.exists()) existingPublic = pubSnap.data() as PublicProfile;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  let approvedName = preferredDisplayName;
  let approvedUsername = preferredUsername;

  // Enforce admin approval before any new account can complete sign-up
  if (!existingAccount) {
    let callerIsAdmin = isAdminHint || isAdminEmail(user.email);
    if (!callerIsAdmin) {
      try {
        const adminSnap = await getDoc(doc(db, 'admins', uid));
        callerIsAdmin = adminSnap.exists();
      } catch {
        callerIsAdmin = false;
      }
    }

    if (!callerIsAdmin) {
      const reqRef = doc(db, 'signupRequests', uid);
      let reqData: SignupRequest | null = null;
      try {
        const reqSnap = await withTransientRetry(() => getDoc(reqRef), user);
        if (reqSnap.exists()) {
          reqData = reqSnap.data() as SignupRequest;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `signupRequests/${uid}`);
      }

      if (!reqData) {
        const authProvider: 'email' | 'google' = user.providerData.some(
          (p) => p.providerId === 'google.com',
        )
          ? 'google'
          : 'email';
        reqData = await submitSignupRequest(
          user,
          preferredDisplayName,
          preferredUsername,
          authProvider,
        );
      }

      if (reqData.status === 'pending') {
        return { status: 'pending_approval', request: reqData };
      }
      if (reqData.status === 'rejected') {
        return { status: 'rejected_approval', request: reqData };
      }

      approvedName = approvedName || reqData.displayName;
      approvedUsername = approvedUsername || reqData.username;
    }
  }

  const fallbackName = truncate(
    approvedName?.trim() || user.displayName?.trim() || user.email?.split('@')[0] || 'TO SAY User',
    LIMITS.DISPLAY_NAME_MAX,
  );
  const fallbackUsername = normalizeUsername(
    approvedUsername?.trim() || user.email?.split('@')[0] || `user_${uid.slice(0, 6)}`,
  );
  const photoUrl = truncate(user.photoURL || '', LIMITS.URL_MAX);

  if (!existingPublic) {
    const newPublic = {
      uid,
      userCode: generateUserCode(uid),
      username: fallbackUsername,
      displayName: fallbackName,
      photoUrl,
      bio: 'Available on TO SAY',
      isOnline: true,
      lastSeen: serverTimestamp(),
      showOnlineStatus: true,
      showReadReceipts: true,
      discoverable: true,
      website: '',
      followersCount: 0,
      followingCount: 0,
      postsCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(publicRef, newPublic);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `publicProfiles/${uid}`);
    }
  } else {
    try {
      await updateDoc(publicRef, {
        isOnline: existingPublic.showOnlineStatus,
        discoverable: true,
        lastSeen: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (typeof existingPublic.followersCount !== 'number') {
        await updateDoc(publicRef, {
          website: existingPublic.website || '',
          followersCount: 0,
          followingCount: 0,
          postsCount: 0,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${uid}`);
    }
  }

  if (!existingAccount) {
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const newAccount = {
      uid,
      email: truncate(user.email || '', 254),
      theme: prefersDark ? 'dark' : 'light',
      chatWallpaper: 'default',
      soundNotifications: true,
      desktopNotifications: false,
      messagePreviewNotifications: true,
      showOnlineStatus: true,
      showReadReceipts: true,
      allowGroupInvites: 'everyone',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(accountRef, newAccount);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
    }
  }

  try {
    const [freshPub, freshAcc] = await withTransientRetry(
      () => Promise.all([getDoc(publicRef), getDoc(accountRef)]),
      user,
    );
    return {
      status: 'ready',
      publicProfile: freshPub.data() as PublicProfile,
      account: freshAcc.data() as UserAccount,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

export async function updatePresence(uid: string, online: boolean, showOnlineStatus: boolean) {
  try {
    await updateDoc(doc(db, 'publicProfiles', uid), {
      isOnline: showOnlineStatus ? online : false,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Presence updates during unload may fail silently
  }
}

export async function updateProfileDetails(
  uid: string,
  updates: { displayName: string; username: string; bio: string; photoUrl: string; website?: string },
) {
  try {
    const payload: Record<string, unknown> = {
      displayName: truncate(updates.displayName.trim() || 'User', LIMITS.DISPLAY_NAME_MAX),
      username: normalizeUsername(updates.username),
      bio: truncate(updates.bio.trim(), LIMITS.BIO_MAX),
      photoUrl: truncate(updates.photoUrl.trim(), LIMITS.URL_MAX),
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.website === 'string') {
      payload.website = truncate(updates.website.trim(), 200);
    }
    await updateDoc(doc(db, 'publicProfiles', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${uid}`);
  }
}

export async function updateAccountPreferences(
  uid: string,
  updates: Partial<
    Pick<
      UserAccount,
      | 'theme'
      | 'chatWallpaper'
      | 'soundNotifications'
      | 'desktopNotifications'
      | 'messagePreviewNotifications'
      | 'showOnlineStatus'
      | 'showReadReceipts'
      | 'allowGroupInvites'
    >
  >,
) {
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
    if (
      typeof updates.showOnlineStatus === 'boolean' ||
      typeof updates.showReadReceipts === 'boolean'
    ) {
      const pubPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (typeof updates.showOnlineStatus === 'boolean') {
        pubPatch.showOnlineStatus = updates.showOnlineStatus;
        pubPatch.isOnline = updates.showOnlineStatus;
      }
      if (typeof updates.showReadReceipts === 'boolean') {
        pubPatch.showReadReceipts = updates.showReadReceipts;
      }
      await updateDoc(doc(db, 'publicProfiles', uid), pubPatch);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function getOrCreateDirectChat(
  me: PublicProfile,
  peer: PublicProfile,
): Promise<string> {
  const conversationId = getDirectConversationId(me.uid, peer.uid);
  const myChatRef = doc(db, 'users', me.uid, 'chats', conversationId);
  const myChatSnap = await getDoc(myChatRef);

  if (myChatSnap.exists()) {
    return conversationId;
  }

  const convRef = doc(db, 'conversations', conversationId);
  let convExists = false;
  try {
    const convSnap = await getDoc(convRef);
    convExists = convSnap.exists();
  } catch {
    convExists = false;
  }

  if (convExists) {
    try {
      await setDoc(myChatRef, {
        conversationId,
        type: 'direct',
        title: truncate(peer.displayName, LIMITS.GROUP_NAME_MAX),
        photoUrl: truncate(peer.photoUrl, LIMITS.URL_MAX),
        peerUid: peer.uid,
        lastMessageText: 'Conversation restored',
        lastMessageSenderId: me.uid,
        lastMessageAt: serverTimestamp(),
        unreadCount: 0,
        archived: false,
        muted: false,
        pinnedChat: false,
        updatedAt: serverTimestamp(),
      });
      return conversationId;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${me.uid}/chats/${conversationId}`);
    }
  }

  const batch = writeBatch(db);
  batch.set(convRef, {
    type: 'direct',
    name: '',
    description: '',
    photoUrl: '',
    announcement: '',
    announcementBy: '',
    createdBy: me.uid,
    memberCount: 2,
    lastMessageText: 'Started a conversation',
    lastMessageSenderId: me.uid,
    lastMessageAt: serverTimestamp(),
    pinnedMessageId: '',
    pinnedMessageText: '',
    pinnedBy: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'conversations', conversationId, 'members', me.uid), {
    uid: me.uid,
    role: 'admin',
    displayName: truncate(me.displayName, LIMITS.DISPLAY_NAME_MAX),
    username: normalizeUsername(me.username),
    photoUrl: truncate(me.photoUrl, LIMITS.URL_MAX),
    isTyping: false,
    typingAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'conversations', conversationId, 'members', peer.uid), {
    uid: peer.uid,
    role: 'member',
    displayName: truncate(peer.displayName, LIMITS.DISPLAY_NAME_MAX),
    username: normalizeUsername(peer.username),
    photoUrl: truncate(peer.photoUrl, LIMITS.URL_MAX),
    isTyping: false,
    typingAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
  });

  batch.set(myChatRef, {
    conversationId,
    type: 'direct',
    title: truncate(peer.displayName, LIMITS.GROUP_NAME_MAX),
    photoUrl: truncate(peer.photoUrl, LIMITS.URL_MAX),
    peerUid: peer.uid,
    lastMessageText: 'Started a conversation',
    lastMessageSenderId: me.uid,
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    archived: false,
    muted: false,
    pinnedChat: false,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', peer.uid, 'chats', conversationId), {
    conversationId,
    type: 'direct',
    title: truncate(me.displayName, LIMITS.GROUP_NAME_MAX),
    photoUrl: truncate(me.photoUrl, LIMITS.URL_MAX),
    peerUid: me.uid,
    lastMessageText: 'Started a conversation',
    lastMessageSenderId: me.uid,
    lastMessageAt: serverTimestamp(),
    unreadCount: 1,
    archived: false,
    muted: false,
    pinnedChat: false,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return conversationId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${conversationId}`);
  }
}

export async function createGroupChat(
  creator: PublicProfile,
  name: string,
  description: string,
  photoUrl: string,
  selectedMembers: PublicProfile[],
): Promise<string> {
  const convRef = doc(collection(db, 'conversations'));
  const conversationId = convRef.id;
  const cleanName = truncate(name.trim() || 'Untitled Group', LIMITS.GROUP_NAME_MAX);
  const cleanDesc = truncate(description.trim(), LIMITS.GROUP_DESC_MAX);
  const cleanPhoto = truncate(photoUrl.trim(), LIMITS.URL_MAX);

  const uniqueMembers = [
    creator,
    ...selectedMembers.filter((m) => m.uid !== creator.uid),
  ].slice(0, 50);

  const batch = writeBatch(db);
  const preview = `${creator.displayName} created the group`;

  batch.set(convRef, {
    type: 'group',
    name: cleanName,
    description: cleanDesc,
    photoUrl: cleanPhoto,
    announcement: '',
    announcementBy: '',
    createdBy: creator.uid,
    memberCount: uniqueMembers.length,
    lastMessageText: truncate(preview, LIMITS.PREVIEW_TEXT_MAX),
    lastMessageSenderId: creator.uid,
    lastMessageAt: serverTimestamp(),
    pinnedMessageId: '',
    pinnedMessageText: '',
    pinnedBy: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const member of uniqueMembers) {
    batch.set(doc(db, 'conversations', conversationId, 'members', member.uid), {
      uid: member.uid,
      role: member.uid === creator.uid ? 'admin' : 'member',
      displayName: truncate(member.displayName, LIMITS.DISPLAY_NAME_MAX),
      username: normalizeUsername(member.username),
      photoUrl: truncate(member.photoUrl, LIMITS.URL_MAX),
      isTyping: false,
      typingAt: serverTimestamp(),
      lastReadAt: serverTimestamp(),
      joinedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', member.uid, 'chats', conversationId), {
      conversationId,
      type: 'group',
      title: cleanName,
      photoUrl: cleanPhoto,
      peerUid: '',
      lastMessageText: truncate(preview, LIMITS.PREVIEW_TEXT_MAX),
      lastMessageSenderId: creator.uid,
      lastMessageAt: serverTimestamp(),
      unreadCount: member.uid === creator.uid ? 0 : 1,
      archived: false,
      muted: false,
      pinnedChat: false,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    await addDoc(collection(db, 'conversations', conversationId, 'messages'), {
      senderId: creator.uid,
      senderName: truncate(creator.displayName, LIMITS.DISPLAY_NAME_MAX),
      senderPhoto: truncate(creator.photoUrl, LIMITS.URL_MAX),
      type: 'system',
      text: preview,
      mediaUrl: '',
      mediaName: '',
      mediaSize: 0,
      mediaMime: '',
      durationSec: 0,
      replyToId: '',
      replyToText: '',
      replyToSender: '',
      forwardedFrom: '',
      edited: false,
      deleted: false,
      pinned: false,
      reactions: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return conversationId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${conversationId}`);
  }
}

export interface SendMessageInput {
  conversationId: string;
  sender: PublicProfile;
  memberUids: string[];
  type: MessageType;
  text: string;
  mediaUrl?: string;
  mediaName?: string;
  mediaSize?: number;
  mediaMime?: string;
  durationSec?: number;
  replyTo?: { id: string; text: string; senderName: string } | null;
  forwardedFrom?: string;
}

export async function sendMessage(input: SendMessageInput) {
  const {
    conversationId,
    sender,
    memberUids,
    type,
    text,
    mediaUrl = '',
    mediaName = '',
    mediaSize = 0,
    mediaMime = '',
    durationSec = 0,
    replyTo = null,
    forwardedFrom = '',
  } = input;

  const cleanText = truncate(text.trim(), LIMITS.MESSAGE_TEXT_MAX);
  const previewLabel =
    type === 'text' || type === 'system'
      ? cleanText
      : type === 'image'
        ? cleanText || 'Sent a photo'
        : type === 'video'
          ? cleanText || 'Sent a video'
          : type === 'voice'
            ? 'Sent a voice message'
            : type === 'audio'
              ? `Audio: ${mediaName || 'Track'}`
              : `File: ${mediaName || 'Attachment'}`;

  const cleanPreview = truncate(previewLabel, LIMITS.PREVIEW_TEXT_MAX);

  try {
    await addDoc(collection(db, 'conversations', conversationId, 'messages'), {
      senderId: sender.uid,
      senderName: truncate(sender.displayName, LIMITS.DISPLAY_NAME_MAX),
      senderPhoto: truncate(sender.photoUrl, LIMITS.URL_MAX),
      type,
      text: cleanText,
      mediaUrl: truncate(mediaUrl, LIMITS.URL_MAX),
      mediaName: truncate(mediaName, LIMITS.FILE_NAME_MAX),
      mediaSize: Math.max(0, Math.floor(mediaSize)),
      mediaMime: truncate(mediaMime, 128),
      durationSec: Math.max(0, Number(durationSec) || 0),
      replyToId: replyTo ? truncate(replyTo.id, 128) : '',
      replyToText: replyTo ? truncate(replyTo.text || 'Media attachment', LIMITS.REPLY_TEXT_MAX) : '',
      replyToSender: replyTo ? truncate(replyTo.senderName, LIMITS.DISPLAY_NAME_MAX) : '',
      forwardedFrom: truncate(forwardedFrom, LIMITS.DISPLAY_NAME_MAX),
      edited: false,
      deleted: false,
      pinned: false,
      reactions: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'conversations', conversationId), {
      lastMessageText: cleanPreview,
      lastMessageSenderId: sender.uid,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await Promise.allSettled(
      memberUids.map((uid) =>
        updateDoc(doc(db, 'users', uid, 'chats', conversationId), {
          lastMessageText: cleanPreview,
          lastMessageSenderId: sender.uid,
          lastMessageAt: serverTimestamp(),
          unreadCount: uid === sender.uid ? 0 : increment(1),
          updatedAt: serverTimestamp(),
        }),
      ),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${conversationId}/messages`);
  }
}

export async function editMessageText(conversationId: string, messageId: string, newText: string) {
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      text: truncate(newText.trim(), LIMITS.MESSAGE_TEXT_MAX),
      edited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}/messages/${messageId}`);
  }
}

export async function softDeleteMessage(conversationId: string, messageId: string) {
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      text: 'This message was deleted',
      deleted: true,
      mediaUrl: '',
      mediaName: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}/messages/${messageId}`);
  }
}

export async function toggleMessageReaction(
  conversationId: string,
  message: Message,
  uid: string,
  key: ReactionKey,
) {
  const current = { ...(message.reactions || {}) };
  const existingUsers = Array.isArray(current[key]) ? [...current[key]!] : [];
  const idx = existingUsers.indexOf(uid);
  if (idx >= 0) {
    existingUsers.splice(idx, 1);
  } else if (existingUsers.length < 50) {
    existingUsers.push(uid);
  }

  if (existingUsers.length === 0) {
    delete current[key];
  } else {
    current[key] = existingUsers;
  }

  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', message.id), {
      reactions: current,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}/messages/${message.id}`);
  }
}

export async function togglePinMessage(
  conversationId: string,
  message: Message,
  actorName: string,
) {
  const nextPinned = !message.pinned;
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', message.id), {
      pinned: nextPinned,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'conversations', conversationId), {
      pinnedMessageId: nextPinned ? message.id : '',
      pinnedMessageText: nextPinned
        ? truncate(message.text || message.mediaName || 'Pinned media', LIMITS.PREVIEW_TEXT_MAX)
        : '',
      pinnedBy: nextPinned ? truncate(actorName, LIMITS.DISPLAY_NAME_MAX) : '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export async function markConversationRead(uid: string, conversationId: string) {
  try {
    await Promise.allSettled([
      updateDoc(doc(db, 'users', uid, 'chats', conversationId), {
        unreadCount: 0,
        updatedAt: serverTimestamp(),
      }),
      updateDoc(doc(db, 'conversations', conversationId, 'members', uid), {
        lastReadAt: serverTimestamp(),
      }),
    ]);
  } catch {
    // Non-fatal read watermark update
  }
}

export async function setTypingStatus(uid: string, conversationId: string, isTyping: boolean) {
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'members', uid), {
      isTyping,
      typingAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient typing updates
  }
}

export async function updateUserChatFlags(
  uid: string,
  conversationId: string,
  patch: Partial<{ archived: boolean; muted: boolean; pinnedChat: boolean }>,
) {
  try {
    await updateDoc(doc(db, 'users', uid, 'chats', conversationId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/chats/${conversationId}`);
  }
}

export async function updateGroupDetails(
  conversationId: string,
  memberUids: string[],
  actorName: string,
  updates: { name?: string; description?: string; photoUrl?: string; announcement?: string },
) {
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof updates.name === 'string') {
    patch.name = truncate(updates.name.trim() || 'Group', LIMITS.GROUP_NAME_MAX);
  }
  if (typeof updates.description === 'string') {
    patch.description = truncate(updates.description.trim(), LIMITS.GROUP_DESC_MAX);
  }
  if (typeof updates.photoUrl === 'string') {
    patch.photoUrl = truncate(updates.photoUrl.trim(), LIMITS.URL_MAX);
  }
  if (typeof updates.announcement === 'string') {
    patch.announcement = truncate(updates.announcement.trim(), LIMITS.ANNOUNCEMENT_MAX);
    patch.announcementBy = updates.announcement.trim()
      ? truncate(actorName, LIMITS.DISPLAY_NAME_MAX)
      : '';
  }

  try {
    await updateDoc(doc(db, 'conversations', conversationId), patch);
    if (typeof updates.name === 'string' || typeof updates.photoUrl === 'string') {
      const chatPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (typeof updates.name === 'string') chatPatch.title = patch.name;
      if (typeof updates.photoUrl === 'string') chatPatch.photoUrl = patch.photoUrl;
      await Promise.allSettled(
        memberUids.map((uid) => updateDoc(doc(db, 'users', uid, 'chats', conversationId), chatPatch)),
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export async function addMemberToGroup(
  conversationId: string,
  groupTitle: string,
  groupPhoto: string,
  actor: PublicProfile,
  targetUser: PublicProfile,
  currentCount: number,
) {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'conversations', conversationId, 'members', targetUser.uid), {
      uid: targetUser.uid,
      role: 'member',
      displayName: truncate(targetUser.displayName, LIMITS.DISPLAY_NAME_MAX),
      username: normalizeUsername(targetUser.username),
      photoUrl: truncate(targetUser.photoUrl, LIMITS.URL_MAX),
      isTyping: false,
      typingAt: serverTimestamp(),
      lastReadAt: serverTimestamp(),
      joinedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', targetUser.uid, 'chats', conversationId), {
      conversationId,
      type: 'group',
      title: truncate(groupTitle, LIMITS.GROUP_NAME_MAX),
      photoUrl: truncate(groupPhoto, LIMITS.URL_MAX),
      peerUid: '',
      lastMessageText: `${actor.displayName} added ${targetUser.displayName}`,
      lastMessageSenderId: actor.uid,
      lastMessageAt: serverTimestamp(),
      unreadCount: 1,
      archived: false,
      muted: false,
      pinnedChat: false,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await updateDoc(doc(db, 'conversations', conversationId), {
      memberCount: Math.min(100, currentCount + 1),
      updatedAt: serverTimestamp(),
    });

    await sendMessage({
      conversationId,
      sender: actor,
      memberUids: [],
      type: 'system',
      text: `${actor.displayName} added ${targetUser.displayName} to the group`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${conversationId}/members`);
  }
}

export async function removeMemberFromGroup(
  conversationId: string,
  actor: PublicProfile,
  targetMember: ConversationMember,
  currentCount: number,
) {
  try {
    await deleteDoc(doc(db, 'conversations', conversationId, 'members', targetMember.uid));
    if (actor.uid === targetMember.uid) {
      await deleteDoc(doc(db, 'users', actor.uid, 'chats', conversationId));
    }
    await updateDoc(doc(db, 'conversations', conversationId), {
      memberCount: Math.max(1, currentCount - 1),
      updatedAt: serverTimestamp(),
    });
    if (actor.uid !== targetMember.uid) {
      await sendMessage({
        conversationId,
        sender: actor,
        memberUids: [],
        type: 'system',
        text: `${actor.displayName} removed ${targetMember.displayName}`,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `conversations/${conversationId}/members/${targetMember.uid}`);
  }
}

export async function toggleMemberAdminRole(
  conversationId: string,
  targetUid: string,
  nextRole: 'admin' | 'member',
) {
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'members', targetUid), {
      role: nextRole,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}/members/${targetUid}`);
  }
}

export async function addContact(ownerUid: string, profile: PublicProfile) {
  try {
    await setDoc(doc(db, 'users', ownerUid, 'contacts', profile.uid), {
      contactUid: profile.uid,
      displayName: truncate(profile.displayName, LIMITS.DISPLAY_NAME_MAX),
      username: normalizeUsername(profile.username),
      photoUrl: truncate(profile.photoUrl, LIMITS.URL_MAX),
      addedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${ownerUid}/contacts/${profile.uid}`);
  }
}

export async function removeContact(ownerUid: string, contactUid: string) {
  try {
    await deleteDoc(doc(db, 'users', ownerUid, 'contacts', contactUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${ownerUid}/contacts/${contactUid}`);
  }
}

export async function blockUser(ownerUid: string, target: PublicProfile, reason = 'Blocked by user') {
  try {
    await setDoc(doc(db, 'users', ownerUid, 'blocked', target.uid), {
      blockedUid: target.uid,
      displayName: truncate(target.displayName, LIMITS.DISPLAY_NAME_MAX),
      reason: truncate(reason, LIMITS.BIO_MAX),
      blockedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${ownerUid}/blocked/${target.uid}`);
  }
}

export async function unblockUser(ownerUid: string, blockedUid: string) {
  try {
    await deleteDoc(doc(db, 'users', ownerUid, 'blocked', blockedUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${ownerUid}/blocked/${blockedUid}`);
  }
}

export async function submitReport(
  reporterUid: string,
  reportedUid: string,
  conversationId: string,
  reason: string,
  details: string,
) {
  try {
    await addDoc(collection(db, 'reports'), {
      reporterUid,
      reportedUid,
      conversationId: truncate(conversationId, 128),
      reason: truncate(reason, LIMITS.REASON_MAX),
      details: truncate(details, LIMITS.REPORT_DETAILS_MAX),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'reports');
  }
}

export async function createStory(
  author: PublicProfile,
  payload: { type: 'text' | 'image'; text: string; mediaUrl: string; backgroundColor: string },
) {
  const expiresAt = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
  try {
    await addDoc(collection(db, 'stories'), {
      authorUid: author.uid,
      authorName: truncate(author.displayName, LIMITS.DISPLAY_NAME_MAX),
      authorPhoto: truncate(author.photoUrl, LIMITS.URL_MAX),
      visibility: 'public',
      type: payload.type,
      text: truncate(payload.text.trim(), LIMITS.STORY_TEXT_MAX),
      mediaUrl: truncate(payload.mediaUrl, LIMITS.URL_MAX),
      backgroundColor: truncate(payload.backgroundColor || 'from-teal-700 to-slate-900', 64),
      createdAt: serverTimestamp(),
      expiresAt,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'stories');
  }
}

export async function markStoryViewed(storyId: string, viewer: PublicProfile) {
  try {
    const viewRef = doc(db, 'stories', storyId, 'views', viewer.uid);
    const snap = await getDoc(viewRef);
    if (!snap.exists()) {
      await setDoc(viewRef, {
        viewerUid: viewer.uid,
        viewerName: truncate(viewer.displayName, LIMITS.DISPLAY_NAME_MAX),
        viewedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal story view tracking
  }
}

export async function deleteStory(storyId: string) {
  try {
    await deleteDoc(doc(db, 'stories', storyId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `stories/${storyId}`);
  }
}

export async function fetchAllDiscoverableUsers(): Promise<PublicProfile[]> {
  try {
    const q = query(
      collection(db, 'publicProfiles'),
      where('discoverable', '==', true),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PublicProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'publicProfiles');
  }
}

export async function createCallSession(
  caller: PublicProfile,
  callee: PublicProfile,
  callType: 'audio' | 'video',
  offerSdp: string,
): Promise<string> {
  try {
    const callRef = await addDoc(collection(db, 'calls'), {
      callerUid: caller.uid,
      callerName: truncate(caller.displayName, LIMITS.DISPLAY_NAME_MAX),
      callerPhoto: truncate(caller.photoUrl, LIMITS.URL_MAX),
      calleeUid: callee.uid,
      calleeName: truncate(callee.displayName, LIMITS.DISPLAY_NAME_MAX),
      calleePhoto: truncate(callee.photoUrl, LIMITS.URL_MAX),
      callType,
      status: 'ringing',
      offerSdp: truncate(offerSdp, 16000),
      answerSdp: '',
      durationSec: 0,
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return callRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'calls');
  }
}

export async function updateCallSession(
  callId: string,
  patch: Partial<{ status: 'accepted' | 'rejected' | 'ended' | 'missed'; answerSdp: string; durationSec: number }>,
) {
  try {
    await updateDoc(doc(db, 'calls', callId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `calls/${callId}`);
  }
}

export async function sendCallIceCandidate(
  callId: string,
  senderUid: string,
  candidate: RTCIceCandidateInit,
) {
  if (!candidate.candidate) return;
  try {
    await addDoc(collection(db, 'calls', callId, 'candidates'), {
      senderUid,
      candidate: truncate(candidate.candidate, 2000),
      sdpMid: truncate(candidate.sdpMid || '', 64),
      sdpMLineIndex: Math.max(0, Math.min(32, Number(candidate.sdpMLineIndex ?? 0))),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Ignore late ICE candidates after call end
  }
}
