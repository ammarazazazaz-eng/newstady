import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  apiKey: string;
  projectId: string;
};

const PORT = Number(process.env.PORT) || 3000;
const REWARD_SECRET = process.env.REWARD_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

const PRIMARY_AI_MODEL = 'gemini-4-hydrogen';
const FALLBACK_AI_MODEL = 'gemini-3.1-flash-lite';
const AI_REQUEST_TIMEOUT_MS = 45_000;

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  expiresAt: number;
}

interface AuthedRequest extends Request {
  user?: VerifiedUser;
}

const tokenCache = new Map<string, VerifiedUser>();

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedUser | null> {
  if (!idToken || idToken.length > 4096) return null;
  const cached = tokenCache.get(idToken);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
      }>;
    };
    const u = data.users?.[0];
    if (!u?.localId) return null;
    const verified: VerifiedUser = {
      uid: u.localId,
      email: u.email || '',
      emailVerified: Boolean(u.emailVerified),
      displayName: u.displayName || 'Student',
      expiresAt: Date.now() + 60_000,
    };
    tokenCache.set(idToken, verified);
    return verified;
  } catch {
    return null;
  }
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED', retryable: false });
    return;
  }
  const token = authHeader.slice(7).trim();
  const user = await verifyFirebaseIdToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session token.', code: 'AUTH_INVALID', retryable: false });
    return;
  }
  req.user = user;
  next();
}

// Simple per-user sliding window rate limiter
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= maxRequests) return false;
  recent.push(now);
  rateBuckets.set(key, recent);
  return true;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface NormalizedAiError {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
}

function classifyAiError(err: unknown): NormalizedAiError {
  const raw = err instanceof Error ? err.message : String(err || 'AI request failed');
  const lower = raw.toLowerCase();
  const errObj = err as { status?: number; code?: number | string } | null;
  const numericStatus = typeof errObj?.status === 'number' ? errObj.status : 0;

  if (lower.includes('abort') || lower.includes('cancelled')) {
    return { status: 499, code: 'CANCELLED', message: 'Request cancelled.', retryable: false };
  }
  if (lower.includes('timed out') || lower.includes('timeout')) {
    return {
      status: 504,
      code: 'TIMEOUT',
      message: 'The AI service took too long to respond. Please retry.',
      retryable: true,
    };
  }
  if (
    numericStatus === 400 ||
    lower.includes('400') ||
    lower.includes('invalid_argument') ||
    lower.includes('api_key_invalid')
  ) {
    return {
      status: 400,
      code: 'BAD_REQUEST',
      message: lower.includes('api_key')
        ? 'The configured Gemini API key is invalid. Check Settings > Secrets.'
        : 'The AI request could not be processed. Please adjust your prompt or file and try again.',
      retryable: false,
    };
  }
  if (numericStatus === 401 || lower.includes('401') || lower.includes('unauthenticated')) {
    return {
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Authentication with the AI service failed. Please verify your server configuration.',
      retryable: false,
    };
  }
  if (numericStatus === 403 || lower.includes('403') || lower.includes('permission_denied')) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'Access denied for the AI model. Please verify the Gemini API key permissions in Settings > Secrets.',
      retryable: false,
    };
  }
  if (numericStatus === 404 || lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'Requested AI model was not found.',
      retryable: false,
    };
  }
  if (numericStatus === 429 || lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: 'AI quota or rate limit temporarily exceeded (429). Please wait a moment and retry.',
      retryable: true,
    };
  }
  if (numericStatus === 503 || lower.includes('503') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return {
      status: 503,
      code: 'UNAVAILABLE',
      message: 'The AI model is temporarily overloaded (503). Please retry shortly.',
      retryable: true,
    };
  }
  if (
    lower.includes('fetch failed') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('network')
  ) {
    return {
      status: 503,
      code: 'NETWORK_ERROR',
      message: 'Temporary network interruption reaching the AI service. Please retry.',
      retryable: true,
    };
  }
  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'The AI service encountered an unexpected error. Please retry.',
    retryable: true,
  };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Request aborted'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('Request aborted'));
      },
      { once: true }
    );
  });
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) throw new Error('Request aborted');
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('AI request timed out')), timeoutMs);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Request aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    promise
      .then((val) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      });
  });
}

async function callWithBackoffAndFallback<T>(
  operation: (model: string) => Promise<T>,
  options: { maxAttempts?: number; timeoutMs?: number; signal?: AbortSignal; contextLabel?: string } = {}
): Promise<{ result: T; modelUsed: string; attempts: number }> {
  const maxAttempts = options.maxAttempts ?? 3;
  const timeoutMs = options.timeoutMs ?? AI_REQUEST_TIMEOUT_MS;
  const models = [PRIMARY_AI_MODEL, FALLBACK_AI_MODEL];
  let totalAttempts = 0;
  let lastError: NormalizedAiError | null = null;

  for (const model of models) {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (options.signal?.aborted) {
        throw { status: 499, code: 'CANCELLED', message: 'Request cancelled.', retryable: false };
      }
      totalAttempts++;
      try {
        const result = await withTimeout(operation(model), timeoutMs, options.signal);
        return { result, modelUsed: model, attempts: totalAttempts };
      } catch (err) {
        const classified = classifyAiError(err);
        lastError = classified;
        // Technical diagnostic log without API keys or user secrets
        console.warn(
          `[STUDYMATE AI] ${options.contextLabel || 'request'} failed on ${model} (attempt ${attempt}/${maxAttempts}): ${classified.status} ${classified.code}`
        );

        // Never auto-retry auth, validation, or cancellation errors
        if (!classified.retryable) {
          throw classified;
        }

        if (attempt < maxAttempts) {
          const baseDelay = 700 * Math.pow(2, attempt - 1);
          const jitter = Math.floor(Math.random() * 450);
          await sleep(baseDelay + jitter, options.signal);
        }
      }
    }
    // Only fall back to secondary model if primary failed with transient availability/quota issue
    if (lastError && lastError.status !== 503 && lastError.status !== 429 && lastError.status !== 504) {
      break;
    }
  }

  throw lastError || {
    status: 503,
    code: 'UNAVAILABLE',
    message: 'The AI service is currently busy. Please try again in a moment.',
    retryable: true,
  };
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

const MODE_PROMPTS: Record<string, string> = {
  assistant:
    'Act as a supportive, rigorous AI Study Assistant. Explain concepts clearly, connect ideas to intuition, and end with a quick active-recall check question.',
  explain:
    'Break the concept down step-by-step with intuition, real-world analogies, worked examples, and a quick comprehension check.',
  homework:
    'Act as an AI Homework Helper. Guide the student through the assignment step-by-step, highlighting key formulas, common pitfalls, and verification checks.',
  math:
    'Act as an AI Math Solver. Solve the problem step-by-step, showing every algebraic, geometric, or calculus transformation and explaining WHY each step is valid.',
  programming:
    'Act as an AI Programming Assistant. Help write, refactor, or debug code with clean explanations, complexity notes, edge-case checks, and well-commented examples.',
  code:
    'Help with the programming exercise or debugging error. Explain the root cause, walk through the reasoning, and provide clean annotated code.',
  code_explain:
    'Act as an AI Code Explainer. Walk through the provided code line-by-line or block-by-block, clarifying data flow, time/space complexity, and potential edge cases.',
  summarize:
    'Act as an AI Course Summarizer. Condense the lecture, chapter, or material into clear structured headings, bullet takeaways, key definitions, and core formulas.',
  pdf:
    'Act as an AI PDF Analyzer. Extract the thesis, structured section summaries, critical figures/definitions, and key study takeaways from the uploaded document.',
  notes:
    'Generate clean, export-ready study notes with structured headings, core formulas/definitions, and illustrative examples.',
  quiz:
    'Act as an AI Quiz Generator. Create 5 thoughtful multiple-choice questions (options A-D) testing conceptual mastery, followed by a detailed Answer Key explaining why each answer is right.',
  flashcards:
    'Act as an AI Flashcard Generator. Produce 6–8 high-yield study flashcards formatted clearly as Q: ... and A: ... pairs.',
  plan:
    'Act as an AI Study Plan Generator. Build a realistic, time-boxed study schedule with daily/weekly milestones, Pomodoro intervals, and spaced-repetition review blocks.',
  translate:
    'Act as an AI Academic Translator. Translate the educational content accurately into the target language while preserving technical terms and adding brief terminology notes where helpful.',
};

const ALLOWED_AI_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/markdown',
  'text/csv',
]);

function buildAiRequestParts(body: {
  mode?: string;
  prompt?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  language?: string;
  targetLanguage?: string;
  attachment?: { mimeType: string; dataBase64: string; fileName?: string };
}): {
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  systemInstruction: string;
} {
  const mode = typeof body.mode === 'string' && MODE_PROMPTS[body.mode] ? body.mode : 'assistant';
  const language = body.language === 'ar' ? 'ar' : body.language === 'fr' ? 'fr' : 'en';

  const langInstruction =
    language === 'ar'
      ? 'Respond in clear, natural academic Arabic (keeping code identifiers or essential international technical terms in English alongside Arabic explanation).'
      : language === 'fr'
      ? 'Respond in clear, rigorous academic French.'
      : 'Respond in clear, rigorous academic English.';

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (body.attachment) {
    if (!ALLOWED_AI_MIMES.has(body.attachment.mimeType)) {
      throw {
        status: 400,
        code: 'UNSUPPORTED_FILE',
        message: 'Unsupported file type. Upload PDF, PNG, JPEG, WEBP, TXT, MD, or CSV.',
        retryable: false,
      };
    }
    if (typeof body.attachment.dataBase64 !== 'string' || body.attachment.dataBase64.length > 12_000_000) {
      throw {
        status: 400,
        code: 'FILE_TOO_LARGE',
        message: 'Uploaded file exceeds the 8 MB limit.',
        retryable: false,
      };
    }
    parts.push({
      inlineData: {
        mimeType: body.attachment.mimeType,
        data: body.attachment.dataBase64,
      },
    });
  }

  const historyContext = Array.isArray(body.history)
    ? body.history
        .slice(-8)
        .map((m) => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${String(m.content || '').slice(0, 1400)}`)
        .join('\n')
    : '';

  const translateNote =
    mode === 'translate' && body.targetLanguage
      ? `Target translation language: ${String(body.targetLanguage).slice(0, 40)}.`
      : '';

  const userText = [
    historyContext ? `Previous conversation context:\n${historyContext}\n` : '',
    body.attachment?.fileName ? `Attached study file: ${String(body.attachment.fileName).slice(0, 160)}\n` : '',
    `Tool mode: ${mode}. ${MODE_PROMPTS[mode]}`,
    translateNote,
    `Student input: ${(body.prompt || 'Please analyze, summarize, and explain the attached study material.').slice(0, 7000)}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  parts.push({ text: userText });

  return {
    parts,
    systemInstruction: `You are STUDYMATE AI Tutor, an encouraging, world-class academic mentor. Teach reasoning and step-by-step insight clearly using clean formatting. ${langInstruction}`,
  };
}

// Server-side authoritative study session registry (prevents point & duration tampering)
interface ActiveStudySession {
  sessionId: string;
  uid: string;
  roomId: string;
  subject: string;
  durationMinutes: number;
  startedAtMs: number;
  claimed: boolean;
}
const activeSessions = new Map<string, ActiveStudySession>();

const LEVELS = [
  { name: 'Beginner', minPoints: 0 },
  { name: 'Learner', minPoints: 250 },
  { name: 'Dedicated Student', minPoints: 750 },
  { name: 'Expert', minPoints: 1800 },
  { name: 'Master', minPoints: 3500 },
  { name: 'Legend', minPoints: 7000 },
] as const;

function computeLevel(points: number): string {
  let current: string = LEVELS[0].name;
  for (const lvl of LEVELS) {
    if (points >= lvl.minPoints) current = lvl.name;
  }
  return current;
}

// Room real-time timer & WebRTC state
interface RoomTimerState {
  mode: 'focus' | 'shortBreak' | 'longBreak' | 'custom';
  durationSec: number;
  remainingSec: number;
  running: boolean;
  startedAtMs: number;
}

interface ConnectedClient {
  ws: WebSocket;
  uid: string;
  username: string;
  avatarUrl: string;
  roomId: string | null;
}

const roomTimers = new Map<string, RoomTimerState>();
const roomPeers = new Map<string, Set<ConnectedClient>>();
const userSockets = new Map<string, Set<ConnectedClient>>();

function computeRemainingSec(timer: RoomTimerState): number {
  if (!timer.running) return timer.remainingSec;
  const elapsedSec = Math.floor((Date.now() - timer.startedAtMs) / 1000);
  return Math.max(0, timer.remainingSec - elapsedSec);
}

function broadcastToRoom(roomId: string, payload: unknown, exclude?: ConnectedClient) {
  const peers = roomPeers.get(roomId);
  if (!peers) return;
  const encoded = JSON.stringify(payload);
  for (const peer of peers) {
    if (peer !== exclude && peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(encoded);
    }
  }
}

function broadcastAll(payload: unknown) {
  const encoded = JSON.stringify(payload);
  for (const sockets of userSockets.values()) {
    for (const sock of sockets) {
      if (sock.ws.readyState === WebSocket.OPEN) {
        sock.ws.send(encoded);
      }
    }
  }
}

function sendToUser(uid: string, payload: unknown) {
  const sockets = userSockets.get(uid);
  if (!sockets) return;
  const encoded = JSON.stringify(payload);
  for (const sock of sockets) {
    if (sock.ws.readyState === WebSocket.OPEN) {
      sock.ws.send(encoded);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'studymate-backend',
      aiConfigured: Boolean(getGeminiClient()),
      primaryModel: PRIMARY_AI_MODEL,
      fallbackModel: FALLBACK_AI_MODEL,
    });
  });

  app.get('/api/webrtc/ice-servers', requireAuth, (_req, res) => {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      {
        urls: [
          'stun:stun.l.google.com:19302',
          'stun:stun1.l.google.com:19302',
          'stun:stun2.l.google.com:19302',
        ],
      },
    ];
    if (process.env.TURN_URL) {
      iceServers.push({
        urls: process.env.TURN_URL,
        username: process.env.TURN_USERNAME || undefined,
        credential: process.env.TURN_CREDENTIAL || undefined,
      });
    }
    res.json({ iceServers });
  });

  // Start a server-tracked focus session for anti-cheat validation
  app.post('/api/sessions/start', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    const { subject, durationMinutes, roomId } = req.body as {
      subject?: unknown;
      durationMinutes?: unknown;
      roomId?: unknown;
    };

    const safeSubject = typeof subject === 'string' ? subject.trim().slice(0, 80) : 'General Study';
    const safeMinutes =
      typeof durationMinutes === 'number' && Number.isFinite(durationMinutes)
        ? Math.min(240, Math.max(1, Math.round(durationMinutes)))
        : 25;
    const safeRoomId = typeof roomId === 'string' ? roomId.trim().slice(0, 128) : '';

    const sessionId = `sess_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const record: ActiveStudySession = {
      sessionId,
      uid,
      roomId: safeRoomId,
      subject: safeSubject || 'General Study',
      durationMinutes: safeMinutes,
      startedAtMs: Date.now(),
      claimed: false,
    };
    activeSessions.set(sessionId, record);

    res.json({
      sessionId,
      durationMinutes: record.durationMinutes,
      startedAtMs: record.startedAtMs,
    });
  });

  // Validate and claim rewards server-side
  app.post('/api/sessions/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    if (!req.user!.emailVerified) {
      res.status(403).json({ error: 'Please verify your email address before claiming study rewards.' });
      return;
    }

    const { sessionId, currentStats, isGroupSession } = req.body as {
      sessionId?: unknown;
      isGroupSession?: unknown;
      currentStats?: {
        totalHours?: number;
        totalPoints?: number;
        completedSessions?: number;
        streakDays?: number;
        longestStreak?: number;
        badges?: string[];
      };
    };

    if (typeof sessionId !== 'string' || !activeSessions.has(sessionId)) {
      res.status(400).json({ error: 'Study session was not started or has expired.' });
      return;
    }

    const session = activeSessions.get(sessionId)!;
    if (session.uid !== uid) {
      res.status(403).json({ error: 'Session does not belong to the authenticated student.' });
      return;
    }
    if (session.claimed) {
      res.status(409).json({ error: 'Rewards for this study session have already been claimed.' });
      return;
    }

    const elapsedMs = Date.now() - session.startedAtMs;
    const requiredMs = Math.max(15_000, session.durationMinutes * 60_000 * 0.8);
    if (elapsedMs < requiredMs) {
      const remainingSec = Math.ceil((requiredMs - elapsedMs) / 1000);
      res.status(400).json({
        error: `Focus session is still in progress. Complete at least ${remainingSec} more seconds to earn verified XP.`,
      });
      return;
    }

    session.claimed = true;

    const prevPoints = Math.max(0, Number(currentStats?.totalPoints || 0));
    const prevHours = Math.max(0, Number(currentStats?.totalHours || 0));
    const prevSessions = Math.max(0, Number(currentStats?.completedSessions || 0));
    const prevStreak = Math.max(0, Number(currentStats?.streakDays || 0));
    const prevLongest = Math.max(0, Number(currentStats?.longestStreak || 0));
    const existingBadges = Array.isArray(currentStats?.badges)
      ? currentStats.badges.filter((b): b is string => typeof b === 'string')
      : [];

    const basePoints = Math.min(140, Math.max(10, Math.round(session.durationMinutes * 2)));
    const groupBonus = isGroupSession ? 25 : 0;
    const streakBonus = prevStreak >= 3 ? 20 : 10;
    const pointsAwarded = Math.min(200, basePoints + groupBonus + streakBonus);

    const newTotalPoints = prevPoints + pointsAwarded;
    const newTotalHours = Number((prevHours + session.durationMinutes / 60).toFixed(2));
    const newCompletedSessions = prevSessions + 1;
    const newStreakDays = Math.max(1, prevStreak + (prevSessions === 0 ? 1 : 0));
    const newLongestStreak = Math.max(prevLongest, newStreakDays);
    const newLevel = computeLevel(newTotalPoints);

    const badgeSet = new Set<string>(existingBadges);
    const unlockedNow: string[] = [];
    const hourNow = new Date().getHours();

    const maybeUnlock = (badge: string, condition: boolean) => {
      if (condition && !badgeSet.has(badge)) {
        badgeSet.add(badge);
        unlockedNow.push(badge);
      }
    };

    maybeUnlock('Early Bird', hourNow >= 5 && hourNow < 9);
    maybeUnlock('Night Owl', hourNow >= 22 || hourNow < 4);
    maybeUnlock('Focus Master', newCompletedSessions >= 5);
    maybeUnlock('7-Day Streak', newStreakDays >= 7);
    maybeUnlock('Study Marathon', session.durationMinutes >= 50 || newTotalHours >= 10);
    maybeUnlock('Team Player', Boolean(isGroupSession));
    maybeUnlock('Exam Champion', /exam|prep|math|physics|bio|chem|cs/i.test(session.subject) && newCompletedSessions >= 3);

    const signature = crypto
      .createHmac('sha256', REWARD_SECRET)
      .update(`${sessionId}:${uid}:${session.durationMinutes}:${pointsAwarded}`)
      .digest('hex')
      .slice(0, 32);

    res.json({
      sessionId,
      subject: session.subject,
      roomId: session.roomId,
      durationMinutes: session.durationMinutes,
      pointsAwarded,
      newTotalPoints,
      newTotalHours,
      newCompletedSessions,
      newStreakDays,
      newLongestStreak,
      newLevel,
      badges: Array.from(badgeSet),
      unlockedNow,
      verificationSignature: signature,
    });
  });

  // Centralized AI Assistant endpoint (with exponential backoff + jitter, timeout, fallback model, clean error status)
  app.post('/api/ai/assistant', requireAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    if (!checkRateLimit(`ai:${uid}`, 30, 60_000)) {
      res.status(429).json({
        error: 'Rate limit reached (30 requests/min). Please wait briefly before retrying.',
        code: 'RATE_LIMITED',
        retryable: true,
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
        code: 'KEY_MISSING',
        retryable: false,
      });
      return;
    }

    const body = req.body as {
      mode?: string;
      prompt?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      language?: string;
      targetLanguage?: string;
      attachment?: { mimeType: string; dataBase64: string; fileName?: string };
    };

    if ((!body.prompt || typeof body.prompt !== 'string' || !body.prompt.trim()) && !body.attachment) {
      res.status(400).json({
        error: 'Please enter a study question or upload a file.',
        code: 'EMPTY_PROMPT',
        retryable: false,
      });
      return;
    }

    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) abortController.abort();
    });

    try {
      const { parts, systemInstruction } = buildAiRequestParts(body);
      const { result, modelUsed, attempts } = await callWithBackoffAndFallback(
        (model) =>
          ai.models.generateContent({
            model,
            contents: { parts },
            config: { systemInstruction },
          }),
        { maxAttempts: 3, timeoutMs: AI_REQUEST_TIMEOUT_MS, signal: abortController.signal, contextLabel: `assistant:${body.mode || 'assistant'}` }
      );

      const reply = (result.text || '').trim();
      if (!reply) {
        res.status(502).json({
          error: 'The AI returned an empty response. Please rephrase or try again.',
          code: 'EMPTY_RESPONSE',
          retryable: true,
        });
        return;
      }

      res.json({ reply, modelUsed, attempts });
    } catch (err) {
      const normalized =
        err && typeof err === 'object' && 'status' in err && 'code' in err
          ? (err as NormalizedAiError)
          : classifyAiError(err);
      if (normalized.status === 499) return;
      res.status(normalized.status).json({
        error: normalized.message,
        code: normalized.code,
        retryable: normalized.retryable,
      });
    }
  });

  // Streaming SSE AI Assistant endpoint (progressive token delivery + backoff + abort cancellation)
  app.post('/api/ai/assistant/stream', requireAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    if (!checkRateLimit(`ai:${uid}`, 30, 60_000)) {
      res.status(429).json({
        error: 'Rate limit reached. Please wait briefly before retrying.',
        code: 'RATE_LIMITED',
        retryable: true,
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
        code: 'KEY_MISSING',
        retryable: false,
      });
      return;
    }

    const body = req.body as {
      mode?: string;
      prompt?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      language?: string;
      targetLanguage?: string;
      attachment?: { mimeType: string; dataBase64: string; fileName?: string };
    };

    if ((!body.prompt || typeof body.prompt !== 'string' || !body.prompt.trim()) && !body.attachment) {
      res.status(400).json({
        error: 'Please enter a study question or upload a file.',
        code: 'EMPTY_PROMPT',
        retryable: false,
      });
      return;
    }

    let partsData: ReturnType<typeof buildAiRequestParts>;
    try {
      partsData = buildAiRequestParts(body);
    } catch (err) {
      const normalized = err as NormalizedAiError;
      res.status(normalized.status || 400).json({
        error: normalized.message || 'Invalid request.',
        code: normalized.code || 'BAD_REQUEST',
        retryable: false,
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    req.on('close', () => {
      abortController.abort();
    });

    const writeEvent = (event: string, data: unknown) => {
      if (res.writableEnded || abortController.signal.aborted) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const models = [PRIMARY_AI_MODEL, FALLBACK_AI_MODEL];
      let streamedText = '';
      let succeeded = false;
      let lastErr: NormalizedAiError | null = null;

      for (const model of models) {
        for (let attempt = 1; attempt <= 3; attempt++) {
          if (abortController.signal.aborted) break;
          if (attempt > 1 || model !== PRIMARY_AI_MODEL) {
            writeEvent('status', { state: 'retrying', attempt, maxAttempts: 3, model });
          } else {
            writeEvent('status', { state: 'streaming', attempt, model });
          }

          try {
            const stream = await withTimeout(
              ai.models.generateContentStream({
                model,
                contents: { parts: partsData.parts },
                config: { systemInstruction: partsData.systemInstruction },
              }),
              AI_REQUEST_TIMEOUT_MS,
              abortController.signal
            );

            for await (const chunk of stream) {
              if (abortController.signal.aborted) break;
              const chunkText = chunk.text || '';
              if (chunkText) {
                streamedText += chunkText;
                writeEvent('chunk', { text: chunkText });
              }
            }

            if (streamedText.trim().length > 0) {
              writeEvent('done', { reply: streamedText, modelUsed: model, attempts: attempt });
              succeeded = true;
              break;
            }
            throw new Error('Empty stream response');
          } catch (err) {
            if (abortController.signal.aborted) break;
            const classified = classifyAiError(err);
            lastErr = classified;
            console.warn(
              `[STUDYMATE AI STREAM] ${body.mode || 'assistant'} failed on ${model} (attempt ${attempt}/3): ${classified.status} ${classified.code}`
            );
            // If partial text already streamed, don't duplicate on retry; return clean error
            if (streamedText.length > 0 || !classified.retryable) {
              break;
            }
            if (attempt < 3) {
              const delay = 700 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 400);
              await sleep(delay, abortController.signal);
            }
          }
        }
        if (succeeded || abortController.signal.aborted || streamedText.length > 0) break;
        if (lastErr && lastErr.status !== 503 && lastErr.status !== 429 && lastErr.status !== 504) break;
      }

      if (!succeeded && !abortController.signal.aborted) {
        writeEvent('error', lastErr || {
          status: 503,
          code: 'UNAVAILABLE',
          message: 'The AI model is temporarily unavailable. Please retry.',
          retryable: true,
        });
      }
    } catch (err) {
      if (!abortController.signal.aborted) {
        const classified = classifyAiError(err);
        writeEvent('error', classified);
      }
    } finally {
      if (!res.writableEnded) res.end();
    }
  });

  // Smart Study Session Generator (structured JSON + backoff + fallback + safe JSON parse)
  app.post('/api/ai/smart-session', requireAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    if (!checkRateLimit(`ai_session:${uid}`, 20, 60_000)) {
      res.status(429).json({
        error: 'Rate limit reached. Please wait a minute before generating another plan.',
        code: 'RATE_LIMITED',
        retryable: true,
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
        code: 'KEY_MISSING',
        retryable: false,
      });
      return;
    }

    const { subject, topic, durationMinutes, participantsCount, difficulty, language } = req.body as {
      subject?: string;
      topic?: string;
      durationMinutes?: number;
      participantsCount?: number;
      difficulty?: string;
      language?: string;
    };

    if (!subject || !String(subject).trim() || !topic || !String(topic).trim()) {
      res.status(400).json({ error: 'Subject and topic are required.', code: 'BAD_REQUEST', retryable: false });
      return;
    }

    const langLabel = language === 'ar' ? 'Arabic' : language === 'fr' ? 'French' : 'English';
    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) abortController.abort();
    });

    try {
      const { result, modelUsed } = await callWithBackoffAndFallback(
        (model) =>
          ai.models.generateContent({
            model,
            contents: `Design a structured collaborative study session in ${langLabel}.
Subject: ${String(subject).trim().slice(0, 80)}
Topic: ${String(topic).trim().slice(0, 140)}
Duration: ${Math.min(240, Math.max(15, Number(durationMinutes || 50)))} minutes
Participants: ${Math.min(50, Math.max(1, Number(participantsCount || 4)))}
Difficulty: ${String(difficulty || 'Intermediate').slice(0, 30)}`,
            config: {
              systemInstruction:
                'You are an academic learning designer. Create practical, motivating study session blueprints with realistic Pomodoro break pacing and active recall questions.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
                  agenda: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        minuteRange: { type: Type.STRING },
                        phase: { type: Type.STRING },
                        details: { type: Type.STRING },
                      },
                    },
                  },
                  activities: { type: Type.ARRAY, items: { type: Type.STRING } },
                  breakSchedule: { type: Type.STRING },
                  revisionQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
              },
            },
          }),
        { maxAttempts: 3, timeoutMs: 50_000, signal: abortController.signal, contextLabel: 'smart-session' }
      );

      const cleanText = stripJsonCodeFences(result.text || '{}');
      const parsed = JSON.parse(cleanText) as Record<string, unknown>;
      if (!parsed || typeof parsed.title !== 'string') {
        throw new Error('Malformed JSON plan from AI model.');
      }

      res.json({ plan: parsed, modelUsed });
    } catch (err) {
      const normalized =
        err && typeof err === 'object' && 'status' in err && 'code' in err
          ? (err as NormalizedAiError)
          : classifyAiError(err);
      if (normalized.status === 499) return;
      res.status(normalized.status).json({
        error: normalized.message,
        code: normalized.code,
        retryable: normalized.retryable,
      });
    }
  });

  const server = http.createServer(app);

  // Real-time WebSocket server for room sync, Pomodoro timers, presence, floating reactions, typing, and WebRTC signaling
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  wss.on('connection', (ws) => {
    let client: ConnectedClient | null = null;

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type: string; [key: string]: unknown };

        if (msg.type === 'auth') {
          const token = typeof msg.token === 'string' ? msg.token : '';
          const user = await verifyFirebaseIdToken(token);
          if (!user) {
            ws.send(JSON.stringify({ type: 'auth:error', error: 'Invalid auth token' }));
            ws.close();
            return;
          }
          client = {
            ws,
            uid: user.uid,
            username: typeof msg.username === 'string' ? msg.username.slice(0, 40) : user.displayName,
            avatarUrl: typeof msg.avatarUrl === 'string' ? msg.avatarUrl.slice(0, 500) : '',
            roomId: null,
          };
          if (!userSockets.has(user.uid)) userSockets.set(user.uid, new Set());
          userSockets.get(user.uid)!.add(client);

          const onlineUids = Array.from(userSockets.keys());
          ws.send(JSON.stringify({ type: 'auth:ok', uid: user.uid, onlineUids }));
          broadcastAll({ type: 'presence:update', uid: user.uid, online: true });
          return;
        }

        if (!client) {
          ws.send(JSON.stringify({ type: 'error', error: 'Authenticate first' }));
          return;
        }

        if (msg.type === 'room:join') {
          const roomId = typeof msg.roomId === 'string' ? msg.roomId : '';
          if (!roomId) return;

          if (client.roomId && client.roomId !== roomId) {
            roomPeers.get(client.roomId)?.delete(client);
            broadcastToRoom(client.roomId, { type: 'room:peer-left', uid: client.uid });
          }

          client.roomId = roomId;
          if (!roomPeers.has(roomId)) roomPeers.set(roomId, new Set());
          roomPeers.get(roomId)!.add(client);

          if (!roomTimers.has(roomId)) {
            roomTimers.set(roomId, {
              mode: 'focus',
              durationSec: 25 * 60,
              remainingSec: 25 * 60,
              running: false,
              startedAtMs: 0,
            });
          }

          const timer = roomTimers.get(roomId)!;
          const peersList = Array.from(roomPeers.get(roomId) || []).map((p) => ({
            uid: p.uid,
            username: p.username,
            avatarUrl: p.avatarUrl,
          }));

          ws.send(
            JSON.stringify({
              type: 'room:state',
              roomId,
              timer: {
                ...timer,
                remainingSec: computeRemainingSec(timer),
              },
              peers: peersList,
            })
          );

          broadcastToRoom(
            roomId,
            {
              type: 'room:peer-joined',
              uid: client.uid,
              username: client.username,
              avatarUrl: client.avatarUrl,
            },
            client
          );
          return;
        }

        if (msg.type === 'room:leave') {
          const roomId = client.roomId;
          if (roomId) {
            roomPeers.get(roomId)?.delete(client);
            broadcastToRoom(roomId, { type: 'room:peer-left', uid: client.uid });
            client.roomId = null;
          }
          return;
        }

        if (msg.type === 'room:reaction' && client.roomId) {
          const emoji = typeof msg.emoji === 'string' ? msg.emoji.slice(0, 8) : '✨';
          broadcastToRoom(client.roomId, {
            type: 'room:reaction',
            roomId: client.roomId,
            uid: client.uid,
            username: client.username,
            emoji,
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          });
          return;
        }

        if (msg.type === 'timer:control' && client.roomId) {
          const roomId = client.roomId;
          const action = msg.action as string;
          const current = roomTimers.get(roomId) || {
            mode: 'focus' as const,
            durationSec: 1500,
            remainingSec: 1500,
            running: false,
            startedAtMs: 0,
          };

          if (action === 'start') {
            current.remainingSec = computeRemainingSec(current);
            if (current.remainingSec <= 0) current.remainingSec = current.durationSec;
            current.running = true;
            current.startedAtMs = Date.now();
          } else if (action === 'pause') {
            current.remainingSec = computeRemainingSec(current);
            current.running = false;
            current.startedAtMs = 0;
          } else if (action === 'reset') {
            current.running = false;
            current.remainingSec = current.durationSec;
            current.startedAtMs = 0;
          } else if (action === 'mode') {
            const mode = msg.mode as RoomTimerState['mode'];
            const durationSec = Math.min(7200, Math.max(60, Number(msg.durationSec || 1500)));
            current.mode = mode || 'focus';
            current.durationSec = durationSec;
            current.remainingSec = durationSec;
            current.running = false;
            current.startedAtMs = 0;
          }

          roomTimers.set(roomId, current);
          broadcastToRoom(roomId, {
            type: 'timer:sync',
            roomId,
            timer: {
              ...current,
              remainingSec: computeRemainingSec(current),
            },
            updatedBy: client.username,
          });
          return;
        }

        if (msg.type === 'chat:typing') {
          if (msg.scope === 'room' && client.roomId) {
            broadcastToRoom(
              client.roomId,
              {
                type: 'chat:typing',
                scope: 'room',
                roomId: client.roomId,
                uid: client.uid,
                username: client.username,
                isTyping: Boolean(msg.isTyping),
              },
              client
            );
          } else if (msg.scope === 'dm' && typeof msg.targetUid === 'string') {
            sendToUser(msg.targetUid, {
              type: 'chat:typing',
              scope: 'dm',
              conversationId: msg.conversationId,
              uid: client.uid,
              username: client.username,
              isTyping: Boolean(msg.isTyping),
            });
          }
          return;
        }

        if (msg.type === 'rtc:speaking' && client.roomId) {
          broadcastToRoom(
            client.roomId,
            {
              type: 'rtc:speaking',
              uid: client.uid,
              isSpeaking: Boolean(msg.isSpeaking),
            },
            client
          );
          return;
        }

        // Relay WebRTC signaling messages (offer, answer, ice-candidate, call invites)
        if (
          msg.type === 'rtc:offer' ||
          msg.type === 'rtc:answer' ||
          msg.type === 'rtc:ice-candidate' ||
          msg.type === 'call:invite' ||
          msg.type === 'call:accept' ||
          msg.type === 'call:decline' ||
          msg.type === 'call:end'
        ) {
          const targetUid = typeof msg.targetUid === 'string' ? msg.targetUid : '';
          if (targetUid) {
            sendToUser(targetUid, {
              ...msg,
              fromUid: client.uid,
              fromName: client.username,
              fromAvatar: client.avatarUrl,
            });
          }
          return;
        }

        if (msg.type === 'notify:push' && typeof msg.targetUid === 'string') {
          sendToUser(msg.targetUid, {
            type: 'notify:new',
            title: msg.title,
            body: msg.body,
            notificationType: msg.notificationType,
          });
        }
      } catch {
        // Ignore malformed WS payloads
      }
    });

    ws.on('close', () => {
      if (!client) return;
      if (client.roomId) {
        roomPeers.get(client.roomId)?.delete(client);
        broadcastToRoom(client.roomId, { type: 'room:peer-left', uid: client.uid });
      }
      userSockets.get(client.uid)?.delete(client);
      if (userSockets.get(client.uid)?.size === 0) {
        userSockets.delete(client.uid);
        broadcastAll({ type: 'presence:update', uid: client.uid, online: false });
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server },
        hmr: disableHmr ? false : { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`STUDYMATE server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
