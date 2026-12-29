import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Download,
  Edit2,
  FileText,
  Forward,
  Image as ImageIcon,
  Info,
  Megaphone,
  Mic,
  Palette,
  Paperclip,
  Phone,
  Pin,
  Reply,
  Search,
  Send,
  Smile,
  Square,
  Trash2,
  UploadCloud,
  Video,
  X,
} from 'lucide-react';
import {
  REACTION_META,
  WALLPAPER_OPTIONS,
  type Conversation,
  type ConversationMember,
  type Message,
  type MessageType,
  type PublicProfile,
  type ReactionKey,
  type ThemeMode,
  type UserChatSummary,
} from '../types';
import {
  formatDuration,
  formatFileSize,
  formatLastSeen,
  formatTimestamp,
  isSafeUrl,
  uploadMediaFile,
} from '../utils/helpers';
import { Avatar } from './Avatar';
import { VoiceAudioPlayer } from './VoiceAudioPlayer';
import { WorkspaceBackdrop } from './WorkspaceBackdrop';

interface ChatWindowProps {
  conversation: Conversation;
  chatSummary: UserChatSummary | undefined;
  messages: Message[];
  members: ConversationMember[];
  currentUser: PublicProfile;
  peerProfile?: PublicProfile;
  wallpaperId: string;
  theme: ThemeMode;
  showReadReceipts: boolean;
  isPeerBlocked: boolean;
  onBackMobile: () => void;
  onToggleInfo: () => void;
  onChangeWallpaper: (wallpaperId: string) => void;
  onStartCall: (callType: 'audio' | 'video') => void;
  onSendMessage: (payload: {
    type: MessageType;
    text: string;
    mediaUrl?: string;
    mediaName?: string;
    mediaSize?: number;
    mediaMime?: string;
    durationSec?: number;
    replyTo?: { id: string; text: string; senderName: string } | null;
  }) => Promise<void>;
  onEditMessage: (messageId: string, newText: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onToggleReaction: (message: Message, key: ReactionKey) => Promise<void>;
  onTogglePin: (message: Message) => Promise<void>;
  onForwardRequest: (message: Message) => void;
  onTypingChange: (isTyping: boolean) => void;
  onPreviewImage: (url: string, title: string) => void;
  onUnblockPeer?: () => Promise<void>;
}

const QUICK_EMOJIS = ['😊', '🙌', '🔥', '👏', '🎉', '🚀', '❤️', '😂', '🤝', '✨', '👀', '💯'];

function renderTextWithSafeLinks(text: string, isOwn: boolean) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, idx) => {
    if (/^https?:\/\/[^\s]+$/.test(part) && isSafeUrl(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className={`underline underline-offset-2 break-all ${
            isOwn ? 'text-white' : 'text-teal-600 dark:text-teal-400'
          }`}
        >
          {part}
        </a>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function ChatWindow({
  conversation,
  chatSummary,
  messages,
  members,
  currentUser,
  peerProfile,
  wallpaperId,
  theme,
  showReadReceipts,
  isPeerBlocked,
  onBackMobile,
  onToggleInfo,
  onChangeWallpaper,
  onStartCall,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
  onTogglePin,
  onForwardRequest,
  onTypingChange,
  onPreviewImage,
  onUnblockPeer,
}: ChatWindowProps) {
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [msgSearch, setMsgSearch] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showWallpaperMenu, setShowWallpaperMenu] = useState(false);
  const [reactionBarMsgId, setReactionBarMsgId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingStatus, setUploadingStatus] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [sending, setSending] = useState(false);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const typingTimeoutRef = useRef<number | null>(null);

  const displayTitle =
    conversation.type === 'group'
      ? conversation.name
      : peerProfile?.displayName || chatSummary?.title || 'Direct Message';

  const displayPhoto =
    conversation.type === 'group'
      ? conversation.photoUrl
      : peerProfile?.photoUrl || chatSummary?.photoUrl || '';

  const activeTypers = useMemo(() => {
    const now = Date.now();
    return members.filter((m) => {
      if (m.uid === currentUser.uid || !m.isTyping) return false;
      const tMs = m.typingAt?.toMillis?.() ?? 0;
      return now - tMs < 10000;
    });
  }, [members, currentUser.uid]);

  const otherMembersReadWatermarks = useMemo(() => {
    return members
      .filter((m) => m.uid !== currentUser.uid)
      .map((m) => m.lastReadAt?.toMillis?.() ?? 0);
  }, [members, currentUser.uid]);

  const filteredMessages = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        m.mediaName.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q),
    );
  }, [messages, msgSearch]);

  useEffect(() => {
    if (!msgSearch) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, conversation.id, msgSearch]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      onTypingChange(false);
    };
  }, [conversation.id]);

  const handleDraftChange = (val: string) => {
    setDraft(val);
    const now = Date.now();
    if (val.trim().length > 0 && now - lastTypingSentRef.current > 2500) {
      lastTypingSentRef.current = now;
      onTypingChange(true);
    }
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      onTypingChange(false);
    }, 3500);
  };

  const handleSendText = async () => {
    const trimmed = draft.trim();
    if (!trimmed || sending || isPeerBlocked) return;

    setSending(true);
    setUploadError('');
    try {
      if (editingMsg) {
        await onEditMessage(editingMsg.id, trimmed);
        setEditingMsg(null);
      } else {
        await onSendMessage({
          type: 'text',
          text: trimmed,
          replyTo: replyTo
            ? {
                id: replyTo.id,
                text: replyTo.text || replyTo.mediaName || `Shared ${replyTo.type}`,
                senderName: replyTo.senderName,
              }
            : null,
        });
        setReplyTo(null);
      }
      setDraft('');
      setShowEmojiPicker(false);
      onTypingChange(false);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendText();
    }
  };

  const handleUploadAndSendFile = async (file: File) => {
    if (isPeerBlocked) return;
    setUploadError('');
    setUploadingStatus(`Uploading ${file.name}...`);
    setShowAttachMenu(false);

    try {
      const uploaded = await uploadMediaFile(file, file.name, file.type || 'application/octet-stream');
      let msgType: MessageType = 'file';
      if (uploaded.mime.startsWith('image/')) msgType = 'image';
      else if (uploaded.mime.startsWith('video/')) msgType = 'video';
      else if (uploaded.mime.startsWith('audio/')) msgType = 'audio';

      await onSendMessage({
        type: msgType,
        text: draft.trim(),
        mediaUrl: uploaded.url,
        mediaName: uploaded.name,
        mediaSize: uploaded.size,
        mediaMime: uploaded.mime,
        replyTo: replyTo
          ? {
              id: replyTo.id,
              text: replyTo.text || replyTo.mediaName || 'Media',
              senderName: replyTo.senderName,
            }
          : null,
      });
      setDraft('');
      setReplyTo(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingStatus('');
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      void handleUploadAndSendFile(files[0]);
    }
  };

  const startVoiceRecording = async () => {
    if (isPeerBlocked) return;
    setUploadError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
        const duration = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const chunks = audioChunksRef.current;
        if (chunks.length === 0) return;

        const actualMime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: actualMime });
        if (blob.size < 100) return;

        setUploadingStatus('Sending voice message...');
        try {
          const uploaded = await uploadMediaFile(
            blob,
            `voice-note-${Date.now()}.webm`,
            actualMime,
          );
          await onSendMessage({
            type: 'voice',
            text: '',
            mediaUrl: uploaded.url,
            mediaName: uploaded.name,
            mediaSize: uploaded.size,
            mediaMime: uploaded.mime,
            durationSec: duration,
            replyTo: replyTo
              ? {
                  id: replyTo.id,
                  text: replyTo.text || 'Message',
                  senderName: replyTo.senderName,
                }
              : null,
          });
          setReplyTo(null);
        } catch (err) {
          setUploadError(err instanceof Error ? err.message : 'Failed to send voice note');
        } finally {
          setUploadingStatus('');
        }
      };

      mediaRecorderRef.current = recorder;
      recordStartRef.current = Date.now();
      setRecordSec(0);
      setRecording(true);
      recorder.start();
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec((s) => s + 1);
      }, 1000);
    } catch {
      setUploadError('Microphone permission is required to record voice messages.');
    }
  };

  const stopVoiceRecording = (cancel = false) => {
    if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      if (cancel) {
        audioChunksRef.current = [];
      }
      recorder.stop();
    }
    setRecording(false);
    setRecordSec(0);
  };

  const scrollToMessage = (id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-teal-500/70');
      window.setTimeout(() => {
        el.classList.remove('ring-2', 'ring-teal-500/70');
      }, 1600);
    }
  };

  const subtitleText = useMemo(() => {
    if (activeTypers.length > 0) {
      const names = activeTypers.map((t) => t.displayName.split(' ')[0]).join(', ');
      return `${names} ${activeTypers.length > 1 ? 'are' : 'is'} typing...`;
    }
    if (conversation.type === 'group') {
      return `${members.length} member${members.length === 1 ? '' : 's'}`;
    }
    if (!peerProfile) return 'Direct chat';
    if (!peerProfile.showOnlineStatus) return `@${peerProfile.username}`;
    return peerProfile.isOnline ? 'Online' : formatLastSeen(peerProfile.lastSeen);
  }, [activeTypers, conversation.type, members.length, peerProfile]);

  return (
    <div
      className="relative flex-1 flex flex-col h-full min-w-0 bg-slate-50 dark:bg-slate-950 overflow-hidden"
      onDragEnter={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* Wallpaper Backdrop */}
      <WorkspaceBackdrop wallpaperId={wallpaperId} theme={theme} />

      {/* Drag & Drop Overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-40 bg-teal-600/15 backdrop-blur-sm border-2 border-dashed border-teal-500 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <div className="w-14 h-14 rounded-2xl bg-teal-600 text-white flex items-center justify-center shadow-lg">
            <UploadCloud className="w-7 h-7" />
          </div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            Drop file to share in {displayTitle}
          </p>
        </div>
      )}

      {/* Top Glassmorphic Chat Header */}
      <header className="relative z-10 flex items-center justify-between gap-3 px-4 py-3 bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackMobile}
            className="md:hidden min-w-[40px] min-h-[40px] -ml-1 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Back to chats"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onToggleInfo}
            className="flex items-center gap-3 min-w-0 text-left group"
          >
            <Avatar
              src={displayPhoto}
              name={displayTitle}
              size="md"
              isOnline={Boolean(peerProfile?.showOnlineStatus && peerProfile?.isOnline)}
              showPresence={conversation.type === 'direct'}
            />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">
                {displayTitle}
              </h2>
              <p
                className={`text-xs truncate ${
                  activeTypers.length > 0
                    ? 'text-teal-600 dark:text-teal-400 font-medium'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {subtitleText}
              </p>
            </div>
          </button>
        </div>

        <div className="relative flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowWallpaperMenu((v) => !v)}
            title="Change chat background"
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
              showWallpaperMenu
                ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Palette className="w-4 h-4" />
          </button>

          {showWallpaperMenu && (
            <div className="absolute right-0 top-12 z-40 w-64 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200 dark:border-slate-700 shadow-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Chat Background
                </span>
                <button
                  type="button"
                  onClick={() => setShowWallpaperMenu(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {WALLPAPER_OPTIONS.map((wp) => {
                  const active = wallpaperId === wp.id;
                  return (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={() => {
                        onChangeWallpaper(wp.id);
                        setShowWallpaperMenu(false);
                      }}
                      className={`p-1.5 rounded-xl border text-left transition-all ${
                        active
                          ? 'border-teal-500 ring-1 ring-teal-500/40 bg-teal-50/50 dark:bg-teal-950/40'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="h-9 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 mb-1">
                        {wp.imageUrl ? (
                          <img src={wp.imageUrl} alt={wp.label} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-slate-200 to-slate-100 dark:from-slate-800 dark:to-slate-900" />
                        )}
                      </div>
                      <div className="text-[11px] font-medium truncate">{wp.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setShowSearch((s) => !s);
              setMsgSearch('');
            }}
            title="Search messages"
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
              showSearch
                ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>

          {conversation.type === 'direct' && peerProfile && !isPeerBlocked && (
            <>
              <button
                type="button"
                onClick={() => onStartCall('audio')}
                title="Start voice call"
                className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Phone className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onStartCall('video')}
                title="Start video call"
                className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Video className="w-4 h-4" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleInfo}
            title="Conversation info"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* In-Chat Search Bar */}
      {showSearch && (
        <div className="relative z-10 px-4 py-2.5 bg-white/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="search"
            autoFocus
            value={msgSearch}
            onChange={(e) => setMsgSearch(e.target.value)}
            placeholder="Search inside this conversation..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
          />
          {msgSearch && (
            <span className="text-xs text-slate-500 tabular-nums">
              {filteredMessages.length} found
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setShowSearch(false);
              setMsgSearch('');
            }}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pinned Message or Group Announcement Bar */}
      {(conversation.pinnedMessageId || conversation.announcement) && (
        <div className="relative z-10 px-4 py-2 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 flex flex-col gap-1.5">
          {conversation.announcement && (
            <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <Megaphone className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="font-medium shrink-0">Announcement:</span>
              <span className="truncate">{conversation.announcement}</span>
            </div>
          )}
          {conversation.pinnedMessageId && (
            <button
              type="button"
              onClick={() => scrollToMessage(conversation.pinnedMessageId)}
              className="flex items-center gap-2 text-xs text-left text-slate-700 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 transition-colors"
            >
              <Pin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="font-medium shrink-0">Pinned:</span>
              <span className="truncate">{conversation.pinnedMessageText}</span>
            </button>
          )}
        </div>
      )}

      {/* Message Stream */}
      <div
        className="relative z-10 flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-3"
        onClick={() => setReactionBarMsgId(null)}
      >
        {filteredMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-sm mx-auto space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {msgSearch ? 'No messages match your query' : 'Start the conversation'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {msgSearch
                ? 'Try searching for a different keyword or filename.'
                : 'Send a text, drop a photo or document, or record a voice message.'}
            </p>
          </div>
        ) : (
          filteredMessages.map((msg) => {
            if (msg.type === 'system') {
              return (
                <div key={msg.id} className="flex justify-center py-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 bg-white/80 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 px-3 py-1 rounded-full">
                    {msg.text}
                  </span>
                </div>
              );
            }

            const isOwn = msg.senderId === currentUser.uid;
            const msgMs = msg.createdAt?.toMillis?.() ?? 0;
            const isReadByPeer =
              isOwn &&
              showReadReceipts &&
              msgMs > 0 &&
              otherMembersReadWatermarks.some((wm) => wm >= msgMs);

            const reactionEntries = REACTION_META.filter(
              (r) => (msg.reactions?.[r.key]?.length || 0) > 0,
            );

            return (
              <div
                id={`msg-${msg.id}`}
                key={msg.id}
                className={`group flex items-end gap-2.5 rounded-2xl transition-all ${
                  isOwn ? 'justify-end' : 'justify-start'
                }`}
              >
                {!isOwn && conversation.type === 'group' && (
                  <Avatar src={msg.senderPhoto} name={msg.senderName} size="xs" className="mb-1" />
                )}

                <div
                  className={`relative max-w-[82%] sm:max-w-[68%] flex flex-col ${
                    isOwn ? 'items-end' : 'items-start'
                  }`}
                >
                  {/* Hover Actions */}
                  {!msg.deleted && (
                    <div
                      className={`absolute -top-8 ${
                        isOwn ? 'right-0' : 'left-0'
                      } z-20 hidden group-hover:flex items-center gap-0.5 px-1.5 py-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-md`}
                    >
                      <button
                        type="button"
                        title="React"
                        onClick={(e) => {
                          e.stopPropagation();
                          setReactionBarMsgId(reactionBarMsgId === msg.id ? null : msg.id);
                        }}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        <Smile className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Reply"
                        onClick={() => {
                          setEditingMsg(null);
                          setReplyTo(msg);
                        }}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Forward"
                        onClick={() => onForwardRequest(msg)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        <Forward className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title={msg.pinned ? 'Unpin' : 'Pin'}
                        onClick={() => void onTogglePin(msg)}
                        className={`w-7 h-7 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-700 ${
                          msg.pinned ? 'text-amber-500' : 'text-slate-500'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      {isOwn && msg.type === 'text' && (
                        <button
                          type="button"
                          title="Edit"
                          onClick={() => {
                            setReplyTo(null);
                            setEditingMsg(msg);
                            setDraft(msg.text);
                          }}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isOwn && (
                        <button
                          type="button"
                          title="Delete"
                          onClick={() => void onDeleteMessage(msg.id)}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Quick Reaction Selector */}
                  {reactionBarMsgId === msg.id && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className={`absolute -top-11 ${
                        isOwn ? 'right-0' : 'left-0'
                      } z-30 flex items-center gap-1 px-2 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg`}
                    >
                      {REACTION_META.map((r) => (
                        <button
                          key={r.key}
                          type="button"
                          onClick={() => {
                            void onToggleReaction(msg, r.key);
                            setReactionBarMsgId(null);
                          }}
                          className="w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center text-base transition-transform hover:scale-110"
                          title={r.label}
                        >
                          {r.emoji}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Message Bubble */}
                  <div
                    className={`rounded-2xl px-3.5 py-2.5 shadow-xs ${
                      msg.deleted
                        ? 'bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 italic border border-slate-200 dark:border-slate-800'
                        : isOwn
                          ? 'bg-teal-600 text-white rounded-br-md'
                          : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-800 rounded-bl-md'
                    }`}
                  >
                    {!isOwn && conversation.type === 'group' && !msg.deleted && (
                      <div className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 mb-1">
                        {msg.senderName}
                      </div>
                    )}

                    {msg.forwardedFrom && !msg.deleted && (
                      <div
                        className={`text-[11px] flex items-center gap-1 mb-1 ${
                          isOwn ? 'text-teal-100' : 'text-slate-400'
                        }`}
                      >
                        <Forward className="w-3 h-3" />
                        <span>Forwarded from {msg.forwardedFrom}</span>
                      </div>
                    )}

                    {msg.replyToId && !msg.deleted && (
                      <button
                        type="button"
                        onClick={() => scrollToMessage(msg.replyToId)}
                        className={`w-full text-left mb-2 px-2.5 py-1.5 rounded-xl text-xs border ${
                          isOwn
                            ? 'bg-white/10 border-white/20 text-white/95'
                            : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <div className="font-semibold text-[11px]">{msg.replyToSender}</div>
                        <div className="truncate opacity-85">{msg.replyToText}</div>
                      </button>
                    )}

                    {/* Media Attachments */}
                    {!msg.deleted && msg.type === 'image' && isSafeUrl(msg.mediaUrl) && (
                      <button
                        type="button"
                        onClick={() => onPreviewImage(msg.mediaUrl, msg.mediaName)}
                        className="block mb-1.5 rounded-xl overflow-hidden max-w-xs sm:max-w-sm"
                      >
                        <img
                          src={msg.mediaUrl}
                          alt={msg.mediaName || 'Shared image'}
                          referrerPolicy="no-referrer"
                          className="max-h-72 w-full object-cover hover:opacity-95 transition-opacity"
                        />
                      </button>
                    )}

                    {!msg.deleted && msg.type === 'video' && isSafeUrl(msg.mediaUrl) && (
                      <div className="mb-1.5 rounded-xl overflow-hidden max-w-xs sm:max-w-sm bg-black">
                        <video
                          src={msg.mediaUrl}
                          controls
                          playsInline
                          className="max-h-72 w-full"
                        />
                      </div>
                    )}

                    {!msg.deleted &&
                      (msg.type === 'voice' || msg.type === 'audio') &&
                      isSafeUrl(msg.mediaUrl) && (
                        <div className="py-0.5">
                          <VoiceAudioPlayer
                            src={msg.mediaUrl}
                            durationSec={msg.durationSec}
                            title={msg.mediaName}
                            isVoice={msg.type === 'voice'}
                            isOwn={isOwn}
                          />
                        </div>
                      )}

                    {!msg.deleted && msg.type === 'file' && isSafeUrl(msg.mediaUrl) && (
                      <a
                        href={`${msg.mediaUrl}?download=1`}
                        download={msg.mediaName}
                        className={`flex items-center gap-3 p-2.5 rounded-xl mb-1 border transition-colors ${
                          isOwn
                            ? 'bg-white/10 border-white/20 hover:bg-white/15'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/70'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            isOwn
                              ? 'bg-white/20 text-white'
                              : 'bg-teal-50 dark:bg-teal-950 text-teal-600 dark:text-teal-400'
                          }`}
                        >
                          <FileText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium truncate">{msg.mediaName}</div>
                          <div className="text-[11px] opacity-75 tabular-nums">
                            {formatFileSize(msg.mediaSize)}
                          </div>
                        </div>
                        <Download className="w-4 h-4 shrink-0 opacity-80" />
                      </a>
                    )}

                    {/* Message Body Text */}
                    {msg.text && (
                      <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                        {msg.deleted ? msg.text : renderTextWithSafeLinks(msg.text, isOwn)}
                      </p>
                    )}

                    {/* Timestamp & Read Receipts */}
                    <div
                      className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] tabular-nums ${
                        msg.deleted
                          ? 'text-slate-400'
                          : isOwn
                            ? 'text-teal-100'
                            : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {msg.pinned && <Pin className="w-2.5 h-2.5" />}
                      {msg.edited && !msg.deleted && <span>edited</span>}
                      <span>{formatTimestamp(msg.createdAt)}</span>
                      {isOwn &&
                        !msg.deleted &&
                        (isReadByPeer ? (
                          <CheckCheck className="w-3.5 h-3.5 text-sky-200" />
                        ) : (
                          <Check className="w-3.5 h-3.5 opacity-80" />
                        ))}
                    </div>
                  </div>

                  {/* Reactions Row */}
                  {reactionEntries.length > 0 && !msg.deleted && (
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      {reactionEntries.map((r) => {
                        const users = msg.reactions?.[r.key] || [];
                        const reactedByMe = users.includes(currentUser.uid);
                        return (
                          <button
                            key={r.key}
                            type="button"
                            onClick={() => void onToggleReaction(msg, r.key)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border transition-colors ${
                              reactedByMe
                                ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-300 dark:border-teal-700 text-teal-800 dark:text-teal-200'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <span>{r.emoji}</span>
                            <span className="text-[11px] font-medium tabular-nums">
                              {users.length}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Upload / Error Status Banner */}
      {(uploadingStatus || uploadError) && (
        <div className="relative z-10 px-4 py-2 bg-white/95 dark:bg-slate-900/95 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <span className={uploadError ? 'text-rose-600 dark:text-rose-400' : 'text-teal-600 dark:text-teal-400'}>
            {uploadError || uploadingStatus}
          </span>
          {uploadError && (
            <button type="button" onClick={() => setUploadError('')} className="text-slate-400">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Composer */}
      {isPeerBlocked ? (
        <div className="relative z-10 px-4 py-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            You blocked this contact. Unblock to resume messaging or calling.
          </p>
          {onUnblockPeer && (
            <button
              type="button"
              onClick={() => void onUnblockPeer()}
              className="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-medium shrink-0"
            >
              Unblock
            </button>
          )}
        </div>
      ) : (
        <footer className="relative z-10 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border-t border-slate-200 dark:border-slate-800 p-3 sm:px-4">
          {(replyTo || editingMsg) && (
            <div className="mb-2.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-teal-600 dark:text-teal-400">
                  {editingMsg ? 'Editing message' : `Replying to ${replyTo?.senderName}`}
                </div>
                <div className="text-slate-600 dark:text-slate-300 truncate">
                  {editingMsg
                    ? editingMsg.text
                    : replyTo?.text || replyTo?.mediaName || `Shared ${replyTo?.type}`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReplyTo(null);
                  setEditingMsg(null);
                  if (editingMsg) setDraft('');
                }}
                className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {showEmojiPicker && (
            <div className="mb-2.5 p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-md flex flex-wrap gap-1">
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setDraft((d) => d + emoji)}
                  className="w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center text-lg"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {recording ? (
            <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900">
              <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400 text-sm font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                <span>Recording voice message</span>
                <span className="font-mono tabular-nums text-xs">{formatDuration(recordSec)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => stopVoiceRecording(true)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => stopVoiceRecording(false)}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Send Voice</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="relative flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadAndSendFile(file);
                  e.target.value = '';
                }}
              />

              <div className="relative flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowAttachMenu((v) => !v);
                    setShowEmojiPicker(false);
                  }}
                  title="Attach media or document"
                  className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Paperclip className="w-5 h-5" />
                </button>

                {showAttachMenu && (
                  <div className="absolute bottom-12 left-0 z-30 w-48 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg py-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        if (fileInputRef.current) {
                          fileInputRef.current.accept = 'image/*,video/*';
                          fileInputRef.current.click();
                        }
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2.5 text-slate-700 dark:text-slate-200"
                    >
                      <ImageIcon className="w-4 h-4 text-teal-600" />
                      <span>Photo or Video</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (fileInputRef.current) {
                          fileInputRef.current.accept = 'audio/*';
                          fileInputRef.current.click();
                        }
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2.5 text-slate-700 dark:text-slate-200"
                    >
                      <Mic className="w-4 h-4 text-sky-600" />
                      <span>Audio File</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (fileInputRef.current) {
                          fileInputRef.current.accept = '.pdf,.txt,.zip,.doc,.docx,.xlsx';
                          fileInputRef.current.click();
                        }
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2.5 text-slate-700 dark:text-slate-200"
                    >
                      <FileText className="w-4 h-4 text-amber-600" />
                      <span>Document / File</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowEmojiPicker((v) => !v);
                    setShowAttachMenu(false);
                  }}
                  title="Insert emoji"
                  className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Smile className="w-5 h-5" />
                </button>
              </div>

              <textarea
                rows={1}
                maxLength={4000}
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Write a message..."
                className="flex-1 max-h-32 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-transparent focus:border-teal-500/50 focus:bg-white dark:focus:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-none leading-relaxed"
              />

              {draft.trim() ? (
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleSendText()}
                  title="Send message"
                  className="min-w-[42px] min-h-[42px] rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white flex items-center justify-center transition-colors shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startVoiceRecording()}
                  title="Record voice message"
                  className="min-w-[42px] min-h-[42px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-teal-600 hover:text-white text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors shrink-0"
                >
                  <Mic className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </footer>
      )}
    </div>
  );
}
