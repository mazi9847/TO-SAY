import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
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
  NotificationItem,
  PublicProfile,
  SocialPost,
  SocialReel,
} from '../types';
import { LIMITS, normalizeUsername, truncate } from '../utils/helpers';

export function extractHashtags(text: string): string[] {
  const matches = text.match(/#[a-zA-Z0-9_]{1,40}/g) || [];
  const unique = new Set<string>();
  for (const tag of matches) {
    unique.add(tag.slice(1).toLowerCase());
    if (unique.size >= 20) break;
  }
  return Array.from(unique);
}

export function extractMentions(text: string): string[] {
  const matches = text.match(/@[a-zA-Z0-9_.]{2,32}/g) || [];
  const unique = new Set<string>();
  for (const m of matches) {
    unique.add(m.slice(1).toLowerCase());
    if (unique.size >= 20) break;
  }
  return Array.from(unique);
}

export async function sendSocialNotification(
  recipientUid: string,
  actor: PublicProfile,
  payload: {
    type: NotificationItem['type'];
    targetType: NotificationItem['targetType'];
    targetId: string;
    previewText: string;
    mediaThumb?: string;
  },
) {
  if (!recipientUid || recipientUid === actor.uid) return;
  try {
    await addDoc(collection(db, 'users', recipientUid, 'notifications'), {
      recipientUid,
      actorUid: actor.uid,
      actorName: truncate(actor.displayName, LIMITS.DISPLAY_NAME_MAX),
      actorUsername: normalizeUsername(actor.username),
      actorPhoto: truncate(actor.photoUrl, LIMITS.URL_MAX),
      type: payload.type,
      targetType: payload.targetType,
      targetId: truncate(payload.targetId, 128),
      previewText: truncate(payload.previewText, 240),
      mediaThumb: truncate(payload.mediaThumb || '', LIMITS.URL_MAX),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal notification delivery
  }
}

async function notifyMentionedUsers(
  captionOrText: string,
  actor: PublicProfile,
  targetType: 'post' | 'reel',
  targetId: string,
  mediaThumb: string,
  excludeUid?: string,
) {
  const mentions = extractMentions(captionOrText);
  if (mentions.length === 0) return;
  for (const uname of mentions.slice(0, 5)) {
    try {
      const q = query(
        collection(db, 'publicProfiles'),
        where('discoverable', '==', true),
        where('username', '==', uname),
        limit(1),
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const target = snap.docs[0].data() as PublicProfile;
        if (target.uid !== actor.uid && target.uid !== excludeUid) {
          await sendSocialNotification(target.uid, actor, {
            type: 'mention',
            targetType,
            targetId,
            previewText: `mentioned you: ${truncate(captionOrText, 120)}`,
            mediaThumb,
          });
        }
      }
    } catch {
      // Ignore mention lookup failures
    }
  }
}

export async function createSocialPost(
  author: PublicProfile,
  input: {
    mediaType: 'image' | 'video' | 'carousel';
    mediaUrls: string[];
    caption: string;
    location: string;
    hideLikes?: boolean;
    commentsDisabled?: boolean;
  },
): Promise<string> {
  const cleanCaption = truncate(input.caption.trim(), 2200);
  const cleanUrls = input.mediaUrls.filter(Boolean).slice(0, 10).map((u) => truncate(u, LIMITS.URL_MAX));
  if (cleanUrls.length === 0) {
    throw new Error('At least one photo or video is required.');
  }
  const hashtags = extractHashtags(cleanCaption);
  const mentions = extractMentions(cleanCaption);

  try {
    const postRef = doc(collection(db, 'posts'));
    const profSnap = await getDoc(doc(db, 'publicProfiles', author.uid));
    const currentPostsCount = (profSnap.data()?.postsCount as number | undefined) ?? 0;

    const batch = writeBatch(db);
    batch.set(postRef, {
      authorUid: author.uid,
      authorName: truncate(author.displayName, LIMITS.DISPLAY_NAME_MAX),
      authorUsername: normalizeUsername(author.username),
      authorPhoto: truncate(author.photoUrl, LIMITS.URL_MAX),
      mediaType: input.mediaType,
      mediaUrls: cleanUrls,
      caption: cleanCaption,
      location: truncate(input.location.trim(), 100),
      hashtags,
      mentions,
      likesCount: 0,
      commentsCount: 0,
      visibility: 'public',
      hideLikes: Boolean(input.hideLikes),
      commentsDisabled: Boolean(input.commentsDisabled),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'publicProfiles', author.uid), {
      postsCount: currentPostsCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    void notifyMentionedUsers(cleanCaption, author, 'post', postRef.id, cleanUrls[0]);
    return postRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'posts');
  }
}

export async function updateSocialPost(
  postId: string,
  updates: { caption?: string; location?: string; hideLikes?: boolean; commentsDisabled?: boolean },
) {
  try {
    const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof updates.caption === 'string') {
      const clean = truncate(updates.caption.trim(), 2200);
      patch.caption = clean;
      patch.hashtags = extractHashtags(clean);
      patch.mentions = extractMentions(clean);
    }
    if (typeof updates.location === 'string') {
      patch.location = truncate(updates.location.trim(), 100);
    }
    if (typeof updates.hideLikes === 'boolean') {
      patch.hideLikes = updates.hideLikes;
    }
    if (typeof updates.commentsDisabled === 'boolean') {
      patch.commentsDisabled = updates.commentsDisabled;
    }
    await updateDoc(doc(db, 'posts', postId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `posts/${postId}`);
  }
}

export async function deleteSocialPost(post: SocialPost) {
  try {
    const profSnap = await getDoc(doc(db, 'publicProfiles', post.authorUid));
    const currentPostsCount = (profSnap.data()?.postsCount as number | undefined) ?? 0;

    const batch = writeBatch(db);
    batch.delete(doc(db, 'posts', post.id));
    if (currentPostsCount > 0) {
      batch.update(doc(db, 'publicProfiles', post.authorUid), {
        postsCount: Math.max(0, currentPostsCount - 1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `posts/${post.id}`);
  }
}

export async function togglePostLike(post: SocialPost, actor: PublicProfile): Promise<boolean> {
  const postRef = doc(db, 'posts', post.id);
  const likeRef = doc(db, 'posts', post.id, 'likes', actor.uid);

  try {
    const [postSnap, likeSnap] = await Promise.all([getDoc(postRef), getDoc(likeRef)]);
    if (!postSnap.exists()) return false;
    const currentCount = (postSnap.data().likesCount as number) || 0;
    const alreadyLiked = likeSnap.exists();

    const batch = writeBatch(db);
    if (alreadyLiked) {
      batch.delete(likeRef);
      batch.update(postRef, {
        likesCount: Math.max(0, currentCount - 1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    } else {
      batch.set(likeRef, {
        uid: actor.uid,
        username: normalizeUsername(actor.username),
        displayName: truncate(actor.displayName, LIMITS.DISPLAY_NAME_MAX),
        photoUrl: truncate(actor.photoUrl, LIMITS.URL_MAX),
        createdAt: serverTimestamp(),
      });
      batch.update(postRef, {
        likesCount: currentCount + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      void sendSocialNotification(post.authorUid, actor, {
        type: 'like',
        targetType: 'post',
        targetId: post.id,
        previewText: post.caption ? `liked your post: "${truncate(post.caption, 80)}"` : 'liked your post',
        mediaThumb: post.mediaUrls[0] || '',
      });
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/likes/${actor.uid}`);
  }
}

export async function addPostComment(
  post: SocialPost,
  actor: PublicProfile,
  text: string,
  replyTo?: { id: string; username: string } | null,
) {
  const cleanText = truncate(text.trim(), 1000);
  if (!cleanText) return;

  const postRef = doc(db, 'posts', post.id);
  const commentRef = doc(collection(db, 'posts', post.id, 'comments'));

  try {
    const postSnap = await getDoc(postRef);
    if (!postSnap.exists()) return;
    const currentComments = (postSnap.data().commentsCount as number) || 0;

    const batch = writeBatch(db);
    batch.set(commentRef, {
      authorUid: actor.uid,
      authorName: truncate(actor.displayName, LIMITS.DISPLAY_NAME_MAX),
      authorUsername: normalizeUsername(actor.username),
      authorPhoto: truncate(actor.photoUrl, LIMITS.URL_MAX),
      text: cleanText,
      replyToId: replyTo ? truncate(replyTo.id, 128) : '',
      replyToUsername: replyTo ? normalizeUsername(replyTo.username) : '',
      createdAt: serverTimestamp(),
    });
    batch.update(postRef, {
      commentsCount: currentComments + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    void sendSocialNotification(post.authorUid, actor, {
      type: 'comment',
      targetType: 'post',
      targetId: post.id,
      previewText: `commented: "${truncate(cleanText, 100)}"`,
      mediaThumb: post.mediaUrls[0] || '',
    });
    void notifyMentionedUsers(cleanText, actor, 'post', post.id, post.mediaUrls[0] || '', post.authorUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `posts/${post.id}/comments`);
  }
}

export async function deletePostComment(postId: string, commentId: string) {
  const postRef = doc(db, 'posts', postId);
  const commentRef = doc(db, 'posts', postId, 'comments', commentId);

  try {
    const postSnap = await getDoc(postRef);
    if (!postSnap.exists()) return;
    const currentComments = (postSnap.data().commentsCount as number) || 0;

    const batch = writeBatch(db);
    batch.delete(commentRef);
    batch.update(postRef, {
      commentsCount: Math.max(0, currentComments - 1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `posts/${postId}/comments/${commentId}`);
  }
}

export async function createSocialReel(
  author: PublicProfile,
  input: {
    videoUrl: string;
    coverUrl?: string;
    audioName?: string;
    caption: string;
    durationSec?: number;
  },
): Promise<string> {
  const cleanCaption = truncate(input.caption.trim(), 2200);
  const cleanVideo = truncate(input.videoUrl.trim(), LIMITS.URL_MAX);
  if (!cleanVideo) {
    throw new Error('A video file is required for a Reel.');
  }

  try {
    const reelRef = doc(collection(db, 'reels'));
    const profSnap = await getDoc(doc(db, 'publicProfiles', author.uid));
    const currentPostsCount = (profSnap.data()?.postsCount as number | undefined) ?? 0;

    const batch = writeBatch(db);
    batch.set(reelRef, {
      authorUid: author.uid,
      authorName: truncate(author.displayName, LIMITS.DISPLAY_NAME_MAX),
      authorUsername: normalizeUsername(author.username),
      authorPhoto: truncate(author.photoUrl, LIMITS.URL_MAX),
      videoUrl: cleanVideo,
      coverUrl: truncate(input.coverUrl || '', LIMITS.URL_MAX),
      audioName: truncate(input.audioName?.trim() || `Original Audio · ${author.username}`, 120),
      caption: cleanCaption,
      hashtags: extractHashtags(cleanCaption),
      mentions: extractMentions(cleanCaption),
      durationSec: Math.max(0, Math.min(600, Number(input.durationSec) || 15)),
      likesCount: 0,
      commentsCount: 0,
      viewsCount: 0,
      visibility: 'public',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'publicProfiles', author.uid), {
      postsCount: currentPostsCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    void notifyMentionedUsers(cleanCaption, author, 'reel', reelRef.id, input.coverUrl || '');
    return reelRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'reels');
  }
}

export async function deleteSocialReel(reel: SocialReel) {
  try {
    const profSnap = await getDoc(doc(db, 'publicProfiles', reel.authorUid));
    const currentPostsCount = (profSnap.data()?.postsCount as number | undefined) ?? 0;
    const batch = writeBatch(db);
    batch.delete(doc(db, 'reels', reel.id));
    if (currentPostsCount > 0) {
      batch.update(doc(db, 'publicProfiles', reel.authorUid), {
        postsCount: Math.max(0, currentPostsCount - 1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `reels/${reel.id}`);
  }
}

export async function incrementReelView(reelId: string) {
  try {
    const reelRef = doc(db, 'reels', reelId);
    const snap = await getDoc(reelRef);
    if (!snap.exists()) return;
    const currentViews = (snap.data().viewsCount as number) || 0;
    await updateDoc(reelRef, { viewsCount: currentViews + 1 });
  } catch {
    // Non-fatal view metric
  }
}

export async function toggleReelLike(reel: SocialReel, actor: PublicProfile): Promise<boolean> {
  const reelRef = doc(db, 'reels', reel.id);
  const likeRef = doc(db, 'reels', reel.id, 'likes', actor.uid);

  try {
    const [reelSnap, likeSnap] = await Promise.all([getDoc(reelRef), getDoc(likeRef)]);
    if (!reelSnap.exists()) return false;
    const currentCount = (reelSnap.data().likesCount as number) || 0;
    const alreadyLiked = likeSnap.exists();

    const batch = writeBatch(db);
    if (alreadyLiked) {
      batch.delete(likeRef);
      batch.update(reelRef, {
        likesCount: Math.max(0, currentCount - 1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    } else {
      batch.set(likeRef, {
        uid: actor.uid,
        username: normalizeUsername(actor.username),
        displayName: truncate(actor.displayName, LIMITS.DISPLAY_NAME_MAX),
        photoUrl: truncate(actor.photoUrl, LIMITS.URL_MAX),
        createdAt: serverTimestamp(),
      });
      batch.update(reelRef, {
        likesCount: currentCount + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      void sendSocialNotification(reel.authorUid, actor, {
        type: 'like',
        targetType: 'reel',
        targetId: reel.id,
        previewText: reel.caption ? `liked your reel: "${truncate(reel.caption, 80)}"` : 'liked your reel',
        mediaThumb: reel.coverUrl || '',
      });
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `reels/${reel.id}/likes/${actor.uid}`);
  }
}

export async function addReelComment(
  reel: SocialReel,
  actor: PublicProfile,
  text: string,
  replyTo?: { id: string; username: string } | null,
) {
  const cleanText = truncate(text.trim(), 1000);
  if (!cleanText) return;

  const reelRef = doc(db, 'reels', reel.id);
  const commentRef = doc(collection(db, 'reels', reel.id, 'comments'));

  try {
    const reelSnap = await getDoc(reelRef);
    if (!reelSnap.exists()) return;
    const currentComments = (reelSnap.data().commentsCount as number) || 0;

    const batch = writeBatch(db);
    batch.set(commentRef, {
      authorUid: actor.uid,
      authorName: truncate(actor.displayName, LIMITS.DISPLAY_NAME_MAX),
      authorUsername: normalizeUsername(actor.username),
      authorPhoto: truncate(actor.photoUrl, LIMITS.URL_MAX),
      text: cleanText,
      replyToId: replyTo ? truncate(replyTo.id, 128) : '',
      replyToUsername: replyTo ? normalizeUsername(replyTo.username) : '',
      createdAt: serverTimestamp(),
    });
    batch.update(reelRef, {
      commentsCount: currentComments + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    void sendSocialNotification(reel.authorUid, actor, {
      type: 'comment',
      targetType: 'reel',
      targetId: reel.id,
      previewText: `commented on your reel: "${truncate(cleanText, 100)}"`,
      mediaThumb: reel.coverUrl || '',
    });
    void notifyMentionedUsers(cleanText, actor, 'reel', reel.id, reel.coverUrl || '', reel.authorUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reels/${reel.id}/comments`);
  }
}

export async function deleteReelComment(reelId: string, commentId: string) {
  const reelRef = doc(db, 'reels', reelId);
  const commentRef = doc(db, 'reels', reelId, 'comments', commentId);

  try {
    const reelSnap = await getDoc(reelRef);
    if (!reelSnap.exists()) return;
    const currentComments = (reelSnap.data().commentsCount as number) || 0;

    const batch = writeBatch(db);
    batch.delete(commentRef);
    batch.update(reelRef, {
      commentsCount: Math.max(0, currentComments - 1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `reels/${reelId}/comments/${commentId}`);
  }
}

export async function toggleSaveItem(
  uid: string,
  item: {
    itemId: string;
    itemType: 'post' | 'reel';
    mediaUrl: string;
    caption: string;
    authorUid: string;
    authorUsername: string;
  },
): Promise<boolean> {
  const savedRef = doc(db, 'users', uid, 'saved', item.itemId);
  try {
    const snap = await getDoc(savedRef);
    if (snap.exists()) {
      await deleteDoc(savedRef);
      return false;
    }
    await setDoc(savedRef, {
      itemId: item.itemId,
      itemType: item.itemType,
      mediaUrl: truncate(item.mediaUrl, LIMITS.URL_MAX),
      caption: truncate(item.caption, LIMITS.PREVIEW_TEXT_MAX),
      authorUid: item.authorUid,
      authorUsername: normalizeUsername(item.authorUsername),
      savedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/saved/${item.itemId}`);
  }
}

export async function followUser(me: PublicProfile, target: PublicProfile) {
  if (me.uid === target.uid) return;
  const followingRef = doc(db, 'users', me.uid, 'following', target.uid);
  const followerRef = doc(db, 'publicProfiles', target.uid, 'followers', me.uid);
  const myProfileRef = doc(db, 'publicProfiles', me.uid);
  const targetProfileRef = doc(db, 'publicProfiles', target.uid);

  try {
    const [existingFollow, mySnap, targetSnap] = await Promise.all([
      getDoc(followingRef),
      getDoc(myProfileRef),
      getDoc(targetProfileRef),
    ]);
    if (existingFollow.exists()) return;

    const myFollowing = (mySnap.data()?.followingCount as number | undefined) ?? 0;
    const targetFollowers = (targetSnap.data()?.followersCount as number | undefined) ?? 0;

    const batch = writeBatch(db);
    batch.set(followingRef, {
      targetUid: target.uid,
      displayName: truncate(target.displayName, LIMITS.DISPLAY_NAME_MAX),
      username: normalizeUsername(target.username),
      photoUrl: truncate(target.photoUrl, LIMITS.URL_MAX),
      followedAt: serverTimestamp(),
    });
    batch.set(followerRef, {
      followerUid: me.uid,
      displayName: truncate(me.displayName, LIMITS.DISPLAY_NAME_MAX),
      username: normalizeUsername(me.username),
      photoUrl: truncate(me.photoUrl, LIMITS.URL_MAX),
      followedAt: serverTimestamp(),
    });
    batch.update(myProfileRef, {
      followingCount: myFollowing + 1,
      updatedAt: serverTimestamp(),
    });
    batch.update(targetProfileRef, {
      followersCount: targetFollowers + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    void sendSocialNotification(target.uid, me, {
      type: 'follow',
      targetType: 'profile',
      targetId: me.uid,
      previewText: 'started following you',
      mediaThumb: me.photoUrl,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${me.uid}/following/${target.uid}`);
  }
}

export async function unfollowUser(me: PublicProfile, target: PublicProfile) {
  if (me.uid === target.uid) return;
  const followingRef = doc(db, 'users', me.uid, 'following', target.uid);
  const followerRef = doc(db, 'publicProfiles', target.uid, 'followers', me.uid);
  const myProfileRef = doc(db, 'publicProfiles', me.uid);
  const targetProfileRef = doc(db, 'publicProfiles', target.uid);

  try {
    const [existingFollow, mySnap, targetSnap] = await Promise.all([
      getDoc(followingRef),
      getDoc(myProfileRef),
      getDoc(targetProfileRef),
    ]);
    if (!existingFollow.exists()) return;

    const myFollowing = (mySnap.data()?.followingCount as number | undefined) ?? 0;
    const targetFollowers = (targetSnap.data()?.followersCount as number | undefined) ?? 0;

    const batch = writeBatch(db);
    batch.delete(followingRef);
    batch.delete(followerRef);
    batch.update(myProfileRef, {
      followingCount: Math.max(0, myFollowing - 1),
      updatedAt: serverTimestamp(),
    });
    batch.update(targetProfileRef, {
      followersCount: Math.max(0, targetFollowers - 1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${me.uid}/following/${target.uid}`);
  }
}

export async function markNotificationRead(uid: string, notificationId: string) {
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notificationId), { read: true });
  } catch {
    // Non-fatal
  }
}

export async function markAllNotificationsRead(uid: string, items: NotificationItem[]) {
  const unread = items.filter((n) => !n.read).slice(0, 50);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    unread.forEach((n) => {
      batch.update(doc(db, 'users', uid, 'notifications', n.id), { read: true });
    });
    await batch.commit();
  } catch {
    // Non-fatal
  }
}

// ==================== LIVE STREAMING SERVICES ====================

export async function createLiveStream(
  host: PublicProfile,
  title: string,
  topic: string,
  hasVideo: boolean,
  hasAudio: boolean,
): Promise<string> {
  try {
    const ref = await addDoc(collection(db, 'liveStreams'), {
      hostUid: host.uid,
      hostName: truncate(host.displayName, LIMITS.DISPLAY_NAME_MAX),
      hostUsername: normalizeUsername(host.username),
      hostPhoto: truncate(host.photoUrl, LIMITS.URL_MAX),
      title: truncate(title.trim() || `${host.displayName} Live`, 120),
      topic: truncate(topic.trim() || 'Live Broadcast', 64),
      status: 'live',
      viewerCount: 0,
      likesCount: 0,
      hasVideo,
      hasAudio,
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Notify followers that host is live
    try {
      const followersSnap = await getDocs(
        query(collection(db, 'publicProfiles', host.uid, 'followers'), limit(25)),
      );
      await Promise.allSettled(
        followersSnap.docs.map((d) =>
          sendSocialNotification(d.id, host, {
            type: 'live',
            targetType: 'live',
            targetId: ref.id,
            previewText: `started a live video: "${truncate(title.trim() || 'Live now', 80)}"`,
            mediaThumb: host.photoUrl,
          }),
        ),
      );
    } catch {
      // Ignore follower fanout errors
    }

    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'liveStreams');
  }
}

export async function updateLiveStreamHostState(
  streamId: string,
  patch: Partial<{ hasVideo: boolean; hasAudio: boolean; title: string }>,
) {
  try {
    await updateDoc(doc(db, 'liveStreams', streamId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient toggle failures
  }
}

export async function endLiveStream(streamId: string) {
  try {
    await updateDoc(doc(db, 'liveStreams', streamId), {
      status: 'ended',
      endedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `liveStreams/${streamId}`);
  }
}

export async function joinLiveStreamViewer(streamId: string, viewer: PublicProfile) {
  const streamRef = doc(db, 'liveStreams', streamId);
  const viewerRef = doc(db, 'liveStreams', streamId, 'viewers', viewer.uid);
  try {
    const [streamSnap, viewerSnap] = await Promise.all([getDoc(streamRef), getDoc(viewerRef)]);
    if (!streamSnap.exists() || streamSnap.data().status !== 'live') return;
    await setDoc(viewerRef, {
      uid: viewer.uid,
      displayName: truncate(viewer.displayName, LIMITS.DISPLAY_NAME_MAX),
      username: normalizeUsername(viewer.username),
      photoUrl: truncate(viewer.photoUrl, LIMITS.URL_MAX),
      joinedAt: serverTimestamp(),
    });
    if (!viewerSnap.exists()) {
      const count = (streamSnap.data().viewerCount as number) || 0;
      await updateDoc(streamRef, {
        viewerCount: count + 1,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal viewer join
  }
}

export async function leaveLiveStreamViewer(streamId: string, viewerUid: string) {
  const streamRef = doc(db, 'liveStreams', streamId);
  const viewerRef = doc(db, 'liveStreams', streamId, 'viewers', viewerUid);
  try {
    const [streamSnap, viewerSnap] = await Promise.all([getDoc(streamRef), getDoc(viewerRef)]);
    if (viewerSnap.exists()) {
      await deleteDoc(viewerRef);
      if (streamSnap.exists() && streamSnap.data().status === 'live') {
        const count = (streamSnap.data().viewerCount as number) || 0;
        await updateDoc(streamRef, {
          viewerCount: Math.max(0, count - 1),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch {
    // Non-fatal viewer leave
  }
}

export async function sendLiveComment(
  streamId: string,
  author: PublicProfile,
  text: string,
  isHeartBurst = false,
) {
  const cleanText = truncate(text.trim(), 400);
  if (!cleanText) return;
  try {
    await addDoc(collection(db, 'liveStreams', streamId, 'comments'), {
      authorUid: author.uid,
      authorName: truncate(author.displayName, LIMITS.DISPLAY_NAME_MAX),
      authorUsername: normalizeUsername(author.username),
      authorPhoto: truncate(author.photoUrl, LIMITS.URL_MAX),
      text: cleanText,
      isHeartBurst,
      createdAt: serverTimestamp(),
    });
    if (isHeartBurst) {
      const streamRef = doc(db, 'liveStreams', streamId);
      const snap = await getDoc(streamRef);
      if (snap.exists() && snap.data().status === 'live') {
        await updateDoc(streamRef, {
          likesCount: ((snap.data().likesCount as number) || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch {
    // Ignore transient comment errors
  }
}

export async function sendLiveHeartReaction(streamId: string) {
  try {
    const streamRef = doc(db, 'liveStreams', streamId);
    const snap = await getDoc(streamRef);
    if (snap.exists() && snap.data().status === 'live') {
      await updateDoc(streamRef, {
        likesCount: ((snap.data().likesCount as number) || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Ignore transient heart errors
  }
}

export async function upsertLivePeerOffer(
  streamId: string,
  viewerUid: string,
  hostUid: string,
  offerSdp: string,
) {
  try {
    await setDoc(doc(db, 'liveStreams', streamId, 'peers', viewerUid), {
      viewerUid,
      hostUid,
      offerSdp: truncate(offerSdp, 16000),
      answerSdp: '',
      status: 'offering',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient signaling errors
  }
}

export async function answerLivePeerOffer(
  streamId: string,
  viewerUid: string,
  answerSdp: string,
) {
  try {
    await updateDoc(doc(db, 'liveStreams', streamId, 'peers', viewerUid), {
      answerSdp: truncate(answerSdp, 16000),
      status: 'connected',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient signaling errors
  }
}

export async function sendLivePeerIce(
  streamId: string,
  peerUid: string,
  senderUid: string,
  candidate: RTCIceCandidateInit,
) {
  if (!candidate.candidate) return;
  try {
    await addDoc(collection(db, 'liveStreams', streamId, 'peers', peerUid, 'candidates'), {
      senderUid,
      candidate: truncate(candidate.candidate, 2000),
      sdpMid: truncate(candidate.sdpMid || '', 64),
      sdpMLineIndex: Math.max(0, Math.min(32, Number(candidate.sdpMLineIndex ?? 0))),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Ignore late ICE candidates
  }
}
