import React, { Suspense, lazy, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { RealtimeProvider } from './contexts/RealtimeContext';
import { ThemeAndI18nProvider, useThemeAndI18n } from './contexts/ThemeAndI18nContext';
import { ToastProvider } from './contexts/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { LandingPage } from './pages/LandingPage';
import { AuthPages } from './pages/AuthPages';
import { PageRoute, UserPublicProfile } from './types/studymate';

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const DiscoverRoomsPage = lazy(() =>
  import('./pages/DiscoverRoomsPage').then((m) => ({ default: m.DiscoverRoomsPage }))
);
const StudyRoomWorkspace = lazy(() =>
  import('./pages/StudyRoomWorkspace').then((m) => ({ default: m.StudyRoomWorkspace }))
);
const FriendsPage = lazy(() => import('./pages/FriendsPage').then((m) => ({ default: m.FriendsPage })));
const MessagesPage = lazy(() => import('./pages/MessagesPage').then((m) => ({ default: m.MessagesPage })));
const CallsPage = lazy(() => import('./pages/CallsPage').then((m) => ({ default: m.CallsPage })));
const LeaderboardPage = lazy(() =>
  import('./pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage }))
);
const AchievementsPage = lazy(() =>
  import('./pages/AchievementsPage').then((m) => ({ default: m.AchievementsPage }))
);
const AiAssistantPage = lazy(() =>
  import('./pages/AiAssistantPage').then((m) => ({ default: m.AiAssistantPage }))
);
const StudyPlannerPage = lazy(() =>
  import('./pages/StudyPlannerPage').then((m) => ({ default: m.StudyPlannerPage }))
);
const CalendarPage = lazy(() => import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);

function StudyMateRouter() {
  const { firebaseUser, authReady } = useAuth();
  const { reducedMotion } = useThemeAndI18n();
  const { t } = useTranslation();
  const [route, setRoute] = useState<PageRoute>('landing');
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [chatTargetUser, setChatTargetUser] = useState<UserPublicProfile | null>(null);

  useEffect(() => {
    if (!authReady) return;
    if (firebaseUser && (route === 'landing' || route === 'signin' || route === 'signup')) {
      setRoute('dashboard');
    } else if (!firebaseUser && route !== 'landing' && route !== 'signin' && route !== 'signup') {
      setRoute('landing');
    }
  }, [firebaseUser?.uid, authReady]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#EEF1FF] dark:bg-[#0B0E1D] text-sm text-slate-600 dark:text-slate-300">
        <div className="w-10 h-10 rounded-2xl border-2 border-[#725CFF] border-t-transparent animate-spin" />
        <span className="font-medium">{t('common.loadingWorkspace')}</span>
      </div>
    );
  }

  // Public routes
  if (!firebaseUser) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key={route}
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
        >
          {route === 'signin' ? (
            <AuthPages mode="signin" onNavigate={setRoute} />
          ) : route === 'signup' ? (
            <AuthPages mode="signup" onNavigate={setRoute} />
          ) : (
            <LandingPage onNavigate={setRoute} />
          )}
        </motion.div>
      </AnimatePresence>
    );
  }

  const pageTitles: Record<PageRoute, string> = {
    landing: t('common.brand'),
    signin: t('nav.signIn'),
    signup: t('nav.signUp'),
    dashboard: t('nav.dashboard'),
    discover: t('nav.discover'),
    room: t('nav.room'),
    friends: t('nav.friends'),
    messages: t('nav.messages'),
    calls: t('nav.calls'),
    leaderboard: t('nav.leaderboard'),
    achievements: t('nav.achievements'),
    ai: t('nav.ai'),
    planner: t('nav.planner'),
    calendar: t('nav.calendar'),
    analytics: t('nav.analytics'),
    profile: t('nav.profile'),
    settings: t('nav.settings'),
    notifications: t('nav.notifications'),
  };

  const enterRoom = (roomId: string) => {
    setActiveRoomId(roomId);
    setRoute('room');
  };

  return (
    <AppShell currentRoute={route} onNavigate={setRoute} pageTitle={pageTitles[route]}>
      <Suspense
        fallback={
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-slate-500">
            <div className="w-8 h-8 rounded-full border-2 border-[#725CFF] border-t-transparent animate-spin" />
            <span>{t('common.loadingModule')}</span>
          </div>
        }
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={`${route}_${route === 'room' ? activeRoomId || '' : ''}`}
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            {route === 'dashboard' && <DashboardPage onNavigate={setRoute} onEnterRoom={enterRoom} />}
            {route === 'discover' && <DiscoverRoomsPage onEnterRoom={enterRoom} />}
            {route === 'room' && activeRoomId && (
              <StudyRoomWorkspace roomId={activeRoomId} onLeave={() => setRoute('discover')} />
            )}
            {route === 'friends' && (
              <FriendsPage
                onNavigate={setRoute}
                onStartChatWith={(u) => {
                  setChatTargetUser(u);
                  setRoute('messages');
                }}
              />
            )}
            {route === 'messages' && <MessagesPage initialTargetUser={chatTargetUser} />}
            {route === 'calls' && <CallsPage />}
            {route === 'leaderboard' && <LeaderboardPage />}
            {route === 'achievements' && <AchievementsPage />}
            {route === 'ai' && <AiAssistantPage />}
            {route === 'planner' && <StudyPlannerPage onNavigate={setRoute} />}
            {route === 'calendar' && <CalendarPage />}
            {route === 'analytics' && <AnalyticsPage />}
            {route === 'profile' && <ProfilePage />}
            {route === 'settings' && <SettingsPage />}
            {route === 'notifications' && <NotificationsPage onNavigate={setRoute} />}
          </motion.div>
        </AnimatePresence>
      </Suspense>
    </AppShell>
  );
}

function AppWithMotionConfig() {
  const { reducedMotion } = useThemeAndI18n();
  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <ToastProvider>
        <AuthProvider>
          <RealtimeProvider>
            <StudyMateRouter />
          </RealtimeProvider>
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeAndI18nProvider>
        <AppWithMotionConfig />
      </ThemeAndI18nProvider>
    </ErrorBoundary>
  );
}
