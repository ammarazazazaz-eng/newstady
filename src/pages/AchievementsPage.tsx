import React from 'react';
import { useTranslation } from 'react-i18next';
import { Award, CheckCircle2, Lock, Sparkles, Target, Trophy } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useThemeAndI18n } from '../contexts/ThemeAndI18nContext';
import { BADGE_DEFINITIONS, getLevelProgress, LEVEL_TIERS } from '../lib/gamification';
import {
  AnimatedCounter,
  MotionButton,
  MotionCard,
  MotionProgressBar,
  triggerCelebrationConfetti,
} from '../components/MotionPrimitives';

export function AchievementsPage() {
  const { profile } = useAuth();
  const { reducedMotion } = useThemeAndI18n();
  const { t } = useTranslation();

  const points = profile?.totalPoints ?? 0;
  const levelInfo = getLevelProgress(points);
  const unlockedSet = new Set(profile?.badges || []);

  const dailyMissions = [
    {
      title: t('achievements.missions.oneSession'),
      done: (profile?.completedSessions ?? 0) >= 1,
      reward: `+50 ${t('common.pointsShort')}`,
    },
    {
      title: t('achievements.missions.joinGroup'),
      done: unlockedSet.has('Team Player'),
      reward: `+25 ${t('common.pointsShort')}`,
    },
    {
      title: t('achievements.missions.keepStreak'),
      done: (profile?.streakDays ?? 0) >= 1,
      reward: `+10 ${t('common.pointsShort')}`,
    },
  ];

  const weeklyChallenges = [
    {
      title: t('achievements.challenges.fiveSessions'),
      progress: Math.min(5, profile?.completedSessions ?? 0),
      target: 5,
      reward: t('achievements.badges.Focus Master.name'),
    },
    {
      title: t('achievements.challenges.tenHours'),
      progress: Math.min(10, Number((profile?.totalHours ?? 0).toFixed(1))),
      target: 10,
      reward: t('achievements.badges.Study Marathon.name'),
    },
    {
      title: t('achievements.challenges.sevenStreak'),
      progress: Math.min(7, profile?.streakDays ?? 0),
      target: 7,
      reward: t('achievements.badges.7-Day Streak.name'),
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{t('achievements.title')}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('achievements.subtitle')}</p>
        </div>

        <MotionButton
          onClick={() => triggerCelebrationConfetti(reducedMotion)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-[#725CFF] to-[#23C6B7] text-white shadow-sm"
        >
          <Sparkles className="w-4 h-4" />
          <span>{t('achievements.celebrateBtn')}</span>
        </MotionButton>
      </div>

      {/* Level & Experience Card */}
      <MotionCard className="p-6 rounded-2xl sm-glass-card space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#FFB86B]/15 text-[#d98424] dark:text-[#FFB86B] flex items-center justify-center">
              <Trophy className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{t('achievements.currentTier')}</div>
              <div className="text-xl font-bold">{levelInfo.current.name}</div>
            </div>
          </div>
          <div className="text-end">
            <div className="text-2xl font-bold text-[#725CFF] dark:text-[#9c8cff]">
              <AnimatedCounter value={points} suffix={` ${t('common.pointsShort')}`} />
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              {levelInfo.pointsToNext > 0
                ? t('achievements.nextLevel', {
                    level: LEVEL_TIERS.find((x) => x.minPoints > levelInfo.current.minPoints)?.name || '',
                    pts: levelInfo.pointsToNext,
                  })
                : t('achievements.maxLevel')}
            </div>
          </div>
        </div>

        <MotionProgressBar percent={levelInfo.percent} className="h-2.5 rounded-full bg-slate-200/70 dark:bg-slate-800/80 overflow-hidden" />

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2">
          {LEVEL_TIERS.map((tier) => {
            const reached = points >= tier.minPoints;
            return (
              <div
                key={tier.name}
                className={`p-2.5 rounded-xl border text-xs ${
                  reached
                    ? 'border-[#725CFF]/40 bg-[#725CFF]/10'
                    : 'border-slate-200 dark:border-slate-800 opacity-60'
                }`}
              >
                <div className="font-semibold">{tier.name}</div>
                <div className="font-mono tabular-nums text-slate-500">
                  {tier.minPoints} {t('common.pointsShort')}
                </div>
              </div>
            );
          })}
        </div>
      </MotionCard>

      {/* Daily Missions & Weekly Challenges */}
      <div className="grid lg:grid-cols-2 gap-6">
        <MotionCard delay={0.05} className="p-5 rounded-2xl sm-glass-card space-y-4">
          <div className="flex items-center gap-2 font-bold text-base">
            <Target className="w-4 h-4 text-[#725CFF]" />
            <span>{t('achievements.dailyMissions')}</span>
          </div>
          <div className="space-y-3">
            {dailyMissions.map((m) => (
              <div
                key={m.title}
                className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/70 dark:border-white/10 bg-white/40 dark:bg-slate-900/35 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      m.done ? 'text-[#2ECC91]' : 'text-slate-300 dark:text-slate-700'
                    }`}
                  />
                  <span className={m.done ? 'font-semibold' : 'text-slate-600 dark:text-slate-300'}>
                    {m.title}
                  </span>
                </div>
                <span className="font-mono text-[#725CFF] dark:text-[#9c8cff] shrink-0">{m.reward}</span>
              </div>
            ))}
          </div>
        </MotionCard>

        <MotionCard delay={0.1} className="p-5 rounded-2xl sm-glass-card space-y-4">
          <div className="flex items-center gap-2 font-bold text-base">
            <Award className="w-4 h-4 text-[#FFB86B]" />
            <span>{t('achievements.weeklyChallenges')}</span>
          </div>
          <div className="space-y-3">
            {weeklyChallenges.map((c) => {
              const pct = Math.min(100, Math.round((c.progress / c.target) * 100));
              return (
                <div key={c.title} className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{c.title}</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {c.progress}/{c.target} · {c.reward}
                    </span>
                  </div>
                  <MotionProgressBar
                    percent={pct}
                    className="h-1.5 rounded-full bg-slate-200/70 dark:bg-slate-800/80 overflow-hidden"
                    barClassName="h-full bg-[#FFB86B]"
                  />
                </div>
              );
            })}
          </div>
        </MotionCard>
      </div>

      {/* All Badges Grid */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold">
          {t('achievements.unlockedCount', { unlocked: unlockedSet.size, total: BADGE_DEFINITIONS.length })}
        </h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {BADGE_DEFINITIONS.map((b, idx) => {
            const unlocked = unlockedSet.has(b.id);
            return (
              <MotionCard
                key={b.id}
                delay={Math.min(0.24, idx * 0.03)}
                interactive={unlocked}
                onClick={unlocked ? () => triggerCelebrationConfetti(reducedMotion) : undefined}
                className={`p-5 rounded-2xl border space-y-2 backdrop-blur-xl transition-all ${
                  unlocked
                    ? 'border-[#2ECC91]/55 sm-glass-card sm-glass-card-hover cursor-pointer'
                    : 'border-slate-200/70 dark:border-white/10 bg-white/45 dark:bg-[#12162A]/55 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between">
                  {unlocked ? (
                    <Award className="w-5 h-5 text-[#2ECC91]" />
                  ) : (
                    <Lock className="w-4 h-4 text-slate-400" />
                  )}
                  <span className="text-[11px] font-medium text-slate-500">
                    {t(`achievements.tiers.${b.tier}`)} · {unlocked ? t('achievements.unlocked') : t('achievements.locked')}
                  </span>
                </div>
                <div className="font-bold text-sm">{t(`achievements.badges.${b.id}.name`)}</div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t(`achievements.badges.${b.id}.desc`)}
                </p>
              </MotionCard>
            );
          })}
        </div>
      </div>
    </div>
  );
}
