import { useMemo, useState } from 'react';
import {
  Copy,
  Film,
  Hash,
  Heart,
  MessageCircle,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { PublicProfile, SocialPost, SocialReel } from '../types';
import { isSafeUrl } from '../utils/helpers';
import { Avatar } from './Avatar';

interface ExploreViewProps {
  currentUser: PublicProfile;
  posts: SocialPost[];
  reels: SocialReel[];
  allUsers: PublicProfile[];
  followingSet: Set<string>;
  activeHashtag: string;
  onSelectHashtag: (tag: string) => void;
  onClearHashtag: () => void;
  onOpenPostDetail: (post: SocialPost) => void;
  onOpenReel: (reel: SocialReel) => void;
  onOpenProfile: (uidOrUsername: string) => void;
  onFollowUser: (user: PublicProfile) => Promise<void>;
  onUnfollowUser: (user: PublicProfile) => Promise<void>;
}

type ExploreMediaItem =
  | { kind: 'post'; id: string; score: number; createdAtMs: number; post: SocialPost }
  | { kind: 'reel'; id: string; score: number; createdAtMs: number; reel: SocialReel };

export function ExploreView({
  currentUser,
  posts,
  reels,
  allUsers,
  followingSet,
  activeHashtag,
  onSelectHashtag,
  onClearHashtag,
  onOpenPostDetail,
  onOpenReel,
  onOpenProfile,
  onFollowUser,
  onUnfollowUser,
}: ExploreViewProps) {
  const [queryText, setQueryText] = useState('');
  const [searchScope, setSearchScope] = useState<'all' | 'accounts' | 'tags' | 'media'>('all');

  const cleanQuery = queryText.trim().toLowerCase().replace(/^[#@]/, '');
  const cleanTagFilter = activeHashtag.trim().toLowerCase().replace(/^#/, '');

  const hashtagStats = useMemo(() => {
    const counts = new Map<string, number>();
    posts.forEach((p) => {
      (p.hashtags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1));
    });
    reels.forEach((r) => {
      (r.hashtags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1));
    });
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [posts, reels]);

  const matchedUsers = useMemo(() => {
    const base = allUsers.filter((u) => u.uid !== currentUser.uid);
    if (!cleanQuery) return base.slice(0, 12);
    return base.filter(
      (u) =>
        u.username.toLowerCase().includes(cleanQuery) ||
        u.displayName.toLowerCase().includes(cleanQuery) ||
        u.bio.toLowerCase().includes(cleanQuery),
    );
  }, [allUsers, currentUser.uid, cleanQuery]);

  const matchedTags = useMemo(() => {
    if (!cleanQuery) return hashtagStats.slice(0, 14);
    return hashtagStats.filter(([tag]) => tag.includes(cleanQuery));
  }, [hashtagStats, cleanQuery]);

  const mediaGrid = useMemo(() => {
    const items: ExploreMediaItem[] = [
      ...posts.map((post) => ({
        kind: 'post' as const,
        id: `post_${post.id}`,
        score: post.likesCount * 2 + post.commentsCount * 3,
        createdAtMs: post.createdAt?.toMillis?.() ?? 0,
        post,
      })),
      ...reels.map((reel) => ({
        kind: 'reel' as const,
        id: `reel_${reel.id}`,
        score: reel.likesCount * 2 + reel.commentsCount * 3 + Math.floor(reel.viewsCount / 5),
        createdAtMs: reel.createdAt?.toMillis?.() ?? 0,
        reel,
      })),
    ];

    return items
      .filter((item) => {
        const caption =
          item.kind === 'post' ? item.post.caption : item.reel.caption;
        const hashtags =
          item.kind === 'post' ? item.post.hashtags || [] : item.reel.hashtags || [];
        const authorUsername =
          item.kind === 'post' ? item.post.authorUsername : item.reel.authorUsername;
        const extra =
          item.kind === 'post' ? item.post.location : item.reel.audioName;

        if (cleanTagFilter && !hashtags.includes(cleanTagFilter)) {
          return false;
        }
        if (!cleanQuery) return true;
        return (
          caption.toLowerCase().includes(cleanQuery) ||
          authorUsername.toLowerCase().includes(cleanQuery) ||
          extra.toLowerCase().includes(cleanQuery) ||
          hashtags.some((t) => t.includes(cleanQuery))
        );
      })
      .sort((a, b) => b.score - a.score || b.createdAtMs - a.createdAtMs);
  }, [posts, reels, cleanQuery, cleanTagFilter]);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 pb-24 md:pb-10">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 space-y-5">
        {/* Search Bar + Filter Scope */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search accounts, #hashtags, locations, or captions..."
              className="w-full h-11 pl-10 pr-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => setQueryText('')}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute right-2.5 top-1/2 -translate-y-1/2"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'media', label: 'Posts & Reels' },
                  { id: 'accounts', label: 'Accounts' },
                  { id: 'tags', label: 'Hashtags' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSearchScope(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    searchScope === tab.id
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {cleanTagFilter && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-teal-600/15 text-teal-700 dark:text-teal-300 text-xs font-semibold">
                <Hash className="w-3.5 h-3.5" />
                <span>#{cleanTagFilter}</span>
                <button
                  type="button"
                  onClick={onClearHashtag}
                  className="hover:text-teal-900 dark:hover:text-white"
                  aria-label="Clear hashtag filter"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Trending Hashtags Strip */}
        {(searchScope === 'all' || searchScope === 'tags') && matchedTags.length > 0 && (
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Trending Hashtags
              </h2>
              <Hash className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="flex flex-wrap gap-2">
              {matchedTags.map(([tag, count]) => {
                const selected = cleanTagFilter === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      selected ? onClearHashtag() : onSelectHashtag(tag)
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors inline-flex items-center gap-1.5 ${
                      selected
                        ? 'bg-teal-600 border-teal-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-teal-500'
                    }`}
                  >
                    <span>#{tag}</span>
                    <span className="opacity-70 tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Matching Accounts List */}
        {(searchScope === 'accounts' || (searchScope === 'all' && cleanQuery.length > 0)) && (
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/70">
            {matchedUsers.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No matching accounts found.
              </div>
            ) : (
              matchedUsers.map((user) => {
                const isFollowing = followingSet.has(user.uid);
                return (
                  <div
                    key={user.uid}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProfile(user.uid)}
                      className="flex items-center gap-3 min-w-0 text-left"
                    >
                      <Avatar
                        src={user.photoUrl}
                        name={user.displayName}
                        size="md"
                        isOnline={user.isOnline}
                        showPresence={user.showOnlineStatus}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          @{user.username}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {user.displayName}
                          {user.bio ? ` · ${user.bio}` : ''}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void (isFollowing ? onUnfollowUser(user) : onFollowUser(user))
                      }
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                        isFollowing
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                          : 'bg-teal-600 hover:bg-teal-700 text-white'
                      }`}
                    >
                      {isFollowing ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Following</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Follow</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </section>
        )}

        {/* Explore Media Grid */}
        {(searchScope === 'all' || searchScope === 'media') && (
          <>
            {mediaGrid.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-2">
                <Sparkles className="w-8 h-8 text-teal-600 dark:text-teal-400 mx-auto" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  No posts or reels match this filter yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Try another search keyword or publish new media from Create.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1 sm:gap-2">
                {mediaGrid.map((item) => {
                  const thumb =
                    item.kind === 'post'
                      ? item.post.mediaUrls[0]
                      : item.reel.coverUrl || item.reel.videoUrl;
                  const safeThumb = isSafeUrl(thumb) ? thumb : '';
                  const isPostVideo =
                    item.kind === 'post' && item.post.mediaType === 'video';
                  const isCarousel =
                    item.kind === 'post' && item.post.mediaUrls.length > 1;
                  const likes =
                    item.kind === 'post' ? item.post.likesCount : item.reel.likesCount;
                  const comments =
                    item.kind === 'post'
                      ? item.post.commentsCount
                      : item.reel.commentsCount;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        item.kind === 'post'
                          ? onOpenPostDetail(item.post)
                          : onOpenReel(item.reel)
                      }
                      className="group relative aspect-square rounded-lg sm:rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800"
                    >
                      {item.kind === 'reel' || isPostVideo ? (
                        item.kind === 'reel' && isSafeUrl(item.reel.coverUrl) ? (
                          <img
                            src={item.reel.coverUrl}
                            alt={item.reel.caption}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : safeThumb ? (
                          <video
                            src={safeThumb}
                            muted
                            playsInline
                            className="w-full h-full object-cover"
                          />
                        ) : null
                      ) : safeThumb ? (
                        <img
                          src={safeThumb}
                          alt={item.post.caption}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : null}

                      {/* Media Type Badge */}
                      <div className="absolute top-2 right-2 text-white drop-shadow-md">
                        {item.kind === 'reel' || isPostVideo ? (
                          <Film className="w-4 h-4" />
                        ) : isCarousel ? (
                          <Copy className="w-4 h-4" />
                        ) : null}
                      </div>

                      {/* Hover Overlay */}
                      <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 text-white text-xs font-semibold tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="w-4 h-4 fill-white" />
                          {likes}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageCircle className="w-4 h-4 fill-white" />
                          {comments}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
