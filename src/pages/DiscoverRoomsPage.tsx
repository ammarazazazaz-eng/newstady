import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Compass, KeyRound, Lock, Plus, Search, Users, X } from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { COUNTRIES, getCountryFlag } from '../lib/i18n';
import { assetUrl } from '../lib/runtimeConfig';
import { AnimatedEmptyState, MotionButton, MotionCard, SkeletonCard } from '../components/MotionPrimitives';
import { RoomType, StudyRoom } from '../types/studymate';

const ROOM_TYPES: RoomType[] = [
  'Silent Study',
  'Group Study',
  'Exam Prep',
  'Language Learning',
  'Programming',
  'University Study',
];

const ROOM_COVERS = [
  assetUrl('src/assets/images/room_silent_library_1796245667657.jpg'),
  assetUrl('src/assets/images/room_coding_lab_1796245666863.jpg'),
  assetUrl('src/assets/images/room_exam_prep_1796245667609.jpg'),
];

interface DiscoverRoomsPageProps {
  onEnterRoom: (roomId: string) => void;
}

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  const d = new Date(val as string | number);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

export function DiscoverRoomsPage({ onEnterRoom }: DiscoverRoomsPageProps) {
  const { t } = useTranslation();
  const { firebaseUser, profile, isVerified } = useAuth();
  const { showToast } = useToast();

  const [rooms, setRooms] = useState<StudyRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [inviteError, setInviteError] = useState('');

  // Create room modal state
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('');
  const [roomType, setRoomType] = useState<RoomType>('Group Study');
  const [privacy, setPrivacy] = useState<'public' | 'private'>('public');
  const [capacity, setCapacity] = useState(12);
  const [studyGoal, setStudyGoal] = useState('');
  const [country, setCountry] = useState(profile?.country || 'International');
  const [language, setLanguage] = useState('English');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    if (!firebaseUser) return;
    const q = query(collection(db, 'rooms'), where('privacy', '==', 'public'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const pubRooms = snap.docs.map((d) => d.data() as StudyRoom);
        setRooms((prev) => {
          const map = new Map<string, StudyRoom>();
          for (const r of prev.filter((x) => x.hostId === firebaseUser.uid)) map.set(r.id, r);
          for (const r of pubRooms) map.set(r.id, r);
          return Array.from(map.values()).sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
        });
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'rooms')
    );

    const qMine = query(collection(db, 'rooms'), where('hostId', '==', firebaseUser.uid));
    const unsubMine = onSnapshot(
      qMine,
      (snap) => {
        const myRooms = snap.docs.map((d) => d.data() as StudyRoom);
        setRooms((prev) => {
          const map = new Map<string, StudyRoom>();
          for (const r of prev) map.set(r.id, r);
          for (const r of myRooms) map.set(r.id, r);
          return Array.from(map.values()).sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'rooms')
    );

    return () => {
      unsub();
      unsubMine();
    };
  }, [firebaseUser?.uid]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (!isVerified) {
      setCreateError(t('common.verifyEmailBanner'));
      return;
    }

    setCreating(true);
    setCreateError('');
    const roomId = makeSafeId('room');
    const inviteCode = Math.random().toString(36).slice(2, 8).toUpperCase();
    const coverIndex = roomType === 'Silent Study' ? 0 : roomType === 'Programming' ? 1 : 2;

    const payload = {
      id: roomId,
      name: name.trim().slice(0, 80),
      description: description.trim().slice(0, 400),
      subject: subject.trim().slice(0, 60),
      roomType,
      privacy,
      inviteCode,
      capacity: Math.min(50, Math.max(2, Number(capacity || 10))),
      studyGoal: studyGoal.trim().slice(0, 200),
      hostId: firebaseUser.uid,
      hostName: profile.username.slice(0, 40),
      coverImage: ROOM_COVERS[coverIndex],
      country: country.slice(0, 80),
      language: language.slice(0, 40),
      timerMode: 'focus',
      timerDurationSec: 25 * 60,
      timerRemainingSec: 25 * 60,
      timerRunning: false,
      timerStartedAtMs: 0,
      activeCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'rooms', roomId), payload);
      setShowCreate(false);
      setName('');
      setDescription('');
      setSubject('');
      setStudyGoal('');
      showToast(t('rooms.createdSuccess'), 'success');
      onEnterRoom(roomId);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setCreating(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError('');
    const trimmed = inviteCodeInput.trim();
    if (!trimmed) return;

    if (trimmed.startsWith('room_')) {
      onEnterRoom(trimmed);
      return;
    }

    try {
      const snap = await getDocs(query(collection(db, 'rooms'), where('privacy', '==', 'public')));
      const found = snap.docs
        .map((d) => d.data() as StudyRoom)
        .find((r) => r.inviteCode.toUpperCase() === trimmed.toUpperCase());
      if (found) {
        onEnterRoom(found.id);
      } else {
        setInviteError(t('rooms.invalidCode'));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'rooms');
    }
  };

  const filteredRooms = rooms.filter((r) => {
    const matchesType = typeFilter === 'all' || r.roomType === typeFilter;
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      r.name.toLowerCase().includes(q) ||
      r.subject.toLowerCase().includes(q) ||
      r.country.toLowerCase().includes(q) ||
      r.hostName.toLowerCase().includes(q);
    return matchesType && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{t('rooms.discoverTitle')}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('rooms.discoverSubtitle')}</p>
        </div>
        <MotionButton
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] shadow-md shadow-[#725CFF]/25 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{t('rooms.createRoomBtn')}</span>
        </MotionButton>
      </div>

      {/* Filters & Invite Code */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('rooms.searchPlaceholder')}
              className="w-full ps-9 pe-3 py-2 text-sm rounded-xl sm-glass-card"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl sm-glass-card"
          >
            <option value="all">{t('rooms.allTypes')}</option>
            {ROOM_TYPES.map((rt) => (
              <option key={rt} value={rt}>
                {t(`rooms.types.${rt}`)}
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={handleJoinByCode} className="lg:col-span-4 flex items-center gap-2">
          <div className="relative flex-1">
            <KeyRound className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={inviteCodeInput}
              onChange={(e) => setInviteCodeInput(e.target.value)}
              placeholder={t('rooms.joinCodePlaceholder')}
              className="w-full ps-9 pe-3 py-2 text-sm rounded-xl sm-glass-card"
            />
          </div>
          <MotionButton
            type="submit"
            className="px-3.5 py-2 text-xs font-semibold rounded-xl sm-glass-card sm-glass-card-hover whitespace-nowrap"
          >
            {t('rooms.joinByCodeBtn')}
          </MotionButton>
        </form>
      </div>

      {inviteError && <div className="text-xs text-[#FF647C] font-medium">{inviteError}</div>}

      {/* Room Grid */}
      {loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
        </div>
      ) : filteredRooms.length === 0 ? (
        <AnimatedEmptyState
          title={t('rooms.emptyTitle')}
          description={t('rooms.emptyDesc')}
          icon={<Compass className="w-6 h-6" />}
          action={
            <button
              onClick={() => setShowCreate(true)}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#725CFF] text-white"
            >
              {t('rooms.createRoomBtn')}
            </button>
          }
        />
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredRooms.map((room, idx) => (
            <MotionCard
              key={room.id}
              interactive
              delay={Math.min(0.25, idx * 0.04)}
              className="rounded-2xl overflow-hidden sm-glass-card sm-glass-card-hover flex flex-col"
            >
              <div className="aspect-[16/9] bg-slate-200 dark:bg-slate-800 relative overflow-hidden">
                <img
                  src={room.coverImage || ROOM_COVERS[0]}
                  alt={room.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-3 start-3 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-950/75 text-white backdrop-blur-xs">
                  {t(`rooms.types.${room.roomType}`, { defaultValue: room.roomType })}
                </span>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-[#23C6B7]">{room.subject}</span>
                    {room.privacy === 'private' && (
                      <span className="inline-flex items-center gap-1 text-[#FFB86B]">
                        <Lock className="w-3 h-3" /> {t('rooms.privateBadge')}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold truncate">{room.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                    {room.description || room.studyGoal || room.hostName}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 truncate">
                    <span>{getCountryFlag(room.country)}</span>
                    <span>{room.language}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Users className="w-3.5 h-3.5 text-[#725CFF]" />
                      {room.activeCount}/{room.capacity}
                    </span>
                  </div>
                  <button
                    onClick={() => onEnterRoom(room.id)}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] whitespace-nowrap shrink-0"
                  >
                    {t('rooms.enterRoom')}
                  </button>
                </div>
              </div>
            </MotionCard>
          ))}
        </div>
      )}

      {/* Create Room Modal */}
      <AnimatePresence>
        {showCreate && (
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
              className="w-full max-w-lg rounded-2xl sm-glass-modal p-6 space-y-5 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold">{t('rooms.modalTitle')}</h3>
                <button
                  onClick={() => setShowCreate(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateRoom} className="space-y-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">{t('rooms.roomName')}</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('rooms.roomNamePlaceholder')}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">{t('rooms.subject')}</label>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder={t('rooms.subjectPlaceholder')}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">{t('rooms.roomType')}</label>
                    <select
                      value={roomType}
                      onChange={(e) => setRoomType(e.target.value as RoomType)}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                    >
                      {ROOM_TYPES.map((rt) => (
                        <option key={rt} value={rt}>
                          {t(`rooms.types.${rt}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">{t('rooms.privacy')}</label>
                    <select
                      value={privacy}
                      onChange={(e) => setPrivacy(e.target.value as 'public' | 'private')}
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
                      value={capacity}
                      onChange={(e) => setCapacity(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322] font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">{t('settings.languageLabel')}</label>
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                    >
                      <option value="English">English</option>
                      <option value="Arabic">العربية</option>
                      <option value="French">Français</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium">{t('profile.countryLabel')}</label>
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.name}>
                        {c.flag} {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium">{t('rooms.studyGoal')}</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={studyGoal}
                    onChange={(e) => setStudyGoal(e.target.value)}
                    placeholder={t('rooms.studyGoalPlaceholder')}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium">{t('rooms.description')}</label>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t('rooms.descriptionPlaceholder')}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                  />
                </div>

                {createError && <div className="text-xs text-[#FF647C]">{createError}</div>}

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] disabled:opacity-60"
                  >
                    {creating ? t('rooms.creating') : t('rooms.createRoomBtn')}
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
