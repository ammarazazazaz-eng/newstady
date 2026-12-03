import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  CheckCheck,
  Edit2,
  Film,
  Image as ImageIcon,
  Info,
  Mic,
  Paperclip,
  Plus,
  Reply,
  Search,
  Send,
  Smile,
  Square,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useRealtime } from '../contexts/RealtimeContext';
import { useThemeAndI18n } from '../contexts/ThemeAndI18nContext';
import { assetUrl } from '../lib/runtimeConfig';
import { useToast } from '../contexts/ToastContext';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { formatLocalizedDate } from '../lib/i18n';
import { AnimatedEmptyState, SkeletonCard } from '../components/MotionPrimitives';
import { Conversation, DirectMessage, UserPublicProfile } from '../types/studymate';

interface MessagesPageProps {
  initialTargetUser?: UserPublicProfile | null;
}

const EMOJI_PALETTE = ['👍', '🔥', '💡', '🎉', '📚', '✅', '🧠', '🚀', '👏', '❤️', '☕', '📝'];

// Lightweight animated SVG/CSS study stickers + reliable curated study GIF badges (works offline/strict CORS)
const STUDY_GIF_STICKERS: Array<{ id: string; title: string; url: string }> = [
  {
    id: 'focus-fire',
    title: 'Focus Streak 🔥',
    url: 'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="120" viewBox="0 0 220 120"><rect width="220" height="120" rx="18" fill="#101322"/><circle cx="52" cy="60" r="28" fill="#725CFF" opacity="0.25"><animate attributeName="r" values="24;32;24" dur="1.6s" repeatCount="indefinite"/></circle><text x="52" y="70" font-size="34" text-anchor="middle">🔥</text><text x="135" y="54" font-family="sans-serif" font-weight="700" font-size="16" fill="#FFFFFF" text-anchor="middle">DEEP FOCUS</text><text x="135" y="76" font-family="sans-serif" font-size="12" fill="#23C6B7" text-anchor="middle">Keep going!</text></svg>`
      ),
  },
  {
    id: 'brain-boost',
    title: 'Brain Boost 🧠',
    url: 'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="120" viewBox="0 0 220 120"><rect width="220" height="120" rx="18" fill="#1D2240"/><circle cx="52" cy="60" r="26" fill="#23C6B7" opacity="0.25"><animate attributeName="opacity" values="0.2;0.55;0.2" dur="1.4s" repeatCount="indefinite"/></circle><text x="52" y="70" font-size="34" text-anchor="middle">🧠</text><text x="138" y="54" font-family="sans-serif" font-weight="700" font-size="16" fill="#FFB86B" text-anchor="middle">AHA MOMENT</text><text x="138" y="76" font-family="sans-serif" font-size="12" fill="#E2E8F0" text-anchor="middle">Great insight!</text></svg>`
      ),
  },
  {
    id: 'pomodoro-done',
    title: 'Pomodoro Done 🎉',
    url: 'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="120" viewBox="0 0 220 120"><rect width="220" height="120" rx="18" fill="#162B2D"/><text x="52" y="70" font-size="34" text-anchor="middle">🎉<animateTransform attributeName="transform" type="translate" values="0 0;0 -6;0 0" dur="1.2s" repeatCount="indefinite"/></text><text x="138" y="54" font-family="sans-serif" font-weight="700" font-size="16" fill="#2ECC91" text-anchor="middle">SESSION DONE</text><text x="138" y="76" font-family="sans-serif" font-size="12" fill="#CBD5E1" text-anchor="middle">Break time ☕</text></svg>`
      ),
  },
  {
    id: 'study-squad',
    title: 'Study Squad 📚',
    url: 'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="120" viewBox="0 0 220 120"><rect width="220" height="120" rx="18" fill="#231B3E"/><text x="52" y="70" font-size="34" text-anchor="middle">📚</text><text x="138" y="54" font-family="sans-serif" font-weight="700" font-size="16" fill="#FFFFFF" text-anchor="middle">STUDY SQUAD</text><text x="138" y="76" font-family="sans-serif" font-size="12" fill="#725CFF" text-anchor="middle">Let’s ace this!</text></svg>`
      ),
  },
];

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  const d = new Date(val as string | number);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

function deterministicDmId(uid1: string, uid2: string): string {
  const pair = [uid1, uid2].sort().join('_').replace(/[^a-zA-Z0-9_\-]/g, '');
  return `dm_${pair}`.slice(0, 128);
}

async function compressImageIfNeeded(file: File): Promise<{ data: string; type: string }> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  if (file.type === 'image/gif' || rawDataUrl.length <= 420_000) {
    return { data: rawDataUrl, type: file.type };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve({
        data: canvas.toDataURL('image/jpeg', 0.78),
        type: 'image/jpeg',
      });
    };
    img.onerror = () => resolve({ data: rawDataUrl, type: file.type });
    img.src = rawDataUrl;
  });
}

export function MessagesPage({ initialTargetUser }: MessagesPageProps) {
  const { t } = useTranslation();
  const { firebaseUser, profile, isVerified } = useAuth();
  const { sendWs, subscribeWs, onlineUids } = useRealtime();
  const { language, dateFormat } = useThemeAndI18n();
  const { showToast, confirmDialog } = useToast();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [convsLoaded, setConvsLoaded] = useState(false);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [showInfoPanel, setShowInfoPanel] = useState(false);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [optimisticMsgs, setOptimisticMsgs] = useState<DirectMessage[]>([]);
  const [visibleLimit, setVisibleLimit] = useState(35);
  const [directory, setDirectory] = useState<UserPublicProfile[]>([]);
  const [text, setText] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [threadFilter, setThreadFilter] = useState('');
  const [replyTarget, setReplyTarget] = useState<DirectMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<DirectMessage | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerTab, setPickerTab] = useState<'emojis' | 'gifs' | 'url'>('emojis');
  const [gifUrlInput, setGifUrlInput] = useState('');
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [selectedGroupUids, setSelectedGroupUids] = useState<string[]>([]);
  const [typingName, setTypingName] = useState('');
  const [attachment, setAttachment] = useState<{ data: string; type: string; name: string } | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [sending, setSending] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Fetch conversations & user directory (single-field queries sorted in JS so no composite index needed)
  useEffect(() => {
    if (!firebaseUser) return;

    const unsubConvs = onSnapshot(
      query(collection(db, 'conversations'), where('participantIds', 'array-contains', firebaseUser.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Conversation)
          .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
        setConversations(list);
        setConvsLoaded(true);
        setSelectedConvId((prev) => prev || list[0]?.id || null);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
    );

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), where('hideFromLeaderboard', '==', false)),
      (snap) => {
        setDirectory(
          snap.docs
            .map((d) => d.data() as UserPublicProfile)
            .filter((u) => u.uid !== firebaseUser.uid)
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    return () => {
      unsubConvs();
      unsubUsers();
    };
  }, [firebaseUser?.uid]);

  const openOrCreateDm = async (targetUser: UserPublicProfile) => {
    if (!firebaseUser || !isVerified) return;
    const existing = conversations.find(
      (c) =>
        c.type === 'direct' &&
        c.participantIds.includes(targetUser.uid) &&
        c.participantIds.includes(firebaseUser.uid)
    );
    if (existing) {
      setSelectedConvId(existing.id);
      setMobileShowThread(true);
      return;
    }

    const dmId = deterministicDmId(firebaseUser.uid, targetUser.uid);
    try {
      const snap = await getDoc(doc(db, 'conversations', dmId));
      if (!snap.exists()) {
        await setDoc(doc(db, 'conversations', dmId), {
          id: dmId,
          type: 'direct',
          title: targetUser.username.slice(0, 80),
          participantIds: [firebaseUser.uid, targetUser.uid],
          lastMessage: '',
          lastSenderId: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setSelectedConvId(dmId);
      setMobileShowThread(true);
    } catch {
      showToast(t('common.errorGeneric'), 'error');
    }
  };

  useEffect(() => {
    if (!initialTargetUser || !firebaseUser || !isVerified || !convsLoaded) return;
    void openOrCreateDm(initialTargetUser);
  }, [initialTargetUser?.uid, firebaseUser?.uid, convsLoaded]);

  // Listen to messages of active conversation (no composite index needed)
  useEffect(() => {
    if (!firebaseUser || !selectedConvId) {
      setMessages([]);
      setVisibleLimit(35);
      return;
    }

    const q = query(
      collection(db, 'conversations', selectedConvId, 'messages'),
      where('participantIds', 'array-contains', firebaseUser.uid)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as DirectMessage)
          .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
        setMessages(list);
        setOptimisticMsgs((prev) => prev.filter((opt) => !list.some((real) => real.id === opt.id)));

        list.forEach((m) => {
          if (m.senderId !== firebaseUser.uid && !(m.readBy || []).includes(firebaseUser.uid) && isVerified) {
            updateDoc(doc(db, 'conversations', selectedConvId, 'messages', m.id), {
              readBy: [...(m.readBy || []), firebaseUser.uid].slice(0, 20),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `conversations/${selectedConvId}/messages`)
    );

    return () => unsub();
  }, [selectedConvId, firebaseUser?.uid]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedConvId]);

  useEffect(() => {
    return subscribeWs((msg) => {
      if (msg.type === 'chat:typing' && msg.scope === 'dm' && msg.conversationId === selectedConvId) {
        setTypingName(msg.isTyping ? String(msg.username || 'Partner') : '');
      }
    });
  }, [selectedConvId]);

  const activeConv = conversations.find((c) => c.id === selectedConvId) || null;

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      if (file.type.startsWith('image/')) {
        const compressed = await compressImageIfNeeded(file);
        if (compressed.data.length > 620_000) {
          showToast(t('messages.mediaTooLarge'), 'warning');
          return;
        }
        setAttachment({ data: compressed.data, type: compressed.type, name: file.name.slice(0, 120) });
        return;
      }

      if (file.size > 440_000) {
        showToast(t('messages.mediaTooLarge'), 'warning');
        return;
      }

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      if (dataUrl.length > 640_000) {
        showToast(t('messages.mediaTooLarge'), 'warning');
        return;
      }

      setAttachment({
        data: dataUrl,
        type: file.type || 'application/octet-stream',
        name: file.name.slice(0, 120),
      });
    } catch {
      showToast(t('common.errorGeneric'), 'error');
    }
  };

  const toggleVoiceRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast(t('messages.voiceUnsupported'), 'error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24000 }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      setRecordingSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (recTimerRef.current) window.clearInterval(recTimerRef.current);
        const blob = new Blob(audioChunksRef.current, { type: mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          if (dataUrl.length > 640_000) {
            showToast(t('messages.mediaTooLarge'), 'warning');
            return;
          }
          setAttachment({
            data: dataUrl,
            type: 'audio/webm',
            name: `${t('messages.voiceMessageLabel')} (${Math.max(1, recordingSec)}s)`,
          });
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      recTimerRef.current = window.setInterval(() => {
        setRecordingSec((s) => {
          if (s >= 45) {
            recorder.stop();
            setRecording(false);
            return s;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      showToast(t('messages.voiceUnsupported'), 'error');
    }
  };

  const sendDirectPayload = async (customText: string, customAttachment: { data: string; type: string; name: string } | null) => {
    if (!firebaseUser || !profile || !activeConv || !isVerified || sending) return;
    if (!customText.trim() && !customAttachment) return;

    setSending(true);
    try {
      if (editingMsg) {
        await updateDoc(doc(db, 'conversations', activeConv.id, 'messages', editingMsg.id), {
          text: customText.trim().slice(0, 2000),
          edited: true,
          updatedAt: serverTimestamp(),
        });
        setEditingMsg(null);
      } else {
        const msgId = makeSafeId('dmsg');
        const optimistic: DirectMessage = {
          id: msgId,
          conversationId: activeConv.id,
          participantIds: activeConv.participantIds,
          senderId: firebaseUser.uid,
          senderName: profile.username.slice(0, 40),
          text: customText.trim().slice(0, 2000),
          replyToId: replyTarget?.id || '',
          replyToText: replyTarget ? replyTarget.text.slice(0, 120) : '',
          mediaData: customAttachment?.data || '',
          mediaType: customAttachment?.type || '',
          mediaName: customAttachment?.name || '',
          reactions: [],
          readBy: [firebaseUser.uid],
          edited: false,
          deleted: false,
          createdAt: new Date().toISOString(),
        };
        setOptimisticMsgs((prev) => [...prev, optimistic]);

        await setDoc(doc(db, 'conversations', activeConv.id, 'messages', msgId), {
          id: msgId,
          conversationId: activeConv.id,
          participantIds: activeConv.participantIds,
          senderId: firebaseUser.uid,
          senderName: profile.username.slice(0, 40),
          text: customText.trim().slice(0, 2000),
          replyToId: replyTarget?.id || '',
          replyToText: replyTarget ? replyTarget.text.slice(0, 120) : '',
          mediaData: customAttachment?.data || '',
          mediaType: customAttachment?.type || '',
          mediaName: customAttachment?.name || '',
          reactions: [],
          readBy: [firebaseUser.uid],
          edited: false,
          deleted: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await updateDoc(doc(db, 'conversations', activeConv.id), {
          lastMessage: (customText.trim() || customAttachment?.name || 'Attachment').slice(0, 300),
          lastSenderId: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      }

      activeConv.participantIds
        .filter((id) => id !== firebaseUser.uid)
        .forEach((targetUid) => {
          sendWs({
            type: 'chat:typing',
            scope: 'dm',
            conversationId: activeConv.id,
            targetUid,
            isTyping: false,
          });
        });

      setText('');
      setReplyTarget(null);
      setAttachment(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `conversations/${activeConv.id}/messages`);
    } finally {
      setSending(false);
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    void sendDirectPayload(text, attachment);
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified || selectedGroupUids.length === 0) return;
    const convId = makeSafeId('grp');
    const participants = Array.from(new Set([firebaseUser.uid, ...selectedGroupUids])).slice(0, 20);
    await setDoc(doc(db, 'conversations', convId), {
      id: convId,
      type: 'group',
      title: (groupTitle.trim() || 'Study Group').slice(0, 80),
      participantIds: participants,
      lastMessage: 'Group created',
      lastSenderId: firebaseUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setShowGroupModal(false);
    setGroupTitle('');
    setSelectedGroupUids([]);
    setSelectedConvId(convId);
    showToast(t('common.saved'), 'success');
  };

  const getOtherParticipant = (conv: Conversation): UserPublicProfile | undefined => {
    if (conv.type === 'group') return undefined;
    const otherUid = conv.participantIds.find((id) => id !== firebaseUser?.uid);
    return directory.find((u) => u.uid === otherUid);
  };

  const getConversationLabel = (conv: Conversation) => {
    if (conv.type === 'group') return conv.title || 'Group Conversation';
    const other = getOtherParticipant(conv);
    return other?.username || conv.title || 'Direct Message';
  };

  const isUserOnline = (uid?: string, fallbackStatus?: string) => {
    if (!uid) return false;
    return onlineUids.has(uid) || fallbackStatus === 'online' || fallbackStatus === 'studying';
  };

  const combinedMessages = useMemo(() => [...messages, ...optimisticMsgs], [messages, optimisticMsgs]);

  const filteredMessages = useMemo(() => {
    const base = combinedMessages.filter(
      (m) => !searchTerm.trim() || m.text.toLowerCase().includes(searchTerm.toLowerCase())
    );
    return base.slice(-visibleLimit);
  }, [combinedMessages, searchTerm, visibleLimit]);

  const hiddenOlderCount = Math.max(0, combinedMessages.length - filteredMessages.length);

  const filteredConvs = conversations.filter((c) =>
    !threadFilter.trim() || getConversationLabel(c).toLowerCase().includes(threadFilter.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{t('messages.title')}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('messages.subtitle')}</p>
        </div>
        <button
          onClick={() => setShowGroupModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>{t('messages.newGroupBtn')}</span>
        </button>
      </div>

      <div className="sm-messages-grid grid lg:grid-cols-12 gap-5 lg:h-[660px]">
        {/* Left: Conversation List + Quick Start DM (Shown first on mobile unless thread opened) */}
        <div
          className={`${
            mobileShowThread && activeConv ? 'hidden lg:flex' : 'flex'
          } ${
            showInfoPanel && activeConv ? 'lg:col-span-3' : 'lg:col-span-4'
          } sm-chat-full-mobile lg:h-full rounded-2xl sm-glass-card flex-col overflow-hidden`}
        >
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>{t('messages.conversations')} ({conversations.length})</span>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={threadFilter}
                onChange={(e) => setThreadFilter(e.target.value)}
                placeholder={t('messages.searchUsersPlaceholder')}
                className="w-full ps-8 pe-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {!convsLoaded ? (
              <div className="p-3 space-y-3">
                <SkeletonCard lines={2} />
                <SkeletonCard lines={2} />
              </div>
            ) : filteredConvs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">{t('messages.noConversations')}</div>
            ) : (
              filteredConvs.map((c) => {
                const other = getOtherParticipant(c);
                const online = isUserOnline(other?.uid, other?.onlineStatus);
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      setSelectedConvId(c.id);
                      setMobileShowThread(true);
                    }}
                    className={`w-full p-3.5 text-start transition-colors flex items-center gap-3 sm-touch-target ${
                      selectedConvId === c.id
                        ? 'bg-[#725CFF]/10 dark:bg-[#725CFF]/20'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="relative shrink-0">
                      {c.type === 'group' ? (
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#725CFF] to-[#23C6B7] text-white flex items-center justify-center">
                          <Users className="w-4 h-4" />
                        </div>
                      ) : (
                        <>
                          <img
                            src={other?.avatarUrl || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
                            alt={getConversationLabel(c)}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-xl object-cover"
                          />
                          <span
                            className={`absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#161A30] ${
                              online ? 'bg-[#2ECC91]' : 'bg-slate-400'
                            }`}
                          />
                        </>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm truncate">{getConversationLabel(c)}</span>
                        <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                          {c.type === 'group' ? `${c.participantIds.length}` : online ? t('messages.online') : ''}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {c.lastMessage || '...'}
                      </div>
                    </div>
                  </button>
                );
              })
            )}

            {directory.length > 0 && (
              <div className="p-3 space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-400 px-1">{t('messages.startChat')}</div>
                {directory
                  .filter((u) => !threadFilter.trim() || u.username.toLowerCase().includes(threadFilter.toLowerCase()))
                  .slice(0, 6)
                  .map((u) => {
                    const online = isUserOnline(u.uid, u.onlineStatus);
                    return (
                      <button
                        key={u.uid}
                        onClick={() => openOrCreateDm(u)}
                        className="w-full flex items-center justify-between gap-2 p-2 rounded-xl text-xs hover:bg-slate-100 dark:hover:bg-slate-800/70 text-start transition-colors"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="relative shrink-0">
                            <img
                              src={u.avatarUrl || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
                              alt={u.username}
                              referrerPolicy="no-referrer"
                              className="w-6 h-6 rounded-full object-cover"
                            />
                            <span
                              className={`absolute -bottom-0.5 -end-0.5 w-2 h-2 rounded-full ${
                                online ? 'bg-[#2ECC91]' : 'bg-slate-400'
                              }`}
                            />
                          </span>
                          <span className="truncate font-medium">{u.username}</span>
                        </span>
                        <span className="text-[10px] text-[#725CFF] font-semibold">{t('messages.startChat')}</span>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Active Thread (Full-screen viewport on mobile with Back button) */}
        <div
          className={`${
            mobileShowThread && activeConv ? 'flex' : 'hidden lg:flex'
          } ${
            showInfoPanel && activeConv ? 'lg:col-span-6' : 'lg:col-span-8'
          } sm-chat-full-mobile lg:h-full rounded-2xl sm-glass-card flex-col overflow-hidden`}
        >
          {!activeConv ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <AnimatedEmptyState
                title={t('messages.conversations')}
                description={t('messages.selectThread')}
                icon={<Users className="w-6 h-6" />}
              />
            </div>
          ) : (
            <>
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowThread(false)}
                    className="lg:hidden sm-touch-target p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
                    aria-label={t('messages.backToList')}
                    title={t('messages.backToList')}
                  >
                    <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                  </button>
                  <div className="font-semibold text-sm truncate">{getConversationLabel(activeConv)}</div>
                  {activeConv.type === 'direct' && (
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${
                        isUserOnline(getOtherParticipant(activeConv)?.uid, getOtherParticipant(activeConv)?.onlineStatus)
                          ? 'bg-[#2ECC91]/15 text-[#2ECC91]'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {isUserOnline(getOtherParticipant(activeConv)?.uid, getOtherParticipant(activeConv)?.onlineStatus)
                        ? t('messages.online')
                        : t('messages.offline')}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="relative w-28 sm:w-44">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder={t('common.search')}
                      className="w-full ps-8 pe-2 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowInfoPanel((v) => !v)}
                    aria-label={t('messages.infoPanelTitle')}
                    title={t('messages.infoPanelTitle')}
                    className={`hidden lg:flex items-center justify-center p-2 rounded-xl border transition-colors ${
                      showInfoPanel
                        ? 'border-[#725CFF] bg-[#725CFF]/15 text-[#725CFF]'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Info className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {hiddenOlderCount > 0 && (
                  <div className="text-center pb-2">
                    <button
                      onClick={() => setVisibleLimit((v) => v + 35)}
                      className="px-3.5 py-1.5 text-xs font-semibold rounded-full bg-slate-100 dark:bg-slate-800 text-[#725CFF] hover:opacity-80"
                    >
                      {t('messages.loadOlder', { count: hiddenOlderCount })}
                    </button>
                  </div>
                )}

                {filteredMessages.map((m) => {
                  const isMine = m.senderId === firebaseUser?.uid;
                  const readCount = (m.readBy || []).length;
                  const isVoice = m.mediaType?.startsWith('audio/');
                  const isVideo = m.mediaType?.startsWith('video/');
                  const isImage = m.mediaType?.startsWith('image/');

                  return (
                    <motion.div
                      key={m.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16 }}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 space-y-1.5 shadow-xs ${
                          isMine
                            ? 'bg-[#725CFF] text-white'
                            : 'bg-slate-100 dark:bg-[#1E2340] text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4 text-[11px] opacity-80">
                          <span className="font-semibold">{m.senderName}</span>
                          <div className="flex items-center gap-1.5">
                            <button type="button" onClick={() => setReplyTarget(m)} title={t('messages.replyingTo', { name: m.senderName })}>
                              <Reply className="w-3 h-3" />
                            </button>
                            {isMine && !m.deleted && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsg(m);
                                    setText(m.text);
                                  }}
                                  title={t('common.edit')}
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const ok = await confirmDialog({
                                      title: t('common.delete'),
                                      message: t('messages.confirmDelete'),
                                      danger: true,
                                    });
                                    if (ok) {
                                      await updateDoc(doc(db, 'conversations', activeConv.id, 'messages', m.id), {
                                        text: t('messages.deleted'),
                                        deleted: true,
                                        updatedAt: serverTimestamp(),
                                      });
                                    }
                                  }}
                                  title={t('common.delete')}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {m.replyToText && (
                          <div className="text-[11px] opacity-80 border-s-2 border-current ps-2 truncate">
                            {m.replyToText}
                          </div>
                        )}

                        {m.mediaData && isImage && (
                          <img
                            src={m.mediaData}
                            alt={m.mediaName || 'Image'}
                            className="rounded-xl max-h-52 object-contain bg-black/10"
                          />
                        )}

                        {m.mediaData && isVoice && (
                          <div className="flex items-center gap-2 bg-black/15 rounded-xl p-2">
                            <Volume2 className="w-4 h-4 shrink-0" />
                            <audio controls src={m.mediaData} className="h-8 max-w-[220px]" />
                          </div>
                        )}

                        {m.mediaData && isVideo && (
                          <video controls src={m.mediaData} className="rounded-xl max-h-52 w-full bg-black" />
                        )}

                        {m.mediaData && !isImage && !isVoice && !isVideo && (
                          <a
                            href={m.mediaData}
                            download={m.mediaName || 'attachment'}
                            className="inline-flex items-center gap-1.5 text-xs underline bg-black/10 px-2.5 py-1.5 rounded-lg"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>{m.mediaName || 'Download'}</span>
                          </a>
                        )}

                        {m.text && (
                          <div className={`text-sm whitespace-pre-wrap break-words ${m.deleted ? 'italic opacity-75' : ''}`}>
                            {m.text}
                            {m.edited && !m.deleted && <span className="text-[10px] ms-1.5 opacity-75">({t('messages.edited')})</span>}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-3 pt-0.5 text-[10px] opacity-80">
                          <div className="flex items-center gap-1">
                            {['👍', '🔥', '💡'].map((em) => {
                              const count = (m.reactions || []).filter((r) => r.startsWith(`${em}:`)).length;
                              return (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => {
                                    if (!firebaseUser) return;
                                    const tag = `${em}:${firebaseUser.uid}`;
                                    const next = (m.reactions || []).includes(tag)
                                      ? (m.reactions || []).filter((x) => x !== tag)
                                      : [...(m.reactions || []), tag].slice(0, 50);
                                    updateDoc(doc(db, 'conversations', activeConv.id, 'messages', m.id), {
                                      reactions: next,
                                      updatedAt: serverTimestamp(),
                                    });
                                  }}
                                  className="px-1.5 py-0.5 rounded-full bg-black/15 hover:bg-black/25 transition-colors"
                                >
                                  {em} {count > 0 ? count : ''}
                                </button>
                              );
                            })}
                          </div>
                          <div className="flex items-center gap-1.5 font-mono">
                            {m.createdAt ? <span>{formatLocalizedDate(toMillis(m.createdAt), language, dateFormat)}</span> : null}
                            {isMine && (
                              <span className="inline-flex items-center gap-0.5">
                                <CheckCheck className={`w-3.5 h-3.5 ${readCount > 1 ? 'text-[#23C6B7]' : ''}`} />
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {typingName && (
                <div className="px-4 py-1 text-[11px] font-medium text-[#23C6B7]">
                  {t('messages.typing', { name: typingName })}
                </div>
              )}

              <form onSubmit={handleSend} className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 relative">
                {replyTarget && (
                  <div className="flex items-center justify-between text-xs bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl">
                    <span className="truncate">
                      {t('messages.replyingTo', { name: replyTarget.senderName })}: {replyTarget.text}
                    </span>
                    <button type="button" onClick={() => setReplyTarget(null)} className="text-[#FF647C] font-semibold">
                      {t('common.cancel')}
                    </button>
                  </div>
                )}

                {attachment && (
                  <div className="flex items-center justify-between text-xs bg-[#725CFF]/10 text-[#725CFF] dark:text-indigo-300 px-3 py-1.5 rounded-xl">
                    <span className="truncate flex items-center gap-2">
                      {attachment.type.startsWith('image/') ? <ImageIcon className="w-3.5 h-3.5" /> : <Film className="w-3.5 h-3.5" />}
                      {attachment.name}
                    </span>
                    <button type="button" onClick={() => setAttachment(null)} className="text-[#FF647C]">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <AnimatePresence>
                  {showPicker && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      className="sm-emoji-popover absolute bottom-16 start-2 sm:start-3 w-72 sm:w-80 p-3 rounded-2xl sm-glass-modal z-30 space-y-2.5"
                    >
                      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2 text-xs font-semibold">
                        <div className="flex gap-1.5">
                          {(['emojis', 'gifs', 'url'] as const).map((tab) => (
                            <button
                              key={tab}
                              type="button"
                              onClick={() => setPickerTab(tab)}
                              className={`px-2 py-1 rounded-lg ${
                                pickerTab === tab ? 'bg-[#725CFF] text-white' : 'text-slate-500'
                              }`}
                            >
                              {tab === 'emojis'
                                ? t('messages.tabEmojis')
                                : tab === 'gifs'
                                ? t('messages.tabGifs')
                                : t('messages.tabUrlGif')}
                            </button>
                          ))}
                        </div>
                        <button type="button" onClick={() => setShowPicker(false)}>
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {pickerTab === 'emojis' && (
                        <div className="grid grid-cols-6 gap-2">
                          {EMOJI_PALETTE.map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => {
                                setText((prev) => prev + em);
                                setShowPicker(false);
                              }}
                              className="text-xl p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-transform hover:scale-110"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      )}

                      {pickerTab === 'gifs' && (
                        <div className="grid grid-cols-2 gap-2">
                          {STUDY_GIF_STICKERS.map((sticker) => (
                            <button
                              key={sticker.id}
                              type="button"
                              onClick={() => {
                                setShowPicker(false);
                                void sendDirectPayload('', {
                                  data: sticker.url,
                                  type: 'image/svg+xml',
                                  name: sticker.title,
                                });
                              }}
                              className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 hover:ring-2 hover:ring-[#725CFF]"
                            >
                              <img src={sticker.url} alt={sticker.title} className="w-full h-16 object-cover" />
                            </button>
                          ))}
                        </div>
                      )}

                      {pickerTab === 'url' && (
                        <div className="space-y-2">
                          <input
                            type="url"
                            value={gifUrlInput}
                            onChange={(e) => setGifUrlInput(e.target.value)}
                            placeholder={t('messages.pasteGifUrl')}
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const clean = gifUrlInput.trim();
                              if (!clean.startsWith('http')) return;
                              setGifUrlInput('');
                              setShowPicker(false);
                              void sendDirectPayload('', { data: clean, type: 'image/gif', name: 'Animated GIF' });
                            }}
                            className="w-full py-1.5 text-xs font-semibold rounded-lg bg-[#725CFF] text-white"
                          >
                            {t('messages.sendGifBtn')}
                          </button>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPicker((v) => !v)}
                    className="sm-touch-target p-2 sm:p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
                    aria-label={t('messages.emojiAndGifs')}
                    title={t('messages.emojiAndGifs')}
                  >
                    <Smile className="w-4 h-4 text-[#FFB86B]" />
                  </button>

                  <label
                    title={t('messages.attachMedia')}
                    className="sm-touch-target p-2 sm:p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-center shrink-0"
                  >
                    <Paperclip className="w-4 h-4 text-[#23C6B7]" />
                    <input
                      type="file"
                      accept="image/*,video/*,audio/*,.pdf,.txt"
                      className="hidden"
                      onChange={handleFilePick}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={toggleVoiceRecording}
                    title={recording ? t('messages.stopRecording', { sec: recordingSec }) : t('messages.recordVoice')}
                    className={`sm-touch-target p-2 sm:p-2.5 rounded-xl border transition-colors flex items-center justify-center gap-1 text-xs font-semibold shrink-0 ${
                      recording
                        ? 'bg-[#FF647C] text-white border-[#FF647C] animate-pulse'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {recording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-4 h-4 text-[#725CFF]" />}
                    {recording && <span className="font-mono">{recordingSec}s</span>}
                  </button>

                  <input
                    type="text"
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      activeConv.participantIds
                        .filter((id) => id !== firebaseUser?.uid)
                        .forEach((targetUid) => {
                          sendWs({
                            type: 'chat:typing',
                            scope: 'dm',
                            conversationId: activeConv.id,
                            targetUid,
                            isTyping: e.target.value.length > 0,
                          });
                        });
                    }}
                    placeholder={editingMsg ? t('common.edit') : t('messages.typeMessage')}
                    className="flex-1 min-w-0 px-3 sm:px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                  />

                  <button
                    type="submit"
                    disabled={sending}
                    className="sm-touch-target p-2 sm:p-2.5 rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] disabled:opacity-50 flex items-center justify-center shrink-0"
                    aria-label={t('common.send')}
                  >
                    <Send className="w-4 h-4 rtl:rotate-180" />
                  </button>
                </div>
              </form>
            </>
          )}
        </div>

        {/* Desktop Optional Conversation Information Panel */}
        {showInfoPanel && activeConv && (
          <div className="hidden lg:flex lg:col-span-3 h-full rounded-2xl sm-glass-card flex-col p-4 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {t('messages.infoPanelTitle')}
              </span>
              <button
                type="button"
                onClick={() => setShowInfoPanel(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeConv.type === 'direct' ? (
              (() => {
                const peer = getOtherParticipant(activeConv);
                return (
                  <div className="space-y-3 text-center pt-2">
                    <img
                      src={peer?.avatarUrl || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
                      alt={getConversationLabel(activeConv)}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-2xl object-cover mx-auto ring-2 ring-[#725CFF]/25"
                    />
                    <div>
                      <div className="font-bold text-sm">{getConversationLabel(activeConv)}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {t('messages.directChatBadge')}
                      </div>
                    </div>
                    {peer?.university && (
                      <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#101322] p-2.5 rounded-xl">
                        {peer.university} · {peer.fieldOfStudy}
                      </div>
                    )}
                    {peer?.studyGoals && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 text-start bg-slate-50 dark:bg-[#101322] p-2.5 rounded-xl">
                        {peer.studyGoals}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#725CFF] to-[#23C6B7] text-white flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{getConversationLabel(activeConv)}</div>
                    <div className="text-xs text-slate-500">{t('messages.groupChatBadge')}</div>
                  </div>
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums">
                  {t('messages.participantsCount', { count: activeConv.participantIds.length })} ·{' '}
                  {t('messages.totalMessages', { count: messages.length })}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 font-mono tabular-nums">
              {t('messages.totalMessages', { count: messages.length })}
            </div>
          </div>
        )}
      </div>

      {/* New Group Chat Modal */}
      <AnimatePresence>
        {showGroupModal && (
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
              <h3 className="text-lg font-bold">{t('messages.newGroupBtn')}</h3>
              <form onSubmit={handleCreateGroup} className="space-y-4">
                <input
                  type="text"
                  required
                  value={groupTitle}
                  onChange={(e) => setGroupTitle(e.target.value)}
                  placeholder={t('messages.groupTitlePlaceholder')}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#101322]"
                />
                <div className="text-xs text-slate-500">{t('messages.selectMembers')}</div>
                <div className="max-h-48 overflow-y-auto space-y-2 border border-slate-200 dark:border-slate-800 rounded-xl p-2">
                  {directory.map((u) => (
                    <label key={u.uid} className="flex items-center gap-2 text-sm p-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedGroupUids.includes(u.uid)}
                        onChange={(e) =>
                          setSelectedGroupUids((prev) =>
                            e.target.checked ? [...prev, u.uid] : prev.filter((id) => id !== u.uid)
                          )
                        }
                      />
                      <span>{u.username}</span>
                    </label>
                  ))}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowGroupModal(false)}
                    className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb]"
                  >
                    {t('messages.createGroup')}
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
