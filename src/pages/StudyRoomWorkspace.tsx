import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Award,
  Check,
  Copy,
  Edit2,
  FileText,
  Link as LinkIcon,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Pause,
  Play,
  Plus,
  Reply,
  RotateCcw,
  Send,
  Settings2,
  Trash2,
  Trophy,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useRealtime } from '../contexts/RealtimeContext';
import { useThemeAndI18n } from '../contexts/ThemeAndI18nContext';
import { useToast } from '../contexts/ToastContext';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { apiUrl, assetUrl } from '../lib/runtimeConfig';
import { triggerCelebrationConfetti } from '../components/MotionPrimitives';
import {
  RoomMember,
  RoomMessage,
  RoomResource,
  RoomType,
  StudyRoom,
  UserPublicProfile,
} from '../types/studymate';

interface StudyRoomWorkspaceProps {
  roomId: string;
  onLeave: () => void;
}

interface FloatingReaction {
  id: string;
  emoji: string;
  username: string;
  xPercent: number;
}

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  const d = new Date(val as string | number);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

export function StudyRoomWorkspace({ roomId, onLeave }: StudyRoomWorkspaceProps) {
  const { t } = useTranslation();
  const { firebaseUser, profile, isVerified, getIdToken } = useAuth();
  const { sendWs, subscribeWs } = useRealtime();
  const { reducedMotion } = useThemeAndI18n();
  const { showToast, confirmDialog } = useToast();

  const [room, setRoom] = useState<StudyRoom | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [memberProfiles, setMemberProfiles] = useState<Record<string, UserPublicProfile>>({});
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [resources, setResources] = useState<RoomResource[]>([]);
  const [activeTab, setActiveTab] = useState<'chat' | 'resources' | 'leaderboard'>('chat');
  const [mobileChatOpen, setMobileChatOpen] = useState<boolean>(true);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Room Settings Modal (Host only)
  const [showEditRoom, setShowEditRoom] = useState(false);
  const [editName, setEditName] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editGoal, setEditGoal] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<'public' | 'private'>('public');
  const [editCapacity, setEditCapacity] = useState(12);
  const [editRoomType, setEditRoomType] = useState<RoomType>('Group Study');

  // Floating Reactions
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);

  // Synced Timer State
  const [timerMode, setTimerMode] = useState<'focus' | 'shortBreak' | 'longBreak' | 'custom'>('focus');
  const [durationSec, setDurationSec] = useState(25 * 60);
  const [remainingSec, setRemainingSec] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [startedAtMs, setStartedAtMs] = useState(0);
  const [customMinutes, setCustomMinutes] = useState(45);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [rewardBanner, setRewardBanner] = useState<{
    points: number;
    level: string;
    badges: string[];
  } | null>(null);
  const [timerNotice, setTimerNotice] = useState('');

  // Chat State
  const [chatText, setChatText] = useState('');
  const [replyTarget, setReplyTarget] = useState<RoomMessage | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);

  // Resource Form
  const [resTitle, setResTitle] = useState('');
  const [resContent, setResContent] = useState('');
  const [resType, setResType] = useState<'link' | 'note'>('link');

  // WebRTC Media State
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceMapRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<number | null>(null);
  const iceConfigRef = useRef<RTCConfiguration>({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  });

  // Load STUN/TURN config
  useEffect(() => {
    let active = true;
    (async () => {
      const token = await getIdToken();
      if (!token) return;
      try {
        const res = await fetch(apiUrl('/api/webrtc/ice-servers'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && active) {
          const data = (await res.json()) as { iceServers: RTCIceServer[] };
          iceConfigRef.current = { iceServers: data.iceServers };
        }
      } catch {
        // Fallback STUN already set
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Enumerate microphones
  useEffect(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then((devs) => {
      const mics = devs.filter((d) => d.kind === 'audioinput');
      setAudioDevices(mics);
      if (mics[0] && !selectedMicId) setSelectedMicId(mics[0].deviceId);
    });
  }, []);

  // Firestore room, members, messages, resources listeners (no composite orderBy needed)
  useEffect(() => {
    if (!firebaseUser || !roomId) return;

    const unsubRoom = onSnapshot(
      doc(db, 'rooms', roomId),
      (snap) => {
        if (snap.exists()) {
          const r = snap.data() as StudyRoom;
          setRoom(r);
          setTimerMode(r.timerMode);
          setDurationSec(r.timerDurationSec);
          setRemainingSec(r.timerRemainingSec);
          setRunning(r.timerRunning);
          setStartedAtMs(r.timerStartedAtMs || 0);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `rooms/${roomId}`)
    );

    const unsubMembers = onSnapshot(
      collection(db, 'rooms', roomId, 'members'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as RoomMember);
        setMembers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `rooms/${roomId}/members`)
    );

    const unsubMessages = onSnapshot(
      query(collection(db, 'rooms', roomId, 'messages')),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as RoomMessage)
          .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
        setMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `rooms/${roomId}/messages`)
    );

    const unsubResources = onSnapshot(
      query(collection(db, 'rooms', roomId, 'resources')),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as RoomResource)
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setResources(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `rooms/${roomId}/resources`)
    );

    return () => {
      unsubRoom();
      unsubMembers();
      unsubMessages();
      unsubResources();
    };
  }, [firebaseUser?.uid, roomId]);

  // Fetch public profiles of room members for the Room Leaderboard tab
  useEffect(() => {
    members.forEach((m) => {
      if (!memberProfiles[m.uid]) {
        getDoc(doc(db, 'users', m.uid))
          .then((snap) => {
            if (snap.exists()) {
              setMemberProfiles((prev) => ({ ...prev, [m.uid]: snap.data() as UserPublicProfile }));
            }
          })
          .catch(() => {});
      }
    });
  }, [members]);

  // Register room membership & WS join
  useEffect(() => {
    if (!firebaseUser || !profile || !roomId) return;

    sendWs({ type: 'room:join', roomId });

    if (isVerified) {
      const memberRef = doc(db, 'rooms', roomId, 'members', firebaseUser.uid);
      setDoc(memberRef, {
        uid: firebaseUser.uid,
        username: profile.username.slice(0, 40),
        avatarUrl: profile.avatarUrl || '',
        role: room?.hostId === firebaseUser.uid ? 'host' : 'member',
        isMuted: !micOn,
        isVideoOn: camOn,
        isSpeaking: false,
        joinedAt: serverTimestamp(),
      }).catch(() => {});
    }

    return () => {
      sendWs({ type: 'room:leave', roomId });
      if (isVerified) {
        deleteDoc(doc(db, 'rooms', roomId, 'members', firebaseUser.uid)).catch(() => {});
      }
      if (speakingTimerRef.current) window.clearInterval(speakingTimerRef.current);
      audioCtxRef.current?.close().catch(() => {});
      localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      peerConnectionsRef.current.forEach((pc) => pc.close());
      peerConnectionsRef.current.clear();
    };
  }, [firebaseUser?.uid, roomId, isVerified]);

  // Keep host role accurate once room document loads
  useEffect(() => {
    if (!firebaseUser || !isVerified || !room) return;
    if (room.hostId === firebaseUser.uid) {
      updateDoc(doc(db, 'rooms', roomId, 'members', firebaseUser.uid), { role: 'host' }).catch(() => {});
    }
  }, [room?.hostId, firebaseUser?.uid, isVerified]);

  const flushPendingIce = async (peerUid: string, pc: RTCPeerConnection) => {
    if (!pc.remoteDescription) return;
    const queue = pendingIceMapRef.current.get(peerUid) || [];
    while (queue.length > 0) {
      const cand = queue.shift();
      if (cand) await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
    }
    pendingIceMapRef.current.set(peerUid, []);
  };

  const createPeerConnection = (peerUid: string): RTCPeerConnection => {
    const existing = peerConnectionsRef.current.get(peerUid);
    if (existing) return existing;

    const pc = new RTCPeerConnection(iceConfigRef.current);
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendWs({
          type: 'rtc:ice-candidate',
          targetUid: peerUid,
          candidate: event.candidate,
        });
      }
    };

    pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (stream) {
        setRemoteStreams((prev) => ({ ...prev, [peerUid]: stream }));
      }
    };

    peerConnectionsRef.current.set(peerUid, pc);
    return pc;
  };

  useEffect(() => {
    return subscribeWs(async (msg) => {
      if (msg.type === 'room:state' || msg.type === 'timer:sync') {
        const timer = msg.timer as {
          mode: 'focus' | 'shortBreak' | 'longBreak' | 'custom';
          durationSec: number;
          remainingSec: number;
          running: boolean;
          startedAtMs: number;
        };
        if (timer) {
          setTimerMode(timer.mode);
          setDurationSec(timer.durationSec);
          setRemainingSec(timer.remainingSec);
          setRunning(timer.running);
          setStartedAtMs(Date.now());
        }
      }

      if (msg.type === 'room:reaction' && msg.roomId === roomId) {
        const item: FloatingReaction = {
          id: String(msg.id || Date.now()),
          emoji: String(msg.emoji || '✨'),
          username: String(msg.username || ''),
          xPercent: 15 + Math.floor(Math.random() * 70),
        };
        setFloatingReactions((prev) => [...prev.slice(-14), item]);
        window.setTimeout(() => {
          setFloatingReactions((prev) => prev.filter((r) => r.id !== item.id));
        }, 2500);
      }

      if (msg.type === 'chat:typing' && msg.scope === 'room' && msg.roomId === roomId) {
        const name = String(msg.username || '');
        if (msg.isTyping && name) {
          setTypingUsers((prev) => (prev.includes(name) ? prev : [...prev, name]));
        } else {
          setTypingUsers((prev) => prev.filter((n) => n !== name));
        }
      }

      if (msg.type === 'room:peer-joined' && typeof msg.uid === 'string' && localStreamRef.current) {
        const pc = createPeerConnection(msg.uid);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendWs({ type: 'rtc:offer', targetUid: msg.uid, sdp: offer });
      }

      if (msg.type === 'room:peer-left' && typeof msg.uid === 'string') {
        peerConnectionsRef.current.get(msg.uid)?.close();
        peerConnectionsRef.current.delete(msg.uid);
        pendingIceMapRef.current.delete(msg.uid);
        setRemoteStreams((prev) => {
          const copy = { ...prev };
          delete copy[msg.uid as string];
          return copy;
        });
      }

      if (msg.type === 'rtc:offer' && typeof msg.fromUid === 'string') {
        const pc = createPeerConnection(msg.fromUid);
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
        await flushPendingIce(msg.fromUid, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendWs({ type: 'rtc:answer', targetUid: msg.fromUid, sdp: answer });
      }

      if (msg.type === 'rtc:answer' && typeof msg.fromUid === 'string') {
        const pc = peerConnectionsRef.current.get(msg.fromUid);
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
          await flushPendingIce(msg.fromUid, pc);
        }
      }

      if (msg.type === 'rtc:ice-candidate' && typeof msg.fromUid === 'string' && msg.candidate) {
        const cand = msg.candidate as RTCIceCandidateInit;
        const pc = peerConnectionsRef.current.get(msg.fromUid);
        if (pc && pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        } else {
          const queue = pendingIceMapRef.current.get(msg.fromUid) || [];
          queue.push(cand);
          pendingIceMapRef.current.set(msg.fromUid, queue);
        }
      }
    });
  }, [roomId]);

  // Countdown tick
  const [displaySec, setDisplaySec] = useState(remainingSec);
  useEffect(() => {
    if (!running) {
      setDisplaySec(remainingSec);
      return;
    }
    const baseRemaining = remainingSec;
    const baseStart = startedAtMs || Date.now();
    const interval = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - baseStart) / 1000);
      const left = Math.max(0, baseRemaining - elapsed);
      setDisplaySec(left);
      if (left === 0) {
        window.clearInterval(interval);
        setRunning(false);
        triggerCelebrationConfetti(reducedMotion);
        setTimerNotice(
          timerMode === 'focus' || timerMode === 'custom'
            ? t('roomWorkspace.xpClaimedToast', { pts: Math.round(durationSec / 60) * 2 })
            : t('roomWorkspace.breakBanner')
        );
      }
    }, 500);
    return () => window.clearInterval(interval);
  }, [running, remainingSec, startedAtMs, timerMode, reducedMotion]);

  const syncFirestoreTimer = async (patch: Record<string, unknown>) => {
    if (!isVerified) return;
    try {
      await updateDoc(doc(db, 'rooms', roomId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // WS remains responsive even if Firestore update throttles
    }
  };

  const handleStartTimer = async () => {
    setTimerNotice('');
    if ((timerMode === 'focus' || timerMode === 'custom') && !activeSessionId) {
      const token = await getIdToken();
      if (token) {
        const res = await fetch(apiUrl('/api/sessions/start'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            subject: room?.subject || 'General Study',
            durationMinutes: Math.max(1, Math.round(durationSec / 60)),
            roomId,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { sessionId: string };
          setActiveSessionId(data.sessionId);
        }
      }
    }
    sendWs({ type: 'timer:control', action: 'start' });
    setRunning(true);
    setStartedAtMs(Date.now());
    await syncFirestoreTimer({
      timerRunning: true,
      timerRemainingSec: displaySec,
      timerStartedAtMs: Date.now(),
    });
  };

  const handlePauseTimer = async () => {
    sendWs({ type: 'timer:control', action: 'pause' });
    setRunning(false);
    setRemainingSec(displaySec);
    await syncFirestoreTimer({
      timerRunning: false,
      timerRemainingSec: displaySec,
      timerStartedAtMs: 0,
    });
  };

  const handleResetTimer = async () => {
    sendWs({ type: 'timer:control', action: 'reset' });
    setRunning(false);
    setRemainingSec(durationSec);
    setDisplaySec(durationSec);
    setActiveSessionId(null);
    await syncFirestoreTimer({
      timerRunning: false,
      timerRemainingSec: durationSec,
      timerStartedAtMs: 0,
    });
  };

  const handleSwitchMode = async (mode: 'focus' | 'shortBreak' | 'longBreak' | 'custom', mins: number) => {
    const sec = Math.min(7200, Math.max(60, mins * 60));
    sendWs({ type: 'timer:control', action: 'mode', mode, durationSec: sec });
    setTimerMode(mode);
    setDurationSec(sec);
    setRemainingSec(sec);
    setDisplaySec(sec);
    setRunning(false);
    setActiveSessionId(null);
    await syncFirestoreTimer({
      timerMode: mode,
      timerDurationSec: sec,
      timerRemainingSec: sec,
      timerRunning: false,
      timerStartedAtMs: 0,
    });
  };

  const handleClaimSessionRewards = async () => {
    if (!firebaseUser || !profile || !activeSessionId) return;
    setTimerNotice('');
    const token = await getIdToken();
    if (!token) return;

    const res = await fetch(apiUrl('/api/sessions/claim'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        sessionId: activeSessionId,
        isGroupSession: members.length > 1,
        currentStats: {
          totalHours: profile.totalHours,
          totalPoints: profile.totalPoints,
          completedSessions: profile.completedSessions,
          streakDays: profile.streakDays,
          longestStreak: profile.longestStreak,
          badges: profile.badges,
        },
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setTimerNotice(data.error || t('roomWorkspace.sessionInProgress'));
      return;
    }

    try {
      const batch = writeBatch(db);
      const sessionRef = doc(db, 'studySessions', data.sessionId);
      batch.set(sessionRef, {
        id: data.sessionId,
        uid: firebaseUser.uid,
        roomId,
        subject: data.subject,
        durationMinutes: data.durationMinutes,
        pointsAwarded: data.pointsAwarded,
        verificationSignature: data.verificationSignature,
        completedAt: serverTimestamp(),
      });

      const userRef = doc(db, 'users', firebaseUser.uid);
      batch.update(userRef, {
        totalPoints: data.newTotalPoints,
        totalHours: data.newTotalHours,
        completedSessions: data.newCompletedSessions,
        streakDays: data.newStreakDays,
        longestStreak: data.newLongestStreak,
        level: data.newLevel,
        badges: data.badges,
        lastSessionId: data.sessionId,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setActiveSessionId(null);
      setRewardBanner({
        points: data.pointsAwarded,
        level: data.newLevel,
        badges: data.unlockedNow || [],
      });
      triggerCelebrationConfetti(reducedMotion);
      showToast(t('roomWorkspace.xpClaimedToast', { pts: data.pointsAwarded }), 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `studySessions/${data.sessionId}`);
    }
  };

  // Real-time audio volume speaking detector
  const setupSpeakingMonitor = (stream: MediaStream) => {
    if (speakingTimerRef.current) window.clearInterval(speakingTimerRef.current);
    audioCtxRef.current?.close().catch(() => {});

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      setIsSpeaking(false);
      return;
    }
    try {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      let lastSpeaking = false;
      speakingTimerRef.current = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((acc, v) => acc + v, 0) / data.length;
        const speakingNow = avg > 18;
        if (speakingNow !== lastSpeaking) {
          lastSpeaking = speakingNow;
          setIsSpeaking(speakingNow);
          sendWs({ type: 'rtc:speaking', isSpeaking: speakingNow });
          if (firebaseUser && isVerified) {
            updateDoc(doc(db, 'rooms', roomId, 'members', firebaseUser.uid), {
              isSpeaking: speakingNow,
            }).catch(() => {});
          }
        }
      }, 280);
    } catch {
      // Ignore AudioContext restriction
    }
  };

  // Media toggles (Mic, Cam, Screen Share) using replaceTrack instead of duplicate addTrack
  const updateLocalMedia = async (nextMic: boolean, nextCam: boolean, nextScreen: boolean) => {
    setMediaError('');
    try {
      if (speakingTimerRef.current) window.clearInterval(speakingTimerRef.current);
      audioCtxRef.current?.close().catch(() => {});
      localStreamRef.current?.getTracks().forEach((tr) => tr.stop());

      if (!nextMic && !nextCam && !nextScreen) {
        localStreamRef.current = null;
        if (localVideoRef.current) localVideoRef.current.srcObject = null;
        setMicOn(false);
        setCamOn(false);
        setScreenOn(false);
        setIsSpeaking(false);
      } else {
        const stream = nextScreen
          ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: nextMic })
          : await navigator.mediaDevices.getUserMedia({
              audio: nextMic ? (selectedMicId ? { deviceId: { exact: selectedMicId } } : true) : false,
              video: nextCam,
            });
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        setMicOn(nextMic);
        setCamOn(nextCam);
        setScreenOn(nextScreen);

        if (nextMic) setupSpeakingMonitor(stream);
        else setIsSpeaking(false);

        const audioTrack = stream.getAudioTracks()[0] || null;
        const videoTrack = stream.getVideoTracks()[0] || null;

        for (const [peerUid, pc] of peerConnectionsRef.current.entries()) {
          const senders = pc.getSenders();
          const audioSender = senders.find((s) => s.track?.kind === 'audio');
          const videoSender = senders.find((s) => s.track?.kind === 'video');

          let needsOffer = false;
          if (audioTrack) {
            if (audioSender) await audioSender.replaceTrack(audioTrack);
            else {
              pc.addTrack(audioTrack, stream);
              needsOffer = true;
            }
          }
          if (videoTrack) {
            if (videoSender) await videoSender.replaceTrack(videoTrack);
            else {
              pc.addTrack(videoTrack, stream);
              needsOffer = true;
            }
          }
          if (needsOffer || senders.length === 0) {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs({ type: 'rtc:offer', targetUid: peerUid, sdp: offer });
          }
        }
      }

      if (firebaseUser && isVerified) {
        await updateDoc(doc(db, 'rooms', roomId, 'members', firebaseUser.uid), {
          isMuted: !nextMic,
          isVideoOn: nextCam || nextScreen,
          isSpeaking: false,
        }).catch(() => {});
      }
    } catch {
      setMediaError(t('roomWorkspace.mediaError'));
    }
  };

  // Room Settings Update (Host only)
  const handleSaveRoomSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room || room.hostId !== firebaseUser?.uid) return;
    try {
      await updateDoc(doc(db, 'rooms', roomId), {
        name: editName.trim().slice(0, 80),
        subject: editSubject.trim().slice(0, 60),
        studyGoal: editGoal.trim().slice(0, 200),
        privacy: editPrivacy,
        capacity: Math.min(50, Math.max(2, Number(editCapacity || 12))),
        roomType: editRoomType,
        updatedAt: serverTimestamp(),
      });
      setShowEditRoom(false);
      showToast(t('roomWorkspace.roomUpdated'), 'success');
    } catch {
      showToast(t('common.errorGeneric'), 'error');
    }
  };

  // Room Chat actions
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !chatText.trim() || !isVerified) return;

    try {
      if (editingMsgId) {
        await updateDoc(doc(db, 'rooms', roomId, 'messages', editingMsgId), {
          text: chatText.trim().slice(0, 2000),
          edited: true,
          updatedAt: serverTimestamp(),
        });
        setEditingMsgId(null);
      } else {
        const msgId = makeSafeId('msg');
        await setDoc(doc(db, 'rooms', roomId, 'messages', msgId), {
          id: msgId,
          roomId,
          senderId: firebaseUser.uid,
          senderName: profile.username.slice(0, 40),
          senderAvatar: profile.avatarUrl || '',
          text: chatText.trim().slice(0, 2000),
          replyToId: replyTarget?.id || '',
          replyToText: replyTarget ? replyTarget.text.slice(0, 120) : '',
          reactions: [],
          edited: false,
          deleted: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setChatText('');
      setReplyTarget(null);
      sendWs({ type: 'chat:typing', scope: 'room', isTyping: false });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${roomId}/messages`);
    }
  };

  const handleToggleReaction = async (msg: RoomMessage, emoji: string) => {
    if (!firebaseUser || !isVerified) return;
    const tag = `${emoji}:${firebaseUser.uid}`;
    const current = msg.reactions || [];
    const next = current.includes(tag) ? current.filter((r) => r !== tag) : [...current, tag].slice(0, 50);
    await updateDoc(doc(db, 'rooms', roomId, 'messages', msg.id), {
      reactions: next,
      updatedAt: serverTimestamp(),
    });
  };

  const handleDeleteMessage = async (msg: RoomMessage) => {
    if (!firebaseUser || msg.senderId !== firebaseUser.uid) return;
    const ok = await confirmDialog({
      title: t('common.delete'),
      message: t('messages.confirmDelete'),
      danger: true,
    });
    if (!ok) return;
    await updateDoc(doc(db, 'rooms', roomId, 'messages', msg.id), {
      text: t('roomWorkspace.deletedMsg'),
      deleted: true,
      updatedAt: serverTimestamp(),
    });
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !resTitle.trim() || !resContent.trim() || !isVerified) return;
    const resId = makeSafeId('res');
    try {
      await setDoc(doc(db, 'rooms', roomId, 'resources', resId), {
        id: resId,
        roomId,
        uploaderId: firebaseUser.uid,
        uploaderName: profile.username.slice(0, 40),
        title: resTitle.trim().slice(0, 120),
        urlOrContent: resContent.trim().slice(0, 2000),
        resourceType: resType,
        createdAt: serverTimestamp(),
      });
      setResTitle('');
      setResContent('');
      showToast(t('common.saved'), 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${roomId}/resources`);
    }
  };

  const rankedMembers = useMemo(() => {
    return [...members]
      .map((m) => ({
        ...m,
        points: memberProfiles[m.uid]?.totalPoints ?? 0,
        level: memberProfiles[m.uid]?.level ?? 'Beginner',
      }))
      .sort((a, b) => b.points - a.points);
  }, [members, memberProfiles]);

  const mins = Math.floor(displaySec / 60);
  const secs = displaySec % 60;
  const formattedClock = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const ringRadius = 110;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringProgress = durationSec > 0 ? displaySec / durationSec : 1;
  const ringOffset = ringCircumference * (1 - ringProgress);
  const isFocusPhase = timerMode === 'focus' || timerMode === 'custom';

  return (
    <div className="space-y-5 relative">
      {/* Floating Live Reactions Overlay */}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 h-64 overflow-hidden z-30">
        <AnimatePresence>
          {floatingReactions.map((r) => (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, y: 20, scale: 0.7 }}
              animate={{ opacity: [0, 1, 1, 0], y: -210, scale: 1.25 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 2.3, ease: 'easeOut' }}
              style={{ left: `${r.xPercent}%` }}
              className="absolute bottom-0 flex flex-col items-center"
            >
              <span className="text-3xl drop-shadow">{r.emoji}</span>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-900/80 text-white">
                {r.username}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Room Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onLeave}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={t('roomWorkspace.leaveRoom')}
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          </button>
          <div className="min-w-0">
            <h2 className="text-xl font-bold truncate">{room?.name || t('nav.room')}</h2>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {room ? t(`rooms.types.${room.roomType}`, { defaultValue: room.roomType }) : ''} · {room?.subject || ''} · {room?.inviteCode || roomId}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {room && room.hostId === firebaseUser?.uid && (
            <button
              onClick={() => {
                setEditName(room.name);
                setEditSubject(room.subject);
                setEditGoal(room.studyGoal || '');
                setEditPrivacy(room.privacy);
                setEditCapacity(room.capacity);
                setEditRoomType(room.roomType);
                setShowEditRoom(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161A30] hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Settings2 className="w-3.5 h-3.5 text-[#725CFF]" />
              <span>{t('roomWorkspace.editRoom')}</span>
            </button>
          )}

          <button
            onClick={() => {
              navigator.clipboard?.writeText(room?.inviteCode || roomId);
              setCopiedInvite(true);
              showToast(t('roomWorkspace.inviteCopied'), 'success');
              setTimeout(() => setCopiedInvite(false), 2000);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161A30] hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {copiedInvite ? <Check className="w-3.5 h-3.5 text-[#2ECC91]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedInvite ? t('roomWorkspace.inviteCopied') : t('roomWorkspace.copyInvite')}</span>
          </button>

          <div className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-[#725CFF]/10 text-[#725CFF] font-mono tabular-nums">
            <Users className="w-4 h-4" />
            <span>{t('roomWorkspace.participantsTitle', { count: members.length || 1 })}</span>
          </div>
        </div>
      </div>

      {/* Reward Celebration */}
      <AnimatePresence>
        {rewardBanner && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="p-4 rounded-2xl bg-[#2ECC91]/15 border border-[#2ECC91]/40 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <Award className="w-5 h-5 text-[#2ECC91] shrink-0" />
              <div className="text-sm font-semibold">
                {t('roomWorkspace.xpClaimedToast', { pts: rewardBanner.points })} · {rewardBanner.level}
                {rewardBanner.badges.length > 0 ? ` (${rewardBanner.badges.join(', ')})` : ''}
              </div>
            </div>
            <button onClick={() => setRewardBanner(null)} className="text-xs font-semibold text-[#2ECC91]">
              {t('common.dismiss')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Workspace Grid */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Synchronized Pomodoro Ring */}
          <motion.div
            layout
            className={`p-6 rounded-2xl flex flex-col items-center space-y-5 transition-colors duration-500 sm-glass-card ${
              isFocusPhase
                ? 'border-[#725CFF]/35'
                : 'border-[#23C6B7]/50 shadow-[0_12px_36px_-12px_rgba(35,198,183,0.28)]'
            }`}
          >
            <div className="text-xs font-semibold px-3 py-1 rounded-full bg-slate-100 dark:bg-[#101322] text-slate-600 dark:text-slate-300">
              {isFocusPhase ? t('roomWorkspace.focusBanner') : t('roomWorkspace.breakBanner')}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              {[
                { id: 'focus' as const, label: `${t('roomWorkspace.focusMode')} 25m`, mins: 25 },
                { id: 'shortBreak' as const, label: `${t('roomWorkspace.shortBreak')} 5m`, mins: 5 },
                { id: 'longBreak' as const, label: `${t('roomWorkspace.longBreak')} 15m`, mins: 15 },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => handleSwitchMode(m.id, m.mins)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors ${
                    timerMode === m.id
                      ? 'bg-[#725CFF] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(Number(e.target.value))}
                  aria-label={t('roomWorkspace.customTimer')}
                  className="w-14 px-2 py-1 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#101322] font-mono tabular-nums"
                />
                <button
                  onClick={() => handleSwitchMode('custom', customMinutes)}
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t('roomWorkspace.customTimer')}
                </button>
              </div>
            </div>

            <div className="relative flex items-center justify-center">
              <svg viewBox="0 0 260 260" className="-rotate-90 w-44 h-44 sm:w-56 sm:h-56 lg:w-[260px] lg:h-[260px]">
                <circle
                  cx="130"
                  cy="130"
                  r={ringRadius}
                  stroke="currentColor"
                  strokeWidth="10"
                  fill="transparent"
                  className="text-slate-100 dark:text-slate-800"
                />
                <motion.circle
                  cx="130"
                  cy="130"
                  r={ringRadius}
                  stroke="currentColor"
                  strokeWidth="10"
                  strokeLinecap="round"
                  fill="transparent"
                  strokeDasharray={ringCircumference}
                  animate={{ strokeDashoffset: ringOffset }}
                  transition={{ duration: 0.35 }}
                  className={isFocusPhase ? 'text-[#725CFF]' : 'text-[#23C6B7]'}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {timerMode === 'focus'
                    ? t('roomWorkspace.focusMode')
                    : timerMode === 'shortBreak'
                    ? t('roomWorkspace.shortBreak')
                    : timerMode === 'longBreak'
                    ? t('roomWorkspace.longBreak')
                    : t('roomWorkspace.customTimer')}
                </span>
                <span className="text-4xl sm:text-5xl font-bold font-mono tabular-nums tracking-tight mt-1">
                  {formattedClock}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              {!running ? (
                <button
                  onClick={handleStartTimer}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb]"
                >
                  <Play className="w-4 h-4" />
                  <span>{t('roomWorkspace.startTimer')}</span>
                </button>
              ) : (
                <button
                  onClick={handlePauseTimer}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-xl bg-[#FFB547] text-slate-950 hover:opacity-90"
                >
                  <Pause className="w-4 h-4" />
                  <span>{t('roomWorkspace.pauseTimer')}</span>
                </button>
              )}

              <button
                onClick={handleResetTimer}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t('roomWorkspace.resetTimer')}</span>
              </button>

              {activeSessionId && (
                <button
                  onClick={handleClaimSessionRewards}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl bg-[#2ECC91] text-white hover:opacity-90"
                >
                  <Award className="w-4 h-4" />
                  <span>{t('roomWorkspace.claimXp')}</span>
                </button>
              )}
            </div>

            {/* Live Cheer / Floating Reactions Bar */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <span className="text-[11px] font-medium text-slate-400">{t('roomWorkspace.reactionsTitle')}:</span>
              {['🔥', '💡', '👏', '🎉', '☕', '🚀'].map((emoji) => (
                <motion.button
                  key={emoji}
                  whileTap={reducedMotion ? undefined : { scale: 1.35 }}
                  onClick={() => sendWs({ type: 'room:reaction', emoji })}
                  className="px-2.5 py-1 text-base rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-[#725CFF]/15 transition-colors"
                >
                  {emoji}
                </motion.button>
              ))}
            </div>

            {timerNotice && (
              <div className="text-xs text-center text-[#725CFF] dark:text-indigo-300 bg-[#725CFF]/10 px-3 py-2 rounded-xl">
                {timerNotice}
              </div>
            )}
          </motion.div>

          {/* WebRTC Media & Participant Controls */}
          <div className="p-5 rounded-2xl sm-glass-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold">{t('roomWorkspace.participantsTitle', { count: members.length || 1 })}</h3>
              <div className="flex flex-wrap items-center gap-2">
                {audioDevices.length > 0 && (
                  <select
                    value={selectedMicId}
                    onChange={(e) => setSelectedMicId(e.target.value)}
                    aria-label={t('calls.micPermLabel')}
                    className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#101322] max-w-[160px]"
                  >
                    {audioDevices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `Mic ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  onClick={() => updateLocalMedia(!micOn, camOn, screenOn)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border ${
                    micOn
                      ? 'bg-[#2ECC91] text-white border-[#2ECC91]'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                  <span>{micOn ? t('roomWorkspace.muteMic') : t('roomWorkspace.enableMic')}</span>
                </button>

                <button
                  onClick={() => updateLocalMedia(micOn, !camOn, false)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border ${
                    camOn
                      ? 'bg-[#725CFF] text-white border-[#725CFF]'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {camOn ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
                  <span>{camOn ? t('roomWorkspace.stopCam') : t('roomWorkspace.enableCam')}</span>
                </button>

                <button
                  onClick={() => updateLocalMedia(micOn, false, !screenOn)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border ${
                    screenOn
                      ? 'bg-[#FFB86B] text-slate-950 border-[#FFB86B]'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <MonitorUp className="w-3.5 h-3.5" />
                  <span>{screenOn ? t('roomWorkspace.stopScreen') : t('roomWorkspace.shareScreen')}</span>
                </button>
              </div>
            </div>

            {mediaError && <div className="text-xs text-[#FF647C]">{mediaError}</div>}

            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 gap-3">
              {/* Local Video / Animated Avatar Card */}
              <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#101322] aspect-video relative flex items-center justify-center">
                {camOn || screenOn ? (
                  <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
                ) : (
                  <img
                    src={profile?.avatarUrl || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
                    alt={profile?.username || t('calls.youLabel')}
                    referrerPolicy="no-referrer"
                    className={`w-14 h-14 rounded-full object-cover border-2 transition-all ${
                      isSpeaking ? 'border-[#23C6B7] animate-speaking-ring' : 'border-slate-300 dark:border-slate-700'
                    }`}
                  />
                )}
                <div className="absolute bottom-2 inset-x-2 px-2 py-0.5 rounded-lg bg-slate-950/75 text-white text-[11px] flex items-center justify-between">
                  <span className="truncate">{profile?.username || t('calls.youLabel')}</span>
                  {micOn ? <Mic className="w-3 h-3 text-[#2ECC91]" /> : <MicOff className="w-3 h-3 text-slate-400" />}
                </div>
              </div>

              {/* Remote Room Members */}
              {members
                .filter((m) => m.uid !== firebaseUser?.uid)
                .map((m) => (
                  <div
                    key={m.uid}
                    className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#101322] aspect-video relative flex items-center justify-center"
                  >
                    {remoteStreams[m.uid] ? (
                      <video
                        autoPlay
                        playsInline
                        ref={(el) => {
                          if (el && el.srcObject !== remoteStreams[m.uid]) {
                            el.srcObject = remoteStreams[m.uid];
                          }
                        }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={m.avatarUrl || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
                        alt={m.username}
                        referrerPolicy="no-referrer"
                        className={`w-14 h-14 rounded-full object-cover border-2 ${
                          m.isSpeaking ? 'border-[#23C6B7] animate-speaking-ring' : 'border-slate-300 dark:border-slate-700'
                        }`}
                      />
                    )}
                    <div className="absolute bottom-2 inset-x-2 px-2 py-0.5 rounded-lg bg-slate-950/75 text-white text-[11px] flex items-center justify-between">
                      <span className="truncate">{m.username}</span>
                      {!m.isMuted ? <Mic className="w-3 h-3 text-[#2ECC91]" /> : <MicOff className="w-3 h-3 text-slate-400" />}
                    </div>
                  </div>
                ))}
            </div>
          </div>

          {/* Mobile/Tablet Collapsible Room Chat Toggle */}
          <button
            type="button"
            onClick={() => setMobileChatOpen((v) => !v)}
            className="lg:hidden sm-touch-target w-full flex items-center justify-between px-4 py-3 rounded-2xl sm-glass-card text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <span className="inline-flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#725CFF]" />
              <span>{mobileChatOpen ? t('roomWorkspace.hideChat') : t('roomWorkspace.showChat')}</span>
            </span>
            <span className="font-mono text-[#725CFF]">{messages.length}</span>
          </button>
        </div>

        {/* Right Panel: Chat, Shared Resources, Room Leaderboard */}
        <div
          className={`${
            mobileChatOpen ? 'flex' : 'hidden lg:flex'
          } sm-chat-workspace lg:col-span-5 rounded-2xl sm-glass-card flex-col min-h-[440px] h-[68dvh] lg:h-[670px] overflow-hidden`}
        >
          <div className="p-2 border-b border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-1">
            {[
              { id: 'chat' as const, label: t('roomWorkspace.tabChat') },
              { id: 'resources' as const, label: t('roomWorkspace.tabResources') },
              { id: 'leaderboard' as const, label: t('roomWorkspace.tabMembers') },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`py-2 text-xs font-semibold rounded-xl transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#725CFF] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'chat' && (
            <>
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
                    {t('roomWorkspace.noMessages')}
                  </p>
                ) : (
                  messages.map((m) => (
                    <motion.div
                      key={m.id}
                      initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16 }}
                      className="space-y-1 text-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{m.senderName}</span>
                        <div className="flex items-center gap-1.5 text-slate-400">
                          <button onClick={() => setReplyTarget(m)} title={t('roomWorkspace.replyingTo', { name: m.senderName })} className="hover:text-[#725CFF]">
                            <Reply className="w-3.5 h-3.5" />
                          </button>
                          {m.senderId === firebaseUser?.uid && !m.deleted && (
                            <>
                              <button
                                onClick={() => {
                                  setEditingMsgId(m.id);
                                  setChatText(m.text);
                                }}
                                title={t('common.edit')}
                                className="hover:text-[#725CFF]"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => handleDeleteMessage(m)} title={t('common.delete')} className="hover:text-[#FF647C]">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {m.replyToText && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 truncate">
                          {m.replyToText}
                        </div>
                      )}

                      <div className={`text-sm ${m.deleted ? 'italic text-slate-400' : 'text-slate-800 dark:text-slate-200'}`}>
                        {m.text}
                        {m.edited && !m.deleted && (
                          <span className="text-[10px] text-slate-400 ms-1">({t('roomWorkspace.editedTag')})</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 pt-0.5">
                        {['👍', '🔥', '💡'].map((em) => {
                          const count = (m.reactions || []).filter((r) => r.startsWith(`${em}:`)).length;
                          return (
                            <button
                              key={em}
                              onClick={() => handleToggleReaction(m, em)}
                              className="text-[11px] px-1.5 py-0.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 font-mono tabular-nums"
                            >
                              {em} {count > 0 ? count : ''}
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  ))
                )}
              </div>

              {typingUsers.length > 0 && (
                <div className="px-4 py-1 text-[11px] text-[#23C6B7]">
                  {t('messages.typing', { name: typingUsers.join(', ') })}
                </div>
              )}

              <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                {replyTarget && (
                  <div className="flex items-center justify-between text-xs bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-xl">
                    <span className="truncate">{t('roomWorkspace.replyingTo', { name: replyTarget.senderName })}</span>
                    <button type="button" onClick={() => setReplyTarget(null)} className="text-[#FF647C]">
                      {t('common.cancel')}
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={chatText}
                    onChange={(e) => {
                      setChatText(e.target.value);
                      sendWs({
                        type: 'chat:typing',
                        scope: 'room',
                        isTyping: e.target.value.length > 0,
                      });
                    }}
                    placeholder={editingMsgId ? t('common.edit') : t('roomWorkspace.sendPlaceholder')}
                    className="flex-1 px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                  />
                  <button
                    type="submit"
                    className="p-2.5 rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb]"
                    aria-label={t('common.send')}
                  >
                    <Send className="w-4 h-4 rtl:rotate-180" />
                  </button>
                </div>
              </form>
            </>
          )}

          {activeTab === 'resources' && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {resources.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">{t('roomWorkspace.noResources')}</p>
                ) : (
                  resources.map((r) => (
                    <div key={r.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                          {r.resourceType === 'link' ? <LinkIcon className="w-3.5 h-3.5 text-[#23C6B7]" /> : <FileText className="w-3.5 h-3.5 text-[#725CFF]" />}
                          {r.title}
                        </span>
                        <span>{r.uploaderName}</span>
                      </div>
                      {r.resourceType === 'link' && r.urlOrContent.startsWith('http') ? (
                        <a
                          href={r.urlOrContent}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-[#725CFF] hover:underline break-all"
                        >
                          {r.urlOrContent}
                        </a>
                      ) : (
                        <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{r.urlOrContent}</p>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleAddResource} className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={resTitle}
                    onChange={(e) => setResTitle(e.target.value)}
                    placeholder={t('roomWorkspace.resourceTitle')}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                  />
                  <select
                    value={resType}
                    onChange={(e) => setResType(e.target.value as 'link' | 'note')}
                    className="px-2 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                  >
                    <option value="link">{t('roomWorkspace.typeLink')}</option>
                    <option value="note">{t('roomWorkspace.typeNote')}</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={resContent}
                    onChange={(e) => setResContent(e.target.value)}
                    placeholder={t('roomWorkspace.resourceUrl')}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> {t('common.create')}
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'leaderboard' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {rankedMembers.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">{t('common.loading')}</p>
              ) : (
                rankedMembers.map((m, i) => (
                  <div
                    key={m.uid}
                    className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-bold tabular-nums text-[#725CFF] w-5">#{i + 1}</span>
                      <img
                        src={m.avatarUrl || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
                        alt={m.username}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-full object-cover"
                      />
                      <div>
                        <div className="font-semibold">
                          {m.username} {m.role === 'host' ? `(${t('roomWorkspace.hostBadge')})` : ''}
                        </div>
                        <div className="text-slate-500 text-[11px]">{m.level}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono font-bold text-[#FFB86B]">
                      <span>{m.points} {t('common.pointsShort')}</span>
                      <Trophy className="w-4 h-4" />
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Host Edit Room Modal */}
      <AnimatePresence>
        {showEditRoom && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 8 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="w-full max-w-md rounded-2xl sm-glass-modal p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold">{t('roomWorkspace.editRoom')}</h3>
                <button onClick={() => setShowEditRoom(false)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveRoomSettings} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">{t('rooms.roomName')}</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">{t('rooms.subject')}</label>
                  <input
                    type="text"
                    required
                    value={editSubject}
                    onChange={(e) => setEditSubject(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">{t('rooms.privacy')}</label>
                    <select
                      value={editPrivacy}
                      onChange={(e) => setEditPrivacy(e.target.value as 'public' | 'private')}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                    >
                      <option value="public">{t('rooms.publicBadge')}</option>
                      <option value="private">{t('rooms.privateBadge')}</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">{t('rooms.capacity')}</label>
                    <input
                      type="number"
                      min={2}
                      max={50}
                      value={editCapacity}
                      onChange={(e) => setEditCapacity(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322] font-mono"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">{t('rooms.studyGoal')}</label>
                  <input
                    type="text"
                    value={editGoal}
                    onChange={(e) => setEditGoal(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowEditRoom(false)}
                    className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb]"
                  >
                    {t('roomWorkspace.saveRoomSettings')}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
