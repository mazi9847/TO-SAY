import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { DatabaseSync } from 'node:sqlite';
import {
  ALLOWED_INSPECT_TABLES,
  INSPECTABLE_TABLES,
  openAppDatabase,
} from './database.ts';

export const ADMIN_WORKSPACE_UID = 'admin_tosay';
export const EXAMPLE_USER_UIDS = ['user_elena_v', 'user_marcus_k'] as const;

export interface StoredAdminAuth {
  salt: string;
  hash: string;
  updatedAt: string;
  updatedBy: string;
}

interface LegacyWorkspaceData {
  profiles?: Record<string, Record<string, unknown>>;
  accounts?: Record<string, Record<string, unknown>>;
  signupRequests?: Record<string, Record<string, unknown>>;
  conversations?: Record<string, Record<string, unknown>>;
  membersByConv?: Record<string, Record<string, Record<string, unknown>>>;
  messagesByConv?: Record<string, Record<string, unknown>[]>;
  chatsByUid?: Record<string, Record<string, Record<string, unknown>>>;
  posts?: Record<string, unknown>[];
  postLikes?: Record<string, string[]>;
  postComments?: Record<string, Record<string, unknown>[]>;
  reels?: Record<string, unknown>[];
  reelLikes?: Record<string, string[]>;
  reelComments?: Record<string, Record<string, unknown>[]>;
  stories?: Record<string, unknown>[];
  storyViews?: Record<string, Record<string, unknown>[]>;
  liveStreams?: Record<string, unknown>[];
  liveComments?: Record<string, Record<string, unknown>[]>;
  followingByUid?: Record<string, Record<string, unknown>[]>;
  followersByUid?: Record<string, Record<string, unknown>[]>;
  savedByUid?: Record<string, Record<string, unknown>[]>;
  blockedByUid?: Record<string, Record<string, unknown>[]>;
  notificationsByUid?: Record<string, Record<string, unknown>[]>;
  calls?: Record<string, unknown>[];
  reports?: Record<string, unknown>[];
  credentials?: Record<string, { salt: string; hash: string }>;
}

function nowMs(): number {
  return Date.now();
}

function trunc(val: unknown, max: number): string {
  const s = typeof val === 'string' ? val : '';
  return s.length > max ? s.slice(0, max) : s;
}

function normalizeUser(raw: unknown): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 32);
  return cleaned.length >= 2 ? cleaned : `user_${cleaned || 'member'}`;
}

function userCode(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return `VSP-${hash.toString(36).toUpperCase().padStart(6, '0').slice(0, 6)}`;
}

function dmId(a: string, b: string): string {
  return a < b ? `dm_${a}_${b}` : `dm_${b}_${a}`;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function hashUserPassword(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyUserPassword(password: string, cred: { salt: string; hash: string } | undefined): boolean {
  if (!cred || typeof cred.salt !== 'string' || typeof cred.hash !== 'string') return false;
  try {
    const derived = crypto.scryptSync(password, cred.salt, 64);
    const stored = Buffer.from(cred.hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

type DbRow = Record<string, unknown>;

function rowToProfile(r: DbRow): Record<string, unknown> {
  return {
    uid: r.uid,
    userCode: r.user_code,
    username: r.username,
    displayName: r.display_name,
    photoUrl: r.photo_url,
    bio: r.bio,
    website: r.website,
    isOnline: Boolean(r.is_online),
    lastSeen: r.last_seen,
    showOnlineStatus: Boolean(r.show_online_status),
    showReadReceipts: Boolean(r.show_read_receipts),
    discoverable: Boolean(r.discoverable),
    followersCount: Number(r.followers_count || 0),
    followingCount: Number(r.following_count || 0),
    postsCount: Number(r.posts_count || 0),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToAccount(r: DbRow): Record<string, unknown> {
  return {
    uid: r.uid,
    email: r.email,
    theme: r.theme === 'dark' ? 'dark' : 'light',
    chatWallpaper: r.chat_wallpaper,
    soundNotifications: Boolean(r.sound_notifications),
    desktopNotifications: Boolean(r.desktop_notifications),
    messagePreviewNotifications: Boolean(r.message_preview_notifications),
    showOnlineStatus: Boolean(r.show_online_status),
    showReadReceipts: Boolean(r.show_read_receipts),
    allowGroupInvites: r.allow_group_invites === 'contacts' ? 'contacts' : 'everyone',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToSignup(r: DbRow): Record<string, unknown> {
  const out: Record<string, unknown> = {
    uid: r.uid,
    email: r.email,
    displayName: r.display_name,
    username: r.username,
    photoUrl: r.photo_url,
    authProvider: r.auth_provider,
    status: r.status,
    reviewedBy: r.reviewed_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
  if (r.reviewed_at !== null && r.reviewed_at !== undefined) {
    out.reviewedAt = r.reviewed_at;
  }
  return out;
}

function rowToConversation(r: DbRow): Record<string, unknown> {
  return {
    id: r.id,
    type: r.type,
    name: r.name,
    description: r.description,
    photoUrl: r.photo_url,
    announcement: r.announcement,
    announcementBy: r.announcement_by,
    createdBy: r.created_by,
    memberCount: Number(r.member_count || 1),
    lastMessageText: r.last_message_text,
    lastMessageSenderId: r.last_message_sender_id,
    lastMessageAt: r.last_message_at,
    pinnedMessageId: r.pinned_message_id,
    pinnedMessageText: r.pinned_message_text,
    pinnedBy: r.pinned_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToMember(r: DbRow): Record<string, unknown> {
  return {
    uid: r.uid,
    role: r.role,
    displayName: r.display_name,
    username: r.username,
    photoUrl: r.photo_url,
    isTyping: Boolean(r.is_typing),
    typingAt: r.typing_at,
    lastReadAt: r.last_read_at,
    joinedAt: r.joined_at,
  };
}

function rowToMessage(r: DbRow): Record<string, unknown> {
  return {
    id: r.id,
    senderId: r.sender_id,
    senderName: r.sender_name,
    senderPhoto: r.sender_photo,
    type: r.type,
    text: r.text,
    mediaUrl: r.media_url,
    mediaName: r.media_name,
    mediaSize: Number(r.media_size || 0),
    mediaMime: r.media_mime,
    durationSec: Number(r.duration_sec || 0),
    replyToId: r.reply_to_id,
    replyToText: r.reply_to_text,
    replyToSender: r.reply_to_sender,
    forwardedFrom: r.forwarded_from,
    edited: Boolean(r.edited),
    deleted: Boolean(r.deleted),
    pinned: Boolean(r.pinned),
    reactions: parseJson<Record<string, string[]>>(r.reactions_json, {}),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToChatSummary(r: DbRow): Record<string, unknown> {
  return {
    conversationId: r.conversation_id,
    type: r.type,
    title: r.title,
    photoUrl: r.photo_url,
    peerUid: r.peer_uid,
    lastMessageText: r.last_message_text,
    lastMessageSenderId: r.last_message_sender_id,
    lastMessageAt: r.last_message_at,
    unreadCount: Number(r.unread_count || 0),
    archived: Boolean(r.archived),
    muted: Boolean(r.muted),
    pinnedChat: Boolean(r.pinned_chat),
    updatedAt: r.updated_at,
  };
}

function rowToPost(r: DbRow): Record<string, unknown> {
  return {
    id: r.id,
    authorUid: r.author_uid,
    authorName: r.author_name,
    authorUsername: r.author_username,
    authorPhoto: r.author_photo,
    mediaType: r.media_type,
    mediaUrls: parseJson<string[]>(r.media_urls_json, []),
    caption: r.caption,
    location: r.location,
    hashtags: parseJson<string[]>(r.hashtags_json, []),
    mentions: parseJson<string[]>(r.mentions_json, []),
    likesCount: Number(r.likes_count || 0),
    commentsCount: Number(r.comments_count || 0),
    visibility: r.visibility,
    hideLikes: Boolean(r.hide_likes),
    commentsDisabled: Boolean(r.comments_disabled),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToComment(r: DbRow): Record<string, unknown> {
  return {
    id: r.id,
    authorUid: r.author_uid,
    authorName: r.author_name,
    authorUsername: r.author_username,
    authorPhoto: r.author_photo,
    text: r.text,
    replyToId: r.reply_to_id,
    replyToUsername: r.reply_to_username,
    createdAt: r.created_at,
  };
}

function rowToReel(r: DbRow): Record<string, unknown> {
  return {
    id: r.id,
    authorUid: r.author_uid,
    authorName: r.author_name,
    authorUsername: r.author_username,
    authorPhoto: r.author_photo,
    videoUrl: r.video_url,
    coverUrl: r.cover_url,
    audioName: r.audio_name,
    caption: r.caption,
    hashtags: parseJson<string[]>(r.hashtags_json, []),
    mentions: parseJson<string[]>(r.mentions_json, []),
    durationSec: Number(r.duration_sec || 0),
    likesCount: Number(r.likes_count || 0),
    commentsCount: Number(r.comments_count || 0),
    viewsCount: Number(r.views_count || 0),
    visibility: r.visibility,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToStory(r: DbRow): Record<string, unknown> {
  return {
    id: r.id,
    authorUid: r.author_uid,
    authorName: r.author_name,
    authorPhoto: r.author_photo,
    visibility: r.visibility,
    type: r.type,
    text: r.text,
    mediaUrl: r.media_url,
    backgroundColor: r.background_color,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
  };
}

function rowToLiveStream(r: DbRow): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: r.id,
    hostUid: r.host_uid,
    hostName: r.host_name,
    hostUsername: r.host_username,
    hostPhoto: r.host_photo,
    title: r.title,
    topic: r.topic,
    status: r.status,
    viewerCount: Number(r.viewer_count || 0),
    likesCount: Number(r.likes_count || 0),
    hasVideo: Boolean(r.has_video),
    hasAudio: Boolean(r.has_audio),
    startedAt: r.started_at,
    updatedAt: r.updated_at,
  };
  if (r.ended_at !== null && r.ended_at !== undefined) {
    out.endedAt = r.ended_at;
  }
  return out;
}

function rowToLiveComment(r: DbRow): Record<string, unknown> {
  return {
    id: r.id,
    authorUid: r.author_uid,
    authorName: r.author_name,
    authorUsername: r.author_username,
    authorPhoto: r.author_photo,
    text: r.text,
    isHeartBurst: Boolean(r.is_heart_burst),
    createdAt: r.created_at,
  };
}

function rowToNotification(r: DbRow): Record<string, unknown> {
  return {
    id: r.id,
    recipientUid: r.recipient_uid,
    actorUid: r.actor_uid,
    actorName: r.actor_name,
    actorUsername: r.actor_username,
    actorPhoto: r.actor_photo,
    type: r.type,
    targetType: r.target_type,
    targetId: r.target_id,
    previewText: r.preview_text,
    mediaThumb: r.media_thumb,
    read: Boolean(r.read),
    createdAt: r.created_at,
  };
}

function rowToCall(r: DbRow): Record<string, unknown> {
  return {
    id: r.id,
    callerUid: r.caller_uid,
    callerName: r.caller_name,
    callerPhoto: r.caller_photo,
    calleeUid: r.callee_uid,
    calleeName: r.callee_name,
    calleePhoto: r.callee_photo,
    callType: r.call_type,
    status: r.status,
    offerSdp: r.offer_sdp,
    answerSdp: r.answer_sdp,
    durationSec: Number(r.duration_sec || 0),
    startedAt: r.started_at,
    updatedAt: r.updated_at,
  };
}

function rowToReport(r: DbRow): Record<string, unknown> {
  return {
    id: r.id,
    reporterUid: r.reporter_uid,
    reportedUid: r.reported_uid,
    conversationId: r.conversation_id,
    reason: r.reason,
    details: r.details,
    createdAt: r.created_at,
  };
}

export class WorkspaceStore {
  private db: DatabaseSync;
  private dbPath: string;
  private dataDir: string;
  private adminEmail: string;

  constructor(dataDir: string, adminEmail: string, uploadsDir?: string) {
    this.dataDir = dataDir;
    this.adminEmail = adminEmail.trim().toLowerCase();
    const opened = openAppDatabase(dataDir);
    this.db = opened.db;
    this.dbPath = opened.dbPath;
    this.bootstrap(uploadsDir);
  }

  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback errors if not in transaction
      }
      throw err;
    }
  }

  private bootstrap(uploadsDir?: string) {
    const userCountRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
    const legacyJsonPath = path.resolve(this.dataDir, 'tosay-workspace.json');

    if (userCountRow.cnt === 0 && fs.existsSync(legacyJsonPath)) {
      try {
        const raw = fs.readFileSync(legacyJsonPath, 'utf8');
        const legacy = JSON.parse(raw) as LegacyWorkspaceData;
        this.migrateLegacyWorkspaceJson(legacy);
      } catch {
        // Fall through to ensure admin seed exists
      }
    }

    this.ensureAdminSeed();

    const adminAuthCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM admin_auth').get() as { cnt: number };
    const legacyAdminAuthPath = path.resolve(this.dataDir, 'admin-auth.json');
    if (adminAuthCount.cnt === 0 && fs.existsSync(legacyAdminAuthPath)) {
      try {
        const raw = fs.readFileSync(legacyAdminAuthPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<StoredAdminAuth>;
        if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
          this.db
            .prepare(
              'INSERT OR IGNORE INTO admin_auth (id, salt, hash, updated_at, updated_by) VALUES (1, ?, ?, ?, ?)',
            )
            .run(
              parsed.salt,
              parsed.hash,
              typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
              typeof parsed.updatedBy === 'string' ? parsed.updatedBy : this.adminEmail,
            );
        }
      } catch {
        // Ignore malformed legacy auth file
      }
    }

    if (uploadsDir && fs.existsSync(uploadsDir)) {
      const mediaCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM media_assets').get() as { cnt: number };
      if (mediaCount.cnt === 0) {
        try {
          const files = fs.readdirSync(uploadsDir);
          const insertMedia = this.db.prepare(
            'INSERT OR IGNORE INTO media_assets (file_key, owner_uid, mime_type, original_name, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          );
          this.tx(() => {
            for (const fileKey of files) {
              const full = path.join(uploadsDir, fileKey);
              const stat = fs.statSync(full);
              if (!stat.isFile()) continue;
              const ext = path.extname(fileKey).toLowerCase();
              const mime =
                ext === '.png'
                  ? 'image/png'
                  : ext === '.webp'
                    ? 'image/webp'
                    : ext === '.gif'
                      ? 'image/gif'
                      : ext === '.mp4'
                        ? 'video/mp4'
                        : ext === '.webm'
                          ? 'video/webm'
                          : ext === '.mp3'
                            ? 'audio/mpeg'
                            : ext === '.pdf'
                              ? 'application/pdf'
                              : 'image/jpeg';
              insertMedia.run(fileKey, '', mime, fileKey, stat.size, Math.round(stat.mtimeMs));
            }
          });
        } catch {
          // Ignore non-fatal upload scan failures
        }
      }
    }
  }

  private ensureAdminSeed() {
    const existing = this.db.prepare('SELECT uid FROM users WHERE uid = ?').get(ADMIN_WORKSPACE_UID);
    if (existing) return;
    const t = nowMs();
    this.db
      .prepare(
        `INSERT INTO users (
          uid, user_code, username, display_name, email, photo_url, bio, website,
          is_online, last_seen, show_online_status, show_read_receipts, discoverable,
          theme, chat_wallpaper, sound_notifications, desktop_notifications,
          message_preview_notifications, allow_group_invites,
          followers_count, following_count, posts_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        ADMIN_WORKSPACE_UID,
        'VSP-ADMIN1',
        'admin',
        'TO SAY Admin',
        this.adminEmail,
        '/src/assets/images/avatar_preset_two_1796816678926.jpg',
        'TO SAY workspace administrator',
        '',
        1,
        t,
        1,
        1,
        1,
        'light',
        'default',
        1,
        0,
        1,
        'everyone',
        0,
        0,
        0,
        t,
        t,
      );
  }

  private migrateLegacyWorkspaceJson(legacy: LegacyWorkspaceData) {
    const t = nowMs();
    this.tx(() => {
      const insertUser = this.db.prepare(
        `INSERT OR REPLACE INTO users (
          uid, user_code, username, display_name, email, photo_url, bio, website,
          is_online, last_seen, show_online_status, show_read_receipts, discoverable,
          theme, chat_wallpaper, sound_notifications, desktop_notifications,
          message_preview_notifications, allow_group_invites,
          followers_count, following_count, posts_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      for (const [uid, p] of Object.entries(legacy.profiles || {})) {
        const acc = (legacy.accounts || {})[uid] || {};
        insertUser.run(
          uid,
          String(p.userCode || userCode(uid)),
          String(p.username || normalizeUser(uid)),
          String(p.displayName || 'TO SAY User'),
          String(acc.email || ''),
          String(p.photoUrl || ''),
          String(p.bio || ''),
          String(p.website || ''),
          p.isOnline === false ? 0 : 1,
          Number(p.lastSeen || t),
          p.showOnlineStatus === false ? 0 : 1,
          p.showReadReceipts === false ? 0 : 1,
          p.discoverable === false ? 0 : 1,
          acc.theme === 'dark' ? 'dark' : 'light',
          String(acc.chatWallpaper || 'default'),
          acc.soundNotifications === false ? 0 : 1,
          acc.desktopNotifications ? 1 : 0,
          acc.messagePreviewNotifications === false ? 0 : 1,
          acc.allowGroupInvites === 'contacts' ? 'contacts' : 'everyone',
          Number(p.followersCount || 0),
          Number(p.followingCount || 0),
          Number(p.postsCount || 0),
          Number(p.createdAt || t),
          Number(p.updatedAt || t),
        );
      }

      const insertCred = this.db.prepare(
        'INSERT OR REPLACE INTO user_credentials (uid, salt, hash, updated_at) VALUES (?, ?, ?, ?)',
      );
      for (const [uid, cred] of Object.entries(legacy.credentials || {})) {
        if (cred?.salt && cred?.hash) {
          insertCred.run(uid, cred.salt, cred.hash, t);
        }
      }

      const insertSignup = this.db.prepare(
        `INSERT OR REPLACE INTO signup_requests (
          uid, email, display_name, username, photo_url, auth_provider, status, reviewed_by, reviewed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const [uid, req] of Object.entries(legacy.signupRequests || {})) {
        insertSignup.run(
          uid,
          String(req.email || ''),
          String(req.displayName || 'TO SAY User'),
          String(req.username || normalizeUser(uid)),
          String(req.photoUrl || ''),
          req.authProvider === 'google' ? 'google' : 'email',
          String(req.status || 'pending'),
          String(req.reviewedBy || ''),
          req.reviewedAt ? Number(req.reviewedAt) : null,
          Number(req.createdAt || t),
          Number(req.updatedAt || t),
        );
      }

      const insertConv = this.db.prepare(
        `INSERT OR REPLACE INTO conversations (
          id, type, name, description, photo_url, announcement, announcement_by, created_by,
          member_count, last_message_text, last_message_sender_id, last_message_at,
          pinned_message_id, pinned_message_text, pinned_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const [cid, c] of Object.entries(legacy.conversations || {})) {
        insertConv.run(
          cid,
          c.type === 'group' ? 'group' : 'direct',
          String(c.name || ''),
          String(c.description || ''),
          String(c.photoUrl || ''),
          String(c.announcement || ''),
          String(c.announcementBy || ''),
          String(c.createdBy || ADMIN_WORKSPACE_UID),
          Number(c.memberCount || 1),
          String(c.lastMessageText || ''),
          String(c.lastMessageSenderId || ''),
          Number(c.lastMessageAt || t),
          String(c.pinnedMessageId || ''),
          String(c.pinnedMessageText || ''),
          String(c.pinnedBy || ''),
          Number(c.createdAt || t),
          Number(c.updatedAt || t),
        );
      }

      const insertMember = this.db.prepare(
        `INSERT OR REPLACE INTO conversation_members (
          conversation_id, uid, role, display_name, username, photo_url, is_typing, typing_at, last_read_at, joined_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const [cid, map] of Object.entries(legacy.membersByConv || {})) {
        for (const [mUid, m] of Object.entries(map || {})) {
          insertMember.run(
            cid,
            mUid,
            m.role === 'admin' ? 'admin' : 'member',
            String(m.displayName || 'User'),
            String(m.username || normalizeUser(mUid)),
            String(m.photoUrl || ''),
            m.isTyping ? 1 : 0,
            Number(m.typingAt || t),
            Number(m.lastReadAt || t),
            Number(m.joinedAt || t),
          );
        }
      }

      const insertMsg = this.db.prepare(
        `INSERT OR REPLACE INTO messages (
          id, conversation_id, sender_id, sender_name, sender_photo, type, text,
          media_url, media_name, media_size, media_mime, duration_sec,
          reply_to_id, reply_to_text, reply_to_sender, forwarded_from,
          edited, deleted, pinned, reactions_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const [cid, list] of Object.entries(legacy.messagesByConv || {})) {
        for (const m of list || []) {
          insertMsg.run(
            String(m.id || `msg_${crypto.randomUUID().slice(0, 10)}`),
            cid,
            String(m.senderId || ''),
            String(m.senderName || 'User'),
            String(m.senderPhoto || ''),
            String(m.type || 'text'),
            String(m.text || ''),
            String(m.mediaUrl || ''),
            String(m.mediaName || ''),
            Number(m.mediaSize || 0),
            String(m.mediaMime || ''),
            Number(m.durationSec || 0),
            String(m.replyToId || ''),
            String(m.replyToText || ''),
            String(m.replyToSender || ''),
            String(m.forwardedFrom || ''),
            m.edited ? 1 : 0,
            m.deleted ? 1 : 0,
            m.pinned ? 1 : 0,
            JSON.stringify(m.reactions || {}),
            Number(m.createdAt || t),
            Number(m.updatedAt || t),
          );
        }
      }

      const insertUserChat = this.db.prepare(
        `INSERT OR REPLACE INTO user_chats (
          owner_uid, conversation_id, type, title, photo_url, peer_uid,
          last_message_text, last_message_sender_id, last_message_at,
          unread_count, archived, muted, pinned_chat, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const [ownerUid, map] of Object.entries(legacy.chatsByUid || {})) {
        for (const [cid, c] of Object.entries(map || {})) {
          insertUserChat.run(
            ownerUid,
            cid,
            c.type === 'group' ? 'group' : 'direct',
            String(c.title || 'Chat'),
            String(c.photoUrl || ''),
            String(c.peerUid || ''),
            String(c.lastMessageText || ''),
            String(c.lastMessageSenderId || ''),
            Number(c.lastMessageAt || t),
            Number(c.unreadCount || 0),
            c.archived ? 1 : 0,
            c.muted ? 1 : 0,
            c.pinnedChat ? 1 : 0,
            Number(c.updatedAt || t),
          );
        }
      }

      const insertPost = this.db.prepare(
        `INSERT OR REPLACE INTO posts (
          id, author_uid, author_name, author_username, author_photo, media_type,
          media_urls_json, caption, location, hashtags_json, mentions_json,
          likes_count, comments_count, visibility, hide_likes, comments_disabled,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const p of legacy.posts || []) {
        insertPost.run(
          String(p.id),
          String(p.authorUid),
          String(p.authorName || ''),
          String(p.authorUsername || ''),
          String(p.authorPhoto || ''),
          String(p.mediaType || 'image'),
          JSON.stringify(p.mediaUrls || []),
          String(p.caption || ''),
          String(p.location || ''),
          JSON.stringify(p.hashtags || []),
          JSON.stringify(p.mentions || []),
          Number(p.likesCount || 0),
          Number(p.commentsCount || 0),
          String(p.visibility || 'public'),
          p.hideLikes ? 1 : 0,
          p.commentsDisabled ? 1 : 0,
          Number(p.createdAt || t),
          Number(p.updatedAt || t),
        );
      }

      const insertPostLike = this.db.prepare(
        'INSERT OR IGNORE INTO post_likes (post_id, uid, username, display_name, photo_url, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      );
      for (const [pid, uids] of Object.entries(legacy.postLikes || {})) {
        for (const lUid of uids || []) {
          const prof = (legacy.profiles || {})[lUid];
          if (!prof) continue;
          insertPostLike.run(
            pid,
            lUid,
            String(prof.username || lUid),
            String(prof.displayName || lUid),
            String(prof.photoUrl || ''),
            t,
          );
        }
      }

      const insertPostComment = this.db.prepare(
        `INSERT OR REPLACE INTO post_comments (
          id, post_id, author_uid, author_name, author_username, author_photo,
          text, reply_to_id, reply_to_username, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const [pid, list] of Object.entries(legacy.postComments || {})) {
        for (const c of list || []) {
          insertPostComment.run(
            String(c.id),
            pid,
            String(c.authorUid || ''),
            String(c.authorName || ''),
            String(c.authorUsername || ''),
            String(c.authorPhoto || ''),
            String(c.text || ''),
            String(c.replyToId || ''),
            String(c.replyToUsername || ''),
            Number(c.createdAt || t),
          );
        }
      }

      const insertReel = this.db.prepare(
        `INSERT OR REPLACE INTO reels (
          id, author_uid, author_name, author_username, author_photo, video_url,
          cover_url, audio_name, caption, hashtags_json, mentions_json,
          duration_sec, likes_count, comments_count, views_count, visibility,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const r of legacy.reels || []) {
        insertReel.run(
          String(r.id),
          String(r.authorUid),
          String(r.authorName || ''),
          String(r.authorUsername || ''),
          String(r.authorPhoto || ''),
          String(r.videoUrl || ''),
          String(r.coverUrl || ''),
          String(r.audioName || 'Original Audio'),
          String(r.caption || ''),
          JSON.stringify(r.hashtags || []),
          JSON.stringify(r.mentions || []),
          Number(r.durationSec || 0),
          Number(r.likesCount || 0),
          Number(r.commentsCount || 0),
          Number(r.viewsCount || 0),
          String(r.visibility || 'public'),
          Number(r.createdAt || t),
          Number(r.updatedAt || t),
        );
      }

      const insertReelLike = this.db.prepare(
        'INSERT OR IGNORE INTO reel_likes (reel_id, uid, username, display_name, photo_url, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      );
      for (const [rid, uids] of Object.entries(legacy.reelLikes || {})) {
        for (const lUid of uids || []) {
          const prof = (legacy.profiles || {})[lUid];
          if (!prof) continue;
          insertReelLike.run(
            rid,
            lUid,
            String(prof.username || lUid),
            String(prof.displayName || lUid),
            String(prof.photoUrl || ''),
            t,
          );
        }
      }

      const insertReelComment = this.db.prepare(
        `INSERT OR REPLACE INTO reel_comments (
          id, reel_id, author_uid, author_name, author_username, author_photo,
          text, reply_to_id, reply_to_username, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const [rid, list] of Object.entries(legacy.reelComments || {})) {
        for (const c of list || []) {
          insertReelComment.run(
            String(c.id),
            rid,
            String(c.authorUid || ''),
            String(c.authorName || ''),
            String(c.authorUsername || ''),
            String(c.authorPhoto || ''),
            String(c.text || ''),
            String(c.replyToId || ''),
            String(c.replyToUsername || ''),
            Number(c.createdAt || t),
          );
        }
      }

      const insertStory = this.db.prepare(
        `INSERT OR REPLACE INTO stories (
          id, author_uid, author_name, author_photo, visibility, type, text,
          media_url, background_color, created_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const s of legacy.stories || []) {
        insertStory.run(
          String(s.id),
          String(s.authorUid),
          String(s.authorName || ''),
          String(s.authorPhoto || ''),
          String(s.visibility || 'public'),
          String(s.type || 'text'),
          String(s.text || ''),
          String(s.mediaUrl || ''),
          String(s.backgroundColor || 'from-teal-700 to-slate-900'),
          Number(s.createdAt || t),
          Number(s.expiresAt || t + 86400000),
        );
      }

      const insertStoryView = this.db.prepare(
        'INSERT OR IGNORE INTO story_views (story_id, viewer_uid, viewer_name, viewed_at) VALUES (?, ?, ?, ?)',
      );
      for (const [sid, list] of Object.entries(legacy.storyViews || {})) {
        for (const v of list || []) {
          insertStoryView.run(sid, String(v.viewerUid), String(v.viewerName || ''), Number(v.viewedAt || t));
        }
      }

      const insertLive = this.db.prepare(
        `INSERT OR REPLACE INTO live_streams (
          id, host_uid, host_name, host_username, host_photo, title, topic, status,
          viewer_count, likes_count, has_video, has_audio, started_at, ended_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const ls of legacy.liveStreams || []) {
        insertLive.run(
          String(ls.id),
          String(ls.hostUid),
          String(ls.hostName || ''),
          String(ls.hostUsername || ''),
          String(ls.hostPhoto || ''),
          String(ls.title || ''),
          String(ls.topic || ''),
          String(ls.status || 'live'),
          Number(ls.viewerCount || 1),
          Number(ls.likesCount || 0),
          ls.hasVideo === false ? 0 : 1,
          ls.hasAudio === false ? 0 : 1,
          Number(ls.startedAt || t),
          ls.endedAt ? Number(ls.endedAt) : null,
          Number(ls.updatedAt || t),
        );
      }

      const insertLiveCmt = this.db.prepare(
        `INSERT OR REPLACE INTO live_comments (
          id, stream_id, author_uid, author_name, author_username, author_photo,
          text, is_heart_burst, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const [sid, list] of Object.entries(legacy.liveComments || {})) {
        for (const c of list || []) {
          insertLiveCmt.run(
            String(c.id),
            sid,
            String(c.authorUid || ''),
            String(c.authorName || ''),
            String(c.authorUsername || ''),
            String(c.authorPhoto || ''),
            String(c.text || ''),
            c.isHeartBurst ? 1 : 0,
            Number(c.createdAt || t),
          );
        }
      }

      const insertFollow = this.db.prepare(
        `INSERT OR IGNORE INTO follows (
          follower_uid, target_uid, follower_display_name, follower_username, follower_photo_url,
          target_display_name, target_username, target_photo_url, followed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const [fUid, list] of Object.entries(legacy.followingByUid || {})) {
        const followerProf = (legacy.profiles || {})[fUid];
        if (!followerProf) continue;
        for (const item of list || []) {
          const targetUid = String(item.targetUid || '');
          if (!(legacy.profiles || {})[targetUid]) continue;
          insertFollow.run(
            fUid,
            targetUid,
            String(followerProf.displayName || ''),
            String(followerProf.username || ''),
            String(followerProf.photoUrl || ''),
            String(item.displayName || ''),
            String(item.username || ''),
            String(item.photoUrl || ''),
            Number(item.followedAt || t),
          );
        }
      }

      const insertSaved = this.db.prepare(
        `INSERT OR IGNORE INTO saved_items (
          owner_uid, item_id, item_type, media_url, caption, author_uid, author_username, saved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const [ownerUid, list] of Object.entries(legacy.savedByUid || {})) {
        for (const s of list || []) {
          insertSaved.run(
            ownerUid,
            String(s.itemId),
            s.itemType === 'reel' ? 'reel' : 'post',
            String(s.mediaUrl || ''),
            String(s.caption || ''),
            String(s.authorUid || ''),
            String(s.authorUsername || ''),
            Number(s.savedAt || t),
          );
        }
      }

      const insertBlocked = this.db.prepare(
        'INSERT OR IGNORE INTO blocked_users (owner_uid, blocked_uid, display_name, reason, blocked_at) VALUES (?, ?, ?, ?, ?)',
      );
      for (const [ownerUid, list] of Object.entries(legacy.blockedByUid || {})) {
        for (const b of list || []) {
          insertBlocked.run(
            ownerUid,
            String(b.blockedUid),
            String(b.displayName || ''),
            String(b.reason || ''),
            Number(b.blockedAt || t),
          );
        }
      }

      const insertNotif = this.db.prepare(
        `INSERT OR REPLACE INTO notifications (
          id, recipient_uid, actor_uid, actor_name, actor_username, actor_photo,
          type, target_type, target_id, preview_text, media_thumb, read, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const [rUid, list] of Object.entries(legacy.notificationsByUid || {})) {
        for (const n of list || []) {
          insertNotif.run(
            String(n.id),
            rUid,
            String(n.actorUid || ''),
            String(n.actorName || ''),
            String(n.actorUsername || ''),
            String(n.actorPhoto || ''),
            String(n.type || 'like'),
            String(n.targetType || 'post'),
            String(n.targetId || ''),
            String(n.previewText || ''),
            String(n.mediaThumb || ''),
            n.read ? 1 : 0,
            Number(n.createdAt || t),
          );
        }
      }

      const insertCall = this.db.prepare(
        `INSERT OR REPLACE INTO calls (
          id, caller_uid, caller_name, caller_photo, callee_uid, callee_name, callee_photo,
          call_type, status, offer_sdp, answer_sdp, duration_sec, started_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const c of legacy.calls || []) {
        insertCall.run(
          String(c.id),
          String(c.callerUid || ''),
          String(c.callerName || ''),
          String(c.callerPhoto || ''),
          String(c.calleeUid || ''),
          String(c.calleeName || ''),
          String(c.calleePhoto || ''),
          c.callType === 'video' ? 'video' : 'audio',
          String(c.status || 'ended'),
          String(c.offerSdp || ''),
          String(c.answerSdp || ''),
          Number(c.durationSec || 0),
          Number(c.startedAt || t),
          Number(c.updatedAt || t),
        );
      }

      const insertReport = this.db.prepare(
        'INSERT OR REPLACE INTO reports (id, reporter_uid, reported_uid, conversation_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      );
      for (const rep of legacy.reports || []) {
        insertReport.run(
          String(rep.id),
          String(rep.reporterUid || ''),
          String(rep.reportedUid || ''),
          String(rep.conversationId || ''),
          String(rep.reason || ''),
          String(rep.details || ''),
          Number(rep.createdAt || t),
        );
      }
    });
  }

  getAdminAuth(): StoredAdminAuth | null {
    const row = this.db
      .prepare('SELECT salt, hash, updated_at, updated_by FROM admin_auth WHERE id = 1')
      .get() as DbRow | undefined;
    if (!row || typeof row.salt !== 'string' || typeof row.hash !== 'string') return null;
    return {
      salt: row.salt,
      hash: row.hash,
      updatedAt: String(row.updated_at || ''),
      updatedBy: String(row.updated_by || ''),
    };
  }

  claimAdminAuth(record: StoredAdminAuth): boolean {
    const info = this.db
      .prepare(
        'INSERT OR IGNORE INTO admin_auth (id, salt, hash, updated_at, updated_by) VALUES (1, ?, ?, ?, ?)',
      )
      .run(record.salt, record.hash, record.updatedAt, record.updatedBy);
    return Number(info.changes) > 0;
  }

  updateAdminAuth(record: StoredAdminAuth) {
    this.db
      .prepare(
        `INSERT INTO admin_auth (id, salt, hash, updated_at, updated_by)
         VALUES (1, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           salt = excluded.salt,
           hash = excluded.hash,
           updated_at = excluded.updated_at,
           updated_by = excluded.updated_by`,
      )
      .run(record.salt, record.hash, record.updatedAt, record.updatedBy);
  }

  recordMediaAsset(input: {
    fileKey: string;
    ownerUid: string;
    mimeType: string;
    originalName: string;
    sizeBytes: number;
  }) {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO media_assets (
          file_key, owner_uid, mime_type, original_name, size_bytes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.fileKey,
        input.ownerUid,
        input.mimeType,
        input.originalName,
        input.sizeBytes,
        nowMs(),
      );
  }

  hasProfile(uid: string): boolean {
    const row = this.db.prepare('SELECT 1 FROM users WHERE uid = ?').get(uid);
    return Boolean(row);
  }

  submitSignup(input: { displayName?: string; username?: string; email?: string; password?: string }) {
    const displayName = trunc((input.displayName || '').trim(), 64);
    const email = trunc((input.email || '').trim().toLowerCase(), 254);
    const password = typeof input.password === 'string' ? input.password : '';
    if (!displayName) {
      throw Object.assign(new Error('Display name is required.'), { status: 400 });
    }
    if (password.length < 6 || password.length > 128) {
      throw Object.assign(new Error('Password must be at least 6 characters long.'), { status: 400 });
    }
    const username = normalizeUser(input.username || displayName);
    if (username === 'admin' || (email && email === this.adminEmail)) {
      throw Object.assign(new Error('This username or email is reserved for the administrator.'), { status: 400 });
    }

    const existingUsername =
      this.db.prepare('SELECT 1 FROM users WHERE lower(username) = ?').get(username) ||
      this.db
        .prepare("SELECT 1 FROM signup_requests WHERE status != 'rejected' AND lower(username) = ?")
        .get(username);
    if (existingUsername) {
      throw Object.assign(new Error('Username is already taken. Please pick another.'), { status: 409 });
    }

    if (email) {
      const existingEmail =
        this.db.prepare('SELECT 1 FROM users WHERE lower(email) = ?').get(email) ||
        this.db
          .prepare("SELECT 1 FROM signup_requests WHERE status != 'rejected' AND lower(email) = ?")
          .get(email);
      if (existingEmail) {
        throw Object.assign(new Error('An account with this email already exists.'), { status: 409 });
      }
    }

    const uid = `user_${crypto.randomUUID().slice(0, 12)}`;
    const t = nowMs();
    const { salt, hash } = hashUserPassword(password);

    this.tx(() => {
      this.db
        .prepare('INSERT INTO user_credentials (uid, salt, hash, updated_at) VALUES (?, ?, ?, ?)')
        .run(uid, salt, hash, t);
      this.db
        .prepare(
          `INSERT INTO signup_requests (
            uid, email, display_name, username, photo_url, auth_provider, status, reviewed_by, reviewed_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, '', 'email', 'pending', '', NULL, ?, ?)`,
        )
        .run(uid, email, displayName, username, t, t);
    });

    const row = this.db.prepare('SELECT * FROM signup_requests WHERE uid = ?').get(uid) as DbRow;
    return rowToSignup(row);
  }

  authenticateUser(
    identifier: string,
    password: string,
  ):
    | { status: 'approved'; uid: string }
    | { status: 'pending' | 'rejected'; uid: string; request: Record<string, unknown> }
    | null {
    const needle = identifier.trim().toLowerCase().replace(/^@/, '');
    if (!needle || !password) return null;

    let matchedUid = '';
    const userMatch = this.db
      .prepare(
        'SELECT uid FROM users WHERE uid != ? AND (lower(username) = ? OR (email != \'\' AND lower(email) = ?)) LIMIT 1',
      )
      .get(ADMIN_WORKSPACE_UID, needle, needle) as { uid?: string } | undefined;

    if (userMatch?.uid) {
      matchedUid = userMatch.uid;
    } else {
      const reqMatch = this.db
        .prepare(
          'SELECT uid FROM signup_requests WHERE lower(username) = ? OR (email != \'\' AND lower(email) = ?) ORDER BY created_at DESC LIMIT 1',
        )
        .get(needle, needle) as { uid?: string } | undefined;
      if (reqMatch?.uid) matchedUid = reqMatch.uid;
    }

    if (!matchedUid) return null;

    const credRow = this.db
      .prepare('SELECT salt, hash FROM user_credentials WHERE uid = ?')
      .get(matchedUid) as { salt: string; hash: string } | undefined;
    if (!verifyUserPassword(password, credRow)) return null;

    if (this.hasProfile(matchedUid)) {
      return { status: 'approved', uid: matchedUid };
    }
    const reqRow = this.db.prepare('SELECT * FROM signup_requests WHERE uid = ?').get(matchedUid) as
      | DbRow
      | undefined;
    if (reqRow) {
      const reqStatus = reqRow.status === 'rejected' ? 'rejected' : 'pending';
      return { status: reqStatus, uid: matchedUid, request: rowToSignup(reqRow) };
    }
    return null;
  }

  seedAndLoginExample() {
    const t = nowMs();

    this.tx(() => {
      if (!this.hasProfile('user_elena_v')) {
        this.db
          .prepare(
            `INSERT INTO users (
              uid, user_code, username, display_name, email, photo_url, bio, website,
              is_online, last_seen, show_online_status, show_read_receipts, discoverable,
              theme, chat_wallpaper, sound_notifications, desktop_notifications,
              message_preview_notifications, allow_group_invites,
              followers_count, following_count, posts_count, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, '', 1, ?, 1, 1, 1, 'light', 'default', 1, 0, 1, 'everyone', 1, 1, 1, ?, ?)`,
          )
          .run(
            'user_elena_v',
            'VSP-ELENA1',
            'elena_v',
            'Elena Vance',
            'elena@example.com',
            '/src/assets/images/avatar_preset_one_1796816677254.jpg',
            'Architecture & 35mm light.',
            t,
            t - 86400000,
            t,
          );
      }

      if (!this.hasProfile('user_marcus_k')) {
        this.db
          .prepare(
            `INSERT INTO users (
              uid, user_code, username, display_name, email, photo_url, bio, website,
              is_online, last_seen, show_online_status, show_read_receipts, discoverable,
              theme, chat_wallpaper, sound_notifications, desktop_notifications,
              message_preview_notifications, allow_group_invites,
              followers_count, following_count, posts_count, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, '', 1, ?, 1, 1, 1, 'light', 'default', 1, 0, 1, 'everyone', 1, 1, 1, ?, ?)`,
          )
          .run(
            'user_marcus_k',
            'VSP-MARCUS',
            'marcus_k',
            'Marcus Kim',
            'marcus@example.com',
            '/src/assets/images/group_cover_studio_1796816678360.jpg',
            'Design director · Coastal films',
            t - 120000,
            t - 86400000,
            t,
          );
      }

      const exampleConvId = dmId('user_elena_v', 'user_marcus_k');
      const convExists = this.db
        .prepare('SELECT 1 FROM conversations WHERE id = ?')
        .get(exampleConvId);
      if (!convExists) {
        this.db
          .prepare(
            `INSERT INTO conversations (
              id, type, name, description, photo_url, announcement, announcement_by, created_by,
              member_count, last_message_text, last_message_sender_id, last_message_at,
              pinned_message_id, pinned_message_text, pinned_by, created_at, updated_at
            ) VALUES (?, 'direct', '', '', '', '', '', 'user_elena_v', 2, ?, 'user_marcus_k', ?, '', '', '', ?, ?)`,
          )
          .run(
            exampleConvId,
            'Welcome to TO SAY! Ready to share the new reel?',
            t - 360000,
            t - 7200000,
            t - 360000,
          );

        const insMem = this.db.prepare(
          `INSERT OR IGNORE INTO conversation_members (
            conversation_id, uid, role, display_name, username, photo_url, is_typing, typing_at, last_read_at, joined_at
          ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
        );
        insMem.run(
          exampleConvId,
          'user_elena_v',
          'admin',
          'Elena Vance',
          'elena_v',
          '/src/assets/images/avatar_preset_one_1796816677254.jpg',
          t,
          t,
          t - 7200000,
        );
        insMem.run(
          exampleConvId,
          'user_marcus_k',
          'member',
          'Marcus Kim',
          'marcus_k',
          '/src/assets/images/group_cover_studio_1796816678360.jpg',
          t,
          t,
          t - 7200000,
        );

        this.db
          .prepare(
            `INSERT OR IGNORE INTO messages (
              id, conversation_id, sender_id, sender_name, sender_photo, type, text,
              media_url, media_name, media_size, media_mime, duration_sec,
              reply_to_id, reply_to_text, reply_to_sender, forwarded_from,
              edited, deleted, pinned, reactions_json, created_at, updated_at
            ) VALUES ('msg_example_1', ?, 'user_marcus_k', 'Marcus Kim', ?, 'text', ?, '', '', 0, '', 0, '', '', '', '', 0, 0, 0, '{}', ?, ?)`,
          )
          .run(
            exampleConvId,
            '/src/assets/images/group_cover_studio_1796816678360.jpg',
            'Welcome to TO SAY! Ready to share the new reel?',
            t - 360000,
            t - 360000,
          );

        const insChat = this.db.prepare(
          `INSERT OR IGNORE INTO user_chats (
            owner_uid, conversation_id, type, title, photo_url, peer_uid,
            last_message_text, last_message_sender_id, last_message_at,
            unread_count, archived, muted, pinned_chat, updated_at
          ) VALUES (?, ?, 'direct', ?, ?, ?, ?, 'user_marcus_k', ?, ?, 0, 0, 0, ?)`,
        );
        insChat.run(
          'user_elena_v',
          exampleConvId,
          'Marcus Kim',
          '/src/assets/images/group_cover_studio_1796816678360.jpg',
          'user_marcus_k',
          'Welcome to TO SAY! Ready to share the new reel?',
          t - 360000,
          1,
          t - 360000,
        );
        insChat.run(
          'user_marcus_k',
          exampleConvId,
          'Elena Vance',
          '/src/assets/images/avatar_preset_one_1796816677254.jpg',
          'user_elena_v',
          'Welcome to TO SAY! Ready to share the new reel?',
          t - 360000,
          0,
          t - 360000,
        );
      }

      const postExists = this.db.prepare("SELECT 1 FROM posts WHERE id = 'post_example_1'").get();
      if (!postExists) {
        this.db
          .prepare(
            `INSERT INTO posts (
              id, author_uid, author_name, author_username, author_photo, media_type,
              media_urls_json, caption, location, hashtags_json, mentions_json,
              likes_count, comments_count, visibility, hide_likes, comments_disabled,
              created_at, updated_at
            ) VALUES (
              'post_example_1', 'user_elena_v', 'Elena Vance', 'elena_v', ?, 'image',
              ?, ?, 'Kyoto Studio', ?, '[]', 1, 0, 'public', 0, 0, ?, ?
            )`,
          )
          .run(
            '/src/assets/images/avatar_preset_one_1796816677254.jpg',
            JSON.stringify(['/src/assets/images/social_preset_architecture_1796827619360.jpg']),
            'Golden hour shadows across raw concrete and cedar. #architecture #design #goldenhour',
            JSON.stringify(['architecture', 'design', 'goldenhour']),
            t - 1800000,
            t - 1800000,
          );
        this.db
          .prepare(
            `INSERT OR IGNORE INTO post_likes (post_id, uid, username, display_name, photo_url, created_at)
             VALUES ('post_example_1', 'user_marcus_k', 'marcus_k', 'Marcus Kim', ?, ?)`,
          )
          .run('/src/assets/images/group_cover_studio_1796816678360.jpg', t - 1200000);
      }

      const storyExists = this.db.prepare("SELECT 1 FROM stories WHERE id = 'story_example_1'").get();
      if (!storyExists) {
        this.db
          .prepare(
            `INSERT INTO stories (
              id, author_uid, author_name, author_photo, visibility, type, text,
              media_url, background_color, created_at, expires_at
            ) VALUES (
              'story_example_1', 'user_marcus_k', 'Marcus Kim', ?, 'public', 'image',
              'Morning espresso & storyboard notes', ?, 'from-teal-700 to-slate-900', ?, ?
            )`,
          )
          .run(
            '/src/assets/images/group_cover_studio_1796816678360.jpg',
            '/src/assets/images/social_preset_coffee_1796827619710.jpg',
            t - 900000,
            t + 23 * 3600 * 1000,
          );
      }

      this.db
        .prepare(
          `INSERT OR IGNORE INTO follows (
            follower_uid, target_uid, follower_display_name, follower_username, follower_photo_url,
            target_display_name, target_username, target_photo_url, followed_at
          ) VALUES (
            'user_elena_v', 'user_marcus_k', 'Elena Vance', 'elena_v', ?,
            'Marcus Kim', 'marcus_k', ?, ?
          )`,
        )
        .run(
          '/src/assets/images/avatar_preset_one_1796816677254.jpg',
          '/src/assets/images/group_cover_studio_1796816678360.jpg',
          t - 7200000,
        );
    });

    const elenaRow = this.db.prepare('SELECT * FROM users WHERE uid = ?').get('user_elena_v') as DbRow;
    return { uid: 'user_elena_v', profile: rowToProfile(elenaRow) };
  }

  removeExampleUsers() {
    const exampleConvId = dmId('user_elena_v', 'user_marcus_k');
    this.tx(() => {
      for (const exUid of EXAMPLE_USER_UIDS) {
        this.db.prepare('DELETE FROM user_credentials WHERE uid = ?').run(exUid);
        this.db.prepare('DELETE FROM signup_requests WHERE uid = ?').run(exUid);
        this.db.prepare('DELETE FROM notifications WHERE actor_uid = ? OR recipient_uid = ?').run(exUid, exUid);
        this.db.prepare('DELETE FROM calls WHERE caller_uid = ? OR callee_uid = ?').run(exUid, exUid);
        this.db.prepare('DELETE FROM user_chats WHERE owner_uid = ? OR peer_uid = ?').run(exUid, exUid);
        this.db.prepare('DELETE FROM users WHERE uid = ?').run(exUid);
      }

      this.db.prepare('DELETE FROM conversations WHERE id = ?').run(exampleConvId);
      const convRows = this.db.prepare('SELECT id FROM conversations').all() as { id: string }[];
      for (const c of convRows) {
        const memCount = (
          this.db
            .prepare('SELECT COUNT(*) AS cnt FROM conversation_members WHERE conversation_id = ?')
            .get(c.id) as { cnt: number }
        ).cnt;
        if (memCount === 0) {
          this.db.prepare('DELETE FROM conversations WHERE id = ?').run(c.id);
        }
      }

      // Reconcile counts on remaining users
      this.db.exec(`
        UPDATE users SET
          followers_count = (SELECT COUNT(*) FROM follows WHERE target_uid = users.uid),
          following_count = (SELECT COUNT(*) FROM follows WHERE follower_uid = users.uid),
          posts_count = (SELECT COUNT(*) FROM posts WHERE author_uid = users.uid)
                      + (SELECT COUNT(*) FROM reels WHERE author_uid = users.uid);
        UPDATE posts SET
          likes_count = (SELECT COUNT(*) FROM post_likes WHERE post_id = posts.id);
        UPDATE reels SET
          likes_count = (SELECT COUNT(*) FROM reel_likes WHERE reel_id = reels.id);
      `);
    });

    return { ok: true, removed: true };
  }

  decideSignup(requestUid: string, decision: 'approved' | 'rejected', adminEmail: string) {
    const reqRow = this.db
      .prepare('SELECT * FROM signup_requests WHERE uid = ?')
      .get(requestUid) as DbRow | undefined;
    if (!reqRow) {
      throw Object.assign(new Error('Sign-up request not found.'), { status: 404 });
    }
    const t = nowMs();
    const reviewer = trunc(adminEmail || this.adminEmail, 254);

    this.tx(() => {
      this.db
        .prepare(
          'UPDATE signup_requests SET status = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE uid = ?',
        )
        .run(decision, reviewer, t, t, requestUid);

      if (decision === 'approved' && !this.hasProfile(requestUid)) {
        const displayName = trunc(reqRow.display_name, 64) || 'TO SAY User';
        const username = normalizeUser(reqRow.username || displayName);
        const email = trunc(reqRow.email, 254);
        this.db
          .prepare(
            `INSERT INTO users (
              uid, user_code, username, display_name, email, photo_url, bio, website,
              is_online, last_seen, show_online_status, show_read_receipts, discoverable,
              theme, chat_wallpaper, sound_notifications, desktop_notifications,
              message_preview_notifications, allow_group_invites,
              followers_count, following_count, posts_count, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'Available on TO SAY', '', 1, ?, 1, 1, 1, 'light', 'default', 1, 0, 1, 'everyone', 0, 0, 0, ?, ?)`,
          )
          .run(
            requestUid,
            userCode(requestUid),
            username,
            displayName,
            email,
            trunc(reqRow.photo_url, 512),
            t,
            t,
            t,
          );
      }
    });

    const updated = this.db.prepare('SELECT * FROM signup_requests WHERE uid = ?').get(requestUid) as DbRow;
    return rowToSignup(updated);
  }

  private loadAllProfiles(): Record<string, unknown>[] {
    const rows = this.db
      .prepare('SELECT * FROM users ORDER BY created_at DESC')
      .all() as DbRow[];
    return rows.map(rowToProfile);
  }

  getState(rawUid?: string) {
    const hasAccess =
      Boolean(rawUid && rawUid !== ADMIN_WORKSPACE_UID) &&
      (this.hasProfile(String(rawUid)) ||
        Boolean(this.db.prepare('SELECT 1 FROM signup_requests WHERE uid = ?').get(String(rawUid))));

    if (!hasAccess) {
      const nonAdminUsers = (
        this.db
          .prepare('SELECT * FROM users WHERE uid != ? ORDER BY created_at DESC')
          .all(ADMIN_WORKSPACE_UID) as DbRow[]
      ).map(rowToProfile);

      return {
        activeUid: '',
        isAdmin: false,
        activeProfile: null,
        activeAccount: null,
        activeSignupRequest: null,
        signupRequests: [],
        allUsers: nonAdminUsers,
        chats: [],
        blockedList: [],
        stories: [],
        storyViews: {},
        posts: [],
        postLikes: {},
        postComments: {},
        reels: [],
        reelLikes: {},
        reelComments: {},
        liveStreams: [],
        liveComments: {},
        followingList: [],
        followingByUid: {},
        followersByUid: {},
        savedItems: [],
        notifications: [],
        calls: [],
        conversations: {},
        membersByConv: {},
        messagesByConv: {},
      };
    }

    const uid = String(rawUid);
    const activeRow = this.db.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as DbRow | undefined;
    const reqRow = this.db.prepare('SELECT * FROM signup_requests WHERE uid = ?').get(uid) as
      | DbRow
      | undefined;

    const chats = (
      this.db
        .prepare('SELECT * FROM user_chats WHERE owner_uid = ? ORDER BY last_message_at DESC')
        .all(uid) as DbRow[]
    ).map(rowToChatSummary);

    const conversations: Record<string, Record<string, unknown>> = {};
    const membersByConv: Record<string, Record<string, unknown>[]> = {};
    const messagesByConv: Record<string, Record<string, unknown>[]> = {};

    const convRows = this.db
      .prepare(
        `SELECT c.* FROM conversations c
         INNER JOIN user_chats uc ON uc.conversation_id = c.id
         WHERE uc.owner_uid = ?`,
      )
      .all(uid) as DbRow[];
    for (const cRow of convRows) {
      const cid = String(cRow.id);
      conversations[cid] = rowToConversation(cRow);
      membersByConv[cid] = (
        this.db
          .prepare('SELECT * FROM conversation_members WHERE conversation_id = ? ORDER BY joined_at ASC')
          .all(cid) as DbRow[]
      ).map(rowToMember);
      messagesByConv[cid] = (
        this.db
          .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
          .all(cid) as DbRow[]
      ).map(rowToMessage);
    }

    const posts = (
      this.db.prepare('SELECT * FROM posts ORDER BY created_at DESC LIMIT 200').all() as DbRow[]
    ).map(rowToPost);
    const postLikes: Record<string, string[]> = {};
    for (const r of this.db.prepare('SELECT post_id, uid FROM post_likes').all() as {
      post_id: string;
      uid: string;
    }[]) {
      postLikes[r.post_id] = postLikes[r.post_id] || [];
      postLikes[r.post_id].push(r.uid);
    }
    const postComments: Record<string, Record<string, unknown>[]> = {};
    for (const r of this.db
      .prepare('SELECT * FROM post_comments ORDER BY created_at ASC')
      .all() as DbRow[]) {
      const pid = String(r.post_id);
      postComments[pid] = postComments[pid] || [];
      postComments[pid].push(rowToComment(r));
    }

    const reels = (
      this.db.prepare('SELECT * FROM reels ORDER BY created_at DESC LIMIT 200').all() as DbRow[]
    ).map(rowToReel);
    const reelLikes: Record<string, string[]> = {};
    for (const r of this.db.prepare('SELECT reel_id, uid FROM reel_likes').all() as {
      reel_id: string;
      uid: string;
    }[]) {
      reelLikes[r.reel_id] = reelLikes[r.reel_id] || [];
      reelLikes[r.reel_id].push(r.uid);
    }
    const reelComments: Record<string, Record<string, unknown>[]> = {};
    for (const r of this.db
      .prepare('SELECT * FROM reel_comments ORDER BY created_at ASC')
      .all() as DbRow[]) {
      const rid = String(r.reel_id);
      reelComments[rid] = reelComments[rid] || [];
      reelComments[rid].push(rowToComment(r));
    }

    const stories = (
      this.db.prepare('SELECT * FROM stories ORDER BY created_at DESC LIMIT 100').all() as DbRow[]
    ).map(rowToStory);
    const storyViews: Record<string, Record<string, unknown>[]> = {};
    for (const r of this.db
      .prepare('SELECT * FROM story_views ORDER BY viewed_at DESC')
      .all() as DbRow[]) {
      const sid = String(r.story_id);
      storyViews[sid] = storyViews[sid] || [];
      storyViews[sid].push({
        viewerUid: r.viewer_uid,
        viewerName: r.viewer_name,
        viewedAt: r.viewed_at,
      });
    }

    const liveStreams = (
      this.db
        .prepare("SELECT * FROM live_streams WHERE status = 'live' ORDER BY started_at DESC LIMIT 50")
        .all() as DbRow[]
    ).map(rowToLiveStream);
    const liveComments: Record<string, Record<string, unknown>[]> = {};
    for (const r of this.db
      .prepare('SELECT * FROM live_comments ORDER BY created_at ASC')
      .all() as DbRow[]) {
      const sid = String(r.stream_id);
      liveComments[sid] = liveComments[sid] || [];
      liveComments[sid].push(rowToLiveComment(r));
    }

    const followingByUid: Record<string, Record<string, unknown>[]> = {};
    const followersByUid: Record<string, Record<string, unknown>[]> = {};
    for (const f of this.db.prepare('SELECT * FROM follows ORDER BY followed_at DESC').all() as DbRow[]) {
      const fUid = String(f.follower_uid);
      const tUid = String(f.target_uid);
      followingByUid[fUid] = followingByUid[fUid] || [];
      followingByUid[fUid].push({
        targetUid: tUid,
        displayName: f.target_display_name,
        username: f.target_username,
        photoUrl: f.target_photo_url,
        followedAt: f.followed_at,
      });
      followersByUid[tUid] = followersByUid[tUid] || [];
      followersByUid[tUid].push({
        followerUid: fUid,
        displayName: f.follower_display_name,
        username: f.follower_username,
        photoUrl: f.follower_photo_url,
        followedAt: f.followed_at,
      });
    }

    const savedItems = (
      this.db
        .prepare('SELECT * FROM saved_items WHERE owner_uid = ? ORDER BY saved_at DESC')
        .all(uid) as DbRow[]
    ).map((r) => ({
      itemId: r.item_id,
      itemType: r.item_type,
      mediaUrl: r.media_url,
      caption: r.caption,
      authorUid: r.author_uid,
      authorUsername: r.author_username,
      savedAt: r.saved_at,
    }));

    const blockedList = (
      this.db
        .prepare('SELECT * FROM blocked_users WHERE owner_uid = ? ORDER BY blocked_at DESC')
        .all(uid) as DbRow[]
    ).map((r) => ({
      blockedUid: r.blocked_uid,
      displayName: r.display_name,
      reason: r.reason,
      blockedAt: r.blocked_at,
    }));

    const notifications = (
      this.db
        .prepare('SELECT * FROM notifications WHERE recipient_uid = ? ORDER BY created_at DESC LIMIT 100')
        .all(uid) as DbRow[]
    ).map(rowToNotification);

    const calls = (
      this.db
        .prepare('SELECT * FROM calls WHERE caller_uid = ? OR callee_uid = ? ORDER BY started_at DESC LIMIT 50')
        .all(uid, uid) as DbRow[]
    ).map(rowToCall);

    return {
      activeUid: uid,
      isAdmin: false,
      activeProfile: activeRow ? rowToProfile(activeRow) : null,
      activeAccount: activeRow ? rowToAccount(activeRow) : null,
      activeSignupRequest: reqRow ? rowToSignup(reqRow) : null,
      signupRequests: [],
      allUsers: this.loadAllProfiles(),
      chats,
      blockedList,
      stories,
      storyViews,
      posts,
      postLikes,
      postComments,
      reels,
      reelLikes,
      reelComments,
      liveStreams,
      liveComments,
      followingList: followingByUid[uid] || [],
      followingByUid,
      followersByUid,
      savedItems,
      notifications,
      calls,
      conversations,
      membersByConv,
      messagesByConv,
    };
  }

  getAdminOverview() {
    const convRows = this.db
      .prepare('SELECT * FROM conversations ORDER BY last_message_at DESC')
      .all() as DbRow[];
    const conversations = convRows.map(rowToConversation);

    const membersByConv: Record<string, Record<string, unknown>[]> = {};
    for (const m of this.db
      .prepare('SELECT * FROM conversation_members ORDER BY joined_at ASC')
      .all() as DbRow[]) {
      const cid = String(m.conversation_id);
      membersByConv[cid] = membersByConv[cid] || [];
      membersByConv[cid].push(rowToMember(m));
    }

    const messagesByConv: Record<string, Record<string, unknown>[]> = {};
    for (const m of this.db
      .prepare('SELECT * FROM messages ORDER BY created_at ASC')
      .all() as DbRow[]) {
      const cid = String(m.conversation_id);
      messagesByConv[cid] = messagesByConv[cid] || [];
      messagesByConv[cid].push(rowToMessage(m));
    }

    const userRows = this.db.prepare('SELECT * FROM users ORDER BY created_at DESC').all() as DbRow[];
    const accounts = userRows.map(rowToAccount);
    const profiles = userRows.map(rowToProfile);
    const reports = (
      this.db.prepare('SELECT * FROM reports ORDER BY created_at DESC').all() as DbRow[]
    ).map(rowToReport);
    const signupRequests = (
      this.db.prepare('SELECT * FROM signup_requests ORDER BY created_at DESC').all() as DbRow[]
    ).map(rowToSignup);

    return {
      conversations,
      membersByConv,
      messagesByConv,
      accounts,
      profiles,
      reports,
      signupRequests,
    };
  }

  getDatabaseSummary() {
    const sizeBytes = fs.existsSync(this.dbPath) ? fs.statSync(this.dbPath).size : 0;
    const journalRow = this.db.prepare('PRAGMA journal_mode').get() as { journal_mode?: string } | undefined;

    const tables = INSPECTABLE_TABLES.map((meta) => {
      const row = this.db.prepare(`SELECT COUNT(*) AS cnt FROM ${meta.name}`).get() as { cnt: number };
      return {
        name: meta.name,
        label: meta.label,
        description: meta.description,
        rowCount: Number(row?.cnt || 0),
      };
    });

    const totalRows = tables.reduce((sum, item) => sum + item.rowCount, 0);

    return {
      engine: 'SQLite 3',
      journalMode: String(journalRow?.journal_mode || 'wal').toUpperCase(),
      dbFile: path.basename(this.dbPath),
      sizeBytes,
      totalTables: tables.length,
      totalRows,
      tables,
    };
  }

  inspectTable(tableName: string, limitRows = 100) {
    if (!ALLOWED_INSPECT_TABLES.has(tableName)) {
      throw Object.assign(new Error('Invalid or restricted database table name.'), { status: 400 });
    }
    const safeLimit = Math.max(1, Math.min(250, Math.floor(limitRows)));
    const rows = this.db
      .prepare(`SELECT * FROM ${tableName} ORDER BY rowid DESC LIMIT ?`)
      .all(safeLimit) as DbRow[];
    const columns = rows.length > 0
      ? Object.keys(rows[0])
      : (
          this.db.prepare(`PRAGMA table_info(${tableName})`).all() as { name: string }[]
        ).map((c) => c.name);
    return {
      table: tableName,
      columns,
      rows,
    };
  }

  exportDatabaseSnapshot() {
    const tables: Record<string, DbRow[]> = {};
    for (const meta of INSPECTABLE_TABLES) {
      tables[meta.name] = this.db.prepare(`SELECT * FROM ${meta.name}`).all() as DbRow[];
    }
    return {
      exportedAt: new Date().toISOString(),
      engine: 'SQLite 3',
      tables,
    };
  }

  performAction(uid: string, action: string, payload: Record<string, unknown> = {}) {
    const actorRow = this.db.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as DbRow | undefined;
    if (!actorRow) {
      throw Object.assign(new Error('Active workspace profile not found.'), { status: 403 });
    }
    const actor = rowToProfile(actorRow);
    const t = nowMs();

    const pushNotif = (
      recipientUid: string,
      notif: {
        type: 'like' | 'comment' | 'follow' | 'mention' | 'live';
        targetType: 'post' | 'reel' | 'profile' | 'live';
        targetId: string;
        previewText: string;
        mediaThumb?: string;
      },
    ) => {
      if (!recipientUid || recipientUid === uid || !this.hasProfile(recipientUid)) return;
      this.db
        .prepare(
          `INSERT INTO notifications (
            id, recipient_uid, actor_uid, actor_name, actor_username, actor_photo,
            type, target_type, target_id, preview_text, media_thumb, read, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        )
        .run(
          `notif_${crypto.randomUUID().slice(0, 10)}`,
          recipientUid,
          uid,
          String(actor.displayName),
          String(actor.username),
          String(actor.photoUrl || ''),
          notif.type,
          notif.targetType,
          notif.targetId,
          trunc(notif.previewText, 240),
          trunc(notif.mediaThumb || '', 512),
          t,
        );
    };

    switch (action) {
      case 'updateProfile': {
        const nextDisplay = trunc(String(payload.displayName || '').trim() || String(actor.displayName), 64);
        const nextUsername = payload.username ? normalizeUser(payload.username) : String(actor.username);
        const nextBio = typeof payload.bio === 'string' ? trunc(payload.bio.trim(), 240) : String(actor.bio);
        const nextPhoto =
          typeof payload.photoUrl === 'string' ? trunc(payload.photoUrl.trim(), 512) : String(actor.photoUrl);
        const nextWebsite =
          typeof payload.website === 'string' ? trunc(payload.website.trim(), 200) : String(actor.website || '');

        this.tx(() => {
          this.db
            .prepare(
              'UPDATE users SET display_name = ?, username = ?, bio = ?, photo_url = ?, website = ?, updated_at = ? WHERE uid = ?',
            )
            .run(nextDisplay, nextUsername, nextBio, nextPhoto, nextWebsite, t, uid);
          this.db
            .prepare(
              'UPDATE conversation_members SET display_name = ?, username = ?, photo_url = ? WHERE uid = ?',
            )
            .run(nextDisplay, nextUsername, nextPhoto, uid);
          this.db
            .prepare('UPDATE posts SET author_name = ?, author_username = ?, author_photo = ? WHERE author_uid = ?')
            .run(nextDisplay, nextUsername, nextPhoto, uid);
          this.db
            .prepare('UPDATE reels SET author_name = ?, author_username = ?, author_photo = ? WHERE author_uid = ?')
            .run(nextDisplay, nextUsername, nextPhoto, uid);
          this.db
            .prepare('UPDATE stories SET author_name = ?, author_photo = ? WHERE author_uid = ?')
            .run(nextDisplay, nextPhoto, uid);
        });
        return { ok: true };
      }

      case 'updateAccount': {
        this.tx(() => {
          const theme = payload.theme === 'dark' ? 'dark' : payload.theme === 'light' ? 'light' : undefined;
          if (theme) {
            this.db.prepare('UPDATE users SET theme = ?, updated_at = ? WHERE uid = ?').run(theme, t, uid);
          }
          if (typeof payload.chatWallpaper === 'string') {
            this.db
              .prepare('UPDATE users SET chat_wallpaper = ?, updated_at = ? WHERE uid = ?')
              .run(trunc(payload.chatWallpaper, 64), t, uid);
          }
          if (typeof payload.soundNotifications === 'boolean') {
            this.db
              .prepare('UPDATE users SET sound_notifications = ?, updated_at = ? WHERE uid = ?')
              .run(payload.soundNotifications ? 1 : 0, t, uid);
          }
          if (typeof payload.desktopNotifications === 'boolean') {
            this.db
              .prepare('UPDATE users SET desktop_notifications = ?, updated_at = ? WHERE uid = ?')
              .run(payload.desktopNotifications ? 1 : 0, t, uid);
          }
          if (typeof payload.messagePreviewNotifications === 'boolean') {
            this.db
              .prepare('UPDATE users SET message_preview_notifications = ?, updated_at = ? WHERE uid = ?')
              .run(payload.messagePreviewNotifications ? 1 : 0, t, uid);
          }
          if (typeof payload.showOnlineStatus === 'boolean') {
            this.db
              .prepare(
                'UPDATE users SET show_online_status = ?, is_online = ?, updated_at = ? WHERE uid = ?',
              )
              .run(payload.showOnlineStatus ? 1 : 0, payload.showOnlineStatus ? 1 : 0, t, uid);
          }
          if (typeof payload.showReadReceipts === 'boolean') {
            this.db
              .prepare('UPDATE users SET show_read_receipts = ?, updated_at = ? WHERE uid = ?')
              .run(payload.showReadReceipts ? 1 : 0, t, uid);
          }
          if (payload.allowGroupInvites === 'everyone' || payload.allowGroupInvites === 'contacts') {
            this.db
              .prepare('UPDATE users SET allow_group_invites = ?, updated_at = ? WHERE uid = ?')
              .run(payload.allowGroupInvites, t, uid);
          }
        });
        return { ok: true };
      }

      case 'addContact': {
        const targetUid = String(payload.contactUid || '');
        const targetRow = this.db.prepare('SELECT * FROM users WHERE uid = ?').get(targetUid) as
          | DbRow
          | undefined;
        if (targetRow && targetUid !== uid) {
          this.db
            .prepare(
              `INSERT OR REPLACE INTO contacts (
                owner_uid, contact_uid, display_name, username, photo_url, added_at
              ) VALUES (?, ?, ?, ?, ?, ?)`,
            )
            .run(
              uid,
              targetUid,
              String(targetRow.display_name),
              String(targetRow.username),
              String(targetRow.photo_url || ''),
              t,
            );
        }
        return { ok: true };
      }

      case 'removeContact': {
        const targetUid = String(payload.contactUid || '');
        this.db.prepare('DELETE FROM contacts WHERE owner_uid = ? AND contact_uid = ?').run(uid, targetUid);
        return { ok: true };
      }

      case 'setTyping': {
        const cid = String(payload.conversationId || '');
        const isTyping = Boolean(payload.isTyping);
        this.db
          .prepare('UPDATE conversation_members SET is_typing = ?, typing_at = ? WHERE conversation_id = ? AND uid = ?')
          .run(isTyping ? 1 : 0, t, cid, uid);
        return { ok: true };
      }

      case 'getOrCreateDirectChat': {
        const peerUid = String(payload.peerUid || '');
        const peerRow = this.db.prepare('SELECT * FROM users WHERE uid = ?').get(peerUid) as DbRow | undefined;
        if (!peerRow) throw Object.assign(new Error('Recipient not found.'), { status: 404 });
        const peer = rowToProfile(peerRow);
        const cid = dmId(uid, peerUid);

        this.tx(() => {
          let conv = this.db.prepare('SELECT * FROM conversations WHERE id = ?').get(cid) as DbRow | undefined;
          if (!conv) {
            this.db
              .prepare(
                `INSERT INTO conversations (
                  id, type, name, description, photo_url, announcement, announcement_by, created_by,
                  member_count, last_message_text, last_message_sender_id, last_message_at,
                  pinned_message_id, pinned_message_text, pinned_by, created_at, updated_at
                ) VALUES (?, 'direct', '', '', '', '', '', ?, 2, 'Started a conversation', ?, ?, '', '', '', ?, ?)`,
              )
              .run(cid, uid, uid, t, t, t);

            const insMem = this.db.prepare(
              `INSERT OR IGNORE INTO conversation_members (
                conversation_id, uid, role, display_name, username, photo_url, is_typing, typing_at, last_read_at, joined_at
              ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
            );
            insMem.run(
              cid,
              uid,
              'admin',
              String(actor.displayName),
              String(actor.username),
              String(actor.photoUrl || ''),
              t,
              t,
              t,
            );
            insMem.run(
              cid,
              peerUid,
              'member',
              String(peer.displayName),
              String(peer.username),
              String(peer.photoUrl || ''),
              t,
              t,
              t,
            );
            conv = this.db.prepare('SELECT * FROM conversations WHERE id = ?').get(cid) as DbRow;
          }

          const insChat = this.db.prepare(
            `INSERT OR IGNORE INTO user_chats (
              owner_uid, conversation_id, type, title, photo_url, peer_uid,
              last_message_text, last_message_sender_id, last_message_at,
              unread_count, archived, muted, pinned_chat, updated_at
            ) VALUES (?, ?, 'direct', ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)`,
          );
          insChat.run(
            uid,
            cid,
            String(peer.displayName),
            String(peer.photoUrl || ''),
            peerUid,
            String(conv.last_message_text),
            String(conv.last_message_sender_id),
            Number(conv.last_message_at),
            0,
            t,
          );
          insChat.run(
            peerUid,
            cid,
            String(actor.displayName),
            String(actor.photoUrl || ''),
            uid,
            String(conv.last_message_text),
            String(conv.last_message_sender_id),
            Number(conv.last_message_at),
            1,
            t,
          );
        });
        return { conversationId: cid };
      }

      case 'createGroupChat': {
        const cid = `grp_${crypto.randomUUID().slice(0, 12)}`;
        const name = trunc(String(payload.name || '').trim() || 'Untitled Group', 100);
        const description = trunc(String(payload.description || '').trim(), 400);
        const photoUrl = trunc(String(payload.photoUrl || '').trim(), 512);
        const rawIds = Array.isArray(payload.memberUids) ? payload.memberUids : [];
        const uniqueUids = Array.from(new Set([uid, ...rawIds.map(String)])).filter((id) =>
          this.hasProfile(id),
        );
        const preview = trunc(`${actor.displayName} created the group`, 300);

        this.tx(() => {
          this.db
            .prepare(
              `INSERT INTO conversations (
                id, type, name, description, photo_url, announcement, announcement_by, created_by,
                member_count, last_message_text, last_message_sender_id, last_message_at,
                pinned_message_id, pinned_message_text, pinned_by, created_at, updated_at
              ) VALUES (?, 'group', ?, ?, ?, '', '', ?, ?, ?, ?, ?, '', '', '', ?, ?)`,
            )
            .run(cid, name, description, photoUrl, uid, uniqueUids.length, preview, uid, t, t, t);

          const insMem = this.db.prepare(
            `INSERT INTO conversation_members (
              conversation_id, uid, role, display_name, username, photo_url, is_typing, typing_at, last_read_at, joined_at
            ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
          );
          const insChat = this.db.prepare(
            `INSERT INTO user_chats (
              owner_uid, conversation_id, type, title, photo_url, peer_uid,
              last_message_text, last_message_sender_id, last_message_at,
              unread_count, archived, muted, pinned_chat, updated_at
            ) VALUES (?, ?, 'group', ?, ?, '', ?, ?, ?, ?, 0, 0, 0, ?)`,
          );

          for (const memberUid of uniqueUids) {
            const profRow = this.db.prepare('SELECT * FROM users WHERE uid = ?').get(memberUid) as DbRow;
            insMem.run(
              cid,
              memberUid,
              memberUid === uid ? 'admin' : 'member',
              String(profRow.display_name),
              String(profRow.username),
              String(profRow.photo_url || ''),
              t,
              t,
              t,
            );
            insChat.run(memberUid, cid, name, photoUrl, preview, uid, t, memberUid === uid ? 0 : 1, t);
          }

          this.db
            .prepare(
              `INSERT INTO messages (
                id, conversation_id, sender_id, sender_name, sender_photo, type, text,
                media_url, media_name, media_size, media_mime, duration_sec,
                reply_to_id, reply_to_text, reply_to_sender, forwarded_from,
                edited, deleted, pinned, reactions_json, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, 'system', ?, '', '', 0, '', 0, '', '', '', '', 0, 0, 0, '{}', ?, ?)`,
            )
            .run(
              `msg_${crypto.randomUUID().slice(0, 10)}`,
              cid,
              uid,
              String(actor.displayName),
              String(actor.photoUrl || ''),
              preview,
              t,
              t,
            );
        });

        return { conversationId: cid };
      }

      case 'sendMessage': {
        const cid = String(payload.conversationId || '');
        const conv = this.db.prepare('SELECT id FROM conversations WHERE id = ?').get(cid);
        if (!conv) throw Object.assign(new Error('Conversation not found.'), { status: 404 });

        const msgType = String(payload.type || 'text');
        const cleanText = trunc(String(payload.text || '').trim(), 4000);
        const mediaName = trunc(String(payload.mediaName || ''), 255);
        const previewLabel =
          msgType === 'text' || msgType === 'system'
            ? cleanText
            : msgType === 'image'
              ? cleanText || 'Sent a photo'
              : msgType === 'video'
                ? cleanText || 'Sent a video'
                : msgType === 'voice'
                  ? 'Sent a voice message'
                  : msgType === 'audio'
                    ? `Audio: ${mediaName || 'Track'}`
                    : `File: ${mediaName || 'Attachment'}`;
        const cleanPreview = trunc(previewLabel, 300);
        const replyTo = (payload.replyTo as { id?: string; text?: string; senderName?: string } | null) || null;
        const mid = `msg_${crypto.randomUUID().slice(0, 10)}`;

        this.tx(() => {
          this.db
            .prepare(
              `INSERT INTO messages (
                id, conversation_id, sender_id, sender_name, sender_photo, type, text,
                media_url, media_name, media_size, media_mime, duration_sec,
                reply_to_id, reply_to_text, reply_to_sender, forwarded_from,
                edited, deleted, pinned, reactions_json, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, '{}', ?, ?)`,
            )
            .run(
              mid,
              cid,
              uid,
              String(actor.displayName),
              String(actor.photoUrl || ''),
              msgType,
              cleanText,
              trunc(payload.mediaUrl, 512),
              mediaName,
              Math.max(0, Math.floor(Number(payload.mediaSize) || 0)),
              trunc(payload.mediaMime, 128),
              Math.max(0, Number(payload.durationSec) || 0),
              replyTo ? trunc(replyTo.id, 128) : '',
              replyTo ? trunc(replyTo.text || 'Media attachment', 240) : '',
              replyTo ? trunc(replyTo.senderName, 64) : '',
              trunc(payload.forwardedFrom, 64),
              t,
              t,
            );

          this.db
            .prepare(
              'UPDATE conversations SET last_message_text = ?, last_message_sender_id = ?, last_message_at = ?, updated_at = ? WHERE id = ?',
            )
            .run(cleanPreview, uid, t, t, cid);

          this.db
            .prepare(
              `UPDATE user_chats SET
                last_message_text = ?,
                last_message_sender_id = ?,
                last_message_at = ?,
                unread_count = CASE WHEN owner_uid = ? THEN 0 ELSE unread_count + 1 END,
                updated_at = ?
               WHERE conversation_id = ?`,
            )
            .run(cleanPreview, uid, t, uid, t, cid);
        });

        const msgRow = this.db.prepare('SELECT * FROM messages WHERE id = ?').get(mid) as DbRow;
        return { message: rowToMessage(msgRow) };
      }

      case 'editMessage': {
        const cid = String(payload.conversationId || '');
        const mid = String(payload.messageId || '');
        const nextText = trunc(String(payload.newText || '').trim(), 4000);
        this.db
          .prepare(
            'UPDATE messages SET text = ?, edited = 1, updated_at = ? WHERE id = ? AND conversation_id = ? AND sender_id = ?',
          )
          .run(nextText, t, mid, cid, uid);
        return { ok: true };
      }

      case 'deleteMessage': {
        const cid = String(payload.conversationId || '');
        const mid = String(payload.messageId || '');
        this.db
          .prepare(
            "UPDATE messages SET text = 'This message was deleted', deleted = 1, media_url = '', media_name = '', updated_at = ? WHERE id = ? AND conversation_id = ? AND sender_id = ?",
          )
          .run(t, mid, cid, uid);
        return { ok: true };
      }

      case 'toggleReaction': {
        const cid = String(payload.conversationId || '');
        const mid = String(payload.messageId || '');
        const key = String(payload.key || '');
        if (!key) return { ok: true };

        this.tx(() => {
          const row = this.db
            .prepare('SELECT reactions_json FROM messages WHERE id = ? AND conversation_id = ?')
            .get(mid, cid) as { reactions_json?: string } | undefined;
          if (!row) return;
          const reactions = parseJson<Record<string, string[]>>(row.reactions_json, {});
          const arr = Array.isArray(reactions[key]) ? [...reactions[key]] : [];
          const idx = arr.indexOf(uid);
          if (idx >= 0) arr.splice(idx, 1);
          else arr.push(uid);
          if (arr.length === 0) delete reactions[key];
          else reactions[key] = arr;
          this.db
            .prepare('UPDATE messages SET reactions_json = ?, updated_at = ? WHERE id = ?')
            .run(JSON.stringify(reactions), t, mid);
        });
        return { ok: true };
      }

      case 'togglePin': {
        const cid = String(payload.conversationId || '');
        const mid = String(payload.messageId || '');
        this.tx(() => {
          const msgRow = this.db
            .prepare('SELECT pinned, text, media_name FROM messages WHERE id = ? AND conversation_id = ?')
            .get(mid, cid) as { pinned?: number; text?: string; media_name?: string } | undefined;
          if (!msgRow) return;
          const nextPinned = !msgRow.pinned;
          this.db
            .prepare('UPDATE messages SET pinned = ?, updated_at = ? WHERE id = ?')
            .run(nextPinned ? 1 : 0, t, mid);
          this.db
            .prepare(
              'UPDATE conversations SET pinned_message_id = ?, pinned_message_text = ?, pinned_by = ?, updated_at = ? WHERE id = ?',
            )
            .run(
              nextPinned ? mid : '',
              nextPinned ? trunc(msgRow.text || msgRow.media_name || 'Pinned media', 300) : '',
              nextPinned ? String(actor.displayName) : '',
              t,
              cid,
            );
        });
        return { ok: true };
      }

      case 'markRead': {
        const cid = String(payload.conversationId || '');
        this.tx(() => {
          this.db
            .prepare('UPDATE user_chats SET unread_count = 0, updated_at = ? WHERE owner_uid = ? AND conversation_id = ?')
            .run(t, uid, cid);
          this.db
            .prepare('UPDATE conversation_members SET last_read_at = ? WHERE conversation_id = ? AND uid = ?')
            .run(t, cid, uid);
        });
        return { ok: true };
      }

      case 'updateChatFlags': {
        const cid = String(payload.conversationId || '');
        this.tx(() => {
          if (typeof payload.archived === 'boolean') {
            this.db
              .prepare('UPDATE user_chats SET archived = ?, updated_at = ? WHERE owner_uid = ? AND conversation_id = ?')
              .run(payload.archived ? 1 : 0, t, uid, cid);
          }
          if (typeof payload.muted === 'boolean') {
            this.db
              .prepare('UPDATE user_chats SET muted = ?, updated_at = ? WHERE owner_uid = ? AND conversation_id = ?')
              .run(payload.muted ? 1 : 0, t, uid, cid);
          }
          if (typeof payload.pinnedChat === 'boolean') {
            this.db
              .prepare('UPDATE user_chats SET pinned_chat = ?, updated_at = ? WHERE owner_uid = ? AND conversation_id = ?')
              .run(payload.pinnedChat ? 1 : 0, t, uid, cid);
          }
        });
        return { ok: true };
      }

      case 'updateGroupDetails': {
        const cid = String(payload.conversationId || '');
        this.tx(() => {
          const conv = this.db.prepare('SELECT id FROM conversations WHERE id = ?').get(cid);
          if (!conv) return;
          if (typeof payload.name === 'string') {
            const nextName = trunc(payload.name.trim() || 'Group', 100);
            this.db.prepare('UPDATE conversations SET name = ?, updated_at = ? WHERE id = ?').run(nextName, t, cid);
            this.db
              .prepare('UPDATE user_chats SET title = ?, updated_at = ? WHERE conversation_id = ?')
              .run(nextName, t, cid);
          }
          if (typeof payload.description === 'string') {
            this.db
              .prepare('UPDATE conversations SET description = ?, updated_at = ? WHERE id = ?')
              .run(trunc(payload.description.trim(), 400), t, cid);
          }
          if (typeof payload.photoUrl === 'string') {
            const nextPhoto = trunc(payload.photoUrl.trim(), 512);
            this.db
              .prepare('UPDATE conversations SET photo_url = ?, updated_at = ? WHERE id = ?')
              .run(nextPhoto, t, cid);
            this.db
              .prepare('UPDATE user_chats SET photo_url = ?, updated_at = ? WHERE conversation_id = ?')
              .run(nextPhoto, t, cid);
          }
          if (typeof payload.announcement === 'string') {
            const ann = trunc(payload.announcement.trim(), 500);
            const annBy = payload.announcement.trim() ? String(actor.displayName) : '';
            this.db
              .prepare(
                'UPDATE conversations SET announcement = ?, announcement_by = ?, updated_at = ? WHERE id = ?',
              )
              .run(ann, annBy, t, cid);
          }
        });
        return { ok: true };
      }

      case 'addGroupMember': {
        const cid = String(payload.conversationId || '');
        const targetUid = String(payload.targetUid || '');
        const convRow = this.db.prepare('SELECT name, photo_url FROM conversations WHERE id = ?').get(cid) as
          | { name: string; photo_url: string }
          | undefined;
        const targetRow = this.db.prepare('SELECT * FROM users WHERE uid = ?').get(targetUid) as
          | DbRow
          | undefined;
        if (convRow && targetRow) {
          this.tx(() => {
            this.db
              .prepare(
                `INSERT OR REPLACE INTO conversation_members (
                  conversation_id, uid, role, display_name, username, photo_url, is_typing, typing_at, last_read_at, joined_at
                ) VALUES (?, ?, 'member', ?, ?, ?, 0, ?, ?, ?)`,
              )
              .run(
                cid,
                targetUid,
                String(targetRow.display_name),
                String(targetRow.username),
                String(targetRow.photo_url || ''),
                t,
                t,
                t,
              );

            const cnt = (
              this.db
                .prepare('SELECT COUNT(*) AS cnt FROM conversation_members WHERE conversation_id = ?')
                .get(cid) as { cnt: number }
            ).cnt;
            this.db
              .prepare('UPDATE conversations SET member_count = ?, updated_at = ? WHERE id = ?')
              .run(cnt, t, cid);

            this.db
              .prepare(
                `INSERT OR REPLACE INTO user_chats (
                  owner_uid, conversation_id, type, title, photo_url, peer_uid,
                  last_message_text, last_message_sender_id, last_message_at,
                  unread_count, archived, muted, pinned_chat, updated_at
                ) VALUES (?, ?, 'group', ?, ?, '', ?, ?, ?, 1, 0, 0, 0, ?)`,
              )
              .run(
                targetUid,
                cid,
                convRow.name,
                convRow.photo_url,
                `${actor.displayName} added ${String(targetRow.display_name)}`,
                uid,
                t,
                t,
              );
          });
        }
        return { ok: true };
      }

      case 'removeGroupMember': {
        const cid = String(payload.conversationId || '');
        const targetUid = String(payload.targetUid || '');
        this.tx(() => {
          this.db
            .prepare('DELETE FROM conversation_members WHERE conversation_id = ? AND uid = ?')
            .run(cid, targetUid);
          const cnt = (
            this.db
              .prepare('SELECT COUNT(*) AS cnt FROM conversation_members WHERE conversation_id = ?')
              .get(cid) as { cnt: number }
          ).cnt;
          this.db
            .prepare('UPDATE conversations SET member_count = ?, updated_at = ? WHERE id = ?')
            .run(Math.max(1, cnt), t, cid);
          this.db
            .prepare('DELETE FROM user_chats WHERE owner_uid = ? AND conversation_id = ?')
            .run(targetUid, cid);
        });
        return { ok: true };
      }

      case 'toggleGroupAdmin': {
        const cid = String(payload.conversationId || '');
        const targetUid = String(payload.targetUid || '');
        const nextRole = payload.nextRole === 'admin' ? 'admin' : 'member';
        this.db
          .prepare('UPDATE conversation_members SET role = ? WHERE conversation_id = ? AND uid = ?')
          .run(nextRole, cid, targetUid);
        return { ok: true };
      }

      case 'createStory': {
        const sid = `story_${crypto.randomUUID().slice(0, 10)}`;
        this.db
          .prepare(
            `INSERT INTO stories (
              id, author_uid, author_name, author_photo, visibility, type, text,
              media_url, background_color, created_at, expires_at
            ) VALUES (?, ?, ?, ?, 'public', ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            sid,
            uid,
            String(actor.displayName),
            String(actor.photoUrl || ''),
            payload.type === 'image' ? 'image' : 'text',
            trunc(String(payload.text || '').trim(), 400),
            trunc(payload.mediaUrl, 512),
            trunc(payload.backgroundColor || 'from-teal-700 to-slate-900', 64),
            t,
            t + 24 * 3600 * 1000,
          );
        const row = this.db.prepare('SELECT * FROM stories WHERE id = ?').get(sid) as DbRow;
        return { story: rowToStory(row) };
      }

      case 'markStoryViewed': {
        const storyId = String(payload.storyId || '');
        this.db
          .prepare(
            'INSERT OR IGNORE INTO story_views (story_id, viewer_uid, viewer_name, viewed_at) VALUES (?, ?, ?, ?)',
          )
          .run(storyId, uid, String(actor.displayName), t);
        return { ok: true };
      }

      case 'deleteStory': {
        const storyId = String(payload.storyId || '');
        this.db.prepare('DELETE FROM stories WHERE id = ? AND author_uid = ?').run(storyId, uid);
        return { ok: true };
      }

      case 'createPost': {
        const caption = trunc(String(payload.caption || '').trim(), 2200);
        const mediaUrls = Array.isArray(payload.mediaUrls)
          ? payload.mediaUrls.map((u) => trunc(u, 512)).filter(Boolean).slice(0, 10)
          : [];
        if (mediaUrls.length === 0) throw Object.assign(new Error('Media required'), { status: 400 });
        const hashtags = Array.from(
          new Set((caption.match(/#[a-zA-Z0-9_]{1,40}/g) || []).map((h) => h.slice(1).toLowerCase())),
        ).slice(0, 20);
        const mentions = Array.from(
          new Set((caption.match(/@[a-zA-Z0-9_.]{2,32}/g) || []).map((m) => m.slice(1).toLowerCase())),
        ).slice(0, 20);
        const pid = `post_${crypto.randomUUID().slice(0, 10)}`;

        this.tx(() => {
          this.db
            .prepare(
              `INSERT INTO posts (
                id, author_uid, author_name, author_username, author_photo, media_type,
                media_urls_json, caption, location, hashtags_json, mentions_json,
                likes_count, comments_count, visibility, hide_likes, comments_disabled,
                created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'public', ?, ?, ?, ?)`,
            )
            .run(
              pid,
              uid,
              String(actor.displayName),
              String(actor.username),
              String(actor.photoUrl || ''),
              String(payload.mediaType || (mediaUrls.length > 1 ? 'carousel' : 'image')),
              JSON.stringify(mediaUrls),
              caption,
              trunc(payload.location, 100),
              JSON.stringify(hashtags),
              JSON.stringify(mentions),
              payload.hideLikes ? 1 : 0,
              payload.commentsDisabled ? 1 : 0,
              t,
              t,
            );
          this.db.prepare('UPDATE users SET posts_count = posts_count + 1 WHERE uid = ?').run(uid);
        });

        const row = this.db.prepare('SELECT * FROM posts WHERE id = ?').get(pid) as DbRow;
        return { post: rowToPost(row) };
      }

      case 'updatePost': {
        const postId = String(payload.postId || '');
        this.tx(() => {
          if (typeof payload.caption === 'string') {
            this.db
              .prepare('UPDATE posts SET caption = ?, updated_at = ? WHERE id = ? AND author_uid = ?')
              .run(trunc(payload.caption.trim(), 2200), t, postId, uid);
          }
          if (typeof payload.location === 'string') {
            this.db
              .prepare('UPDATE posts SET location = ?, updated_at = ? WHERE id = ? AND author_uid = ?')
              .run(trunc(payload.location.trim(), 100), t, postId, uid);
          }
        });
        return { ok: true };
      }

      case 'deletePost': {
        const postId = String(payload.postId || '');
        this.tx(() => {
          const info = this.db
            .prepare('DELETE FROM posts WHERE id = ? AND author_uid = ?')
            .run(postId, uid);
          if (Number(info.changes) > 0) {
            this.db
              .prepare('UPDATE users SET posts_count = MAX(0, posts_count - 1) WHERE uid = ?')
              .run(uid);
          }
        });
        return { ok: true };
      }

      case 'togglePostLike': {
        const postId = String(payload.postId || '');
        this.tx(() => {
          const post = this.db
            .prepare('SELECT author_uid, media_urls_json FROM posts WHERE id = ?')
            .get(postId) as { author_uid?: string; media_urls_json?: string } | undefined;
          if (!post) return;
          const existing = this.db
            .prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND uid = ?')
            .get(postId, uid);
          if (existing) {
            this.db.prepare('DELETE FROM post_likes WHERE post_id = ? AND uid = ?').run(postId, uid);
            this.db
              .prepare('UPDATE posts SET likes_count = MAX(0, likes_count - 1) WHERE id = ?')
              .run(postId);
          } else {
            this.db
              .prepare(
                'INSERT INTO post_likes (post_id, uid, username, display_name, photo_url, created_at) VALUES (?, ?, ?, ?, ?, ?)',
              )
              .run(
                postId,
                uid,
                String(actor.username),
                String(actor.displayName),
                String(actor.photoUrl || ''),
                t,
              );
            this.db
              .prepare('UPDATE posts SET likes_count = likes_count + 1 WHERE id = ?')
              .run(postId);
            const urls = parseJson<string[]>(post.media_urls_json, []);
            pushNotif(String(post.author_uid || ''), {
              type: 'like',
              targetType: 'post',
              targetId: postId,
              previewText: 'liked your post',
              mediaThumb: urls[0] || '',
            });
          }
        });
        return { ok: true };
      }

      case 'addPostComment': {
        const postId = String(payload.postId || '');
        const text = trunc(String(payload.text || '').trim(), 1000);
        if (text) {
          this.tx(() => {
            const post = this.db
              .prepare('SELECT author_uid, media_urls_json FROM posts WHERE id = ?')
              .get(postId) as { author_uid?: string; media_urls_json?: string } | undefined;
            if (!post) return;
            const replyTo = (payload.replyTo as { id?: string; username?: string } | null) || null;
            this.db
              .prepare(
                `INSERT INTO post_comments (
                  id, post_id, author_uid, author_name, author_username, author_photo,
                  text, reply_to_id, reply_to_username, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .run(
                `cmt_${crypto.randomUUID().slice(0, 10)}`,
                postId,
                uid,
                String(actor.displayName),
                String(actor.username),
                String(actor.photoUrl || ''),
                text,
                replyTo ? trunc(replyTo.id, 128) : '',
                replyTo ? trunc(replyTo.username, 32) : '',
                t,
              );
            this.db
              .prepare('UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?')
              .run(postId);
            const urls = parseJson<string[]>(post.media_urls_json, []);
            pushNotif(String(post.author_uid || ''), {
              type: 'comment',
              targetType: 'post',
              targetId: postId,
              previewText: `commented: "${trunc(text, 80)}"`,
              mediaThumb: urls[0] || '',
            });
          });
        }
        return { ok: true };
      }

      case 'deletePostComment': {
        const postId = String(payload.postId || '');
        const commentId = String(payload.commentId || '');
        this.tx(() => {
          const info = this.db
            .prepare('DELETE FROM post_comments WHERE id = ? AND post_id = ?')
            .run(commentId, postId);
          if (Number(info.changes) > 0) {
            this.db
              .prepare('UPDATE posts SET comments_count = MAX(0, comments_count - 1) WHERE id = ?')
              .run(postId);
          }
        });
        return { ok: true };
      }

      case 'createReel': {
        const caption = trunc(String(payload.caption || '').trim(), 2200);
        const hashtags = Array.from(
          new Set((caption.match(/#[a-zA-Z0-9_]{1,40}/g) || []).map((h) => h.slice(1).toLowerCase())),
        ).slice(0, 20);
        const mentions = Array.from(
          new Set((caption.match(/@[a-zA-Z0-9_.]{2,32}/g) || []).map((m) => m.slice(1).toLowerCase())),
        ).slice(0, 20);
        const rid = `reel_${crypto.randomUUID().slice(0, 10)}`;

        this.tx(() => {
          this.db
            .prepare(
              `INSERT INTO reels (
                id, author_uid, author_name, author_username, author_photo, video_url,
                cover_url, audio_name, caption, hashtags_json, mentions_json,
                duration_sec, likes_count, comments_count, views_count, visibility,
                created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 'public', ?, ?)`,
            )
            .run(
              rid,
              uid,
              String(actor.displayName),
              String(actor.username),
              String(actor.photoUrl || ''),
              trunc(payload.videoUrl, 512),
              trunc(payload.coverUrl, 512),
              trunc(payload.audioName || 'Original Audio', 120),
              caption,
              JSON.stringify(hashtags),
              JSON.stringify(mentions),
              Math.max(0, Math.min(600, Number(payload.durationSec) || 0)),
              t,
              t,
            );
          this.db.prepare('UPDATE users SET posts_count = posts_count + 1 WHERE uid = ?').run(uid);
        });

        const row = this.db.prepare('SELECT * FROM reels WHERE id = ?').get(rid) as DbRow;
        return { reel: rowToReel(row) };
      }

      case 'deleteReel': {
        const reelId = String(payload.reelId || '');
        this.tx(() => {
          const info = this.db
            .prepare('DELETE FROM reels WHERE id = ? AND author_uid = ?')
            .run(reelId, uid);
          if (Number(info.changes) > 0) {
            this.db
              .prepare('UPDATE users SET posts_count = MAX(0, posts_count - 1) WHERE uid = ?')
              .run(uid);
          }
        });
        return { ok: true };
      }

      case 'toggleReelLike': {
        const reelId = String(payload.reelId || '');
        this.tx(() => {
          const reel = this.db
            .prepare('SELECT author_uid, cover_url FROM reels WHERE id = ?')
            .get(reelId) as { author_uid?: string; cover_url?: string } | undefined;
          if (!reel) return;
          const existing = this.db
            .prepare('SELECT 1 FROM reel_likes WHERE reel_id = ? AND uid = ?')
            .get(reelId, uid);
          if (existing) {
            this.db.prepare('DELETE FROM reel_likes WHERE reel_id = ? AND uid = ?').run(reelId, uid);
            this.db
              .prepare('UPDATE reels SET likes_count = MAX(0, likes_count - 1) WHERE id = ?')
              .run(reelId);
          } else {
            this.db
              .prepare(
                'INSERT INTO reel_likes (reel_id, uid, username, display_name, photo_url, created_at) VALUES (?, ?, ?, ?, ?, ?)',
              )
              .run(
                reelId,
                uid,
                String(actor.username),
                String(actor.displayName),
                String(actor.photoUrl || ''),
                t,
              );
            this.db
              .prepare('UPDATE reels SET likes_count = likes_count + 1 WHERE id = ?')
              .run(reelId);
            pushNotif(String(reel.author_uid || ''), {
              type: 'like',
              targetType: 'reel',
              targetId: reelId,
              previewText: 'liked your reel',
              mediaThumb: String(reel.cover_url || ''),
            });
          }
        });
        return { ok: true };
      }

      case 'addReelComment': {
        const reelId = String(payload.reelId || '');
        const text = trunc(String(payload.text || '').trim(), 1000);
        if (text) {
          this.tx(() => {
            const reel = this.db
              .prepare('SELECT author_uid, cover_url FROM reels WHERE id = ?')
              .get(reelId) as { author_uid?: string; cover_url?: string } | undefined;
            if (!reel) return;
            const replyTo = (payload.replyTo as { id?: string; username?: string } | null) || null;
            this.db
              .prepare(
                `INSERT INTO reel_comments (
                  id, reel_id, author_uid, author_name, author_username, author_photo,
                  text, reply_to_id, reply_to_username, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .run(
                `rcmt_${crypto.randomUUID().slice(0, 10)}`,
                reelId,
                uid,
                String(actor.displayName),
                String(actor.username),
                String(actor.photoUrl || ''),
                text,
                replyTo ? trunc(replyTo.id, 128) : '',
                replyTo ? trunc(replyTo.username, 32) : '',
                t,
              );
            this.db
              .prepare('UPDATE reels SET comments_count = comments_count + 1 WHERE id = ?')
              .run(reelId);
            pushNotif(String(reel.author_uid || ''), {
              type: 'comment',
              targetType: 'reel',
              targetId: reelId,
              previewText: `commented on your reel: "${trunc(text, 80)}"`,
              mediaThumb: String(reel.cover_url || ''),
            });
          });
        }
        return { ok: true };
      }

      case 'deleteReelComment': {
        const reelId = String(payload.reelId || '');
        const commentId = String(payload.commentId || '');
        this.tx(() => {
          const info = this.db
            .prepare('DELETE FROM reel_comments WHERE id = ? AND reel_id = ?')
            .run(commentId, reelId);
          if (Number(info.changes) > 0) {
            this.db
              .prepare('UPDATE reels SET comments_count = MAX(0, comments_count - 1) WHERE id = ?')
              .run(reelId);
          }
        });
        return { ok: true };
      }

      case 'incrementReelView': {
        const reelId = String(payload.reelId || '');
        this.db.prepare('UPDATE reels SET views_count = views_count + 1 WHERE id = ?').run(reelId);
        return { ok: true };
      }

      case 'toggleSave': {
        const itemId = String(payload.itemId || '');
        this.tx(() => {
          const existing = this.db
            .prepare('SELECT 1 FROM saved_items WHERE owner_uid = ? AND item_id = ?')
            .get(uid, itemId);
          if (existing) {
            this.db
              .prepare('DELETE FROM saved_items WHERE owner_uid = ? AND item_id = ?')
              .run(uid, itemId);
          } else {
            this.db
              .prepare(
                `INSERT INTO saved_items (
                  owner_uid, item_id, item_type, media_url, caption, author_uid, author_username, saved_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .run(
                uid,
                itemId,
                payload.itemType === 'reel' ? 'reel' : 'post',
                trunc(payload.mediaUrl, 512),
                trunc(payload.caption, 300),
                String(payload.authorUid || ''),
                trunc(payload.authorUsername, 32),
                t,
              );
          }
        });
        return { ok: true };
      }

      case 'followUser': {
        const targetUid = String(payload.targetUid || '');
        if (!targetUid || targetUid === uid) return { ok: true };
        const targetRow = this.db.prepare('SELECT * FROM users WHERE uid = ?').get(targetUid) as
          | DbRow
          | undefined;
        if (!targetRow) return { ok: true };

        this.tx(() => {
          const info = this.db
            .prepare(
              `INSERT OR IGNORE INTO follows (
                follower_uid, target_uid, follower_display_name, follower_username, follower_photo_url,
                target_display_name, target_username, target_photo_url, followed_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              uid,
              targetUid,
              String(actor.displayName),
              String(actor.username),
              String(actor.photoUrl || ''),
              String(targetRow.display_name),
              String(targetRow.username),
              String(targetRow.photo_url || ''),
              t,
            );
          if (Number(info.changes) > 0) {
            this.db
              .prepare('UPDATE users SET following_count = following_count + 1 WHERE uid = ?')
              .run(uid);
            this.db
              .prepare('UPDATE users SET followers_count = followers_count + 1 WHERE uid = ?')
              .run(targetUid);
            pushNotif(targetUid, {
              type: 'follow',
              targetType: 'profile',
              targetId: uid,
              previewText: 'started following you',
            });
          }
        });
        return { ok: true };
      }

      case 'unfollowUser': {
        const targetUid = String(payload.targetUid || '');
        this.tx(() => {
          const info = this.db
            .prepare('DELETE FROM follows WHERE follower_uid = ? AND target_uid = ?')
            .run(uid, targetUid);
          if (Number(info.changes) > 0) {
            this.db
              .prepare('UPDATE users SET following_count = MAX(0, following_count - 1) WHERE uid = ?')
              .run(uid);
            this.db
              .prepare('UPDATE users SET followers_count = MAX(0, followers_count - 1) WHERE uid = ?')
              .run(targetUid);
          }
        });
        return { ok: true };
      }

      case 'blockUser': {
        const targetUid = String(payload.targetUid || '');
        const targetRow = this.db.prepare('SELECT display_name FROM users WHERE uid = ?').get(targetUid) as
          | { display_name?: string }
          | undefined;
        if (targetRow) {
          this.db
            .prepare(
              `INSERT OR IGNORE INTO blocked_users (
                owner_uid, blocked_uid, display_name, reason, blocked_at
              ) VALUES (?, ?, ?, ?, ?)`,
            )
            .run(
              uid,
              targetUid,
              String(targetRow.display_name || ''),
              trunc(payload.reason || 'Blocked by user', 240),
              t,
            );
        }
        return { ok: true };
      }

      case 'unblockUser': {
        const targetUid = String(payload.targetUid || '');
        this.db
          .prepare('DELETE FROM blocked_users WHERE owner_uid = ? AND blocked_uid = ?')
          .run(uid, targetUid);
        return { ok: true };
      }

      case 'submitReport': {
        this.db
          .prepare(
            'INSERT INTO reports (id, reporter_uid, reported_uid, conversation_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          )
          .run(
            `rep_${crypto.randomUUID().slice(0, 10)}`,
            uid,
            String(payload.reportedUid || ''),
            trunc(payload.conversationId, 128),
            trunc(payload.reason, 100),
            trunc(payload.details, 1000),
            t,
          );
        return { ok: true };
      }

      case 'markNotificationRead': {
        const nid = String(payload.notificationId || '');
        this.db
          .prepare('UPDATE notifications SET read = 1 WHERE id = ? AND recipient_uid = ?')
          .run(nid, uid);
        return { ok: true };
      }

      case 'markAllNotificationsRead': {
        this.db.prepare('UPDATE notifications SET read = 1 WHERE recipient_uid = ?').run(uid);
        return { ok: true };
      }

      case 'createLiveStream': {
        const sid = `live_${crypto.randomUUID().slice(0, 10)}`;
        this.db
          .prepare(
            `INSERT INTO live_streams (
              id, host_uid, host_name, host_username, host_photo, title, topic, status,
              viewer_count, likes_count, has_video, has_audio, started_at, ended_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'live', 1, 0, ?, ?, ?, NULL, ?)`,
          )
          .run(
            sid,
            uid,
            String(actor.displayName),
            String(actor.username),
            String(actor.photoUrl || ''),
            trunc(String(payload.title || '').trim() || `${actor.displayName} Live`, 120),
            trunc(String(payload.topic || '').trim() || 'Live Broadcast', 64),
            payload.hasVideo !== false ? 1 : 0,
            payload.hasAudio !== false ? 1 : 0,
            t,
            t,
          );
        const row = this.db.prepare('SELECT * FROM live_streams WHERE id = ?').get(sid) as DbRow;
        return { stream: rowToLiveStream(row) };
      }

      case 'endLiveStream': {
        const streamId = String(payload.streamId || '');
        this.db
          .prepare("UPDATE live_streams SET status = 'ended', ended_at = ?, updated_at = ? WHERE id = ? AND host_uid = ?")
          .run(t, t, streamId, uid);
        return { ok: true };
      }

      case 'addLiveComment': {
        const streamId = String(payload.streamId || '');
        const text = trunc(String(payload.text || '').trim(), 400);
        if (text) {
          this.db
            .prepare(
              `INSERT INTO live_comments (
                id, stream_id, author_uid, author_name, author_username, author_photo,
                text, is_heart_burst, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              `lcm_${crypto.randomUUID().slice(0, 10)}`,
              streamId,
              uid,
              String(actor.displayName),
              String(actor.username),
              String(actor.photoUrl || ''),
              text,
              payload.isHeartBurst ? 1 : 0,
              t,
            );
        }
        return { ok: true };
      }

      case 'likeLiveStream': {
        const streamId = String(payload.streamId || '');
        this.db
          .prepare('UPDATE live_streams SET likes_count = likes_count + 1, updated_at = ? WHERE id = ?')
          .run(t, streamId);
        return { ok: true };
      }

      case 'createCall': {
        const peerUid = String(payload.peerUid || '');
        const peerRow = this.db.prepare('SELECT * FROM users WHERE uid = ?').get(peerUid) as DbRow | undefined;
        if (!peerRow) throw Object.assign(new Error('Peer not found'), { status: 404 });
        const callId = `call_${crypto.randomUUID().slice(0, 10)}`;
        this.db
          .prepare(
            `INSERT INTO calls (
              id, caller_uid, caller_name, caller_photo, callee_uid, callee_name, callee_photo,
              call_type, status, offer_sdp, answer_sdp, duration_sec, started_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ringing', ?, '', 0, ?, ?)`,
          )
          .run(
            callId,
            uid,
            String(actor.displayName),
            String(actor.photoUrl || ''),
            peerUid,
            String(peerRow.display_name),
            String(peerRow.photo_url || ''),
            payload.callType === 'video' ? 'video' : 'audio',
            trunc(payload.offerSdp, 16000),
            t,
            t,
          );
        const row = this.db.prepare('SELECT * FROM calls WHERE id = ?').get(callId) as DbRow;
        return { call: rowToCall(row) };
      }

      case 'updateCall': {
        const callId = String(payload.callId || '');
        this.tx(() => {
          if (typeof payload.status === 'string') {
            this.db
              .prepare('UPDATE calls SET status = ?, updated_at = ? WHERE id = ?')
              .run(payload.status, t, callId);
          }
          if (typeof payload.answerSdp === 'string') {
            this.db
              .prepare('UPDATE calls SET answer_sdp = ?, updated_at = ? WHERE id = ?')
              .run(trunc(payload.answerSdp, 16000), t, callId);
          }
          if (typeof payload.durationSec === 'number') {
            this.db
              .prepare('UPDATE calls SET duration_sec = ?, updated_at = ? WHERE id = ?')
              .run(payload.durationSec, t, callId);
          }
        });
        return { ok: true };
      }

      default:
        throw Object.assign(new Error(`Unsupported action: ${action}`), { status: 400 });
    }
  }
}
