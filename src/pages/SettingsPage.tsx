import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BellOff, Globe, Moon, Save, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useThemeAndI18n } from '../contexts/ThemeAndI18nContext';
import { useToast } from '../contexts/ToastContext';
import { DATE_FORMATS } from '../lib/i18n';
import { MotionButton, MotionCard } from '../components/MotionPrimitives';
import { DateFormatPreference, LanguageCode, ThemeMode } from '../types/studymate';

export function SettingsPage() {
  const { privateSettings, profile, updatePrivateSettings, updateUserProfile } = useAuth();
  const {
    themeMode,
    setThemeMode,
    language,
    setLanguage,
    dateFormat,
    setDateFormat,
    reducedMotion,
    setReducedMotion,
  } = useThemeAndI18n();
  const { showToast } = useToast();
  const { t } = useTranslation();

  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(60);
  const [dndEnabled, setDndEnabled] = useState(false);
  const [dndStartHour, setDndStartHour] = useState(22);
  const [dndEndHour, setDndEndHour] = useState(7);
  const [allowReminders, setAllowReminders] = useState(true);
  const [hideStatus, setHideStatus] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (privateSettings) {
      setDailyGoalMinutes(privateSettings.dailyGoalMinutes ?? 60);
      setDndEnabled(Boolean(privateSettings.dndEnabled));
      setDndStartHour(privateSettings.dndStartHour ?? 22);
      setDndEndHour(privateSettings.dndEndHour ?? 7);
      setAllowReminders(Boolean(privateSettings.allowImportantRemindersInDnd));
      if (privateSettings.dateFormat) {
        setDateFormat(privateSettings.dateFormat);
      }
    }
    if (profile) {
      setHideStatus(profile.onlineStatus === 'offline' || profile.onlineStatus === 'dnd');
    }
  }, [privateSettings, profile?.onlineStatus]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updatePrivateSettings({
        dailyGoalMinutes: Math.min(720, Math.max(10, Number(dailyGoalMinutes || 60))),
        dndEnabled,
        dndStartHour: Math.min(23, Math.max(0, Number(dndStartHour))),
        dndEndHour: Math.min(23, Math.max(0, Number(dndEndHour))),
        allowImportantRemindersInDnd: allowReminders,
        preferredLanguage: language,
        dateFormat,
        themeMode,
        reducedMotion,
      });
      await updateUserProfile({
        onlineStatus: hideStatus ? 'dnd' : 'online',
      });
      showToast(t('common.saved'), 'success');
    } catch {
      showToast(t('common.errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{t('settings.title')}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('settings.subtitle')}</p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Theme & Accessibility */}
        <MotionCard className="p-6 rounded-2xl sm-glass-card space-y-5">
          <div className="flex items-center gap-2 font-bold text-base">
            <Moon className="w-4 h-4 text-[#725CFF]" />
            <span>{t('settings.appearanceHeading')}</span>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-500">{t('settings.themeLabel')}</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {([
                { id: 'light' as ThemeMode, label: t('settings.themeLight') },
                { id: 'dark' as ThemeMode, label: t('settings.themeDark') },
                { id: 'system' as ThemeMode, label: t('settings.themeSystem') },
              ]).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setThemeMode(mode.id)}
                  className={`py-2.5 px-3 text-xs font-semibold rounded-xl border transition-colors ${
                    themeMode === mode.id
                      ? 'border-[#725CFF] bg-[#725CFF] text-white'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-start gap-3 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={reducedMotion}
              onChange={(e) => setReducedMotion(e.target.checked)}
              className="mt-1"
            />
            <div>
              <div className="font-medium inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#23C6B7]" />
                <span>{t('settings.reducedMotion')}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('settings.reducedMotionDesc')}
              </p>
            </div>
          </label>
        </MotionCard>

        {/* Language & Regional Date Format */}
        <MotionCard delay={0.05} className="p-6 rounded-2xl sm-glass-card space-y-5">
          <div className="flex items-center gap-2 font-bold text-base">
            <Globe className="w-4 h-4 text-[#725CFF]" />
            <span>{t('settings.languageRegionHeading')}</span>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-500 block">{t('settings.languageLabel')}</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { code: 'en' as LanguageCode, label: 'English (LTR)' },
                { code: 'ar' as LanguageCode, label: 'العربية (RTL)' },
                { code: 'fr' as LanguageCode, label: 'Français (LTR)' },
              ].map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setLanguage(lang.code)}
                  className={`py-2.5 px-3 text-xs font-semibold rounded-xl border transition-colors ${
                    language === lang.code
                      ? 'border-[#725CFF] bg-[#725CFF] text-white'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-500 block">{t('settings.dateFormatLabel')}</label>
            <select
              value={dateFormat}
              onChange={(e) => setDateFormat(e.target.value as DateFormatPreference)}
              className="w-full sm:w-72 px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {DATE_FORMATS.map((fmt) => (
                <option key={fmt.value} value={fmt.value}>
                  {fmt.label}
                </option>
              ))}
            </select>
          </div>
        </MotionCard>

        {/* Do Not Disturb & Daily Focus Target */}
        <MotionCard delay={0.1} className="p-6 rounded-2xl sm-glass-card space-y-4">
          <div className="flex items-center gap-2 font-bold text-base">
            <BellOff className="w-4 h-4 text-[#FFB86B]" />
            <span>{t('settings.studyHeading')}</span>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">{t('settings.dailyGoalLabel')}</label>
            <input
              type="number"
              min={10}
              max={720}
              value={dailyGoalMinutes}
              onChange={(e) => setDailyGoalMinutes(Number(e.target.value))}
              className="w-36 px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={dndEnabled}
              onChange={(e) => setDndEnabled(e.target.checked)}
            />
            <span>{t('settings.dndLabel')}</span>
          </label>

          <div className="grid grid-cols-2 gap-4 max-w-sm">
            <div className="space-y-1">
              <label className="text-xs font-medium">{t('settings.quietStart')}</label>
              <input
                type="number"
                min={0}
                max={23}
                value={dndStartHour}
                onChange={(e) => setDndStartHour(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">{t('settings.quietEnd')}</label>
              <input
                type="number"
                min={0}
                max={23}
                value={dndEndHour}
                onChange={(e) => setDndEndHour(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={allowReminders}
              onChange={(e) => setAllowReminders(e.target.checked)}
            />
            <span>{t('settings.allowImportantDnd')}</span>
          </label>

          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={hideStatus}
              onChange={(e) => setHideStatus(e.target.checked)}
            />
            <span>{t('settings.hidePresence')}</span>
          </label>
        </MotionCard>

        <div className="flex items-center justify-end gap-3">
          <MotionButton
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? t('common.saving') : t('settings.saveBtn')}</span>
          </MotionButton>
        </div>
      </form>
    </div>
  );
}
