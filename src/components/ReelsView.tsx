import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  Eye,
  Film,
  Heart,
  MessageCircle,
  Music,
  Pause,
  Play,
  Plus,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { OperationType, auth, db, handleFirestoreError } from '../firebase';
import {
  addReelComment,
  deleteReelComment,
  incrementReelView,
} from '../services/socialService';
import type { PublicProfile, SocialComment, SocialReel } from '../types';
import { formatTimestamp, isSafeUrl } from '../utils/helpers';
import { Avatar } from './Avatar';
import { RichSocialText } from './RichSocialText';

interface ReelsViewProps {
  reels: SocialReel[];
  currentUser: PublicProfile;
  allUsers: PublicProfile[];
  followingSet: Set<string>;
  savedIds: Set<string>;
  likedReelIds?: Set<string>;
  workspaceCommentsByReel?: Record<string, SocialComment[]>;
  initialReelId?: string | null;
  onCreateReel: () => void;
  onToggleFollow: (user: PublicProfile) => Promise<void>;
  onToggleLike: (reel: SocialReel) => Promise<void>;
  onToggleSave: (reel: SocialReel) => Promise<void>;
  onAddReelComment?: (
    reel: SocialReel,
    text: string,
    replyTo?: { id: string; username: string } | null,
  ) => Promise<void>;
  onDeleteReelComment?: (reelId: string, commentId: string) => Promise<void>;
  onIncrementReelView?: (reelId: string) => Promise<void>;
  onShareReel: (reel: SocialReel) => void;
  onDeleteReel: (reel: SocialReel) => Promise<void>;
  onOpenProfile: (uidOrUsername: string) => void;
  onSelectHashtag: (tag: string) => void;
}

interface ReelSlideProps {
  reel: SocialReel;
  isActive: boolean;
  muted: boolean;
  onToggleMute: () => void;
  currentUser: PublicProfile;
  authorProfile?: PublicProfile;
  isFollowing: boolean;
  isSaved: boolean;
  likedOverride?: boolean;
  onToggleFollow: () => void;
  onToggleLike: () => Promise<void>;
  onToggleSave: () => Promise<void>;
  onOpenComments: () => void;
  onShare: () => void;
  onDelete: () => Promise<void>;
  onOpenProfile: (uidOrUsername: string) => void;
  onSelectHashtag: (tag: string) => void;
}

function ReelSlide({
  reel,
  isActive,
  muted,
  onToggleMute,
  currentUser,
  authorProfile,
  isFollowing,
  isSaved,
  likedOverride,
  onToggleFollow,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onShare,
  onDelete,
  onOpenProfile,
  onSelectHashtag,
}: ReelSlideProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [cloudLiked, setCloudLiked] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const lastTapRef = useRef(0);

  useEffect(() => {
    if (!auth.currentUser?.emailVerified) return;
    const unsub = onSnapshot(
      doc(db, 'reels', reel.id, 'likes', currentUser.uid),
      (snap) => setCloudLiked(snap.exists()),
      () => {},
    );
    return unsub;
  }, [reel.id, currentUser.uid]);

  const isLiked = likedOverride !== undefined ? likedOverride : cloudLiked;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isActive && !paused) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [isActive, paused]);

  const handleTapStage = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      setHeartBurst(true);
      window.setTimeout(() => setHeartBurst(false), 700);
      if (!isLiked) void onToggleLike();
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;
    setPaused((p) => !p);
  };

  const safeVideo = isSafeUrl(reel.videoUrl) ? reel.videoUrl : '';
  const safeCover = isSafeUrl(reel.coverUrl) ? reel.coverUrl : undefined;
  const isOwner = reel.authorUid === currentUser.uid;

  return (
    <div className="relative h-full w-full max-w-[430px] mx-auto rounded-none sm:rounded-3xl overflow-hidden bg-black border border-white/10 shadow-2xl flex items-center justify-center select-none">
      {safeVideo ? (
        <video
          ref={videoRef}
          src={safeVideo}
          poster={safeCover}
          loop
          muted={muted}
          playsInline
          onClick={handleTapStage}
          className="w-full h-full object-cover cursor-pointer"
        />
      ) : (
        <div className="text-slate-400 text-xs">Video unavailable</div>
      )}

      {/* Play/Pause subtle indicator */}
      {paused && (
        <button
          type="button"
          onClick={() => setPaused(false)}
          className="absolute inset-0 flex items-center justify-center bg-black/25 pointer-events-none"
        >
          <div className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center">
            <Play className="w-7 h-7 ml-1" />
          </div>
        </button>
      )}

      {heartBurst && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <Heart className="w-24 h-24 fill-white text-white drop-shadow-2xl animate-ping" />
        </div>
      )}

      {/* Top Gradient & Controls */}
      <div className="absolute top-0 inset-x-0 p-4 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent pointer-events-none">
        <span className="text-xs font-semibold text-white/95 tracking-wide">Reels</span>
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="w-9 h-9 rounded-full bg-black/45 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/65"
            aria-label={paused ? 'Play reel' : 'Pause reel'}
          >
            {paused ? <Play className="w-4 h-4 ml-0.5" /> : <Pause className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="w-9 h-9 rounded-full bg-black/45 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/65"
            aria-label={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Bottom Metadata & Action Column */}
      <div className="absolute bottom-0 inset-x-0 p-4 pt-16 bg-gradient-to-t from-black/90 via-black/45 to-transparent flex items-end justify-between gap-3">
        {/* Left Creator + Caption + Audio */}
        <div className="flex-1 min-w-0 space-y-2.5 text-white">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenProfile(reel.authorUid)}
              className="flex items-center gap-2 min-w-0"
            >
              <Avatar src={reel.authorPhoto} name={reel.authorName} size="sm" />
              <span className="text-sm font-semibold truncate">@{reel.authorUsername}</span>
            </button>
            {!isOwner && authorProfile && !isFollowing && (
              <button
                type="button"
                onClick={onToggleFollow}
                className="px-2.5 py-1 rounded-lg border border-white/50 text-[11px] font-semibold text-white hover:bg-white/15 shrink-0"
              >
                Follow
              </button>
            )}
          </div>

          {reel.caption && (
            <p className="text-xs text-white/95 leading-relaxed line-clamp-3">
              <RichSocialText
                text={reel.caption}
                onSelectHashtag={onSelectHashtag}
                onSelectMention={onOpenProfile}
              />
            </p>
          )}

          <div className="flex items-center gap-3 text-[11px] text-white/80">
            <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
              <Music className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{reel.audioName || 'Original Audio'}</span>
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums shrink-0">
              <Eye className="w-3.5 h-3.5" />
              <span>{reel.viewsCount.toLocaleString()}</span>
            </span>
          </div>
        </div>

        {/* Right Action Column */}
        <div className="flex flex-col items-center gap-4 shrink-0 text-white">
          <button
            type="button"
            onClick={() => void onToggleLike()}
            className="flex flex-col items-center gap-1"
            aria-label={isLiked ? 'Unlike reel' : 'Like reel'}
          >
            <div className="w-10 h-10 rounded-full bg-black/35 backdrop-blur-md flex items-center justify-center hover:bg-black/55">
              <Heart
                className={`w-6 h-6 transition-transform active:scale-125 ${
                  isLiked ? 'fill-rose-500 text-rose-500' : 'text-white'
                }`}
              />
            </div>
            <span className="text-[11px] font-medium tabular-nums">
              {reel.likesCount.toLocaleString()}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenComments}
            className="flex flex-col items-center gap-1"
            aria-label="Comments"
          >
            <div className="w-10 h-10 rounded-full bg-black/35 backdrop-blur-md flex items-center justify-center hover:bg-black/55">
              <MessageCircle className="w-6 h-6" />
            </div>
            <span className="text-[11px] font-medium tabular-nums">
              {reel.commentsCount.toLocaleString()}
            </span>
          </button>

          <button
            type="button"
            onClick={onShare}
            className="flex flex-col items-center gap-1"
            aria-label="Share reel"
          >
            <div className="w-10 h-10 rounded-full bg-black/35 backdrop-blur-md flex items-center justify-center hover:bg-black/55">
              <Send className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-medium">Share</span>
          </button>

          <button
            type="button"
            onClick={() => void onToggleSave()}
            className="flex flex-col items-center gap-1"
            aria-label={isSaved ? 'Unsave reel' : 'Save reel'}
          >
            <div className="w-10 h-10 rounded-full bg-black/35 backdrop-blur-md flex items-center justify-center hover:bg-black/55">
              <Bookmark
                className={`w-5 h-5 ${isSaved ? 'fill-teal-400 text-teal-400' : 'text-white'}`}
              />
            </div>
          </button>

          {isOwner && (
            <button
              type="button"
              onClick={() => void onDelete()}
              className="w-9 h-9 rounded-full bg-black/45 text-rose-400 hover:bg-rose-600 hover:text-white flex items-center justify-center transition-colors"
              title="Delete reel"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ReelsView({
  reels,
  currentUser,
  allUsers,
  followingSet,
  savedIds,
  likedReelIds,
  workspaceCommentsByReel,
  initialReelId,
  onCreateReel,
  onToggleFollow,
  onToggleLike,
  onToggleSave,
  onAddReelComment,
  onDeleteReelComment,
  onIncrementReelView,
  onShareReel,
  onDeleteReel,
  onOpenProfile,
  onSelectHashtag,
}: ReelsViewProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [commentsReelId, setCommentsReelId] = useState<string | null>(null);
  const [cloudComments, setCloudComments] = useState<SocialComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; username: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewedSetRef = useRef<Set<string>>(new Set());

  const usersByUid = useMemo(() => {
    const map: Record<string, PublicProfile> = {};
    allUsers.forEach((u) => {
      map[u.uid] = u;
    });
    return map;
  }, [allUsers]);

  // Jump to initialReelId when opened from Explore/Profile/Notification
  useEffect(() => {
    if (!initialReelId || reels.length === 0) return;
    const idx = reels.findIndex((r) => r.id === initialReelId);
    if (idx >= 0) {
      setActiveIdx(idx);
      const container = containerRef.current;
      if (container) {
        container.scrollTo({ top: idx * container.clientHeight, behavior: 'auto' });
      }
    }
  }, [initialReelId, reels]);

  useEffect(() => {
    if (activeIdx >= reels.length && reels.length > 0) {
      setActiveIdx(reels.length - 1);
    }
  }, [activeIdx, reels.length]);

  const activeReel = reels[activeIdx];
  useEffect(() => {
    if (!activeReel) return;
    if (!viewedSetRef.current.has(activeReel.id)) {
      viewedSetRef.current.add(activeReel.id);
      if (onIncrementReelView) {
        void onIncrementReelView(activeReel.id);
      } else if (auth.currentUser?.emailVerified) {
        void incrementReelView(activeReel.id);
      }
    }
  }, [activeReel?.id, onIncrementReelView]);

  // Live comments drawer subscription
  const commentsReel = reels.find((r) => r.id === commentsReelId) || null;
  useEffect(() => {
    if (!commentsReelId || !auth.currentUser?.emailVerified) {
      setCloudComments([]);
      return;
    }
    const q = query(
      collection(db, 'reels', commentsReelId, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => setCloudComments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as SocialComment)),
      (err) => handleFirestoreError(err, OperationType.LIST, `reels/${commentsReelId}/comments`),
    );
    return unsub;
  }, [commentsReelId]);

  const comments =
    commentsReelId && workspaceCommentsByReel
      ? workspaceCommentsByReel[commentsReelId] || []
      : cloudComments;

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el || el.clientHeight === 0) return;
    const idx = Math.round(el.scrollTop / el.clientHeight);
    if (idx !== activeIdx && idx >= 0 && idx < reels.length) {
      setActiveIdx(idx);
    }
  };

  const scrollToIdx = (nextIdx: number) => {
    const el = containerRef.current;
    if (!el || nextIdx < 0 || nextIdx >= reels.length) return;
    setActiveIdx(nextIdx);
    el.scrollTo({ top: nextIdx * el.clientHeight, behavior: 'smooth' });
  };

  const handleSubmitComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!commentsReel || !commentText.trim() || submitting) return;
    setSubmitting(true);
    try {
      if (onAddReelComment) {
        await onAddReelComment(commentsReel, commentText.trim(), replyTo);
      } else {
        await addReelComment(commentsReel, currentUser, commentText.trim(), replyTo);
      }
      setCommentText('');
      setReplyTo(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex-1 h-full bg-slate-950 text-white relative overflow-hidden flex items-center justify-center pb-16 md:pb-0">
      {/* Top Floating Create Button */}
      <button
        type="button"
        onClick={onCreateReel}
        className="fixed md:absolute top-4 right-4 z-20 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1.5 shadow-lg"
      >
        <Plus className="w-4 h-4" />
        <span>New Reel</span>
      </button>

      {reels.length === 0 ? (
        <div className="max-w-sm text-center p-8 space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-teal-600/20 text-teal-400 flex items-center justify-center mx-auto">
            <Film className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-semibold">No Reels published yet</h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Share short-form vertical videos with custom audio tracks, #hashtags, and live comments.
          </p>
          <button
            type="button"
            onClick={onCreateReel}
            className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Create First Reel</span>
          </button>
        </div>
      ) : (
        <div className="relative h-full w-full flex items-center justify-center sm:py-4">
          <div
            ref={containerRef}
            onScroll={handleScroll}
            className="h-full w-full overflow-y-auto snap-y snap-mandatory scroll-smooth no-scrollbar"
          >
            {reels.map((reel, idx) => (
              <div
                key={reel.id}
                className="h-full w-full snap-start shrink-0 flex items-center justify-center"
              >
                <ReelSlide
                  reel={reel}
                  isActive={idx === activeIdx}
                  muted={muted}
                  onToggleMute={() => setMuted((m) => !m)}
                  currentUser={currentUser}
                  authorProfile={usersByUid[reel.authorUid]}
                  isFollowing={followingSet.has(reel.authorUid)}
                  isSaved={savedIds.has(reel.id)}
                  likedOverride={likedReelIds ? likedReelIds.has(reel.id) : undefined}
                  onToggleFollow={() => {
                    const prof = usersByUid[reel.authorUid];
                    if (prof) void onToggleFollow(prof);
                  }}
                  onToggleLike={() => onToggleLike(reel)}
                  onToggleSave={() => onToggleSave(reel)}
                  onOpenComments={() => setCommentsReelId(reel.id)}
                  onShare={() => onShareReel(reel)}
                  onDelete={() => onDeleteReel(reel)}
                  onOpenProfile={onOpenProfile}
                  onSelectHashtag={onSelectHashtag}
                />
              </div>
            ))}
          </div>

          {/* Desktop Prev / Next Controls */}
          {reels.length > 1 && (
            <div className="hidden md:flex flex-col gap-2 absolute right-6 top-1/2 -translate-y-1/2 z-20">
              <button
                type="button"
                disabled={activeIdx === 0}
                onClick={() => scrollToIdx(activeIdx - 1)}
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 text-white flex items-center justify-center backdrop-blur-md"
                aria-label="Previous reel"
              >
                <ChevronUp className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={activeIdx >= reels.length - 1}
                onClick={() => scrollToIdx(activeIdx + 1)}
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 text-white flex items-center justify-center backdrop-blur-md"
                aria-label="Next reel"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Comments Drawer */}
      {commentsReel && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setCommentsReelId(null)}
        >
          <div
            className="w-full max-w-md h-[70vh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold tabular-nums">
                Comments ({commentsReel.commentsCount})
              </h3>
              <button
                type="button"
                onClick={() => setCommentsReelId(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {comments.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-10">
                  No comments yet. Be the first to share a reaction.
                </p>
              ) : (
                comments.map((c) => {
                  const canDelete =
                    c.authorUid === currentUser.uid ||
                    commentsReel.authorUid === currentUser.uid;
                  return (
                    <div key={c.id} className="flex items-start gap-2.5 group">
                      <button
                        type="button"
                        onClick={() => {
                          setCommentsReelId(null);
                          onOpenProfile(c.authorUid);
                        }}
                      >
                        <Avatar src={c.authorPhoto} name={c.authorName} size="xs" />
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs leading-relaxed">
                          <button
                            type="button"
                            onClick={() => {
                              setCommentsReelId(null);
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
                              setCommentsReelId(null);
                              onSelectHashtag(tag);
                            }}
                            onSelectMention={(uname) => {
                              setCommentsReelId(null);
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
                              onClick={() =>
                                void (onDeleteReelComment
                                  ? onDeleteReelComment(commentsReel.id, c.id)
                                  : deleteReelComment(commentsReel.id, c.id))
                              }
                              className="opacity-0 group-hover:opacity-100 text-rose-500 hover:underline transition-opacity"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleSubmitComment}
              className="p-3.5 border-t border-slate-200 dark:border-slate-800 space-y-2 bg-white dark:bg-slate-900"
            >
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
          </div>
        </div>
      )}
    </div>
  );
}
