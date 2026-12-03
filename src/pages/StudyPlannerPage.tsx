import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { CalendarPlus, CheckCircle2, Plus, RefreshCw, Sparkles, Square, Target, Trash2 } from 'lucide-react';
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
import { useThemeAndI18n } from '../contexts/ThemeAndI18nContext';
import { useToast } from '../contexts/ToastContext';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import {
  AiClientError,
  AiRequestPhase,
  callSmartSession,
  getLocalizedAiErrorMessage,
} from '../lib/aiClient';
import { PageRoute, SmartSessionPlan, StudyGoal } from '../types/studymate';

interface StudyPlannerPageProps {
  onNavigate: (route: PageRoute) => void;
}

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  const d = new Date(val as string | number);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

export function StudyPlannerPage({ onNavigate }: StudyPlannerPageProps) {
  const { t } = useTranslation();
  const { firebaseUser, isVerified, getIdToken } = useAuth();
  const { language } = useThemeAndI18n();
  const { showToast, confirmDialog } = useToast();

  // Smart Session Generator (AI Tool #12)
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(50);
  const [participantsCount, setParticipantsCount] = useState(4);
  const [difficulty, setDifficulty] = useState('Intermediate');
  const [planLang, setPlanLang] = useState<string>(language);
  const [phase, setPhase] = useState<AiRequestPhase>('idle');
  const [retryAttempt, setRetryAttempt] = useState(1);
  const [generatedPlan, setGeneratedPlan] = useState<SmartSessionPlan | null>(null);
  const [planError, setPlanError] = useState('');
  const [canRetry, setCanRetry] = useState(false);

  // Personal Study Goals
  const [goals, setGoals] = useState<StudyGoal[]>([]);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalSubject, setGoalSubject] = useState('');
  const [goalMinutes, setGoalMinutes] = useState(60);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = onSnapshot(
      query(collection(db, 'studyGoals'), where('uid', '==', firebaseUser.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as StudyGoal)
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setGoals(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'studyGoals')
    );
    return () => unsub();
  }, [firebaseUser?.uid]);

  const isBusy = phase === 'connecting' || phase === 'retrying';

  const runGenerateSession = async () => {
    if (!subject.trim() || !topic.trim() || isBusy) return;
    setPlanError('');
    setCanRetry(false);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const token = await getIdToken();
      if (!token) throw { status: 401, code: 'UNAUTHENTICATED', message: 'Please sign in again.', retryable: false } as AiClientError;

      const { plan } = await callSmartSession({
        token,
        payload: {
          subject: subject.trim(),
          topic: topic.trim(),
          durationMinutes,
          participantsCount,
          difficulty,
          language: (planLang === 'ar' || planLang === 'fr' ? planLang : 'en'),
        },
        signal: controller.signal,
        onStatus: (nextPhase, detail) => {
          setPhase(nextPhase);
          if (detail?.attempt) setRetryAttempt(detail.attempt);
        },
      });
      setGeneratedPlan(plan);
    } catch (err) {
      const normalized = err as AiClientError;
      if (normalized?.code === 'CANCELLED') {
        setPhase('cancelled');
        setCanRetry(true);
        return;
      }
      setPhase('error');
      const localized = getLocalizedAiErrorMessage(
        normalized?.status !== undefined
          ? normalized
          : { status: 500, code: 'AI_ERROR', message: err instanceof Error ? err.message : t('common.errorGeneric'), retryable: true },
        language
      );
      setPlanError(localized);
      setCanRetry(normalized?.retryable !== false);
    } finally {
      abortRef.current = null;
    }
  };

  const handleGenerateSession = (e: React.FormEvent) => {
    e.preventDefault();
    void runGenerateSession();
  };

  const handleScheduleGeneratedPlan = async () => {
    if (!firebaseUser || !generatedPlan || !isVerified) return;
    const start = new Date(Date.now() + 3600 * 1000);
    const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
    const eventId = makeSafeId('evt');
    const goalId = makeSafeId('goal');

    await setDoc(doc(db, 'calendarEvents', eventId), {
      id: eventId,
      uid: firebaseUser.uid,
      title: generatedPlan.title.slice(0, 120),
      subject: subject.slice(0, 60),
      description: `${generatedPlan.objectives.slice(0, 2).join('; ')}`.slice(0, 500),
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      roomId: '',
      participants: [],
      reminderMinutes: 15,
      createdAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'studyGoals', goalId), {
      id: goalId,
      uid: firebaseUser.uid,
      title: generatedPlan.title.slice(0, 120),
      subject: subject.slice(0, 60),
      targetMinutes: Math.min(2000, Math.max(5, durationMinutes)),
      completedMinutes: 0,
      status: 'active',
      dueDate: start.toISOString().slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    showToast(t('planner.savedToCalendar'), 'success');
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified || !goalTitle.trim()) return;
    const goalId = makeSafeId('goal');
    await setDoc(doc(db, 'studyGoals', goalId), {
      id: goalId,
      uid: firebaseUser.uid,
      title: goalTitle.trim().slice(0, 120),
      subject: (goalSubject.trim() || 'General').slice(0, 60),
      targetMinutes: Math.min(2000, Math.max(5, Number(goalMinutes || 60))),
      completedMinutes: 0,
      status: 'active',
      dueDate: new Date().toISOString().slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setGoalTitle('');
    setGoalSubject('');
    showToast(t('common.saved'), 'success');
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{t('planner.title')}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('planner.subtitle')}</p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* AI Smart Session Generator */}
        <div className="lg:col-span-7 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161A30] space-y-5">
          <div>
            <div className="flex items-center gap-2 font-bold text-base">
              <Sparkles className="w-4 h-4 text-[#725CFF]" />
              <span>{t('planner.aiGeneratorTitle')}</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t('planner.aiGeneratorSubtitle')}</p>
          </div>

          <form onSubmit={handleGenerateSession} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">{t('rooms.subject')}</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={t('planner.subjectPlaceholder')}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{t('planner.topicLabel')}</label>
                <input
                  type="text"
                  required
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder={t('planner.topicPlaceholder')}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">{t('planner.durationLabel')}</label>
                <input
                  type="number"
                  min={15}
                  max={240}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322] font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{t('planner.participantsLabel')}</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={participantsCount}
                  onChange={(e) => setParticipantsCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322] font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{t('planner.difficultyLabel')}</label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                >
                  <option value="Beginner">{t('planner.difficulties.Beginner')}</option>
                  <option value="Intermediate">{t('planner.difficulties.Intermediate')}</option>
                  <option value="Advanced">{t('planner.difficulties.Advanced')}</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{t('settings.languageLabel')}</label>
                <select
                  value={planLang}
                  onChange={(e) => setPlanLang(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
                >
                  <option value="en">English</option>
                  <option value="ar">العربية</option>
                  <option value="fr">Français</option>
                </select>
              </div>
            </div>

            {planError && (
              <div className="p-3 rounded-xl bg-[#FF647C]/10 border border-[#FF647C]/30 text-xs text-[#FF647C] flex items-center justify-between gap-2">
                <span>{planError}</span>
                {canRetry && (
                  <button
                    type="button"
                    onClick={runGenerateSession}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FF647C] text-white font-semibold"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {t('planner.retryGenBtn')}
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center gap-2">
              {!isBusy ? (
                <button
                  type="submit"
                  className="px-4 py-2.5 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb]"
                >
                  {t('planner.generateBtn')}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled
                    className="px-4 py-2.5 text-xs font-semibold rounded-xl bg-[#725CFF]/70 text-white"
                  >
                    {phase === 'retrying'
                      ? t('ai.statusRetrying', { attempt: retryAttempt, max: 3 })
                      : t('planner.generatingBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="inline-flex items-center gap-1 px-3 py-2.5 text-xs font-semibold rounded-xl bg-[#FF647C] text-white"
                  >
                    <Square className="w-3 h-3" />
                    {t('planner.cancelGenBtn')}
                  </button>
                </>
              )}
            </div>
          </form>

          {generatedPlan && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold">{generatedPlan.title}</h3>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleScheduleGeneratedPlan}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#2ECC91] text-white hover:opacity-90"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>{t('planner.saveToCalendar')}</span>
                  </button>
                  <button
                    onClick={() => onNavigate('calendar')}
                    className="text-xs font-semibold text-[#725CFF] hover:underline"
                  >
                    {t('nav.calendar')}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-500">{t('planner.objectives')}</div>
                <ul className="list-disc ps-5 text-xs space-y-1 text-slate-700 dark:text-slate-300">
                  {generatedPlan.objectives?.map((o, i) => (
                    <li key={i}>{o}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-500">
                  {t('planner.agenda')} ({generatedPlan.breakSchedule})
                </div>
                <div className="space-y-2">
                  {generatedPlan.agenda?.map((a, i) => (
                    <div key={i} className="p-3 rounded-xl bg-slate-50 dark:bg-[#101322] text-xs">
                      <span className="font-mono font-semibold text-[#725CFF]">{a.minuteRange}</span>{' '}
                      <span className="font-semibold">{a.phase}:</span> {a.details}
                    </div>
                  ))}
                </div>
              </div>

              {generatedPlan.activities?.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-500">{t('planner.activities')}</div>
                  <ul className="list-disc ps-5 text-xs space-y-1 text-slate-700 dark:text-slate-300">
                    {generatedPlan.activities.map((act, i) => (
                      <li key={i}>{act}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-500">{t('planner.revisionQuestions')}</div>
                <ul className="list-decimal ps-5 text-xs space-y-1 text-slate-700 dark:text-slate-300">
                  {generatedPlan.revisionQuestions?.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>
            </motion.div>
          )}
        </div>

        {/* Personal Study Goals */}
        <div className="lg:col-span-5 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161A30] space-y-5">
          <div className="flex items-center gap-2 font-bold text-base">
            <Target className="w-4 h-4 text-[#23C6B7]" />
            <span>{t('planner.goalsTitle')}</span>
          </div>

          <form onSubmit={handleAddGoal} className="space-y-3">
            <input
              type="text"
              required
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder={t('planner.goalTitlePlaceholder')}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={goalSubject}
                onChange={(e) => setGoalSubject(e.target.value)}
                placeholder={t('planner.subjectPlaceholder')}
                className="px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
              />
              <input
                type="number"
                min={5}
                max={2000}
                value={goalMinutes}
                onChange={(e) => setGoalMinutes(Number(e.target.value))}
                placeholder={t('planner.targetMinutesLabel')}
                className="px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101322] font-mono tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-xl bg-[#23C6B7] text-slate-950 hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" /> {t('planner.addGoalBtn')}
            </button>
          </form>

          <div className="space-y-3 pt-2">
            {goals.length === 0 ? (
              <p className="text-xs text-slate-500">{t('planner.noGoals')}</p>
            ) : (
              goals.map((g) => {
                const pct = Math.min(100, Math.round((g.completedMinutes / Math.max(1, g.targetMinutes)) * 100));
                return (
                  <div key={g.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className={`text-sm font-semibold truncate ${g.status === 'completed' ? 'line-through text-slate-400' : ''}`}>
                          {g.title}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          {g.subject} · {g.completedMinutes}/{g.targetMinutes}{t('common.minutesShort')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => {
                            const nextMins = Math.min(g.targetMinutes, g.completedMinutes + 15);
                            updateDoc(doc(db, 'studyGoals', g.id), {
                              completedMinutes: nextMins,
                              status: nextMins >= g.targetMinutes ? 'completed' : 'active',
                              updatedAt: serverTimestamp(),
                            });
                          }}
                          className="px-2 py-1 text-[10px] font-semibold rounded-lg bg-[#725CFF]/10 text-[#725CFF] hover:bg-[#725CFF]/20"
                        >
                          {t('planner.logMinutes')}
                        </button>
                        <button
                          onClick={() =>
                            updateDoc(doc(db, 'studyGoals', g.id), {
                              completedMinutes: g.targetMinutes,
                              status: g.status === 'completed' ? 'active' : 'completed',
                              updatedAt: serverTimestamp(),
                            })
                          }
                          className="p-1 text-[#2ECC91] hover:bg-emerald-50 dark:hover:bg-emerald-950 rounded"
                          title={t('planner.markComplete')}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={async () => {
                            const ok = await confirmDialog({
                              title: t('common.delete'),
                              message: t('planner.confirmDeleteGoal'),
                              danger: true,
                            });
                            if (ok) await deleteDoc(doc(db, 'studyGoals', g.id));
                          }}
                          className="p-1 text-slate-400 hover:text-[#FF647C] rounded"
                          title={t('common.delete')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-[#2ECC91] transition-all duration-300" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
