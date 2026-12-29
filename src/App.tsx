import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Bell,
  Clock,
  MessageSquare,
  Moon,
  Phone,
  Radio,
  RotateCcw,
  Sun,
  Users,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { CallOverlay } from './components/CallOverlay';
import { CallsView } from './components/CallsView';
import { ChatInfoDrawer } from './components/ChatInfoDrawer';
import { ChatSidebar } from './components/ChatSidebar';
import { ChatWindow } from './components/ChatWindow';
import {
  CreateSocialModal,
  type CreateStudioMode,
} from './components/CreateSocialModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExploreView } from './components/ExploreView';
import { FeedView } from './components/FeedView';
import { ForwardModal } from './components/ForwardModal';
import { ImageLightbox } from './components/ImageLightbox';
import { LiveView } from './components/LiveView';
import { NavigationRail } from './components/NavigationRail';
import { NewChatModal } from './components/NewChatModal';
import { NotificationsView } from './components/NotificationsView';
import { PostDetailModal } from './components/PostDetailModal';
import { ProfileView } from './components/ProfileView';
import { ReelsView } from './components/ReelsView';
import { SettingsView } from './components/SettingsView';
import { ShareToDmModal } from './components/ShareToDmModal';
import { AuthScreen } from './components/AuthScreen';
import { StoryViewerModal } from './components/StoryViewerModal';
import { WorkspaceBackdrop } from './components/WorkspaceBackdrop';
import { OperationType, auth, db, handleFirestoreError } from './firebase';
import {
  addMemberToGroup,
  approveSignupRequest,
  blockUser,
  createCallSession,
  createGroupChat,
  createStory,
  deleteStory,
  editMessageText,
  ensureUserProfiles,
  getOrCreateDirectChat,
  markConversationRead,
  markStoryViewed,
  rejectSignupRequest,
  removeMemberFromGroup,
  sendMessage,
  setTypingStatus,
  softDeleteMessage,
  submitReport,
  toggleMemberAdminRole,
  toggleMessageReaction,
  togglePinMessage,
  unblockUser,
  updateAccountPreferences,
  updateGroupDetails,
  updatePresence,
  updateProfileDetails,
  updateUserChatFlags,
} from './services/chatService';
import {
  addPostComment,
  createLiveStream,
  createSocialPost,
  createSocialReel,
  deletePostComment,
  deleteSocialPost,
  deleteSocialReel,
  followUser,
  markAllNotificationsRead,
  markNotificationRead,
  togglePostLike,
  toggleReelLike,
  toggleSaveItem,
  unfollowUser,
  updateSocialPost,
} from './services/socialService';
import {
  ADMIN_WORKSPACE_UID,
  decideWorkspaceSignup,
  dispatchWorkspaceAction,
  fetchWorkspaceState,
  getSavedWorkspaceUid,
  setSavedWorkspaceUid,
  type LoginAuthResponse,
  type WorkspaceSnapshot,
} from './services/workspaceClient';
import type {
  ActiveNavTab,
  BlockedEntry,
  CallSession,
  Conversation,
  ConversationMember,
  FollowingEntry,
  LiveStream,
  Message,
  NotificationItem,
  PublicProfile,
  SavedItem,
  SignupRequest,
  SocialPost,
  SocialReel,
  Story,
  ThemeMode,
  UserAccount,
  UserChatSummary,
} from './types';
import {
  playNotificationChime,
  triggerBrowserNotification,
} from './utils/helpers';

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('vesper_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    // Ignore storage access errors
  }
  return 'light';
}

function ChatWorkspace() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);

  // Direct Workspace Mode state (when logged into a workspace account)
  const [workspaceUid, setWorkspaceUid] = useState<string>(getSavedWorkspaceUid);
  const [workspaceSnap, setWorkspaceSnap] = useState<WorkspaceSnapshot | null>(null);

  // Admin Console session (exclusively entered via admin username + password login)
  const [adminSessionToken, setAdminSessionToken] = useState<string | null>(null);
  const [adminProfile, setAdminProfile] = useState<PublicProfile | null>(null);

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [signupGate, setSignupGate] = useState<{
    status: 'pending' | 'rejected';
    request: SignupRequest;
  } | null>(null);
  const [hydratingSession, setHydratingSession] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveNavTab>('feed');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [signupRequests, setSignupRequests] = useState<SignupRequest[]>([]);

  const [allUsers, setAllUsers] = useState<PublicProfile[]>([]);
  const [chats, setChats] = useState<UserChatSummary[]>([]);
  const [blockedList, setBlockedList] = useState<BlockedEntry[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [incomingCalls, setIncomingCalls] = useState<CallSession[]>([]);
  const [outgoingCalls, setOutgoingCalls] = useState<CallSession[]>([]);

  // Social Instagram states
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [reels, setReels] = useState<SocialReel[]>([]);
  const [liveStreams, setLiveStreams] = useState<LiveStream[]>([]);
  const [followingList, setFollowingList] = useState<FollowingEntry[]>([]);
  const [savedItems, setSavedItems] = useState<SavedItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [createModalMode, setCreateModalMode] = useState<CreateStudioMode | null>(null);
  const [detailPostId, setDetailPostId] = useState<string | null>(null);
  const [cloudDetailPostLiked, setCloudDetailPostLiked] = useState(false);
  const [shareItem, setShareItem] = useState<
    { type: 'post'; data: SocialPost } | { type: 'reel'; data: SocialReel } | null
  >(null);
  const [viewingStory, setViewingStory] = useState<Story | null>(null);
  const [viewingProfileUid, setViewingProfileUid] = useState<string | null>(null);
  const [activeHashtag, setActiveHashtag] = useState('');
  const [initialReelId, setInitialReelId] = useState<string | null>(null);
  const [activeLiveStream, setActiveLiveStream] = useState<LiveStream | null>(null);

  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [activeMembers, setActiveMembers] = useState<ConversationMember[]>([]);
  const [activeMessages, setActiveMessages] = useState<Message[]>([]);

  const [newChatModal, setNewChatModal] = useState<'direct' | 'group' | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<Message | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  const [activeCall, setActiveCall] = useState<CallSession | null>(null);
  const initialCallPcRef = useRef<RTCPeerConnection | null>(null);
  const initialCallStreamRef = useRef<MediaStream | null>(null);

  const [toast, setToast] = useState<{
    title: string;
    body: string;
    conversationId: string;
  } | null>(null);

  const prevUnreadByChatRef = useRef<Record<string, number>>({});
  const chatsInitializedRef = useRef(false);
  const lastMarkedReadConvRef = useRef<string | null>(null);

  const isCloudMode = Boolean(firebaseUser?.emailVerified);

  // Sync theme to document root
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('vesper_theme', theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  const applyWorkspaceSnapshot = useCallback((snap: WorkspaceSnapshot) => {
    setWorkspaceSnap(snap);
    if (snap.activeUid !== workspaceUid) {
      setWorkspaceUid(snap.activeUid);
      setSavedWorkspaceUid(snap.activeUid);
    }

    if (snap.activeSignupRequest && snap.activeSignupRequest.status !== 'approved' && !snap.activeProfile) {
      setProfile(null);
      setAccount(null);
      setSignupGate({
        status: snap.activeSignupRequest.status === 'rejected' ? 'rejected' : 'pending',
        request: snap.activeSignupRequest,
      });
    } else {
      setSignupGate(null);
      setProfile(snap.activeProfile);
      setAccount(snap.activeAccount);
      if (snap.activeAccount?.theme === 'dark' || snap.activeAccount?.theme === 'light') {
        setTheme(snap.activeAccount.theme);
      }
    }

    setAllUsers(snap.allUsers);
    setChats(snap.chats);
    setBlockedList(snap.blockedList);
    setStories(snap.stories);
    setPosts(snap.posts);
    setReels(snap.reels);
    setLiveStreams(snap.liveStreams);
    setFollowingList(snap.followingList);
    setSavedItems(snap.savedItems);
    setNotifications(snap.notifications);
    setSignupRequests(snap.signupRequests);
    setIncomingCalls(snap.calls.filter((c) => c.calleeUid === snap.activeUid));
    setOutgoingCalls(snap.calls.filter((c) => c.callerUid === snap.activeUid));
    setSessionError(null);
  }, [workspaceUid]);

  const refreshWorkspace = useCallback(
    async (targetUid?: string) => {
      const uid = targetUid ?? workspaceUid;
      if (!uid) {
        setWorkspaceSnap(null);
        setProfile(null);
        setAccount(null);
        setSignupGate(null);
        return;
      }
      setHydratingSession(true);
      try {
        const snap = await fetchWorkspaceState(uid);
        applyWorkspaceSnapshot(snap);
      } catch (err) {
        setSessionError(
          err instanceof Error ? err.message : 'Unable to connect to TO SAY workspace.',
        );
      } finally {
        setHydratingSession(false);
      }
    },
    [workspaceUid, applyWorkspaceSnapshot],
  );

  // Sync active conversation view when workspaceSnap or activeConversationId updates
  useEffect(() => {
    if (isCloudMode || !workspaceSnap) return;
    if (!activeConversationId) {
      setActiveConversation(null);
      setActiveMembers([]);
      setActiveMessages([]);
      lastMarkedReadConvRef.current = null;
      return;
    }
    setActiveConversation(workspaceSnap.conversations[activeConversationId] || null);
    setActiveMembers(workspaceSnap.membersByConv[activeConversationId] || []);
    setActiveMessages(workspaceSnap.messagesByConv[activeConversationId] || []);

    if (lastMarkedReadConvRef.current !== activeConversationId && workspaceSnap.activeProfile) {
      lastMarkedReadConvRef.current = activeConversationId;
      void dispatchWorkspaceAction(workspaceSnap.activeUid, 'markRead', {
        conversationId: activeConversationId,
      }).then(() => refreshWorkspace());
    }
  }, [isCloudMode, workspaceSnap, activeConversationId, refreshWorkspace]);

  const handleToggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (profile?.uid && account) {
      if (isCloudMode) {
        void updateAccountPreferences(profile.uid, { theme: next });
      } else {
        void dispatchWorkspaceAction(profile.uid, 'updateAccount', { theme: next }).then(() =>
          refreshWorkspace(),
        );
      }
    }
  };

  // Auth listener & profile hydration (Cloud Mode when already signed in; Workspace Mode otherwise)
  const hydrateCloudSession = async (user: User) => {
    if (!user.emailVerified) return;
    setHydratingSession(true);
    setSessionError(null);
    try {
      const result = await ensureUserProfiles(user);
      if (result.status === 'ready') {
        setSignupGate(null);
        setProfile(result.publicProfile);
        setAccount(result.account);
        if (result.account.theme === 'dark' || result.account.theme === 'light') {
          setTheme(result.account.theme);
        }
      } else if (result.status === 'pending_approval') {
        setProfile(null);
        setAccount(null);
        setSignupGate({ status: 'pending', request: result.request });
      } else {
        setProfile(null);
        setAccount(null);
        setSignupGate({ status: 'rejected', request: result.request });
      }
    } catch (err) {
      let readable = 'Unable to connect to TO SAY right now. Please check your internet connection and try again.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          if (parsed.error && !parsed.error.toLowerCase().includes('offline') && !parsed.error.toLowerCase().includes('network-request-failed')) {
            readable = parsed.error;
          }
        } catch {
          if (!err.message.toLowerCase().includes('offline')) {
            readable = err.message;
          }
        }
      }
      setSessionError(readable);
    } finally {
      setHydratingSession(false);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user && user.emailVerified) {
        void hydrateCloudSession(user);
        void getDoc(doc(db, 'admins', user.uid))
          .then((snap) => setHasAdminDoc(snap.exists()))
          .catch(() => setHasAdminDoc(false));
      } else {
        setHasAdminDoc(false);
        setActiveConversationId(null);
      }
    });
    return unsub;
  }, []);

  // Load and lightly sync Workspace Mode whenever signed into a workspace account
  useEffect(() => {
    if (!authReady || isCloudMode || adminSessionToken || !workspaceUid) return;
    void refreshWorkspace(workspaceUid);
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchWorkspaceState(workspaceUid)
          .then(applyWorkspaceSnapshot)
          .catch(() => {});
      }
    }, 4500);
    return () => window.clearInterval(timer);
  }, [authReady, isCloudMode, adminSessionToken, workspaceUid, refreshWorkspace, applyWorkspaceSnapshot]);

  // Live listener for Cloud Mode applicant waiting for admin Accept/Cancel
  useEffect(() => {
    if (!firebaseUser?.emailVerified || profile || !signupGate) return;
    const unsub = onSnapshot(
      doc(db, 'signupRequests', firebaseUser.uid),
      (snap) => {
        if (!snap.exists()) return;
        const req = snap.data() as SignupRequest;
        if (req.status === 'approved') {
          void hydrateCloudSession(firebaseUser);
        } else if (req.status === 'rejected') {
          setSignupGate({ status: 'rejected', request: req });
        } else {
          setSignupGate({ status: 'pending', request: req });
        }
      },
      () => {},
    );
    return unsub;
  }, [firebaseUser, profile, signupGate?.status]);

  // Automatically retry Cloud Mode session hydration if network connectivity returns
  useEffect(() => {
    if (!firebaseUser?.emailVerified || (profile && account) || signupGate) return;
    const handleOnline = () => {
      void hydrateCloudSession(firebaseUser);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [firebaseUser, profile, account, signupGate]);

  // Cloud Mode Admin real-time listener for incoming user sign-up requests when Admin Panel is open
  useEffect(() => {
    if (!authReady || !isCloudMode || !adminSessionToken) {
      return;
    }
    const isCloudAdmin = Boolean(
      firebaseUser?.email?.toLowerCase() === 'm9847178896@gmail.com' || hasAdminDoc,
    );
    if (!isCloudAdmin) return;
    const unsub = onSnapshot(
      query(collection(db, 'signupRequests'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setSignupRequests(snap.docs.map((d) => d.data() as SignupRequest));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'signupRequests'),
    );
    return unsub;
  }, [authReady, isCloudMode, adminSessionToken, firebaseUser?.email, hasAdminDoc]);

  // Cloud Mode Online presence lifecycle
  useEffect(() => {
    if (!isCloudMode || !profile?.uid) return;
    const uid = profile.uid;
    const showStatus = profile.showOnlineStatus;

    const handleVisible = () => {
      void updatePresence(uid, document.visibilityState === 'visible', showStatus);
    };
    const handleUnload = () => {
      void updatePresence(uid, false, showStatus);
    };

    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('pagehide', handleUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('pagehide', handleUnload);
    };
  }, [isCloudMode, profile?.uid, profile?.showOnlineStatus]);

  // Core Firestore real-time listeners (strictly gated on verified Cloud Mode)
  useEffect(() => {
    if (!authReady || !isCloudMode || !firebaseUser?.uid || !profile?.uid) return;
    const uid = firebaseUser.uid;

    const unsubProfile = onSnapshot(
      doc(db, 'publicProfiles', uid),
      (snap) => {
        if (snap.exists()) setProfile(snap.data() as PublicProfile);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `publicProfiles/${uid}`),
    );

    const unsubAccount = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) setAccount(snap.data() as UserAccount);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`),
    );

    const unsubUsers = onSnapshot(
      query(collection(db, 'publicProfiles'), where('discoverable', '==', true), limit(50)),
      (snap) => {
        setAllUsers(snap.docs.map((d) => d.data() as PublicProfile));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'publicProfiles'),
    );

    const unsubChats = onSnapshot(
      query(collection(db, 'users', uid, 'chats'), orderBy('lastMessageAt', 'desc'), limit(50)),
      (snap) => {
        setChats(snap.docs.map((d) => d.data() as UserChatSummary));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/chats`),
    );

    const unsubBlocked = onSnapshot(
      query(collection(db, 'users', uid, 'blocked'), limit(100)),
      (snap) => {
        setBlockedList(snap.docs.map((d) => d.data() as BlockedEntry));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/blocked`),
    );

    const unsubStories = onSnapshot(
      query(collection(db, 'stories'), where('visibility', '==', 'public'), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Story)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setStories(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'stories'),
    );

    const unsubIncomingCalls = onSnapshot(
      query(collection(db, 'calls'), where('calleeUid', '==', uid), limit(30)),
      (snap) => {
        setIncomingCalls(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CallSession));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'calls'),
    );

    const unsubOutgoingCalls = onSnapshot(
      query(collection(db, 'calls'), where('callerUid', '==', uid), limit(30)),
      (snap) => {
        setOutgoingCalls(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CallSession));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'calls'),
    );

    const unsubPosts = onSnapshot(
      query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(60)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as SocialPost)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setPosts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'posts'),
    );

    const unsubReels = onSnapshot(
      query(collection(db, 'reels'), where('visibility', '==', 'public'), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as SocialReel)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setReels(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reels'),
    );

    const unsubLive = onSnapshot(
      query(collection(db, 'liveStreams'), where('status', '==', 'live'), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as LiveStream)
          .sort((a, b) => (b.startedAt?.toMillis?.() ?? 0) - (a.startedAt?.toMillis?.() ?? 0));
        setLiveStreams(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'liveStreams'),
    );

    const unsubFollowing = onSnapshot(
      query(collection(db, 'users', uid, 'following'), limit(200)),
      (snap) => {
        setFollowingList(snap.docs.map((d) => d.data() as FollowingEntry));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/following`),
    );

    const unsubSaved = onSnapshot(
      query(collection(db, 'users', uid, 'saved'), limit(150)),
      (snap) => {
        setSavedItems(snap.docs.map((d) => d.data() as SavedItem));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/saved`),
    );

    const unsubNotifications = onSnapshot(
      query(
        collection(db, 'users', uid, 'notifications'),
        orderBy('createdAt', 'desc'),
        limit(60),
      ),
      (snap) => {
        setNotifications(
          snap.docs.map((d) => ({ id: d.id, ...d.data() }) as NotificationItem),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/notifications`),
    );

    return () => {
      unsubProfile();
      unsubAccount();
      unsubUsers();
      unsubChats();
      unsubBlocked();
      unsubStories();
      unsubIncomingCalls();
      unsubOutgoingCalls();
      unsubPosts();
      unsubReels();
      unsubLive();
      unsubFollowing();
      unsubSaved();
      unsubNotifications();
    };
  }, [authReady, isCloudMode, firebaseUser?.uid, profile?.uid]);

  // Live liked state for open PostDetailModal in Cloud Mode
  useEffect(() => {
    if (!isCloudMode || !detailPostId || !profile?.uid) {
      setCloudDetailPostLiked(false);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'posts', detailPostId, 'likes', profile.uid),
      (snap) => setCloudDetailPostLiked(snap.exists()),
      () => {},
    );
    return unsub;
  }, [isCloudMode, detailPostId, profile?.uid]);

  // Trigger sound + toast + browser push notifications on newly incremented unread chats
  useEffect(() => {
    if (!account || !profile) return;
    if (!chatsInitializedRef.current) {
      const map: Record<string, number> = {};
      chats.forEach((c) => {
        map[c.conversationId] = c.unreadCount;
      });
      prevUnreadByChatRef.current = map;
      if (chats.length > 0) chatsInitializedRef.current = true;
      return;
    }

    for (const chat of chats) {
      const prev = prevUnreadByChatRef.current[chat.conversationId] ?? 0;
      if (
        chat.unreadCount > prev &&
        chat.conversationId !== activeConversationId &&
        chat.lastMessageSenderId !== profile.uid &&
        !chat.muted
      ) {
        if (account.soundNotifications) playNotificationChime();
        const previewBody = account.messagePreviewNotifications
          ? chat.lastMessageText
          : 'New message received';
        setToast({
          title: chat.title,
          body: previewBody,
          conversationId: chat.conversationId,
        });
        if (account.desktopNotifications && document.hidden) {
          triggerBrowserNotification(chat.title, previewBody);
        }
      }
      prevUnreadByChatRef.current[chat.conversationId] = chat.unreadCount;
    }
  }, [chats, activeConversationId, account, profile]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const totalUnread = useMemo(
    () => chats.filter((c) => !c.archived).reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [chats],
  );

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const likedPostIds = useMemo(() => {
    if (isCloudMode || !workspaceSnap || !profile) return undefined;
    const set = new Set<string>();
    for (const [postId, uids] of Object.entries(workspaceSnap.postLikes)) {
      if (uids.includes(profile.uid)) set.add(postId);
    }
    return set;
  }, [isCloudMode, workspaceSnap, profile]);

  const likedReelIds = useMemo(() => {
    if (isCloudMode || !workspaceSnap || !profile) return undefined;
    const set = new Set<string>();
    for (const [reelId, uids] of Object.entries(workspaceSnap.reelLikes)) {
      if (uids.includes(profile.uid)) set.add(reelId);
    }
    return set;
  }, [isCloudMode, workspaceSnap, profile]);

  const handleAcceptSignup = async (req: SignupRequest) => {
    if (!adminSessionToken) return;
    if (isCloudMode && firebaseUser?.email) {
      await approveSignupRequest(req.uid, firebaseUser.email);
      return;
    }
    await decideWorkspaceSignup(adminSessionToken, req.uid, 'approved');
  };

  const handleCancelSignup = async (req: SignupRequest) => {
    if (!adminSessionToken) return;
    if (isCloudMode && firebaseUser?.email) {
      await rejectSignupRequest(req.uid, firebaseUser.email);
      return;
    }
    await decideWorkspaceSignup(adminSessionToken, req.uid, 'rejected');
  };

  useEffect(() => {
    const total = totalUnread + unreadNotifications;
    document.title = total > 0 ? `(${total}) TO SAY` : 'TO SAY — Social Media, Reels & Messaging';
  }, [totalUnread, unreadNotifications]);

  // Auto-open incoming ringing call
  useEffect(() => {
    if (activeCall) return;
    const ringing = incomingCalls.find((c) => c.status === 'ringing');
    if (ringing) {
      setActiveCall(ringing);
      if (account?.desktopNotifications && document.hidden) {
        triggerBrowserNotification(
          `Incoming ${ringing.callType} call`,
          `${ringing.callerName} is calling you`,
        );
      }
    }
  }, [incomingCalls, activeCall, account?.desktopNotifications]);

  // Active conversation listeners (Cloud Mode)
  useEffect(() => {
    if (!isCloudMode) return;
    if (!activeConversationId || !profile?.uid) {
      setActiveConversation(null);
      setActiveMembers([]);
      setActiveMessages([]);
      return;
    }

    void markConversationRead(profile.uid, activeConversationId);

    const unsubConv = onSnapshot(
      doc(db, 'conversations', activeConversationId),
      (snap) => {
        if (snap.exists()) {
          setActiveConversation({ id: snap.id, ...snap.data() } as Conversation);
        } else {
          setActiveConversation(null);
        }
      },
      (err) =>
        handleFirestoreError(err, OperationType.GET, `conversations/${activeConversationId}`),
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'conversations', activeConversationId, 'members'), limit(50)),
      (snap) => {
        setActiveMembers(snap.docs.map((d) => d.data() as ConversationMember));
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `conversations/${activeConversationId}/members`,
        ),
    );

    const unsubMessages = onSnapshot(
      query(
        collection(db, 'conversations', activeConversationId, 'messages'),
        orderBy('createdAt', 'asc'),
        limit(100),
      ),
      (snap) => {
        setActiveMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Message));
        void markConversationRead(profile.uid, activeConversationId);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `conversations/${activeConversationId}/messages`,
        ),
    );

    return () => {
      unsubConv();
      unsubMembers();
      unsubMessages();
    };
  }, [isCloudMode, activeConversationId, profile?.uid]);

  const profilesByUid = useMemo(() => {
    const map: Record<string, PublicProfile> = {};
    allUsers.forEach((u) => {
      map[u.uid] = u;
    });
    if (profile) map[profile.uid] = profile;
    return map;
  }, [allUsers, profile]);

  const blockedUids = useMemo(
    () => new Set(blockedList.map((b) => b.blockedUid)),
    [blockedList],
  );

  const followingSet = useMemo(
    () => new Set(followingList.map((f) => f.targetUid)),
    [followingList],
  );

  const savedIds = useMemo(
    () => new Set(savedItems.map((s) => s.itemId)),
    [savedItems],
  );

  const mergedCalls = useMemo(() => {
    const byId = new Map<string, CallSession>();
    [...incomingCalls, ...outgoingCalls].forEach((c) => byId.set(c.id, c));
    return Array.from(byId.values()).sort(
      (a, b) => (b.startedAt?.toMillis?.() ?? 0) - (a.startedAt?.toMillis?.() ?? 0),
    );
  }, [incomingCalls, outgoingCalls]);

  const runWs = async (action: string, payload: Record<string, unknown> = {}) => {
    const uid = profile?.uid || workspaceUid;
    const res = await dispatchWorkspaceAction(uid, action, payload);
    await refreshWorkspace(uid);
    return res;
  };

  const handleOpenProfile = (uidOrUsername: string) => {
    const clean = uidOrUsername.replace(/^@/, '').trim();
    if (!clean) return;
    if (profilesByUid[clean]) {
      setViewingProfileUid(clean);
      setActiveTab('profile');
      return;
    }
    const foundByUsername = allUsers.find(
      (u) => u.username.toLowerCase() === clean.toLowerCase(),
    );
    if (foundByUsername) {
      setViewingProfileUid(foundByUsername.uid);
      setActiveTab('profile');
    }
  };

  const handleSelectHashtag = (tag: string) => {
    setActiveHashtag(tag.replace(/^#/, '').toLowerCase());
    setActiveTab('explore');
  };

  const handleStartDirectChat = async (peer: PublicProfile) => {
    if (!profile) return;
    const cid = isCloudMode
      ? await getOrCreateDirectChat(profile, peer)
      : String((await runWs('getOrCreateDirectChat', { peerUid: peer.uid })).conversationId);
    setActiveTab('chats');
    setActiveConversationId(cid);
    setShowInfoDrawer(false);
  };

  const handleCreateGroup = async (
    name: string,
    description: string,
    photoUrl: string,
    members: PublicProfile[],
  ) => {
    if (!profile) return;
    const cid = isCloudMode
      ? await createGroupChat(profile, name, description, photoUrl, members)
      : String(
          (
            await runWs('createGroupChat', {
              name,
              description,
              photoUrl,
              memberUids: members.map((m) => m.uid),
            })
          ).conversationId,
        );
    setActiveTab('chats');
    setActiveConversationId(cid);
    setShowInfoDrawer(false);
  };

  const handleInitiateCall = async (peer: PublicProfile, callType: 'audio' | 'video') => {
    if (!profile || blockedUids.has(peer.uid)) return;
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    });
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === 'video',
      });
      stream.getTracks().forEach((t) => pc.addTrack(t, stream!));
    } catch {
      // Allow signaling even if device lacks camera/mic
    }

    const offer = await pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: callType === 'video',
    });
    await pc.setLocalDescription(offer);

    if (isCloudMode) {
      const callId = await createCallSession(profile, peer, callType, JSON.stringify(offer));
      initialCallPcRef.current = pc;
      initialCallStreamRef.current = stream;

      setActiveCall({
        id: callId,
        callerUid: profile.uid,
        callerName: profile.displayName,
        callerPhoto: profile.photoUrl,
        calleeUid: peer.uid,
        calleeName: peer.displayName,
        calleePhoto: peer.photoUrl,
        callType,
        status: 'ringing',
        offerSdp: JSON.stringify(offer),
        answerSdp: '',
        durationSec: 0,
        startedAt: null,
        updatedAt: null,
      });
      return;
    }

    const res = (await runWs('createCall', {
      peerUid: peer.uid,
      callType,
      offerSdp: JSON.stringify(offer),
    })) as { call: CallSession };
    initialCallPcRef.current = pc;
    initialCallStreamRef.current = stream;
    setActiveCall(res.call);
  };

  const handleSignOut = async () => {
    if (profile && isCloudMode) {
      await updatePresence(profile.uid, false, profile.showOnlineStatus);
    }
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    setSavedWorkspaceUid('');
    setWorkspaceUid('');
    setWorkspaceSnap(null);
    setProfile(null);
    setAccount(null);
    setSignupGate(null);
    setSessionError(null);
    setActiveConversationId(null);
    setViewingProfileUid(null);
  };

  const handleAdminLogin = (payload: Extract<LoginAuthResponse, { role: 'admin' }>) => {
    setSavedWorkspaceUid('');
    setWorkspaceUid('');
    setProfile(null);
    setAccount(null);
    setSignupGate(null);
    setSessionError(null);
    setAdminProfile(payload.profile);
    setAdminSessionToken(payload.token);
  };

  const handleAdminSignOut = () => {
    setAdminSessionToken(null);
    setAdminProfile(null);
    setLightboxImage(null);
  };

  const handleWorkspaceUserLogin = async (uid: string) => {
    setAdminSessionToken(null);
    setAdminProfile(null);
    setSavedWorkspaceUid(uid);
    setWorkspaceUid(uid);
    setActiveConversationId(null);
    setViewingProfileUid(null);
    setActiveTab('feed');
    await refreshWorkspace(uid);
  };

  const handleWorkspacePendingSignup = (
    uid: string,
    status: 'pending' | 'rejected',
    request: SignupRequest,
  ) => {
    setSavedWorkspaceUid(uid);
    setWorkspaceUid(uid);
    setProfile(null);
    setAccount(null);
    setSignupGate({ status, request });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 text-sm">
        Loading TO SAY...
      </div>
    );
  }

  // Dedicated Admin Panel view (entered exclusively via admin username & password login)
  if (adminSessionToken) {
    const resolvedAdminProfile: PublicProfile = adminProfile || {
      uid: ADMIN_WORKSPACE_UID,
      userCode: 'VSP-ADMIN1',
      username: 'admin',
      displayName: 'TO SAY Admin',
      photoUrl: '',
      bio: 'TO SAY workspace administrator',
      isOnline: true,
      lastSeen: null,
      showOnlineStatus: true,
      showReadReceipts: true,
      discoverable: true,
      createdAt: null,
      updatedAt: null,
    };
    return (
      <div className="h-screen w-screen overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <AdminPanel
          currentUser={resolvedAdminProfile}
          allPublicUsers={allUsers}
          initialSessionToken={adminSessionToken}
          onSessionTokenChange={setAdminSessionToken}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onSignOut={handleAdminSignOut}
          signupRequests={signupRequests}
          onAcceptSignup={handleAcceptSignup}
          onCancelSignup={handleCancelSignup}
          onPreviewImage={(url, title) => setLightboxImage({ url, title })}
        />
        {lightboxImage && (
          <ImageLightbox
            src={lightboxImage.url}
            title={lightboxImage.title}
            onClose={() => setLightboxImage(null)}
          />
        )}
      </div>
    );
  }

  if (!profile || !account) {
    if (signupGate) {
      const isRejected = signupGate.status === 'rejected';
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 shadow-sm space-y-5">
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                isRejected
                  ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
              }`}
            >
              {isRejected ? <XCircle className="w-6 h-6" /> : <Clock className="w-6 h-6" />}
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {isRejected ? 'Sign-up request cancelled' : 'Waiting for admin approval'}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {isRejected
                  ? 'Your sign-up request was declined by an administrator and cannot be completed.'
                  : 'Your registration request has been sent to the admin notifications queue. You will automatically enter TO SAY as soon as the admin accepts it.'}
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 p-3.5 text-xs space-y-1">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {signupGate.request.displayName}{' '}
                <span className="font-normal text-slate-500 dark:text-slate-400">
                  @{signupGate.request.username}
                </span>
              </p>
              <p className="text-slate-500 dark:text-slate-400 truncate">
                {signupGate.request.email || firebaseUser?.email || 'No email'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {!isRejected && (
                <button
                  type="button"
                  disabled={hydratingSession}
                  onClick={() =>
                    void (isCloudMode && firebaseUser
                      ? hydrateCloudSession(firebaseUser)
                      : refreshWorkspace(workspaceUid))
                  }
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-medium transition-colors"
                >
                  <RotateCcw className={`w-4 h-4 ${hydratingSession ? 'animate-spin' : ''}`} />
                  <span>{hydratingSession ? 'Checking...' : 'Check Status'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
              >
                Back to Login
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (sessionError && (isCloudMode || workspaceUid)) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <WifiOff className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Connection issue
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {sessionError}
              </p>
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={hydratingSession}
                onClick={() =>
                  void (isCloudMode && firebaseUser
                    ? hydrateCloudSession(firebaseUser)
                    : refreshWorkspace(workspaceUid))
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-medium transition-colors"
              >
                <RotateCcw className={`w-4 h-4 ${hydratingSession ? 'animate-spin' : ''}`} />
                <span>{hydratingSession ? 'Connecting...' : 'Retry Connection'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
              >
                Back to Login
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (hydratingSession && (isCloudMode || workspaceUid)) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 text-sm">
          Connecting to TO SAY...
        </div>
      );
    }

    return (
      <AuthScreen
        theme={theme}
        onAdminLogin={handleAdminLogin}
        onWorkspaceUserLogin={handleWorkspaceUserLogin}
        onWorkspacePendingSignup={handleWorkspacePendingSignup}
      />
    );
  }

  const activeChatSummary = chats.find((c) => c.conversationId === activeConversationId);
  const activePeerProfile =
    activeConversation?.type === 'direct'
      ? profilesByUid[
          activeMembers.find((m) => m.uid !== profile.uid)?.uid ||
            activeChatSummary?.peerUid ||
            ''
        ]
      : undefined;

  const isActivePeerBlocked = activePeerProfile
    ? blockedUids.has(activePeerProfile.uid)
    : false;

  const detailPost = detailPostId ? posts.find((p) => p.id === detailPostId) || null : null;
  const detailPostLiked = isCloudMode
    ? cloudDetailPostLiked
    : Boolean(detailPostId && likedPostIds?.has(detailPostId));
  const targetProfile =
    (viewingProfileUid && profilesByUid[viewingProfileUid]) || profile;

  const hideMobileBar = activeTab === 'chats' && Boolean(activeConversationId);
  const showMobileTopHeader =
    !hideMobileBar &&
    activeTab !== 'chats' &&
    activeTab !== 'reels' &&
    !(activeTab === 'live' && activeLiveStream);

  const syncedLiveStream = activeLiveStream
    ? liveStreams.find((s) => s.id === activeLiveStream.id) || activeLiveStream
    : null;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <NavigationRail
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'profile') setViewingProfileUid(profile.uid);
          if (tab !== 'live') setActiveLiveStream(null);
          setActiveTab(tab);
          if (tab !== 'chats') setShowInfoDrawer(false);
        }}
        onOpenCreate={() => setCreateModalMode('post')}
        totalUnread={totalUnread}
        unreadNotifications={unreadNotifications}
        activeLiveCount={liveStreams.length}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        profile={profile}
        onSignOut={() => void handleSignOut()}
        hideMobileBar={hideMobileBar}
      />

      {/* Compact Mobile Top Header on Social Tabs */}
      {showMobileTopHeader && (
        <header className="md:hidden h-14 shrink-0 px-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg border-b border-slate-200 dark:border-slate-800 flex items-center justify-between z-20">
          <button
            type="button"
            onClick={() => setActiveTab('feed')}
            className="flex items-center gap-2 font-semibold text-base tracking-tight"
          >
            <span className="w-7 h-7 rounded-lg bg-teal-600 text-white text-xs font-bold flex items-center justify-center">
              TS
            </span>
            <span>TO SAY</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              className="relative w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300"
              aria-label="Live streams"
            >
              <Radio className="w-5 h-5" />
              {liveStreams.length > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-600" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className="relative w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300"
              aria-label="Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-semibold flex items-center justify-center tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('chats')}
              className="relative w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300"
              aria-label="Messages"
            >
              <MessageSquare className="w-5 h-5" />
              {totalUnread > 0 && (
                <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-teal-600 text-white text-[9px] font-semibold flex items-center justify-center tabular-nums">
                  {totalUnread > 9 ? '9+' : totalUnread}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('calls')}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300"
              aria-label="Calls"
            >
              <Phone className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={handleToggleTheme}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
            </button>
          </div>
        </header>
      )}

      {activeTab === 'feed' && (
        <FeedView
          currentUser={profile}
          posts={posts}
          stories={stories}
          liveStreams={liveStreams}
          allUsers={allUsers}
          followingSet={followingSet}
          savedIds={savedIds}
          likedPostIds={likedPostIds}
          notifications={notifications}
          onOpenCreate={(mode) => setCreateModalMode(mode)}
          onOpenStory={(story) => setViewingStory(story)}
          onOpenLiveStream={(stream) => {
            setActiveLiveStream(stream);
            setActiveTab('live');
          }}
          onFollowUser={(u) =>
            isCloudMode ? followUser(profile, u) : runWs('followUser', { targetUid: u.uid }).then(() => {})
          }
          onUnfollowUser={(u) =>
            isCloudMode ? unfollowUser(profile, u) : runWs('unfollowUser', { targetUid: u.uid }).then(() => {})
          }
          onTogglePostLike={async (post) => {
            if (isCloudMode) await togglePostLike(post, profile);
            else await runWs('togglePostLike', { postId: post.id });
          }}
          onTogglePostSave={async (post) => {
            const payload = {
              itemId: post.id,
              itemType: 'post' as const,
              mediaUrl: post.mediaUrls[0] || '',
              caption: post.caption,
              authorUid: post.authorUid,
              authorUsername: post.authorUsername,
            };
            if (isCloudMode) await toggleSaveItem(profile.uid, payload);
            else await runWs('toggleSave', payload);
          }}
          onQuickComment={(post, text) =>
            isCloudMode
              ? addPostComment(post, profile, text)
              : runWs('addPostComment', { postId: post.id, text }).then(() => {})
          }
          onOpenPostDetail={(post) => setDetailPostId(post.id)}
          onSharePost={(post) => setShareItem({ type: 'post', data: post })}
          onDeletePost={(post) =>
            isCloudMode ? deleteSocialPost(post) : runWs('deletePost', { postId: post.id }).then(() => {})
          }
          onOpenProfile={handleOpenProfile}
          onSelectHashtag={handleSelectHashtag}
          onOpenNotifications={() => setActiveTab('notifications')}
          onOpenNotification={(item) => {
            if (!item.read) {
              if (isCloudMode) void markNotificationRead(profile.uid, item.id);
              else void runWs('markNotificationRead', { notificationId: item.id });
            }
            if (item.targetType === 'profile') {
              handleOpenProfile(item.actorUid);
            } else if (item.targetType === 'post') {
              setDetailPostId(item.targetId);
            } else if (item.targetType === 'reel') {
              setInitialReelId(item.targetId);
              setActiveTab('reels');
            } else if (item.targetType === 'live') {
              const found = liveStreams.find((s) => s.id === item.targetId);
              if (found) setActiveLiveStream(found);
              setActiveTab('live');
            }
          }}
        />
      )}

      {activeTab === 'explore' && (
        <ExploreView
          currentUser={profile}
          posts={posts}
          reels={reels}
          allUsers={allUsers}
          followingSet={followingSet}
          activeHashtag={activeHashtag}
          onSelectHashtag={handleSelectHashtag}
          onClearHashtag={() => setActiveHashtag('')}
          onOpenPostDetail={(post) => setDetailPostId(post.id)}
          onOpenReel={(reel) => {
            setInitialReelId(reel.id);
            setActiveTab('reels');
          }}
          onOpenProfile={handleOpenProfile}
          onFollowUser={(u) =>
            isCloudMode ? followUser(profile, u) : runWs('followUser', { targetUid: u.uid }).then(() => {})
          }
          onUnfollowUser={(u) =>
            isCloudMode ? unfollowUser(profile, u) : runWs('unfollowUser', { targetUid: u.uid }).then(() => {})
          }
        />
      )}

      {activeTab === 'reels' && (
        <ReelsView
          reels={reels}
          currentUser={profile}
          allUsers={allUsers}
          followingSet={followingSet}
          savedIds={savedIds}
          likedReelIds={likedReelIds}
          workspaceCommentsByReel={isCloudMode ? undefined : workspaceSnap?.reelComments}
          initialReelId={initialReelId}
          onCreateReel={() => setCreateModalMode('reel')}
          onToggleFollow={(u) =>
            isCloudMode ? followUser(profile, u) : runWs('followUser', { targetUid: u.uid }).then(() => {})
          }
          onToggleLike={async (reel) => {
            if (isCloudMode) await toggleReelLike(reel, profile);
            else await runWs('toggleReelLike', { reelId: reel.id });
          }}
          onToggleSave={async (reel) => {
            const payload = {
              itemId: reel.id,
              itemType: 'reel' as const,
              mediaUrl: reel.coverUrl || reel.videoUrl,
              caption: reel.caption,
              authorUid: reel.authorUid,
              authorUsername: reel.authorUsername,
            };
            if (isCloudMode) await toggleSaveItem(profile.uid, payload);
            else await runWs('toggleSave', payload);
          }}
          onAddReelComment={
            isCloudMode
              ? undefined
              : async (reel, text, replyTo) => {
                  await runWs('addReelComment', { reelId: reel.id, text, replyTo });
                }
          }
          onDeleteReelComment={
            isCloudMode
              ? undefined
              : async (reelId, commentId) => {
                  await runWs('deleteReelComment', { reelId, commentId });
                }
          }
          onIncrementReelView={
            isCloudMode
              ? undefined
              : async (reelId) => {
                  await runWs('incrementReelView', { reelId });
                }
          }
          onShareReel={(reel) => setShareItem({ type: 'reel', data: reel })}
          onDeleteReel={(reel) =>
            isCloudMode ? deleteSocialReel(reel) : runWs('deleteReel', { reelId: reel.id }).then(() => {})
          }
          onOpenProfile={handleOpenProfile}
          onSelectHashtag={handleSelectHashtag}
        />
      )}

      {activeTab === 'live' && (
        <LiveView
          liveStreams={liveStreams}
          activeStream={syncedLiveStream}
          currentUser={profile}
          workspaceCommentsByStream={isCloudMode ? undefined : workspaceSnap?.liveComments}
          onSendLiveComment={
            isCloudMode
              ? undefined
              : async (streamId, text) => {
                  await runWs('addLiveComment', { streamId, text });
                }
          }
          onSendLiveHeart={
            isCloudMode
              ? undefined
              : async (streamId) => {
                  await runWs('likeLiveStream', { streamId });
                }
          }
          onEndLiveStream={
            isCloudMode
              ? undefined
              : async (streamId) => {
                  await runWs('endLiveStream', { streamId });
                }
          }
          onSelectStream={(stream) => setActiveLiveStream(stream)}
          onOpenCreateLive={() => setCreateModalMode('live')}
          onOpenProfile={handleOpenProfile}
        />
      )}

      {activeTab === 'notifications' && (
        <NotificationsView
          notifications={notifications}
          unreadChats={chats.filter((c) => !c.archived && c.unreadCount > 0)}
          onMarkRead={(id) =>
            isCloudMode
              ? markNotificationRead(profile.uid, id)
              : runWs('markNotificationRead', { notificationId: id }).then(() => {})
          }
          onMarkAllRead={() =>
            isCloudMode
              ? markAllNotificationsRead(profile.uid, notifications)
              : runWs('markAllNotificationsRead').then(() => {})
          }
          onOpenProfile={handleOpenProfile}
          onOpenSettings={() => setActiveTab('settings')}
          onOpenChat={(cid) => {
            setActiveTab('chats');
            setActiveConversationId(cid);
          }}
          onOpenNotification={(item) => {
            if (item.targetType === 'profile') {
              handleOpenProfile(item.actorUid);
            } else if (item.targetType === 'post') {
              setDetailPostId(item.targetId);
            } else if (item.targetType === 'reel') {
              setInitialReelId(item.targetId);
              setActiveTab('reels');
            } else if (item.targetType === 'live') {
              const found = liveStreams.find((s) => s.id === item.targetId);
              if (found) {
                setActiveLiveStream(found);
              }
              setActiveTab('live');
            }
          }}
        />
      )}

      {activeTab === 'profile' && (
        <ProfileView
          targetProfile={targetProfile}
          currentUser={profile}
          posts={posts}
          reels={reels}
          savedItems={savedItems}
          allUsers={allUsers}
          followingSet={followingSet}
          blockedUids={blockedUids}
          workspaceFollowers={
            isCloudMode ? undefined : workspaceSnap?.followersByUid[targetProfile.uid] || []
          }
          workspaceFollowing={
            isCloudMode ? undefined : workspaceSnap?.followingByUid[targetProfile.uid] || []
          }
          onFollowUser={(u) =>
            isCloudMode ? followUser(profile, u) : runWs('followUser', { targetUid: u.uid }).then(() => {})
          }
          onUnfollowUser={(u) =>
            isCloudMode ? unfollowUser(profile, u) : runWs('unfollowUser', { targetUid: u.uid }).then(() => {})
          }
          onStartChat={handleStartDirectChat}
          onStartCall={(peer, callType) => void handleInitiateCall(peer, callType)}
          onBlockUser={(u) =>
            isCloudMode ? blockUser(profile.uid, u) : runWs('blockUser', { targetUid: u.uid }).then(() => {})
          }
          onUnblockUser={(uid) =>
            isCloudMode ? unblockUser(profile.uid, uid) : runWs('unblockUser', { targetUid: uid }).then(() => {})
          }
          onSaveOwnProfile={(updates) =>
            isCloudMode
              ? updateProfileDetails(profile.uid, updates)
              : runWs('updateProfile', updates).then(() => {})
          }
          onOpenCreate={(mode) => setCreateModalMode(mode)}
          onOpenPostDetail={(post) => setDetailPostId(post.id)}
          onOpenReel={(reel) => {
            setInitialReelId(reel.id);
            setActiveTab('reels');
          }}
          onOpenProfile={handleOpenProfile}
          onOpenSettings={() => setActiveTab('settings')}
          onSignOut={handleSignOut}
          onBackToOwnProfile={() => setViewingProfileUid(profile.uid)}
        />
      )}

      {activeTab === 'chats' && (
        <main className="flex-1 flex min-w-0 h-full overflow-hidden">
          <div
            className={`${
              activeConversationId ? 'hidden md:flex' : 'flex w-full md:w-auto'
            } h-full`}
          >
            <ChatSidebar
              chats={chats}
              profilesByUid={profilesByUid}
              activeConversationId={activeConversationId}
              onSelectChat={(cid) => {
                setActiveConversationId(cid);
                setShowInfoDrawer(false);
              }}
              onNewDirectChat={() => setNewChatModal('direct')}
              onNewGroupChat={() => setNewChatModal('group')}
              onToggleArchive={(c) => {
                if (isCloudMode) {
                  void updateUserChatFlags(profile.uid, c.conversationId, {
                    archived: !c.archived,
                  });
                } else {
                  void runWs('updateChatFlags', {
                    conversationId: c.conversationId,
                    archived: !c.archived,
                  });
                }
              }}
              onToggleMute={(c) => {
                if (isCloudMode) {
                  void updateUserChatFlags(profile.uid, c.conversationId, {
                    muted: !c.muted,
                  });
                } else {
                  void runWs('updateChatFlags', {
                    conversationId: c.conversationId,
                    muted: !c.muted,
                  });
                }
              }}
              onTogglePin={(c) => {
                if (isCloudMode) {
                  void updateUserChatFlags(profile.uid, c.conversationId, {
                    pinnedChat: !c.pinnedChat,
                  });
                } else {
                  void runWs('updateChatFlags', {
                    conversationId: c.conversationId,
                    pinnedChat: !c.pinnedChat,
                  });
                }
              }}
            />
          </div>

          {activeConversation && activeConversationId ? (
            <>
              <ChatWindow
                conversation={activeConversation}
                chatSummary={activeChatSummary}
                messages={activeMessages}
                members={activeMembers}
                currentUser={profile}
                peerProfile={activePeerProfile}
                wallpaperId={account.chatWallpaper}
                theme={theme}
                showReadReceipts={account.showReadReceipts}
                isPeerBlocked={isActivePeerBlocked}
                onBackMobile={() => {
                  setActiveConversationId(null);
                  setShowInfoDrawer(false);
                }}
                onToggleInfo={() => setShowInfoDrawer((v) => !v)}
                onChangeWallpaper={(wallpaperId) => {
                  if (isCloudMode) {
                    void updateAccountPreferences(profile.uid, { chatWallpaper: wallpaperId });
                  } else {
                    void runWs('updateAccount', { chatWallpaper: wallpaperId });
                  }
                }}
                onStartCall={(callType) => {
                  if (activePeerProfile) void handleInitiateCall(activePeerProfile, callType);
                }}
                onSendMessage={async (payload) => {
                  if (isCloudMode) {
                    await sendMessage({
                      conversationId: activeConversationId,
                      sender: profile,
                      memberUids: activeMembers.map((m) => m.uid),
                      ...payload,
                    });
                  } else {
                    await runWs('sendMessage', {
                      conversationId: activeConversationId,
                      ...payload,
                    });
                  }
                }}
                onEditMessage={(msgId, text) =>
                  isCloudMode
                    ? editMessageText(activeConversationId, msgId, text)
                    : runWs('editMessage', {
                        conversationId: activeConversationId,
                        messageId: msgId,
                        newText: text,
                      }).then(() => {})
                }
                onDeleteMessage={(msgId) =>
                  isCloudMode
                    ? softDeleteMessage(activeConversationId, msgId)
                    : runWs('deleteMessage', {
                        conversationId: activeConversationId,
                        messageId: msgId,
                      }).then(() => {})
                }
                onToggleReaction={(msg, key) =>
                  isCloudMode
                    ? toggleMessageReaction(activeConversationId, msg, profile.uid, key)
                    : runWs('toggleReaction', {
                        conversationId: activeConversationId,
                        messageId: msg.id,
                        key,
                      }).then(() => {})
                }
                onTogglePin={(msg) =>
                  isCloudMode
                    ? togglePinMessage(activeConversationId, msg, profile.displayName)
                    : runWs('togglePin', {
                        conversationId: activeConversationId,
                        messageId: msg.id,
                      }).then(() => {})
                }
                onForwardRequest={(msg) => setForwardingMsg(msg)}
                onTypingChange={(typing) => {
                  if (isCloudMode) {
                    void setTypingStatus(profile.uid, activeConversationId, typing);
                  }
                }}
                onPreviewImage={(url, title) => setLightboxImage({ url, title })}
                onUnblockPeer={
                  activePeerProfile
                    ? () =>
                        isCloudMode
                          ? unblockUser(profile.uid, activePeerProfile.uid)
                          : runWs('unblockUser', { targetUid: activePeerProfile.uid }).then(() => {})
                    : undefined
                }
              />

              {showInfoDrawer && (
                <ChatInfoDrawer
                  conversation={activeConversation}
                  chatSummary={activeChatSummary}
                  members={activeMembers}
                  messages={activeMessages}
                  currentUser={profile}
                  peerProfile={activePeerProfile}
                  allUsers={allUsers}
                  isBlocked={isActivePeerBlocked}
                  onClose={() => setShowInfoDrawer(false)}
                  onToggleMute={() => {
                    if (isCloudMode) {
                      void updateUserChatFlags(profile.uid, activeConversationId, {
                        muted: !activeChatSummary?.muted,
                      });
                    } else {
                      void runWs('updateChatFlags', {
                        conversationId: activeConversationId,
                        muted: !activeChatSummary?.muted,
                      });
                    }
                  }}
                  onToggleArchive={() => {
                    if (isCloudMode) {
                      void updateUserChatFlags(profile.uid, activeConversationId, {
                        archived: !activeChatSummary?.archived,
                      });
                    } else {
                      void runWs('updateChatFlags', {
                        conversationId: activeConversationId,
                        archived: !activeChatSummary?.archived,
                      });
                    }
                  }}
                  onBlockUser={(peer) =>
                    isCloudMode
                      ? blockUser(profile.uid, peer)
                      : runWs('blockUser', { targetUid: peer.uid }).then(() => {})
                  }
                  onUnblockUser={(uid) =>
                    isCloudMode
                      ? unblockUser(profile.uid, uid)
                      : runWs('unblockUser', { targetUid: uid }).then(() => {})
                  }
                  onReportUser={(peer, reason, details) =>
                    isCloudMode
                      ? submitReport(profile.uid, peer.uid, activeConversationId, reason, details)
                      : runWs('submitReport', {
                          reportedUid: peer.uid,
                          conversationId: activeConversationId,
                          reason,
                          details,
                        }).then(() => {})
                  }
                  onUpdateGroup={(updates) =>
                    isCloudMode
                      ? updateGroupDetails(
                          activeConversationId,
                          activeMembers.map((m) => m.uid),
                          profile.displayName,
                          updates,
                        )
                      : runWs('updateGroupDetails', {
                          conversationId: activeConversationId,
                          ...updates,
                        }).then(() => {})
                  }
                  onAddMember={(user) =>
                    isCloudMode
                      ? addMemberToGroup(
                          activeConversationId,
                          activeConversation.name,
                          activeConversation.photoUrl,
                          profile,
                          user,
                          activeMembers.length,
                        )
                      : runWs('addGroupMember', {
                          conversationId: activeConversationId,
                          targetUid: user.uid,
                        }).then(() => {})
                  }
                  onRemoveMember={async (member) => {
                    if (isCloudMode) {
                      await removeMemberFromGroup(
                        activeConversationId,
                        profile,
                        member,
                        activeMembers.length,
                      );
                    } else {
                      await runWs('removeGroupMember', {
                        conversationId: activeConversationId,
                        targetUid: member.uid,
                      });
                    }
                    if (member.uid === profile.uid) {
                      setActiveConversationId(null);
                      setShowInfoDrawer(false);
                    }
                  }}
                  onToggleAdmin={(uid, nextRole) =>
                    isCloudMode
                      ? toggleMemberAdminRole(activeConversationId, uid, nextRole)
                      : runWs('toggleGroupAdmin', {
                          conversationId: activeConversationId,
                          targetUid: uid,
                          nextRole,
                        }).then(() => {})
                  }
                  onPreviewImage={(url, title) => setLightboxImage({ url, title })}
                />
              )}
            </>
          ) : (
            <div className="relative hidden md:flex flex-1 flex-col items-center justify-center p-8 text-center bg-slate-50 dark:bg-slate-950 overflow-hidden">
              <WorkspaceBackdrop wallpaperId={account.chatWallpaper} theme={theme} />
              <div className="relative z-10 max-w-md rounded-3xl bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl border border-white/60 dark:border-white/10 shadow-xl p-8 space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-teal-600/15 text-teal-600 dark:text-teal-400 flex items-center justify-center mx-auto">
                  <MessageSquare className="w-7 h-7" />
                </div>
                <h2 className="text-xl font-semibold tracking-tight">
                  Direct Messages
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Choose an existing thread on the left or start a new one-to-one message or group workspace.
                </p>
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setNewChatModal('direct')}
                    className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium transition-colors shadow-xs"
                  >
                    New Message
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewChatModal('group')}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-800/90 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium inline-flex items-center gap-2 transition-colors"
                  >
                    <Users className="w-4 h-4" />
                    <span>Create Group</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      )}

      {activeTab === 'calls' && (
        <CallsView
          calls={mergedCalls}
          currentUser={profile}
          profilesByUid={profilesByUid}
          onStartCall={(peer, callType) => void handleInitiateCall(peer, callType)}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsView
          profile={profile}
          account={account}
          blockedUsers={blockedList}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onSaveProfile={(updates) =>
            isCloudMode
              ? updateProfileDetails(profile.uid, updates)
              : runWs('updateProfile', updates).then(() => {})
          }
          onUpdateAccount={(updates) =>
            isCloudMode
              ? updateAccountPreferences(profile.uid, updates)
              : runWs('updateAccount', updates).then(() => {})
          }
          onUnblockUser={(uid) =>
            isCloudMode
              ? unblockUser(profile.uid, uid)
              : runWs('unblockUser', { targetUid: uid }).then(() => {})
          }
          onSignOut={handleSignOut}
        />
      )}

      {/* Create Post / Reel / Story / Live Modal */}
      {createModalMode && (
        <CreateSocialModal
          initialMode={createModalMode}
          currentUser={profile}
          onClose={() => setCreateModalMode(null)}
          onCreatePost={async (payload) => {
            if (isCloudMode) await createSocialPost(profile, payload);
            else await runWs('createPost', payload);
            setActiveTab('feed');
          }}
          onCreateReel={async (payload) => {
            const id = isCloudMode
              ? await createSocialReel(profile, payload)
              : String((await runWs('createReel', payload) as { reel: SocialReel }).reel.id);
            setInitialReelId(id);
            setActiveTab('reels');
          }}
          onCreateStory={async (payload) => {
            if (isCloudMode) await createStory(profile, payload);
            else await runWs('createStory', payload);
          }}
          onStartLiveStream={async (title, topic) => {
            if (isCloudMode) {
              const streamId = await createLiveStream(profile, title, topic, true, true);
              const streamObj: LiveStream = {
                id: streamId,
                hostUid: profile.uid,
                hostName: profile.displayName,
                hostUsername: profile.username,
                hostPhoto: profile.photoUrl,
                title: title || `${profile.displayName} Live`,
                topic: topic || 'Live Broadcast',
                status: 'live',
                viewerCount: 0,
                likesCount: 0,
                hasVideo: true,
                hasAudio: true,
                startedAt: null,
                updatedAt: null,
              };
              setActiveLiveStream(streamObj);
            } else {
              const res = (await runWs('createLiveStream', {
                title,
                topic,
                hasVideo: true,
                hasAudio: true,
              })) as { stream: LiveStream };
              setActiveLiveStream(res.stream);
            }
            setActiveTab('live');
          }}
        />
      )}

      {/* Post Detail Modal */}
      {detailPost && (
        <PostDetailModal
          post={detailPost}
          currentUser={profile}
          isLiked={detailPostLiked}
          isSaved={savedIds.has(detailPost.id)}
          workspaceComments={isCloudMode ? undefined : workspaceSnap?.postComments[detailPost.id] || []}
          onClose={() => setDetailPostId(null)}
          onToggleLike={async () => {
            if (isCloudMode) await togglePostLike(detailPost, profile);
            else await runWs('togglePostLike', { postId: detailPost.id });
          }}
          onToggleSave={async () => {
            const payload = {
              itemId: detailPost.id,
              itemType: 'post' as const,
              mediaUrl: detailPost.mediaUrls[0] || '',
              caption: detailPost.caption,
              authorUid: detailPost.authorUid,
              authorUsername: detailPost.authorUsername,
            };
            if (isCloudMode) await toggleSaveItem(profile.uid, payload);
            else await runWs('toggleSave', payload);
          }}
          onAddComment={(text, replyTo) =>
            isCloudMode
              ? addPostComment(detailPost, profile, text, replyTo)
              : runWs('addPostComment', { postId: detailPost.id, text, replyTo }).then(() => {})
          }
          onDeleteComment={(commentId) =>
            isCloudMode
              ? deletePostComment(detailPost.id, commentId)
              : runWs('deletePostComment', { postId: detailPost.id, commentId }).then(() => {})
          }
          onUpdatePost={(updates) =>
            isCloudMode
              ? updateSocialPost(detailPost.id, updates)
              : runWs('updatePost', { postId: detailPost.id, ...updates }).then(() => {})
          }
          onDeletePost={() =>
            isCloudMode
              ? deleteSocialPost(detailPost)
              : runWs('deletePost', { postId: detailPost.id }).then(() => {})
          }
          onSharePost={() => setShareItem({ type: 'post', data: detailPost })}
          onOpenProfile={handleOpenProfile}
          onSelectHashtag={handleSelectHashtag}
        />
      )}

      {/* Share Post / Reel to Direct Messages */}
      {shareItem && (
        <ShareToDmModal
          item={shareItem}
          chats={chats}
          profilesByUid={profilesByUid}
          onClose={() => setShareItem(null)}
          onSendToChat={async (cid, note) => {
            const targetChat = chats.find((c) => c.conversationId === cid);
            const memberUids =
              targetChat?.type === 'direct' && targetChat.peerUid
                ? [profile.uid, targetChat.peerUid]
                : [profile.uid];
            if (shareItem.type === 'post') {
              const p = shareItem.data;
              const msgPayload = {
                conversationId: cid,
                type: p.mediaType === 'video' ? ('video' as const) : ('image' as const),
                mediaUrl: p.mediaUrls[0] || '',
                text: `${note ? `${note}\n\n` : ''}Shared post by @${p.authorUsername}: ${p.caption}`,
              };
              if (isCloudMode) {
                await sendMessage({ sender: profile, memberUids, ...msgPayload });
              } else {
                await runWs('sendMessage', msgPayload);
              }
            } else {
              const r = shareItem.data;
              const msgPayload = {
                conversationId: cid,
                type: 'video' as const,
                mediaUrl: r.videoUrl,
                text: `${note ? `${note}\n\n` : ''}Shared Reel by @${r.authorUsername}: ${r.caption}`,
              };
              if (isCloudMode) {
                await sendMessage({ sender: profile, memberUids, ...msgPayload });
              } else {
                await runWs('sendMessage', msgPayload);
              }
            }
          }}
        />
      )}

      {/* Fullscreen 24h Story Viewer */}
      {viewingStory && (
        <StoryViewerModal
          story={viewingStory}
          currentUser={profile}
          authorProfile={profilesByUid[viewingStory.authorUid]}
          workspaceViews={isCloudMode ? undefined : workspaceSnap?.storyViews[viewingStory.id] || []}
          onClose={() => setViewingStory(null)}
          onMarkViewed={(storyId) =>
            isCloudMode
              ? markStoryViewed(storyId, profile)
              : runWs('markStoryViewed', { storyId }).then(() => {})
          }
          onDeleteStory={(storyId) =>
            isCloudMode ? deleteStory(storyId) : runWs('deleteStory', { storyId }).then(() => {})
          }
          onOpenProfile={handleOpenProfile}
          onReplyToStory={async (author, replyText) => {
            const cid = isCloudMode
              ? await getOrCreateDirectChat(profile, author)
              : String((await runWs('getOrCreateDirectChat', { peerUid: author.uid })).conversationId);
            if (isCloudMode) {
              await sendMessage({
                conversationId: cid,
                sender: profile,
                memberUids: [profile.uid, author.uid],
                type: 'text',
                text: `Replied to your story: ${replyText}`,
              });
            } else {
              await runWs('sendMessage', {
                conversationId: cid,
                type: 'text',
                text: `Replied to your story: ${replyText}`,
              });
            }
          }}
        />
      )}

      {/* New Chat / Group Modal */}
      {newChatModal && (
        <NewChatModal
          mode={newChatModal}
          currentUser={profile}
          users={allUsers}
          blockedUids={blockedUids}
          onClose={() => setNewChatModal(null)}
          onStartDirect={handleStartDirectChat}
          onCreateGroup={handleCreateGroup}
        />
      )}

      {forwardingMsg && (
        <ForwardModal
          message={forwardingMsg}
          chats={chats}
          onClose={() => setForwardingMsg(null)}
          onForward={async (targetCid) => {
            const targetChat = chats.find((c) => c.conversationId === targetCid);
            const memberList =
              targetChat?.type === 'direct' && targetChat.peerUid
                ? [profile.uid, targetChat.peerUid]
                : [profile.uid];
            const payload = {
              conversationId: targetCid,
              type: forwardingMsg.type === 'system' ? ('text' as const) : forwardingMsg.type,
              text: forwardingMsg.text,
              mediaUrl: forwardingMsg.mediaUrl,
              mediaName: forwardingMsg.mediaName,
              mediaSize: forwardingMsg.mediaSize,
              mediaMime: forwardingMsg.mediaMime,
              durationSec: forwardingMsg.durationSec,
              forwardedFrom: forwardingMsg.senderName,
            };
            if (isCloudMode) {
              await sendMessage({ sender: profile, memberUids: memberList, ...payload });
            } else {
              await runWs('sendMessage', payload);
            }
          }}
        />
      )}

      {lightboxImage && (
        <ImageLightbox
          src={lightboxImage.url}
          title={lightboxImage.title}
          onClose={() => setLightboxImage(null)}
        />
      )}

      {activeCall && (
        <CallOverlay
          activeCall={activeCall}
          currentUid={profile.uid}
          initialPc={initialCallPcRef.current}
          initialStream={initialCallStreamRef.current}
          onWorkspaceUpdateCall={
            isCloudMode
              ? undefined
              : async (callId, updates) => {
                  await runWs('updateCall', { callId, ...updates });
                }
          }
          onCloseCall={() => {
            initialCallPcRef.current = null;
            initialCallStreamRef.current = null;
            setActiveCall(null);
          }}
        />
      )}

      {/* In-App Toast Notification */}
      {toast && (
        <div
          onClick={() => {
            setActiveTab('chats');
            setActiveConversationId(toast.conversationId);
            setToast(null);
          }}
          className="fixed top-4 right-4 z-50 max-w-xs w-full rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200 dark:border-slate-700 shadow-lg p-3.5 cursor-pointer flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-teal-600 dark:text-teal-400 truncate">
              {toast.title}
            </div>
            <div className="text-xs text-slate-700 dark:text-slate-300 truncate mt-0.5">
              {toast.body}
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setToast(null);
            }}
            className="text-slate-400 hover:text-slate-600"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ChatWorkspace />
    </ErrorBoundary>
  );
}
