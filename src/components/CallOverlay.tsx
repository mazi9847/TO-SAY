import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  sendCallIceCandidate,
  updateCallSession,
} from '../services/chatService';
import type { CallSession } from '../types';
import { formatDuration, startRingtoneLoop } from '../utils/helpers';
import { Avatar } from './Avatar';

interface CallOverlayProps {
  activeCall: CallSession;
  currentUid: string;
  initialPc?: RTCPeerConnection | null;
  initialStream?: MediaStream | null;
  onWorkspaceUpdateCall?: (
    callId: string,
    updates: { status?: string; answerSdp?: string; durationSec?: number },
  ) => Promise<void>;
  onCloseCall: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function CallOverlay({
  activeCall,
  currentUid,
  initialPc = null,
  initialStream = null,
  onWorkspaceUpdateCall,
  onCloseCall,
}: CallOverlayProps) {
  const isCaller = activeCall.callerUid === currentUid;
  const peerName = isCaller ? activeCall.calleeName : activeCall.callerName;
  const peerPhoto = isCaller ? activeCall.calleePhoto : activeCall.callerPhoto;

  const [callData, setCallData] = useState<CallSession>(activeCall);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(activeCall.callType === 'audio');
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [mediaError, setMediaError] = useState('');

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(initialPc);
  const localStreamRef = useRef<MediaStream | null>(initialStream);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const seenCandidatesRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef<number>(0);

  // Sync live call document in Cloud Mode
  useEffect(() => {
    if (!auth.currentUser?.emailVerified) return;
    const unsub = onSnapshot(doc(db, 'calls', activeCall.id), (snap) => {
      if (!snap.exists()) return;
      const updated = { id: snap.id, ...snap.data() } as CallSession;
      setCallData(updated);
      if (updated.status === 'ended' || updated.status === 'rejected' || updated.status === 'missed') {
        cleanupMedia();
        window.setTimeout(onCloseCall, 600);
      }
    });
    return unsub;
  }, [activeCall.id]);

  // Ringtone while ringing
  useEffect(() => {
    if (callData.status !== 'ringing') return;
    const stopRing = startRingtoneLoop();
    return stopRing;
  }, [callData.status]);

  // Call duration timer when accepted
  useEffect(() => {
    if (callData.status !== 'accepted') return;
    timerRef.current = window.setInterval(() => {
      elapsedRef.current += 1;
      setElapsedSec(elapsedRef.current);
    }, 1000);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [callData.status]);

  const cleanupMedia = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    localStreamRef.current = null;
    pcRef.current = null;
  };

  useEffect(() => {
    return () => cleanupMedia();
  }, []);

  const setupPeerConnection = async () => {
    if (pcRef.current) {
      const pc = pcRef.current;
      if (!remoteStreamRef.current) {
        const remoteStream = new MediaStream();
        remoteStreamRef.current = remoteStream;
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
        if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream;
        pc.ontrack = (event) => {
          event.streams[0]?.getTracks().forEach((track) => remoteStream.addTrack(track));
        };
      }
      if (localStreamRef.current && localVideoRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      pc.onicecandidate = (event) => {
        if (event.candidate && auth.currentUser?.emailVerified) {
          void sendCallIceCandidate(activeCall.id, currentUid, event.candidate.toJSON());
        }
      };
      return pc;
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;

    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream;

    pc.ontrack = (event) => {
      event.streams[0]?.getTracks().forEach((track) => {
        remoteStream.addTrack(track);
      });
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && auth.currentUser?.emailVerified) {
        void sendCallIceCandidate(activeCall.id, currentUid, event.candidate.toJSON());
      }
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: activeCall.callType === 'video',
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    } catch {
      setMediaError('Camera or microphone access unavailable. Audio/video stream limited.');
    }

    return pc;
  };

  // Caller initializes offer once
  useEffect(() => {
    if (!isCaller || activeCall.offerSdp) return;
    let cancelled = false;

    const initCaller = async () => {
      const pc = await setupPeerConnection();
      if (cancelled) return;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      // Offer SDP was created after call doc in some flows, or updated before. Wait:
      // Note: firestore.rules restricts update to status, answerSdp, durationSec, updatedAt,
      // while offerSdp is set on create! So caller creates call AFTER createOffer in App.tsx.
    };
    void initCaller();
    return () => {
      cancelled = true;
    };
  }, [isCaller, activeCall.offerSdp]);

  // If caller already passed offerSdp on create, attach peer connection and listen for answer
  useEffect(() => {
    if (!isCaller || !activeCall.offerSdp) return;
    let unsubCandidates: (() => void) | null = null;
    let active = true;

    const connectCaller = async () => {
      const pc = await setupPeerConnection();
      if (!active) return;
      if (!pc.currentLocalDescription) {
        const offer = JSON.parse(activeCall.offerSdp) as RTCSessionDescriptionInit;
        await pc.setLocalDescription(offer);
      }

      if (!auth.currentUser?.emailVerified) return;

      unsubCandidates = onSnapshot(
        query(
          collection(db, 'calls', activeCall.id, 'candidates'),
          where('senderUid', '!=', currentUid),
        ),
        (snap) => {
          snap.docs.forEach((d) => {
            if (seenCandidatesRef.current.has(d.id)) return;
            seenCandidatesRef.current.add(d.id);
            const c = d.data() as {
              candidate: string;
              sdpMid: string;
              sdpMLineIndex: number;
            };
            void pc.addIceCandidate(
              new RTCIceCandidate({
                candidate: c.candidate,
                sdpMid: c.sdpMid || null,
                sdpMLineIndex: c.sdpMLineIndex,
              }),
            ).catch(() => {});
          });
        },
      );
    };

    void connectCaller();
    return () => {
      active = false;
      unsubCandidates?.();
    };
  }, [isCaller, activeCall.id, activeCall.offerSdp, currentUid]);

  // When callee submits answerSdp, caller sets remote description
  useEffect(() => {
    if (!isCaller || !callData.answerSdp || !pcRef.current) return;
    const pc = pcRef.current;
    if (!pc.currentRemoteDescription) {
      try {
        const answer = JSON.parse(callData.answerSdp) as RTCSessionDescriptionInit;
        void pc.setRemoteDescription(new RTCSessionDescription(answer)).catch(() => {});
      } catch {
        // Ignore malformed SDP
      }
    }
  }, [isCaller, callData.answerSdp]);

  const handleAcceptIncoming = async () => {
    const pc = await setupPeerConnection();
    if (callData.offerSdp) {
      const offer = JSON.parse(callData.offerSdp) as RTCSessionDescriptionInit;
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
    }
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    if (auth.currentUser?.emailVerified) {
      onSnapshot(
        query(
          collection(db, 'calls', activeCall.id, 'candidates'),
          where('senderUid', '!=', currentUid),
        ),
        (snap) => {
          snap.docs.forEach((d) => {
            if (seenCandidatesRef.current.has(d.id)) return;
            seenCandidatesRef.current.add(d.id);
            const c = d.data() as { candidate: string; sdpMid: string; sdpMLineIndex: number };
            void pc
              .addIceCandidate(
                new RTCIceCandidate({
                  candidate: c.candidate,
                  sdpMid: c.sdpMid || null,
                  sdpMLineIndex: c.sdpMLineIndex,
                }),
              )
              .catch(() => {});
          });
        },
      );

      await updateCallSession(activeCall.id, {
        status: 'accepted',
        answerSdp: JSON.stringify(answer),
      });
    } else if (onWorkspaceUpdateCall) {
      await onWorkspaceUpdateCall(activeCall.id, {
        status: 'accepted',
        answerSdp: JSON.stringify(answer),
      });
    }
  };

  const handleDecline = async () => {
    cleanupMedia();
    if (onWorkspaceUpdateCall) {
      await onWorkspaceUpdateCall(activeCall.id, { status: 'rejected', durationSec: 0 });
    } else if (auth.currentUser?.emailVerified) {
      await updateCallSession(activeCall.id, { status: 'rejected', durationSec: 0 });
    }
    onCloseCall();
  };

  const handleEndCall = async () => {
    cleanupMedia();
    const nextStatus = callData.status === 'ringing' && isCaller ? 'missed' : 'ended';
    if (onWorkspaceUpdateCall) {
      await onWorkspaceUpdateCall(activeCall.id, {
        status: nextStatus,
        durationSec: elapsedRef.current,
      });
    } else if (auth.currentUser?.emailVerified) {
      await updateCallSession(activeCall.id, {
        status: nextStatus,
        durationSec: elapsedRef.current,
      });
    }
    onCloseCall();
  };

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCamera = () => {
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleSpeaker = () => {
    const next = !speakerMuted;
    setSpeakerMuted(next);
    if (remoteVideoRef.current) remoteVideoRef.current.muted = next;
    if (remoteAudioRef.current) remoteAudioRef.current.muted = next;
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/92 backdrop-blur-xl flex items-center justify-center p-4">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <div className="relative w-full max-w-2xl rounded-3xl bg-slate-900 border border-white/10 shadow-2xl overflow-hidden flex flex-col min-h-[460px] max-h-[88vh]">
        {/* Remote Video Viewport */}
        {activeCall.callType === 'video' && callData.status === 'accepted' ? (
          <div className="relative flex-1 bg-black min-h-[340px]">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-4 right-4 w-32 sm:w-40 aspect-video rounded-xl object-cover bg-slate-800 border border-white/20 shadow-lg"
            />
            <div className="absolute top-4 left-4 px-3 py-1.5 rounded-full bg-black/50 backdrop-blur-md text-white text-xs font-medium flex items-center gap-2">
              <span>{peerName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatDuration(elapsedSec)}</span>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-5 bg-gradient-to-b from-slate-900 to-slate-950">
            <Avatar src={peerPhoto} name={peerName} size="xl" />
            <div>
              <h2 className="text-xl font-semibold text-white">{peerName}</h2>
              <p className="text-sm text-slate-400 mt-1">
                {callData.status === 'ringing'
                  ? isCaller
                    ? `Calling (${activeCall.callType})...`
                    : `Incoming ${activeCall.callType} call`
                  : callData.status === 'accepted'
                    ? formatDuration(elapsedSec)
                    : `Call ${callData.status}`}
              </p>
            </div>
            {mediaError && (
              <p className="text-xs text-amber-300 bg-amber-950/50 border border-amber-800/60 px-3 py-2 rounded-xl max-w-sm">
                {mediaError}
              </p>
            )}
          </div>
        )}

        {/* Controls Bar */}
        <div className="px-6 py-5 bg-slate-900/95 border-t border-white/10 flex items-center justify-center gap-4">
          {!isCaller && callData.status === 'ringing' ? (
            <>
              <button
                type="button"
                onClick={handleDecline}
                className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-lg transition-colors"
                title="Decline call"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={() => void handleAcceptIncoming()}
                className="w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow-lg transition-colors"
                title="Accept call"
              >
                <Phone className="w-6 h-6" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleMic}
                title={micMuted ? 'Unmute microphone' : 'Mute microphone'}
                className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                  micMuted
                    ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              {activeCall.callType === 'video' && (
                <button
                  type="button"
                  onClick={toggleCamera}
                  title={camOff ? 'Turn camera on' : 'Turn camera off'}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                    camOff
                      ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                </button>
              )}

              <button
                type="button"
                onClick={toggleSpeaker}
                title={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                  speakerMuted
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                {speakerMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>

              <button
                type="button"
                onClick={() => void handleEndCall()}
                title="End call"
                className="w-14 h-12 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-lg transition-colors"
              >
                <PhoneOff className="w-5 h-5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
