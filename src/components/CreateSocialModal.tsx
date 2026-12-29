import { useState, type FormEvent } from 'react';
import {
  Film,
  Image as ImageIcon,
  MapPin,
  Music,
  Radio,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { PRESET_POST_MEDIA, type PublicProfile } from '../types';
import { uploadMediaFile } from '../utils/helpers';

export type CreateStudioMode = 'post' | 'reel' | 'story' | 'live';

interface CreateSocialModalProps {
  initialMode?: CreateStudioMode;
  currentUser: PublicProfile;
  onClose: () => void;
  onCreatePost: (payload: {
    mediaType: 'image' | 'video' | 'carousel';
    mediaUrls: string[];
    caption: string;
    location: string;
    hideLikes: boolean;
    commentsDisabled: boolean;
  }) => Promise<void>;
  onCreateReel: (payload: {
    videoUrl: string;
    coverUrl: string;
    audioName: string;
    caption: string;
    durationSec: number;
  }) => Promise<void>;
  onCreateStory: (payload: {
    type: 'text' | 'image';
    text: string;
    mediaUrl: string;
    backgroundColor: string;
  }) => Promise<void>;
  onStartLiveStream: (title: string, topic: string) => Promise<void>;
}

const STORY_THEMES = [
  'from-teal-700 to-slate-900',
  'from-slate-800 to-slate-950',
  'from-sky-700 to-indigo-950',
  'from-amber-600 to-stone-900',
  'from-emerald-700 to-teal-950',
];

export function CreateSocialModal({
  initialMode = 'post',
  currentUser,
  onClose,
  onCreatePost,
  onCreateReel,
  onCreateStory,
  onStartLiveStream,
}: CreateSocialModalProps) {
  const [mode, setMode] = useState<CreateStudioMode>(initialMode);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  // Post state
  const [postMediaUrls, setPostMediaUrls] = useState<string[]>([]);
  const [postIsVideo, setPostIsVideo] = useState(false);
  const [postCaption, setPostCaption] = useState('');
  const [postLocation, setPostLocation] = useState('');
  const [hideLikes, setHideLikes] = useState(false);
  const [commentsDisabled, setCommentsDisabled] = useState(false);

  // Reel state
  const [reelVideoUrl, setReelVideoUrl] = useState('');
  const [reelCoverUrl, setReelCoverUrl] = useState('');
  const [reelAudioName, setReelAudioName] = useState(`Original Audio · @${currentUser.username}`);
  const [reelCaption, setReelCaption] = useState('');

  // Story state
  const [storyType, setStoryType] = useState<'text' | 'image'>('image');
  const [storyText, setStoryText] = useState('');
  const [storyMediaUrl, setStoryMediaUrl] = useState('');
  const [storyBg, setStoryBg] = useState(STORY_THEMES[0]);

  // Live state
  const [liveTitle, setLiveTitle] = useState('');
  const [liveTopic, setLiveTopic] = useState('Q&A & Behind the Scenes');

  const handleUploadPostMedia = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    setUploading(true);
    try {
      const nextUrls: string[] = [];
      let detectedVideo = false;
      for (const file of Array.from(files).slice(0, 10)) {
        if (file.type.startsWith('video/')) detectedVideo = true;
        const res = await uploadMediaFile(file, file.name, file.type);
        nextUrls.push(res.url);
      }
      setPostIsVideo(detectedVideo && nextUrls.length === 1);
      setPostMediaUrls((prev) => [...prev, ...nextUrls].slice(0, 10));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadReelVideo = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const res = await uploadMediaFile(file, file.name, file.type);
      setReelVideoUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Video upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadStoryImage = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const res = await uploadMediaFile(file, file.name, file.type);
      setStoryMediaUrl(res.url);
      setStoryType('image');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Story upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'post') {
        if (postMediaUrls.length === 0) {
          throw new Error('Select or upload at least one photo or video.');
        }
        const mediaType = postIsVideo
          ? 'video'
          : postMediaUrls.length > 1
            ? 'carousel'
            : 'image';
        await onCreatePost({
          mediaType,
          mediaUrls: postMediaUrls,
          caption: postCaption,
          location: postLocation,
          hideLikes,
          commentsDisabled,
        });
        onClose();
      } else if (mode === 'reel') {
        if (!reelVideoUrl) {
          throw new Error('Upload an MP4/WebM/MOV video for your Reel.');
        }
        await onCreateReel({
          videoUrl: reelVideoUrl,
          coverUrl: reelCoverUrl,
          audioName: reelAudioName,
          caption: reelCaption,
          durationSec: 15,
        });
        onClose();
      } else if (mode === 'story') {
        if (storyType === 'image' && !storyMediaUrl) {
          throw new Error('Choose a photo or switch to Text Status.');
        }
        if (storyType === 'text' && !storyText.trim()) {
          throw new Error('Write a status message.');
        }
        await onCreateStory({
          type: storyType,
          text: storyText,
          mediaUrl: storyMediaUrl,
          backgroundColor: storyBg,
        });
        onClose();
      } else if (mode === 'live') {
        await onStartLiveStream(liveTitle || `${currentUser.displayName} Live`, liveTopic);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Create & Share
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-4">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            {(
              [
                { id: 'post', label: 'Post', icon: ImageIcon },
                { id: 'reel', label: 'Reel', icon: Film },
                { id: 'story', label: 'Story', icon: Sparkles },
                { id: 'live', label: 'Go Live', icon: Radio },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setMode(item.id);
                    setError('');
                  }}
                  className={`py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {mode === 'post' && (
            <>
              {postMediaUrls.length > 0 ? (
                <div className="grid grid-cols-3 gap-2">
                  {postMediaUrls.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="relative aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    >
                      {postIsVideo ? (
                        <video src={url} className="w-full h-full object-cover" />
                      ) : (
                        <img src={url} alt={`Slide ${idx + 1}`} className="w-full h-full object-cover" />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setPostMediaUrls((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {postMediaUrls.length < 10 && !postIsVideo && (
                    <label className="aspect-square rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center gap-1 cursor-pointer hover:border-teal-500 text-xs text-slate-500">
                      <Upload className="w-4 h-4" />
                      <span>Add slide</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => void handleUploadPostMedia(e.target.files)}
                      />
                    </label>
                  )}
                </div>
              ) : (
                <label className="h-44 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-teal-500 transition-colors">
                  <Upload className="w-7 h-7 text-slate-400" />
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {uploading
                      ? 'Uploading media...'
                      : 'Upload photos (multi-slide carousel) or video'}
                  </span>
                  <input
                    type="file"
                    accept="image/*,video/mp4,video/webm,video/quicktime"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleUploadPostMedia(e.target.files)}
                  />
                </label>
              )}

              {/* Studio Photography Quick-Pick */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Or pick from Editorial Studio Presets
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {PRESET_POST_MEDIA.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => {
                        setPostIsVideo(false);
                        setPostMediaUrls((prev) =>
                          prev.includes(preset.url) ? prev : [...prev, preset.url].slice(0, 10),
                        );
                        if (!postCaption) setPostCaption(preset.caption);
                      }}
                      className="group relative aspect-square rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700"
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={3}
                maxLength={2200}
                value={postCaption}
                onChange={(e) => setPostCaption(e.target.value)}
                placeholder="Write a caption... Include #hashtags and @mentions"
                className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />

              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={100}
                  value={postLocation}
                  onChange={(e) => setPostLocation(e.target.value)}
                  placeholder="Add location (optional)"
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>

              <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hideLikes}
                    onChange={(e) => setHideLikes(e.target.checked)}
                    className="rounded accent-teal-600"
                  />
                  <span>Hide like count</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={commentsDisabled}
                    onChange={(e) => setCommentsDisabled(e.target.checked)}
                    className="rounded accent-teal-600"
                  />
                  <span>Turn off commenting</span>
                </label>
              </div>
            </>
          )}

          {mode === 'reel' && (
            <>
              {reelVideoUrl ? (
                <div className="relative rounded-2xl overflow-hidden bg-black aspect-[9/16] max-h-64 mx-auto">
                  <video src={reelVideoUrl} controls className="w-full h-full object-contain" />
                  <button
                    type="button"
                    onClick={() => setReelVideoUrl('')}
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <label className="h-44 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-teal-500 transition-colors">
                  <Film className="w-7 h-7 text-slate-400" />
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {uploading ? 'Uploading video...' : 'Upload vertical or landscape video (MP4 / WebM)'}
                  </span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    className="hidden"
                    onChange={(e) => void handleUploadReelVideo(e.target.files?.[0])}
                  />
                </label>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Cover Poster Preset (Optional)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {PRESET_POST_MEDIA.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setReelCoverUrl(preset.url)}
                      className={`aspect-square rounded-xl overflow-hidden border-2 ${
                        reelCoverUrl === preset.url
                          ? 'border-teal-500'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <img src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative">
                <Music className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={120}
                  value={reelAudioName}
                  onChange={(e) => setReelAudioName(e.target.value)}
                  placeholder="Audio track title"
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>

              <textarea
                rows={3}
                maxLength={2200}
                value={reelCaption}
                onChange={(e) => setReelCaption(e.target.value)}
                placeholder="Describe your Reel... Add #reels #hashtags"
                className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm resize-none"
              />
            </>
          )}

          {mode === 'story' && (
            <>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setStoryType('image')}
                  className={`py-1.5 rounded-lg text-xs font-medium ${
                    storyType === 'image'
                      ? 'bg-white dark:bg-slate-900 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  Photo Story
                </button>
                <button
                  type="button"
                  onClick={() => setStoryType('text')}
                  className={`py-1.5 rounded-lg text-xs font-medium ${
                    storyType === 'text'
                      ? 'bg-white dark:bg-slate-900 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  Text Card
                </button>
              </div>

              {storyType === 'image' ? (
                <div className="space-y-3">
                  {storyMediaUrl ? (
                    <div className="relative h-48 rounded-2xl overflow-hidden bg-slate-900">
                      <img src={storyMediaUrl} alt="Story preview" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setStoryMediaUrl('')}
                        className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <label className="h-40 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-teal-500">
                      <ImageIcon className="w-6 h-6 text-slate-400" />
                      <span className="text-xs text-slate-500">
                        {uploading ? 'Uploading...' : 'Upload Story Photo'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handleUploadStoryImage(e.target.files?.[0])}
                      />
                    </label>
                  )}
                  <div className="grid grid-cols-4 gap-2">
                    {PRESET_POST_MEDIA.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => setStoryMediaUrl(preset.url)}
                        className="aspect-square rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700"
                      >
                        <img src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    maxLength={400}
                    value={storyText}
                    onChange={(e) => setStoryText(e.target.value)}
                    placeholder="Optional caption overlay..."
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
              ) : (
                <>
                  <div className={`h-44 rounded-2xl bg-gradient-to-br ${storyBg} p-5 flex items-center justify-center`}>
                    <textarea
                      rows={4}
                      maxLength={400}
                      value={storyText}
                      onChange={(e) => setStoryText(e.target.value)}
                      placeholder="Share a thought for 24 hours..."
                      className="w-full bg-transparent text-white placeholder:text-white/60 text-center text-base font-medium focus:outline-none resize-none"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    {STORY_THEMES.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setStoryBg(t)}
                        className={`w-7 h-7 rounded-full bg-gradient-to-br ${t} ${
                          storyBg === t ? 'ring-2 ring-teal-500 ring-offset-2' : ''
                        }`}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          {mode === 'live' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/20 p-4 flex items-start gap-3">
                <Radio className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Starting a live broadcast streams your camera & microphone in real time to viewers via WebRTC and opens live audience chat. Followers receive an instant notification.
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Broadcast Title
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={liveTitle}
                  onChange={(e) => setLiveTitle(e.target.value)}
                  placeholder={`${currentUser.displayName}'s Live Stream`}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Topic
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={liveTopic}
                  onChange={(e) => setLiveTopic(e.target.value)}
                  placeholder="Topic or category"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || uploading}
            className={`w-full h-11 rounded-xl text-white text-sm font-medium transition-colors ${
              mode === 'live'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-teal-600 hover:bg-teal-700'
            } disabled:opacity-50`}
          >
            {busy
              ? 'Publishing...'
              : mode === 'post'
                ? 'Share Post'
                : mode === 'reel'
                  ? 'Publish Reel'
                  : mode === 'story'
                    ? 'Share to Story (24h)'
                    : 'Start Live Broadcast'}
          </button>
        </form>
      </div>
    </div>
  );
}
