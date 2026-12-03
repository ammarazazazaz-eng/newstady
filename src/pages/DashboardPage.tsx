import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Award,
  Calendar as CalendarIcon,
  Clock,
  Compass,
  Flame,
  Plus,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useThemeAndI18n } from '../contexts/ThemeAndI18nContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getLevelProgress } from '../lib/gamification';
import { formatLocalizedDate, formatLocalizedNumber } from '../lib/i18n';
import { AnimatedCounter, AnimatedEmptyState, MotionButton, MotionCard, MotionProgressBar, SkeletonCard } from '../components/MotionPrimitives';
import { CalendarEvent, PageRoute, StudyGoal, StudyRoom } from '../types/studymate';

interface DashboardPageProps {
  onNavigate: (route: PageRoute) => void;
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

export function DashboardPage({ onNavigate, onEnterRoom }: DashboardPageProps) {
  const { t } = useTranslation();
  const { firebaseUser, profile, privateSettings } = useAuth();
  const { language, dateFormat } = useThemeAndI18n();
  const [rooms, setRooms] = useState<StudyRoom[]>([]);
  const [goals, setGoals] = useState<StudyGoal[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!firebaseUser) return;

    const unsubRooms = onSnapshot(
      query(collection(db, 'rooms'), where('privacy', '==', 'public')),
      (snap) => {
        const sorted = snap.docs
          .map((d) => d.data() as StudyRoom)
          .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt))
          .slice(0, 4);
        setRooms(sorted);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'rooms')
    );

    const unsubGoals = onSnapshot(
      query(collection(db, 'studyGoals'), where('uid', '==', firebaseUser.uid)),
      (snap) => {
        const sorted = snap.docs
          .map((d) => d.data() as StudyGoal)
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
          .slice(0, 4);
        setGoals(sorted);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'studyGoals')
    );

    const unsubEvents = onSnapshot(
      query(collection(db, 'calendarEvents'), where('uid', '==', firebaseUser.uid)),
      (snap) => {
        const sorted = snap.docs
          .map((d) => d.data() as CalendarEvent)
          .sort((a, b) => toMillis(a.startTime) - toMillis(b.startTime))
          .slice(0, 4);
        setEvents(sorted);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'calendarEvents')
    );

    return () => {
      unsubRooms();
      unsubGoals();
      unsubEvents();
    };
  }, [firebaseUser?.uid]);

  const points = profile?.totalPoints ?? 0;
  const levelStats = getLevelProgress(points);
  const dailyGoalMinutes = privateSettings?.dailyGoalMinutes ?? 60;

  return (
    <div className="space-y-8">
      {/* Greeting & Quick Launch */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold tracking-tight">
            {t('dashboard.greeting', { name: profile?.username || 'Scholar' })}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {profile?.studyGoals || t('dashboard.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <MotionButton
            onClick={() => onNavigate('ai')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl sm-glass-card sm-glass-card-hover whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-[#725CFF]" />
            <span>{t('dashboard.openAiTutor')}</span>
          </MotionButton>
          <MotionButton
            onClick={() => onNavigate('discover')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] shadow-md shadow-[#725CFF]/25 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t('dashboard.joinLiveRoom')}</span>
          </MotionButton>
        </div>
      </div>

      {/* Key Metrics Row (Animated Counters + Tabular Numerals) */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MotionCard delay={0.02} interactive className="p-5 rounded-2xl sm-glass-card sm-glass-card-hover space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t('dashboard.studyHours')}</span>
            <Clock className="w-4 h-4 text-[#725CFF]" />
          </div>
          <div className="text-2xl font-bold">
            <AnimatedCounter value={profile?.totalHours ?? 0} decimals={1} suffix={` ${t('common.hoursShort')}`} />
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {formatLocalizedNumber(profile?.completedSessions ?? 0, language)} {t('dashboard.completedSessions')}
          </div>
        </MotionCard>

        <MotionCard delay={0.06} interactive className="p-5 rounded-2xl sm-glass-card sm-glass-card-hover space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t('dashboard.totalPoints')}</span>
            <Award className="w-4 h-4 text-[#FFB86B]" />
          </div>
          <div className="text-2xl font-bold">
            <AnimatedCounter value={points} suffix={` ${t('common.pointsShort')}`} />
          </div>
          <MotionProgressBar percent={levelStats.percent} className="w-full h-1.5 rounded-full bg-slate-200/70 dark:bg-slate-800/80 overflow-hidden" />
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t('dashboard.levelBadge', { level: levelStats.current.name })}
          </div>
        </MotionCard>

        <MotionCard delay={0.1} interactive className="p-5 rounded-2xl sm-glass-card sm-glass-card-hover space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t('dashboard.currentStreak')}</span>
            <Flame className="w-4 h-4 text-[#FF647C]" />
          </div>
          <div className="text-2xl font-bold">
            <AnimatedCounter value={profile?.streakDays ?? 0} suffix={` ${t('common.daysShort')}`} />
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {t('analytics.longestStreak')}: {profile?.longestStreak ?? 0}{t('common.daysShort')}
          </div>
        </MotionCard>

        <MotionCard delay={0.14} interactive className="p-5 rounded-2xl sm-glass-card sm-glass-card-hover space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t('dashboard.dailyTarget', { mins: dailyGoalMinutes })}</span>
            <Target className="w-4 h-4 text-[#23C6B7]" />
          </div>
          <div className="text-2xl font-bold">
            <AnimatedCounter value={dailyGoalMinutes} suffix={` ${t('common.minutesShort')}`} />
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {profile?.badges?.length ?? 0} {t('nav.achievements')}
          </div>
        </MotionCard>
      </div>

      {/* Main Split: Active Public Study Rooms + Goals & Schedule */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold">{t('dashboard.activeRooms')}</h3>
            <button
              onClick={() => onNavigate('discover')}
              className="text-xs font-semibold text-[#725CFF] hover:underline inline-flex items-center gap-1"
            >
              <span>{t('dashboard.viewAllRooms')}</span>
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          </div>

          {loading ? (
            <div className="grid sm:grid-cols-2 gap-4">
              <SkeletonCard lines={3} />
              <SkeletonCard lines={3} />
            </div>
          ) : rooms.length === 0 ? (
            <AnimatedEmptyState
              title={t('dashboard.activeRooms')}
              description={t('dashboard.noRooms')}
              icon={<Compass className="w-6 h-6" />}
              action={
                <button
                  onClick={() => onNavigate('discover')}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#725CFF] text-white"
                >
                  {t('rooms.createRoomBtn')}
                </button>
              }
            />
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {rooms.map((room, i) => (
                <MotionCard
                  key={room.id}
                  interactive
                  delay={i * 0.04}
                  className="p-4 rounded-2xl sm-glass-card sm-glass-card-hover flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-1.5">
                    <div className="text-xs text-[#23C6B7] font-semibold">
                      {t(`rooms.types.${room.roomType}`, { defaultValue: room.roomType })} · {room.subject}
                    </div>
                    <div className="font-bold text-base truncate">{room.name}</div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {room.description || room.studyGoal || room.hostName}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-white/10">
                    <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 font-mono tabular-nums">
                      <Users className="w-3.5 h-3.5 text-[#725CFF]" />
                      {room.activeCount}/{room.capacity}
                    </span>
                    <MotionButton
                      onClick={() => onEnterRoom(room.id)}
                      className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb]"
                    >
                      {t('dashboard.enterRoom')}
                    </MotionButton>
                  </div>
                </MotionCard>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          {/* Study Goals */}
          <MotionCard delay={0.08} className="p-5 rounded-2xl sm-glass-card space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{t('dashboard.activeGoals')}</h3>
              <button
                onClick={() => onNavigate('planner')}
                className="text-xs font-semibold text-[#725CFF] hover:underline"
              >
                {t('nav.planner')}
              </button>
            </div>
            {goals.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('dashboard.noGoals')}</p>
            ) : (
              <div className="space-y-3">
                {goals.map((g) => (
                  <div key={g.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="truncate">{g.title}</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {g.completedMinutes}/{g.targetMinutes}{t('common.minutesShort')}
                      </span>
                    </div>
                    <MotionProgressBar
                      percent={Math.min(100, Math.round((g.completedMinutes / Math.max(1, g.targetMinutes)) * 100))}
                      className="h-1.5 rounded-full bg-slate-200/70 dark:bg-slate-800/80 overflow-hidden"
                      barClassName="h-full bg-[#2ECC91]"
                    />
                  </div>
                ))}
              </div>
            )}
          </MotionCard>

          {/* Upcoming Calendar Sessions */}
          <MotionCard delay={0.12} className="p-5 rounded-2xl sm-glass-card space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{t('dashboard.upcomingEvents')}</h3>
              <button
                onClick={() => onNavigate('calendar')}
                className="text-xs font-semibold text-[#725CFF] hover:underline"
              >
                {t('nav.calendar')}
              </button>
            </div>
            {events.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('dashboard.noEvents')}</p>
            ) : (
              <div className="space-y-3">
                {events.map((ev) => (
                  <div key={ev.id} className="flex items-start gap-3 text-xs">
                    <CalendarIcon className="w-4 h-4 text-[#725CFF] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold truncate">{ev.title}</div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {ev.subject} · {formatLocalizedDate(ev.startTime, language, dateFormat)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </MotionCard>
        </div>
      </div>
    </div>
  );
}
