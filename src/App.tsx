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

const VALID_ROUTES = new Set<PageRoute>([
  'landing',
  'signin',
  'signup',
  'dashboard',
  'discover',
  'room',
  'friends',
  'messages',
  'calls',
  'leaderboard',
  'achievements',
  'ai',
  'planner',
  'calendar',
  'analytics',
  'profile',
  'settings',
  'notifications',
]);

const PUBLIC_ROUTES = new Set<PageRoute>(['landing', 'signin', 'signup']);

function parseRouteFromLocation(): { route: PageRoute; roomId: string | null } {
  if (typeof window === 'undefined') {
    return { route: 'landing', roomId: null };
  }

  let rawPath = '';
  const hash = window.location.hash || '';
  if (hash.startsWith('#/')) {
    rawPath = hash.slice(2);
  } else if (hash.startsWith('#') && hash.length > 1) {
    rawPath = hash.slice(1);
  } else {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
    let pathname = window.location.pathname || '/';
    if (base && base !== '/' && pathname.startsWith(base)) {
      pathname = pathname.slice(base.length);
    }
    rawPath = pathname.replace(/^\/+/, '');
  }

  const cleanSegments = rawPath.split('?')[0].split('/').filter(Boolean);
  if (cleanSegments.length === 0 || cleanSegments[0] === 'index.html') {
    return { route: 'landing', roomId: null };
  }

  const head = cleanSegments[0].toLowerCase() as PageRoute;
  if (head === 'room') {
    const roomId = cleanSegments[1] ? decodeURIComponent(cleanSegments[1]) : null;
    return roomId ? { route: 'room', roomId } : { route: 'discover', roomId: null };
  }

  if (VALID_ROUTES.has(head)) {
    return { route: head, roomId: null };
  }

  return { route: 'landing', roomId: null };
}

function buildHashUrl(route: PageRoute, roomId?: string | null): string {
  if (route === 'landing') return '#/';
  if (route === 'room' && roomId) return `#/room/${encodeURIComponent(roomId)}`;
  return `#/${route}`;
}

function StudyMateRouter() {
  const { firebaseUser, authReady } = useAuth();
  const { reducedMotion } = useThemeAndI18n();
  const { t } = useTranslation();

  const initialLoc = parseRouteFromLocation();
  const [route, setRouteState] = useState<PageRoute>(initialLoc.route);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(initialLoc.roomId);
  const [chatTargetUser, setChatTargetUser] = useState<UserPublicProfile | null>(null);

  const navigate = (nextRoute: PageRoute, roomIdParam?: string | null, replace = false) => {
    const safeRoute: PageRoute = VALID_ROUTES.has(nextRoute) ? nextRoute : 'dashboard';
    const nextRoomId = safeRoute === 'room' ? roomIdParam ?? activeRoomId : null;
    const finalRoute: PageRoute = safeRoute === 'room' && !nextRoomId ? 'discover' : safeRoute;

    setRouteState(finalRoute);
    if (finalRoute === 'room' && nextRoomId) {
      setActiveRoomId(nextRoomId);
    } else if (finalRoute !== 'room') {
      setActiveRoomId(null);
    }

    if (typeof window !== 'undefined') {
      const targetHash = buildHashUrl(finalRoute, nextRoomId);
      const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '') || '';
      const rootPath = `${base}/`.replace(/\/{2,}/g, '/');
      if (replace) {
        window.history.replaceState(null, '', `${rootPath}${targetHash}`);
      } else if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
    }
  };

  // Normalize non-hash deep links (e.g. /newstady/discover served via 404.html) & sync Back/Forward
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '') || '';
    const rootPath = `${base}/`.replace(/\/{2,}/g, '/');
    if (window.location.pathname !== rootPath && !window.location.hash) {
      const parsed = parseRouteFromLocation();
      window.history.replaceState(null, '', `${rootPath}${buildHashUrl(parsed.route, parsed.roomId)}`);
    }

    const handleLocationSync = () => {
      const parsed = parseRouteFromLocation();
      setRouteState(parsed.route);
      setActiveRoomId(parsed.roomId);
    };

    window.addEventListener('hashchange', handleLocationSync);
    window.addEventListener('popstate', handleLocationSync);
    return () => {
      window.removeEventListener('hashchange', handleLocationSync);
      window.removeEventListener('popstate', handleLocationSync);
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (firebaseUser && PUBLIC_ROUTES.has(route)) {
      navigate('dashboard', null, true);
    } else if (!firebaseUser && !PUBLIC_ROUTES.has(route)) {
      navigate('landing', null, true);
    }
  }, [firebaseUser?.uid, authReady, route]);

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
            <AuthPages mode="signin" onNavigate={(r) => navigate(r)} />
          ) : route === 'signup' ? (
            <AuthPages mode="signup" onNavigate={(r) => navigate(r)} />
          ) : (
            <LandingPage onNavigate={(r) => navigate(r)} />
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
    navigate('room', roomId);
  };

  return (
    <AppShell currentRoute={route} onNavigate={(r) => navigate(r)} pageTitle={pageTitles[route]}>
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
            {route === 'dashboard' && <DashboardPage onNavigate={(r) => navigate(r)} onEnterRoom={enterRoom} />}
            {route === 'discover' && <DiscoverRoomsPage onEnterRoom={enterRoom} />}
            {route === 'room' &&
              (activeRoomId ? (
                <StudyRoomWorkspace roomId={activeRoomId} onLeave={() => navigate('discover')} />
              ) : (
                <DiscoverRoomsPage onEnterRoom={enterRoom} />
              ))}
            {route === 'friends' && (
              <FriendsPage
                onNavigate={(r) => navigate(r)}
                onStartChatWith={(u) => {
                  setChatTargetUser(u);
                  navigate('messages');
                }}
              />
            )}
            {route === 'messages' && <MessagesPage initialTargetUser={chatTargetUser} />}
            {route === 'calls' && <CallsPage />}
            {route === 'leaderboard' && <LeaderboardPage />}
            {route === 'achievements' && <AchievementsPage />}
            {route === 'ai' && <AiAssistantPage />}
            {route === 'planner' && <StudyPlannerPage onNavigate={(r) => navigate(r)} />}
            {route === 'calendar' && <CalendarPage />}
            {route === 'analytics' && <AnalyticsPage />}
            {route === 'profile' && <ProfilePage />}
            {route === 'settings' && <SettingsPage />}
            {route === 'notifications' && <NotificationsPage onNavigate={(r) => navigate(r)} />}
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
