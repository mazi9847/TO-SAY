import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Eye,
  Heart,
  Mic,
  MicOff,
  PowerOff,
  Radio,
  Send,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { auth, db } from '../firebase';
import {
  answerLivePeerOffer,
  endLiveStream,
  joinLiveStreamViewer,
  leaveLiveStreamViewer,
  sendLiveComment,
  sendLiveHeartReaction,
  sendLivePeerIce,
  updateLiveStreamHostState,
  upsertLivePeerOffer,
} from '../services/socialService';
import type {
  LiveComment,
  LivePeer,
  LiveStream,
  LiveViewer,
  PublicProfile,
} from '../types';
import { Avatar } from './Avatar';

interface LiveViewProps {
  liveStreams: LiveStream[];
  activeStream: LiveStream | null;
  currentUser: PublicProfile;
  workspaceCommentsByStream?: Record<string, LiveComment[]>;
  onSendLiveComment?: (streamId: string, text: string) => Promise<void>;
  onSendLiveHeart?: (streamId: string) => Promise<void>;
  onEndLiveStream?: (streamId: string) => Promise<void>;
  onSelectStream: (stream: LiveStream | null) => void;
  onOpenCreateLive: () => void;
  onOpenProfile: (uid: string) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function LiveRoom({
  stream: initialStream,
  currentUser,
  workspaceComments,
  onSendLiveComment,
  onSendLiveHeart,
  onEndLiveStream,
  onLeaveRoom,
  onOpenProfile,
}: {
  stream: LiveStream;
  currentUser: PublicProfile;
  workspaceComments?: LiveComment[];
  onSendLiveComment?: (streamId: string, text: string) => Promise<void>;
  onSendLiveHeart?: (streamId: string) => Promise<void>;
  onEndLiveStream?: (streamId: string) => Promise<void>;
  onLeaveRoom: () => void;
  onOpenProfile: (uid: string) => void;
}) {
  const isHost = initialStream.hostUid === currentUser.uid;

  const [streamDoc, setStreamDoc] = useState<LiveStream>(initialStream);
  const [cloudComments, setCloudComments] = useState<LiveComment[]>([]);
  const [viewers, setViewers] = useState<LiveViewer[]>([]);
  const [commentText, setCommentText] = useState('');
  const [camEnabled, setCamEnabled] = useState(initialStream.hasVideo);
  const [micEnabled, setMicEnabled] = useState(initialStream.hasAudio);
  const [mediaWarning, setMediaWarning] = useState('');
  const [remoteConnected, setRemoteConnected] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  // Keep synced with parent stream prop in workspace mode
  useEffect(() => {
    setStreamDoc(initialStream);
  }, [initialStream]);

  // Subscribe to live stream doc, comments, and viewer list in Cloud Mode
  useEffect(() => {
    if (!auth.currentUser?.emailVerified) return;
    const unsubDoc = onSnapshot(doc(db, 'liveStreams', initialStream.id), (snap) => {
      if (snap.exists()) {
        setStreamDoc({ id: snap.id, ...snap.data() } as LiveStream);
      }
    });
    const unsubComments = onSnapshot(
      query(
        collection(db, 'liveStreams', initialStream.id, 'comments'),
        orderBy('createdAt', 'asc'),
        limit(80),
      ),
      (snap) => setCloudComments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as LiveComment)),
      () => {},
    );
    const unsubViewers = onSnapshot(
      query(collection(db, 'liveStreams', initialStream.id, 'viewers'), limit(50)),
      (snap) => setViewers(snap.docs.map((d) => d.data() as LiveViewer)),
      () => {},
    );

    return () => {
      unsubDoc();
      unsubComments();
      unsubViewers();
    };
  }, [initialStream.id]);

  const comments = workspaceComments ?? cloudComments;

  // Host WebRTC broadcast logic
  useEffect(() => {
    if (!isHost) return;
    let cancelled = false;
    const hostPcs = new Map<string, RTCPeerConnection>();
    const candUnsubs = new Map<string, () => void>();
    const handledOffers = new Set<string>();
    const appliedIce = new Set<string>();
    let unsubPeers: (() => void) | null = null;

    const startHostBroadcast = async () => {
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        if (cancelled) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = media;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = media;
        }
        setCamEnabled(media.getVideoTracks().some((t) => t.enabled));
        setMicEnabled(media.getAudioTracks().some((t) => t.enabled));
      } catch {
        setMediaWarning(
          'Camera or microphone permission unavailable — live chat and audio-optional room remain open.',
        );
        setCamEnabled(false);
        setMicEnabled(false);
        if (auth.currentUser?.emailVerified) {
          void updateLiveStreamHostState(initialStream.id, { hasVideo: false, hasAudio: false });
        }
      }

      if (!auth.currentUser?.emailVerified) return;

      unsubPeers = onSnapshot(
        collection(db, 'liveStreams', initialStream.id, 'peers'),
        (snap) => {
          snap.docs.forEach(async (peerDoc) => {
            const peer = peerDoc.data() as LivePeer;
            if (!peer.offerSdp || peer.status !== 'offering' || handledOffers.has(peer.viewerUid)) {
              return;
            }
            handledOffers.add(peer.viewerUid);

            const oldPc = hostPcs.get(peer.viewerUid);
            if (oldPc) oldPc.close();
            candUnsubs.get(peer.viewerUid)?.();

            const pc = new RTCPeerConnection(RTC_CONFIG);
            hostPcs.set(peer.viewerUid, pc);

            if (localStreamRef.current) {
              localStreamRef.current
                .getTracks()
                .forEach((track) => pc.addTrack(track, localStreamRef.current!));
            }

            pc.onicecandidate = (e) => {
              if (e.candidate) {
                void sendLivePeerIce(
                  initialStream.id,
                  peer.viewerUid,
                  currentUser.uid,
                  e.candidate.toJSON(),
                );
              }
            };

            try {
              await pc.setRemoteDescription(JSON.parse(peer.offerSdp) as RTCSessionDescriptionInit);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await answerLivePeerOffer(initialStream.id, peer.viewerUid, JSON.stringify(answer));

              const candUnsub = onSnapshot(
                collection(db, 'liveStreams', initialStream.id, 'peers', peer.viewerUid, 'candidates'),
                (cSnap) => {
                  cSnap.docs.forEach((cDoc) => {
                    if (appliedIce.has(cDoc.id)) return;
                    const data = cDoc.data();
                    if (data.senderUid === currentUser.uid) return;
                    appliedIce.add(cDoc.id);
                    void pc.addIceCandidate({
                      candidate: data.candidate,
                      sdpMid: data.sdpMid,
                      sdpMLineIndex: data.sdpMLineIndex,
                    });
                  });
                },
                () => {},
              );
              candUnsubs.set(peer.viewerUid, candUnsub);
            } catch {
              // Ignore single viewer signaling errors
            }
          });
        },
        () => {},
      );
    };

    void startHostBroadcast();

    return () => {
      cancelled = true;
      unsubPeers?.();
      candUnsubs.forEach((fn) => fn());
      hostPcs.forEach((pc) => pc.close());
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    };
  }, [isHost, initialStream.id, currentUser.uid]);

  // Viewer WebRTC receive logic
  useEffect(() => {
    if (isHost || !auth.currentUser?.emailVerified) return;
    let cancelled = false;
    void joinLiveStreamViewer(initialStream.id, currentUser);

    const pc = new RTCPeerConnection(RTC_CONFIG);
    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' });

    pc.ontrack = (event) => {
      if (remoteVideoRef.current && event.streams[0]) {
        remoteVideoRef.current.srcObject = event.streams[0];
        setRemoteConnected(true);
      }
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        void sendLivePeerIce(
          initialStream.id,
          currentUser.uid,
          currentUser.uid,
          e.candidate.toJSON(),
        );
      }
    };

    let answerApplied = false;
    const appliedIce = new Set<string>();
    let unsubPeerDoc: (() => void) | null = null;
    let unsubCands: (() => void) | null = null;

    const connectToHost = async () => {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (cancelled) return;
        await upsertLivePeerOffer(
          initialStream.id,
          currentUser.uid,
          initialStream.hostUid,
          JSON.stringify(offer),
        );

        unsubPeerDoc = onSnapshot(
          doc(db, 'liveStreams', initialStream.id, 'peers', currentUser.uid),
          async (snap) => {
            if (!snap.exists() || answerApplied) return;
            const data = snap.data() as LivePeer;
            if (data.answerSdp) {
              answerApplied = true;
              try {
                await pc.setRemoteDescription(
                  JSON.parse(data.answerSdp) as RTCSessionDescriptionInit,
                );
              } catch {
                // Ignore duplicate setRemoteDescription
              }
            }
          },
          () => {},
        );

        unsubCands = onSnapshot(
          collection(db, 'liveStreams', initialStream.id, 'peers', currentUser.uid, 'candidates'),
          (snap) => {
            snap.docs.forEach((cDoc) => {
              if (appliedIce.has(cDoc.id)) return;
              const data = cDoc.data();
              if (data.senderUid === currentUser.uid) return;
              appliedIce.add(cDoc.id);
              void pc.addIceCandidate({
                candidate: data.candidate,
                sdpMid: data.sdpMid,
                sdpMLineIndex: data.sdpMLineIndex,
              });
            });
          },
          () => {},
        );
      } catch {
        // Fallback smoothly
      }
    };

    void connectToHost();

    return () => {
      cancelled = true;
      unsubPeerDoc?.();
      unsubCands?.();
      pc.close();
      void leaveLiveStreamViewer(initialStream.id, currentUser.uid);
    };
  }, [isHost, initialStream.id, initialStream.hostUid, currentUser]);

  const toggleHostCamera = () => {
    const tracks = localStreamRef.current?.getVideoTracks() || [];
    const next = !camEnabled;
    tracks.forEach((t) => {
      t.enabled = next;
    });
    setCamEnabled(next);
    if (auth.currentUser?.emailVerified) {
      void updateLiveStreamHostState(initialStream.id, { hasVideo: next });
    }
  };

  const toggleHostMic = () => {
    const tracks = localStreamRef.current?.getAudioTracks() || [];
    const next = !micEnabled;
    tracks.forEach((t) => {
      t.enabled = next;
    });
    setMicEnabled(next);
    if (auth.currentUser?.emailVerified) {
      void updateLiveStreamHostState(initialStream.id, { hasAudio: next });
    }
  };

  const handleEndBroadcast = async () => {
    if (onEndLiveStream) {
      await onEndLiveStream(initialStream.id);
    } else if (auth.currentUser?.emailVerified) {
      await endLiveStream(initialStream.id);
    }
    onLeaveRoom();
  };

  const handleSendComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || streamDoc.status !== 'live') return;
    const text = commentText.trim();
    setCommentText('');
    if (onSendLiveComment) {
      await onSendLiveComment(initialStream.id, text);
    } else if (auth.currentUser?.emailVerified) {
      await sendLiveComment(initialStream.id, currentUser, text, false);
    }
  };

  return (
    <div className="flex-1 h-full bg-slate-950 text-white flex flex-col lg:flex-row overflow-hidden pb-16 md:pb-0">
      {/* Main Broadcast Stage */}
      <div className="relative flex-1 bg-black flex items-center justify-center min-h-[340px]">
        {isHost ? (
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className={`w-full h-full object-cover ${camEnabled ? '' : 'opacity-20'}`}
          />
        ) : (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={`w-full h-full object-cover ${remoteConnected && streamDoc.hasVideo ? '' : 'opacity-20'}`}
          />
        )}

        {/* Fallback Poster when camera off or audio-only */}
        {((isHost && !camEnabled) || (!isHost && (!remoteConnected || !streamDoc.hasVideo))) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 pointer-events-none">
            <Avatar src={streamDoc.hostPhoto} name={streamDoc.hostName} size="xl" />
            <p className="text-base font-semibold mt-3">{streamDoc.title}</p>
            <p className="text-xs text-slate-300 mt-1">
              {streamDoc.status === 'ended'
                ? 'This live broadcast has ended.'
                : isHost
                  ? mediaWarning || 'Broadcasting audio/chat room'
                  : 'Connecting to live stream...'}
            </p>
          </div>
        )}

        {/* Top Live Overlay Bar */}
        <div className="absolute top-0 inset-x-0 p-4 flex items-center justify-between gap-3 bg-gradient-to-b from-black/80 to-transparent">
          <button
            type="button"
            onClick={() => onOpenProfile(streamDoc.hostUid)}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
            <Avatar src={streamDoc.hostPhoto} name={streamDoc.hostName} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold truncate">@{streamDoc.hostUsername}</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wide ${
                    streamDoc.status === 'live' ? 'bg-rose-600 text-white' : 'bg-slate-700 text-slate-200'
                  }`}
                >
                  {streamDoc.status === 'live' ? 'LIVE' : 'ENDED'}
                </span>
              </div>
              <p className="text-[11px] text-white/75 truncate">{streamDoc.title}</p>
            </div>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-md text-xs font-medium inline-flex items-center gap-1.5 tabular-nums">
              <Eye className="w-3.5 h-3.5" />
              <span>{streamDoc.viewerCount}</span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-md text-xs font-medium inline-flex items-center gap-1 text-rose-300 tabular-nums">
              <Heart className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />
              <span>{streamDoc.likesCount}</span>
            </span>
            {isHost ? (
              <button
                type="button"
                onClick={() => void handleEndBroadcast()}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <PowerOff className="w-3.5 h-3.5" />
                <span>End Live</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onLeaveRoom}
                className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium"
              >
                Leave
              </button>
            )}
          </div>
        </div>

        {/* Host Media Toggles */}
        {isHost && streamDoc.status === 'live' && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3">
            <button
              type="button"
              onClick={toggleHostMic}
              className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border transition-colors ${
                micEnabled
                  ? 'bg-white/15 border-white/25 text-white'
                  : 'bg-rose-600 border-rose-500 text-white'
              }`}
              title={micEnabled ? 'Mute mic' : 'Unmute mic'}
            >
              {micEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={toggleHostCamera}
              className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border transition-colors ${
                camEnabled
                  ? 'bg-white/15 border-white/25 text-white'
                  : 'bg-rose-600 border-rose-500 text-white'
              }`}
              title={camEnabled ? 'Turn off camera' : 'Turn on camera'}
            >
              {camEnabled ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
            </button>
          </div>
        )}
      </div>

      {/* Right Live Chat & Viewers Panel */}
      <aside className="w-full lg:w-[360px] h-[42vh] lg:h-full bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-800 flex flex-col">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="text-xs font-semibold text-slate-200">Live Chat</div>
          <div className="text-[11px] text-slate-400 inline-flex items-center gap-1 tabular-nums">
            <Users className="w-3.5 h-3.5" />
            <span>{viewers.length} watching</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {comments.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-8">
              Say hello in the live chat!
            </p>
          ) : (
            comments.map((c) => (
              <div key={c.id} className="flex items-start gap-2 text-xs">
                <Avatar src={c.authorPhoto} name={c.authorName} size="xs" />
                <div className="min-w-0">
                  <span className="font-semibold text-teal-300 mr-1.5">
                    @{c.authorUsername}
                  </span>
                  <span className="text-slate-200 break-words">{c.text}</span>
                </div>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={handleSendComment}
          className="p-3 border-t border-slate-800 flex items-center gap-2"
        >
          <input
            type="text"
            disabled={streamDoc.status !== 'live'}
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder={streamDoc.status === 'live' ? 'Comment live...' : 'Broadcast ended'}
            maxLength={400}
            className="flex-1 h-9 px-3 rounded-xl bg-slate-800 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          />
          <button
            type="button"
            disabled={streamDoc.status !== 'live'}
            onClick={() => {
              if (onSendLiveHeart) {
                void onSendLiveHeart(initialStream.id);
              } else if (auth.currentUser?.emailVerified) {
                void sendLiveHeartReaction(initialStream.id);
              }
            }}
            className="w-9 h-9 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 text-rose-400 flex items-center justify-center shrink-0"
            title="Send heart"
          >
            <Heart className="w-4 h-4 fill-rose-500 text-rose-500" />
          </button>
          <button
            type="submit"
            disabled={!commentText.trim() || streamDoc.status !== 'live'}
            className="w-9 h-9 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-45 text-white flex items-center justify-center shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </aside>
    </div>
  );
}

export function LiveView({
  liveStreams,
  activeStream,
  currentUser,
  workspaceCommentsByStream,
  onSendLiveComment,
  onSendLiveHeart,
  onEndLiveStream,
  onSelectStream,
  onOpenCreateLive,
  onOpenProfile,
}: LiveViewProps) {
  if (activeStream) {
    return (
      <LiveRoom
        stream={activeStream}
        currentUser={currentUser}
        workspaceComments={workspaceCommentsByStream?.[activeStream.id]}
        onSendLiveComment={onSendLiveComment}
        onSendLiveHeart={onSendLiveHeart}
        onEndLiveStream={onEndLiveStream}
        onLeaveRoom={() => onSelectStream(null)}
        onOpenProfile={onOpenProfile}
      />
    );
  }

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 pb-24 md:pb-10">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Live Broadcasts
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Join live real-time video streams or start broadcasting to your followers.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCreateLive}
            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Radio className="w-4 h-4" />
            <span>Go Live Now</span>
          </button>
        </div>

        {liveStreams.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <Radio className="w-6 h-6" />
            </div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              No active broadcasts right now
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
              Start a live camera & microphone session to stream in real time with live chat comments and heart reactions.
            </p>
            <button
              type="button"
              onClick={onOpenCreateLive}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-2"
            >
              <Radio className="w-4 h-4" />
              <span>Start Live Stream</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {liveStreams.map((stream) => (
              <button
                key={stream.id}
                type="button"
                onClick={() => onSelectStream(stream)}
                className="group rounded-2xl bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden text-left shadow-xs hover:shadow-md transition-all"
              >
                <div className="relative aspect-[4/5] bg-gradient-to-br from-slate-800 via-slate-900 to-black p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold tracking-wide">
                      LIVE
                    </span>
                    <span className="px-2 py-0.5 rounded bg-black/55 text-white text-[11px] inline-flex items-center gap-1 tabular-nums">
                      <Eye className="w-3 h-3" />
                      {stream.viewerCount}
                    </span>
                  </div>

                  <div className="flex flex-col items-center text-center my-auto">
                    <Avatar src={stream.hostPhoto} name={stream.hostName} size="lg" />
                    <p className="text-sm font-semibold text-white mt-3 line-clamp-2">
                      {stream.title}
                    </p>
                    <p className="text-xs text-slate-300 mt-1">{stream.topic}</p>
                  </div>

                  <div className="flex items-center justify-between text-xs text-white/85 pt-2 border-t border-white/10">
                    <span className="font-medium truncate">@{stream.hostUsername}</span>
                    <span className="inline-flex items-center gap-1 text-rose-300 tabular-nums">
                      <Heart className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />
                      {stream.likesCount}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
