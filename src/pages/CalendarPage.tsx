import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Calendar as CalendarIcon, Download, Plus, Trash2 } from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useThemeAndI18n } from '../contexts/ThemeAndI18nContext';
import { useToast } from '../contexts/ToastContext';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { formatLocalizedDate } from '../lib/i18n';
import { AnimatedEmptyState, MotionButton, MotionCard } from '../components/MotionPrimitives';
import { CalendarEvent } from '../types/studymate';

export function CalendarPage() {
  const { firebaseUser, isVerified } = useAuth();
  const { language, dateFormat } = useThemeAndI18n();
  const { showToast, confirmDialog } = useToast();
  const { t } = useTranslation();

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [startTime, setStartTime] = useState(() => {
    const d = new Date(Date.now() + 3600 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [endTime, setEndTime] = useState(() => {
    const d = new Date(Date.now() + 2 * 3600 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [participantsText, setParticipantsText] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState(15);
  const [conflictWarning, setConflictWarning] = useState('');

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = onSnapshot(
      query(collection(db, 'calendarEvents'), where('uid', '==', firebaseUser.uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as CalendarEvent);
        list.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
        setEvents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'calendarEvents')
    );
    return () => unsub();
  }, [firebaseUser?.uid]);

  // Conflict detector
  useEffect(() => {
    const s = new Date(startTime).getTime();
    const e = new Date(endTime).getTime();
    if (Number.isNaN(s) || Number.isNaN(e)) return;
    const conflict = events.find((ev) => {
      const es = new Date(ev.startTime).getTime();
      const ee = new Date(ev.endTime).getTime();
      return s < ee && e > es;
    });
    setConflictWarning(
      conflict
        ? t('calendar.conflictWarning', {
            title: conflict.title,
            time: formatLocalizedDate(conflict.startTime, language, dateFormat),
          })
        : ''
    );
  }, [startTime, endTime, events, language, dateFormat, t]);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified) {
      showToast(t('calendar.verifyRequired'), 'warning');
      return;
    }
    if (!title.trim()) return;
    const eventId = makeSafeId('evt');
    const participants = participantsText
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .slice(0, 20);

    try {
      await setDoc(doc(db, 'calendarEvents', eventId), {
        id: eventId,
        uid: firebaseUser.uid,
        title: title.trim().slice(0, 120),
        subject: (subject.trim() || 'Study').slice(0, 60),
        description: description.trim().slice(0, 500),
        startTime: new Date(startTime).toISOString(),
        endTime: new Date(endTime).toISOString(),
        roomId: '',
        participants,
        reminderMinutes: Math.min(1440, Math.max(0, Number(reminderMinutes || 15))),
        createdAt: serverTimestamp(),
      });

      setTitle('');
      setSubject('');
      setDescription('');
      setParticipantsText('');
      showToast(t('calendar.eventCreated'), 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `calendarEvents/${eventId}`);
    }
  };

  const handleDeleteEvent = async (ev: CalendarEvent) => {
    const confirmed = await confirmDialog({
      title: t('common.delete'),
      message: t('calendar.confirmDelete'),
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (!confirmed) return;
    try {
      await deleteDoc(doc(db, 'calendarEvents', ev.id));
      showToast(t('calendar.eventDeleted'), 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `calendarEvents/${ev.id}`);
    }
  };

  const downloadIcs = (ev: CalendarEvent) => {
    const formatIcsDate = (iso: string) =>
      new Date(iso).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//STUDYMATE//Study Calendar//EN',
      'BEGIN:VEVENT',
      `UID:${ev.id}@studymate`,
      `DTSTAMP:${formatIcsDate(new Date().toISOString())}`,
      `DTSTART:${formatIcsDate(ev.startTime)}`,
      `DTEND:${formatIcsDate(ev.endTime)}`,
      `SUMMARY:${ev.title} (${ev.subject})`,
      `DESCRIPTION:${ev.description || 'Scheduled study session on STUDYMATE'}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ev.title.toLowerCase().replace(/\s+/g, '-')}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{t('calendar.title')}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('calendar.subtitle')}</p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Create Event Form */}
        <MotionCard className="lg:col-span-5 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#171B2E]/95 space-y-4">
          <h3 className="text-base font-bold">{t('calendar.addEventTitle')}</h3>
          <form onSubmit={handleCreateEvent} className="space-y-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('calendar.eventTitlePlaceholder')}
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={t('calendar.subject')}
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">{t('calendar.startTime')}</label>
                <input
                  type="datetime-local"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{t('calendar.endTime')}</label>
                <input
                  type="datetime-local"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            {conflictWarning && (
              <div className="p-2.5 rounded-xl bg-[#FFB547]/15 border border-[#FFB547]/40 text-xs text-amber-800 dark:text-[#FFB86B] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{conflictWarning}</span>
              </div>
            )}

            <input
              type="text"
              value={participantsText}
              onChange={(e) => setParticipantsText(e.target.value)}
              placeholder={t('calendar.participantsLabel')}
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />

            <div className="flex items-center gap-3">
              <label className="text-xs font-medium whitespace-nowrap">{t('calendar.reminderLabel')}</label>
              <input
                type="number"
                min={0}
                max={1440}
                value={reminderMinutes}
                onChange={(e) => setReminderMinutes(Number(e.target.value))}
                className="w-20 px-2.5 py-1.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </div>

            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('calendar.notesPlaceholder')}
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />

            <MotionButton
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb]"
            >
              <Plus className="w-4 h-4" />
              <span>{t('calendar.addBtn')}</span>
            </MotionButton>
          </form>
        </MotionCard>

        {/* Upcoming Agenda List */}
        <MotionCard delay={0.05} className="lg:col-span-7 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#171B2E]/95 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">{t('calendar.upcoming', { count: events.length })}</h3>
          </div>

          {events.length === 0 ? (
            <AnimatedEmptyState
              title={t('calendar.noEvents')}
              description={t('calendar.emptyHint')}
              icon={<CalendarIcon className="w-6 h-6" />}
            />
          ) : (
            <div className="space-y-3">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="text-xs text-[#725CFF] dark:text-[#9c8cff] font-semibold">
                      {ev.subject} · {t('calendar.reminderBefore', { mins: ev.reminderMinutes ?? 15 })}
                    </div>
                    <div className="text-base font-bold truncate">{ev.title}</div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums">
                      {formatLocalizedDate(ev.startTime, language, dateFormat)} —{' '}
                      {formatLocalizedDate(ev.endTime, language, dateFormat)}
                    </div>
                    {ev.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 pt-1">{ev.description}</p>
                    )}
                    {ev.participants && ev.participants.length > 0 && (
                      <div className="text-xs text-slate-500 pt-1">
                        {t('calendar.participantsList', { list: ev.participants.join(', ') })}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => downloadIcs(ev)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title={t('calendar.exportIcs')}
                    >
                      <Download className="w-3.5 h-3.5 text-[#23C6B7]" />
                      <span>{t('calendar.exportIcs')}</span>
                    </button>
                    <button
                      onClick={() => handleDeleteEvent(ev)}
                      className="p-2 rounded-xl text-slate-400 hover:text-[#FF647C] hover:bg-[#FF647C]/10"
                      aria-label={t('common.delete')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </MotionCard>
      </div>
    </div>
  );
}
