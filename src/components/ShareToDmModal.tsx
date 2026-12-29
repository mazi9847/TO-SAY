import { useState } from 'react';
import { Check, Search, Send, X } from 'lucide-react';
import type { PublicProfile, SocialPost, SocialReel, UserChatSummary } from '../types';
import { Avatar } from './Avatar';

interface ShareToDmModalProps {
  item: { type: 'post'; data: SocialPost } | { type: 'reel'; data: SocialReel };
  chats: UserChatSummary[];
  profilesByUid: Record<string, PublicProfile>;
  onClose: () => void;
  onSendToChat: (conversationId: string, note: string) => Promise<void>;
}

export function ShareToDmModal({
  item,
  chats,
  profilesByUid,
  onClose,
  onSendToChat,
}: ShareToDmModalProps) {
  const [search, setSearch] = useState('');
  const [note, setNote] = useState('');
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);

  const filtered = chats.filter((c) => {
    const peer = c.peerUid ? profilesByUid[c.peerUid] : undefined;
    const label = `${c.title} ${peer?.username || ''}`.toLowerCase();
    return label.includes(search.trim().toLowerCase());
  });

  const handleSend = async (cid: string) => {
    if (sendingId || sentIds[cid]) return;
    setSendingId(cid);
    try {
      await onSendToChat(cid, note.trim());
      setSentIds((prev) => ({ ...prev, [cid]: true }));
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Share {item.type === 'post' ? 'Post' : 'Reel'} to Direct
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search conversations..."
              className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
          </div>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Write an optional message..."
            maxLength={200}
            className="w-full h-9 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          />
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No active conversations yet. Start a Direct Message in Messages or from any user profile.
            </div>
          ) : (
            filtered.map((chat) => {
              const peer = chat.peerUid ? profilesByUid[chat.peerUid] : undefined;
              const isSent = Boolean(sentIds[chat.conversationId]);
              return (
                <div
                  key={chat.conversationId}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={chat.photoUrl} name={chat.title} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {chat.title}
                      </p>
                      {peer?.username && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          @{peer.username}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isSent || sendingId === chat.conversationId}
                    onClick={() => void handleSend(chat.conversationId)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                      isSent
                        ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-teal-600 hover:bg-teal-700 text-white'
                    }`}
                  >
                    {isSent ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Sent</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>{sendingId === chat.conversationId ? 'Sending' : 'Send'}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
