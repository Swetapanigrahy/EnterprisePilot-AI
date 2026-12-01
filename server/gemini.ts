import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isQuotaOrRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    /quota\s+exceeded/i.test(msg) ||
    /rate[- ]?limit/i.test(msg)
  );
}

export function isHighDemandOrTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    /high\s+demand/i.test(msg) ||
    /overloaded/i.test(msg) ||
    /\b50[024]\b/.test(msg) ||
    /ECONNRESET|ETIMEDOUT|TIMED_OUT|fetch failed|Request timed out/i.test(msg)
  );
}

export function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown AI error');
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || /high\s+demand|overloaded/i.test(raw)) {
    return 'Gemini models are temporarily experiencing high demand (503). Please wait a few seconds and retry.';
  }
  if (/ETIMEDOUT|TIMED_OUT|Request timed out|\b504\b/i.test(raw)) {
    return 'Gemini API request timed out while waiting for a response. Please retry.';
  }
  if (/\b50[02]\b|ECONNRESET|fetch failed/i.test(raw)) {
    return 'Temporary connection issue reaching the Gemini API. Please retry in a moment.';
  }
  if (isQuotaOrRateLimitError(err)) {
    const limitMatch = raw.match(/limit:\s*(\d+)/i);
    const retryMatch = raw.match(/retry in\s+([0-9hms.]+)/i);
    const limitText = limitMatch ? ` (${limitMatch[1]} req/day free-tier limit)` : '';
    const retryText = retryMatch ? ` Retry window: ${retryMatch[1]}.` : '';
    return `Gemini API quota exceeded${limitText}.${retryText} Check your billing plan or GEMINI_API_KEY in Settings > Secrets.`;
  }
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(raw)) {
    return 'Configured GEMINI_API_KEY is invalid or lacks permission. Check your key in Settings > Secrets.';
  }
  if (raw.startsWith('{') && raw.includes('"message"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } };
      if (parsed.error?.message) {
        return parsed.error.message.split('\n')[0]!.slice(0, 240);
      }
    } catch {
      // ignore parse failure
    }
  }
  return raw.slice(0, 240);
}

let primaryCooldownUntil = 0;
let primaryCooldownReason: 'quota' | 'transient' | null = null;
let lastGeminiDiagnostic: {
  timestamp: string;
  attempts: Array<{ model: string; attempt: number; ok: boolean; error?: string; latencyMs: number }>;
} | null = null;

export function getLastGeminiDiagnostic() {
  return lastGeminiDiagnostic;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Request timed out after ${timeoutMs}ms (${label})`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function runWithModelFailover<T>(
  runner: (model: string, thinkingLevel: ThinkingLevel) => Promise<T>,
  timeoutMs = 14000,
): Promise<{ result: T; modelUsed: string }> {
  const now = Date.now();
  const primaryInCooldown = now < primaryCooldownUntil;
  if (!primaryInCooldown) {
    primaryCooldownReason = null;
  }

  let candidates: { model: string; thinkingLevel: ThinkingLevel; maxAttempts: number }[];
  if (primaryInCooldown && primaryCooldownReason === 'quota') {
    candidates = [{ model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, maxAttempts: 3 }];
  } else if (primaryInCooldown && primaryCooldownReason === 'transient') {
    candidates = [
      { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, maxAttempts: 2 },
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW, maxAttempts: 2 },
    ];
  } else {
    candidates = [
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW, maxAttempts: 1 },
      { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, maxAttempts: 3 },
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW, maxAttempts: 1 },
    ];
  }

  let lastError: unknown;
  const attemptLogs: Array<{
    model: string;
    attempt: number;
    ok: boolean;
    error?: string;
    latencyMs: number;
  }> = [];

  for (const candidate of candidates) {
    for (let attempt = 0; attempt < candidate.maxAttempts; attempt += 1) {
      const t0 = Date.now();
      try {
        const result = await withTimeout(
          runner(candidate.model, candidate.thinkingLevel),
          timeoutMs,
          candidate.model,
        );
        attemptLogs.push({
          model: candidate.model,
          attempt: attempt + 1,
          ok: true,
          latencyMs: Date.now() - t0,
        });
        lastGeminiDiagnostic = {
          timestamp: new Date().toISOString(),
          attempts: attemptLogs,
        };
        if (candidate.model === PRIMARY_MODEL) {
          primaryCooldownUntil = 0;
          primaryCooldownReason = null;
        }
        return { result, modelUsed: candidate.model };
      } catch (err) {
        lastError = err;
        const errText = err instanceof Error ? err.message : String(err ?? 'Unknown error');
        attemptLogs.push({
          model: candidate.model,
          attempt: attempt + 1,
          ok: false,
          error: errText.slice(0, 260),
          latencyMs: Date.now() - t0,
        });
        console.warn(
          `[Gemini] ${candidate.model} attempt ${attempt + 1}/${candidate.maxAttempts} failed (${Date.now() - t0}ms): ${errText.slice(0, 180)}`,
        );

        const isQuota = isQuotaOrRateLimitError(err);
        const isTransient = isHighDemandOrTransientError(err);

        if (candidate.model === PRIMARY_MODEL && isQuota) {
          primaryCooldownUntil = Date.now() + 5 * 60 * 1000;
          primaryCooldownReason = 'quota';
          break;
        }
        if (candidate.model === PRIMARY_MODEL && isTransient && !primaryInCooldown) {
          primaryCooldownUntil = Date.now() + 45 * 1000;
          primaryCooldownReason = 'transient';
          break;
        }
        if (isQuota) {
          break;
        }
        if (isTransient && attempt < candidate.maxAttempts - 1) {
          const backoffMs = Math.round(700 * Math.pow(1.9, attempt) + Math.random() * 250);
          await new Promise((r) => setTimeout(r, backoffMs));
          continue;
        }
        if (isTransient) {
          break;
        }
        lastGeminiDiagnostic = {
          timestamp: new Date().toISOString(),
          attempts: attemptLogs,
        };
        throw err;
      }
    }
  }

  lastGeminiDiagnostic = {
    timestamp: new Date().toISOString(),
    attempts: attemptLogs,
  };
  throw lastError;
}

export interface ExtractedIntent {
  intent:
    | 'leave_request'
    | 'policy_qa'
    | 'balance_check'
    | 'list_requests'
    | 'cancel_request'
    | 'team_approvals_summary'
    | 'clarify';
  leaveType?: 'annual' | 'sick' | 'casual' | 'unpaid' | 'parental';
  startDate?: string;
  endDate?: string;
  reason?: string;
  requestId?: string;
  missingFields: string[];
  clarificationQuestion?: string;
  policyQuery: string;
  inputTokens: number;
  outputTokens: number;
  modelUsed?: string;
}

export async function extractIntentWithGemini(
  userMessage: string,
  todayIso: string,
): Promise<ExtractedIntent> {
  const ai = getAiClient();

  const { result: response, modelUsed } = await runWithModelFailover(
    (model, thinkingLevel) =>
      ai.models.generateContent({
        model,
        contents: `Today's date is ${todayIso}. Analyze this employee/manager request and extract structured intent and parameters:\n\n"${userMessage}"`,
        config: {
          thinkingConfig: { thinkingLevel },
          systemInstruction:
            'You are the intent extraction router for EnterprisePilot AI. ' +
            'Classify the user request into one of: leave_request, policy_qa, balance_check, list_requests, cancel_request, team_approvals_summary, or clarify. ' +
            'For leave_request: infer leaveType (annual if vacation/family function/personal trip/unspecified PTO, sick if medical/illness, casual if short urgent personal), ' +
            'resolve dates into YYYY-MM-DD using Today as context (e.g., "12 to 14 December" -> "2026-12-12" and "2026-12-14"). ' +
            'If the user wants to submit a leave request but dates are completely missing, set intent to "clarify", list "dates" in missingFields, and provide a concise clarificationQuestion. ' +
            'If the user asks to cancel a request (e.g., LR-102), set intent to "cancel_request" and extract requestId. ' +
            'Always populate policyQuery with a concise search query for HR policy RAG.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              intent: {
                type: Type.STRING,
                description:
                  'One of: leave_request, policy_qa, balance_check, list_requests, cancel_request, team_approvals_summary, clarify',
              },
              leaveType: { type: Type.STRING, description: 'annual, sick, casual, unpaid, or parental' },
              startDate: { type: Type.STRING, description: 'YYYY-MM-DD start date if present' },
              endDate: { type: Type.STRING, description: 'YYYY-MM-DD end date if present' },
              reason: { type: Type.STRING, description: 'Leave reason if stated' },
              requestId: { type: Type.STRING, description: 'Leave request ID like LR-102 if stated' },
              missingFields: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Any required fields missing for submission',
              },
              clarificationQuestion: {
                type: Type.STRING,
                description: 'Question to ask the user if intent is clarify',
              },
              policyQuery: {
                type: Type.STRING,
                description: 'Search query to retrieve relevant HR policy passages',
              },
            },
            required: ['intent', 'missingFields', 'policyQuery'],
          },
        },
      }),
    12000,
  );

  const raw = (response.text ?? '{}').trim();
  const parsed = JSON.parse(raw) as Omit<ExtractedIntent, 'inputTokens' | 'outputTokens'>;
  const usage = response.usageMetadata;

  return {
    ...parsed,
    missingFields: Array.isArray(parsed.missingFields) ? parsed.missingFields : [],
    policyQuery: parsed.policyQuery || userMessage,
    inputTokens: usage?.promptTokenCount ?? 180,
    outputTokens: usage?.candidatesTokenCount ?? 70,
    modelUsed,
  };
}

let embeddingCooldownUntil = 0;

export async function embedTextsWithGemini(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  if (Date.now() < embeddingCooldownUntil) {
    throw new Error('Embedding endpoint in short cooldown');
  }
  const ai = getAiClient();
  try {
    const results = await withTimeout(
      Promise.all(
        texts.map(async (text) => {
          const result = await ai.models.embedContent({
            model: 'gemini-embedding-2',
            contents: text,
          });
          return result.embeddings?.[0]?.values ?? [];
        }),
      ),
      6000,
      'gemini-embedding-2',
    );
    return results;
  } catch (err) {
    if (isQuotaOrRateLimitError(err) || isHighDemandOrTransientError(err)) {
      embeddingCooldownUntil = Date.now() + 2 * 60 * 1000;
    }
    throw err;
  }
}

export async function streamAssistantAnswer(params: {
  systemPrompt: string;
  userPrompt: string;
  onToken: (chunk: string) => void;
}): Promise<{ fullText: string; inputTokens: number; outputTokens: number; modelUsed: string }> {
  const ai = getAiClient();

  let emittedAnyToken = false;
  const { result, modelUsed } = await runWithModelFailover(async (model, thinkingLevel) => {
    if (emittedAnyToken) {
      throw new Error('Stream interrupted after partial output.');
    }
    const stream = await withTimeout(
      ai.models.generateContentStream({
        model,
        contents: params.userPrompt,
        config: {
          thinkingConfig: { thinkingLevel },
          systemInstruction: params.systemPrompt,
        },
      }),
      14000,
      model,
    );

    let fullText = '';
    let inputTokens = 0;
    let outputTokens = 0;

    for await (const chunk of stream) {
      const text = chunk.text ?? '';
      if (text) {
        emittedAnyToken = true;
        fullText += text;
        params.onToken(text);
      }
      if (chunk.usageMetadata) {
        inputTokens = chunk.usageMetadata.promptTokenCount ?? inputTokens;
        outputTokens = chunk.usageMetadata.candidatesTokenCount ?? outputTokens;
      }
    }

    return {
      fullText,
      inputTokens:
        inputTokens || Math.ceil((params.systemPrompt.length + params.userPrompt.length) / 4),
      outputTokens: outputTokens || Math.ceil(fullText.length / 4),
    };
  }, 45000);

  return { ...result, modelUsed };
}
