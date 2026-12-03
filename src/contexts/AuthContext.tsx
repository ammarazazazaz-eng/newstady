import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import { AppNotification, UserPrivateSettings, UserPublicProfile } from '../types/studymate';
import { assetUrl } from '../lib/runtimeConfig';
import { useThemeAndI18n } from './ThemeAndI18nContext';

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  const d = new Date(val as string | number);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserPublicProfile | null;
  privateSettings: UserPrivateSettings | null;
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  authReady: boolean;
  isVerified: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, username: string) => Promise<void>;
  sendVerificationEmail: () => Promise<void>;
  refreshUserVerification: () => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
  updateUserProfile: (patch: Partial<UserPublicProfile>) => Promise<void>;
  updatePrivateSettings: (patch: Partial<UserPrivateSettings>) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserPublicProfile | null>(null);
  const [privateSettings, setPrivateSettings] = useState<UserPrivateSettings | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const { setThemeMode, setLanguage, setDateFormat, setReducedMotion, language } = useThemeAndI18n();

  useEffect(() => {
    testConnection();
  }, []);

  const ensureUserDocuments = async (user: User, fallbackUsername?: string) => {
    const publicRef = doc(db, 'users', user.uid);
    const privateRef = doc(db, 'users', user.uid, 'private', 'settings');
    const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

    try {
      const publicSnap = await getDoc(publicRef);
      if (!publicSnap.exists()) {
        const cleanName = (fallbackUsername || user.displayName || user.email?.split('@')[0] || 'Scholar')
          .trim()
          .slice(0, 40);
        const initialProfile: Record<string, unknown> = {
          uid: user.uid,
          username: cleanName.length >= 2 ? cleanName : 'Scholar',
          avatarUrl: (user.photoURL || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')).slice(0, 500),
          country: 'International',
          region: 'Global',
          city: '',
          university: '',
          fieldOfStudy: 'General Studies',
          languages: ['English'],
          bio: 'Focused learner collaborating on STUDYMATE.',
          studyGoals: 'Complete 2 focused Pomodoro sessions daily.',
          studySchedule: 'Flexible',
          timezone: detectedTz.slice(0, 64),
          regionalCommunity: 'Global Scholars',
          totalHours: 0,
          totalPoints: 0,
          completedSessions: 0,
          streakDays: 0,
          longestStreak: 0,
          level: 'Beginner',
          badges: [],
          hideFromLeaderboard: false,
          showActivityToFriends: true,
          onlineStatus: 'online',
          lastSessionId: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(publicRef, initialProfile);
      }

      const privSnap = await getDoc(privateRef);
      if (!privSnap.exists()) {
        const initialPrivate: Record<string, unknown> = {
          uid: user.uid,
          email: (user.email || '').slice(0, 160),
          dailyGoalMinutes: 60,
          dndEnabled: false,
          dndStartHour: 22,
          dndEndHour: 7,
          allowImportantRemindersInDnd: true,
          preferredLanguage: language || 'en',
          dateFormat: 'DD/MM/YYYY',
          themeMode: 'system',
          reducedMotion: false,
          updatedAt: serverTimestamp(),
        };
        await setDoc(privateRef, initialPrivate);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  };

  useEffect(() => {
    let unsubPublic: (() => void) | null = null;
    let unsubPrivate: (() => void) | null = null;
    let unsubNotifs: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubPublic) unsubPublic();
      if (unsubPrivate) unsubPrivate();
      if (unsubNotifs) unsubNotifs();

      setFirebaseUser(user);

      if (!user) {
        setProfile(null);
        setPrivateSettings(null);
        setNotifications([]);
        setAuthReady(true);
        return;
      }

      await ensureUserDocuments(user);

      const publicPath = `users/${user.uid}`;
      unsubPublic = onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          if (snap.exists()) {
            setProfile(snap.data() as UserPublicProfile);
          }
          setAuthReady(true);
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, publicPath);
        }
      );

      const privatePath = `users/${user.uid}/private/settings`;
      unsubPrivate = onSnapshot(
        doc(db, 'users', user.uid, 'private', 'settings'),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as UserPrivateSettings;
            setPrivateSettings(data);
            if (data.themeMode) setThemeMode(data.themeMode);
            if (data.preferredLanguage) setLanguage(data.preferredLanguage);
            if (data.dateFormat) setDateFormat(data.dateFormat);
            if (typeof data.reducedMotion === 'boolean') setReducedMotion(data.reducedMotion);
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, privatePath);
        }
      );

      // Single-field where query sorted client-side to avoid missing composite index failures
      const notifQuery = query(
        collection(db, 'notifications'),
        where('recipientUid', '==', user.uid)
      );
      unsubNotifs = onSnapshot(
        notifQuery,
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as AppNotification)
            .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
          setNotifications(list);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'notifications');
        }
      );
    });

    return () => {
      unsubAuth();
      if (unsubPublic) unsubPublic();
      if (unsubPrivate) unsubPrivate();
      if (unsubNotifs) unsubNotifs();
    };
  }, []);

  const signInWithGoogle = async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    await ensureUserDocuments(cred.user);
  };

  const signInWithEmail = async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    await ensureUserDocuments(cred.user);
  };

  const signUpWithEmail = async (email: string, password: string, username: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: username.trim().slice(0, 40) });
    await sendEmailVerification(cred.user);
    await ensureUserDocuments(cred.user, username);
  };

  const sendVerificationEmail = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshUserVerification = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    const refreshed = auth.currentUser;
    setFirebaseUser({ ...refreshed } as User);
    return Boolean(refreshed.emailVerified);
  };

  const sendPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  };

  const signOut = async () => {
    if (auth.currentUser && profile) {
      try {
        await updateDoc(doc(db, 'users', auth.currentUser.uid), {
          onlineStatus: 'offline',
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore signout presence error
      }
    }
    await firebaseSignOut(auth);
  };

  const getIdToken = async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  };

  const updateUserProfile = async (patch: Partial<UserPublicProfile>) => {
    if (!auth.currentUser) return;
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    const safeKeys: Array<keyof UserPublicProfile> = [
      'username',
      'avatarUrl',
      'country',
      'region',
      'city',
      'university',
      'fieldOfStudy',
      'languages',
      'bio',
      'studyGoals',
      'studySchedule',
      'timezone',
      'regionalCommunity',
      'hideFromLeaderboard',
      'showActivityToFriends',
      'onlineStatus',
    ];
    for (const k of safeKeys) {
      if (patch[k] !== undefined) allowed[k] = patch[k];
    }
    try {
      await updateDoc(doc(db, 'users', auth.currentUser.uid), allowed);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${auth.currentUser.uid}`);
    }
  };

  const updatePrivateSettings = async (patch: Partial<UserPrivateSettings>) => {
    if (!auth.currentUser) return;
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    const safeKeys: Array<keyof UserPrivateSettings> = [
      'dailyGoalMinutes',
      'dndEnabled',
      'dndStartHour',
      'dndEndHour',
      'allowImportantRemindersInDnd',
      'preferredLanguage',
      'dateFormat',
      'themeMode',
      'reducedMotion',
    ];
    for (const k of safeKeys) {
      if (patch[k] !== undefined) allowed[k] = patch[k];
    }
    try {
      await updateDoc(doc(db, 'users', auth.currentUser.uid, 'private', 'settings'), allowed);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${auth.currentUser.uid}/private/settings`);
    }
  };

  const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        privateSettings,
        notifications,
        unreadNotificationsCount,
        authReady,
        isVerified: Boolean(firebaseUser?.emailVerified),
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendVerificationEmail,
        refreshUserVerification,
        sendPasswordReset,
        signOut,
        getIdToken,
        updateUserProfile,
        updatePrivateSettings,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
