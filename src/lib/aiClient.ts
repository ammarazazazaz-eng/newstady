import { LanguageCode, SmartSessionPlan } from '../types/studymate';
import { apiUrl } from './runtimeConfig';

export type AiRequestPhase =
  | 'idle'
  | 'connecting'
  | 'retrying'
  | 'streaming'
  | 'done'
  | 'cancelled'
  | 'error';

export interface AiClientError {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
}

export interface AiAssistantPayload {
  mode: string;
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  language: LanguageCode;
  targetLanguage?: string;
  attachment?: { mimeType: string; dataBase64: string; fileName?: string };
}

export interface SmartSessionPayload {
  subject: string;
  topic: string;
  durationMinutes: number;
  participantsCount: number;
  difficulty: string;
  language: LanguageCode;
}

const inFlightKeys = new Set<string>();

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const id = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        window.clearTimeout(id);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });
}

function normalizeClientError(status: number, code?: string, message?: string, retryable?: boolean): AiClientError {
  const safeCode = code || (status === 503 ? 'UNAVAILABLE' : status === 429 ? 'RESOURCE_EXHAUSTED' : 'AI_ERROR');
  const isRetryable =
    typeof retryable === 'boolean'
      ? retryable
      : status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 0;
  return {
    status,
    code: safeCode,
    message: message || 'AI service could not complete your request. Please retry.',
    retryable: isRetryable,
  };
}

export function getLocalizedAiErrorMessage(err: AiClientError, lang: LanguageCode): string {
  if (err.code === 'CANCELLED') {
    return lang === 'ar'
      ? 'تم إلغاء الطلب.'
      : lang === 'fr'
      ? 'Requête annulée.'
      : 'Request cancelled.';
  }
  if (err.code === 'KEY_MISSING') {
    return lang === 'ar'
      ? 'مفتاح Gemini API غير مهيأ على الخادم (GEMINI_API_KEY).'
      : lang === 'fr'
      ? 'Clé API Gemini manquante sur le serveur (GEMINI_API_KEY).'
      : 'Gemini API key is not configured on the server (GEMINI_API_KEY).';
  }
  if (err.status === 400) {
    return err.message;
  }
  if (err.status === 401 || err.status === 403) {
    return lang === 'ar'
      ? 'فشل التحقق أو الصلاحية لخدمة الذكاء الاصطناعي. تأكد من تسجيل الدخول وصلاحية المفتاح.'
      : lang === 'fr'
      ? 'Erreur d’authentification ou de permission du service IA.'
      : 'Authentication or permission denied for AI service.';
  }
  if (err.status === 429) {
    return lang === 'ar'
      ? 'تم تجاوز حد الطلبات مؤقتاً (429). انتظر قليلاً ثم أعد المحاولة.'
      : lang === 'fr'
      ? 'Limite de requêtes atteinte (429). Patientez un instant et réessayez.'
      : 'Rate limit reached (429). Please wait a moment and retry.';
  }
  if (err.status === 503 || err.code === 'UNAVAILABLE') {
    return lang === 'ar'
      ? 'النموذج مزدحم مؤقتاً (503). أعد المحاولة بعد لحظات.'
      : lang === 'fr'
      ? 'Modèle IA temporairement surchargé (503). Réessayez dans un instant.'
      : 'AI model is temporarily overloaded (503). Please retry shortly.';
  }
  if (err.status === 504 || err.code === 'TIMEOUT') {
    return lang === 'ar'
      ? 'انتهت مهلة انتظار استجابة الذكاء الاصطناعي. يمكنك إعادة المحاولة.'
      : lang === 'fr'
      ? 'Délai d’attente dépassé. Vous pouvez réessayer.'
      : 'AI request timed out. Please retry.';
  }
  if (err.status === 0 || err.code === 'NETWORK_ERROR') {
    return lang === 'ar'
      ? 'تعذر الاتصال بالشبكة. تم الحفاظ على سؤالك لتتمكن من إعادة المحاولة.'
      : lang === 'fr'
      ? 'Erreur réseau. Votre question a été conservée pour réessayer.'
      : 'Network connection interrupted. Your prompt was kept so you can retry.';
  }
  return err.message;
}

export async function callAiAssistantStream(options: {
  token: string;
  payload: AiAssistantPayload;
  dedupKey?: string;
  signal?: AbortSignal;
  onStatus?: (phase: AiRequestPhase, detail?: { attempt?: number; maxAttempts?: number }) => void;
  onChunk?: (accumulatedText: string, delta: string) => void;
}): Promise<{ reply: string; modelUsed: string; attempts: number }> {
  const lockKey = options.dedupKey || `ai_stream:${options.payload.mode}:${options.payload.prompt.slice(0, 64)}`;
  if (inFlightKeys.has(lockKey)) {
    throw normalizeClientError(409, 'DUPLICATE_REQUEST', 'Request already in progress.', false);
  }
  inFlightKeys.add(lockKey);

  const maxClientAttempts = 3;
  const timeoutMs = 48_000;

  try {
    let lastError: AiClientError | null = null;

    for (let attempt = 1; attempt <= maxClientAttempts; attempt++) {
      if (options.signal?.aborted) {
        options.onStatus?.('cancelled');
        throw normalizeClientError(499, 'CANCELLED', 'Request cancelled.', false);
      }

      options.onStatus?.(attempt === 1 ? 'connecting' : 'retrying', {
        attempt,
        maxAttempts: maxClientAttempts,
      });

      const attemptController = new AbortController();
      const onParentAbort = () => attemptController.abort();
      options.signal?.addEventListener('abort', onParentAbort, { once: true });
      const timerId = window.setTimeout(() => attemptController.abort(), timeoutMs);

      let partialText = '';

      try {
        const res = await fetch(apiUrl('/api/ai/assistant/stream'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${options.token}`,
          },
          body: JSON.stringify(options.payload),
          signal: attemptController.signal,
        });

        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as {
            error?: string;
            code?: string;
            retryable?: boolean;
          };
          throw normalizeClientError(res.status, errData.code, errData.error, errData.retryable);
        }

        if (!res.body) {
          throw normalizeClientError(500, 'NO_STREAM_BODY', 'Streaming response unavailable.', true);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finalReply = '';
        let finalModel = '';
        let finalAttempts = attempt;
        let streamError: AiClientError | null = null;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';

          for (const block of blocks) {
            const lines = block.split('\n');
            let eventName = 'message';
            let dataStr = '';
            for (const line of lines) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;

            try {
              const parsed = JSON.parse(dataStr) as Record<string, unknown>;
              if (eventName === 'status') {
                const state = parsed.state === 'retrying' ? 'retrying' : 'streaming';
                options.onStatus?.(state, {
                  attempt: typeof parsed.attempt === 'number' ? parsed.attempt : attempt,
                  maxAttempts: typeof parsed.maxAttempts === 'number' ? parsed.maxAttempts : 3,
                });
              } else if (eventName === 'chunk') {
                const delta = String(parsed.text || '');
                if (delta) {
                  partialText += delta;
                  options.onStatus?.('streaming');
                  options.onChunk?.(partialText, delta);
                }
              } else if (eventName === 'done') {
                finalReply = String(parsed.reply || partialText);
                finalModel = String(parsed.modelUsed || '');
                finalAttempts = typeof parsed.attempts === 'number' ? parsed.attempts : attempt;
              } else if (eventName === 'error') {
                streamError = normalizeClientError(
                  typeof parsed.status === 'number' ? parsed.status : 503,
                  typeof parsed.code === 'string' ? parsed.code : 'STREAM_ERROR',
                  typeof parsed.message === 'string' ? parsed.message : undefined,
                  typeof parsed.retryable === 'boolean' ? parsed.retryable : true
                );
              }
            } catch {
              // Ignore malformed SSE frame
            }
          }
        }

        if (streamError) {
          throw streamError;
        }

        const resolvedReply = (finalReply || partialText).trim();
        if (!resolvedReply) {
          throw normalizeClientError(502, 'EMPTY_RESPONSE', 'Empty response from AI.', true);
        }

        options.onStatus?.('done');
        return { reply: resolvedReply, modelUsed: finalModel, attempts: finalAttempts };
      } catch (err) {
        if (options.signal?.aborted) {
          options.onStatus?.('cancelled');
          throw normalizeClientError(499, 'CANCELLED', 'Request cancelled.', false);
        }
        if (err instanceof DOMException && err.name === 'AbortError') {
          lastError = normalizeClientError(504, 'TIMEOUT', 'AI request timed out.', true);
        } else if (err && typeof err === 'object' && 'status' in err && 'code' in err) {
          lastError = err as AiClientError;
        } else {
          lastError = normalizeClientError(0, 'NETWORK_ERROR', err instanceof Error ? err.message : 'Network error', true);
        }

        // If partial response arrived or error is non-retryable, never auto-retry
        if (partialText.length > 0 || !lastError.retryable) {
          options.onStatus?.('error');
          throw lastError;
        }

        if (attempt < maxClientAttempts) {
          const backoff = 750 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 450);
          await sleep(backoff, options.signal);
        }
      } finally {
        window.clearTimeout(timerId);
        options.signal?.removeEventListener('abort', onParentAbort);
      }
    }

    options.onStatus?.('error');
    throw lastError || normalizeClientError(503, 'UNAVAILABLE', 'AI service temporarily unavailable.', true);
  } finally {
    inFlightKeys.delete(lockKey);
  }
}

export async function callSmartSession(options: {
  token: string;
  payload: SmartSessionPayload;
  signal?: AbortSignal;
  onStatus?: (phase: AiRequestPhase, detail?: { attempt?: number; maxAttempts?: number }) => void;
}): Promise<{ plan: SmartSessionPlan; modelUsed: string }> {
  const lockKey = `smart_session:${options.payload.subject}:${options.payload.topic}`;
  if (inFlightKeys.has(lockKey)) {
    throw normalizeClientError(409, 'DUPLICATE_REQUEST', 'Already generating this study plan.', false);
  }
  inFlightKeys.add(lockKey);

  const maxAttempts = 3;
  const timeoutMs = 52_000;

  try {
    let lastError: AiClientError | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (options.signal?.aborted) {
        options.onStatus?.('cancelled');
        throw normalizeClientError(499, 'CANCELLED', 'Request cancelled.', false);
      }

      options.onStatus?.(attempt === 1 ? 'connecting' : 'retrying', { attempt, maxAttempts });

      const attemptController = new AbortController();
      const onParentAbort = () => attemptController.abort();
      options.signal?.addEventListener('abort', onParentAbort, { once: true });
      const timerId = window.setTimeout(() => attemptController.abort(), timeoutMs);

      try {
        const res = await fetch(apiUrl('/api/ai/smart-session'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${options.token}`,
          },
          body: JSON.stringify(options.payload),
          signal: attemptController.signal,
        });

        const data = (await res.json().catch(() => ({}))) as {
          plan?: SmartSessionPlan;
          modelUsed?: string;
          error?: string;
          code?: string;
          retryable?: boolean;
        };

        if (!res.ok) {
          throw normalizeClientError(res.status, data.code, data.error, data.retryable);
        }

        if (!data.plan || !Array.isArray(data.plan.agenda)) {
          throw normalizeClientError(502, 'MALFORMED_PLAN', 'Invalid study plan structure received.', true);
        }

        options.onStatus?.('done');
        return { plan: data.plan, modelUsed: data.modelUsed || '' };
      } catch (err) {
        if (options.signal?.aborted) {
          options.onStatus?.('cancelled');
          throw normalizeClientError(499, 'CANCELLED', 'Request cancelled.', false);
        }
        if (err instanceof DOMException && err.name === 'AbortError') {
          lastError = normalizeClientError(504, 'TIMEOUT', 'Planner request timed out.', true);
        } else if (err && typeof err === 'object' && 'status' in err && 'code' in err) {
          lastError = err as AiClientError;
        } else {
          lastError = normalizeClientError(0, 'NETWORK_ERROR', 'Network error generating plan.', true);
        }

        if (!lastError.retryable) {
          options.onStatus?.('error');
          throw lastError;
        }

        if (attempt < maxAttempts) {
          const backoff = 750 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 450);
          await sleep(backoff, options.signal);
        }
      } finally {
        window.clearTimeout(timerId);
        options.signal?.removeEventListener('abort', onParentAbort);
      }
    }

    options.onStatus?.('error');
    throw lastError || normalizeClientError(503, 'UNAVAILABLE', 'Smart session generator busy.', true);
  } finally {
    inFlightKeys.delete(lockKey);
  }
}
