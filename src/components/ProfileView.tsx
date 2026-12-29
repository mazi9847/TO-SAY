import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import {
  Ban,
  Bookmark,
  Check,
  Copy,
  Film,
  Grid3X3,
  Link as LinkIcon,
  LogOut,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Settings,
  UserCheck,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { auth, db } from '../firebase';
import {
  PRESET_AVATARS,
  type FollowerEntry,
  type FollowingEntry,
  type PublicProfile,
  type SavedItem,
  type SocialPost,
  type SocialReel,
} from '../types';
import { isSafeUrl, uploadMediaFile } from '../utils/helpers';
import { Avatar } from './Avatar';

interface ProfileViewProps {
  targetProfile: PublicProfile;
  currentUser: PublicProfile;
  posts: SocialPost[];
  reels: SocialReel[];
  savedItems: SavedItem[];
  allUsers: PublicProfile[];
  followingSet: Set<string>;
  blockedUids: Set<string>;
  workspaceFollowers?: FollowerEntry[];
  workspaceFollowing?: FollowingEntry[];
  onFollowUser: (user: PublicProfile) => Promise<void>;
  onUnfollowUser: (user: PublicProfile) => Promise<void>;
  onStartChat: (user: PublicProfile) => Promise<void>;
  onStartCall: (user: PublicProfile, callType: 'audio' | 'video') => void;
  onBlockUser: (user: PublicProfile) => Promise<void>;
  onUnblockUser: (uid: string) => Promise<void>;
  onSaveOwnProfile: (updates: {
    displayName: string;
    username: string;
    bio: string;
    photoUrl: string;
    website?: string;
  }) => Promise<void>;
  onOpenCreate: (mode: 'post' | 'reel' | 'story' | 'live') => void;
  onOpenPostDetail: (post: SocialPost) => void;
  onOpenReel: (reel: SocialReel) => void;
  onOpenProfile: (uid: string) => void;
  onOpenSettings: () => void;
  onSignOut?: () => Promise<void>;
  onBackToOwnProfile?: () => void;
}

export function ProfileView({
  targetProfile,
  currentUser,
  posts,
  reels,
  savedItems,
  allUsers,
  followingSet,
  blockedUids,
  workspaceFollowers,
  workspaceFollowing,
  onFollowUser,
  onUnfollowUser,
  onStartChat,
  onStartCall,
  onBlockUser,
  onUnblockUser,
  onSaveOwnProfile,
  onOpenCreate,
  onOpenPostDetail,
  onOpenReel,
  onOpenProfile,
  onOpenSettings,
  onSignOut,
  onBackToOwnProfile,
}: ProfileViewProps) {
  const isOwnProfile = targetProfile.uid === currentUser.uid;
  const isFollowing = followingSet.has(targetProfile.uid);
  const isBlocked = blockedUids.has(targetProfile.uid);

  const [tab, setTab] = useState<'posts' | 'reels' | 'saved'>('posts');
  const [followModal, setFollowModal] = useState<'followers' | 'following' | null>(null);
  const [cloudFollowersList, setCloudFollowersList] = useState<FollowerEntry[]>([]);
  const [cloudFollowingList, setCloudFollowingList] = useState<FollowingEntry[]>([]);

  const [editOpen, setEditOpen] = useState(false);
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio);
  const [website, setWebsite] = useState(currentUser.website || '');
  const [photoUrl, setPhotoUrl] = useState(currentUser.photoUrl);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    setTab('posts');
  }, [targetProfile.uid]);

  useEffect(() => {
    if (!followModal || !auth.currentUser?.emailVerified) return;
    if (followModal === 'followers') {
      const unsub = onSnapshot(
        query(collection(db, 'publicProfiles', targetProfile.uid, 'followers'), limit(100)),
        (snap) => setCloudFollowersList(snap.docs.map((d) => d.data() as FollowerEntry)),
        () => {},
      );
      return unsub;
    }
    const unsub = onSnapshot(
      query(collection(db, 'users', targetProfile.uid, 'following'), limit(100)),
      (snap) => setCloudFollowingList(snap.docs.map((d) => d.data() as FollowingEntry)),
      () => {},
    );
    return unsub;
  }, [followModal, targetProfile.uid]);

  const followersList = workspaceFollowers ?? cloudFollowersList;
  const followingList = workspaceFollowing ?? cloudFollowingList;

  const userPosts = useMemo(
    () => posts.filter((p) => p.authorUid === targetProfile.uid),
    [posts, targetProfile.uid],
  );
  const userReels = useMemo(
    () => reels.filter((r) => r.authorUid === targetProfile.uid),
    [reels, targetProfile.uid],
  );

  const postsById = useMemo(() => {
    const map: Record<string, SocialPost> = {};
    posts.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [posts]);

  const reelsById = useMemo(() => {
    const map: Record<string, SocialReel> = {};
    reels.forEach((r) => {
      map[r.id] = r;
    });
    return map;
  }, [reels]);

  const openEditModal = () => {
    setDisplayName(currentUser.displayName);
    setUsername(currentUser.username);
    setBio(currentUser.bio);
    setWebsite(currentUser.website || '');
    setPhotoUrl(currentUser.photoUrl);
    setEditOpen(true);
  };

  const handleUploadPhoto = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file, file.name, file.type);
      setPhotoUrl(uploaded.url);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveOwnProfile({
        displayName,
        username,
        bio,
        photoUrl,
        website,
      });
      setEditOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const usersByUid = useMemo(() => {
    const map: Record<string, PublicProfile> = {};
    allUsers.forEach((u) => {
      map[u.uid] = u;
    });
    return map;
  }, [allUsers]);

  const totalPostsStat = targetProfile.postsCount ?? userPosts.length + userReels.length;

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 pb-24 md:pb-10">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {!isOwnProfile && onBackToOwnProfile && (
          <button
            type="button"
            onClick={onBackToOwnProfile}
            className="text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline"
          >
            Back to my profile
          </button>
        )}

        {/* Profile Header Card */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start gap-5 sm:gap-8">
            <Avatar
              src={targetProfile.photoUrl}
              name={targetProfile.displayName}
              size="xl"
              isOnline={targetProfile.isOnline}
              showPresence={targetProfile.showOnlineStatus}
              className="mx-auto sm:mx-0 shrink-0"
            />

            <div className="flex-1 min-w-0 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                      @{targetProfile.username}
                    </h1>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(targetProfile.userCode);
                        setCopiedCode(true);
                        window.setTimeout(() => setCopiedCode(false), 1800);
                      }}
                      className="text-[11px] font-mono text-slate-500 dark:text-slate-400 hover:text-teal-600 inline-flex items-center gap-1"
                      title="Copy unique User ID"
                    >
                      <span>{targetProfile.userCode}</span>
                      {copiedCode ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                    {targetProfile.displayName}
                  </p>
                </div>

                {/* Primary Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  {isOwnProfile ? (
                    <>
                      <button
                        type="button"
                        onClick={openEditModal}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit profile</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenCreate('post')}
                        className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Create</span>
                      </button>
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
                        title="Settings & Privacy"
                      >
                        <Settings className="w-4 h-4" />
                      </button>
                      {onSignOut && (
                        <button
                          type="button"
                          onClick={() => void onSignOut()}
                          className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400"
                          title="Sign Out"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Sign Out</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void (isFollowing
                            ? onUnfollowUser(targetProfile)
                            : onFollowUser(targetProfile))
                        }
                        className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          isFollowing
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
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
                      <button
                        type="button"
                        onClick={() => void onStartChat(targetProfile)}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Message</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBlocked}
                        onClick={() => onStartCall(targetProfile, 'audio')}
                        className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 flex items-center justify-center"
                        title="Voice call"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={isBlocked}
                        onClick={() => onStartCall(targetProfile, 'video')}
                        className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 flex items-center justify-center"
                        title="Video call"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void (isBlocked
                            ? onUnblockUser(targetProfile.uid)
                            : onBlockUser(targetProfile))
                        }
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                          isBlocked
                            ? 'border-rose-300 bg-rose-50 dark:bg-rose-950/40 text-rose-600'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-500'
                        }`}
                        title={isBlocked ? 'Unblock user' : 'Block user'}
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Stats Row */}
              <div className="flex items-center gap-6 sm:gap-8 text-sm">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {totalPostsStat}
                  </span>{' '}
                  <span className="text-slate-500 dark:text-slate-400">posts</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFollowModal('followers')}
                  className="hover:underline text-left"
                >
                  <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {targetProfile.followersCount ?? 0}
                  </span>{' '}
                  <span className="text-slate-500 dark:text-slate-400">followers</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFollowModal('following')}
                  className="hover:underline text-left"
                >
                  <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {targetProfile.followingCount ?? 0}
                  </span>{' '}
                  <span className="text-slate-500 dark:text-slate-400">following</span>
                </button>
              </div>

              {/* Bio + Website */}
              {(targetProfile.bio || targetProfile.website) && (
                <div className="space-y-1 text-sm">
                  {targetProfile.bio && (
                    <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {targetProfile.bio}
                    </p>
                  )}
                  {targetProfile.website && isSafeUrl(targetProfile.website) && (
                    <a
                      href={targetProfile.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline"
                    >
                      <LinkIcon className="w-3.5 h-3.5" />
                      <span>{targetProfile.website.replace(/^https?:\/\//, '')}</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Content Tabs */}
        <div className="flex items-center justify-center gap-8 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setTab('posts')}
            className={`py-3 text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 border-b-2 transition-colors ${
              tab === 'posts'
                ? 'border-teal-600 text-teal-600 dark:text-teal-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Grid3X3 className="w-4 h-4" />
            <span>Posts ({userPosts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('reels')}
            className={`py-3 text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 border-b-2 transition-colors ${
              tab === 'reels'
                ? 'border-teal-600 text-teal-600 dark:text-teal-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Film className="w-4 h-4" />
            <span>Reels ({userReels.length})</span>
          </button>
          {isOwnProfile && (
            <button
              type="button"
              onClick={() => setTab('saved')}
              className={`py-3 text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 border-b-2 transition-colors ${
                tab === 'saved'
                  ? 'border-teal-600 text-teal-600 dark:text-teal-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Bookmark className="w-4 h-4" />
              <span>Saved ({savedItems.length})</span>
            </button>
          )}
        </div>

        {/* Posts Grid */}
        {tab === 'posts' && (
          userPosts.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No posts shared yet
              </p>
              {isOwnProfile && (
                <button
                  type="button"
                  onClick={() => onOpenCreate('post')}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Share your first post</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
              {userPosts.map((post) => {
                const thumb = isSafeUrl(post.mediaUrls[0]) ? post.mediaUrls[0] : '';
                return (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => onOpenPostDetail(post)}
                    className="group relative aspect-square rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800"
                  >
                    {post.mediaType === 'video' && thumb ? (
                      <video src={thumb} muted playsInline className="w-full h-full object-cover" />
                    ) : thumb ? (
                      <img
                        src={thumb}
                        alt={post.caption}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : null}
                    {post.mediaUrls.length > 1 && (
                      <Copy className="w-4 h-4 text-white absolute top-2 right-2 drop-shadow-md" />
                    )}
                    {post.mediaType === 'video' && (
                      <Film className="w-4 h-4 text-white absolute top-2 right-2 drop-shadow-md" />
                    )}
                  </button>
                );
              })}
            </div>
          )
        )}

        {/* Reels Grid */}
        {tab === 'reels' && (
          userReels.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No reels published yet
              </p>
              {isOwnProfile && (
                <button
                  type="button"
                  onClick={() => onOpenCreate('reel')}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Reel</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
              {userReels.map((reel) => (
                <button
                  key={reel.id}
                  type="button"
                  onClick={() => onOpenReel(reel)}
                  className="group relative aspect-[9/14] rounded-xl overflow-hidden bg-black"
                >
                  {isSafeUrl(reel.coverUrl) ? (
                    <img src={reel.coverUrl} alt={reel.caption} className="w-full h-full object-cover" />
                  ) : isSafeUrl(reel.videoUrl) ? (
                    <video src={reel.videoUrl} muted playsInline className="w-full h-full object-cover" />
                  ) : null}
                  <div className="absolute bottom-2 left-2 text-[11px] text-white font-semibold drop-shadow tabular-nums inline-flex items-center gap-1">
                    <Film className="w-3.5 h-3.5" />
                    <span>{reel.viewsCount}</span>
                  </div>
                </button>
              ))}
            </div>
          )
        )}

        {/* Saved Bookmarks Grid */}
        {tab === 'saved' && isOwnProfile && (
          savedItems.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Nothing saved yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Tap the bookmark icon on any post or reel to keep it here privately.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
              {savedItems.map((item) => {
                const post = item.itemType === 'post' ? postsById[item.itemId] : undefined;
                const reel = item.itemType === 'reel' ? reelsById[item.itemId] : undefined;
                return (
                  <button
                    key={item.itemId}
                    type="button"
                    onClick={() => {
                      if (post) onOpenPostDetail(post);
                      else if (reel) onOpenReel(reel);
                    }}
                    className="relative aspect-square rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800"
                  >
                    {isSafeUrl(item.mediaUrl) ? (
                      <img src={item.mediaUrl} alt={item.caption} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center p-2 text-xs text-slate-500">
                        @{item.authorUsername}
                      </div>
                    )}
                    {item.itemType === 'reel' && (
                      <Film className="w-4 h-4 text-white absolute top-2 right-2 drop-shadow" />
                    )}
                  </button>
                );
              })}
            </div>
          )
        )}
      </div>

      {/* Followers / Following Modal */}
      {followModal && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setFollowModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[75vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold capitalize">{followModal}</h2>
              <button
                type="button"
                onClick={() => setFollowModal(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {followModal === 'followers' ? (
                followersList.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-500">No followers yet.</p>
                ) : (
                  followersList.map((f) => {
                    const prof = usersByUid[f.followerUid];
                    const followingThem = followingSet.has(f.followerUid);
                    return (
                      <div key={f.followerUid} className="px-4 py-3 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setFollowModal(null);
                            onOpenProfile(f.followerUid);
                          }}
                          className="flex items-center gap-3 min-w-0 text-left"
                        >
                          <Avatar src={f.photoUrl} name={f.displayName} size="sm" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">@{f.username}</p>
                            <p className="text-xs text-slate-500 truncate">{f.displayName}</p>
                          </div>
                        </button>
                        {f.followerUid !== currentUser.uid && prof && (
                          <button
                            type="button"
                            onClick={() =>
                              void (followingThem ? onUnfollowUser(prof) : onFollowUser(prof))
                            }
                            className={`px-3 py-1 rounded-xl text-xs font-medium ${
                              followingThem
                                ? 'bg-slate-100 dark:bg-slate-800'
                                : 'bg-teal-600 text-white'
                            }`}
                          >
                            {followingThem ? 'Following' : 'Follow'}
                          </button>
                        )}
                      </div>
                    );
                  })
                )
              ) : followingList.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">Not following anyone yet.</p>
              ) : (
                followingList.map((f) => {
                  const prof = usersByUid[f.targetUid];
                  const followingThem = followingSet.has(f.targetUid);
                  return (
                    <div key={f.targetUid} className="px-4 py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setFollowModal(null);
                          onOpenProfile(f.targetUid);
                        }}
                        className="flex items-center gap-3 min-w-0 text-left"
                      >
                        <Avatar src={f.photoUrl} name={f.displayName} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">@{f.username}</p>
                          <p className="text-xs text-slate-500 truncate">{f.displayName}</p>
                        </div>
                      </button>
                      {f.targetUid !== currentUser.uid && prof && (
                        <button
                          type="button"
                          onClick={() =>
                            void (followingThem ? onUnfollowUser(prof) : onFollowUser(prof))
                          }
                          className={`px-3 py-1 rounded-xl text-xs font-medium ${
                            followingThem
                              ? 'bg-slate-100 dark:bg-slate-800'
                              : 'bg-teal-600 text-white'
                          }`}
                        >
                          {followingThem ? 'Following' : 'Follow'}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {editOpen && isOwnProfile && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold">Edit Profile</h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="p-5 space-y-4">
              <div className="flex items-center gap-4">
                <Avatar src={photoUrl} name={displayName} size="lg" />
                <div className="space-y-2">
                  <label className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium cursor-pointer inline-block">
                    {uploading ? 'Uploading...' : 'Change photo'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleUploadPhoto(e.target.files?.[0])}
                    />
                  </label>
                  <div className="flex items-center gap-1.5">
                    {PRESET_AVATARS.map((url) => (
                      <button
                        key={url}
                        type="button"
                        onClick={() => setPhotoUrl(url)}
                        className={`w-7 h-7 rounded-full overflow-hidden border-2 ${
                          photoUrl === url ? 'border-teal-500' : 'border-transparent'
                        }`}
                      >
                        <img src={url} alt="Preset avatar" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Display name</label>
                <input
                  type="text"
                  required
                  maxLength={64}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Username</label>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Bio</label>
                <textarea
                  rows={3}
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Website</label>
                <input
                  type="url"
                  maxLength={200}
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://your-site.example"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={saving || uploading}
                className="w-full h-11 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-medium"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
