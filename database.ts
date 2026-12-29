import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

export interface DatabaseTableMeta {
  name: string;
  label: string;
  description: string;
}

export const INSPECTABLE_TABLES: readonly DatabaseTableMeta[] = [
  { name: 'users', label: 'Users & Profiles', description: 'Approved user profiles, presence, and account settings' },
  { name: 'signup_requests', label: 'Sign-up Queue', description: 'Pending, approved, and rejected registration requests' },
  { name: 'conversations', label: 'Conversations', description: 'Direct and group chat threads' },
  { name: 'conversation_members', label: 'Chat Members', description: 'Membership roles and read/typing state' },
  { name: 'messages', label: 'Messages', description: 'Encrypted/persisted chat messages and reactions' },
  { name: 'user_chats', label: 'Chat Summaries', description: 'Per-user inbox state, unread counts, and pins' },
  { name: 'contacts', label: 'Contacts', description: 'Saved user address book entries' },
  { name: 'posts', label: 'Posts', description: 'Social feed photo, video, and carousel posts' },
  { name: 'post_likes', label: 'Post Likes', description: 'Likes on social posts' },
  { name: 'post_comments', label: 'Post Comments', description: 'Comments and replies on posts' },
  { name: 'reels', label: 'Reels', description: 'Short-form video reels and view counts' },
  { name: 'reel_likes', label: 'Reel Likes', description: 'Likes on reels' },
  { name: 'reel_comments', label: 'Reel Comments', description: 'Comments on reels' },
  { name: 'stories', label: 'Stories', description: '24-hour ephemeral photo and text stories' },
  { name: 'story_views', label: 'Story Views', description: 'Story viewer read receipts' },
  { name: 'live_streams', label: 'Live Streams', description: 'Live broadcast sessions and status' },
  { name: 'live_comments', label: 'Live Chat', description: 'Live stream chat messages and heart bursts' },
  { name: 'follows', label: 'Follow Graph', description: 'Follower and following relationships' },
  { name: 'saved_items', label: 'Saved Bookmarks', description: 'User-saved posts and reels' },
  { name: 'blocked_users', label: 'Blocked Users', description: 'User block list entries' },
  { name: 'notifications', label: 'Notifications', description: 'Likes, comments, follows, mentions, and live alerts' },
  { name: 'calls', label: 'Calls', description: 'Audio and video WebRTC call sessions' },
  { name: 'reports', label: 'Safety Reports', description: 'Abuse and moderation reports' },
  { name: 'media_assets', label: 'Media Assets', description: 'Uploaded images, videos, voice notes, and files' },
] as const;

export const ALLOWED_INSPECT_TABLES = new Set<string>(
  INSPECTABLE_TABLES.map((t) => t.name),
);

export function openAppDatabase(dataDir: string): { db: DatabaseSync; dbPath: string } {
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.resolve(dataDir, 'tosay.db');
  const db = new DatabaseSync(dbPath, { timeout: 5000 });

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA temp_store = MEMORY;

    CREATE TABLE IF NOT EXISTS db_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_auth (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      salt TEXT NOT NULL,
      hash TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      uid TEXT PRIMARY KEY,
      user_code TEXT NOT NULL,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      photo_url TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      is_online INTEGER NOT NULL DEFAULT 1,
      last_seen INTEGER NOT NULL,
      show_online_status INTEGER NOT NULL DEFAULT 1,
      show_read_receipts INTEGER NOT NULL DEFAULT 1,
      discoverable INTEGER NOT NULL DEFAULT 1,
      theme TEXT NOT NULL DEFAULT 'light',
      chat_wallpaper TEXT NOT NULL DEFAULT 'default',
      sound_notifications INTEGER NOT NULL DEFAULT 1,
      desktop_notifications INTEGER NOT NULL DEFAULT 0,
      message_preview_notifications INTEGER NOT NULL DEFAULT 1,
      allow_group_invites TEXT NOT NULL DEFAULT 'everyone',
      followers_count INTEGER NOT NULL DEFAULT 0,
      following_count INTEGER NOT NULL DEFAULT 0,
      posts_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_users_username ON users(lower(username));
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(lower(email));

    CREATE TABLE IF NOT EXISTS user_credentials (
      uid TEXT PRIMARY KEY,
      salt TEXT NOT NULL,
      hash TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS signup_requests (
      uid TEXT PRIMARY KEY,
      email TEXT NOT NULL DEFAULT '',
      display_name TEXT NOT NULL,
      username TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      auth_provider TEXT NOT NULL DEFAULT 'email',
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by TEXT NOT NULL DEFAULT '',
      reviewed_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_signup_status ON signup_requests(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      photo_url TEXT NOT NULL DEFAULT '',
      announcement TEXT NOT NULL DEFAULT '',
      announcement_by TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      member_count INTEGER NOT NULL DEFAULT 1,
      last_message_text TEXT NOT NULL DEFAULT '',
      last_message_sender_id TEXT NOT NULL DEFAULT '',
      last_message_at INTEGER NOT NULL,
      pinned_message_id TEXT NOT NULL DEFAULT '',
      pinned_message_text TEXT NOT NULL DEFAULT '',
      pinned_by TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_conversations_last_msg ON conversations(last_message_at DESC);

    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id TEXT NOT NULL,
      uid TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      display_name TEXT NOT NULL,
      username TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      is_typing INTEGER NOT NULL DEFAULT 0,
      typing_at INTEGER NOT NULL,
      last_read_at INTEGER NOT NULL,
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (conversation_id, uid),
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_conv_members_uid ON conversation_members(uid);

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      sender_photo TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL DEFAULT 'text',
      text TEXT NOT NULL DEFAULT '',
      media_url TEXT NOT NULL DEFAULT '',
      media_name TEXT NOT NULL DEFAULT '',
      media_size INTEGER NOT NULL DEFAULT 0,
      media_mime TEXT NOT NULL DEFAULT '',
      duration_sec REAL NOT NULL DEFAULT 0,
      reply_to_id TEXT NOT NULL DEFAULT '',
      reply_to_text TEXT NOT NULL DEFAULT '',
      reply_to_sender TEXT NOT NULL DEFAULT '',
      forwarded_from TEXT NOT NULL DEFAULT '',
      edited INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      pinned INTEGER NOT NULL DEFAULT 0,
      reactions_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_messages_conv_time ON messages(conversation_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS user_chats (
      owner_uid TEXT NOT NULL,
      conversation_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      peer_uid TEXT NOT NULL DEFAULT '',
      last_message_text TEXT NOT NULL DEFAULT '',
      last_message_sender_id TEXT NOT NULL DEFAULT '',
      last_message_at INTEGER NOT NULL,
      unread_count INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      muted INTEGER NOT NULL DEFAULT 0,
      pinned_chat INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (owner_uid, conversation_id),
      FOREIGN KEY (owner_uid) REFERENCES users(uid) ON DELETE CASCADE,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_user_chats_owner ON user_chats(owner_uid, last_message_at DESC);

    CREATE TABLE IF NOT EXISTS contacts (
      owner_uid TEXT NOT NULL,
      contact_uid TEXT NOT NULL,
      display_name TEXT NOT NULL,
      username TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      added_at INTEGER NOT NULL,
      PRIMARY KEY (owner_uid, contact_uid),
      FOREIGN KEY (owner_uid) REFERENCES users(uid) ON DELETE CASCADE,
      FOREIGN KEY (contact_uid) REFERENCES users(uid) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      author_uid TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_username TEXT NOT NULL,
      author_photo TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL DEFAULT 'image',
      media_urls_json TEXT NOT NULL DEFAULT '[]',
      caption TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      hashtags_json TEXT NOT NULL DEFAULT '[]',
      mentions_json TEXT NOT NULL DEFAULT '[]',
      likes_count INTEGER NOT NULL DEFAULT 0,
      comments_count INTEGER NOT NULL DEFAULT 0,
      visibility TEXT NOT NULL DEFAULT 'public',
      hide_likes INTEGER NOT NULL DEFAULT 0,
      comments_disabled INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (author_uid) REFERENCES users(uid) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_author ON posts(author_uid, created_at DESC);

    CREATE TABLE IF NOT EXISTS post_likes (
      post_id TEXT NOT NULL,
      uid TEXT NOT NULL,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      PRIMARY KEY (post_id, uid),
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
      FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS post_comments (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      author_uid TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_username TEXT NOT NULL,
      author_photo TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL,
      reply_to_id TEXT NOT NULL DEFAULT '',
      reply_to_username TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_post_comments_post ON post_comments(post_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS reels (
      id TEXT PRIMARY KEY,
      author_uid TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_username TEXT NOT NULL,
      author_photo TEXT NOT NULL DEFAULT '',
      video_url TEXT NOT NULL,
      cover_url TEXT NOT NULL DEFAULT '',
      audio_name TEXT NOT NULL DEFAULT 'Original Audio',
      caption TEXT NOT NULL DEFAULT '',
      hashtags_json TEXT NOT NULL DEFAULT '[]',
      mentions_json TEXT NOT NULL DEFAULT '[]',
      duration_sec REAL NOT NULL DEFAULT 0,
      likes_count INTEGER NOT NULL DEFAULT 0,
      comments_count INTEGER NOT NULL DEFAULT 0,
      views_count INTEGER NOT NULL DEFAULT 0,
      visibility TEXT NOT NULL DEFAULT 'public',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (author_uid) REFERENCES users(uid) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_reels_created ON reels(created_at DESC);

    CREATE TABLE IF NOT EXISTS reel_likes (
      reel_id TEXT NOT NULL,
      uid TEXT NOT NULL,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      PRIMARY KEY (reel_id, uid),
      FOREIGN KEY (reel_id) REFERENCES reels(id) ON DELETE CASCADE,
      FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reel_comments (
      id TEXT PRIMARY KEY,
      reel_id TEXT NOT NULL,
      author_uid TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_username TEXT NOT NULL,
      author_photo TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL,
      reply_to_id TEXT NOT NULL DEFAULT '',
      reply_to_username TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (reel_id) REFERENCES reels(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_reel_comments_reel ON reel_comments(reel_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS stories (
      id TEXT PRIMARY KEY,
      author_uid TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_photo TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public',
      type TEXT NOT NULL DEFAULT 'text',
      text TEXT NOT NULL DEFAULT '',
      media_url TEXT NOT NULL DEFAULT '',
      background_color TEXT NOT NULL DEFAULT 'from-teal-700 to-slate-900',
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (author_uid) REFERENCES users(uid) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_stories_created ON stories(created_at DESC);

    CREATE TABLE IF NOT EXISTS story_views (
      story_id TEXT NOT NULL,
      viewer_uid TEXT NOT NULL,
      viewer_name TEXT NOT NULL,
      viewed_at INTEGER NOT NULL,
      PRIMARY KEY (story_id, viewer_uid),
      FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
      FOREIGN KEY (viewer_uid) REFERENCES users(uid) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS live_streams (
      id TEXT PRIMARY KEY,
      host_uid TEXT NOT NULL,
      host_name TEXT NOT NULL,
      host_username TEXT NOT NULL,
      host_photo TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      topic TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'live',
      viewer_count INTEGER NOT NULL DEFAULT 1,
      likes_count INTEGER NOT NULL DEFAULT 0,
      has_video INTEGER NOT NULL DEFAULT 1,
      has_audio INTEGER NOT NULL DEFAULT 1,
      started_at INTEGER NOT NULL,
      ended_at INTEGER,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (host_uid) REFERENCES users(uid) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_live_streams_status ON live_streams(status, started_at DESC);

    CREATE TABLE IF NOT EXISTS live_comments (
      id TEXT PRIMARY KEY,
      stream_id TEXT NOT NULL,
      author_uid TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_username TEXT NOT NULL,
      author_photo TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL,
      is_heart_burst INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (stream_id) REFERENCES live_streams(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_live_comments_stream ON live_comments(stream_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS follows (
      follower_uid TEXT NOT NULL,
      target_uid TEXT NOT NULL,
      follower_display_name TEXT NOT NULL,
      follower_username TEXT NOT NULL,
      follower_photo_url TEXT NOT NULL DEFAULT '',
      target_display_name TEXT NOT NULL,
      target_username TEXT NOT NULL,
      target_photo_url TEXT NOT NULL DEFAULT '',
      followed_at INTEGER NOT NULL,
      PRIMARY KEY (follower_uid, target_uid),
      FOREIGN KEY (follower_uid) REFERENCES users(uid) ON DELETE CASCADE,
      FOREIGN KEY (target_uid) REFERENCES users(uid) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_follows_target ON follows(target_uid);

    CREATE TABLE IF NOT EXISTS saved_items (
      owner_uid TEXT NOT NULL,
      item_id TEXT NOT NULL,
      item_type TEXT NOT NULL DEFAULT 'post',
      media_url TEXT NOT NULL DEFAULT '',
      caption TEXT NOT NULL DEFAULT '',
      author_uid TEXT NOT NULL DEFAULT '',
      author_username TEXT NOT NULL DEFAULT '',
      saved_at INTEGER NOT NULL,
      PRIMARY KEY (owner_uid, item_id),
      FOREIGN KEY (owner_uid) REFERENCES users(uid) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_saved_owner ON saved_items(owner_uid, saved_at DESC);

    CREATE TABLE IF NOT EXISTS blocked_users (
      owner_uid TEXT NOT NULL,
      blocked_uid TEXT NOT NULL,
      display_name TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      blocked_at INTEGER NOT NULL,
      PRIMARY KEY (owner_uid, blocked_uid),
      FOREIGN KEY (owner_uid) REFERENCES users(uid) ON DELETE CASCADE,
      FOREIGN KEY (blocked_uid) REFERENCES users(uid) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      recipient_uid TEXT NOT NULL,
      actor_uid TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_username TEXT NOT NULL,
      actor_photo TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      preview_text TEXT NOT NULL DEFAULT '',
      media_thumb TEXT NOT NULL DEFAULT '',
      read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (recipient_uid) REFERENCES users(uid) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_uid, created_at DESC);

    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY,
      caller_uid TEXT NOT NULL,
      caller_name TEXT NOT NULL,
      caller_photo TEXT NOT NULL DEFAULT '',
      callee_uid TEXT NOT NULL,
      callee_name TEXT NOT NULL,
      callee_photo TEXT NOT NULL DEFAULT '',
      call_type TEXT NOT NULL DEFAULT 'audio',
      status TEXT NOT NULL DEFAULT 'ringing',
      offer_sdp TEXT NOT NULL DEFAULT '',
      answer_sdp TEXT NOT NULL DEFAULT '',
      duration_sec INTEGER NOT NULL DEFAULT 0,
      started_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_calls_started ON calls(started_at DESC);

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_uid TEXT NOT NULL,
      reported_uid TEXT NOT NULL,
      conversation_id TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reports_created ON reports(created_at DESC);

    CREATE TABLE IF NOT EXISTS media_assets (
      file_key TEXT PRIMARY KEY,
      owner_uid TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL,
      original_name TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_media_created ON media_assets(created_at DESC);
  `);

  return { db, dbPath };
}
