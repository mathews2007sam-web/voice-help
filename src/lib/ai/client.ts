import { GoogleGenAI, type Schema } from "@google/genai";
import { getGeminiEnv } from "@/lib/env";

const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.6-flash",
  "gemini-3.7-flash",
  "gemini-3.8-flash",
];

const REQUEST_TIMEOUT_MS = 22_000;
const TRANSIENT_RETRY_DELAY_MS = 400;

export class AIServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly debugDetail?: string;

  constructor(
    message: string,
    statusCode = 500,
    code = "AI_ERROR",
    debugDetail?: string
  ) {
    super(message);
    this.name = "AIServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.debugDetail = debugDetail;
  }
}

export interface GeminiJsonCallOptions {
  prompt: string;
  responseSchema: Schema;
  systemInstruction?: string;
  temperature?: number;
}

export interface GeminiJsonCallResult {
  rawText: string;
  modelUsed: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorInfo(err: unknown): {
  status?: number;
  message: string;
  lower: string;
} {
  const message = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    typeof (err as { status?: unknown }).status === "number"
      ? (err as { status: number }).status
      : undefined;

  return {
    status,
    message,
    lower: message.toLowerCase(),
  };
}

function isRetryableModelError(info: {
  status?: number;
  message: string;
  lower: string;
}): boolean {
  return (
    info.status === 404 ||
    info.status === 503 ||
    info.status === 500 ||
    info.status === 504 ||
    info.message.includes("404") ||
    info.lower.includes("not_found") ||
    info.message.includes("503") ||
    info.lower.includes("unavailable") ||
    info.lower.includes("high demand") ||
    info.lower.includes("timeout") ||
    info.lower.includes("aborted") ||
    info.lower.includes("econnreset") ||
    info.lower.includes("fetch failed")
  );
}

export async function callGeminiJsonWithFallback(
  optionsOrPrompt: GeminiJsonCallOptions | string,
  legacySchema?: Schema
): Promise<GeminiJsonCallResult> {
  const options: GeminiJsonCallOptions =
    typeof optionsOrPrompt === "string"
      ? {
          prompt: optionsOrPrompt,
          responseSchema: legacySchema!,
          temperature: 0.3,
        }
      : optionsOrPrompt;

  const geminiEnv = getGeminiEnv();
  if (!geminiEnv.configured || !geminiEnv.apiKey) {
    throw new AIServiceError(
      "AI service is not configured. Please add your Gemini API key (GEMINI_API_KEY). You can continue using manual complaint entry.",
      503,
      "GEMINI_NOT_CONFIGURED"
    );
  }

  const candidateModels = Array.from(
    new Set([geminiEnv.model, ...FALLBACK_MODELS])
  );
  const ai = new GoogleGenAI({ apiKey: geminiEnv.apiKey });

  let lastError: unknown = null;

  for (const model of candidateModels) {
    // Retry transient overload/timeout once on the primary model before falling back
    const maxAttempts = model === candidateModels[0] ? 2 : 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: options.prompt,
          config: {
            temperature: options.temperature ?? 0.35,
            responseMimeType: "application/json",
            responseSchema: options.responseSchema,
            ...(options.systemInstruction
              ? { systemInstruction: options.systemInstruction }
              : {}),
            abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          },
        });

        if (response.text && response.text.trim().length > 0) {
          return { rawText: response.text, modelUsed: model };
        }

        lastError = new Error(`Empty response from Gemini model ${model}.`);
        console.warn(`[VoiceHelp Gemini] Empty response from model ${model}`);
        break;
      } catch (err) {
        lastError = err;
        const info = getErrorInfo(err);

        console.error("[VoiceHelp Gemini Attempt Failed]", {
          model,
          attempt,
          status: info.status ?? null,
          message: info.message.slice(0, 400),
        });

        if (info.status === 429 || info.message.includes("429") || info.lower.includes("quota")) {
          throw new AIServiceError(
            "AI service is temporarily busy due to API rate limits. Please wait a moment or use manual complaint entry.",
            429,
            "GEMINI_RATE_LIMIT",
            info.message.slice(0, 240)
          );
        }

        if (
          info.status === 401 ||
          info.status === 403 ||
          info.message.includes("401") ||
          info.message.includes("403") ||
          info.lower.includes("api_key_invalid") ||
          info.lower.includes("api key")
        ) {
          throw new AIServiceError(
            "Gemini API key appears invalid or unauthorized. Check GEMINI_API_KEY in .env.local, or use manual complaint entry.",
            502,
            "GEMINI_AUTH_ERROR",
            info.message.slice(0, 240)
          );
        }

        if (info.status === 400 || info.lower.includes("invalid_argument")) {
          throw new AIServiceError(
            "The AI request configuration was rejected by Gemini. Please try again or enter details manually.",
            502,
            "GEMINI_INVALID_ARGUMENT",
            info.message.slice(0, 320)
          );
        }

        if (isRetryableModelError(info)) {
          if (attempt < maxAttempts) {
            await sleep(TRANSIENT_RETRY_DELAY_MS);
            continue;
          }
          break; // Move to next fallback model
        }

        throw new AIServiceError(
          "Unable to reach the AI complaint assistant right now. You can retry or complete the complaint manually below.",
          502,
          "GEMINI_REQUEST_FAILED",
          info.message.slice(0, 240)
        );
      }
    }
  }

  const finalInfo = getErrorInfo(lastError);
  if (
    finalInfo.status === 503 ||
    finalInfo.message.includes("503") ||
    finalInfo.lower.includes("high demand")
  ) {
    throw new AIServiceError(
      "Google Gemini is experiencing temporary high demand. Please retry in a few seconds or continue manually.",
      503,
      "GEMINI_TEMPORARY_UNAVAILABLE",
      finalInfo.message.slice(0, 240)
    );
  }

  throw new AIServiceError(
    "Unable to reach the AI complaint assistant right now. You can retry or complete the complaint manually below.",
    502,
    "GEMINI_REQUEST_FAILED",
    finalInfo.message.slice(0, 240)
  );
}

export function parseCleanJson(rawText: string): unknown {
  try {
    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    try {
      return JSON.parse(cleaned);
    } catch {
      const firstBrace = cleaned.indexOf("{");
      const lastBrace = cleaned.lastIndexOf("}");
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      }
      throw new Error("No JSON object found");
    }
  } catch {
    throw new AIServiceError(
      "AI response was not valid JSON. Please retry or use manual complaint entry.",
      502,
      "AI_INVALID_JSON"
    );
  }
}
