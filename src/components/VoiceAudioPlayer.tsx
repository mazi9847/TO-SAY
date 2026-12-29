import { useEffect, useRef, useState } from 'react';
import { Download, Mic, Music, Pause, Play } from 'lucide-react';
import { formatDuration, isSafeUrl } from '../utils/helpers';

interface VoiceAudioPlayerProps {
  src: string;
  durationSec: number;
  title?: string;
  isVoice?: boolean;
  isOwn?: boolean;
}

export function VoiceAudioPlayer({
  src,
  durationSec,
  title,
  isVoice = true,
  isOwn = false,
}: VoiceAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [totalSec, setTotalSec] = useState(durationSec || 0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTime = () => setCurrentSec(audio.currentTime);
    const onMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setTotalSec(audio.duration);
      }
    };
    const onEnd = () => {
      setPlaying(false);
      setCurrentSec(0);
    };

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('ended', onEnd);
    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('ended', onEnd);
    };
  }, []);

  if (!isSafeUrl(src)) return null;

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      await audio.play().catch(() => {});
      setPlaying(true);
    }
  };

  const progress = totalSec > 0 ? Math.min(100, (currentSec / totalSec) * 100) : 0;

  return (
    <div className="flex items-center gap-3 min-w-[220px] max-w-[280px]">
      <audio ref={audioRef} src={src} preload="metadata" />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause audio' : 'Play audio'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
          isOwn
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-teal-600 hover:bg-teal-700 text-white'
        }`}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 truncate font-medium">
            {isVoice ? <Mic className="w-3 h-3 shrink-0" /> : <Music className="w-3 h-3 shrink-0" />}
            <span className="truncate">{isVoice ? 'Voice message' : title || 'Audio track'}</span>
          </span>
          <span className="tabular-nums opacity-80 shrink-0">
            {formatDuration(playing ? currentSec : totalSec)}
          </span>
        </div>

        <div
          className={`h-1.5 rounded-full overflow-hidden cursor-pointer ${
            isOwn ? 'bg-white/25' : 'bg-slate-200 dark:bg-slate-700'
          }`}
          onClick={(e) => {
            const audio = audioRef.current;
            if (!audio || !totalSec) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            audio.currentTime = ratio * totalSec;
            setCurrentSec(audio.currentTime);
          }}
        >
          <div
            className={`h-full rounded-full transition-all duration-100 ${
              isOwn ? 'bg-white' : 'bg-teal-600 dark:bg-teal-400'
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <a
        href={`${src}${src.includes('?') ? '&' : '?'}download=1`}
        download={title || 'audio'}
        title="Download audio"
        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
          isOwn ? 'hover:bg-white/15 text-white/90' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
      </a>
    </div>
  );
}
