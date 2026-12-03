import { LevelName } from '../types/studymate';

export interface LevelInfo {
  name: LevelName;
  minPoints: number;
  nextPoints: number | null;
}

export const LEVEL_TIERS: LevelInfo[] = [
  { name: 'Beginner', minPoints: 0, nextPoints: 250 },
  { name: 'Learner', minPoints: 250, nextPoints: 750 },
  { name: 'Dedicated Student', minPoints: 750, nextPoints: 1800 },
  { name: 'Expert', minPoints: 1800, nextPoints: 3500 },
  { name: 'Master', minPoints: 3500, nextPoints: 7000 },
  { name: 'Legend', minPoints: 7000, nextPoints: null },
];

export interface BadgeDefinition {
  id: string;
  name: string;
  description: string;
  criteria: string;
  tier: 'Bronze' | 'Silver' | 'Gold';
}

export const BADGE_DEFINITIONS: BadgeDefinition[] = [
  {
    id: 'Early Bird',
    name: 'Early Bird',
    description: 'Complete a verified focus session between 05:00 and 09:00 local time.',
    criteria: 'Morning focus session',
    tier: 'Bronze',
  },
  {
    id: 'Night Owl',
    name: 'Night Owl',
    description: 'Complete a verified focus session late at night (22:00 – 04:00).',
    criteria: 'Late night focus session',
    tier: 'Bronze',
  },
  {
    id: 'Focus Master',
    name: 'Focus Master',
    description: 'Complete at least 5 verified Pomodoro focus sessions.',
    criteria: '5+ completed sessions',
    tier: 'Silver',
  },
  {
    id: '7-Day Streak',
    name: '7-Day Streak',
    description: 'Maintain an unbroken 7-day study streak.',
    criteria: '7 consecutive study days',
    tier: 'Gold',
  },
  {
    id: 'Study Marathon',
    name: 'Study Marathon',
    description: 'Complete a 50+ minute deep focus session or reach 10 total study hours.',
    criteria: '50m session or 10h total',
    tier: 'Silver',
  },
  {
    id: 'Team Player',
    name: 'Team Player',
    description: 'Complete a synchronized group study session with peers in a live room.',
    criteria: 'Group room session',
    tier: 'Bronze',
  },
  {
    id: 'Helpful Student',
    name: 'Helpful Student',
    description: 'Share study resources or assist peers inside a virtual study room.',
    criteria: 'Shared peer resource',
    tier: 'Silver',
  },
  {
    id: 'Exam Champion',
    name: 'Exam Champion',
    description: 'Complete 3+ intensive STEM or Exam Prep sessions.',
    criteria: '3+ STEM/Exam sessions',
    tier: 'Gold',
  },
];

export function getLevelProgress(points: number): {
  current: LevelInfo;
  percent: number;
  pointsToNext: number;
} {
  let current = LEVEL_TIERS[0];
  for (const tier of LEVEL_TIERS) {
    if (points >= tier.minPoints) current = tier;
  }
  if (!current.nextPoints) {
    return { current, percent: 100, pointsToNext: 0 };
  }
  const span = current.nextPoints - current.minPoints;
  const progress = Math.max(0, points - current.minPoints);
  return {
    current,
    percent: Math.min(100, Math.round((progress / span) * 100)),
    pointsToNext: Math.max(0, current.nextPoints - points),
  };
}
