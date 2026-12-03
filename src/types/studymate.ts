export type LanguageCode = 'en' | 'ar' | 'fr';
export type ThemeMode = 'light' | 'dark' | 'system';
export type DateFormatPreference = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';

export type PageRoute =
  | 'landing'
  | 'signin'
  | 'signup'
  | 'dashboard'
  | 'discover'
  | 'room'
  | 'friends'
  | 'messages'
  | 'calls'
  | 'leaderboard'
  | 'achievements'
  | 'ai'
  | 'planner'
  | 'calendar'
  | 'analytics'
  | 'profile'
  | 'settings'
  | 'notifications';

export type RoomType =
  | 'Silent Study'
  | 'Group Study'
  | 'Exam Prep'
  | 'Language Learning'
  | 'Programming'
  | 'University Study';

export type LevelName =
  | 'Beginner'
  | 'Learner'
  | 'Dedicated Student'
  | 'Expert'
  | 'Master'
  | 'Legend';

export interface UserPublicProfile {
  uid: string;
  username: string;
  avatarUrl: string;
  country: string;
  region?: string;
  city: string;
  university: string;
  fieldOfStudy: string;
  languages: string[];
  bio: string;
  studyGoals: string;
  studySchedule: string;
  timezone: string;
  regionalCommunity: string;
  totalHours: number;
  totalPoints: number;
  completedSessions: number;
  streakDays: number;
  longestStreak: number;
  level: LevelName;
  badges: string[];
  hideFromLeaderboard: boolean;
  showActivityToFriends: boolean;
  onlineStatus: 'online' | 'studying' | 'dnd' | 'offline';
  lastSessionId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateSettings {
  uid: string;
  email: string;
  dailyGoalMinutes: number;
  dndEnabled: boolean;
  dndStartHour: number;
  dndEndHour: number;
  allowImportantRemindersInDnd: boolean;
  preferredLanguage: LanguageCode;
  dateFormat?: DateFormatPreference;
  themeMode: ThemeMode;
  reducedMotion: boolean;
  updatedAt?: unknown;
}

export interface StudyRoom {
  id: string;
  name: string;
  description: string;
  subject: string;
  roomType: RoomType;
  privacy: 'public' | 'private';
  inviteCode: string;
  capacity: number;
  studyGoal: string;
  hostId: string;
  hostName: string;
  coverImage: string;
  country: string;
  language: string;
  timerMode: 'focus' | 'shortBreak' | 'longBreak' | 'custom';
  timerDurationSec: number;
  timerRemainingSec: number;
  timerRunning: boolean;
  timerStartedAtMs: number;
  activeCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoomMember {
  uid: string;
  username: string;
  avatarUrl: string;
  role: 'host' | 'member';
  isMuted: boolean;
  isVideoOn: boolean;
  isSpeaking: boolean;
  joinedAt?: unknown;
}

export interface RoomMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  text: string;
  replyToId?: string;
  replyToText?: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentUrl?: string;
  reactions?: string[];
  edited: boolean;
  deleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoomResource {
  id: string;
  roomId: string;
  uploaderId: string;
  uploaderName: string;
  title: string;
  urlOrContent: string;
  resourceType: 'link' | 'note' | 'file';
  createdAt?: unknown;
}

export interface StudySessionRecord {
  id: string;
  uid: string;
  roomId?: string;
  subject: string;
  durationMinutes: number;
  pointsAwarded: number;
  verificationSignature: string;
  completedAt?: unknown;
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  title?: string;
  participantIds: string[];
  lastMessage?: string;
  lastSenderId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DirectMessage {
  id: string;
  conversationId: string;
  participantIds: string[];
  senderId: string;
  senderName: string;
  text: string;
  replyToId?: string;
  replyToText?: string;
  mediaData?: string;
  mediaType?: string;
  mediaName?: string;
  reactions?: string[];
  readBy?: string[];
  edited: boolean;
  deleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  fromName: string;
  fromAvatar?: string;
  fromCountry?: string;
  toUid: string;
  toName: string;
  toAvatar?: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  recipientUid: string;
  senderUid?: string;
  type:
    | 'friend_request'
    | 'message'
    | 'room_invite'
    | 'session_reminder'
    | 'achievement'
    | 'leaderboard'
    | 'group_session';
  title: string;
  body: string;
  linkTarget?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface StudyGoal {
  id: string;
  uid: string;
  title: string;
  subject: string;
  targetMinutes: number;
  completedMinutes: number;
  status: 'active' | 'completed';
  dueDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CalendarEvent {
  id: string;
  uid: string;
  title: string;
  subject: string;
  description?: string;
  startTime: string;
  endTime: string;
  roomId?: string;
  participants?: string[];
  reminderMinutes?: number;
  createdAt?: unknown;
}

export interface AiTurn {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface AiConversation {
  id: string;
  uid: string;
  title: string;
  mode: string;
  messages: AiTurn[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SmartSessionPlan {
  title: string;
  objectives: string[];
  agenda: Array<{ minuteRange: string; phase: string; details: string }>;
  activities: string[];
  breakSchedule: string;
  revisionQuestions: string[];
}
