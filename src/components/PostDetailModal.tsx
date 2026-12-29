import { useEffect, useState, type FormEvent } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  Heart,
  MapPin,
  MessageCircle,
  Pencil,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { OperationType, auth, db, handleFirestoreError } from '../firebase';
import type { PublicProfile, SocialComment, SocialPost } from '../types';
import { formatTimestamp, isSafeUrl } from '../utils/helpers';
import { Avatar } from './Avatar';
import { RichSocialText } from './RichSocialText';

interface PostDetailModalProps {
  post: SocialPost;
  currentUser: PublicProfile;
  isLiked: boolean;
  isSaved: boolean;
  workspaceComments?: SocialComment[];
  onClose: () => void;
  onToggleLike: () => Promise<void>;
  onToggleSave: () => Promise<void>;
  onAddComment: (
    text: string,
    replyTo?: { id: string; username: string } | null,
  ) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
  onUpdatePost: (updates: { caption: string; location: string }) => Promise<void>;
  onDeletePost: () => Promise<void>;
  onSharePost: () => void;
  onOpenProfile: (uidOrUsername: string) => void;
  onSelectHashtag: (tag: string) => void;
}

export function PostDetailModal({
  post,
  currentUser,
  isLiked,
  isSaved,
  workspaceComments,
  onClose,
  onToggleLike,
  onToggleSave,
  onAddComment,
  onDeleteComment,
  onUpdatePost,
  onDeletePost,
  onSharePost,
  onOpenProfile,
  onSelectHashtag,
}: PostDetailModalProps) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [cloudComments, setCloudComments] = useState<SocialComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; username: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editCaption, setEditCaption] = useState(post.caption);
  const [editLocation, setEditLocation] = useState(post.location);
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    if (!auth.currentUser?.emailVerified) return;
    const q = query(
      collection(db, 'posts', post.id, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setCloudComments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as SocialComment));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `posts/${post.id}/comments`),
    );
    return unsub;
  }, [post.id]);

  const comments = workspaceComments !== undefined ? workspaceComments : cloudComments;

  const handlePostComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || submitting || post.commentsDisabled) return;
    setSubmitting(true);
    try {
      await onAddComment(commentText.trim(), replyTo);
      setCommentText('');
      setReplyTo(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    try {
      await onUpdatePost({ caption: editCaption, location: editLocation });
      setEditing(false);
    } finally {
      setSavingEdit(false);
    }
  };

  const safeUrls = post.mediaUrls.filter(isSafeUrl);
  const currentMedia = safeUrls[slideIdx] || safeUrls[0] || '';
  const isOwner = post.authorUid === currentUser.uid;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left Media Stage */}
        <div className="md:col-span-7 bg-black flex items-center justify-center relative min-h-[280px] max-h-[48vh] md:max-h-[90vh]">
          {post.mediaType === 'video' && currentMedia ? (
            <video src={currentMedia} controls autoPlay loop className="w-full h-full max-h-[86vh] object-contain" />
          ) : currentMedia ? (
            <img
              src={currentMedia}
              alt={post.caption || post.authorName}
              referrerPolicy="no-referrer"
              className="w-full h-full max-h-[86vh] object-contain"
            />
          ) : null}

          {safeUrls.length > 1 && (
            <>
              {slideIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}
              {slideIdx < safeUrls.length - 1 && (
                <button
                  type="button"
                  onClick={() => setSlideIdx((i) => Math.min(safeUrls.length - 1, i + 1))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5">
                {safeUrls.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setSlideIdx(i)}
                    className={`w-1.5 h-1.5 rounded-full transition-all ${
                      i === slideIdx ? 'bg-white w-3' : 'bg-white/45'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Right Header + Comments + Actions */}
        <div className="md:col-span-5 flex flex-col h-[42vh] md:h-[85vh] bg-white dark:bg-slate-900 border-t md:border-t-0 md:border-l border-slate-200 dark:border-slate-800">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProfile(post.authorUid);
              }}
              className="flex items-center gap-2.5 min-w-0 text-left"
            >
              <Avatar src={post.authorPhoto} name={post.authorName} size="sm" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  @{post.authorUsername}
                </p>
                {post.location && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span className="truncate">{post.location}</span>
                  </p>
                )}
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => setEditing((v) => !v)}
                    title="Edit post"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeletePost();
                      onClose();
                    }}
                    title="Delete post"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {editing ? (
              <form onSubmit={handleSaveEdit} className="space-y-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3">
                <textarea
                  rows={3}
                  maxLength={2200}
                  value={editCaption}
                  onChange={(e) => setEditCaption(e.target.value)}
                  placeholder="Edit caption..."
                  className="w-full p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm resize-none"
                />
                <input
                  type="text"
                  maxLength={100}
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                  placeholder="Location"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="px-3 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-medium"
                  >
                    {savingEdit ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </form>
            ) : (
              post.caption && (
                <div className="flex items-start gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <Avatar src={post.authorPhoto} name={post.authorName} size="xs" />
                  <div className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenProfile(post.authorUid);
                      }}
                      className="font-semibold mr-1.5 hover:underline"
                    >
                      @{post.authorUsername}
                    </button>
                    <RichSocialText
                      text={post.caption}
                      onSelectHashtag={(tag) => {
                        onClose();
                        onSelectHashtag(tag);
                      }}
                      onSelectMention={(uname) => {
                        onClose();
                        onOpenProfile(uname);
                      }}
                    />
                    <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                      {formatTimestamp(post.createdAt)}
                    </div>
                  </div>
                </div>
              )
            )}

            {post.commentsDisabled ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                Comments are turned off for this post.
              </p>
            ) : comments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
                No comments yet. Start the conversation below.
              </p>
            ) : (
              <div className="space-y-3.5">
                {comments.map((c) => {
                  const canDelete = c.authorUid === currentUser.uid || isOwner;
                  return (
                    <div key={c.id} className="flex items-start gap-2.5 group">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenProfile(c.authorUid);
                        }}
                      >
                        <Avatar src={c.authorPhoto} name={c.authorName} size="xs" />
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenProfile(c.authorUid);
                            }}
                            className="font-semibold mr-1.5 hover:underline"
                          >
                            @{c.authorUsername}
                          </button>
                          {c.replyToUsername && (
                            <span className="text-sky-600 dark:text-sky-400 mr-1">
                              @{c.replyToUsername}
                            </span>
                          )}
                          <RichSocialText
                            text={c.text}
                            onSelectHashtag={(tag) => {
                              onClose();
                              onSelectHashtag(tag);
                            }}
                            onSelectMention={(uname) => {
                              onClose();
                              onOpenProfile(uname);
                            }}
                          />
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-400">
                          <span className="tabular-nums">{formatTimestamp(c.createdAt)}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setReplyTo({ id: c.id, username: c.authorUsername })
                            }
                            className="hover:text-slate-700 dark:hover:text-slate-200 font-medium"
                          >
                            Reply
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void onDeleteComment(c.id)}
                              className="opacity-0 group-hover:opacity-100 text-rose-500 hover:underline transition-opacity"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bottom Actions + Comment Composer */}
          <div className="shrink-0 border-t border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5 bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void onToggleLike()}
                  className="p-1.5 -ml-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  aria-label={isLiked ? 'Unlike post' : 'Like post'}
                >
                  <Heart
                    className={`w-5 h-5 transition-transform active:scale-125 ${
                      isLiked
                        ? 'fill-rose-500 text-rose-500'
                        : 'text-slate-700 dark:text-slate-200'
                    }`}
                  />
                </button>
                <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  <MessageCircle className="w-5 h-5" />
                  <span>{post.commentsCount}</span>
                </span>
                <button
                  type="button"
                  onClick={onSharePost}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  aria-label="Share to DM"
                >
                  <Send className="w-5 h-5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => void onToggleSave()}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label={isSaved ? 'Remove bookmark' : 'Save post'}
              >
                <Bookmark
                  className={`w-5 h-5 ${
                    isSaved
                      ? 'fill-teal-600 text-teal-600 dark:fill-teal-400 dark:text-teal-400'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                />
              </button>
            </div>

            {!post.hideLikes && (
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {post.likesCount.toLocaleString()} {post.likesCount === 1 ? 'like' : 'likes'}
              </p>
            )}

            {!post.commentsDisabled && (
              <form onSubmit={handlePostComment} className="space-y-1.5">
                {replyTo && (
                  <div className="flex items-center justify-between text-[11px] text-slate-500 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                    <span className="inline-flex items-center gap-1">
                      <CornerDownRight className="w-3 h-3" />
                      Replying to @{replyTo.username}
                    </span>
                    <button type="button" onClick={() => setReplyTo(null)}>
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add a comment..."
                    maxLength={1000}
                    className="flex-1 h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                  <button
                    type="submit"
                    disabled={!commentText.trim() || submitting}
                    className="px-3.5 h-9 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-45 text-white text-xs font-medium"
                  >
                    Post
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
