import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { Eye, Send, Trash2, X } from 'lucide-react';
import { auth, db } from '../firebase';
import type { PublicProfile, Story, StoryView } from '../types';
import { formatTimestamp, isSafeUrl } from '../utils/helpers';
import { Avatar } from './Avatar';

interface StoryViewerModalProps {
  story: Story;
  currentUser: PublicProfile;
  authorProfile?: PublicProfile;
  workspaceViews?: StoryView[];
  onClose: () => void;
  onMarkViewed: (storyId: string) => Promise<void>;
  onDeleteStory: (storyId: string) => Promise<void>;
  onReplyToStory: (author: PublicProfile, replyText: string) => Promise<void>;
  onOpenProfile?: (uid: string) => void;
}

export function StoryViewerModal({
  story,
  currentUser,
  authorProfile,
  workspaceViews,
  onClose,
  onMarkViewed,
  onDeleteStory,
  onReplyToStory,
  onOpenProfile,
}: StoryViewerModalProps) {
  const [cloudViews, setCloudViews] = useState<StoryView[]>([]);
  const [replyDraft, setReplyDraft] = useState('');
  const [replySent, setReplySent] = useState(false);

  useEffect(() => {
    if (story.authorUid !== currentUser.uid) {
      void onMarkViewed(story.id);
      setCloudViews([]);
      return;
    }
    if (!auth.currentUser?.emailVerified) return;
    const q = query(
      collection(db, 'stories', story.id, 'views'),
      orderBy('viewedAt', 'desc'),
      limit(50),
    );
    const unsub = onSnapshot(
      q,
      (snap) => setCloudViews(snap.docs.map((d) => d.data() as StoryView)),
      () => {},
    );
    return unsub;
  }, [story.id, story.authorUid, currentUser.uid]);

  const views = workspaceViews ?? cloudViews;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-lg flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md h-[82vh] max-h-[720px] rounded-3xl overflow-hidden bg-slate-900 border border-white/10 shadow-2xl flex flex-col justify-between"
        onClick={(e) => e.stopPropagation()}
      >
        {story.type === 'image' && isSafeUrl(story.mediaUrl) ? (
          <img
            src={story.mediaUrl}
            alt={story.authorName}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div
            className={`absolute inset-0 bg-gradient-to-br ${story.backgroundColor} flex items-center justify-center p-8`}
          >
            <p className="text-white text-xl font-medium text-center leading-relaxed">
              {story.text}
            </p>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/60 pointer-events-none" />

        <div className="relative z-10 p-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              if (onOpenProfile) {
                onClose();
                onOpenProfile(story.authorUid);
              }
            }}
            className="flex items-center gap-2.5 text-left"
          >
            <Avatar src={story.authorPhoto} name={story.authorName} size="sm" />
            <div>
              <div className="text-sm font-semibold text-white">{story.authorName}</div>
              <div className="text-[11px] text-white/75 tabular-nums">
                {formatTimestamp(story.createdAt)}
              </div>
            </div>
          </button>
          <div className="flex items-center gap-1.5">
            {story.authorUid === currentUser.uid && (
              <button
                type="button"
                onClick={async () => {
                  await onDeleteStory(story.id);
                  onClose();
                }}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
                title="Delete story"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="relative z-10 p-4 space-y-3">
          {story.type === 'image' && story.text && (
            <p className="text-sm text-white text-center">{story.text}</p>
          )}

          {story.authorUid === currentUser.uid ? (
            <div className="rounded-xl bg-white/10 backdrop-blur-md p-3 text-white text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-medium">
                <Eye className="w-3.5 h-3.5" />
                <span className="tabular-nums">
                  {views.length} view{views.length === 1 ? '' : 's'}
                </span>
              </div>
              {views.length > 0 && (
                <p className="text-white/75 truncate">
                  Seen by {views.map((v) => v.viewerName).join(', ')}
                </p>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                placeholder={replySent ? 'Reply sent!' : `Reply to ${story.authorName}...`}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-white/15 backdrop-blur-md border border-white/20 text-white placeholder:text-white/70 text-sm focus:outline-none"
              />
              <button
                type="button"
                disabled={!replyDraft.trim() || !authorProfile}
                onClick={async () => {
                  if (!authorProfile) return;
                  await onReplyToStory(authorProfile, replyDraft.trim());
                  setReplyDraft('');
                  setReplySent(true);
                }}
                className="w-10 h-10 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white flex items-center justify-center"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
