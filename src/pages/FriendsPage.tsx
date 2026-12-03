import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, MessageSquare, Search, Trash2, UserCheck, UserPlus, Users, X } from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useRealtime } from '../contexts/RealtimeContext';
import { useToast } from '../contexts/ToastContext';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { COUNTRIES, getCountryFlag, REGIONAL_COMMUNITIES } from '../lib/i18n';
import { assetUrl } from '../lib/runtimeConfig';
import { AnimatedEmptyState, MotionButton, MotionCard } from '../components/MotionPrimitives';
import { FriendRequest, PageRoute, UserPublicProfile } from '../types/studymate';

interface FriendsPageProps {
  onNavigate: (route: PageRoute) => void;
  onStartChatWith: (targetUser: UserPublicProfile) => void;
}

export function FriendsPage({ onStartChatWith }: FriendsPageProps) {
  const { firebaseUser, profile, isVerified } = useAuth();
  const { onlineUids } = useRealtime();
  const { showToast, confirmDialog } = useToast();
  const { t } = useTranslation();

  const [allUsers, setAllUsers] = useState<UserPublicProfile[]>([]);
  const [incomingReqs, setIncomingReqs] = useState<FriendRequest[]>([]);
  const [outgoingReqs, setOutgoingReqs] = useState<FriendRequest[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [countryFilter, setCountryFilter] = useState('all');
  const [communityFilter, setCommunityFilter] = useState('all');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [scheduleFilter, setScheduleFilter] = useState('all');

  useEffect(() => {
    if (!firebaseUser) return;

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), where('hideFromLeaderboard', '==', false)),
      (snap) => {
        setAllUsers(
          snap.docs
            .map((d) => d.data() as UserPublicProfile)
            .filter((u) => u.uid !== firebaseUser.uid)
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubIn = onSnapshot(
      query(collection(db, 'friendRequests'), where('toUid', '==', firebaseUser.uid)),
      (snap) => setIncomingReqs(snap.docs.map((d) => d.data() as FriendRequest)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
    );

    const unsubOut = onSnapshot(
      query(collection(db, 'friendRequests'), where('fromUid', '==', firebaseUser.uid)),
      (snap) => setOutgoingReqs(snap.docs.map((d) => d.data() as FriendRequest)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
    );

    return () => {
      unsubUsers();
      unsubIn();
      unsubOut();
    };
  }, [firebaseUser?.uid]);

  const acceptedFriendUids = new Set<string>();
  const friendshipDocMap = new Map<string, FriendRequest>();

  incomingReqs
    .filter((r) => r.status === 'accepted')
    .forEach((r) => {
      acceptedFriendUids.add(r.fromUid);
      friendshipDocMap.set(r.fromUid, r);
    });
  outgoingReqs
    .filter((r) => r.status === 'accepted')
    .forEach((r) => {
      acceptedFriendUids.add(r.toUid);
      friendshipDocMap.set(r.toUid, r);
    });

  const pendingOutgoingUids = new Set(
    outgoingReqs.filter((r) => r.status === 'pending').map((r) => r.toUid)
  );
  const pendingIncoming = incomingReqs.filter((r) => r.status === 'pending');

  const handleSendFriendRequest = async (target: UserPublicProfile) => {
    if (!firebaseUser || !profile || !isVerified) {
      showToast(t('friends.verifyRequired'), 'warning');
      return;
    }
    const reqId = makeSafeId('freq');
    try {
      await setDoc(doc(db, 'friendRequests', reqId), {
        id: reqId,
        fromUid: firebaseUser.uid,
        fromName: profile.username.slice(0, 40),
        fromAvatar: profile.avatarUrl || '',
        fromCountry: profile.country || '',
        toUid: target.uid,
        toName: target.username.slice(0, 40),
        toAvatar: target.avatarUrl || '',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const notifId = makeSafeId('notif');
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: target.uid,
        senderUid: firebaseUser.uid,
        type: 'friend_request',
        title: t('friends.addFriend'),
        body: t('friends.requestSentToast', { name: profile.username }),
        linkTarget: 'friends',
        read: false,
        createdAt: serverTimestamp(),
      });

      showToast(t('friends.requestSentToast', { name: target.username }), 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `friendRequests/${reqId}`);
    }
  };

  const handleRespondRequest = async (req: FriendRequest, status: 'accepted' | 'rejected') => {
    if (!firebaseUser || !isVerified) return;
    try {
      await updateDoc(doc(db, 'friendRequests', req.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      if (status === 'accepted' && profile) {
        const notifId = makeSafeId('notif');
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientUid: req.fromUid,
          senderUid: firebaseUser.uid,
          type: 'friend_request',
          title: t('friends.accept'),
          body: t('friends.requestAcceptedToast', { name: profile.username }),
          linkTarget: 'friends',
          read: false,
          createdAt: serverTimestamp(),
        });
        showToast(t('friends.requestAcceptedToast', { name: req.fromName }), 'success');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `friendRequests/${req.id}`);
    }
  };

  const handleRemoveFriend = async (friend: UserPublicProfile) => {
    const req = friendshipDocMap.get(friend.uid);
    if (!req) return;
    const confirmed = await confirmDialog({
      title: t('friends.removeBtn'),
      message: t('friends.confirmRemove', { name: friend.username }),
      confirmLabel: t('friends.removeBtn'),
      danger: true,
    });
    if (!confirmed) return;
    try {
      await deleteDoc(doc(db, 'friendRequests', req.id));
      showToast(t('friends.friendRemovedToast', { name: friend.username }), 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `friendRequests/${req.id}`);
    }
  };

  const friendsList = allUsers.filter((u) => acceptedFriendUids.has(u.uid));

  const filteredPartners = allUsers.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      u.username.toLowerCase().includes(q) ||
      (u.university || '').toLowerCase().includes(q) ||
      (u.fieldOfStudy || '').toLowerCase().includes(q) ||
      (u.country || '').toLowerCase().includes(q) ||
      (u.timezone || '').toLowerCase().includes(q);
    const matchesCountry = countryFilter === 'all' || u.country === countryFilter;
    const matchesCommunity = communityFilter === 'all' || u.regionalCommunity === communityFilter;
    const matchesLang =
      languageFilter === 'all' ||
      (u.languages || []).some((l) => l.toLowerCase().includes(languageFilter.toLowerCase()));
    const matchesSchedule = scheduleFilter === 'all' || u.studySchedule === scheduleFilter;
    return matchesSearch && matchesCountry && matchesCommunity && matchesLang && matchesSchedule;
  });

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{t('friends.title')}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('friends.subtitle')}</p>
      </div>

      {/* Pending Requests + Connected Friends */}
      <div className="grid lg:grid-cols-12 gap-6">
        <MotionCard className="lg:col-span-5 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#171B2E]/95 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">
              {t('friends.incomingRequests', { count: pendingIncoming.length })}
            </h3>
          </div>
          {pendingIncoming.length === 0 ? (
            <p className="text-xs text-slate-500">{t('common.noData')}</p>
          ) : (
            <div className="space-y-3">
              {pendingIncoming.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={req.fromAvatar || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
                      alt={req.fromName}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{req.fromName}</div>
                      <div className="text-xs text-slate-500 truncate">{req.fromCountry || '—'}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleRespondRequest(req, 'accepted')}
                      className="p-2 rounded-xl bg-[#2ECC91] text-white hover:opacity-90"
                      title={t('friends.accept')}
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleRespondRequest(req, 'rejected')}
                      className="p-2 rounded-xl bg-[#FF647C] text-white hover:opacity-90"
                      title={t('friends.decline')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </MotionCard>

        <MotionCard delay={0.05} className="lg:col-span-7 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#171B2E]/95 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">{t('friends.myFriends', { count: friendsList.length })}</h3>
          </div>
          {friendsList.length === 0 ? (
            <p className="text-xs text-slate-500">{t('friends.noStudents')}</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {friendsList.map((f) => {
                const isLiveOnline = onlineUids.has(f.uid);
                return (
                  <div
                    key={f.uid}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        <img
                          src={f.avatarUrl || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
                          alt={f.username}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover"
                        />
                        <span
                          className={`absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-[#171B2E] ${
                            isLiveOnline ? 'bg-[#2ECC91]' : 'bg-slate-400'
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">
                          {getCountryFlag(f.country)} {f.username}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {f.showActivityToFriends
                            ? `${isLiveOnline ? t('common.online') : t('common.offline')} · ${f.totalHours.toFixed(1)}${t('common.hoursShort')}`
                            : f.fieldOfStudy}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => onStartChatWith(f)}
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={t('friends.messageBtn')}
                      >
                        <MessageSquare className="w-4 h-4 text-[#725CFF]" />
                      </button>
                      <button
                        onClick={() => handleRemoveFriend(f)}
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-[#FF647C]/10 text-slate-400 hover:text-[#FF647C]"
                        title={t('friends.removeBtn')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </MotionCard>
      </div>

      {/* Find Your Study Partner */}
      <div className="space-y-4">
        <h3 className="text-xl font-bold tracking-tight">{t('friends.discoverStudents')}</h3>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('friends.searchPlaceholder')}
              className="w-full ps-9 pe-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#171B2E]"
            />
          </div>
          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#171B2E]"
          >
            <option value="all">{t('friends.allCountries')}</option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.name}>
                {c.flag} {c.name}
              </option>
            ))}
          </select>
          <select
            value={communityFilter}
            onChange={(e) => setCommunityFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#171B2E]"
          >
            <option value="all">{t('friends.allCommunities')}</option>
            {REGIONAL_COMMUNITIES.map((rc) => (
              <option key={rc} value={rc}>
                {rc}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#171B2E]"
            >
              <option value="all">{t('friends.languageFilter')}</option>
              <option value="English">English</option>
              <option value="Arabic">العربية</option>
              <option value="French">Français</option>
            </select>
            <select
              value={scheduleFilter}
              onChange={(e) => setScheduleFilter(e.target.value)}
              className="px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#171B2E]"
            >
              <option value="all">{t('friends.scheduleFilter')}</option>
              <option value="Morning">{t('friends.schedules.Morning')}</option>
              <option value="Afternoon">{t('friends.schedules.Afternoon')}</option>
              <option value="Evening">{t('friends.schedules.Evening')}</option>
              <option value="Night Owl">{t('friends.schedules.Night Owl')}</option>
              <option value="Flexible">{t('friends.schedules.Flexible')}</option>
            </select>
          </div>
        </div>

        {filteredPartners.length === 0 ? (
          <AnimatedEmptyState
            title={t('friends.noStudents')}
            description={t('friends.clearFiltersHint')}
            icon={<Users className="w-6 h-6" />}
          />
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredPartners.map((u, idx) => {
              const isFriend = acceptedFriendUids.has(u.uid);
              const isPending = pendingOutgoingUids.has(u.uid);
              const isLiveOnline = onlineUids.has(u.uid);
              return (
                <MotionCard
                  key={u.uid}
                  delay={Math.min(0.24, idx * 0.03)}
                  interactive
                  className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#171B2E]/95 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="relative shrink-0">
                        <img
                          src={u.avatarUrl || assetUrl('src/assets/images/avatar_scholar_showcase_1796245667798.jpg')}
                          alt={u.username}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-full object-cover"
                        />
                        <span
                          className={`absolute -bottom-0.5 -end-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-[#171B2E] ${
                            isLiveOnline ? 'bg-[#2ECC91]' : 'bg-slate-400'
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm truncate">
                          {getCountryFlag(u.country)} {u.username}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {u.university || u.regionalCommunity}
                        </div>
                      </div>
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                      <div>
                        {u.fieldOfStudy || '—'} · {u.studySchedule || 'Flexible'} · {u.timezone || 'UTC'}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 line-clamp-2">{u.bio}</div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      {u.level} · {u.totalHours.toFixed(1)}
                      {t('common.hoursShort')}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onStartChatWith(u)}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {t('friends.messageBtn')}
                      </button>
                      {isFriend ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2ECC91]">
                          <UserCheck className="w-3.5 h-3.5" /> {t('friends.alreadyFriends')}
                        </span>
                      ) : isPending ? (
                        <span className="text-xs text-slate-400">{t('friends.requestSent')}</span>
                      ) : (
                        <MotionButton
                          onClick={() => handleSendFriendRequest(u)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb]"
                        >
                          <UserPlus className="w-3.5 h-3.5" /> {t('friends.addFriend')}
                        </MotionButton>
                      )}
                    </div>
                  </div>
                </MotionCard>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
