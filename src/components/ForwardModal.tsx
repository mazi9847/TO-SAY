import { useState } from 'react';
import { Forward, Search, X } from 'lucide-react';
import type { Message, UserChatSummary } from '../types';
import { Avatar } from './Avatar';

interface ForwardModalProps {
  message: Message;
  chats: UserChatSummary[];
  onClose: () => void;
  onForward: (targetConversationId: string) => Promise<void>;
}

export function ForwardModal({ message, chats, onClose, onForward }: ForwardModalProps) {
  const [queryText, setQueryText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = chats.filter((c) =>
    c.title.toLowerCase().includes(queryText.trim().toLowerCase()),
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden flex flex-col max-h-[80vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Forward Message
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 text-xs text-slate-600 dark:text-slate-300 truncate">
            {message.text || message.mediaName || `Shared ${message.type}`}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search chats..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
          </div>

          <div className="space-y-1">
            {filtered.map((chat) => (
              <div
                key={chat.conversationId}
                className="flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={chat.photoUrl} name={chat.title} size="sm" />
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {chat.title}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={async () => {
                    setBusyId(chat.conversationId);
                    try {
                      await onForward(chat.conversationId);
                      onClose();
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                >
                  <Forward className="w-3.5 h-3.5" />
                  <span>{busyId === chat.conversationId ? 'Sending' : 'Send'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
