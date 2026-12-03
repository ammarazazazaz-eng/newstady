import { jsPDF } from 'jspdf';
import { StudySessionRecord, UserPublicProfile } from '../types/studymate';

export function exportAnalyticsPdf(
  profile: UserPublicProfile,
  sessions: StudySessionRecord[],
  subjectTotals: Array<{ subject: string; minutes: number }>
) {
  const doc = new jsPDF();
  let y = 20;

  doc.setFontSize(20);
  doc.text('STUDYMATE — Productivity Analytics Report', 14, y);
  y += 10;

  doc.setFontSize(11);
  doc.setTextColor(80, 90, 105);
  doc.text(`Student: ${profile.username} (${profile.university || 'Independent Scholar'})`, 14, y);
  y += 6;
  doc.text(`Generated: ${new Date().toLocaleDateString()}`, 14, y);
  y += 12;

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(14);
  doc.text('Summary Metrics', 14, y);
  y += 8;

  doc.setFontSize(11);
  const metrics = [
    `Total Focus Hours: ${profile.totalHours.toFixed(2)} hrs`,
    `Total Experience Points: ${profile.totalPoints} XP (${profile.level})`,
    `Completed Pomodoro Sessions: ${profile.completedSessions}`,
    `Current Streak: ${profile.streakDays} days (Longest: ${profile.longestStreak} days)`,
    `Unlocked Badges: ${profile.badges.length > 0 ? profile.badges.join(', ') : 'None yet'}`,
  ];
  for (const line of metrics) {
    doc.text(line, 16, y);
    y += 7;
  }

  y += 6;
  doc.setFontSize(14);
  doc.text('Top Studied Subjects', 14, y);
  y += 8;
  doc.setFontSize(11);
  if (subjectTotals.length === 0) {
    doc.text('No sessions logged yet.', 16, y);
    y += 7;
  } else {
    for (const item of subjectTotals.slice(0, 8)) {
      doc.text(`- ${item.subject}: ${item.minutes} minutes`, 16, y);
      y += 7;
    }
  }

  y += 6;
  doc.setFontSize(14);
  doc.text('Recent Verified Study Sessions', 14, y);
  y += 8;
  doc.setFontSize(10);
  for (const s of sessions.slice(0, 14)) {
    if (y > 275) {
      doc.addPage();
      y = 20;
    }
    doc.text(`${s.subject} — ${s.durationMinutes} min (+${s.pointsAwarded} XP)`, 16, y);
    y += 6;
  }

  doc.save(`studymate-analytics-${profile.username.toLowerCase().replace(/\s+/g, '-')}.pdf`);
}

export function exportAiNotesPdf(title: string, content: string) {
  const doc = new jsPDF();
  doc.setFontSize(18);
  doc.text(title || 'STUDYMATE AI Study Notes', 14, 20);
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(`Exported from STUDYMATE on ${new Date().toLocaleString()}`, 14, 28);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  const lines = doc.splitTextToSize(content, 180);
  let y = 38;
  for (const line of lines) {
    if (y > 280) {
      doc.addPage();
      y = 20;
    }
    doc.text(line, 14, y);
    y += 6;
  }

  doc.save(`studymate-notes-${Date.now()}.pdf`);
}
