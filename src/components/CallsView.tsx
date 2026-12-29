import { ArrowDownLeft, ArrowUpRight, Phone, PhoneMissed, Video } from 'lucide-react';
import type { CallSession, PublicProfile } from '../types';
import { formatDuration, formatTimestamp } from '../utils/helpers';
import { Avatar } from './Avatar';

interface CallsViewProps {
  calls: CallSession[];
  currentUser: PublicProfile;
  profilesByUid: Record<string, PublicProfile>;
  onStartCall: (peer: PublicProfile, callType: 'audio' | 'video') => void;
}

export function CallsView({
  calls,
  currentUser,
  profilesByUid,
  onStartCall,
}: CallsViewProps) {
  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 p-5 sm:p-8 pb-24 md:pb-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Call History
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Recent one-to-one voice and video calls.
          </p>
        </div>

        {calls.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-2">
            <p className="text-base font-medium text-slate-800 dark:text-slate-200">
              No calls recorded yet
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Start a voice or video call from any direct conversation or the People directory.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {calls.map((call) => {
              const isOutgoing = call.callerUid === currentUser.uid;
              const peerUid = isOutgoing ? call.calleeUid : call.callerUid;
              const peerName = isOutgoing ? call.calleeName : call.callerName;
              const peerPhoto = isOutgoing ? call.calleePhoto : call.callerPhoto;
              const peerProfile = profilesByUid[peerUid];
              const isMissed = call.status === 'missed' || call.status === 'rejected';

              return (
                <div
                  key={call.id}
                  className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={peerPhoto} name={peerName} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {peerName}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {isMissed ? (
                          <PhoneMissed className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        ) : isOutgoing ? (
                          <ArrowUpRight className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                        ) : (
                          <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        )}
                        <span className={isMissed ? 'text-rose-600 dark:text-rose-400' : ''}>
                          {isOutgoing ? 'Outgoing' : 'Incoming'} {call.callType}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {call.durationSec > 0
                            ? formatDuration(call.durationSec)
                            : call.status}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatTimestamp(call.startedAt)}</span>
                      </div>
                    </div>
                  </div>

                  {peerProfile && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onStartCall(peerProfile, 'audio')}
                        title="Call back (voice)"
                        className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartCall(peerProfile, 'video')}
                        title="Call back (video)"
                        className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
