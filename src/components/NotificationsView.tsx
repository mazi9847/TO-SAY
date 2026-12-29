import { useMemo, useState } from 'react';
import {
  AtSign,
  Bell,
  Check,
  CheckCheck,
  Heart,
  MessageCircle,
  MessageSquare,
  Radio,
  Settings,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { NotificationItem, SignupRequest, UserChatSummary } from '../types';
import { formatTimestamp, isSafeUrl } from '../utils/helpers';
import { Avatar } from './Avatar';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  unreadChats?: UserChatSummary[];
  isAdmin?: boolean;
  signupRequests?: SignupRequest[];
  onAcceptSignup?: (request: SignupRequest) => Promise<void>;
  onCancelSignup?: (request: SignupRequest) => Promise<void>;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onOpenNotification: (item: NotificationItem) => void;
  onOpenChat?: (conversationId: string) => void;
  onOpenProfile: (uid: string) => void;
  onOpenSettings?: () => void;
}

type NotificationFilter = 'all' | 'unread' | 'signups' | NotificationItem['type'];

export function NotificationsView({
  notifications,
  unreadChats = [],
  isAdmin = false,
  signupRequests = [],
  onAcceptSignup,
  onCancelSignup,
  onMarkRead,
  onMarkAllRead,
  onOpenNotification,
  onOpenChat,
  onOpenProfile,
  onOpenSettings,
}: NotificationsViewProps) {
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const pendingSignups = useMemo(
    () => signupRequests.filter((r) => r.status === 'pending'),
    [signupRequests],
  );
  const unreadCount = notifications.filter((n) => !n.read).length;
  const totalUnreadDm = unreadChats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  const filterCounts = useMemo(() => {
    const counts: Record<NotificationFilter, number> = {
      all: notifications.length + (isAdmin ? pendingSignups.length : 0),
      unread: unreadCount + (isAdmin ? pendingSignups.length : 0),
      signups: isAdmin ? signupRequests.length : 0,
      like: 0,
      comment: 0,
      follow: 0,
      mention: 0,
      live: 0,
    };
    notifications.forEach((n) => {
      counts[n.type] += 1;
    });
    return counts;
  }, [notifications, unreadCount, isAdmin, pendingSignups.length, signupRequests.length]);

  const visibleNotifications = useMemo(() => {
    if (filter === 'signups') return [];
    if (filter === 'all') return notifications;
    if (filter === 'unread') return notifications.filter((n) => !n.read);
    return notifications.filter((n) => n.type === filter);
  }, [notifications, filter]);

  const visibleSignupRequests = useMemo(() => {
    if (!isAdmin) return [];
    if (filter === 'signups') return signupRequests;
    if (filter === 'all' || filter === 'unread') return pendingSignups;
    return [];
  }, [isAdmin, filter, signupRequests, pendingSignups]);

  const handleDecision = async (req: SignupRequest, decision: 'accept' | 'cancel') => {
    setBusyUid(req.uid);
    try {
      if (decision === 'accept' && onAcceptSignup) {
        await onAcceptSignup(req);
      } else if (decision === 'cancel' && onCancelSignup) {
        await onCancelSignup(req);
      }
    } finally {
      setBusyUid(null);
    }
  };

  const getTypeIcon = (type: NotificationItem['type']) => {
    switch (type) {
      case 'like':
        return <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />;
      case 'comment':
        return <MessageCircle className="w-3.5 h-3.5 text-sky-500" />;
      case 'follow':
        return <UserPlus className="w-3.5 h-3.5 text-teal-500" />;
      case 'mention':
        return <AtSign className="w-3.5 h-3.5 text-amber-500" />;
      case 'live':
        return <Radio className="w-3.5 h-3.5 text-rose-500" />;
    }
  };

  const filters: { id: NotificationFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'unread', label: 'Unread' },
    ...(isAdmin ? [{ id: 'signups' as const, label: 'Sign-ups' }] : []),
    { id: 'like', label: 'Likes' },
    { id: 'comment', label: 'Comments' },
    { id: 'follow', label: 'Follows' },
    { id: 'mention', label: 'Mentions' },
    { id: 'live', label: 'Live' },
  ];

  const totalAlerts = unreadCount + totalUnreadDm + (isAdmin ? pendingSignups.length : 0);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 pb-24 md:pb-10">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-600/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Notifications
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {totalAlerts > 0
                  ? `${isAdmin && pendingSignups.length > 0 ? `${pendingSignups.length} pending sign-ups · ` : ''}${unreadCount} unread activity · ${totalUnreadDm} unread messages`
                  : 'All caught up'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void onMarkAllRead()}
                className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <CheckCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>Mark all read</span>
              </button>
            )}
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
                title="Notification Settings"
                aria-label="Notification Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Admin Sign-Up Approval Queue */}
        {visibleSignupRequests.length > 0 && (
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>Sign-up Requests</span>
              </span>
              <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {pendingSignups.length} awaiting decision
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {visibleSignupRequests.map((req) => {
                const isBusy = busyUid === req.uid;
                const isPending = req.status === 'pending';
                return (
                  <div
                    key={req.uid}
                    className={`px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isPending ? 'bg-amber-50/40 dark:bg-amber-950/15' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={req.photoUrl} name={req.displayName} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {req.displayName}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            @{req.username}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                          {req.email || 'No email provided'} ·{' '}
                          <span className="capitalize">{req.authProvider}</span> sign-up
                        </p>
                        <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                          {formatTimestamp(req.createdAt)}
                          {req.status === 'approved' && ' · Accepted'}
                          {req.status === 'rejected' && ' · Cancelled'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isPending ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDecision(req, 'accept')}
                            className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Saving...' : 'Accept'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDecision(req, 'cancel')}
                            className="px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-60 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        </>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs font-semibold ${
                              req.status === 'approved'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {req.status === 'approved' ? 'Accepted' : 'Cancelled'}
                          </span>
                          {req.status === 'rejected' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDecision(req, 'accept')}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-teal-600 dark:text-teal-400 transition-colors"
                            >
                              Accept Instead
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Unread Direct Messages Alert Strip */}
        {unreadChats.length > 0 && onOpenChat && (
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>Unread Direct Messages</span>
              </span>
              <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 tabular-nums">
                {totalUnreadDm} new
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {unreadChats.slice(0, 4).map((chat) => (
                <button
                  key={chat.conversationId}
                  type="button"
                  onClick={() => onOpenChat(chat.conversationId)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={chat.photoUrl} name={chat.title} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {chat.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {chat.lastMessageText || 'New message'}
                      </p>
                    </div>
                  </div>
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-teal-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums shrink-0">
                    {chat.unreadCount}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {filters.map((f) => {
            const active = filter === f.id;
            const count = filterCounts[f.id];
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 border transition-colors ${
                  active
                    ? 'bg-teal-600 border-teal-600 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-teal-500'
                }`}
              >
                <span>{f.label}</span>
                {count > 0 && (
                  <span className={`text-[10px] tabular-nums ${active ? 'text-white/90' : 'text-slate-400'}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Notifications List */}
        {filter === 'signups' ? (
          visibleSignupRequests.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-2.5">
              <UserCheck className="w-8 h-8 text-teal-600 dark:text-teal-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                No sign-up requests yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                New sign-up attempts appear here with Accept and Cancel buttons before onboarding finishes.
              </p>
            </div>
          ) : null
        ) : visibleNotifications.length === 0 && visibleSignupRequests.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-2.5">
            <Bell className="w-8 h-8 text-teal-600 dark:text-teal-400 mx-auto" />
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {filter === 'all' ? 'No activity yet' : `No ${filter} notifications`}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
              Likes, comments, new followers, @mentions, and live stream alerts appear here in real time.
            </p>
          </div>
        ) : visibleNotifications.length > 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/70 overflow-hidden">
            {visibleNotifications.map((item) => (
              <div
                key={item.id}
                onClick={() => {
                  if (!item.read) void onMarkRead(item.id);
                  onOpenNotification(item);
                }}
                className={`px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                  item.read
                    ? 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    : 'bg-teal-50/60 dark:bg-teal-950/20 hover:bg-teal-50 dark:hover:bg-teal-950/35'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!item.read) void onMarkRead(item.id);
                      onOpenProfile(item.actorUid);
                    }}
                    className="relative shrink-0"
                  >
                    <Avatar src={item.actorPhoto} name={item.actorName} size="md" />
                    <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center">
                      {getTypeIcon(item.type)}
                    </span>
                  </button>

                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-snug">
                      <span className="font-semibold mr-1">@{item.actorUsername}</span>
                      <span className="text-slate-600 dark:text-slate-300">
                        {item.previewText}
                      </span>
                    </p>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {formatTimestamp(item.createdAt)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!item.read && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onMarkRead(item.id);
                      }}
                      title="Mark as read"
                      aria-label="Mark as read"
                      className="w-7 h-7 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/40 text-teal-600 dark:text-teal-400 flex items-center justify-center"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {item.mediaThumb && isSafeUrl(item.mediaThumb) && (
                    <img
                      src={item.mediaThumb}
                      alt="Activity media"
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
