import { useState } from 'react';
import {
  Archive,
  Ban,
  BellOff,
  Check,
  Edit3,
  Flag,
  LogOut,
  Megaphone,
  Shield,
  ShieldOff,
  Upload,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  Conversation,
  ConversationMember,
  Message,
  PublicProfile,
  UserChatSummary,
} from '../types';
import { formatLastSeen, isSafeUrl, uploadMediaFile } from '../utils/helpers';
import { Avatar } from './Avatar';

interface ChatInfoDrawerProps {
  conversation: Conversation;
  chatSummary: UserChatSummary | undefined;
  members: ConversationMember[];
  messages: Message[];
  currentUser: PublicProfile;
  peerProfile?: PublicProfile;
  allUsers: PublicProfile[];
  isBlocked: boolean;
  onClose: () => void;
  onToggleMute: () => void;
  onToggleArchive: () => void;
  onBlockUser: (peer: PublicProfile) => Promise<void>;
  onUnblockUser: (uid: string) => Promise<void>;
  onReportUser: (peer: PublicProfile, reason: string, details: string) => Promise<void>;
  onUpdateGroup: (updates: {
    name?: string;
    description?: string;
    photoUrl?: string;
    announcement?: string;
  }) => Promise<void>;
  onAddMember: (user: PublicProfile) => Promise<void>;
  onRemoveMember: (member: ConversationMember) => Promise<void>;
  onToggleAdmin: (uid: string, nextRole: 'admin' | 'member') => Promise<void>;
  onPreviewImage: (url: string, title: string) => void;
}

export function ChatInfoDrawer({
  conversation,
  chatSummary,
  members,
  messages,
  currentUser,
  peerProfile,
  allUsers,
  isBlocked,
  onClose,
  onToggleMute,
  onToggleArchive,
  onBlockUser,
  onUnblockUser,
  onReportUser,
  onUpdateGroup,
  onAddMember,
  onRemoveMember,
  onToggleAdmin,
  onPreviewImage,
}: ChatInfoDrawerProps) {
  const myMember = members.find((m) => m.uid === currentUser.uid);
  const isAdmin = myMember?.role === 'admin';

  const [editingGroup, setEditingGroup] = useState(false);
  const [groupName, setGroupName] = useState(conversation.name);
  const [groupDesc, setGroupDesc] = useState(conversation.description);
  const [announcementDraft, setAnnouncementDraft] = useState(conversation.announcement);
  const [editingAnnouncement, setEditingAnnouncement] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState('Harassment or abuse');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const sharedMedia = messages
    .filter((m) => !m.deleted && m.type === 'image' && isSafeUrl(m.mediaUrl))
    .slice(-9)
    .reverse();

  const existingMemberUids = new Set(members.map((m) => m.uid));
  const addableUsers = allUsers.filter(
    (u) =>
      !existingMemberUids.has(u.uid) &&
      (u.displayName.toLowerCase().includes(memberSearch.toLowerCase()) ||
        u.username.toLowerCase().includes(memberSearch.toLowerCase())),
  );

  const handleGroupPhotoChange = async (file: File | undefined) => {
    if (!file || !isAdmin) return;
    setBusy(true);
    try {
      const uploaded = await uploadMediaFile(file, file.name, file.type);
      await onUpdateGroup({ photoUrl: uploaded.url });
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="w-full sm:w-[340px] shrink-0 h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col z-20">
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {conversation.type === 'group' ? 'Group Details' : 'Contact Info'}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {/* Identity Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="relative">
            <Avatar
              src={conversation.type === 'group' ? conversation.photoUrl : peerProfile?.photoUrl}
              name={
                conversation.type === 'group'
                  ? conversation.name
                  : peerProfile?.displayName || chatSummary?.title || 'User'
              }
              size="xl"
              isOnline={Boolean(peerProfile?.showOnlineStatus && peerProfile?.isOnline)}
              showPresence={conversation.type === 'direct'}
            />
            {conversation.type === 'group' && isAdmin && (
              <label
                title="Change group photo"
                className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-teal-600 text-white flex items-center justify-center cursor-pointer shadow-sm hover:bg-teal-700"
              >
                <Upload className="w-3.5 h-3.5" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleGroupPhotoChange(e.target.files?.[0])}
                />
              </label>
            )}
          </div>

          {conversation.type === 'direct' && peerProfile ? (
            <div>
              <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {peerProfile.displayName}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                @{peerProfile.username} · {peerProfile.userCode}
              </p>
              <p className="text-xs text-teal-600 dark:text-teal-400 mt-1">
                {peerProfile.showOnlineStatus
                  ? peerProfile.isOnline
                    ? 'Online now'
                    : formatLastSeen(peerProfile.lastSeen)
                  : 'Status hidden'}
              </p>
              {peerProfile.bio && (
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-2.5 leading-relaxed">
                  {peerProfile.bio}
                </p>
              )}
            </div>
          ) : (
            <div className="w-full">
              {editingGroup ? (
                <div className="space-y-2 text-left">
                  <input
                    type="text"
                    maxLength={100}
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                  />
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={groupDesc}
                    onChange={(e) => setGroupDesc(e.target.value)}
                    placeholder="Group description..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs resize-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingGroup(false)}
                      className="px-3 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onUpdateGroup({ name: groupName, description: groupDesc });
                          setEditingGroup(false);
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-medium inline-flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-center gap-2">
                    <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {conversation.name}
                    </h4>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setGroupName(conversation.name);
                          setGroupDesc(conversation.description);
                          setEditingGroup(true);
                        }}
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        title="Edit group info"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {members.length} member{members.length === 1 ? '' : 's'}
                  </p>
                  {conversation.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                      {conversation.description}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Group Announcement */}
        {conversation.type === 'group' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                <Megaphone className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                Group Announcement
              </span>
              {isAdmin && !editingAnnouncement && (
                <button
                  type="button"
                  onClick={() => {
                    setAnnouncementDraft(conversation.announcement);
                    setEditingAnnouncement(true);
                  }}
                  className="text-xs text-teal-600 dark:text-teal-400 hover:underline"
                >
                  {conversation.announcement ? 'Edit' : 'Post'}
                </button>
              )}
            </div>

            {editingAnnouncement ? (
              <div className="space-y-2">
                <textarea
                  rows={2}
                  maxLength={500}
                  value={announcementDraft}
                  onChange={(e) => setAnnouncementDraft(e.target.value)}
                  placeholder="Share an important update with all members..."
                  className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs resize-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingAnnouncement(false)}
                    className="px-2.5 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-700/60"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await onUpdateGroup({ announcement: announcementDraft });
                        setEditingAnnouncement(false);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-teal-600 text-white text-xs font-medium"
                  >
                    Publish
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {conversation.announcement || 'No group announcement posted yet.'}
              </p>
            )}
          </div>
        )}

        {/* Quick Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <BellOff className="w-3.5 h-3.5" />
            <span>{chatSummary?.muted ? 'Unmute' : 'Mute'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleArchive}
            className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>{chatSummary?.archived ? 'Unarchive' : 'Archive'}</span>
          </button>
        </div>

        {/* Group Members */}
        {conversation.type === 'group' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Members ({members.length})
              </span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowAddMember((v) => !v)}
                  className="text-xs font-medium text-teal-600 dark:text-teal-400 inline-flex items-center gap-1 hover:underline"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Member</span>
                </button>
              )}
            </div>

            {showAddMember && isAdmin && (
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                <input
                  type="search"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search people to add..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                />
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {addableUsers.length === 0 ? (
                    <p className="text-[11px] text-slate-500 text-center py-2">
                      No other users available to add.
                    </p>
                  ) : (
                    addableUsers.map((u) => (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={async () => {
                          await onAddMember(u);
                          setShowAddMember(false);
                        }}
                        className="w-full flex items-center justify-between p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-700/60 text-left"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Avatar src={u.photoUrl} name={u.displayName} size="xs" />
                          <span className="text-xs truncate">{u.displayName}</span>
                        </div>
                        <span className="text-[11px] text-teal-600 dark:text-teal-400 font-medium">
                          Add
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              {members.map((m) => (
                <div
                  key={m.uid}
                  className="flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={m.photoUrl} name={m.displayName} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {m.displayName} {m.uid === currentUser.uid ? '(You)' : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        @{m.username} · {m.role === 'admin' ? 'Admin' : 'Member'}
                      </div>
                    </div>
                  </div>

                  {isAdmin && m.uid !== currentUser.uid && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title={m.role === 'admin' ? 'Demote to member' : 'Promote to admin'}
                        onClick={() =>
                          void onToggleAdmin(m.uid, m.role === 'admin' ? 'member' : 'admin')
                        }
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700/70"
                      >
                        {m.role === 'admin' ? (
                          <ShieldOff className="w-3.5 h-3.5" />
                        ) : (
                          <Shield className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        title="Remove from group"
                        onClick={() => void onRemoveMember(m)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {myMember && (
              <button
                type="button"
                onClick={() => void onRemoveMember(myMember)}
                className="w-full px-3 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Leave Group
              </button>
            )}
          </div>
        )}

        {/* Shared Media */}
        <div className="space-y-2.5">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
            Shared Photos
          </span>
          {sharedMedia.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Photos shared in this conversation will appear here.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {sharedMedia.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onPreviewImage(m.mediaUrl, m.mediaName || 'Shared Photo')}
                  className="aspect-square rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 hover:opacity-90 transition-opacity"
                >
                  <img
                    src={m.mediaUrl}
                    alt={m.mediaName || 'Shared photo'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Direct Chat Safety Controls */}
        {conversation.type === 'direct' && peerProfile && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <button
              type="button"
              onClick={() =>
                isBlocked ? void onUnblockUser(peerProfile.uid) : void onBlockUser(peerProfile)
              }
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Ban className="w-3.5 h-3.5" />
              <span>{isBlocked ? 'Unblock User' : 'Block User'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowReportForm((v) => !v);
                setReportSent(false);
              }}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Report User</span>
            </button>

            {showReportForm && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                {reportSent ? (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    Report submitted for safety review.
                  </p>
                ) : (
                  <>
                    <select
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                    >
                      <option>Harassment or abuse</option>
                      <option>Spam or phishing</option>
                      <option>Impersonation</option>
                      <option>Inappropriate content</option>
                    </select>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                      placeholder="Additional context (optional)"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs resize-none"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onReportUser(peerProfile, reportReason, reportDetails);
                          setReportSent(true);
                          setReportDetails('');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-full py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium"
                    >
                      Submit Report
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
