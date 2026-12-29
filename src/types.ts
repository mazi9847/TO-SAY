import type { Timestamp } from 'firebase/firestore';

export type ThemeMode = 'light' | 'dark';

export type ReactionKey = 'like' | 'love' | 'laugh' | 'wow' | 'sad' | 'fire';

export const REACTION_META: { key: ReactionKey; emoji: string; label: string }[] = [
  { key: 'like', emoji: '👍', label: 'Like' },
  { key: 'love', emoji: '❤️', label: 'Love' },
  { key: 'laugh', emoji: '😂', label: 'Laugh' },
  { key: 'wow', emoji: '😮', label: 'Wow' },
  { key: 'sad', emoji: '😢', label: 'Sad' },
  { key: 'fire', emoji: '🔥', label: 'Fire' },
];

export const WALLPAPER_OPTIONS = [
  {
    id: 'default',
    label: 'Adaptive Glass',
    description: 'Adapts to light & dark mode',
    imageUrl: '/src/assets/images/bg_velvet_horizon_1796827153008.jpg',
  },
  {
    id: 'velvet-horizon',
    label: 'Velvet Horizon',
    description: 'Twilight frosted glass refraction',
    imageUrl: '/src/assets/images/bg_velvet_horizon_1796827153008.jpg',
  },
  {
    id: 'botanical-glass',
    label: 'Sunlit Glass',
    description: 'Warm fluted glass & olive shadow',
    imageUrl: '/src/assets/images/bg_botanical_glass_1796827153252.jpg',
  },
  {
    id: 'celestial-silk',
    label: 'Oceanic Silk',
    description: 'Deep obsidian & teal silk waves',
    imageUrl: '/src/assets/images/bg_celestial_silk_1796827151544.jpg',
  },
  {
    id: 'aurora-dusk',
    label: 'Aurora Dusk',
    description: 'Muted slate silk texture',
    imageUrl: '/src/assets/images/wallpaper_aurora_dusk_1796816677292.jpg',
  },
  {
    id: 'mineral-mist',
    label: 'Mineral Mist',
    description: 'Warm alabaster plaster',
    imageUrl: '/src/assets/images/wallpaper_mineral_mist_1796816678193.jpg',
  },
  {
    id: 'subtle-grid',
    label: 'Blueprint Grid',
    description: 'Precision hairline grid',
    imageUrl: '',
  },
  {
    id: 'oceanic-tint',
    label: 'Clean Minimal',
    description: 'Quiet solid canvas',
    imageUrl: '',
  },
] as const;

export const PRESET_AVATARS = [
  '/src/assets/images/avatar_preset_one_1796816677254.jpg',
  '/src/assets/images/avatar_preset_two_1796816678926.jpg',
  '/src/assets/images/group_cover_studio_1796816678360.jpg',
];

export const PRESET_POST_MEDIA = [
  {
    label: 'Morning Cortado',
    url: '/src/assets/images/social_preset_coffee_1796827619710.jpg',
    caption: 'Slow mornings, warm travertine light, and fresh notes. #coffee #morning #editorial',
  },
  {
    label: 'Concrete Courtyard',
    url: '/src/assets/images/social_preset_architecture_1796827619360.jpg',
    caption: 'Golden hour shadows across raw concrete and cedar. #architecture #design #goldenhour',
  },
  {
    label: 'Coastal Twilight',
    url: '/src/assets/images/social_preset_ocean_reel_1796827619322.jpg',
    caption: 'Dusk tide rolling onto volcanic sand. #ocean #coastal #twilight',
  },
  {
    label: 'Studio Desk',
    url: '/src/assets/images/social_preset_studio_desk_1796827620235.jpg',
    caption: 'Analog 35mm film and clean morning light in the studio. #photography #studio #analog',
  },
] as const;

export interface PublicProfile {
  uid: string;
  userCode: string;
  username: string;
  displayName: string;
  photoUrl: string;
  bio: string;
  website?: string;
  followersCount?: number;
  followingCount?: number;
  postsCount?: number;
  isOnline: boolean;
  lastSeen: Timestamp | null;
  showOnlineStatus: boolean;
  showReadReceipts: boolean;
  discoverable?: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserAccount {
  uid: string;
  email: string;
  theme: ThemeMode;
  chatWallpaper: string;
  soundNotifications: boolean;
  desktopNotifications: boolean;
  messagePreviewNotifications: boolean;
  showOnlineStatus: boolean;
  showReadReceipts: boolean;
  allowGroupInvites: 'everyone' | 'contacts';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ContactEntry {
  contactUid: string;
  displayName: string;
  username: string;
  photoUrl: string;
  addedAt: Timestamp | null;
}

export interface BlockedEntry {
  blockedUid: string;
  displayName: string;
  reason: string;
  blockedAt: Timestamp | null;
}

export interface UserChatSummary {
  conversationId: string;
  type: 'direct' | 'group';
  title: string;
  photoUrl: string;
  peerUid: string;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageAt: Timestamp | null;
  unreadCount: number;
  archived: boolean;
  muted: boolean;
  pinnedChat: boolean;
  updatedAt: Timestamp | null;
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  name: string;
  description: string;
  photoUrl: string;
  announcement: string;
  announcementBy: string;
  createdBy: string;
  memberCount: number;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageAt: Timestamp | null;
  pinnedMessageId: string;
  pinnedMessageText: string;
  pinnedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ConversationMember {
  uid: string;
  role: 'admin' | 'member';
  displayName: string;
  username: string;
  photoUrl: string;
  isTyping: boolean;
  typingAt: Timestamp | null;
  lastReadAt: Timestamp | null;
  joinedAt: Timestamp | null;
}

export type MessageType = 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system';

export interface Message {
  id: string;
  senderId: string;
  senderName: string;
  senderPhoto: string;
  type: MessageType;
  text: string;
  mediaUrl: string;
  mediaName: string;
  mediaSize: number;
  mediaMime: string;
  durationSec: number;
  replyToId: string;
  replyToText: string;
  replyToSender: string;
  forwardedFrom: string;
  edited: boolean;
  deleted: boolean;
  pinned: boolean;
  reactions: Partial<Record<ReactionKey, string[]>>;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Story {
  id: string;
  authorUid: string;
  authorName: string;
  authorPhoto: string;
  visibility: 'public';
  type: 'text' | 'image';
  text: string;
  mediaUrl: string;
  backgroundColor: string;
  createdAt: Timestamp | null;
  expiresAt: Timestamp | null;
}

export interface StoryView {
  viewerUid: string;
  viewerName: string;
  viewedAt: Timestamp | null;
}

export interface CallSession {
  id: string;
  callerUid: string;
  callerName: string;
  callerPhoto: string;
  calleeUid: string;
  calleeName: string;
  calleePhoto: string;
  callType: 'audio' | 'video';
  status: 'ringing' | 'accepted' | 'rejected' | 'ended' | 'missed';
  offerSdp: string;
  answerSdp: string;
  durationSec: number;
  startedAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserReport {
  id: string;
  reporterUid: string;
  reportedUid: string;
  conversationId: string;
  reason: string;
  details: string;
  createdAt: Timestamp | null;
}

export interface FollowerEntry {
  followerUid: string;
  displayName: string;
  username: string;
  photoUrl: string;
  followedAt: Timestamp | null;
}

export interface FollowingEntry {
  targetUid: string;
  displayName: string;
  username: string;
  photoUrl: string;
  followedAt: Timestamp | null;
}

export interface SavedItem {
  itemId: string;
  itemType: 'post' | 'reel';
  mediaUrl: string;
  caption: string;
  authorUid: string;
  authorUsername: string;
  savedAt: Timestamp | null;
}

export interface NotificationItem {
  id: string;
  recipientUid: string;
  actorUid: string;
  actorName: string;
  actorUsername: string;
  actorPhoto: string;
  type: 'like' | 'comment' | 'follow' | 'mention' | 'live';
  targetType: 'post' | 'reel' | 'profile' | 'live';
  targetId: string;
  previewText: string;
  mediaThumb: string;
  read: boolean;
  createdAt: Timestamp | null;
}

export interface SocialPost {
  id: string;
  authorUid: string;
  authorName: string;
  authorUsername: string;
  authorPhoto: string;
  mediaType: 'image' | 'video' | 'carousel';
  mediaUrls: string[];
  caption: string;
  location: string;
  hashtags: string[];
  mentions: string[];
  likesCount: number;
  commentsCount: number;
  visibility: 'public';
  hideLikes: boolean;
  commentsDisabled: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SocialLike {
  uid: string;
  username: string;
  displayName: string;
  photoUrl: string;
  createdAt: Timestamp | null;
}

export interface SocialComment {
  id: string;
  authorUid: string;
  authorName: string;
  authorUsername: string;
  authorPhoto: string;
  text: string;
  replyToId: string;
  replyToUsername: string;
  createdAt: Timestamp | null;
}

export interface SocialReel {
  id: string;
  authorUid: string;
  authorName: string;
  authorUsername: string;
  authorPhoto: string;
  videoUrl: string;
  coverUrl: string;
  audioName: string;
  caption: string;
  hashtags: string[];
  mentions: string[];
  durationSec: number;
  likesCount: number;
  commentsCount: number;
  viewsCount: number;
  visibility: 'public';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface LiveStream {
  id: string;
  hostUid: string;
  hostName: string;
  hostUsername: string;
  hostPhoto: string;
  title: string;
  topic: string;
  status: 'live' | 'ended';
  viewerCount: number;
  likesCount: number;
  hasVideo: boolean;
  hasAudio: boolean;
  startedAt: Timestamp | null;
  endedAt?: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface LiveComment {
  id: string;
  authorUid: string;
  authorName: string;
  authorUsername: string;
  authorPhoto: string;
  text: string;
  isHeartBurst: boolean;
  createdAt: Timestamp | null;
}

export interface LiveViewer {
  uid: string;
  displayName: string;
  username: string;
  photoUrl: string;
  joinedAt: Timestamp | null;
}

export interface LivePeer {
  viewerUid: string;
  hostUid: string;
  offerSdp: string;
  answerSdp: string;
  status: 'offering' | 'connected' | 'closed';
  updatedAt: Timestamp | null;
}

export type SignupRequestStatus = 'pending' | 'approved' | 'rejected';

export interface SignupRequest {
  uid: string;
  email: string;
  displayName: string;
  username: string;
  photoUrl: string;
  authProvider: 'email' | 'google';
  status: SignupRequestStatus;
  reviewedBy: string;
  reviewedAt?: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type ActiveNavTab =
  | 'feed'
  | 'explore'
  | 'reels'
  | 'live'
  | 'chats'
  | 'calls'
  | 'notifications'
  | 'profile'
  | 'settings';

