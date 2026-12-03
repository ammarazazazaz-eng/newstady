import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Lottie } from 'lottie-react';
import {
  BookOpen,
  Bot,
  Calculator,
  CalendarClock,
  Code2,
  Download,
  FileSearch,
  FileText,
  FileUp,
  HelpCircle,
  History,
  Languages,
  Layers,
  ListChecks,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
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
import { exportAiNotesPdf } from '../lib/pdfExport';
import {
  AiClientError,
  AiRequestPhase,
  callAiAssistantStream,
  getLocalizedAiErrorMessage,
} from '../lib/aiClient';
import { AI_ORBIT_LOTTIE } from '../lib/lottiePresets';
import { MotionButton, MotionCard } from '../components/MotionPrimitives';
import { AiConversation, AiTurn } from '../types/studymate';

const AI_TOOL_DEFS = [
  { id: 'assistant', icon: Bot, color: 'text-[#725CFF] bg-[#725CFF]/10' },
  { id: 'homework', icon: BookOpen, color: 'text-[#23C6B7] bg-[#23C6B7]/10' },
  { id: 'math', icon: Calculator, color: 'text-[#FFB86B] bg-[#FFB86B]/15' },
  { id: 'programming', icon: Terminal, color: 'text-[#2ECC91] bg-[#2ECC91]/10' },
  { id: 'code_explain', icon: Code2, color: 'text-[#725CFF] bg-[#725CFF]/10' },
  { id: 'summarize', icon: FileText, color: 'text-[#23C6B7] bg-[#23C6B7]/10' },
  { id: 'pdf', icon: FileSearch, color: 'text-[#FFB547] bg-[#FFB547]/15' },
  { id: 'quiz', icon: ListChecks, color: 'text-[#2ECC91] bg-[#2ECC91]/10' },
  { id: 'flashcards', icon: Layers, color: 'text-[#725CFF] bg-[#725CFF]/10' },
  { id: 'plan', icon: CalendarClock, color: 'text-[#23C6B7] bg-[#23C6B7]/10' },
  { id: 'translate', icon: Languages, color: 'text-[#FFB86B] bg-[#FFB86B]/15' },
] as const;

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  const d = new Date(val as string | number);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

export function AiAssistantPage() {
  const { t } = useTranslation();
  const { firebaseUser, isVerified, getIdToken } = useAuth();
  const { language, reducedMotion } = useThemeAndI18n();
  const { showToast, confirmDialog } = useToast();

  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [mode, setMode] = useState<string>('assistant');
  const [targetLanguage, setTargetLanguage] = useState<string>('Arabic');
  const [prompt, setPrompt] = useState('');
  const [turns, setTurns] = useState<AiTurn[]>([]);
  const [streamingReply, setStreamingReply] = useState('');
  const [phase, setPhase] = useState<AiRequestPhase>('idle');
  const [retryInfo, setRetryInfo] = useState<{ attempt: number; maxAttempts: number }>({ attempt: 1, maxAttempts: 3 });
  const [error, setError] = useState('');
  const [canRetry, setCanRetry] = useState(false);
  const [attachment, setAttachment] = useState<{
    mimeType: string;
    dataBase64: string;
    fileName: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const lastSubmissionRef = useRef<{ prompt: string; mode: string; attachment: typeof attachment } | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    const q = query(collection(db, 'aiConversations'), where('uid', '==', firebaseUser.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as AiConversation)
          .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
        setConversations(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'aiConversations')
    );
    return () => unsub();
  }, [firebaseUser?.uid]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length, streamingReply]);

  const isBusy = phase === 'connecting' || phase === 'retrying' || phase === 'streaming';

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setError(t('ai.fileTooLarge'));
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setAttachment({
        mimeType: file.type || 'text/plain',
        dataBase64: base64,
        fileName: file.name,
      });
    };
    reader.readAsDataURL(file);
  };

  const runAiRequest = async (submissionPrompt: string, submissionMode: string, submissionAttachment: typeof attachment, appendUserTurn: boolean) => {
    if ((!submissionPrompt.trim() && !submissionAttachment) || isBusy) return;
    setError('');
    setCanRetry(false);
    setStreamingReply('');
    lastSubmissionRef.current = {
      prompt: submissionPrompt,
      mode: submissionMode,
      attachment: submissionAttachment,
    };

    const userTurn: AiTurn = {
      role: 'user',
      content: submissionAttachment
        ? `[${submissionAttachment.fileName}] ${submissionPrompt.trim() || 'Analyze this study material.'}`
        : submissionPrompt.trim(),
      timestamp: new Date().toISOString(),
    };

    const baseTurns = appendUserTurn ? [...turns, userTurn] : turns;
    if (appendUserTurn) {
      setTurns(baseTurns);
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const token = await getIdToken();
      if (!token) throw { status: 401, code: 'UNAUTHENTICATED', message: 'Please sign in again.', retryable: false } as AiClientError;

      const { reply } = await callAiAssistantStream({
        token,
        payload: {
          mode: submissionMode,
          prompt: submissionPrompt.trim(),
          history: baseTurns.slice(-7, -1).map((item) => ({ role: item.role, content: item.content })),
          language,
          targetLanguage: submissionMode === 'translate' ? targetLanguage : undefined,
          attachment: submissionAttachment || undefined,
        },
        dedupKey: `ai:${firebaseUser?.uid}:${submissionMode}`,
        signal: controller.signal,
        onStatus: (nextPhase, detail) => {
          setPhase(nextPhase);
          if (detail?.attempt) {
            setRetryInfo({ attempt: detail.attempt, maxAttempts: detail.maxAttempts || 3 });
          }
        },
        onChunk: (accumulated) => {
          setStreamingReply(accumulated);
        },
      });

      const aiTurn: AiTurn = {
        role: 'assistant',
        content: reply,
        timestamp: new Date().toISOString(),
      };
      const updatedTurns = [...baseTurns, aiTurn].slice(-100);
      setTurns(updatedTurns);
      setStreamingReply('');
      setPrompt('');
      setAttachment(null);
      setPhase('done');

      if (firebaseUser && isVerified) {
        if (activeConvId) {
          await updateDoc(doc(db, 'aiConversations', activeConvId), {
            mode: submissionMode,
            messages: updatedTurns,
            updatedAt: serverTimestamp(),
          });
        } else {
          const newId = makeSafeId('aiconv');
          const title = (userTurn.content || 'AI Session').slice(0, 80);
          await setDoc(doc(db, 'aiConversations', newId), {
            id: newId,
            uid: firebaseUser.uid,
            title,
            mode: submissionMode,
            messages: updatedTurns,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setActiveConvId(newId);
        }
      }
    } catch (err) {
      const normalized = err as AiClientError;
      setStreamingReply('');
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
      setError(localized);
      setCanRetry(normalized?.retryable !== false);
    } finally {
      abortRef.current = null;
    }
  };

  const handleAsk = (e: React.FormEvent) => {
    e.preventDefault();
    void runAiRequest(prompt, mode, attachment, true);
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleRetry = () => {
    if (lastSubmissionRef.current) {
      const { prompt: p, mode: m, attachment: a } = lastSubmissionRef.current;
      // Last user turn is already in `turns`, so don't duplicate it if it matches
      const lastTurn = turns[turns.length - 1];
      const shouldAppend = !(lastTurn && lastTurn.role === 'user' && lastTurn.content.includes(p.trim()));
      void runAiRequest(p, m, a, shouldAppend);
    } else {
      void runAiRequest(prompt, mode, attachment, true);
    }
  };

  const handleExportPdf = () => {
    if (turns.length === 0) return;
    const body = turns
      .map((turn) => `${turn.role === 'user' ? 'Student' : 'STUDYMATE AI'}:\n${turn.content}`)
      .join('\n\n----------------------------------------\n\n');
    exportAiNotesPdf(`STUDYMATE — ${t(`ai.modes.${mode}.name`)}`, body);
    showToast(t('ai.exportPdfBtn'), 'success');
  };

  const statusText =
    phase === 'connecting'
      ? t('ai.statusConnecting')
      : phase === 'retrying'
      ? t('ai.statusRetrying', { attempt: retryInfo.attempt, max: retryInfo.maxAttempts })
      : phase === 'streaming'
      ? t('ai.statusStreaming')
      : phase === 'done'
      ? t('ai.statusDone')
      : phase === 'cancelled'
      ? t('ai.statusCancelled')
      : phase === 'error'
      ? t('ai.statusError')
      : t('ai.statusIdle');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{t('ai.title')}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('ai.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <MotionButton
            onClick={() => {
              if (isBusy) handleCancel();
              setActiveConvId(null);
              setTurns([]);
              setAttachment(null);
              setError('');
              setPhase('idle');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl sm-glass-card hover:border-[#725CFF]/40"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('ai.newChat')}</span>
          </MotionButton>
          <MotionButton
            onClick={handleExportPdf}
            disabled={turns.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('ai.exportPdfBtn')}</span>
          </MotionButton>
        </div>
      </div>

      {/* 11 Interactive AI Tool Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {AI_TOOL_DEFS.map((tool) => {
          const Icon = tool.icon;
          const active = mode === tool.id;
          return (
            <motion.button
              key={tool.id}
              type="button"
              whileHover={{ y: -2, scale: 1.015 }}
              whileTap={{ scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              onClick={() => setMode(tool.id)}
              className={`p-3 rounded-2xl border text-start transition-all flex flex-col gap-1.5 ${
                active
                  ? 'border-[#725CFF] bg-[#725CFF]/15 dark:bg-[#725CFF]/25 shadow-sm ring-1 ring-[#725CFF]/40 backdrop-blur-md'
                  : 'sm-glass-card sm-glass-card-hover'
              }`}
            >
              <div className={`w-7 h-7 rounded-xl flex items-center justify-center ${tool.color}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="text-xs font-bold truncate">{t(`ai.modes.${tool.id}.name`)}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1">
                {t(`ai.modes.${tool.id}.desc`)}
              </div>
            </motion.button>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        {/* Saved History Sidebar */}
        <MotionCard className="lg:col-span-3 rounded-2xl sm-glass-card p-4 space-y-3 max-h-[240px] lg:max-h-[600px] overflow-y-auto">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <History className="w-3.5 h-3.5 text-[#725CFF]" />
            <span>{t('ai.savedHistory')} ({conversations.length})</span>
          </div>
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-400">{t('ai.noHistory')}</p>
          ) : (
            <div className="space-y-2">
              {conversations.map((c) => (
                <div
                  key={c.id}
                  className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    activeConvId === c.id
                      ? 'border-[#725CFF] bg-[#725CFF]/10'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                  onClick={() => {
                    setActiveConvId(c.id);
                    setMode(c.mode || 'assistant');
                    setTurns(c.messages || []);
                    setError('');
                  }}
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{c.title}</div>
                    <div className="text-[10px] text-slate-500">{t(`ai.modes.${c.mode}.name`, { defaultValue: c.mode })}</div>
                  </div>
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      const ok = await confirmDialog({
                        title: t('common.delete'),
                        message: t('ai.deleteConvConfirm'),
                        danger: true,
                      });
                      if (ok) {
                        await deleteDoc(doc(db, 'aiConversations', c.id));
                        if (activeConvId === c.id) {
                          setActiveConvId(null);
                          setTurns([]);
                        }
                      }
                    }}
                    className="p-1 text-slate-400 hover:text-[#FF647C] shrink-0"
                    aria-label={t('common.delete')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </MotionCard>

        {/* Main Streaming Chat Workspace */}
        <MotionCard delay={0.05} className="sm-chat-workspace lg:col-span-9 rounded-2xl sm-glass-card flex flex-col min-h-[460px] h-[68dvh] lg:h-[600px] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200/70 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-3 bg-white/35 dark:bg-slate-900/35">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Sparkles className="w-4 h-4 text-[#725CFF]" />
              <span>{t(`ai.modes.${mode}.name`)}</span>
            </div>

            <div className="flex items-center gap-3">
              {mode === 'translate' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500">{t('ai.targetLanguageLabel')}</span>
                  <select
                    value={targetLanguage}
                    onChange={(e) => setTargetLanguage(e.target.value)}
                    className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 text-xs"
                  >
                    <option value="Arabic">العربية</option>
                    <option value="English">English</option>
                    <option value="French">Français</option>
                    <option value="Spanish">Español</option>
                    <option value="German">Deutsch</option>
                  </select>
                </div>
              )}

              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                  phase === 'error'
                    ? 'bg-[#FF647C]/15 text-[#FF647C]'
                    : phase === 'retrying'
                    ? 'bg-[#FFB547]/20 text-[#FFB547]'
                    : isBusy
                    ? 'bg-[#725CFF]/15 text-[#725CFF]'
                    : phase === 'done'
                    ? 'bg-[#2ECC91]/15 text-[#2ECC91]'
                    : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {statusText}
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {turns.length === 0 && !streamingReply ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
                <div className="w-24 h-24">
                  <Lottie src={AI_ORBIT_LOTTIE} autoplay={!reducedMotion} loop={!reducedMotion} className="w-24 h-24" />
                </div>
                <h3 className="text-lg font-bold">{t('ai.emptyStateTitle')}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t('ai.emptyStateDesc')}
                </p>
              </div>
            ) : (
              <>
                {turns.map((turn, i) => (
                  <motion.div
                    key={i}
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        turn.role === 'user'
                          ? 'bg-[#725CFF] text-white'
                          : 'bg-slate-100 dark:bg-[#1E2340] text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {turn.content}
                    </div>
                  </motion.div>
                ))}

                {streamingReply && (
                  <div className="flex justify-start">
                    <div className="max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap bg-slate-100 dark:bg-[#1E2340] text-slate-900 dark:text-slate-100 border border-[#725CFF]/30">
                      {streamingReply}
                      <span className="inline-block w-2 h-4 ms-1 bg-[#725CFF] animate-pulse align-middle" />
                    </div>
                  </div>
                )}

                {isBusy && !streamingReply && (
                  <div className="flex items-center gap-3 text-xs text-slate-500">
                    <div className="w-9 h-9">
                      <Lottie src={AI_ORBIT_LOTTIE} autoplay={!reducedMotion} loop={!reducedMotion} className="w-9 h-9" />
                    </div>
                    <span>{statusText}</span>
                  </div>
                )}
              </>
            )}
            <div ref={scrollEndRef} />
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mx-4 mb-2 p-3 rounded-xl bg-[#FF647C]/10 border border-[#FF647C]/30 text-xs text-[#FF647C] flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-medium flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 shrink-0" />
                  {error}
                </span>
                {canRetry && (
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#FF647C] text-white font-semibold hover:opacity-90"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{t('ai.retryLastBtn')}</span>
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Input Bar */}
          <form onSubmit={handleAsk} className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            {attachment && (
              <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-[#725CFF]/10 text-xs text-[#725CFF] dark:text-indigo-300">
                <span className="truncate">{attachment.fileName}</span>
                <button type="button" onClick={() => setAttachment(null)} className="text-[#FF647C] font-semibold">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <label
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                title={t('ai.uploadFile')}
              >
                <FileUp className="w-4 h-4 text-[#23C6B7]" />
                <span className="hidden sm:inline">{t('ai.uploadFile')}</span>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv"
                  className="hidden"
                  onChange={handleFileUpload}
                />
              </label>

              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={t('ai.promptPlaceholder')}
                className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#101322]"
              />

              {isBusy ? (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-4 py-2.5 rounded-xl bg-[#FF647C] text-white hover:opacity-90 inline-flex items-center gap-1.5 text-xs font-semibold shrink-0"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>{t('ai.cancelBtn')}</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!prompt.trim() && !attachment}
                  className="px-4 py-2.5 rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] disabled:opacity-50 inline-flex items-center gap-1.5 text-xs font-semibold shrink-0"
                >
                  <Send className="w-4 h-4 rtl:rotate-180" />
                  <span>{t('ai.sendBtn')}</span>
                </button>
              )}
            </div>
          </form>
        </MotionCard>
      </div>
    </div>
  );
}
