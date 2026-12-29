import { useMemo, useState } from 'react';
import {
  Ban,
  MessageSquare,
  Phone,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Video,
} from 'lucide-react';
import type { ContactEntry, PublicProfile } from '../types';
import { formatLastSeen } from '../utils/helpers';
import { Avatar } from './Avatar';

interface ContactsViewProps {
  currentUser: PublicProfile;
  allUsers: PublicProfile[];
  contacts: ContactEntry[];
  blockedUids: Set<string>;
  onStartChat: (user: PublicProfile) => Promise<void>;
  onStartCall: (user: PublicProfile, callType: 'audio' | 'video') => void;
  onAddContact: (user: PublicProfile) => Promise<void>;
  onRemoveContact: (uid: string) => Promise<void>;
  onUnblockUser: (uid: string) => Promise<void>;
}

export function ContactsView({
  currentUser,
  allUsers,
  contacts,
  blockedUids,
  onStartChat,
  onStartCall,
  onAddContact,
  onRemoveContact,
  onUnblockUser,
}: ContactsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [tab, setTab] = useState<'directory' | 'contacts'>('directory');

  const contactUidSet = useMemo(
    () => new Set(contacts.map((c) => c.contactUid)),
    [contacts],
  );

  const visibleUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allUsers
      .filter((u) => {
        if (u.uid === currentUser.uid) return false;
        if (tab === 'contacts' && !contactUidSet.has(u.uid)) return false;
        if (!q) return true;
        return (
          u.displayName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.userCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(b.isOnline) - Number(a.isOnline));
  }, [allUsers, currentUser.uid, tab, contactUidSet, searchQuery]);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 p-5 sm:p-8 pb-24 md:pb-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              People & Contacts
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Discover people globally by name, @username, or unique user ID ({currentUser.userCode}).
            </p>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 self-start">
            <button
              type="button"
              onClick={() => setTab('directory')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                tab === 'directory'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Global Directory ({Math.max(0, allUsers.length - 1)})
            </button>
            <button
              type="button"
              onClick={() => setTab('contacts')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                tab === 'contacts'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              My Contacts ({contacts.length})
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search global directory by display name, @username, or VSP-XXXXXX ID..."
            className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          />
        </div>

        {visibleUsers.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {tab === 'contacts' ? 'Your contacts list is empty' : 'No matching users found'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tab === 'contacts'
                ? 'Switch to Global Directory to add people to your saved contacts.'
                : 'Try a different search query or invite someone to join TO SAY.'}
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleUsers.map((user) => {
              const isContact = contactUidSet.has(user.uid);
              const isBlocked = blockedUids.has(user.uid);

              return (
                <div
                  key={user.uid}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <Avatar
                      src={user.photoUrl}
                      name={user.displayName}
                      size="md"
                      isOnline={user.isOnline}
                      showPresence={user.showOnlineStatus}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {user.displayName}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        @{user.username} · {user.userCode}
                      </p>
                      <p className="text-[11px] text-teal-600 dark:text-teal-400 mt-1">
                        {user.showOnlineStatus
                          ? user.isOnline
                            ? 'Online'
                            : formatLastSeen(user.lastSeen)
                          : 'Status private'}
                      </p>
                      {user.bio && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 line-clamp-2">
                          {user.bio}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    {isBlocked ? (
                      <button
                        type="button"
                        onClick={() => void onUnblockUser(user.uid)}
                        className="flex-1 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 text-slate-700 dark:text-slate-200"
                      >
                        <Ban className="w-3.5 h-3.5 text-rose-500" />
                        <span>Unblock</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void onStartChat(user)}
                          className="flex-1 py-2 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Message</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(user, 'audio')}
                          title="Voice call"
                          className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(user, 'video')}
                          title="Video call"
                          className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
                        >
                          <Video className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            isContact ? void onRemoveContact(user.uid) : void onAddContact(user)
                          }
                          title={isContact ? 'Remove contact' : 'Save contact'}
                          className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors ${
                            isContact
                              ? 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isContact ? (
                            <UserCheck className="w-3.5 h-3.5" />
                          ) : (
                            <UserPlus className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
