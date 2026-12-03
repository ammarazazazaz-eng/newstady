import React, { createContext, useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18n, { t as translate } from '../lib/i18n';
import { DateFormatPreference, LanguageCode, ThemeMode } from '../types/studymate';

interface ThemeI18nContextValue {
  themeMode: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  setThemeMode: (mode: ThemeMode) => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  dateFormat: DateFormatPreference;
  setDateFormat: (fmt: DateFormatPreference) => void;
  isRtl: boolean;
  reducedMotion: boolean;
  setReducedMotion: (val: boolean) => void;
  tr: (key: string) => string;
}

const ThemeAndI18nContext = createContext<ThemeI18nContextValue | null>(null);

const LEGACY_KEY_MAP: Record<string, string> = {
  brand: 'common.brand',
  navRooms: 'nav.rooms',
  navFeatures: 'nav.features',
  navCommunity: 'nav.community',
  navLeaderboard: 'nav.leaderboard',
  getStarted: 'nav.getStarted',
  signIn: 'nav.signIn',
  signUp: 'nav.signUp',
  dashboard: 'nav.dashboard',
  discoverRooms: 'nav.discover',
  friends: 'nav.friends',
  messages: 'nav.messages',
  calls: 'nav.calls',
  leaderboard: 'nav.leaderboard',
  achievements: 'nav.achievements',
  aiAssistant: 'nav.ai',
  studyPlanner: 'nav.planner',
  calendar: 'nav.calendar',
  analytics: 'nav.analytics',
  profile: 'nav.profile',
  settings: 'nav.settings',
  notifications: 'nav.notifications',
  signOut: 'nav.signOut',
  heroTitle: 'landing.heroTitle',
  heroSubtitle: 'landing.heroSubtitle',
  startStudying: 'landing.startStudying',
  exploreRooms: 'landing.exploreRooms',
  createRoom: 'rooms.createRoomBtn',
  joinRoom: 'rooms.enterRoom',
  focusSession: 'roomWorkspace.focusMode',
  shortBreak: 'roomWorkspace.shortBreak',
  longBreak: 'roomWorkspace.longBreak',
  exportPdf: 'analytics.exportPdfBtn',
  doNotDisturb: 'settings.dndLabel',
};

export function ThemeAndI18nProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();

  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('studymate_theme');
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
  });

  const [language, setLanguage] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem('studymate_lang');
    return saved === 'en' || saved === 'ar' || saved === 'fr' ? saved : 'en';
  });

  const [dateFormat, setDateFormat] = useState<DateFormatPreference>(() => {
    const saved = localStorage.getItem('studymate_date_format');
    return saved === 'DD/MM/YYYY' || saved === 'MM/DD/YYYY' || saved === 'YYYY-MM-DD' ? saved : 'DD/MM/YYYY';
  });

  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    return localStorage.getItem('studymate_reduced_motion') === 'true';
  });

  const [systemDark, setSystemDark] = useState<boolean>(() => {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    themeMode === 'system' ? (systemDark ? 'dark' : 'light') : themeMode;

  useEffect(() => {
    localStorage.setItem('studymate_theme', themeMode);
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [themeMode, resolvedTheme]);

  useEffect(() => {
    localStorage.setItem('studymate_lang', language);
    const root = document.documentElement;
    root.lang = language;
    root.dir = language === 'ar' ? 'rtl' : 'ltr';
    if (i18n.language !== language) {
      void i18n.changeLanguage(language);
    }
  }, [language]);

  useEffect(() => {
    localStorage.setItem('studymate_date_format', dateFormat);
  }, [dateFormat]);

  useEffect(() => {
    localStorage.setItem('studymate_reduced_motion', String(reducedMotion));
    const root = document.documentElement;
    if (reducedMotion) {
      root.classList.add('reduced-motion');
    } else {
      root.classList.remove('reduced-motion');
    }
  }, [reducedMotion]);

  const tr = (key: string) => {
    const mapped = LEGACY_KEY_MAP[key] || key;
    const translated = t(mapped);
    return translated === mapped ? translate(language, mapped) : translated;
  };

  return (
    <ThemeAndI18nContext.Provider
      value={{
        themeMode,
        resolvedTheme,
        setThemeMode,
        language,
        setLanguage,
        dateFormat,
        setDateFormat,
        isRtl: language === 'ar',
        reducedMotion,
        setReducedMotion,
        tr,
      }}
    >
      {children}
    </ThemeAndI18nContext.Provider>
  );
}

export function useThemeAndI18n() {
  const ctx = useContext(ThemeAndI18nContext);
  if (!ctx) throw new Error('useThemeAndI18n must be used inside ThemeAndI18nProvider');
  return ctx;
}
