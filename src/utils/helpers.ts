import type { Timestamp } from 'firebase/firestore';
import { auth } from '../firebase';

export const LIMITS = {
  DISPLAY_NAME_MAX: 64,
  USERNAME_MAX: 32,
  BIO_MAX: 240,
  GROUP_NAME_MAX: 100,
  GROUP_DESC_MAX: 400,
  ANNOUNCEMENT_MAX: 500,
  MESSAGE_TEXT_MAX: 4000,
  PREVIEW_TEXT_MAX: 300,
  REPLY_TEXT_MAX: 240,
  STORY_TEXT_MAX: 400,
  URL_MAX: 512,
  FILE_NAME_MAX: 255,
  REASON_MAX: 100,
  REPORT_DETAILS_MAX: 1000,
} as const;

export function truncate(str: string, max: number): string {
  if (!str) return '';
  return str.length > max ? str.slice(0, max) : str;
}

export function normalizeUsername(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, LIMITS.USERNAME_MAX);
  return cleaned.length >= 2 ? cleaned : `user_${cleaned || 'member'}`;
}

export function generateUserCode(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  const code = hash.toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  return `VSP-${code}`;
}

export function getDirectConversationId(uidA: string, uidB: string): string {
  return uidA < uidB ? `dm_${uidA}_${uidB}` : `dm_${uidB}_${uidA}`;
}

export function isSafeUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/api/media/') || url.startsWith('/src/assets/')) {
    return true;
  }
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatTimestamp(ts: Timestamp | Date | null | undefined): string {
  if (!ts) return '';
  const date = ts instanceof Date ? ts : typeof ts.toDate === 'function' ? ts.toDate() : null;
  if (!date) return '';

  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isToday) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatLastSeen(ts: Timestamp | null | undefined): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Offline';
  const date = ts.toDate();
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Last seen just now';
  if (mins < 60) return `Last seen ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Last seen ${hrs}h ago`;
  return `Last seen ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function getInitials(name: string): string {
  const parts = (name || 'U').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export async function uploadMediaFile(
  file: Blob,
  fileName: string,
  mimeType: string,
): Promise<{ url: string; name: string; size: number; mime: string }> {
  const user = auth.currentUser;
  const headers: Record<string, string> = {
    'Content-Type': mimeType || 'application/octet-stream',
    'X-File-Mime': mimeType || 'application/octet-stream',
    'X-File-Name': encodeURIComponent(fileName),
  };

  if (user?.emailVerified) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  } else {
    let workspaceUid = '';
    try {
      workspaceUid = localStorage.getItem('tosay_workspace_uid') || '';
    } catch {
      workspaceUid = '';
    }
    headers['X-Workspace-Uid'] = workspaceUid;
  }

  const response = await fetch('/api/media/upload', {
    method: 'POST',
    headers,
    body: file,
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Media upload failed');
  }

  return (await response.json()) as { url: string; name: string; size: number; mime: string };
}

export function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(660, now);
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.08);
    gain1.gain.setValueAtTime(0.08, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.26);
    osc1.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // Ignore autoplay restriction errors
  }
}

export function startRingtoneLoop(): () => void {
  let stopped = false;
  let timer: number | null = null;

  const ringOnce = () => {
    if (stopped) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.18);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.46);
      osc.onended = () => {
        void ctx.close().catch(() => {});
      };
    } catch {
      // Ignore audio policy block
    }
  };

  ringOnce();
  timer = window.setInterval(ringOnce, 2200);
  return () => {
    stopped = true;
    if (timer !== null) window.clearInterval(timer);
  };
}

export function triggerBrowserNotification(title: string, body: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body });
  } catch {
    // Ignore notification restrictions inside embedded iframes
  }
}
