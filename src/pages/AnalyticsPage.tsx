import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, Clock, Download, Flame, Target } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useThemeAndI18n } from '../contexts/ThemeAndI18nContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { exportAnalyticsPdf } from '../lib/pdfExport';
import { AnimatedCounter, AnimatedEmptyState, MotionButton, MotionCard } from '../components/MotionPrimitives';
import { StudyGoal, StudySessionRecord } from '../types/studymate';

const PIE_COLORS = ['#725CFF', '#23C6B7', '#FFB86B', '#2ECC91', '#FF647C', '#FFB547'];

function extractMillis(rawTs: unknown): number {
  if (rawTs && typeof rawTs === 'object' && 'toMillis' in rawTs && typeof (rawTs as { toMillis?: unknown }).toMillis === 'function') {
    return (rawTs as { toMillis: () => number }).toMillis();
  }
  if (typeof rawTs === 'string') {
    const parsed = new Date(rawTs).getTime();
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

export function AnalyticsPage() {
  const { firebaseUser, profile } = useAuth();
  const { language } = useThemeAndI18n();
  const { t } = useTranslation();

  const [sessions, setSessions] = useState<StudySessionRecord[]>([]);
  const [goals, setGoals] = useState<StudyGoal[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!firebaseUser) return;

    const unsubSessions = onSnapshot(
      query(collection(db, 'studySessions'), where('uid', '==', firebaseUser.uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as StudySessionRecord);
        list.sort((a, b) => extractMillis(b.completedAt) - extractMillis(a.completedAt));
        setSessions(list);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'studySessions')
    );

    const unsubGoals = onSnapshot(
      query(collection(db, 'studyGoals'), where('uid', '==', firebaseUser.uid)),
      (snap) => setGoals(snap.docs.map((d) => d.data() as StudyGoal)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'studyGoals')
    );

    return () => {
      unsubSessions();
      unsubGoals();
    };
  }, [firebaseUser?.uid]);

  const stats = useMemo(() => {
    const now = Date.now();
    const dayMs = 86400_000;
    let dailyMinutes = 0;
    let weeklyMinutes = 0;
    let monthlyMinutes = 0;
    let totalMinutes = 0;

    const dayOrder = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun
    const locale = language === 'ar' ? 'ar-EG' : language === 'fr' ? 'fr-FR' : 'en-US';
    const dayLabelMap = new Map<number, string>();
    // Jan 1 2024 is a Monday (day 1)
    for (let i = 0; i < 7; i++) {
      const refDate = new Date(2024, 0, 1 + i);
      dayLabelMap.set(refDate.getDay(), refDate.toLocaleDateString(locale, { weekday: 'short' }));
    }

    const dayMinutes = new Map<number, number>(dayOrder.map((d) => [d, 0]));
    const subjectMap = new Map<string, number>();

    sessions.forEach((s) => {
      const mins = s.durationMinutes || 0;
      totalMinutes += mins;

      const ms = extractMillis(s.completedAt);
      const age = now - ms;
      if (age <= dayMs) dailyMinutes += mins;
      if (age <= 7 * dayMs) weeklyMinutes += mins;
      if (age <= 30 * dayMs) monthlyMinutes += mins;

      const dow = new Date(ms).getDay();
      dayMinutes.set(dow, (dayMinutes.get(dow) || 0) + mins);

      const subj = s.subject || 'General';
      subjectMap.set(subj, (subjectMap.get(subj) || 0) + mins);
    });

    const weekdayData = dayOrder.map((dow) => ({
      day: dayLabelMap.get(dow) || String(dow),
      minutes: dayMinutes.get(dow) || 0,
    }));
    const subjectTotals = Array.from(subjectMap.entries())
      .map(([subject, minutes]) => ({ subject, minutes }))
      .sort((a, b) => b.minutes - a.minutes);

    const avgSession = sessions.length > 0 ? Math.round(totalMinutes / sessions.length) : 0;
    const mostProductiveDay =
      weekdayData.slice().sort((a, b) => b.minutes - a.minutes)[0]?.day || '—';

    return {
      dailyMinutes,
      weeklyMinutes,
      monthlyMinutes,
      avgSession,
      mostProductiveDay,
      weekdayData,
      subjectTotals,
    };
  }, [sessions, language]);

  const completedGoalsCount = goals.filter((g) => g.status === 'completed').length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{t('analytics.title')}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('analytics.subtitle')}</p>
        </div>

        <MotionButton
          onClick={() => profile && exportAnalyticsPdf(profile, sessions, stats.subjectTotals)}
          disabled={!profile}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          <span>{t('analytics.exportPdfBtn')}</span>
        </MotionButton>
      </div>

      {/* KPI Row */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MotionCard interactive className="p-5 rounded-2xl sm-glass-card sm-glass-card-hover space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t('analytics.totalHours')}</span>
            <Clock className="w-4 h-4 text-[#725CFF]" />
          </div>
          <div className="text-2xl font-bold">
            <AnimatedCounter value={profile?.totalHours ?? 0} decimals={2} suffix={` ${t('common.hoursShort')}`} />
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {t('analytics.todayWeekMonth', {
              today: stats.dailyMinutes,
              week: stats.weeklyMinutes,
              month: stats.monthlyMinutes,
            })}
          </div>
        </MotionCard>

        <MotionCard delay={0.04} interactive className="p-5 rounded-2xl sm-glass-card sm-glass-card-hover space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t('analytics.sessions')}</span>
            <BarChart3 className="w-4 h-4 text-[#2ECC91]" />
          </div>
          <div className="text-2xl font-bold">
            <AnimatedCounter value={profile?.completedSessions ?? sessions.length} />
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {t('analytics.avgSession', { mins: stats.avgSession })}
          </div>
        </MotionCard>

        <MotionCard delay={0.08} interactive className="p-5 rounded-2xl sm-glass-card sm-glass-card-hover space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t('analytics.longestStreak')}</span>
            <Flame className="w-4 h-4 text-[#FF647C]" />
          </div>
          <div className="text-2xl font-bold">
            <AnimatedCounter value={profile?.streakDays ?? 0} suffix={` ${t('common.daysShort')}`} />
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {t('analytics.streakSummary', {
              longest: profile?.longestStreak ?? 0,
              day: stats.mostProductiveDay,
            })}
          </div>
        </MotionCard>

        <MotionCard delay={0.12} interactive className="p-5 rounded-2xl sm-glass-card sm-glass-card-hover space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t('analytics.goalsProgress')}</span>
            <Target className="w-4 h-4 text-[#FFB86B]" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums">
            {completedGoalsCount}/{goals.length}
          </div>
          <div className="text-xs text-slate-500">{t('analytics.milestonesCompleted')}</div>
        </MotionCard>
      </div>

      {/* Interactive Charts */}
      <div className="grid lg:grid-cols-12 gap-6">
        <MotionCard delay={0.08} className="lg:col-span-7 p-6 rounded-2xl sm-glass-card space-y-4">
          <h3 className="text-base font-bold">{t('analytics.weekdayChart')}</h3>
          {loading ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              {t('analytics.loadingChart')}
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.weekdayData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.15} />
                  <XAxis dataKey="day" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="minutes" fill="#725CFF" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </MotionCard>

        <MotionCard delay={0.12} className="lg:col-span-5 p-6 rounded-2xl sm-glass-card space-y-4">
          <h3 className="text-base font-bold">{t('analytics.bySubject')}</h3>
          {stats.subjectTotals.length === 0 ? (
            <AnimatedEmptyState title={t('common.noData')} description={t('analytics.noSessions')} />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stats.subjectTotals}
                    dataKey="minutes"
                    nameKey="subject"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {stats.subjectTotals.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </MotionCard>
      </div>

      {/* Verified Session History */}
      <MotionCard delay={0.15} className="sm-responsive-table-wrap rounded-2xl sm-glass-card overflow-x-auto">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 font-bold text-sm">
          {t('analytics.recentSessions')}
        </div>
        <table className="w-full text-sm text-start">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
            <tr>
              <th className="py-3 px-4 text-start font-medium">{t('analytics.subjectCol')}</th>
              <th className="py-3 px-4 text-end font-medium">{t('analytics.durationCol')}</th>
              <th className="py-3 px-4 text-end font-medium">{t('analytics.xpCol')}</th>
              <th className="py-3 px-4 text-end font-medium">{t('analytics.attestationCol')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {sessions.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                  {t('analytics.noSessions')}
                </td>
              </tr>
            ) : (
              sessions.map((s) => (
                <tr key={s.id}>
                  <td className="py-3 px-4 font-medium">{s.subject}</td>
                  <td className="py-3 px-4 text-end font-mono tabular-nums">
                    {s.durationMinutes} {t('common.minutesShort')}
                  </td>
                  <td className="py-3 px-4 text-end font-mono tabular-nums text-[#2ECC91] font-semibold">
                    +{s.pointsAwarded} {t('common.pointsShort')}
                  </td>
                  <td className="py-3 px-4 text-end font-mono text-xs text-slate-400">
                    {s.verificationSignature.slice(0, 12)}...
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </MotionCard>
    </div>
  );
}
