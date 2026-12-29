import { useMemo, useState } from 'react';
import {
  Archive,
  BellOff,
  MessageSquarePlus,
  MoreVertical,
  Pin,
  Search,
  Users,
} from 'lucide-react';
import type { PublicProfile, UserChatSummary } from '../types';
import { formatTimestamp } from '../utils/helpers';
import { Avatar } from './Avatar';

interface ChatSidebarProps {
  chats: UserChatSummary[];
  profilesByUid: Record<string, PublicProfile>;
  activeConversationId: string | null;
  onSelectChat: (conversationId: string) => void;
  onNewDirectChat: () => void;
  onNewGroupChat: () => void;
  onToggleArchive: (chat: UserChatSummary) => void;
  onToggleMute: (chat: UserChatSummary) => void;
  onTogglePin: (chat: UserChatSummary) => void;
}

export function ChatSidebar({
  chats,
  profilesByUid,
  activeConversationId,
  onSelectChat,
  onNewDirectChat,
  onNewGroupChat,
  onToggleArchive,
  onToggleMute,
  onTogglePin,
}: ChatSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread' | 'groups' | 'archived'>('all');
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return chats
      .filter((chat) => {
        if (filter === 'archived') {
          if (!chat.archived) return false;
        } else {
          if (chat.archived) return false;
          if (filter === 'unread' && chat.unreadCount <= 0) return false;
          if (filter === 'groups' && chat.type !== 'group') return false;
        }
        if (!q) return true;
        return (
          chat.title.toLowerCase().includes(q) ||
          chat.lastMessageText.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinnedChat !== b.pinnedChat) return a.pinnedChat ? -1 : 1;
        const tA = a.lastMessageAt?.toMillis?.() ?? 0;
        const tB = b.lastMessageAt?.toMillis?.() ?? 0;
        return tB - tA;
      });
  }, [chats, filter, searchQuery]);

  const archivedCount = chats.filter((c) => c.archived).length;

  return (
    <section className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 w-full md:w-[340px] lg:w-[360px] shrink-0">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-slate-200/80 dark:border-slate-800/80 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Messages
          </h1>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onNewDirectChat}
              title="New direct message"
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span>New</span>
            </button>
            <button
              type="button"
              onClick={onNewGroupChat}
              title="Create group chat"
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Users className="w-4 h-4" />
              <span>Group</span>
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search conversations..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-transparent focus:border-teal-500/60 focus:bg-white dark:focus:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none transition-colors"
          />
        </div>

        {/* Interactive Filter Tabs */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/70">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'unread', label: 'Unread' },
              { id: 'groups', label: 'Groups' },
              { id: 'archived', label: archivedCount > 0 ? `Arch (${archivedCount})` : 'Archived' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`py-1.5 px-1.5 text-xs font-medium rounded-lg transition-colors truncate ${
                filter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 pb-20 md:pb-4">
        {filteredChats.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {filter === 'archived'
                ? 'No archived conversations'
                : searchQuery
                  ? 'No conversations match your search'
                  : 'No conversations yet'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {filter === 'archived'
                ? 'Chats you archive will appear here cleanly out of your main inbox.'
                : 'Start a one-to-one message or create a group workspace to begin chatting.'}
            </p>
            {filter !== 'archived' && !searchQuery && (
              <button
                type="button"
                onClick={onNewDirectChat}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium transition-colors"
              >
                <MessageSquarePlus className="w-4 h-4" />
                Start a Conversation
              </button>
            )}
          </div>
        ) : (
          filteredChats.map((chat) => {
            const isSelected = chat.conversationId === activeConversationId;
            const peer = chat.peerUid ? profilesByUid[chat.peerUid] : undefined;
            const displayTitle = peer?.displayName || chat.title;
            const displayPhoto = peer?.photoUrl || chat.photoUrl;
            const isPeerOnline = Boolean(peer?.showOnlineStatus && peer?.isOnline);

            return (
              <div
                key={chat.conversationId}
                className={`relative group flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-teal-50/80 dark:bg-teal-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
                onClick={() => {
                  setMenuOpenId(null);
                  onSelectChat(chat.conversationId);
                }}
              >
                <Avatar
                  src={displayPhoto}
                  name={displayTitle}
                  size="md"
                  isOnline={isPeerOnline}
                  showPresence={chat.type === 'direct'}
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {displayTitle}
                      </span>
                      {chat.pinnedChat && (
                        <Pin className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
                      )}
                      {chat.muted && (
                        <BellOff className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                      {formatTimestamp(chat.lastMessageAt)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {chat.lastMessageText || 'No messages yet'}
                    </p>
                    {chat.unreadCount > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-teal-600 text-white text-[11px] font-semibold flex items-center justify-center tabular-nums shrink-0">
                        {chat.unreadCount > 99 ? '99+' : chat.unreadCount}
                      </span>
                    )}
                  </div>
                </div>

                {/* Quick Context Menu Trigger */}
                <div
                  className="shrink-0"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpenId(
                      menuOpenId === chat.conversationId ? null : chat.conversationId,
                    );
                  }}
                >
                  <button
                    type="button"
                    aria-label="Conversation options"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </div>

                {menuOpenId === chat.conversationId && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-4 top-12 z-30 w-44 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg py-1 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onTogglePin(chat);
                        setMenuOpenId(null);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700/60 flex items-center gap-2 text-slate-700 dark:text-slate-200"
                    >
                      <Pin className="w-3.5 h-3.5" />
                      {chat.pinnedChat ? 'Unpin chat' : 'Pin chat'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMute(chat);
                        setMenuOpenId(null);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700/60 flex items-center gap-2 text-slate-700 dark:text-slate-200"
                    >
                      <BellOff className="w-3.5 h-3.5" />
                      {chat.muted ? 'Unmute notifications' : 'Mute notifications'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onToggleArchive(chat);
                        setMenuOpenId(null);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700/60 flex items-center gap-2 text-slate-700 dark:text-slate-200"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      {chat.archived ? 'Unarchive chat' : 'Archive chat'}
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
