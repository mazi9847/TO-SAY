import type { Timestamp } from 'firebase/firestore';
import type {
  BlockedEntry,
  CallSession,
  Conversation,
  ConversationMember,
  FollowerEntry,
  FollowingEntry,
  LiveComment,
  LiveStream,
  Message,
  NotificationItem,
  PublicProfile,
  SavedItem,
  SignupRequest,
  SocialComment,
  SocialPost,
  SocialReel,
  Story,
  StoryView,
  UserAccount,
  UserChatSummary,
  UserReport,
} from '../types';

export const WORKSPACE_UID_STORAGE_KEY = 'tosay_workspace_uid';
export const ADMIN_WORKSPACE_UID = 'admin_tosay';

export function toFakeTimestamp(ms: unknown): Timestamp | null {
  if (ms === null || ms === undefined) return null;
  if (typeof ms === 'object' && ms !== null && typeof (ms as Timestamp).toMillis === 'function') {
    return ms as Timestamp;
  }
  const num = Number(ms);
  if (!Number.isFinite(num) || num <= 0) return null;
  return {
    seconds: Math.floor(num / 1000),
    nanoseconds: (num % 1000) * 1_000_000,
    toDate: () => new Date(num),
    toMillis: () => num,
    isEqual: (other: Timestamp) => other?.toMillis?.() === num,
    toJSON: () => ({ seconds: Math.floor(num / 1000), nanoseconds: 0, type: 'timestamp' }),
    valueOf: () => String(num),
  } as Timestamp;
}

const TIMESTAMP_KEYS = new Set([
  'createdAt',
  'updatedAt',
  'lastSeen',
  'lastMessageAt',
  'joinedAt',
  'typingAt',
  'lastReadAt',
  'expiresAt',
  'viewedAt',
  'followedAt',
  'savedAt',
  'blockedAt',
  'startedAt',
  'endedAt',
  'reviewedAt',
]);

export function hydrateTimestamps<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => hydrateTimestamps(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (TIMESTAMP_KEYS.has(k) && typeof v === 'number') {
        out[k] = toFakeTimestamp(v);
      } else if (v && typeof v === 'object') {
        out[k] = hydrateTimestamps(v);
      } else {
        out[k] = v;
      }
    }
    return out as T;
  }
  return value;
}

export interface WorkspaceSnapshot {
  activeUid: string;
  isAdmin: boolean;
  activeProfile: PublicProfile | null;
  activeAccount: UserAccount | null;
  activeSignupRequest: SignupRequest | null;
  signupRequests: SignupRequest[];
  allUsers: PublicProfile[];
  chats: UserChatSummary[];
  blockedList: BlockedEntry[];
  stories: Story[];
  storyViews: Record<string, StoryView[]>;
  posts: SocialPost[];
  postLikes: Record<string, string[]>;
  postComments: Record<string, SocialComment[]>;
  reels: SocialReel[];
  reelLikes: Record<string, string[]>;
  reelComments: Record<string, SocialComment[]>;
  liveStreams: LiveStream[];
  liveComments: Record<string, LiveComment[]>;
  followingList: FollowingEntry[];
  followingByUid: Record<string, FollowingEntry[]>;
  followersByUid: Record<string, FollowerEntry[]>;
  savedItems: SavedItem[];
  notifications: NotificationItem[];
  calls: CallSession[];
  conversations: Record<string, Conversation>;
  membersByConv: Record<string, ConversationMember[]>;
  messagesByConv: Record<string, Message[]>;
}

export interface WorkspaceAdminOverview {
  conversations: Conversation[];
  membersByConv: Record<string, ConversationMember[]>;
  messagesByConv: Record<string, Message[]>;
  accounts: UserAccount[];
  profiles: PublicProfile[];
  reports: UserReport[];
  signupRequests: SignupRequest[];
}

export function getSavedWorkspaceUid(): string {
  try {
    const saved = localStorage.getItem(WORKSPACE_UID_STORAGE_KEY) || '';
    return saved === ADMIN_WORKSPACE_UID ? '' : saved;
  } catch {
    return '';
  }
}

export function setSavedWorkspaceUid(uid: string) {
  try {
    if (!uid) localStorage.removeItem(WORKSPACE_UID_STORAGE_KEY);
    else localStorage.setItem(WORKSPACE_UID_STORAGE_KEY, uid);
  } catch {
    // Ignore storage restriction
  }
}

export async function fetchWorkspaceState(uid?: string): Promise<WorkspaceSnapshot> {
  const targetUid = uid ?? getSavedWorkspaceUid();
  const res = await fetch(`/api/workspace/state?uid=${encodeURIComponent(targetUid)}`);
  if (!res.ok) {
    throw new Error('Unable to load TO SAY workspace.');
  }
  const raw = (await res.json()) as WorkspaceSnapshot;
  return hydrateTimestamps(raw);
}

export type LoginAuthResponse =
  | {
      role: 'admin';
      token: string;
      email: string;
      envOverride: boolean;
      profile: PublicProfile | null;
      account: UserAccount | null;
    }
  | { role: 'admin_setup_required'; email: string }
  | { role: 'user'; uid: string }
  | { role: 'pending' | 'rejected'; uid: string; request: SignupRequest };

export async function loginWorkspaceOrAdmin(
  identifier: string,
  password: string,
): Promise<LoginAuthResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  const data = (await res.json()) as LoginAuthResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Invalid credentials.');
  }
  return hydrateTimestamps(data);
}

export async function setupAdminFromLogin(password: string): Promise<Extract<LoginAuthResponse, { role: 'admin' }>> {
  const res = await fetch('/api/auth/admin-setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = (await res.json()) as Extract<LoginAuthResponse, { role: 'admin' }> & { error?: string };
  if (!res.ok || data.role !== 'admin') {
    throw new Error(data.error || 'Could not initialize admin access.');
  }
  return hydrateTimestamps(data);
}

export async function loginExampleUser(): Promise<{ uid: string }> {
  const res = await fetch('/api/workspace/example/login', { method: 'POST' });
  const data = (await res.json()) as { uid?: string; error?: string };
  if (!res.ok || !data.uid) {
    throw new Error(data.error || 'Could not load example account.');
  }
  return { uid: data.uid };
}

export async function removeExampleUsers(): Promise<void> {
  const res = await fetch('/api/workspace/example/remove', { method: 'POST' });
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not remove example users.');
  }
}

export async function submitWorkspaceSignup(input: {
  displayName: string;
  username: string;
  email: string;
  password: string;
}): Promise<SignupRequest> {
  const res = await fetch('/api/workspace/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as { request?: SignupRequest; error?: string };
  if (!res.ok || !data.request) {
    throw new Error(data.error || 'Could not submit sign-up request.');
  }
  return hydrateTimestamps(data.request);
}

export async function decideWorkspaceSignup(
  adminSessionToken: string,
  requestUid: string,
  decision: 'approved' | 'rejected',
): Promise<SignupRequest> {
  const res = await fetch('/api/workspace/signup-decision', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Admin-Session': adminSessionToken,
    },
    body: JSON.stringify({ requestUid, decision }),
  });
  const data = (await res.json()) as { request?: SignupRequest; error?: string };
  if (!res.ok || !data.request) {
    throw new Error(data.error || 'Could not update sign-up request.');
  }
  return hydrateTimestamps(data.request);
}

export async function dispatchWorkspaceAction<T = Record<string, unknown>>(
  uid: string,
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch('/api/workspace/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uid, action, payload }),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Workspace action failed.');
  }
  return hydrateTimestamps(data);
}

export async function fetchWorkspaceAdminOverview(
  sessionToken: string,
  idToken?: string | null,
): Promise<WorkspaceAdminOverview> {
  const headers: Record<string, string> = {
    'X-Admin-Session': sessionToken,
    'X-Workspace-Mode': '1',
  };
  if (idToken) headers.Authorization = `Bearer ${idToken}`;
  const res = await fetch('/api/workspace/admin/overview', { headers });
  const data = (await res.json()) as WorkspaceAdminOverview & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load admin overview.');
  }
  return hydrateTimestamps(data);
}

export interface DatabaseTableStat {
  name: string;
  label: string;
  description: string;
  rowCount: number;
}

export interface DatabaseSummary {
  engine: string;
  journalMode: string;
  dbFile: string;
  sizeBytes: number;
  totalTables: number;
  totalRows: number;
  tables: DatabaseTableStat[];
}

export interface DatabaseTableInspection {
  table: string;
  columns: string[];
  rows: Record<string, unknown>[];
}

export async function fetchDatabaseSummary(
  sessionToken: string,
  idToken?: string | null,
): Promise<DatabaseSummary> {
  const headers: Record<string, string> = {
    'X-Admin-Session': sessionToken,
    'X-Workspace-Mode': '1',
  };
  if (idToken) headers.Authorization = `Bearer ${idToken}`;
  const res = await fetch('/api/admin/database', { headers });
  const data = (await res.json()) as DatabaseSummary & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load database summary.');
  }
  return data;
}

export async function fetchDatabaseTable(
  sessionToken: string,
  tableName: string,
  idToken?: string | null,
): Promise<DatabaseTableInspection> {
  const headers: Record<string, string> = {
    'X-Admin-Session': sessionToken,
    'X-Workspace-Mode': '1',
  };
  if (idToken) headers.Authorization = `Bearer ${idToken}`;
  const res = await fetch(`/api/admin/database/table/${encodeURIComponent(tableName)}?limit=100`, {
    headers,
  });
  const data = (await res.json()) as DatabaseTableInspection & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to inspect database table.');
  }
  return data;
}

export async function exportDatabaseBackup(
  sessionToken: string,
  idToken?: string | null,
): Promise<Blob> {
  const headers: Record<string, string> = {
    'X-Admin-Session': sessionToken,
    'X-Workspace-Mode': '1',
  };
  if (idToken) headers.Authorization = `Bearer ${idToken}`;
  const res = await fetch('/api/admin/database/export', { headers });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Database backup export failed.');
  }
  return res.blob();
}

