import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EyeOff, Flame, Trophy } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { COUNTRIES, getCountryFlag, REGIONAL_COMMUNITIES } from '../lib/i18n';
import { assetUrl } from '../lib/runtimeConfig';
import { AnimatedCounter, AnimatedEmptyState, MotionCard } from '../components/MotionPrimitives';
import { UserPublicProfile } from '../types/studymate';

export function LeaderboardPage() {
  const { firebaseUser, profile, updateUserProfile } = useAuth();
  const { t } = useTranslation();

  const [students, setStudents] = useState<UserPublicProfile[]>([]);
  const [inFriendUids, setInFriendUids] = useState<string[]>([]);
  const [outFriendUids, setOutFriendUids] = useState<string[]>([]);
  const [metric, setMetric] = useState<'totalPoints' | 'totalHours' | 'completedSessions' | 'streakDays'>('totalPoints');
  const [scopeFilter, setScopeFilter] = useState<'global' | 'country' | 'region' | 'university' | 'friends'>('global');
  const [selectedCountry, setSelectedCountry] = useState(profile?.country || 'all');
  const [selectedRegion, setSelectedRegion] = useState(profile?.regionalCommunity || 'all');

  useEffect(() => {
    if (!firebaseUser) return;

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), where('hideFromLeaderboard', '==', false)),
      (snap) => {
        setStudents(snap.docs.map((d) => d.data() as UserPublicProfile));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubIn = onSnapshot(
      query(collection(db, 'friendRequests'), where('toUid', '==', firebaseUser.uid)),
      (snap) => {
        setInFriendUids(
          snap.docs
            .map((d) => d.data())
            .filter((data) => data.status === 'accepted')
            .map((data) => String(data.fromUid))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
    );

    const unsubOut = onSnapshot(
      query(collection(db, 'friendRequests'), where('fromUid', '==', firebaseUser.uid)),
      (snap) => {
        setOutFriendUids(
          snap.docs
            .map((d) => d.data())
            .filter((data) => data.status === 'accepted')
            .map((data) => String(data.toUid))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
    );

    return () => {
      unsubUsers();
      unsubIn();
      unsubOut();
    };
  }, [firebaseUser?.uid]);

  const friendUids = new Set([...inFriendUids, ...outFriendUids]);

  const filtered = students
    .filter((s) => {
      if (scopeFilter === 'country') {
        return selectedCountry === 'all' || s.country === selectedCountry;
      }
      if (scopeFilter === 'region') {
        return selectedRegion === 'all' || s.regionalCommunity === selectedRegion;
      }
      if (scopeFilter === 'university') {
        return !profile?.university || s.university === profile.university;
      }
      if (scopeFilter === 'friends') {
        return s.uid === firebaseUser?.uid || friendUids.has(s.uid);
      }
      return true;
    })
    .sort((a, b) => (b[metric] || 0) - (a[metric] || 0));

  const podium = filtered.slice(0, 3);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{t('leaderboard.title')}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('leaderboard.subtitle')}</p>
        </div>

        <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl sm-glass-card text-xs font-medium cursor-pointer">
          <EyeOff className="w-4 h-4 text-slate-500" />
          <input
            type="checkbox"
            checked={Boolean(profile?.hideFromLeaderboard)}
            onChange={(e) => updateUserProfile({ hideFromLeaderboard: e.target.checked })}
          />
          <span>{t('leaderboard.hideRanking')}</span>
        </label>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl sm-glass-card">
          {[
            { id: 'global' as const, label: t('leaderboard.tabGlobal') },
            { id: 'country' as const, label: t('leaderboard.tabCountry') },
            { id: 'region' as const, label: t('leaderboard.tabRegional') },
            { id: 'university' as const, label: t('leaderboard.tabUniversity') },
            { id: 'friends' as const, label: t('leaderboard.tabFriends') },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setScopeFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                scopeFilter === tab.id
                  ? 'bg-[#725CFF] text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {scopeFilter === 'country' && (
            <select
              value={selectedCountry}
              onChange={(e) => setSelectedCountry(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl sm-glass-card"
            >
              <option value="all">{t('leaderboard.allCountries')}</option>
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.name}>
                  {c.flag} {c.name}
                </option>
              ))}
            </select>
          )}
          {scopeFilter === 'region' && (
            <select
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl sm-glass-card"
            >
              <option value="all">{t('leaderboard.allRegions')}</option>
              {REGIONAL_COMMUNITIES.map((rc) => (
                <option key={rc} value={rc}>
                  {rc}
                </option>
              ))}
            </select>
          )}
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as typeof metric)}
            className="px-3 py-2 text-xs font-semibold rounded-xl sm-glass-card"
          >
            <option value="totalPoints">{t('leaderboard.metricPoints')}</option>
            <option value="totalHours">{t('leaderboard.metricHours')}</option>
            <option value="completedSessions">{t('leaderboard.metricSessions')}</option>
            <option value="streakDays">{t('leaderboard.metricStreak')}</option>
          </select>
        </div>
      </div>

      {/* Top 3 Podium */}
      {podium.length > 0 && (
        <div className="grid md:grid-cols-3 gap-4">
          {podium.map((student, idx) => (
            <MotionCard
              key={student.uid}
              delay={idx * 0.06}
              interactive
              className={`p-5 rounded-2xl sm-glass-card sm-glass-card-hover flex flex-col items-center text-center space-y-3 ${
                idx === 0
                  ? 'border-[#FFB86B] ring-1 ring-[#FFB86B]/30 shadow-md'
                  : ''
              }`}
            >
              <div
                className={`flex items-center gap-1.5 text-xs font-bold ${
                  idx === 0 ? 'text-[#d98424] dark:text-[#FFB86B]' : 'text-[#725CFF]'
                }`}
              >
                <Trophy className="w-4 h-4" />
                <span>#{idx + 1}</span>
              </div>
              <img
                src={student.avatarUrl || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
                alt={student.username}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover border-2 border-[#725CFF]/30"
              />
              <div>
                <div className="font-bold text-base">
                  {getCountryFlag(student.country)} {student.username}
                  {student.uid === firebaseUser?.uid && (
                    <span className="ms-1.5 text-[11px] font-semibold text-[#23C6B7]">
                      ({t('leaderboard.youBadge')})
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  {student.university || student.regionalCommunity}
                </div>
              </div>
              <div className="text-xl font-bold text-[#725CFF] dark:text-[#9c8cff]">
                {metric === 'totalHours' ? (
                  <AnimatedCounter value={student.totalHours} decimals={1} suffix={` ${t('common.hoursShort')}`} />
                ) : metric === 'streakDays' ? (
                  <AnimatedCounter value={student.streakDays} suffix={` ${t('common.daysShort')}`} />
                ) : metric === 'completedSessions' ? (
                  <AnimatedCounter value={student.completedSessions} />
                ) : (
                  <AnimatedCounter value={student.totalPoints} suffix={` ${t('common.pointsShort')}`} />
                )}
              </div>
            </MotionCard>
          ))}
        </div>
      )}

      {/* Full Rankings Table */}
      {filtered.length === 0 ? (
        <AnimatedEmptyState title={t('leaderboard.empty')} icon={<Trophy className="w-6 h-6" />} />
      ) : (
        <div className="sm-responsive-table-wrap rounded-2xl sm-glass-card overflow-x-auto">
          <table className="w-full text-sm text-start">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-4 font-medium text-start">{t('leaderboard.rank')}</th>
                <th className="py-3 px-4 font-medium text-start">{t('leaderboard.student')}</th>
                <th className="py-3 px-4 font-medium text-start">{t('leaderboard.community')}</th>
                <th className="py-3 px-4 font-medium text-end">{t('leaderboard.hours')}</th>
                <th className="py-3 px-4 font-medium text-end">{t('leaderboard.sessionsCol')}</th>
                <th className="py-3 px-4 font-medium text-end">{t('leaderboard.streak')}</th>
                <th className="py-3 px-4 font-medium text-end">{t('leaderboard.points')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((s, idx) => (
                <tr
                  key={s.uid}
                  className={s.uid === firebaseUser?.uid ? 'bg-[#725CFF]/8 dark:bg-[#725CFF]/15' : ''}
                >
                  <td className="py-3 px-4 font-mono tabular-nums font-bold">#{idx + 1}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={s.avatarUrl || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
                        alt={s.username}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-full object-cover"
                      />
                      <span className="font-medium">
                        {getCountryFlag(s.country)} {s.username}
                      </span>
                      {s.uid === firebaseUser?.uid && (
                        <span className="text-[11px] font-semibold text-[#725CFF]">
                          ({t('leaderboard.youBadge')})
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">
                    {s.university || s.regionalCommunity}
                  </td>
                  <td className="py-3 px-4 text-end font-mono tabular-nums">{s.totalHours.toFixed(1)}</td>
                  <td className="py-3 px-4 text-end font-mono tabular-nums">{s.completedSessions}</td>
                  <td className="py-3 px-4 text-end font-mono tabular-nums">
                    <span className="inline-flex items-center justify-end gap-1">
                      <Flame className="w-3.5 h-3.5 text-[#FF647C]" />
                      {s.streakDays}
                      {t('common.daysShort')}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-end font-mono tabular-nums font-bold text-[#725CFF] dark:text-[#9c8cff]">
                    {s.totalPoints}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
