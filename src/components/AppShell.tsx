import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Compass,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PhoneCall,
  Settings,
  Sparkles,
  Sun,
  Target,
  Trophy,
  User,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useThemeAndI18n } from '../contexts/ThemeAndI18nContext';
import { useRealtime } from '../contexts/RealtimeContext';
import { AnimatedBackground } from './AnimatedBackground';
import { assetUrl } from '../lib/runtimeConfig';
import { LanguageCode, PageRoute } from '../types/studymate';

interface AppShellProps {
  currentRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
  pageTitle: string;
  children: React.ReactNode;
}

export function AppShell({ currentRoute, onNavigate, pageTitle, children }: AppShellProps) {
  const { t } = useTranslation();
  const { profile, unreadNotificationsCount, signOut, isVerified, sendVerificationEmail, refreshUserVerification } = useAuth();
  const { resolvedTheme, setThemeMode, language, setLanguage, reducedMotion } = useThemeAndI18n();
  const { incomingCall, clearIncomingCall, isBrowserOnline } = useRealtime();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('studymate_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [isTabletWidth, setIsTabletWidth] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 && window.innerWidth < 1024 : false
  );

  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px) and (max-width: 1023px)');
    const sync = () => setIsTabletWidth(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('studymate_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const effectiveCollapsed = isTabletWidth ? !sidebarCollapsed && true : sidebarCollapsed;

  const navGroups: Array<{ label: string; items: Array<{ route: PageRoute; label: string; icon: React.ComponentType<{ className?: string }> }> }> = [
    {
      label: t('nav.studyGroup'),
      items: [
        { route: 'dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
        { route: 'discover', label: t('nav.discover'), icon: Compass },
        { route: 'ai', label: t('nav.ai'), icon: Sparkles },
        { route: 'planner', label: t('nav.planner'), icon: Target },
        { route: 'calendar', label: t('nav.calendar'), icon: CalendarIcon },
      ],
    },
    {
      label: t('nav.socialGroup'),
      items: [
        { route: 'friends', label: t('nav.friends'), icon: Users },
        { route: 'messages', label: t('nav.messages'), icon: MessageSquare },
        { route: 'calls', label: t('nav.calls'), icon: PhoneCall },
        { route: 'leaderboard', label: t('nav.leaderboard'), icon: Trophy },
        { route: 'achievements', label: t('nav.achievements'), icon: Award },
      ],
    },
    {
      label: t('nav.personalGroup'),
      items: [
        { route: 'analytics', label: t('nav.analytics'), icon: BarChart3 },
        { route: 'notifications', label: t('nav.notifications'), icon: Bell },
        { route: 'profile', label: t('nav.profile'), icon: User },
        { route: 'settings', label: t('nav.settings'), icon: Settings },
      ],
    },
  ];

  const handleNav = (route: PageRoute) => {
    onNavigate(route);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen flex relative bg-transparent text-slate-900 dark:text-slate-100 transition-colors duration-300">
      <AnimatedBackground variant={currentRoute} />

      {/* Tablet Compact + Desktop Expandable/Collapsible Sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: effectiveCollapsed ? 78 : 256 }}
        transition={reducedMotion ? { duration: 0.01 } : { type: 'spring', stiffness: 320, damping: 32 }}
        className="hidden md:flex md:flex-col shrink-0 border-e sm-glass-chrome z-20 overflow-hidden shadow-lg shadow-slate-950/5 dark:shadow-slate-950/35"
      >
        <div className="h-16 px-4 flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/80">
          <button
            onClick={() => handleNav('dashboard')}
            title={t('common.brand')}
            className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap min-w-0"
          >
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#725CFF] to-[#23C6B7] text-white flex items-center justify-center shadow-sm shrink-0">
              <BookOpen className="w-4 h-4" />
            </span>
            {!effectiveCollapsed && <span className="truncate">{t('common.brand')}</span>}
          </button>

          <button
            type="button"
            onClick={toggleSidebar}
            title={effectiveCollapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
            aria-label={effectiveCollapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
          >
            {effectiveCollapsed ? (
              <ChevronRight className="w-4 h-4 rtl:rotate-180" />
            ) : (
              <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              {!effectiveCollapsed && (
                <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 truncate">
                  {group.label}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = currentRoute === item.route;
                return (
                  <button
                    key={item.route}
                    onClick={() => handleNav(item.route)}
                    title={effectiveCollapsed ? item.label : undefined}
                    className={`relative w-full flex items-center ${
                      effectiveCollapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2'
                    } text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-[#725CFF] dark:text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={reducedMotion ? undefined : 'sidebar-active-pill'}
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-[#725CFF]/10 dark:bg-[#725CFF]/25 border border-[#725CFF]/20"
                      />
                    )}
                    <span className={`relative flex items-center ${effectiveCollapsed ? 'justify-center' : 'gap-2.5 min-w-0'}`}>
                      <Icon className="w-4 h-4 shrink-0" />
                      {!effectiveCollapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {item.route === 'notifications' && unreadNotificationsCount > 0 && (
                      <span
                        className={`relative text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full bg-[#725CFF] text-white ${
                          effectiveCollapsed ? 'absolute top-1 end-1 min-w-4 h-4 flex items-center justify-center px-1' : ''
                        }`}
                      >
                        {unreadNotificationsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-2.5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2">
          <button
            onClick={() => handleNav('profile')}
            title={profile?.username || t('nav.profile')}
            className={`w-full flex items-center ${effectiveCollapsed ? 'justify-center p-1.5' : 'gap-3 p-2'} rounded-xl hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors text-start`}
          >
            <motion.img
              src={profile?.avatarUrl || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
              alt={profile?.username || t('nav.profile')}
              referrerPolicy="no-referrer"
              whileHover={reducedMotion ? undefined : { scale: 1.07 }}
              transition={{ type: 'spring', stiffness: 380, damping: 22 }}
              className="w-9 h-9 rounded-xl object-cover shrink-0 bg-slate-200 dark:bg-slate-800 ring-2 ring-[#725CFF]/35 shadow-sm"
            />
            {!effectiveCollapsed && (
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold truncate">{profile?.username || t('nav.profile')}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                  {profile?.level || 'Beginner'} · {profile?.totalPoints ?? 0} {t('common.pointsShort')}
                </div>
              </div>
            )}
          </button>
          <button
            onClick={signOut}
            title={t('nav.signOut')}
            className={`w-full flex items-center ${effectiveCollapsed ? 'justify-center p-2' : 'gap-2 px-3 py-2'} text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#FF647C] rounded-xl hover:bg-rose-500/10 transition-colors whitespace-nowrap`}
          >
            <LogOut className="w-4 h-4 rtl:rotate-180 shrink-0" />
            {!effectiveCollapsed && <span>{t('nav.signOut')}</span>}
          </button>
        </div>
      </motion.aside>

      {/* Mobile Drawer (< 768px) */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 md:hidden flex"
          >
            <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
            <motion.aside
              initial={{ x: language === 'ar' ? 280 : -280 }}
              animate={{ x: 0 }}
              exit={{ x: language === 'ar' ? 280 : -280 }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="relative w-72 max-w-[85vw] sm-glass-modal h-full flex flex-col border-e z-10"
            >
              <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
                <span className="font-display font-bold text-lg">{t('common.brand')}</span>
                <button
                  onClick={() => setMobileOpen(false)}
                  className="sm-touch-target p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
                  aria-label={t('nav.closeMenu')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
                {navGroups.map((group) => (
                  <div key={group.label} className="space-y-1">
                    <div className="px-3 pb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                      {group.label}
                    </div>
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = currentRoute === item.route;
                      return (
                        <button
                          key={item.route}
                          onClick={() => handleNav(item.route)}
                          className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-xl transition-colors ${
                            active
                              ? 'bg-[#725CFF]/15 text-[#725CFF] dark:text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="w-4 h-4" />
                            <span>{item.label}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>
              <div className="p-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  onClick={signOut}
                  className="w-full flex items-center gap-2 px-3 py-2.5 text-sm font-medium text-[#FF647C] rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  <LogOut className="w-4 h-4 rtl:rotate-180" />
                  <span>{t('nav.signOut')}</span>
                </button>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col relative z-10">
        <header className="h-16 px-4 lg:px-8 border-b sm-glass-chrome flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden sm-touch-target p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
              aria-label={t('nav.openMenu')}
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base lg:text-lg font-bold tracking-tight truncate">{pageTitle}</h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              aria-label={t('settings.languageLabel')}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <option value="en">EN</option>
              <option value="ar">العربية</option>
              <option value="fr">FR</option>
            </select>

            <button
              onClick={() => setThemeMode(resolvedTheme === 'dark' ? 'light' : 'dark')}
              aria-label={t('nav.toggleTheme')}
              title={t('nav.toggleTheme')}
              className="sm-touch-target p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-4 h-4 text-[#FFB86B]" /> : <Moon className="w-4 h-4 text-[#725CFF]" />}
            </button>

            <button
              onClick={() => handleNav('notifications')}
              aria-label={t('nav.notifications')}
              title={t('nav.notifications')}
              className="sm-touch-target relative p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -end-1 min-w-4 h-4 px-1 rounded-full bg-[#FF647C] text-white text-[10px] font-mono tabular-nums flex items-center justify-center">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>

            <button
              onClick={() => handleNav('discover')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] shadow-sm transition-colors whitespace-nowrap shrink-0"
            >
              <span>{t('nav.exploreRooms')}</span>
            </button>
          </div>
        </header>

        {/* Browser Offline Notice */}
        {!isBrowserOnline && (
          <div className="px-4 lg:px-8 py-2.5 bg-[#FFB547]/20 border-b border-[#FFB547]/40 flex items-center gap-2 text-xs font-medium text-amber-900 dark:text-amber-200">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>{t('common.offlineNotice')}</span>
          </div>
        )}

        {/* Email Verification Gate Banner */}
        {!isVerified && (
          <div className="px-4 lg:px-8 py-3 bg-[#FFB547]/15 border-b border-[#FFB547]/35 flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-amber-950 dark:text-amber-200">
              {t('common.verifyEmailBanner')}
              {verifyNotice ? ` (${verifyNotice})` : ''}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={async () => {
                  await sendVerificationEmail();
                  setVerifyNotice(t('common.emailSent'));
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50"
              >
                {t('common.resendEmail')}
              </button>
              <button
                onClick={async () => {
                  const ok = await refreshUserVerification();
                  setVerifyNotice(ok ? t('common.verifiedOk') : t('common.notVerifiedYet'));
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#FFB547] text-slate-950 hover:opacity-90"
              >
                {t('common.iVerified')}
              </button>
            </div>
          </div>
        )}

        {/* Incoming Call Alert Bar */}
        {incomingCall && currentRoute !== 'calls' && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            className="px-4 lg:px-8 py-3 bg-gradient-to-r from-[#725CFF] to-[#23C6B7] text-white flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <PhoneCall className="w-4 h-4 shrink-0 animate-bounce" />
              <span className="text-sm font-semibold">
                {t('common.incomingCall', { type: incomingCall.callType, name: incomingCall.fromName })}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleNav('calls')}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white text-[#725CFF] hover:bg-slate-100"
              >
                {t('common.openCallStudio')}
              </button>
              <button
                onClick={clearIncomingCall}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-white/40 hover:bg-white/10"
              >
                {t('common.dismiss')}
              </button>
            </div>
          </motion.div>
        )}

        <main className="sm-main-shell flex-1">
          {children}
        </main>
      </div>

      {/* Mobile Compact Bottom Navigation (< 768px) */}
      <nav className="sm-mobile-bottom-nav md:hidden fixed bottom-0 inset-x-0 sm-glass-chrome border-t flex items-center justify-around z-40">
        {[
          { route: 'dashboard' as PageRoute, label: t('nav.homeShort'), icon: LayoutDashboard },
          { route: 'discover' as PageRoute, label: t('nav.roomsShort'), icon: Compass },
          { route: 'ai' as PageRoute, label: t('nav.aiShort'), icon: Sparkles },
          { route: 'messages' as PageRoute, label: t('nav.chatShort'), icon: MessageSquare },
          { route: 'analytics' as PageRoute, label: t('nav.statsShort'), icon: BarChart3 },
        ].map((item) => {
          const Icon = item.icon;
          const active = currentRoute === item.route;
          return (
            <button
              key={item.route}
              onClick={() => handleNav(item.route)}
              className={`sm-touch-target flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[11px] font-medium ${
                active ? 'text-[#725CFF] dark:text-[#23C6B7]' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
