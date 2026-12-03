import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  PhoneCall,
  PhoneOff,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useRealtime } from '../contexts/RealtimeContext';
import { useToast } from '../contexts/ToastContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { apiUrl, assetUrl } from '../lib/runtimeConfig';
import { MotionAvatar, MotionButton, MotionCard } from '../components/MotionPrimitives';
import { UserPublicProfile } from '../types/studymate';

type CallStatus = 'idle' | 'calling' | 'connecting' | 'connected' | 'failed';

export function CallsPage() {
  const { t } = useTranslation();
  const { firebaseUser, profile, getIdToken } = useAuth();
  const { sendWs, subscribeWs, incomingCall, clearIncomingCall, wsConnected, onlineUids } = useRealtime();
  const { showToast } = useToast();

  const [peers, setPeers] = useState<UserPublicProfile[]>([]);
  const [activePeer, setActivePeer] = useState<{ uid: string; name: string } | null>(null);
  const [callState, setCallState] = useState<CallStatus>('idle');
  const [iceStatus, setIceStatus] = useState<string>('new');
  const [callDurationSec, setCallDurationSec] = useState(0);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [screenOn, setScreenOn] = useState(false);
  const [micPermission, setMicPermission] = useState<'granted' | 'denied' | 'prompt'>('prompt');
  const [camPermission, setCamPermission] = useState<'granted' | 'denied' | 'prompt'>('prompt');
  const [error, setError] = useState('');

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const camOnRef = useRef(camOn);
  const activePeerRef = useRef(activePeer);
  const iceRef = useRef<RTCConfiguration>({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });

  camOnRef.current = camOn;
  activePeerRef.current = activePeer;

  useEffect(() => {
    (async () => {
      const token = await getIdToken();
      if (!token) return;
      try {
        const res = await fetch(apiUrl('/api/webrtc/ice-servers'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { iceServers: RTCIceServer[] };
          iceRef.current = { iceServers: data.iceServers };
        }
      } catch {
        // fallback STUN already configured
      }
    })();

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((res) => setMicPermission(res.state as 'granted' | 'denied' | 'prompt'))
        .catch(() => {});
      navigator.permissions
        .query({ name: 'camera' as PermissionName })
        .then((res) => setCamPermission(res.state as 'granted' | 'denied' | 'prompt'))
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (callState !== 'connected') {
      setCallDurationSec(0);
      return;
    }
    const id = window.setInterval(() => setCallDurationSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [callState]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = onSnapshot(
      query(collection(db, 'users'), where('hideFromLeaderboard', '==', false)),
      (snap) => {
        setPeers(
          snap.docs
            .map((d) => d.data() as UserPublicProfile)
            .filter((u) => u.uid !== firebaseUser.uid)
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );
    return () => unsub();
  }, [firebaseUser?.uid]);

  const startLocalMedia = async (video: boolean, screen = false) => {
    localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    const stream = screen
      ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
      : await navigator.mediaDevices.getUserMedia({ audio: true, video });
    setMicPermission('granted');
    if (video || screen) setCamPermission('granted');
    localStreamRef.current = stream;
    if (localVideoRef.current) localVideoRef.current.srcObject = stream;
    return stream;
  };

  const flushPendingIce = async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription) return;
    while (pendingIceRef.current.length > 0) {
      const candidate = pendingIceRef.current.shift();
      if (candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      }
    }
  };

  const setupPeerConnection = (targetUid: string, stream: MediaStream) => {
    pcRef.current?.close();
    pendingIceRef.current = [];
    const pc = new RTCPeerConnection(iceRef.current);
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        sendWs({ type: 'rtc:ice-candidate', targetUid, candidate: e.candidate });
      }
    };

    pc.ontrack = (e) => {
      if (remoteVideoRef.current && e.streams[0]) {
        remoteVideoRef.current.srcObject = e.streams[0];
      }
    };

    pc.oniceconnectionstatechange = () => {
      setIceStatus(pc.iceConnectionState);
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === 'connected') {
        setCallState('connected');
      } else if (state === 'connecting') {
        setCallState('connecting');
      } else if (state === 'failed') {
        setCallState('failed');
        setError(t('calls.statusFailed'));
      } else if (state === 'closed') {
        setCallState('idle');
      }
    };

    pcRef.current = pc;
    return pc;
  };

  useEffect(() => {
    return subscribeWs(async (msg) => {
      if (msg.type === 'call:accept' && typeof msg.fromUid === 'string') {
        setCallState('connecting');
        if (localStreamRef.current) {
          const pc = setupPeerConnection(msg.fromUid, localStreamRef.current);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendWs({ type: 'rtc:offer', targetUid: msg.fromUid, sdp: offer });
        }
      } else if (msg.type === 'call:decline' || msg.type === 'call:end') {
        endCall(false);
      } else if (msg.type === 'rtc:offer' && typeof msg.fromUid === 'string') {
        const stream = localStreamRef.current || (await startLocalMedia(camOnRef.current));
        const pc = setupPeerConnection(msg.fromUid, stream);
        setCallState('connecting');
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
        await flushPendingIce(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendWs({ type: 'rtc:answer', targetUid: msg.fromUid, sdp: answer });
      } else if (msg.type === 'rtc:answer' && pcRef.current) {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
        await flushPendingIce(pcRef.current);
      } else if (msg.type === 'rtc:ice-candidate' && msg.candidate) {
        const cand = msg.candidate as RTCIceCandidateInit;
        if (pcRef.current && pcRef.current.remoteDescription) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        } else {
          pendingIceRef.current.push(cand);
        }
      }
    });
  }, []);

  const initiateCall = async (peer: UserPublicProfile, video: boolean) => {
    setError('');
    try {
      setCamOn(video);
      setMicOn(true);
      await startLocalMedia(video);
      setActivePeer({ uid: peer.uid, name: peer.username });
      setCallState('calling');
      sendWs({
        type: 'call:invite',
        targetUid: peer.uid,
        callType: video ? 'video' : 'audio',
      });
    } catch (err) {
      setMicPermission('denied');
      setError(err instanceof Error ? err.message : t('roomWorkspace.mediaError'));
    }
  };

  const acceptIncoming = async () => {
    if (!incomingCall) return;
    setError('');
    try {
      const useVideo = incomingCall.callType === 'video';
      setCamOn(useVideo);
      await startLocalMedia(useVideo);
      setActivePeer({ uid: incomingCall.fromUid, name: incomingCall.fromName });
      sendWs({ type: 'call:accept', targetUid: incomingCall.fromUid });
      clearIncomingCall();
      setCallState('connecting');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('roomWorkspace.mediaError'));
    }
  };

  const endCall = (notifyPeer = true) => {
    if (notifyPeer && activePeerRef.current) {
      sendWs({ type: 'call:end', targetUid: activePeerRef.current.uid });
    }
    pcRef.current?.close();
    pcRef.current = null;
    pendingIceRef.current = [];
    localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    localStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    setActivePeer(null);
    setCallState('idle');
    setIceStatus('new');
    setScreenOn(false);
  };

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    localStreamRef.current?.getAudioTracks().forEach((tr) => {
      tr.enabled = next;
    });
  };

  const toggleCam = () => {
    const next = !camOn;
    setCamOn(next);
    localStreamRef.current?.getVideoTracks().forEach((tr) => {
      tr.enabled = next;
    });
  };

  const toggleScreenShare = async () => {
    if (!activePeer) return;
    try {
      const next = !screenOn;
      const stream = await startLocalMedia(camOn, next);
      setScreenOn(next);

      const pc = pcRef.current;
      if (pc) {
        const videoTrack = stream.getVideoTracks()[0];
        const audioTrack = stream.getAudioTracks()[0];
        const senders = pc.getSenders();
        const videoSender = senders.find((s) => s.track?.kind === 'video');
        const audioSender = senders.find((s) => s.track?.kind === 'audio');
        if (videoSender && videoTrack) await videoSender.replaceTrack(videoTrack);
        else if (videoTrack) pc.addTrack(videoTrack, stream);
        if (audioSender && audioTrack) await audioSender.replaceTrack(audioTrack);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('roomWorkspace.mediaError'));
    }
  };

  const testMediaDevices = async () => {
    setError('');
    try {
      const stream = await startLocalMedia(true, false);
      stream.getTracks().forEach((tr) => tr.stop());
      localStreamRef.current = null;
      if (localVideoRef.current) localVideoRef.current.srcObject = null;
      showToast(`${t('calls.micPermLabel')}: ${t('calls.permGranted')}`, 'success');
    } catch {
      setMicPermission('denied');
      setCamPermission('denied');
      setError(t('roomWorkspace.mediaError'));
    }
  };

  const formattedDuration = `${String(Math.floor(callDurationSec / 60)).padStart(2, '0')}:${String(callDurationSec % 60).padStart(2, '0')}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{t('calls.title')}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('calls.subtitle')}</p>
        </div>
        <MotionButton
          onClick={testMediaDevices}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl sm-glass-card hover:border-[#725CFF]/40"
        >
          <Activity className="w-4 h-4 text-[#23C6B7]" />
          <span>{t('calls.testMediaBtn')}</span>
        </MotionButton>
      </div>

      {incomingCall && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 rounded-2xl bg-[#725CFF]/10 border border-[#725CFF]/30 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <PhoneCall className="w-5 h-5 text-[#725CFF] animate-bounce" />
            <div className="text-sm font-semibold">
              {t('calls.statusRinging', { type: incomingCall.callType, name: incomingCall.fromName })}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={acceptIncoming}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#2ECC91] text-white hover:opacity-90"
            >
              {t('calls.acceptCall')}
            </button>
            <button
              onClick={() => {
                sendWs({ type: 'call:decline', targetUid: incomingCall.fromUid });
                clearIncomingCall();
              }}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#FF647C] text-white hover:opacity-90"
            >
              {t('calls.declineCall')}
            </button>
          </div>
        </motion.div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-[#FF647C]/10 text-xs text-[#FF647C] border border-[#FF647C]/30 font-medium">
          {error}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Call Stage */}
        <MotionCard className="lg:col-span-8 p-5 rounded-2xl sm-glass-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span
              className={`px-3 py-1 rounded-full font-semibold font-mono ${
                callState === 'connected'
                  ? 'bg-[#2ECC91]/15 text-[#2ECC91]'
                  : callState === 'failed'
                  ? 'bg-[#FF647C]/15 text-[#FF647C]'
                  : callState === 'calling' || callState === 'connecting'
                  ? 'bg-[#FFB547]/15 text-[#FFB547]'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {callState === 'connected'
                ? t('calls.statusConnected', { duration: formattedDuration })
                : callState === 'calling'
                ? t('calls.statusCalling', { name: activePeer?.name || '' })
                : callState === 'connecting'
                ? t('calls.statusConnecting')
                : callState === 'failed'
                ? t('calls.statusFailed')
                : t('calls.statusIdle')}
            </span>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="aspect-video rounded-2xl bg-[#101322] overflow-hidden relative flex items-center justify-center">
              <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
              <div className="absolute bottom-2 start-2 px-2.5 py-0.5 rounded-lg bg-slate-900/80 text-white text-xs">
                {profile?.username || t('calls.youLabel')}
              </div>
            </div>
            <div className="aspect-video rounded-2xl bg-[#101322] overflow-hidden relative flex items-center justify-center">
              <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
              {callState !== 'connected' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 text-xs gap-2 p-4 text-center">
                  <div className={`w-12 h-12 rounded-full bg-[#725CFF]/20 flex items-center justify-center ${callState !== 'idle' ? 'animate-speaking-ring' : ''}`}>
                    <Users className="w-6 h-6 text-[#725CFF]" />
                  </div>
                  <span>
                    {callState === 'calling'
                      ? t('calls.statusCalling', { name: activePeer?.name || '' })
                      : callState === 'connecting'
                      ? t('calls.statusConnecting')
                      : t('calls.selectFriend')}
                  </span>
                </div>
              )}
              {activePeer && (
                <div className="absolute bottom-2 start-2 px-2.5 py-0.5 rounded-lg bg-slate-900/80 text-white text-xs">
                  {activePeer.name}
                </div>
              )}
            </div>
          </div>

          {callState !== 'idle' && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                onClick={toggleMic}
                className={`p-3 rounded-full border transition-colors ${
                  micOn ? 'border-slate-200 dark:border-slate-700' : 'bg-[#FF647C] text-white border-[#FF647C]'
                }`}
                aria-label={micOn ? t('calls.muteMic') : t('calls.unmuteMic')}
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              </button>
              <button
                onClick={toggleCam}
                className={`p-3 rounded-full border transition-colors ${
                  camOn ? 'border-slate-200 dark:border-slate-700' : 'bg-[#FF647C] text-white border-[#FF647C]'
                }`}
                aria-label={camOn ? t('calls.camOff') : t('calls.camOn')}
              >
                {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              </button>
              <button
                onClick={toggleScreenShare}
                className={`p-3 rounded-full border transition-colors ${
                  screenOn ? 'bg-[#725CFF] text-white border-[#725CFF]' : 'border-slate-200 dark:border-slate-700'
                }`}
                aria-label={screenOn ? t('calls.stopShare') : t('calls.shareScreen')}
              >
                <MonitorUp className="w-4 h-4" />
              </button>
              <button
                onClick={() => endCall(true)}
                className="px-4 py-2.5 rounded-full bg-[#FF647C] text-white hover:opacity-90 inline-flex items-center gap-2 text-xs font-semibold"
              >
                <PhoneOff className="w-4 h-4" />
                <span>{t('calls.endCall')}</span>
              </button>
            </div>
          )}

          {/* Device & Network Diagnostics */}
          <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700/60 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="p-2.5 rounded-xl bg-white/40 dark:bg-slate-900/45 border border-slate-200/50 dark:border-slate-700/40">
              <div className="text-slate-400">{t('calls.micPermLabel')}</div>
              <div className="font-semibold mt-0.5">
                {micPermission === 'granted' ? t('calls.permGranted') : micPermission === 'denied' ? t('calls.permDenied') : t('calls.permPrompt')}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-white/40 dark:bg-slate-900/45 border border-slate-200/50 dark:border-slate-700/40">
              <div className="text-slate-400">{t('calls.camPermLabel')}</div>
              <div className="font-semibold mt-0.5">
                {camPermission === 'granted' ? t('calls.permGranted') : camPermission === 'denied' ? t('calls.permDenied') : t('calls.permPrompt')}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-white/40 dark:bg-slate-900/45 border border-slate-200/50 dark:border-slate-700/40">
              <div className="text-slate-400">{t('calls.wsLabel')}</div>
              <div className={`font-semibold mt-0.5 ${wsConnected ? 'text-[#2ECC91]' : 'text-[#FFB547]'}`}>
                {wsConnected ? t('common.online') : t('common.reconnecting')}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-white/40 dark:bg-slate-900/45 border border-slate-200/50 dark:border-slate-700/40">
              <div className="text-slate-400">{t('calls.iceLabel')}</div>
              <div className="font-mono font-semibold mt-0.5">{iceStatus}</div>
            </div>
          </div>
        </MotionCard>

        {/* Peer Directory */}
        <MotionCard delay={0.05} className="lg:col-span-4 p-5 rounded-2xl sm-glass-card space-y-4">
          <h3 className="text-sm font-semibold">{t('calls.selectFriend')}</h3>
          {peers.length === 0 ? (
            <p className="text-xs text-slate-500">{t('calls.noFriends')}</p>
          ) : (
            <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
              {peers.map((p) => {
                const isOnline = onlineUids.has(p.uid) || p.onlineStatus === 'online' || p.onlineStatus === 'studying';
                return (
                  <div
                    key={p.uid}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200/70 dark:border-slate-700/60 bg-white/35 dark:bg-slate-900/35"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        <MotionAvatar
                          src={p.avatarUrl || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
                          alt={p.username}
                          highlight={isOnline}
                          className="w-8 h-8 rounded-full object-cover"
                        />
                        <span
                          className={`absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#161A30] ${
                            isOnline ? 'bg-[#2ECC91]' : 'bg-slate-400'
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{p.username}</div>
                        <div className="text-[11px] text-slate-500 truncate">{p.fieldOfStudy || p.country}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => initiateCall(p, false)}
                        title={t('calls.startAudioCall')}
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Phone className="w-3.5 h-3.5 text-[#23C6B7]" />
                      </button>
                      <button
                        onClick={() => initiateCall(p, true)}
                        title={t('calls.startVideoCall')}
                        className="p-2 rounded-lg bg-[#725CFF] text-white hover:bg-[#5e48eb]"
                      >
                        <Video className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </MotionCard>
      </div>
    </div>
  );
}
