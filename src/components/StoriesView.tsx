import { useEffect, useState } from 'react';
import { Eye, Image as ImageIcon, Plus, Send, Trash2, Type, X } from 'lucide-react';
import { collection, onSnapshot, orderBy, query, limit } from 'firebase/firestore';
import { auth, db } from '../firebase';
import type { PublicProfile, Story, StoryView } from '../types';
import { formatTimestamp, isSafeUrl, uploadMediaFile } from '../utils/helpers';
import { Avatar } from './Avatar';

interface StoriesViewProps {
  stories: Story[];
  currentUser: PublicProfile;
  profilesByUid: Record<string, PublicProfile>;
  onCreateStory: (payload: {
    type: 'text' | 'image';
    text: string;
    mediaUrl: string;
    backgroundColor: string;
  }) => Promise<void>;
  onMarkViewed: (storyId: string) => Promise<void>;
  onDeleteStory: (storyId: string) => Promise<void>;
  onReplyToStory: (author: PublicProfile, replyText: string) => Promise<void>;
}

const STORY_THEMES = [
  'from-teal-700 to-slate-900',
  'from-slate-800 to-slate-950',
  'from-sky-700 to-indigo-950',
  'from-amber-600 to-stone-900',
  'from-emerald-700 to-teal-950',
];

export function StoriesView({
  stories,
  currentUser,
  profilesByUid,
  onCreateStory,
  onMarkViewed,
  onDeleteStory,
  onReplyToStory,
}: StoriesViewProps) {
  const [creating, setCreating] = useState(false);
  const [storyType, setStoryType] = useState<'text' | 'image'>('text');
  const [storyText, setStoryText] = useState('');
  const [bgTheme, setBgTheme] = useState(STORY_THEMES[0]);
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [viewingStory, setViewingStory] = useState<Story | null>(null);
  const [views, setViews] = useState<StoryView[]>([]);
  const [replyDraft, setReplyDraft] = useState('');
  const [replySent, setReplySent] = useState(false);

  const nowMs = Date.now();
  const activeStories = stories.filter((s) => {
    const expMs = s.expiresAt?.toMillis?.() ?? 0;
    return expMs > nowMs;
  });

  useEffect(() => {
    if (!viewingStory || viewingStory.authorUid !== currentUser.uid || !auth.currentUser?.emailVerified) {
      setViews([]);
      return;
    }
    const q = query(
      collection(db, 'stories', viewingStory.id, 'views'),
      orderBy('viewedAt', 'desc'),
      limit(50),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setViews(snap.docs.map((d) => d.data() as StoryView));
      },
      () => {},
    );
    return unsub;
  }, [viewingStory?.id, viewingStory?.authorUid, currentUser.uid]);

  const handleOpenStory = (story: Story) => {
    setViewingStory(story);
    setReplyDraft('');
    setReplySent(false);
    if (story.authorUid !== currentUser.uid) {
      void onMarkViewed(story.id);
    }
  };

  const handleUploadImage = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file, file.name, file.type);
      setImageUrl(uploaded.url);
      setStoryType('image');
    } finally {
      setUploading(false);
    }
  };

  const handlePublish = async () => {
    if (storyType === 'text' && !storyText.trim()) return;
    if (storyType === 'image' && !imageUrl) return;
    setBusy(true);
    try {
      await onCreateStory({
        type: storyType,
        text: storyText.trim(),
        mediaUrl: imageUrl,
        backgroundColor: bgTheme,
      });
      setCreating(false);
      setStoryText('');
      setImageUrl('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 p-5 sm:p-8 pb-24 md:pb-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Stories & Status Updates
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Share moments and quick updates that remain visible for 24 hours.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Story</span>
          </button>
        </div>

        {activeStories.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
            <p className="text-base font-medium text-slate-800 dark:text-slate-200">
              No active stories yet
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Publish a photo or status note to share with your contacts. Stories automatically expire after 24 hours.
            </p>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium"
            >
              <Plus className="w-4 h-4" />
              Post First Story
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {activeStories.map((story) => (
              <button
                key={story.id}
                type="button"
                onClick={() => handleOpenStory(story)}
                className="group relative aspect-[3/4] rounded-2xl overflow-hidden text-left border border-slate-200 dark:border-slate-800 shadow-xs hover:shadow-md transition-all"
              >
                {story.type === 'image' && isSafeUrl(story.mediaUrl) ? (
                  <img
                    src={story.mediaUrl}
                    alt={story.authorName}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div
                    className={`absolute inset-0 bg-gradient-to-br ${story.backgroundColor} flex items-center justify-center p-5`}
                  >
                    <p className="text-white text-center text-sm font-medium leading-relaxed line-clamp-6">
                      {story.text}
                    </p>
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/35" />

                <div className="relative z-10 h-full flex flex-col justify-between p-3.5">
                  <div className="flex items-center gap-2">
                    <Avatar
                      src={story.authorPhoto}
                      name={story.authorName}
                      size="xs"
                      className="ring-2 ring-teal-400 rounded-full"
                    />
                    <span className="text-xs font-medium text-white truncate">
                      {story.authorUid === currentUser.uid ? 'Your Story' : story.authorName}
                    </span>
                  </div>
                  <div>
                    {story.type === 'image' && story.text && (
                      <p className="text-xs text-white/90 line-clamp-2 mb-1">{story.text}</p>
                    )}
                    <span className="text-[11px] text-white/75 tabular-nums">
                      {formatTimestamp(story.createdAt)}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Create Story Modal */}
      {creating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold">Create Story</h2>
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setStoryType('text')}
                  className={`py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                    storyType === 'text'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>Text Status</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStoryType('image')}
                  className={`py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                    storyType === 'image'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Photo Story</span>
                </button>
              </div>

              {storyType === 'text' ? (
                <>
                  <div
                    className={`h-48 rounded-2xl bg-gradient-to-br ${bgTheme} p-5 flex items-center justify-center`}
                  >
                    <textarea
                      rows={4}
                      maxLength={400}
                      value={storyText}
                      onChange={(e) => setStoryText(e.target.value)}
                      placeholder="What are you working on today?"
                      className="w-full bg-transparent text-white placeholder:text-white/60 text-center text-base font-medium focus:outline-none resize-none"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    {STORY_THEMES.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setBgTheme(t)}
                        className={`w-8 h-8 rounded-full bg-gradient-to-br ${t} ${
                          bgTheme === t ? 'ring-2 ring-teal-500 ring-offset-2 dark:ring-offset-slate-900' : ''
                        }`}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  {imageUrl ? (
                    <div className="relative h-52 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800">
                      <img src={imageUrl} alt="Story preview" className="w-full h-full object-cover" />
                    </div>
                  ) : (
                    <label className="h-44 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-teal-500 transition-colors">
                      <ImageIcon className="w-6 h-6 text-slate-400" />
                      <span className="text-xs text-slate-500">
                        {uploading ? 'Uploading photo...' : 'Choose an image for your story'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handleUploadImage(e.target.files?.[0])}
                      />
                    </label>
                  )}
                  <input
                    type="text"
                    maxLength={400}
                    value={storyText}
                    onChange={(e) => setStoryText(e.target.value)}
                    placeholder="Add a caption (optional)"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>
              )}

              <button
                type="button"
                disabled={
                  busy ||
                  uploading ||
                  (storyType === 'text' ? !storyText.trim() : !imageUrl)
                }
                onClick={handlePublish}
                className="w-full min-h-[44px] rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-medium transition-colors"
              >
                {busy ? 'Publishing...' : 'Share Story (24h)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Story Viewer */}
      {viewingStory && (
        <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-lg flex items-center justify-center p-4">
          <div className="relative w-full max-w-md h-[82vh] max-h-[720px] rounded-3xl overflow-hidden bg-slate-900 border border-white/10 shadow-2xl flex flex-col justify-between">
            {viewingStory.type === 'image' && isSafeUrl(viewingStory.mediaUrl) ? (
              <img
                src={viewingStory.mediaUrl}
                alt={viewingStory.authorName}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div
                className={`absolute inset-0 bg-gradient-to-br ${viewingStory.backgroundColor} flex items-center justify-center p-8`}
              >
                <p className="text-white text-xl font-medium text-center leading-relaxed">
                  {viewingStory.text}
                </p>
              </div>
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/60 pointer-events-none" />

            {/* Top Bar */}
            <div className="relative z-10 p-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Avatar src={viewingStory.authorPhoto} name={viewingStory.authorName} size="sm" />
                <div>
                  <div className="text-sm font-semibold text-white">
                    {viewingStory.authorName}
                  </div>
                  <div className="text-[11px] text-white/75 tabular-nums">
                    {formatTimestamp(viewingStory.createdAt)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {viewingStory.authorUid === currentUser.uid && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteStory(viewingStory.id);
                      setViewingStory(null);
                    }}
                    className="w-9 h-9 rounded-full bg-white/10 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
                    title="Delete story"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewingStory(null)}
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Bottom Caption / Reply / Views */}
            <div className="relative z-10 p-4 space-y-3">
              {viewingStory.type === 'image' && viewingStory.text && (
                <p className="text-sm text-white text-center">{viewingStory.text}</p>
              )}

              {viewingStory.authorUid === currentUser.uid ? (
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
                    placeholder={replySent ? 'Reply sent!' : `Reply to ${viewingStory.authorName}...`}
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-white/15 backdrop-blur-md border border-white/20 text-white placeholder:text-white/70 text-sm focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!replyDraft.trim()}
                    onClick={async () => {
                      const author = profilesByUid[viewingStory.authorUid];
                      if (!author) return;
                      await onReplyToStory(author, replyDraft.trim());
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
      )}
    </div>
  );
}
