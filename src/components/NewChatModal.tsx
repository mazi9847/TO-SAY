import { useMemo, useState } from 'react';
import { Check, Search, Upload, Users, X } from 'lucide-react';
import { PRESET_AVATARS, type PublicProfile } from '../types';
import { uploadMediaFile } from '../utils/helpers';
import { Avatar } from './Avatar';

interface NewChatModalProps {
  mode: 'direct' | 'group';
  currentUser: PublicProfile;
  users: PublicProfile[];
  blockedUids: Set<string>;
  onClose: () => void;
  onStartDirect: (peer: PublicProfile) => Promise<void>;
  onCreateGroup: (
    name: string,
    description: string,
    photoUrl: string,
    members: PublicProfile[],
  ) => Promise<void>;
}

export function NewChatModal({
  mode,
  currentUser,
  users,
  blockedUids,
  onClose,
  onStartDirect,
  onCreateGroup,
}: NewChatModalProps) {
  const [queryText, setQueryText] = useState('');
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupPhoto, setGroupPhoto] = useState(PRESET_AVATARS[2]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const candidates = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return users.filter((u) => {
      if (u.uid === currentUser.uid || blockedUids.has(u.uid)) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.userCode.toLowerCase().includes(q)
      );
    });
  }, [users, currentUser.uid, blockedUids, queryText]);

  const toggleMember = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleGroupPhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadMediaFile(file, file.name, file.type);
      setGroupPhoto(uploaded.url);
    } catch {
      // Fallback keeps current avatar
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim() || selectedIds.length === 0) return;
    setBusy(true);
    try {
      const selectedProfiles = users.filter((u) => selectedIds.includes(u.uid));
      await onCreateGroup(groupName, groupDesc, groupPhoto, selectedProfiles);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {mode === 'direct' ? 'Start a Conversation' : 'Create Group Chat'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {mode === 'group' && (
            <div className="space-y-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-4">
                <Avatar src={groupPhoto} name={groupName || 'Group'} size="lg" />
                <div className="flex-1 space-y-2">
                  <input
                    type="text"
                    maxLength={100}
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="Group name (e.g. Design Studio)"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-600 dark:text-teal-400 cursor-pointer hover:underline">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingPhoto ? 'Uploading...' : 'Upload group picture'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleGroupPhotoUpload(e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
              <textarea
                rows={2}
                maxLength={400}
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
                placeholder="Group description (optional)"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40 resize-none"
              />
            </div>
          )}

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search by name, @username, or user ID (VSP-...)"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
          </div>

          <div className="space-y-1 max-h-64 overflow-y-auto">
            {candidates.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No matching users found. Invite teammates to sign in so they appear in directory search.
              </div>
            ) : (
              candidates.map((user) => {
                const selected = selectedIds.includes(user.uid);
                return (
                  <button
                    key={user.uid}
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (mode === 'direct') {
                        setBusy(true);
                        try {
                          await onStartDirect(user);
                          onClose();
                        } finally {
                          setBusy(false);
                        }
                      } else {
                        toggleMember(user.uid);
                      }
                    }}
                    className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl text-left transition-colors ${
                      selected
                        ? 'bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800/70 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={user.photoUrl}
                        name={user.displayName}
                        size="sm"
                        isOnline={user.isOnline}
                        showPresence={user.showOnlineStatus}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {user.displayName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          @{user.username} · {user.userCode}
                        </div>
                      </div>
                    </div>
                    {mode === 'group' && (
                      <div
                        className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                          selected
                            ? 'bg-teal-600 border-teal-600 text-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" />}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {mode === 'group' && (
          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {selectedIds.length} member{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            <button
              type="button"
              disabled={busy || !groupName.trim() || selectedIds.length === 0}
              onClick={handleCreateGroup}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
            >
              <Users className="w-4 h-4" />
              <span>{busy ? 'Creating...' : 'Create Group'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
