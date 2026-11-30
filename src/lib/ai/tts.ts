import { GoogleGenAI } from "@google/genai";
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from "@/lib/constants";
import { getGeminiEnv, getSecondaryTtsEnv } from "@/lib/env";
import { AIServiceError } from "./client";

const TTS_MODEL = "gemini-2.5-flash-preview-tts";
const TTS_TIMEOUT_MS = 18_000;
const TRANSIENT_RETRY_DELAY_MS = 350;
const DEFAULT_QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 32;

export interface SynthesizedAudio {
  buffer: Buffer;
  contentType: "audio/wav" | "audio/mpeg";
  provider: "gemini" | "secondary";
  cached: boolean;
}

// Small in-memory LRU cache so repeated greetings & "Repeat" clicks are instant
const ttsCache = new Map<
  string,
  { buffer: Buffer; contentType: "audio/wav" | "audio/mpeg"; provider: "gemini" | "secondary" }
>();
const inFlightRequests = new Map<string, Promise<SynthesizedAudio>>();

// Circuit breaker timestamp so exhausted Gemini 429 quota is not hammered repeatedly
let geminiQuotaCooldownUntil = 0;

export function getGeminiTtsCooldownRemainingSeconds(now = Date.now()): number {
  if (now >= geminiQuotaCooldownUntil) return 0;
  return Math.ceil((geminiQuotaCooldownUntil - now) / 1000);
}

export function resetTtsServerStateForTests(): void {
  geminiQuotaCooldownUntil = 0;
  ttsCache.clear();
  inFlightRequests.clear();
}

function getCachedAudio(key: string) {
  const hit = ttsCache.get(key);
  if (!hit) return null;
  ttsCache.delete(key);
  ttsCache.set(key, hit);
  return hit;
}

function setCachedAudio(
  key: string,
  value: { buffer: Buffer; contentType: "audio/wav" | "audio/mpeg"; provider: "gemini" | "secondary" }
): void {
  if (ttsCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey) ttsCache.delete(oldestKey);
  }
  ttsCache.set(key, value);
}

export function parseSampleRateFromMime(mimeType?: string): number {
  if (!mimeType) return 24_000;
  const match = /rate=(\d+)/i.exec(mimeType);
  const parsed = match ? Number(match[1]) : 24_000;
  return Number.isFinite(parsed) && parsed >= 8_000 && parsed <= 96_000
    ? parsed
    : 24_000;
}

export function parseRetryDelayMs(errorMessage: string): number {
  const match = /"retryDelay"\s*:\s*"(\d+)s"/i.exec(errorMessage) ||
    /retry in\s+(\d+)m(?:(\d+)(?:\.\d+)?s)?/i.exec(errorMessage);
  if (!match) return DEFAULT_QUOTA_COOLDOWN_MS;

  if (errorMessage.includes("retryDelay") && match[1]) {
    const secs = Number(match[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(MAX_QUOTA_COOLDOWN_MS, Math.max(60_000, secs * 1000));
    }
  }

  const mins = Number(match[1] ?? 0);
  const secs = Number(match[2] ?? 0);
  const totalMs = (mins * 60 + secs) * 1000;
  if (Number.isFinite(totalMs) && totalMs > 0) {
    return Math.min(MAX_QUOTA_COOLDOWN_MS, Math.max(60_000, totalMs));
  }
  return DEFAULT_QUOTA_COOLDOWN_MS;
}

/**
 * Wraps raw signed 16-bit little-endian mono PCM audio in a standard 44-byte RIFF/WAV header
 * so all browsers can play it natively via HTMLAudioElement.
 */
export function pcm16ToWavBuffer(
  pcmBuffer: Buffer,
  sampleRate = 24_000,
  numChannels = 1
): Buffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;

  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function getLocaleForLanguage(language: SupportedLanguage): string {
  return (
    SUPPORTED_LANGUAGES.find((l) => l.value === language)?.locale ?? "en-IN"
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getStatusAndMessage(err: unknown): {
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
  return { status, message, lower: message.toLowerCase() };
}

async function callGeminiTtsPrimary(
  cleanText: string,
  language: SupportedLanguage
): Promise<{ buffer: Buffer; contentType: "audio/wav" }> {
  const cooldownLeft = getGeminiTtsCooldownRemainingSeconds();
  if (cooldownLeft > 0) {
    throw new AIServiceError(
      "AI voice is temporarily unavailable due to quota limits. Trying another voice provider.",
      429,
      "TTS_QUOTA_EXCEEDED",
      `Cooldown active (${cooldownLeft}s remaining)`
    );
  }

  const geminiEnv = getGeminiEnv();
  if (!geminiEnv.configured || !geminiEnv.apiKey) {
    throw new AIServiceError(
      "AI service is not configured. Please add your Gemini API key for neural voice synthesis.",
      503,
      "GEMINI_NOT_CONFIGURED"
    );
  }

  const ai = new GoogleGenAI({
    apiKey: geminiEnv.apiKey,
    apiVersion: "v1beta",
  });

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: TTS_MODEL,
        contents: [
          {
            parts: [
              {
                text: `Read the following ${language} message aloud in a warm, friendly, natural conversational voice. Speak only this exact message without adding any extra words:\n${cleanText}`,
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Aoede" },
            },
          },
          abortSignal: AbortSignal.timeout(TTS_TIMEOUT_MS),
        },
      });

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      const audioPart = parts.find((p) => p.inlineData?.data);
      const inlineData = audioPart?.inlineData;

      if (!inlineData?.data) {
        throw new AIServiceError(
          "Gemini TTS returned empty audio.",
          502,
          "TTS_EMPTY_AUDIO"
        );
      }

      const rawBytes = Buffer.from(inlineData.data, "base64");
      if (rawBytes.length < 32) {
        throw new AIServiceError(
          "Gemini TTS returned invalid audio bytes.",
          502,
          "TTS_INVALID_AUDIO"
        );
      }

      const mime = inlineData.mimeType || "";
      const wavBuffer = mime.toLowerCase().includes("wav")
        ? rawBytes
        : pcm16ToWavBuffer(rawBytes, parseSampleRateFromMime(mime));

      return { buffer: wavBuffer, contentType: "audio/wav" };
    } catch (err) {
      if (err instanceof AIServiceError) {
        throw err;
      }

      const info = getStatusAndMessage(err);
      console.error("[VoiceHelp Gemini TTS Attempt Error]", {
        language,
        attempt,
        status: info.status ?? null,
        message: info.message.slice(0, 240),
      });

      if (
        info.status === 429 ||
        info.message.includes("429") ||
        info.lower.includes("quota") ||
        info.lower.includes("resource_exhausted")
      ) {
        const cooldownMs = parseRetryDelayMs(info.message);
        geminiQuotaCooldownUntil = Date.now() + cooldownMs;
        throw new AIServiceError(
          "AI voice is temporarily unavailable. Trying another voice provider.",
          429,
          "TTS_QUOTA_EXCEEDED",
          `Cooldown set for ${Math.ceil(cooldownMs / 1000)}s`
        );
      }

      const isTransient503 =
        info.status === 503 ||
        info.message.includes("503") ||
        info.lower.includes("unavailable") ||
        info.lower.includes("high demand");

      if (isTransient503 && attempt === 1) {
        await sleep(TRANSIENT_RETRY_DELAY_MS);
        continue;
      }

      throw new AIServiceError(
        "AI voice is temporarily unavailable. Trying another voice provider.",
        isTransient503 ? 503 : 502,
        isTransient503 ? "TTS_TEMPORARY_UNAVAILABLE" : "TTS_GENERATION_FAILED",
        info.message.slice(0, 200)
      );
    }
  }

  throw new AIServiceError(
    "AI voice is temporarily unavailable. Trying another voice provider.",
    503,
    "TTS_TEMPORARY_UNAVAILABLE"
  );
}

async function callSecondaryNeuralTts(
  cleanText: string,
  language: SupportedLanguage
): Promise<{ buffer: Buffer; contentType: "audio/wav" | "audio/mpeg" } | null> {
  const secondary = getSecondaryTtsEnv();
  if (secondary.provider === "none") return null;

  const locale = getLocaleForLanguage(language);

  try {
    if (secondary.provider === "google_cloud" && secondary.apiKey) {
      const voiceNameMap: Record<SupportedLanguage, string> = {
        Tamil: "ta-IN-Wavenet-A",
        English: "en-IN-Wavenet-D",
        Hindi: "hi-IN-Wavenet-A",
        Telugu: "te-IN-Standard-A",
      };
      const res = await fetch(
        `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(
          secondary.apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            input: { text: cleanText },
            voice: { languageCode: locale, name: voiceNameMap[language] },
            audioConfig: { audioEncoding: "MP3" },
          }),
          signal: AbortSignal.timeout(12_000),
        }
      );
      if (!res.ok) return null;
      const json = (await res.json()) as { audioContent?: string };
      if (!json.audioContent) return null;
      const buf = Buffer.from(json.audioContent, "base64");
      return buf.length > 64 ? { buffer: buf, contentType: "audio/mpeg" } : null;
    }

    if (
      secondary.provider === "azure" &&
      secondary.apiKey &&
      secondary.region
    ) {
      const azureVoiceMap: Record<SupportedLanguage, string> = {
        Tamil: "ta-IN-PallaviNeural",
        English: "en-IN-NeerjaNeural",
        Hindi: "hi-IN-SwaraNeural",
        Telugu: "te-IN-ShrutiNeural",
      };
      const escapedText = cleanText
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      const ssml = `<speak version='1.0' xml:lang='${locale}'><voice name='${azureVoiceMap[language]}'>${escapedText}</voice></speak>`;
      const res = await fetch(
        `https://${secondary.region}.tts.speech.microsoft.com/cognitiveservices/v1`,
        {
          method: "POST",
          headers: {
            "Ocp-Apim-Subscription-Key": secondary.apiKey,
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
          },
          body: ssml,
          signal: AbortSignal.timeout(12_000),
        }
      );
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      return buf.length > 64 ? { buffer: buf, contentType: "audio/mpeg" } : null;
    }

    if (secondary.provider === "custom" && secondary.url) {
      const res = await fetch(secondary.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(secondary.apiKey
            ? { Authorization: `Bearer ${secondary.apiKey}` }
            : {}),
        },
        body: JSON.stringify({ text: cleanText, language, locale }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) return null;
      const ct = res.headers.get("content-type") || "";
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length <= 64) return null;
      return {
        buffer: buf,
        contentType: ct.includes("mpeg") || ct.includes("mp3")
          ? "audio/mpeg"
          : "audio/wav",
      };
    }
  } catch (err) {
    console.warn("[VoiceHelp Secondary TTS Failed]", {
      provider: secondary.provider,
      message: err instanceof Error ? err.message.slice(0, 160) : String(err),
    });
  }

  return null;
}

export async function synthesizeSpeechWithGemini(params: {
  text: string;
  language: SupportedLanguage;
}): Promise<SynthesizedAudio> {
  const cleanText = params.text.trim();
  const cacheKey = `${params.language}::${cleanText}`;

  const cached = getCachedAudio(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const existingPromise = inFlightRequests.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = (async (): Promise<SynthesizedAudio> => {
    try {
      const primary = await callGeminiTtsPrimary(cleanText, params.language);
      const entry = {
        buffer: primary.buffer,
        contentType: primary.contentType,
        provider: "gemini" as const,
      };
      setCachedAudio(cacheKey, entry);
      return { ...entry, cached: false };
    } catch (primaryErr) {
      // Try optional configured secondary neural TTS provider before handing off to browser Web Speech fallback
      const secondary = await callSecondaryNeuralTts(
        cleanText,
        params.language
      );
      if (secondary) {
        const entry = {
          buffer: secondary.buffer,
          contentType: secondary.contentType,
          provider: "secondary" as const,
        };
        setCachedAudio(cacheKey, entry);
        return { ...entry, cached: false };
      }

      throw primaryErr;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, promise);
  return promise;
}
