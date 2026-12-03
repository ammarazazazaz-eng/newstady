import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Save, Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { COUNTRIES, getCountryFlag, REGIONAL_COMMUNITIES, REGIONS } from '../lib/i18n';
import { assetUrl } from '../lib/runtimeConfig';
import { MotionAvatar, MotionButton, MotionCard } from '../components/MotionPrimitives';

const AVATAR_PRESETS = [
  assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg'),
  assetUrl('src/assets/images/room_silent_library_1796245667657.jpg'),
  assetUrl('src/assets/images/room_coding_lab_1796245666863.jpg'),
  assetUrl('src/assets/images/room_exam_prep_1796245667609.jpg'),
];

export function ProfilePage() {
  const { profile, updateUserProfile } = useAuth();
  const { showToast } = useToast();
  const { t } = useTranslation();

  const [username, setUsername] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [country, setCountry] = useState('International');
  const [region, setRegion] = useState('Global');
  const [city, setCity] = useState('');
  const [university, setUniversity] = useState('');
  const [fieldOfStudy, setFieldOfStudy] = useState('');
  const [languagesText, setLanguagesText] = useState('English');
  const [bio, setBio] = useState('');
  const [studyGoals, setStudyGoals] = useState('');
  const [studySchedule, setStudySchedule] = useState('Flexible');
  const [timezone, setTimezone] = useState('UTC');
  const [regionalCommunity, setRegionalCommunity] = useState('Global Scholars');
  const [hideFromLeaderboard, setHideFromLeaderboard] = useState(false);
  const [showActivityToFriends, setShowActivityToFriends] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setUsername(profile.username || '');
    setAvatarUrl(profile.avatarUrl || AVATAR_PRESETS[0]);
    setCountry(profile.country || 'International');
    const matched = COUNTRIES.find((c) => c.name === profile.country);
    setRegion(profile.region || matched?.region || 'Global');
    setCity(profile.city || '');
    setUniversity(profile.university || '');
    setFieldOfStudy(profile.fieldOfStudy || '');
    setLanguagesText((profile.languages || ['English']).join(', '));
    setBio(profile.bio || '');
    setStudyGoals(profile.studyGoals || '');
    setStudySchedule(profile.studySchedule || 'Flexible');
    setTimezone(profile.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    setRegionalCommunity(profile.regionalCommunity || 'Global Scholars');
    setHideFromLeaderboard(Boolean(profile.hideFromLeaderboard));
    setShowActivityToFriends(Boolean(profile.showActivityToFriends));
  }, [profile?.uid]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const langs = languagesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);
      await updateUserProfile({
        username: username.trim().slice(0, 40),
        avatarUrl: avatarUrl.trim().slice(0, 500),
        country,
        region,
        city: city.trim().slice(0, 80),
        university: university.trim().slice(0, 120),
        fieldOfStudy: fieldOfStudy.trim().slice(0, 120),
        languages: langs.length > 0 ? langs : ['English'],
        bio: bio.trim().slice(0, 500),
        studyGoals: studyGoals.trim().slice(0, 300),
        studySchedule,
        timezone: timezone.trim().slice(0, 64),
        regionalCommunity,
        hideFromLeaderboard,
        showActivityToFriends,
      });
      showToast(t('common.saved'), 'success');
    } catch {
      showToast(t('common.errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{t('profile.title')}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('profile.subtitle')}</p>
      </div>

      {/* Summary Banner */}
      <MotionCard className="p-6 rounded-2xl sm-glass-card flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <MotionAvatar
            src={avatarUrl || AVATAR_PRESETS[0]}
            alt={username || 'Avatar'}
            highlight
            className="w-16 h-16 rounded-full object-cover border-2 border-[#725CFF]/40"
          />
          <div>
            <div className="text-lg font-bold">
              {getCountryFlag(country)} {profile?.username || username}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {profile?.level || 'Beginner'} · {profile?.totalPoints ?? 0} {t('common.pointsShort')} ·{' '}
              {(profile?.totalHours ?? 0).toFixed(1)} {t('common.hoursShort')} · {profile?.badges?.length ?? 0}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {AVATAR_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setAvatarUrl(preset)}
              className={`w-10 h-10 rounded-full overflow-hidden border-2 transition-transform hover:scale-105 ${
                avatarUrl === preset ? 'border-[#725CFF]' : 'border-transparent opacity-75'
              }`}
            >
              <img src={preset} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      </MotionCard>

      <MotionCard delay={0.05}>
        <form
          onSubmit={handleSave}
          className="p-6 rounded-2xl sm-glass-card space-y-5"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium">{t('profile.usernameLabel')}</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={40}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">{t('profile.avatarLabel')}</label>
              <input
                type="text"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">{t('profile.countryLabel')}</label>
              <select
                value={country}
                onChange={(e) => {
                  const val = e.target.value;
                  setCountry(val);
                  const match = COUNTRIES.find((c) => c.name === val);
                  if (match) {
                    setRegionalCommunity(match.community);
                    setRegion(match.region);
                  }
                }}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.name}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">{t('profile.regionLabel')}</label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">{t('profile.cityLabel')}</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">{t('profile.universityLabel')}</label>
              <input
                type="text"
                value={university}
                onChange={(e) => setUniversity(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">{t('profile.fieldLabel')}</label>
              <input
                type="text"
                value={fieldOfStudy}
                onChange={(e) => setFieldOfStudy(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">{t('profile.communityLabel')}</label>
              <select
                value={regionalCommunity}
                onChange={(e) => setRegionalCommunity(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {REGIONAL_COMMUNITIES.map((rc) => (
                  <option key={rc} value={rc}>
                    {rc}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">{t('profile.scheduleLabel')}</label>
              <select
                value={studySchedule}
                onChange={(e) => setStudySchedule(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Morning">{t('friends.schedules.Morning')}</option>
                <option value="Afternoon">{t('friends.schedules.Afternoon')}</option>
                <option value="Evening">{t('friends.schedules.Evening')}</option>
                <option value="Night Owl">{t('friends.schedules.Night Owl')}</option>
                <option value="Flexible">{t('friends.schedules.Flexible')}</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">{t('profile.timezoneLabel')}</label>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">{t('profile.languagesLabel')}</label>
            <input
              type="text"
              value={languagesText}
              onChange={(e) => setLanguagesText(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">{t('profile.goalsLabel')}</label>
            <input
              type="text"
              value={studyGoals}
              onChange={(e) => setStudyGoals(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">{t('profile.bioLabel')}</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          {/* Privacy Controls */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Shield className="w-4 h-4 text-[#725CFF]" />
              <span>{t('profile.privacyHeading')}</span>
            </div>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={hideFromLeaderboard}
                onChange={(e) => setHideFromLeaderboard(e.target.checked)}
              />
              <span>{t('profile.hideLeaderboard')}</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={showActivityToFriends}
                onChange={(e) => setShowActivityToFriends(e.target.checked)}
              />
              <span>{t('profile.showActivityFriends')}</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <MotionButton
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? t('common.saving') : t('profile.saveBtn')}</span>
            </MotionButton>
          </div>
        </form>
      </MotionCard>
    </div>
  );
}
