import React from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Award,
  BookOpen,
  Clock,
  Globe,
  MessageSquare,
  Moon,
  Sparkles,
  Sun,
  Video,
} from 'lucide-react';
import { useThemeAndI18n } from '../contexts/ThemeAndI18nContext';
import { AnimatedBackground } from '../components/AnimatedBackground';
import { MotionButton, MotionCard } from '../components/MotionPrimitives';
import { assetUrl } from '../lib/runtimeConfig';
import { LanguageCode, PageRoute } from '../types/studymate';

interface LandingPageProps {
  onNavigate: (route: PageRoute) => void;
}

export function LandingPage({ onNavigate }: LandingPageProps) {
  const { language, setLanguage, resolvedTheme, setThemeMode, reducedMotion } = useThemeAndI18n();
  const { t } = useTranslation();

  const roomShowcases = [
    {
      title: t('landing.room1Title'),
      meta: t('landing.room1Meta'),
      description: t('landing.room1Desc'),
      image: assetUrl('src/assets/images/room_silent_library_1796245667657.jpg'),
    },
    {
      title: t('landing.room2Title'),
      meta: t('landing.room2Meta'),
      description: t('landing.room2Desc'),
      image: assetUrl('src/assets/images/room_coding_lab_1796245666863.jpg'),
    },
    {
      title: t('landing.room3Title'),
      meta: t('landing.room3Meta'),
      description: t('landing.room3Desc'),
      image: assetUrl('src/assets/images/room_exam_prep_1796245667609.jpg'),
    },
  ];

  const capabilities = [
    {
      icon: Clock,
      color: 'bg-[#725CFF]/12 text-[#725CFF]',
      title: t('landing.feat1Title'),
      body: t('landing.feat1Desc'),
    },
    {
      icon: Sparkles,
      color: 'bg-[#23C6B7]/14 text-[#129b8e] dark:text-[#23C6B7]',
      title: t('landing.feat2Title'),
      body: t('landing.feat2Desc'),
    },
    {
      icon: Video,
      color: 'bg-[#FFB86B]/18 text-[#c97316] dark:text-[#FFB86B]',
      title: t('landing.feat3Title'),
      body: t('landing.feat3Desc'),
    },
    {
      icon: Award,
      color: 'bg-[#2ECC91]/14 text-[#1fa673] dark:text-[#2ECC91]',
      title: t('landing.feat4Title'),
      body: t('landing.feat4Desc'),
    },
    {
      icon: Globe,
      color: 'bg-[#725CFF]/12 text-[#725CFF]',
      title: t('landing.communityTitle'),
      body: t('landing.communitySubtitle'),
    },
    {
      icon: MessageSquare,
      color: 'bg-[#23C6B7]/14 text-[#129b8e] dark:text-[#23C6B7]',
      title: t('messages.title'),
      body: t('messages.subtitle'),
    },
  ];

  return (
    <div className="relative min-h-screen bg-transparent text-slate-900 dark:text-slate-100 overflow-x-hidden">
      <AnimatedBackground variant="landing" />

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 sm-glass-chrome border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <a
            href="#top"
            className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#725CFF] to-[#23C6B7] flex items-center justify-center text-white shadow-sm">
              <BookOpen className="w-4 h-4" />
            </div>
            <span>{t('common.brand')}</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#rooms" className="hover:text-[#725CFF] transition-colors whitespace-nowrap shrink-0">
              {t('nav.rooms')}
            </a>
            <a href="#features" className="hover:text-[#725CFF] transition-colors whitespace-nowrap shrink-0">
              {t('nav.features')}
            </a>
            <a href="#communities" className="hover:text-[#725CFF] transition-colors whitespace-nowrap shrink-0">
              {t('nav.community')}
            </a>
            <button
              onClick={() => onNavigate('signin')}
              className="hover:text-[#725CFF] transition-colors whitespace-nowrap shrink-0"
            >
              {t('nav.signIn')}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label={t('settings.languageLabel')}
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="en">EN</option>
              <option value="ar">العربية</option>
              <option value="fr">FR</option>
            </select>
            <button
              onClick={() => setThemeMode(resolvedTheme === 'dark' ? 'light' : 'dark')}
              aria-label={t('nav.toggleTheme')}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-4 h-4 text-[#FFB86B]" /> : <Moon className="w-4 h-4 text-[#725CFF]" />}
            </button>
            <MotionButton
              onClick={() => onNavigate('signup')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#725CFF] rounded-xl hover:bg-[#5e48eb] transition-colors whitespace-nowrap shrink-0 shadow-sm shadow-[#725CFF]/25"
            >
              {t('nav.getStarted')}
            </MotionButton>
          </div>
        </div>
      </header>

      {/* Hero Split Section */}
      <section id="top" className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-14 lg:pt-18 lg:pb-20">
        <div className="grid lg:grid-cols-12 gap-10 items-stretch">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-6 flex flex-col justify-center space-y-6"
          >
            <div className="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-xl bg-[#725CFF]/15 dark:bg-[#725CFF]/25 backdrop-blur-md border border-[#725CFF]/30 text-xs font-semibold text-[#5e48eb] dark:text-[#b4a7ff]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('landing.badge')}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-[1.15] text-slate-900 dark:text-white text-balance drop-shadow-xs">
              {t('landing.heroTitle')}
            </h1>

            <p className="text-base lg:text-lg text-slate-700 dark:text-slate-200 leading-relaxed max-w-xl">
              {t('landing.heroSubtitle')}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <MotionButton
                onClick={() => onNavigate('signup')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-xl bg-gradient-to-r from-[#725CFF] to-[#5e48eb] text-white shadow-lg shadow-[#725CFF]/30 whitespace-nowrap shrink-0"
              >
                <span>{t('landing.startStudying')}</span>
                <ArrowRight className="w-4 h-4 rtl:rotate-180" />
              </MotionButton>
              <MotionButton
                onClick={() => onNavigate('signin')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-xl sm-glass-card sm-glass-card-hover text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
              >
                <span>{t('nav.signIn')}</span>
              </MotionButton>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-600 dark:text-slate-400">
              <span>{t('landing.liveRoomsTag')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('landing.pomodoroTag')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('landing.webrtcTag')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('landing.aiTutorTag')}</span>
            </div>
          </motion.div>

          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="lg:col-span-6"
          >
            <div className="relative h-full min-h-[240px] sm:min-h-[340px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 shadow-xl">
              <img
                src={assetUrl('src/assets/images/hero_study_workspace_1796245666527.jpg')}
                alt={t('landing.heroOverlayTitle')}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#101322]/90 via-[#101322]/25 to-transparent flex flex-col justify-end p-6">
                <div className="text-xs font-medium text-[#23C6B7]">
                  {t('landing.heroOverlayMeta')}
                </div>
                <div className="text-lg font-bold text-white mt-1">
                  {t('landing.heroOverlayTitle')}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Study Room Types */}
      <section id="rooms" className="relative z-10 border-t border-white/40 dark:border-white/10 bg-white/40 dark:bg-[#0F1326]/45 backdrop-blur-md py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl lg:text-3xl font-bold tracking-tight">
              {t('landing.roomsSectionTitle')}
            </h2>
            <p className="text-sm lg:text-base text-slate-700 dark:text-slate-200">
              {t('landing.roomsSectionSubtitle')}
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {roomShowcases.map((room, idx) => (
              <MotionCard
                key={room.title}
                delay={idx * 0.06}
                interactive
                className="rounded-2xl overflow-hidden sm-glass-card sm-glass-card-hover flex flex-col"
              >
                <div className="aspect-[4/3] bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <img
                    src={room.image}
                    alt={room.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 space-y-2 flex-1 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[#23C6B7]">{room.meta}</div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      {room.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {room.description}
                    </p>
                  </div>
                  <div className="pt-4">
                    <button
                      onClick={() => onNavigate('signup')}
                      className="text-xs font-semibold text-[#725CFF] dark:text-[#9c8cff] hover:underline inline-flex items-center gap-1"
                    >
                      <span>{t('landing.joinHostRoom')}</span>
                      <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                    </button>
                  </div>
                </div>
              </MotionCard>
            ))}
          </div>
        </div>
      </section>

      {/* Core Platform Capabilities */}
      <section id="features" className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-10">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl lg:text-3xl font-bold tracking-tight">
            {t('landing.featuresTitle')}
          </h2>
          <p className="text-sm lg:text-base text-slate-600 dark:text-slate-300">
            {t('landing.featuresSubtitle')}
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {capabilities.map((cap, idx) => {
            const Icon = cap.icon;
            return (
              <MotionCard
                key={cap.title}
                delay={idx * 0.04}
                interactive
                className="p-6 rounded-2xl sm-glass-card sm-glass-card-hover space-y-3"
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${cap.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {cap.title}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {cap.body}
                </p>
              </MotionCard>
            );
          })}
        </div>
      </section>

      {/* Multilingual & Regional Communities */}
      <section id="communities" className="relative z-10 border-t border-white/40 dark:border-white/10 bg-white/40 dark:bg-[#0F1326]/45 backdrop-blur-md py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="text-2xl lg:text-3xl font-bold tracking-tight">
              {t('landing.communityTitle')}
            </h2>
            <p className="text-sm lg:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
              {t('landing.communitySubtitle')}
            </p>
            <div className="pt-2">
              <MotionButton
                onClick={() => onNavigate('signup')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] shadow-sm"
              >
                <span>{t('landing.ctaButton')}</span>
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </MotionButton>
            </div>
          </div>

          <div className="lg:col-span-5 p-6 rounded-2xl sm-glass-card space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Globe className="w-4 h-4 text-[#725CFF]" />
              <span>{t('landing.previewThemeTitle')}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['en', 'ar', 'fr'] as LanguageCode[]).map((code) => (
                <button
                  key={code}
                  onClick={() => setLanguage(code)}
                  className={`px-3 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                    language === code
                      ? 'border-[#725CFF] bg-[#725CFF] text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B2E] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {code === 'en' ? 'English' : code === 'ar' ? 'العربية' : 'Français'}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setThemeMode('light')}
                className={`px-3 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                  resolvedTheme === 'light'
                    ? 'border-[#725CFF] bg-[#725CFF] text-white'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B2E]'
                }`}
              >
                {t('settings.themeLight')}
              </button>
              <button
                onClick={() => setThemeMode('dark')}
                className={`px-3 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                  resolvedTheme === 'dark'
                    ? 'border-[#725CFF] bg-[#725CFF] text-white'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171B2E]'
                }`}
              >
                {t('settings.themeDark')}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Banner */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="rounded-2xl p-8 bg-gradient-to-r from-[#725CFF] to-[#23C6B7] text-white flex flex-wrap items-center justify-between gap-6 shadow-lg">
          <div className="space-y-1 max-w-xl">
            <h2 className="text-2xl font-bold">{t('landing.ctaTitle')}</h2>
            <p className="text-sm text-white/90">{t('landing.ctaSubtitle')}</p>
          </div>
          <MotionButton
            onClick={() => onNavigate('signup')}
            className="px-6 py-3 rounded-xl bg-white text-[#101322] font-bold text-sm hover:bg-slate-100 transition-colors shadow-sm"
          >
            {t('landing.ctaButton')}
          </MotionButton>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-slate-200 dark:border-slate-800 py-8 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
            <BookOpen className="w-4 h-4 text-[#725CFF]" />
            <span>{t('landing.footerNote')}</span>
          </div>
          <div className="flex items-center gap-5">
            <button onClick={() => onNavigate('signin')} className="hover:text-[#725CFF]">
              {t('nav.signIn')}
            </button>
            <button onClick={() => onNavigate('signup')} className="hover:text-[#725CFF]">
              {t('nav.signUp')}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
