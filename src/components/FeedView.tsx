import { useMemo, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  Hash,
  Plus,
  Radio,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  LiveStream,
  NotificationItem,
  PublicProfile,
  SignupRequest,
  SocialPost,
  Story,
} from '../types';
import { formatTimestamp } from '../utils/helpers';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';

interface FeedViewProps {
  currentUser: PublicProfile;
  posts: SocialPost[];
  stories: Story[];
  liveStreams: LiveStream[];
  allUsers: PublicProfile[];
  followingSet: Set<string>;
  savedIds: Set<string>;
  likedPostIds?: Set<string>;
  notifications?: NotificationItem[];
  isAdmin?: boolean;
  pendingSignupRequests?: SignupRequest[];
  onAcceptSignup?: (request: SignupRequest) => Promise<void>;
  onCancelSignup?: (request: SignupRequest) => Promise<void>;
  onOpenCreate: (mode: 'post' | 'reel' | 'story' | 'live') => void;
  onOpenStory: (story: Story) => void;
  onOpenLiveStream: (stream: LiveStream) => void;
  onFollowUser: (user: PublicProfile) => Promise<void>;
  onUnfollowUser: (user: PublicProfile) => Promise<void>;
  onTogglePostLike: (post: SocialPost) => Promise<void>;
  onTogglePostSave: (post: SocialPost) => Promise<void>;
  onQuickComment: (post: SocialPost, text: string) => Promise<void>;
  onOpenPostDetail: (post: SocialPost) => void;
  onSharePost: (post: SocialPost) => void;
  onDeletePost: (post: SocialPost) => Promise<void>;
  onOpenProfile: (uidOrUsername: string) => void;
  onSelectHashtag: (tag: string) => void;
  onOpenNotifications?: () => void;
  onOpenNotification?: (item: NotificationItem) => void;
}

export function FeedView({
  currentUser,
  posts,
  stories,
  liveStreams,
  allUsers,
  followingSet,
  savedIds,
  likedPostIds,
  notifications = [],
  isAdmin = false,
  pendingSignupRequests = [],
  onAcceptSignup,
  onCancelSignup,
  onOpenCreate,
  onOpenStory,
  onOpenLiveStream,
  onFollowUser,
  onUnfollowUser,
  onTogglePostLike,
  onTogglePostSave,
  onQuickComment,
  onOpenPostDetail,
  onSharePost,
  onDeletePost,
  onOpenProfile,
  onSelectHashtag,
  onOpenNotifications,
  onOpenNotification,
}: FeedViewProps) {
  const [feedScope, setFeedScope] = useState<'all' | 'following'>('all');

  const nowMs = Date.now();
  const activeStories = useMemo(
    () => stories.filter((s) => (s.expiresAt?.toMillis?.() ?? 0) > nowMs),
    [stories, nowMs],
  );

  const visiblePosts = useMemo(() => {
    if (feedScope === 'all') return posts;
    return posts.filter(
      (p) => p.authorUid === currentUser.uid || followingSet.has(p.authorUid),
    );
  }, [posts, feedScope, currentUser.uid, followingSet]);

  const suggestedAccounts = useMemo(
    () =>
      allUsers
        .filter((u) => u.uid !== currentUser.uid && !followingSet.has(u.uid))
        .slice(0, 6),
    [allUsers, currentUser.uid, followingSet],
  );

  const trendingHashtags = useMemo(() => {
    const counts = new Map<string, number>();
    posts.forEach((p) => {
      (p.hashtags || []).forEach((tag) => {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [posts]);

  const usersByUid = useMemo(() => {
    const map: Record<string, PublicProfile> = {};
    allUsers.forEach((u) => {
      map[u.uid] = u;
    });
    return map;
  }, [allUsers]);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 pb-24 md:pb-10">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 md:py-7 grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Main Feed Column */}
        <div className="xl:col-span-8 max-w-xl mx-auto w-full space-y-5">
          {/* Stories & Live Broadcasts Tray */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
            <div className="flex items-center gap-3.5 overflow-x-auto pb-1">
              {/* Add Story Trigger */}
              <button
                type="button"
                onClick={() => onOpenCreate('story')}
                className="flex flex-col items-center gap-1.5 shrink-0 w-16 group"
              >
                <div className="relative w-14 h-14 rounded-full p-0.5 border border-dashed border-teal-500 flex items-center justify-center">
                  <Avatar src={currentUser.photoUrl} name={currentUser.displayName} size="md" />
                  <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-teal-600 text-white flex items-center justify-center border-2 border-white dark:border-slate-900">
                    <Plus className="w-3 h-3" />
                  </span>
                </div>
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate w-full text-center">
                  Your story
                </span>
              </button>

              {/* Active Live Streams */}
              {liveStreams.map((stream) => (
                <button
                  key={stream.id}
                  type="button"
                  onClick={() => onOpenLiveStream(stream)}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-16"
                >
                  <div className="relative p-0.5 rounded-full bg-gradient-to-tr from-rose-500 via-amber-500 to-rose-600">
                    <div className="p-0.5 rounded-full bg-white dark:bg-slate-900">
                      <Avatar src={stream.hostPhoto} name={stream.hostName} size="md" />
                    </div>
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.2 rounded bg-rose-600 text-white text-[9px] font-bold tracking-wide border border-white dark:border-slate-900">
                      LIVE
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate w-full text-center">
                    @{stream.hostUsername}
                  </span>
                </button>
              ))}

              {/* Active 24h Stories */}
              {activeStories.map((story) => (
                <button
                  key={story.id}
                  type="button"
                  onClick={() => onOpenStory(story)}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-16"
                >
                  <div className="p-0.5 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-teal-500">
                    <div className="p-0.5 rounded-full bg-white dark:bg-slate-900">
                      <Avatar src={story.authorPhoto} name={story.authorName} size="md" />
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-700 dark:text-slate-300 truncate w-full text-center">
                    {story.authorUid === currentUser.uid ? 'You' : story.authorName}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Feed Filter + Quick Composer Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1">
              <button
                type="button"
                onClick={() => setFeedScope('all')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  feedScope === 'all'
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                For You
              </button>
              <button
                type="button"
                onClick={() => setFeedScope('following')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  feedScope === 'following'
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Following
              </button>
            </div>

            <div className="flex items-center gap-2">
              {onOpenNotifications && (
                <button
                  type="button"
                  onClick={onOpenNotifications}
                  className="xl:hidden relative px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Bell className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>Alerts</span>
                  {(notifications.filter((n) => !n.read).length + (isAdmin ? pendingSignupRequests.length : 0)) > 0 && (
                    <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                      {notifications.filter((n) => !n.read).length + (isAdmin ? pendingSignupRequests.length : 0)}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenCreate('live')}
                className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Go Live</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenCreate('post')}
                className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>New Post</span>
              </button>
            </div>
          </div>

          {/* Posts Feed */}
          {visiblePosts.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-teal-600/15 text-teal-600 dark:text-teal-400 flex items-center justify-center mx-auto">
                <Sparkles className="w-6 h-6" />
              </div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {feedScope === 'following'
                  ? 'Follow creators to fill your Following feed'
                  : 'Share the first post'}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Publish photos, carousels, or videos with #hashtags and @mentions, or follow people to see their moments here.
              </p>
              <button
                type="button"
                onClick={() => onOpenCreate('post')}
                className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>Create Post</span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {visiblePosts.map((post) => {
                const authorProf = usersByUid[post.authorUid];
                return (
                  <PostCard
                    key={post.id}
                    post={post}
                    currentUser={currentUser}
                    isFollowingAuthor={followingSet.has(post.authorUid)}
                    isSaved={savedIds.has(post.id)}
                    likedOverride={likedPostIds ? likedPostIds.has(post.id) : undefined}
                    onToggleFollow={() => {
                      if (authorProf) void onFollowUser(authorProf);
                    }}
                    onToggleLike={() => onTogglePostLike(post)}
                    onToggleSave={() => onTogglePostSave(post)}
                    onQuickComment={(text) => onQuickComment(post, text)}
                    onOpenDetail={() => onOpenPostDetail(post)}
                    onSharePost={() => onSharePost(post)}
                    onDeletePost={() => onDeletePost(post)}
                    onOpenProfile={onOpenProfile}
                    onSelectHashtag={onSelectHashtag}
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* Right Desktop Discovery Rail */}
        <aside className="hidden xl:block xl:col-span-4 sticky top-6 space-y-5">
          {/* Current User Quick Summary */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onOpenProfile(currentUser.uid)}
              className="flex items-center gap-3 min-w-0 text-left"
            >
              <Avatar src={currentUser.photoUrl} name={currentUser.displayName} size="md" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  @{currentUser.username}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {currentUser.displayName}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onOpenProfile(currentUser.uid)}
              className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline shrink-0"
            >
              View Profile
            </button>
          </div>

          {/* Notifications Section */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Notifications
                </h3>
                {(notifications.filter((n) => !n.read).length + (isAdmin ? pendingSignupRequests.length : 0)) > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {notifications.filter((n) => !n.read).length + (isAdmin ? pendingSignupRequests.length : 0)}
                  </span>
                )}
              </div>
              {onOpenNotifications && (
                <button
                  type="button"
                  onClick={onOpenNotifications}
                  className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                >
                  See all
                </button>
              )}
            </div>

            {isAdmin && pendingSignupRequests.length > 0 && (
              <div className="space-y-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                  Sign-up Requests ({pendingSignupRequests.length})
                </p>
                {pendingSignupRequests.slice(0, 3).map((req) => (
                  <div
                    key={req.uid}
                    className="rounded-xl bg-amber-50/60 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/40 p-2.5 space-y-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar src={req.photoUrl} name={req.displayName} size="xs" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {req.displayName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          @{req.username} · {req.email}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void onAcceptSignup?.(req)}
                        className="flex-1 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                      >
                        <Check className="w-3 h-3" />
                        <span>Accept</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onCancelSignup?.(req)}
                        className="flex-1 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                      >
                        <X className="w-3 h-3" />
                        <span>Cancel</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {notifications.length === 0 && (!isAdmin || pendingSignupRequests.length === 0) ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                Likes, comments, follows, and live stream alerts will appear here.
              </p>
            ) : notifications.length > 0 ? (
              <div className="space-y-2.5">
                {notifications.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (onOpenNotification) onOpenNotification(item);
                      else if (onOpenNotifications) onOpenNotifications();
                    }}
                    className={`w-full flex items-center gap-2.5 text-left p-1.5 -mx-1.5 rounded-xl transition-colors ${
                      item.read
                        ? 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        : 'bg-teal-50/70 dark:bg-teal-950/25 hover:bg-teal-50 dark:hover:bg-teal-950/40'
                    }`}
                  >
                    <Avatar src={item.actorPhoto} name={item.actorName} size="xs" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-slate-700 dark:text-slate-200 truncate">
                        <span className="font-semibold mr-1">@{item.actorUsername}</span>
                        <span>{item.previewText}</span>
                      </p>
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        {formatTimestamp(item.createdAt)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Suggested Accounts */}
          {suggestedAccounts.length > 0 && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Suggested for you
                </h3>
                <UserPlus className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="space-y-3">
                {suggestedAccounts.map((user) => (
                  <div key={user.uid} className="flex items-center justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(user.uid)}
                      className="flex items-center gap-2.5 min-w-0 text-left"
                    >
                      <Avatar
                        src={user.photoUrl}
                        name={user.displayName}
                        size="sm"
                        isOnline={user.isOnline}
                        showPresence={user.showOnlineStatus}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          @{user.username}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {user.displayName}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onFollowUser(user)}
                      className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline shrink-0"
                    >
                      Follow
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Trending Hashtags */}
          {trendingHashtags.length > 0 && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Trending Hashtags
                </h3>
                <Hash className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="space-y-2">
                {trendingHashtags.map(([tag, count]) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onSelectHashtag(tag)}
                    className="w-full flex items-center justify-between text-left py-1 hover:text-teal-600 dark:hover:text-teal-400 transition-colors"
                  >
                    <span className="text-xs font-medium">#{tag}</span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {count} {count === 1 ? 'post' : 'posts'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
