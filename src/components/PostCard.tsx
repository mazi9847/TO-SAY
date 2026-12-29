import { useEffect, useRef, useState, type FormEvent } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Send,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { auth, db } from '../firebase';
import type { PublicProfile, SocialPost } from '../types';
import { formatTimestamp, isSafeUrl } from '../utils/helpers';
import { Avatar } from './Avatar';
import { RichSocialText } from './RichSocialText';

interface PostCardProps {
  post: SocialPost;
  currentUser: PublicProfile;
  isFollowingAuthor: boolean;
  isSaved: boolean;
  likedOverride?: boolean;
  onToggleFollow: () => void;
  onToggleLike: (currentlyLiked: boolean) => Promise<void>;
  onToggleSave: () => Promise<void>;
  onQuickComment: (text: string) => Promise<void>;
  onOpenDetail: (isLiked: boolean) => void;
  onSharePost: () => void;
  onDeletePost: () => Promise<void>;
  onOpenProfile: (uidOrUsername: string) => void;
  onSelectHashtag: (tag: string) => void;
}

export function PostCard({
  post,
  currentUser,
  isFollowingAuthor,
  isSaved,
  likedOverride,
  onToggleFollow,
  onToggleLike,
  onToggleSave,
  onQuickComment,
  onOpenDetail,
  onSharePost,
  onDeletePost,
  onOpenProfile,
  onSelectHashtag,
}: PostCardProps) {
  const [cloudLiked, setCloudLiked] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [muted, setMuted] = useState(true);
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [quickComment, setQuickComment] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);

  const lastTapRef = useRef(0);

  useEffect(() => {
    if (!auth.currentUser?.emailVerified) return;
    const unsub = onSnapshot(
      doc(db, 'posts', post.id, 'likes', currentUser.uid),
      (snap) => setCloudLiked(snap.exists()),
      () => {},
    );
    return unsub;
  }, [post.id, currentUser.uid]);

  const isLiked = likedOverride !== undefined ? likedOverride : cloudLiked;

  const safeUrls = post.mediaUrls.filter(isSafeUrl);
  const currentUrl = safeUrls[slideIdx] || safeUrls[0] || '';
  const isOwner = post.authorUid === currentUser.uid;

  const triggerHeartBurst = () => {
    setShowHeartBurst(true);
    window.setTimeout(() => setShowHeartBurst(false), 680);
    if (!isLiked) {
      void onToggleLike(false);
    }
  };

  const handleMediaTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 320) {
      triggerHeartBurst();
    }
    lastTapRef.current = now;
  };

  const handleCommentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickComment.trim() || commentBusy || post.commentsDisabled) return;
    setCommentBusy(true);
    try {
      await onQuickComment(quickComment.trim());
      setQuickComment('');
    } finally {
      setCommentBusy(false);
    }
  };

  return (
    <article className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onOpenProfile(post.authorUid)}
            className="shrink-0"
          >
            <Avatar src={post.authorPhoto} name={post.authorName} size="sm" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm">
              <button
                type="button"
                onClick={() => onOpenProfile(post.authorUid)}
                className="font-semibold text-slate-900 dark:text-slate-100 hover:underline truncate"
              >
                @{post.authorUsername}
              </button>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {formatTimestamp(post.createdAt)}
              </span>
            </div>
            {post.location && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 truncate max-w-full">
                <MapPin className="w-3 h-3 shrink-0" />
                <span className="truncate">{post.location}</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 relative">
          {!isOwner && !isFollowingAuthor && (
            <button
              type="button"
              onClick={onToggleFollow}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold text-teal-600 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition-colors"
            >
              Follow
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowMenu((v) => !v)}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Post options"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {showMenu && (
            <div className="absolute right-0 top-10 z-20 w-44 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  onOpenDetail(isLiked);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Open post details
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  onOpenProfile(post.authorUid);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                View @{post.authorUsername}
              </button>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    void onDeletePost();
                  }}
                  className="w-full text-left px-3.5 py-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete post</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Media Stage */}
      <div
        className="relative bg-slate-950 select-none cursor-pointer flex items-center justify-center max-h-[560px] overflow-hidden"
        onClick={handleMediaTap}
        onDoubleClick={triggerHeartBurst}
      >
        {post.mediaType === 'video' && currentUrl ? (
          <div className="relative w-full">
            <video
              src={currentUrl}
              playsInline
              muted={muted}
              loop
              autoPlay
              className="w-full max-h-[560px] object-cover"
            />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMuted((m) => !m);
              }}
              aria-label={muted ? 'Unmute video' : 'Mute video'}
              className="absolute bottom-3 right-3 w-8 h-8 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-black/80"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        ) : currentUrl ? (
          <img
            src={currentUrl}
            alt={post.caption || post.authorName}
            referrerPolicy="no-referrer"
            className="w-full max-h-[560px] object-cover"
          />
        ) : null}

        {showHeartBurst && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <Heart className="w-20 h-20 fill-white text-white drop-shadow-xl animate-ping" />
          </div>
        )}

        {safeUrls.length > 1 && (
          <>
            {slideIdx > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideIdx((i) => Math.max(0, i - 1));
                }}
                className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            {slideIdx < safeUrls.length - 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideIdx((i) => Math.min(safeUrls.length - 1, i + 1));
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
            <div className="absolute top-3 right-3 px-2 py-0.5 rounded-lg bg-black/65 text-white text-[11px] font-medium tabular-nums">
              {slideIdx + 1}/{safeUrls.length}
            </div>
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5">
              {safeUrls.map((_, idx) => (
                <span
                  key={idx}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === slideIdx ? 'w-3.5 bg-white' : 'w-1.5 bg-white/50'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Action Bar */}
      <div className="px-4 pt-3 pb-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void onToggleLike(isLiked)}
              className="min-w-[40px] min-h-[40px] -ml-2 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={isLiked ? 'Unlike post' : 'Like post'}
            >
              <Heart
                className={`w-[22px] h-[22px] transition-transform active:scale-125 ${
                  isLiked
                    ? 'fill-rose-500 text-rose-500'
                    : 'text-slate-800 dark:text-slate-100'
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => onOpenDetail(isLiked)}
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 transition-colors"
              aria-label="Open comments"
            >
              <MessageCircle className="w-[22px] h-[22px]" />
            </button>

            <button
              type="button"
              onClick={onSharePost}
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 transition-colors"
              aria-label="Share post to DM"
            >
              <Send className="w-[21px] h-[21px]" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void onToggleSave()}
            className="min-w-[40px] min-h-[40px] -mr-2 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label={isSaved ? 'Unsave post' : 'Save post'}
          >
            <Bookmark
              className={`w-[22px] h-[22px] ${
                isSaved
                  ? 'fill-teal-600 text-teal-600 dark:fill-teal-400 dark:text-teal-400'
                  : 'text-slate-800 dark:text-slate-100'
              }`}
            />
          </button>
        </div>

        {/* Like & Comment Summary */}
        {!post.hideLikes && (
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {post.likesCount.toLocaleString()} {post.likesCount === 1 ? 'like' : 'likes'}
          </p>
        )}

        {post.caption && (
          <div className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
            <button
              type="button"
              onClick={() => onOpenProfile(post.authorUid)}
              className="font-semibold mr-1.5 hover:underline"
            >
              @{post.authorUsername}
            </button>
            <RichSocialText
              text={post.caption}
              onSelectHashtag={onSelectHashtag}
              onSelectMention={onOpenProfile}
            />
          </div>
        )}

        {!post.commentsDisabled && post.commentsCount > 0 && (
          <button
            type="button"
            onClick={() => onOpenDetail(isLiked)}
            className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 tabular-nums"
          >
            View all {post.commentsCount} {post.commentsCount === 1 ? 'comment' : 'comments'}
          </button>
        )}

        {!post.commentsDisabled && (
          <form onSubmit={handleCommentSubmit} className="pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
            <input
              type="text"
              value={quickComment}
              onChange={(e) => setQuickComment(e.target.value)}
              placeholder="Add a comment..."
              maxLength={1000}
              className="flex-1 bg-transparent text-xs py-1.5 focus:outline-none text-slate-800 dark:text-slate-200 placeholder:text-slate-400"
            />
            {quickComment.trim() && (
              <button
                type="submit"
                disabled={commentBusy}
                className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline px-1.5"
              >
                {commentBusy ? '...' : 'Post'}
              </button>
            )}
          </form>
        )}
      </div>
    </article>
  );
}
