import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Check,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  LogOut,
  MessageSquare,
  Moon,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { OperationType, auth, db, handleFirestoreError } from '../firebase';
import {
  exportDatabaseBackup,
  fetchDatabaseSummary,
  fetchDatabaseTable,
  fetchWorkspaceAdminOverview,
  type DatabaseSummary,
  type DatabaseTableInspection,
  type WorkspaceAdminOverview,
} from '../services/workspaceClient';
import {
  REACTION_META,
  type Conversation,
  type ConversationMember,
  type Message,
  type PublicProfile,
  type ReactionKey,
  type SignupRequest,
  type UserAccount,
  type UserReport,
} from '../types';
import {
  formatFileSize,
  formatLastSeen,
  formatTimestamp,
  isSafeUrl,
} from '../utils/helpers';
import { Avatar } from './Avatar';
import { VoiceAudioPlayer } from './VoiceAudioPlayer';

interface AdminPanelProps {
  currentUser: PublicProfile;
  allPublicUsers: PublicProfile[];
  initialSessionToken?: string | null;
  onSessionTokenChange?: (token: string | null) => void;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onSignOut?: () => void;
  signupRequests?: SignupRequest[];
  onAcceptSignup?: (request: SignupRequest) => Promise<void>;
  onCancelSignup?: (request: SignupRequest) => Promise<void>;
  onPreviewImage: (url: string, title: string) => void;
}

interface AdminStatusResponse {
  isAdmin: boolean;
  email: string;
  configured: boolean;
  envOverride: boolean;
  unlocked: boolean;
  updatedAt: string | null;
}

type AdminTab = 'conversations' | 'notifications' | 'users' | 'database' | 'security';
type ConversationFilter = 'all' | 'direct' | 'group';

export function AdminPanel({
  currentUser,
  allPublicUsers,
  initialSessionToken = null,
  onSessionTokenChange,
  theme = 'light',
  onToggleTheme,
  onSignOut,
  signupRequests = [],
  onAcceptSignup,
  onCancelSignup,
  onPreviewImage,
}: AdminPanelProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState('');
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);

  // Kept strictly in React state memory (never stored in browser storage)
  const [adminSessionToken, setAdminSessionToken] = useState<string | null>(initialSessionToken);

  // Setup / Login form state
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [unlockPassword, setUnlockPassword] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authFeedback, setAuthFeedback] = useState('');

  // Workspace tabs
  const [activeTab, setActiveTab] = useState<AdminTab>('conversations');
  const [convFilter, setConvFilter] = useState<ConversationFilter>('all');
  const [convSearch, setConvSearch] = useState('');
  const [messageSearch, setMessageSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');

  // Live Firestore collections (attached only after adminSessionToken is verified)
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [selectedMembers, setSelectedMembers] = useState<ConversationMember[]>([]);
  const [selectedMessages, setSelectedMessages] = useState<Message[]>([]);
  const [userAccounts, setUserAccounts] = useState<UserAccount[]>([]);
  const [adminPublicProfiles, setAdminPublicProfiles] = useState<PublicProfile[]>([]);
  const [reports, setReports] = useState<UserReport[]>([]);
  const [workspaceOverview, setWorkspaceOverview] = useState<WorkspaceAdminOverview | null>(null);
  const [busySignupUid, setBusySignupUid] = useState<string | null>(null);

  // SQLite Database Inspector state
  const [dbSummary, setDbSummary] = useState<DatabaseSummary | null>(null);
  const [dbLoading, setDbLoading] = useState(false);
  const [selectedTableName, setSelectedTableName] = useState<string>('users');
  const [tableData, setTableData] = useState<DatabaseTableInspection | null>(null);
  const [tableLoading, setTableLoading] = useState(false);
  const [dbError, setDbError] = useState('');
  const [exportingBackup, setExportingBackup] = useState(false);

  useEffect(() => {
    if (initialSessionToken) {
      setAdminSessionToken(initialSessionToken);
    }
  }, [initialSessionToken]);

  const effectiveSignupRequests = workspaceOverview?.signupRequests ?? signupRequests;
  const pendingSignups = useMemo(
    () => effectiveSignupRequests.filter((r) => r.status === 'pending'),
    [effectiveSignupRequests],
  );

  // Password rotation form state
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmNewPw, setConfirmNewPw] = useState('');
  const [showChangePw, setShowChangePw] = useState(false);
  const [pwSubmitting, setPwSubmitting] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');

  const buildAdminAuthHeaders = useCallback(async (extra: Record<string, string> = {}) => {
    const headers: Record<string, string> = { ...extra };
    const user = auth.currentUser;
    if (user?.emailVerified) {
      const idToken = await user.getIdToken();
      headers.Authorization = `Bearer ${idToken}`;
    } else {
      headers['X-Workspace-Mode'] = '1';
    }
    return headers;
  }, []);

  const fetchAdminStatus = useCallback(async (sessionToken: string | null) => {
    setStatusLoading(true);
    setStatusError('');
    try {
      const headers = await buildAdminAuthHeaders(
        sessionToken ? { 'X-Admin-Session': sessionToken } : {},
      );
      const res = await fetch('/api/admin/status', { headers });
      const data = (await res.json()) as AdminStatusResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to verify admin access.');
      }
      setAdminStatus(data);
      if (!data.unlocked && sessionToken) {
        setAdminSessionToken(null);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to reach admin service.');
    } finally {
      setStatusLoading(false);
    }
  }, [buildAdminAuthHeaders]);

  useEffect(() => {
    void fetchAdminStatus(adminSessionToken);
  }, [fetchAdminStatus, adminSessionToken]);

  const loadDatabaseInspector = useCallback(
    async (tableName: string) => {
      if (!adminSessionToken) return;
      setDbLoading(true);
      setTableLoading(true);
      setDbError('');
      try {
        const user = auth.currentUser;
        const idToken = user?.emailVerified ? await user.getIdToken() : null;
        const [summary, inspected] = await Promise.all([
          fetchDatabaseSummary(adminSessionToken, idToken),
          fetchDatabaseTable(adminSessionToken, tableName, idToken),
        ]);
        setDbSummary(summary);
        setTableData(inspected);
      } catch (err) {
        setDbError(err instanceof Error ? err.message : 'Unable to load database metrics.');
      } finally {
        setDbLoading(false);
        setTableLoading(false);
      }
    },
    [adminSessionToken],
  );

  useEffect(() => {
    if (activeTab === 'database' && adminSessionToken) {
      void loadDatabaseInspector(selectedTableName);
    }
  }, [activeTab, adminSessionToken, selectedTableName, loadDatabaseInspector]);

  // Subscribe to all conversations, user accounts, public profiles, and safety reports once unlocked
  useEffect(() => {
    if (!adminSessionToken) {
      setConversations([]);
      setUserAccounts([]);
      setAdminPublicProfiles([]);
      setReports([]);
      setWorkspaceOverview(null);
      return;
    }

    if (!auth.currentUser?.emailVerified) {
      let active = true;
      const loadOverview = async () => {
        try {
          const overview = await fetchWorkspaceAdminOverview(adminSessionToken);
          if (!active) return;
          setWorkspaceOverview(overview);
          setConversations(overview.conversations);
          setUserAccounts(overview.accounts);
          setAdminPublicProfiles(overview.profiles);
          setReports(overview.reports);
        } catch {
          // Ignore transient refresh failures
        }
      };
      void loadOverview();
      const timer = window.setInterval(() => {
        if (!document.hidden) void loadOverview();
      }, 4500);
      return () => {
        active = false;
        window.clearInterval(timer);
      };
    }

    const unsubConvs = onSnapshot(
      query(collection(db, 'conversations'), orderBy('lastMessageAt', 'desc'), limit(200)),
      (snap) => {
        setConversations(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Conversation));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations'),
    );

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(200)),
      (snap) => {
        setUserAccounts(snap.docs.map((d) => d.data() as UserAccount));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users'),
    );

    const unsubPublicProfiles = onSnapshot(
      query(collection(db, 'publicProfiles'), where('discoverable', '==', true), limit(200)),
      (snap) => {
        setAdminPublicProfiles(snap.docs.map((d) => d.data() as PublicProfile));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'publicProfiles'),
    );

    const unsubReports = onSnapshot(
      query(collection(db, 'reports'), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as UserReport)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setReports(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reports'),
    );

    return () => {
      unsubConvs();
      unsubUsers();
      unsubPublicProfiles();
      unsubReports();
    };
  }, [adminSessionToken]);

  // Subscribe to selected conversation members & messages
  useEffect(() => {
    if (!adminSessionToken || !selectedConvId) {
      setSelectedMembers([]);
      setSelectedMessages([]);
      return;
    }

    if (!auth.currentUser?.emailVerified) {
      setSelectedMembers(workspaceOverview?.membersByConv[selectedConvId] || []);
      setSelectedMessages(workspaceOverview?.messagesByConv[selectedConvId] || []);
      return;
    }

    const unsubMembers = onSnapshot(
      query(collection(db, 'conversations', selectedConvId, 'members'), limit(50)),
      (snap) => {
        setSelectedMembers(snap.docs.map((d) => d.data() as ConversationMember));
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `conversations/${selectedConvId}/members`,
        ),
    );

    const unsubMessages = onSnapshot(
      query(
        collection(db, 'conversations', selectedConvId, 'messages'),
        orderBy('createdAt', 'asc'),
        limit(200),
      ),
      (snap) => {
        setSelectedMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Message));
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `conversations/${selectedConvId}/messages`,
        ),
    );

    return () => {
      unsubMembers();
      unsubMessages();
    };
  }, [adminSessionToken, selectedConvId, workspaceOverview]);

  const effectivePublicUsers = adminPublicProfiles.length > 0 ? adminPublicProfiles : allPublicUsers;

  const publicProfileByUid = useMemo(() => {
    const map: Record<string, PublicProfile> = {};
    allPublicUsers.forEach((p) => {
      map[p.uid] = p;
    });
    adminPublicProfiles.forEach((p) => {
      map[p.uid] = p;
    });
    return map;
  }, [allPublicUsers, adminPublicProfiles]);

  const accountByUid = useMemo(() => {
    const map: Record<string, UserAccount> = {};
    userAccounts.forEach((acc) => {
      map[acc.uid] = acc;
    });
    return map;
  }, [userAccounts]);

  const getConversationTitle = useCallback(
    (conv: Conversation) => {
      if (conv.type === 'group') return conv.name || 'Untitled Group';
      if (conv.id.startsWith('dm_')) {
        const parts = conv.id.slice(3).split('_');
        if (parts.length === 2) {
          const nameA =
            publicProfileByUid[parts[0]]?.displayName ||
            accountByUid[parts[0]]?.email ||
            parts[0].slice(0, 6);
          const nameB =
            publicProfileByUid[parts[1]]?.displayName ||
            accountByUid[parts[1]]?.email ||
            parts[1].slice(0, 6);
          return `${nameA} & ${nameB}`;
        }
      }
      return conv.name || 'Direct Conversation';
    },
    [publicProfileByUid, accountByUid],
  );

  const filteredConversations = useMemo(() => {
    const needle = convSearch.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (convFilter !== 'all' && conv.type !== convFilter) return false;
      if (!needle) return true;
      const title = getConversationTitle(conv);
      const dmParts = conv.id.startsWith('dm_') ? conv.id.slice(3).split('_') : [];
      const dmParticipantMeta = dmParts
        .map((uid) => {
          const p = publicProfileByUid[uid];
          const a = accountByUid[uid];
          return `${p?.displayName || ''} ${p?.username || ''} ${a?.email || ''}`;
        })
        .join(' ');
      const haystack = `${title} ${dmParticipantMeta} ${conv.name} ${conv.id} ${conv.lastMessageText} ${conv.description}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [conversations, convFilter, convSearch, getConversationTitle, publicProfileByUid, accountByUid]);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) || null,
    [conversations, selectedConvId],
  );

  const filteredMessages = useMemo(() => {
    const needle = messageSearch.trim().toLowerCase();
    if (!needle) return selectedMessages;
    return selectedMessages.filter((m) =>
      `${m.senderName} ${m.text} ${m.mediaName}`.toLowerCase().includes(needle),
    );
  }, [selectedMessages, messageSearch]);

  const mergedUsers = useMemo(() => {
    const byUid = new Map<string, { account?: UserAccount; profile?: PublicProfile }>();
    userAccounts.forEach((acc) => {
      byUid.set(acc.uid, { account: acc, profile: publicProfileByUid[acc.uid] });
    });
    effectivePublicUsers.forEach((prof) => {
      const existing = byUid.get(prof.uid);
      if (existing) {
        existing.profile = prof;
      } else {
        byUid.set(prof.uid, { profile: prof });
      }
    });
    const list = Array.from(byUid.entries()).map(([uid, data]) => ({
      uid,
      ...data,
    }));
    const needle = userSearch.trim().toLowerCase();
    if (!needle) return list;
    return list.filter((item) => {
      const text = `${item.profile?.displayName || ''} ${item.profile?.username || ''} ${
        item.profile?.userCode || ''
      } ${item.account?.email || ''} ${item.uid}`.toLowerCase();
      return text.includes(needle);
    });
  }, [userAccounts, effectivePublicUsers, publicProfileByUid, userSearch]);

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthFeedback('');
    if (setupPassword.length < 8) {
      setAuthFeedback('Password must be at least 8 characters long.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setAuthFeedback('Passwords do not match.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const headers = await buildAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers,
        body: JSON.stringify({ password: setupPassword }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Could not configure admin password.');
      }
      setAdminSessionToken(data.token);
      setSetupPassword('');
      setSetupConfirm('');
    } catch (err) {
      setAuthFeedback(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthFeedback('');
    if (!unlockPassword) {
      setAuthFeedback('Enter your admin password.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const headers = await buildAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers,
        body: JSON.stringify({ password: unlockPassword }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Invalid admin password.');
      }
      setAdminSessionToken(data.token);
      setUnlockPassword('');
    } catch (err) {
      setAuthFeedback(err instanceof Error ? err.message : 'Unlock failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');
    if (newPw.length < 8) {
      setPwError('New password must be at least 8 characters long.');
      return;
    }
    if (newPw !== confirmNewPw) {
      setPwError('New passwords do not match.');
      return;
    }
    if (!adminSessionToken) return;
    setPwSubmitting(true);
    try {
      const headers = await buildAdminAuthHeaders({
        'X-Admin-Session': adminSessionToken,
        'Content-Type': 'application/json',
      });
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers,
        body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
      });
      const data = (await res.json()) as { token?: string; updatedAt?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Failed to update password.');
      }
      setAdminSessionToken(data.token);
      onSessionTokenChange?.(data.token);
      setCurrentPw('');
      setNewPw('');
      setConfirmNewPw('');
      setPwSuccess('Admin password updated and active session rotated.');
      void fetchAdminStatus(data.token);
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Could not change password.');
    } finally {
      setPwSubmitting(false);
    }
  };

  if (statusLoading && !adminStatus) {
    return (
      <div className="flex-1 h-full flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500 dark:text-slate-400">
        Checking admin authorization...
      </div>
    );
  }

  if (statusError) {
    return (
      <div className="flex-1 h-full flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
        <div className="max-w-md w-full rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 p-6 text-center space-y-3 shadow-sm">
          <ShieldAlert className="w-10 h-10 text-rose-600 dark:text-rose-400 mx-auto" />
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Admin Access Unavailable
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">{statusError}</p>
        </div>
      </div>
    );
  }

  // Gate view: First-run setup or password unlock
  if (!adminSessionToken) {
    const needsSetup = adminStatus && !adminStatus.configured;
    return (
      <div className="flex-1 h-full overflow-y-auto flex items-center justify-center p-6 pb-24 md:pb-6 bg-slate-50 dark:bg-slate-950">
        <div className="max-w-md w-full rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-7 space-y-6">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-teal-600/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {needsSetup ? 'Set Admin Password' : 'Unlock Admin Panel'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Signed in as {adminStatus?.email || currentUser.displayName}
              </p>
            </div>
          </div>

          {needsSetup ? (
            <form onSubmit={handleSetupSubmit} className="space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Create an admin passcode (at least 8 characters) to protect the Admin Panel and chat audit workspace.
              </p>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  New Admin Password
                </label>
                <div className="relative">
                  <input
                    type={showAuthPassword ? 'text' : 'password'}
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full h-11 px-3.5 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowAuthPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label="Toggle password visibility"
                  >
                    {showAuthPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Confirm Admin Password
                </label>
                <input
                  type={showAuthPassword ? 'text' : 'password'}
                  value={setupConfirm}
                  onChange={(e) => setSetupConfirm(e.target.value)}
                  placeholder="Re-enter admin password"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                  required
                />
              </div>

              {authFeedback && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {authFeedback}
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full h-11 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-medium transition-colors"
              >
                {authSubmitting ? 'Saving Passcode...' : 'Claim & Unlock Admin Panel'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleUnlockSubmit} className="space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Enter your admin password to inspect user conversations, view safety reports, or rotate your passcode.
              </p>

              {adminStatus?.envOverride && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                  Passcode is currently enforced by the ADMIN_PASSCODE environment secret.
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Admin Password
                </label>
                <div className="relative">
                  <input
                    type={showAuthPassword ? 'text' : 'password'}
                    value={unlockPassword}
                    onChange={(e) => setUnlockPassword(e.target.value)}
                    placeholder="Enter admin password"
                    className="w-full h-11 px-3.5 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowAuthPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label="Toggle password visibility"
                  >
                    {showAuthPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {authFeedback && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {authFeedback}
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full h-11 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-medium transition-colors"
              >
                {authSubmitting ? 'Verifying...' : 'Unlock Admin Panel'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 h-full flex flex-col min-w-0 bg-slate-50 dark:bg-slate-950 pb-16 md:pb-0 overflow-hidden">
      {/* Admin Workspace Header */}
      <header className="shrink-0 px-5 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-600/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              TO SAY Admin Console
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {conversations.length} conversations · {mergedUsers.length} users · {pendingSignups.length} pending · {reports.length} reports
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            {(
              [
                { id: 'conversations', label: 'All Chats', icon: MessageSquare, badge: 0 },
                { id: 'notifications', label: 'Notifications', icon: Bell, badge: pendingSignups.length },
                { id: 'users', label: 'Users', icon: Users, badge: 0 },
                { id: 'database', label: 'Database', icon: Database, badge: 0 },
                { id: 'security', label: 'Password', icon: KeyRound, badge: 0 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {tab.badge > 0 && (
                    <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-semibold inline-flex items-center justify-center tabular-nums">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              title="Toggle theme"
              aria-label="Toggle theme"
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}

          {onSignOut ? (
            <button
              type="button"
              onClick={onSignOut}
              className="px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAdminSessionToken(null);
                setSelectedConvId(null);
              }}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock</span>
            </button>
          )}
        </div>
      </header>

      {/* TAB 1: All Users' Chat Conversations */}
      {activeTab === 'conversations' && (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Conversation List Column */}
          <aside
            className={`${
              selectedConvId ? 'hidden lg:flex' : 'flex'
            } w-full lg:w-[340px] shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 min-h-0`}
          >
            <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={convSearch}
                  onChange={(e) => setConvSearch(e.target.value)}
                  placeholder="Search conversations or messages..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                {(['all', 'direct', 'group'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setConvFilter(f)}
                    className={`py-1 rounded-lg text-xs font-medium capitalize transition-colors ${
                      convFilter === f
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {f === 'all' ? 'All' : f === 'direct' ? 'Direct' : 'Groups'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
              {filteredConversations.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No conversations match your filter.
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const title = getConversationTitle(conv);
                  const active = selectedConvId === conv.id;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => {
                        setSelectedConvId(conv.id);
                        setMessageSearch('');
                      }}
                      className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors ${
                        active
                          ? 'bg-teal-50/80 dark:bg-teal-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <Avatar src={conv.photoUrl} name={title} size="md" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {title}
                          </span>
                          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                            {formatTimestamp(conv.lastMessageAt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {conv.lastMessageText || 'No messages yet'}
                          </span>
                          <span className="text-[10px] font-mono uppercase text-slate-400 shrink-0">
                            {conv.type === 'group' ? `${conv.memberCount}m` : 'DM'}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Transcript Viewer Column */}
          <section
            className={`${
              selectedConvId ? 'flex' : 'hidden lg:flex'
            } flex-1 flex-col min-w-0 min-h-0 bg-slate-50 dark:bg-slate-950`}
          >
            {selectedConversation ? (
              <>
                <div className="shrink-0 px-5 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedConvId(null)}
                        className="lg:hidden w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
                        aria-label="Back to conversations"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                      <Avatar
                        src={selectedConversation.photoUrl}
                        name={getConversationTitle(selectedConversation)}
                        size="md"
                      />
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {getConversationTitle(selectedConversation)}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                          {selectedConversation.type.toUpperCase()} · {selectedConversation.id}
                        </p>
                      </div>
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={messageSearch}
                        onChange={(e) => setMessageSearch(e.target.value)}
                        placeholder="Filter transcript..."
                        className="w-full h-9 pl-8 pr-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                      />
                    </div>
                  </div>

                  {/* Members Roster */}
                  {selectedMembers.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Participants ({selectedMembers.length}):
                      </span>
                      {selectedMembers.map((m) => (
                        <div
                          key={m.uid}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300"
                        >
                          <Avatar src={m.photoUrl} name={m.displayName} size="xs" />
                          <span>{m.displayName}</span>
                          {m.role === 'admin' && selectedConversation.type === 'group' && (
                            <span className="text-[10px] font-mono text-teal-600 dark:text-teal-400">
                              admin
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-3">
                  {filteredMessages.length === 0 ? (
                    <div className="text-center py-12 text-xs text-slate-500 dark:text-slate-400">
                      No messages in this conversation.
                    </div>
                  ) : (
                    filteredMessages.map((msg) => {
                      if (msg.type === 'system') {
                        return (
                          <div key={msg.id} className="text-center py-1">
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {msg.text} · {formatTimestamp(msg.createdAt)}
                            </span>
                          </div>
                        );
                      }

                      const reactions = Object.entries(msg.reactions || {}).filter(
                        ([, uids]) => Array.isArray(uids) && uids.length > 0,
                      ) as [ReactionKey, string[]][];

                      return (
                        <div
                          key={msg.id}
                          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2 shadow-2xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar
                                src={msg.senderPhoto}
                                name={msg.senderName}
                                size="xs"
                              />
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {msg.senderName}
                              </span>
                              <span className="text-[11px] font-mono text-slate-400 truncate">
                                {msg.senderId.slice(0, 8)}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                              {formatTimestamp(msg.createdAt)}
                              {msg.edited ? ' · edited' : ''}
                            </span>
                          </div>

                          {msg.replyToId && (
                            <div className="rounded-lg bg-slate-100 dark:bg-slate-800/80 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
                              <span className="font-medium">{msg.replyToSender}:</span>{' '}
                              {msg.replyToText}
                            </div>
                          )}

                          {msg.forwardedFrom && (
                            <div className="text-[11px] italic text-slate-500 dark:text-slate-400">
                              Forwarded from {msg.forwardedFrom}
                            </div>
                          )}

                          {msg.deleted ? (
                            <p className="text-xs italic text-slate-400">
                              Message deleted by sender
                            </p>
                          ) : (
                            <>
                              {msg.type === 'image' && isSafeUrl(msg.mediaUrl) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onPreviewImage(msg.mediaUrl, msg.mediaName || 'Image')
                                  }
                                  className="block rounded-xl overflow-hidden max-w-xs border border-slate-200 dark:border-slate-700"
                                >
                                  <img
                                    src={msg.mediaUrl}
                                    alt={msg.mediaName || 'Shared media'}
                                    className="max-h-64 w-auto object-cover"
                                  />
                                </button>
                              )}

                              {msg.type === 'video' && isSafeUrl(msg.mediaUrl) && (
                                <video
                                  src={msg.mediaUrl}
                                  controls
                                  className="rounded-xl max-h-64 max-w-sm bg-black"
                                />
                              )}

                              {(msg.type === 'voice' || msg.type === 'audio') &&
                                isSafeUrl(msg.mediaUrl) && (
                                  <VoiceAudioPlayer
                                    src={msg.mediaUrl}
                                    durationSec={msg.durationSec}
                                    title={msg.mediaName}
                                    isVoice={msg.type === 'voice'}
                                  />
                                )}

                              {msg.type === 'file' && isSafeUrl(msg.mediaUrl) && (
                                <a
                                  href={`${msg.mediaUrl}${
                                    msg.mediaUrl.includes('?') ? '&' : '?'
                                  }download=1`}
                                  download={msg.mediaName || 'file'}
                                  className="inline-flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 text-xs transition-colors"
                                >
                                  <FileText className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                                  <span className="font-medium truncate max-w-[220px]">
                                    {msg.mediaName || 'Document'}
                                  </span>
                                  <span className="text-slate-400 tabular-nums">
                                    {formatFileSize(msg.mediaSize)}
                                  </span>
                                  <Download className="w-3.5 h-3.5 text-slate-500" />
                                </a>
                              )}

                              {msg.text && (
                                <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                                  {msg.text}
                                </p>
                              )}
                            </>
                          )}

                          {reactions.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {reactions.map(([key, uids]) => {
                                const meta = REACTION_META.find((r) => r.key === key);
                                return (
                                  <span
                                    key={key}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs tabular-nums"
                                  >
                                    <span>{meta?.emoji || key}</span>
                                    <span className="text-slate-500 dark:text-slate-400">
                                      {uids.length}
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mb-3">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Select a conversation to inspect
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mt-1">
                  Pick any direct thread or group conversation from the left to view participants and full message history.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Notifications & Sign-up Approvals */}
      {activeTab === 'notifications' && (
        <div className="flex-1 overflow-y-auto p-5 md:p-7 space-y-6">
          <section className="max-w-4xl mx-auto space-y-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>Sign-up Notifications ({pendingSignups.length} pending)</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                New sign-up attempts appear here. Click Accept to approve or Cancel to reject.
              </p>
            </div>
            {effectiveSignupRequests.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No sign-up notifications yet.
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/70 overflow-hidden">
                {effectiveSignupRequests.map((req) => {
                  const busy = busySignupUid === req.uid;
                  return (
                    <div
                      key={req.uid}
                      className={`px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        req.status === 'pending' ? 'bg-amber-50/40 dark:bg-amber-950/15' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={req.photoUrl} name={req.displayName} size="md" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {req.displayName}{' '}
                            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                              @{req.username}
                            </span>
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {req.email || 'No email'} · {req.authProvider} · {formatTimestamp(req.createdAt)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {req.status === 'pending' ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusySignupUid(req.uid);
                                try {
                                  await onAcceptSignup?.(req);
                                  if (adminSessionToken) {
                                    const overview = await fetchWorkspaceAdminOverview(adminSessionToken);
                                    setWorkspaceOverview(overview);
                                  }
                                } finally {
                                  setBusySignupUid(null);
                                }
                              }}
                              className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Accept</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusySignupUid(req.uid);
                                try {
                                  await onCancelSignup?.(req);
                                  if (adminSessionToken) {
                                    const overview = await fetchWorkspaceAdminOverview(adminSessionToken);
                                    setWorkspaceOverview(overview);
                                  }
                                } finally {
                                  setBusySignupUid(null);
                                }
                              }}
                              className="px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-60 text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Cancel</span>
                            </button>
                          </>
                        ) : (
                          <span
                            className={`text-xs font-semibold ${
                              req.status === 'approved'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {req.status === 'approved' ? 'Accepted' : 'Cancelled'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: Users & Safety Reports */}
      {activeTab === 'users' && (
        <div className="flex-1 overflow-y-auto p-5 md:p-7 space-y-8">

          <section className="max-w-5xl mx-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Registered Users ({mergedUsers.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Directory of user accounts, IDs, and presence status.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search by name, email, or code..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {mergedUsers.map(({ uid, account, profile }) => (
                <div
                  key={uid}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex items-start gap-3.5"
                >
                  <Avatar
                    src={profile?.photoUrl || ''}
                    name={profile?.displayName || account?.email || uid}
                    size="md"
                    isOnline={profile?.isOnline}
                    showPresence={Boolean(profile)}
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {profile?.displayName || 'Unnamed User'}
                      </span>
                      {profile?.userCode && (
                        <span className="text-[11px] font-mono text-teal-600 dark:text-teal-400 shrink-0">
                          {profile.userCode}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {account?.email || 'No email record'} {profile?.username ? `· @${profile.username}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {profile?.isOnline ? 'Online now' : formatLastSeen(profile?.lastSeen)} · UID {uid}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="max-w-5xl mx-auto space-y-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Safety Reports ({reports.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Moderation reports submitted by users across conversations.
              </p>
            </div>

            {reports.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No safety reports have been filed.
              </div>
            ) : (
              <div className="space-y-2.5">
                {reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{rep.reason}</span>
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {formatTimestamp(rep.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Reporter:{' '}
                      <span className="font-medium">
                        {publicProfileByUid[rep.reporterUid]?.displayName || rep.reporterUid}
                      </span>{' '}
                      → Reported:{' '}
                      <span className="font-medium">
                        {publicProfileByUid[rep.reportedUid]?.displayName || rep.reportedUid}
                      </span>
                    </p>
                    {rep.details && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{rep.details}</p>
                    )}
                    {rep.conversationId && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedConvId(rep.conversationId);
                          setActiveTab('conversations');
                        }}
                        className="text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline pt-1"
                      >
                        Inspect conversation {rep.conversationId}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: Full Database Overview & Table Explorer */}
      {activeTab === 'database' && (
        <div className="flex-1 overflow-y-auto p-5 md:p-7 space-y-6">
          <section className="max-w-6xl mx-auto space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
                  <Database className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <span>Full Database Engine & Storage</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {dbSummary
                    ? `${dbSummary.engine} (${dbSummary.journalMode}) · ${dbSummary.dbFile} · ${formatFileSize(dbSummary.sizeBytes)} · ${dbSummary.totalTables} tables · ${dbSummary.totalRows.toLocaleString()} records`
                    : 'Loading SQLite relational database metrics...'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={dbLoading}
                  onClick={() => void loadDatabaseInspector(selectedTableName)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${dbLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  disabled={exportingBackup || !adminSessionToken}
                  onClick={async () => {
                    if (!adminSessionToken) return;
                    setExportingBackup(true);
                    setDbError('');
                    try {
                      const user = auth.currentUser;
                      const idToken = user?.emailVerified ? await user.getIdToken() : null;
                      const blob = await exportDatabaseBackup(adminSessionToken, idToken);
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `tosay-database-${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    } catch (err) {
                      setDbError(err instanceof Error ? err.message : 'Export failed.');
                    } finally {
                      setExportingBackup(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{exportingBackup ? 'Exporting...' : 'Export Backup'}</span>
                </button>
              </div>
            </div>

            {dbError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {dbError}
              </div>
            )}

            {dbSummary && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
                {dbSummary.tables.map((tbl) => {
                  const selected = selectedTableName === tbl.name;
                  return (
                    <button
                      key={tbl.name}
                      type="button"
                      onClick={() => setSelectedTableName(tbl.name)}
                      className={`text-left rounded-2xl p-3 border transition-colors ${
                        selected
                          ? 'bg-teal-50/90 dark:bg-teal-950/40 border-teal-500/70'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {tbl.label}
                        </span>
                        <span className="text-xs font-bold text-teal-700 dark:text-teal-300 tabular-nums shrink-0">
                          {tbl.rowCount}
                        </span>
                      </div>
                      <p className="text-[10px] font-mono text-slate-400 truncate mt-0.5">{tbl.name}</p>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 font-mono">
                    {selectedTableName}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tableLoading
                      ? 'Loading records...'
                      : `Showing ${tableData?.rows.length || 0} most recent records`}
                  </p>
                </div>
              </div>

              {tableData && tableData.rows.length > 0 ? (
                <div className="overflow-x-auto max-h-[420px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        {tableData.columns.map((col) => (
                          <th
                            key={col}
                            className="px-3 py-2 font-semibold text-[11px] font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap"
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {tableData.rows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          {tableData.columns.map((col) => {
                            const raw = row[col];
                            const formatted =
                              raw === null || raw === undefined
                                ? '—'
                                : typeof raw === 'object'
                                  ? JSON.stringify(raw)
                                  : String(raw);
                            return (
                              <td
                                key={col}
                                className="px-3 py-2 text-slate-700 dark:text-slate-300 max-w-[240px] truncate whitespace-nowrap font-mono text-[11px]"
                                title={formatted}
                              >
                                {formatted}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {tableLoading ? 'Loading table rows...' : 'No records in this table yet.'}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: Password & Security */}
      {activeTab === 'security' && (
        <div className="flex-1 overflow-y-auto p-5 md:p-8">
          <div className="max-w-lg mx-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 md:p-7 space-y-6 shadow-xs">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-teal-600/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Change Admin Password
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {adminStatus?.updatedAt
                    ? `Last rotated ${new Date(adminStatus.updatedAt).toLocaleString()}`
                    : 'Protected with salted scrypt hashing on the server.'}
                </p>
              </div>
            </div>

            {adminStatus?.envOverride ? (
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 p-4 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                The <span className="font-mono font-semibold">ADMIN_PASSCODE</span> environment secret is currently configured and takes precedence. To manage or rotate the admin password from this panel, clear <span className="font-mono">ADMIN_PASSCODE</span> in Secrets and restart the server.
              </div>
            ) : (
              <form onSubmit={handleChangePassword} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Current Admin Password
                  </label>
                  <div className="relative">
                    <input
                      type={showChangePw ? 'text' : 'password'}
                      value={currentPw}
                      onChange={(e) => setCurrentPw(e.target.value)}
                      placeholder="Enter current password"
                      className="w-full h-10 px-3.5 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowChangePw((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      aria-label="Toggle password visibility"
                    >
                      {showChangePw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    New Admin Password
                  </label>
                  <input
                    type={showChangePw ? 'text' : 'password'}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Confirm New Password
                  </label>
                  <input
                    type={showChangePw ? 'text' : 'password'}
                    value={confirmNewPw}
                    onChange={(e) => setConfirmNewPw(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    required
                  />
                </div>

                {pwError && (
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                    {pwError}
                  </div>
                )}

                {pwSuccess && (
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{pwSuccess}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={pwSubmitting}
                  className="w-full h-10 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-medium transition-colors"
                >
                  {pwSubmitting ? 'Updating Password...' : 'Update Admin Password'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
