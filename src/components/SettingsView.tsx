import { useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  LogOut,
  Moon,
  Palette,
  Shield,
  Sun,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import {
  PRESET_AVATARS,
  WALLPAPER_OPTIONS,
  type BlockedEntry,
  type PublicProfile,
  type ThemeMode,
  type UserAccount,
} from '../types';
import { uploadMediaFile } from '../utils/helpers';
import { Avatar } from './Avatar';

interface SettingsViewProps {
  profile: PublicProfile;
  account: UserAccount;
  blockedUsers: BlockedEntry[];
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSaveProfile: (updates: {
    displayName: string;
    username: string;
    bio: string;
    photoUrl: string;
  }) => Promise<void>;
  onUpdateAccount: (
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
  ) => Promise<void>;
  onUnblockUser: (uid: string) => Promise<void>;
  onSignOut?: () => Promise<void>;
}

export function SettingsView({
  profile,
  account,
  blockedUsers,
  theme,
  onToggleTheme,
  onSaveProfile,
  onUpdateAccount,
  onUnblockUser,
  onSignOut,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio);
  const [photoUrl, setPhotoUrl] = useState(profile.photoUrl);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadMediaFile(file, file.name, file.type);
      setPhotoUrl(uploaded.url);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveProfile({ displayName, username, bio, photoUrl });
      setSavedToast(true);
      window.setTimeout(() => setSavedToast(false), 2200);
    } finally {
      setSaving(false);
    }
  };

  const handleEnablePushNotifications = async (enabled: boolean) => {
    if (enabled && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      const perm = await Notification.requestPermission().catch(() => 'denied');
      if (perm !== 'granted') return;
    }
    await onUpdateAccount({ desktopNotifications: enabled });
  };

  const copyUserCode = async () => {
    await navigator.clipboard.writeText(profile.userCode).catch(() => {});
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 p-5 sm:p-8 pb-24 md:pb-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Profile & Settings
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Manage your identity, appearance, notifications, and privacy controls.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onSignOut && (
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium inline-flex items-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>

        {/* Profile Editor */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <UserIcon className="w-4 h-4 text-teal-600" />
            <span>Public Profile</span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <Avatar src={photoUrl} name={displayName} size="xl" />
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingAvatar ? 'Uploading...' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => void copyUserCode()}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-mono inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>ID: {profile.userCode}</span>
                  {copiedId ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500">Studio presets:</span>
                {PRESET_AVATARS.map((url, idx) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setPhotoUrl(url)}
                    className={`w-7 h-7 rounded-full overflow-hidden border transition-all ${
                      photoUrl === url
                        ? 'border-teal-500 ring-2 ring-teal-500/40'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                    title={`Preset avatar ${idx + 1}`}
                  >
                    <img src={url} alt={`Preset ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Display Name
              </label>
              <input
                type="text"
                maxLength={64}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Username
              </label>
              <input
                type="text"
                maxLength={32}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Bio / Status Note
            </label>
            <textarea
              rows={2}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40 resize-none"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Account Email: {account.email}
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              {savedToast ? <Check className="w-4 h-4" /> : null}
              <span>{savedToast ? 'Saved' : saving ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </section>

        {/* Appearance & Chat Wallpaper */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Palette className="w-4 h-4 text-teal-600" />
              <span>Appearance & Chat Wallpaper</span>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-xs font-medium inline-flex items-center gap-2"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {WALLPAPER_OPTIONS.map((wp) => {
              const active = account.chatWallpaper === wp.id;
              return (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => void onUpdateAccount({ chatWallpaper: wp.id })}
                  className={`p-2 rounded-xl border text-left transition-all ${
                    active
                      ? 'border-teal-500 ring-2 ring-teal-500/30 bg-teal-50/40 dark:bg-teal-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="h-16 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 mb-2 border border-black/5 dark:border-white/5">
                    {wp.imageUrl ? (
                      <img src={wp.imageUrl} alt={wp.label} className="w-full h-full object-cover" />
                    ) : wp.id === 'subtle-grid' ? (
                      <div
                        className="w-full h-full opacity-60"
                        style={{
                          backgroundImage:
                            'linear-gradient(to right, rgba(148,163,184,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.35) 1px, transparent 1px)',
                          backgroundSize: '12px 12px',
                        }}
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-teal-500/20 to-slate-700/15" />
                    )}
                  </div>
                  <div className="text-xs font-medium truncate">{wp.label}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Notifications */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Bell className="w-4 h-4 text-teal-600" />
            <span>Notifications</span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium">Sound notifications</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Play a subtle chime when messages arrive in other conversations
                </div>
              </div>
              <input
                type="checkbox"
                checked={account.soundNotifications}
                onChange={(e) =>
                  void onUpdateAccount({ soundNotifications: e.target.checked })
                }
                className="w-4 h-4 accent-teal-600"
              />
            </label>

            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium">Browser push notifications</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Show desktop alerts when TO SAY is in the background
                </div>
              </div>
              <input
                type="checkbox"
                checked={account.desktopNotifications}
                onChange={(e) => void handleEnablePushNotifications(e.target.checked)}
                className="w-4 h-4 accent-teal-600"
              />
            </label>

            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium">Show message previews</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Include message content inside incoming notification popups
                </div>
              </div>
              <input
                type="checkbox"
                checked={account.messagePreviewNotifications}
                onChange={(e) =>
                  void onUpdateAccount({ messagePreviewNotifications: e.target.checked })
                }
                className="w-4 h-4 accent-teal-600"
              />
            </label>
          </div>
        </section>

        {/* Privacy & Blocked Users */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Shield className="w-4 h-4 text-teal-600" />
            <span>Privacy & Safety</span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium">Show online & last seen status</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Allow other users to see when you are active
                </div>
              </div>
              <input
                type="checkbox"
                checked={account.showOnlineStatus}
                onChange={(e) =>
                  void onUpdateAccount({ showOnlineStatus: e.target.checked })
                }
                className="w-4 h-4 accent-teal-600"
              />
            </label>

            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium">Read receipts</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Share when you have read incoming messages
                </div>
              </div>
              <input
                type="checkbox"
                checked={account.showReadReceipts}
                onChange={(e) =>
                  void onUpdateAccount({ showReadReceipts: e.target.checked })
                }
                className="w-4 h-4 accent-teal-600"
              />
            </label>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Blocked Users ({blockedUsers.length})
            </div>
            {blockedUsers.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                You have not blocked any users.
              </p>
            ) : (
              <div className="space-y-1.5">
                {blockedUsers.map((b) => (
                  <div
                    key={b.blockedUid}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60"
                  >
                    <span className="text-xs font-medium">{b.displayName}</span>
                    <button
                      type="button"
                      onClick={() => void onUnblockUser(b.blockedUid)}
                      className="text-xs text-teal-600 dark:text-teal-400 font-medium hover:underline"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
