import type { SupportedLanguage } from "@/lib/constants";

const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

const MAX_CLIENT_AUDIO_CACHE = 32;
const DEFAULT_CLIENT_COOLDOWN_MS = 5 * 60 * 1000;

interface CachedAudioEntry {
  blob: Blob;
  provider: string;
}

const clientAudioCache = new Map<string, CachedAudioEntry>();
const inFlightClientFetches = new Map<
  string,
  Promise<{
    ok: true;
    blob: Blob;
    provider: string;
  } | {
    ok: false;
    status: number;
    retryAfterMs?: number;
    reason: string;
  }>
>();

let sharedAudioEl: HTMLAudioElement | null = null;
let sharedAudioContext: AudioContext | null = null;
let audioUnlocked = false;
let activeBlobUrl: string | null = null;
let activeFetchController: AbortController | null = null;
let activePlaybackToken = 0;
let clientNeuralCooldownUntil = 0;
let activeBackend: "none" | "audio" | "speechSynthesis" = "none";
let speechPaused = false;

let pendingAutoplayRequest: {
  text: string;
  locale: string;
  callbacks?: SpeakCallbacks;
  options?: SpeakOptions;
} | null = null;

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

export interface SpeakCallbacks {
  onPreparing?: () => void;
  onStart?: (provider: "gemini" | "secondary" | "browser") => void;
  onEnd?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onNotice?: (message: string) => void;
  onNoVoiceAvailable?: (language?: SupportedLanguage) => void;
  onError?: (reason?: string) => void;
  onAutoplayBlocked?: () => void;
}

export interface SpeakOptions {
  language?: SupportedLanguage;
  forceBrowserFallback?: boolean;
}

function getCachedAudio(key: string): CachedAudioEntry | null {
  const hit = clientAudioCache.get(key);
  if (!hit) return null;
  clientAudioCache.delete(key);
  clientAudioCache.set(key, hit);
  return hit;
}

function setCachedAudio(key: string, entry: CachedAudioEntry): void {
  if (clientAudioCache.size >= MAX_CLIENT_AUDIO_CACHE) {
    const oldest = clientAudioCache.keys().next().value;
    if (oldest) clientAudioCache.delete(oldest);
  }
  clientAudioCache.set(key, entry);
}

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    return null;
  }
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = "auto";
  }
  return sharedAudioEl;
}

export function getAudioContextState(): AudioContextState | "unsupported" {
  if (typeof window === "undefined") return "unsupported";
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return "unsupported";
  if (!sharedAudioContext) {
    try {
      sharedAudioContext = new Ctor();
    } catch {
      return "unsupported";
    }
  }
  return sharedAudioContext.state;
}

/**
 * Unlocks AudioContext and HTMLAudioElement playback inside a user click gesture
 * using an isolated silent Audio instance (never touching sharedAudioEl).
 */
export function unlockAudioPlayback(): void {
  if (typeof window === "undefined") return;

  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (Ctor) {
    try {
      if (!sharedAudioContext) {
        sharedAudioContext = new Ctor();
      }
      if (sharedAudioContext.state === "suspended") {
        void sharedAudioContext.resume().catch(() => {});
      }
    } catch {
      // ignore AudioContext restriction
    }
  }

  if (audioUnlocked || typeof Audio === "undefined") return;

  try {
    const unlockEl = new Audio(SILENT_WAV_DATA_URI);
    unlockEl.muted = true;
    const p = unlockEl.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        unlockEl.pause();
        unlockEl.removeAttribute("src");
        audioUnlocked = true;
      }).catch(() => {});
    } else {
      audioUnlocked = true;
    }
  } catch {
    // ignore
  }
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

export function isAudioPlaybackSupported(): boolean {
  return typeof window !== "undefined" && typeof Audio !== "undefined";
}

export function isNeuralTtsInCooldown(now = Date.now()): boolean {
  return now < clientNeuralCooldownUntil;
}

export function resetSpeechClientStateForTests(): void {
  stopSpeaking();
  clientNeuralCooldownUntil = 0;
  clientAudioCache.clear();
  inFlightClientFetches.clear();
  pendingAutoplayRequest = null;
  audioUnlocked = false;
  speechPaused = false;
  activeBackend = "none";
}

function cleanupActiveAudio(): void {
  if (activeFetchController) {
    try {
      activeFetchController.abort();
    } catch {
      // ignore
    }
    activeFetchController = null;
  }
  if (sharedAudioEl) {
    try {
      sharedAudioEl.onended = null;
      sharedAudioEl.onerror = null;
      sharedAudioEl.onplay = null;
      sharedAudioEl.pause();
      sharedAudioEl.removeAttribute("src");
      sharedAudioEl.load();
    } catch {
      // ignore
    }
  }
  if (activeBlobUrl) {
    try {
      URL.revokeObjectURL(activeBlobUrl);
    } catch {
      // ignore
    }
    activeBlobUrl = null;
  }
}

export function stopSpeaking(): void {
  activePlaybackToken += 1;
  activeBackend = "none";
  speechPaused = false;
  cleanupActiveAudio();
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore synthesis cleanup errors
    }
  }
}

export function pauseSpeaking(): boolean {
  if (activeBackend === "audio" && sharedAudioEl && !sharedAudioEl.paused) {
    try {
      sharedAudioEl.pause();
      speechPaused = true;
      return true;
    } catch {
      return false;
    }
  }
  if (
    activeBackend === "speechSynthesis" &&
    isSpeechSynthesisSupported() &&
    window.speechSynthesis.speaking &&
    !window.speechSynthesis.paused
  ) {
    try {
      window.speechSynthesis.pause();
      speechPaused = true;
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function resumeSpeaking(): boolean {
  if (!speechPaused) return false;

  if (activeBackend === "audio" && sharedAudioEl && sharedAudioEl.paused) {
    speechPaused = false;
    void sharedAudioEl.play().catch(() => {});
    return true;
  }
  if (
    activeBackend === "speechSynthesis" &&
    isSpeechSynthesisSupported() &&
    window.speechSynthesis.paused
  ) {
    try {
      speechPaused = false;
      window.speechSynthesis.resume();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function hasPendingAutoplayPlayback(): boolean {
  return Boolean(pendingAutoplayRequest);
}

export function resumeAutoplayBlockedPlayback(): boolean {
  if (!pendingAutoplayRequest) return false;
  const req = pendingAutoplayRequest;
  pendingAutoplayRequest = null;
  unlockAudioPlayback();
  speakText(req.text, req.locale, req.callbacks, req.options);
  return true;
}

const LANGUAGE_NAME_PATTERNS: Record<string, RegExp> = {
  ta: /tamil|தமிழ்/i,
  hi: /hindi|हिन्दी|हिंदी/i,
  te: /telugu|తెలుగు/i,
  en: /english/i,
};

export function selectBestVoice(
  voices: SpeechSynthesisVoice[],
  locale: string
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const normalized = locale.toLowerCase();
  const baseLang = normalized.split("-")[0];

  const preferQuality = (list: SpeechSynthesisVoice[]) =>
    list.find((v) => /natural|neural|google|microsoft/i.test(v.name)) ||
    list[0] ||
    null;

  // 1. Exact locale match (e.g., ta-IN, hi-IN, te-IN, en-IN)
  const exactMatches = voices.filter(
    (v) => v.lang.toLowerCase().replace("_", "-") === normalized
  );
  if (exactMatches.length > 0) {
    return preferQuality(exactMatches);
  }

  // 2. Compatible language prefix match (e.g., ta-SG, ta-LK, hi, te, en-GB, en-US)
  const prefixMatches = voices.filter((v) => {
    const lang = v.lang.toLowerCase().replace("_", "-");
    return lang === baseLang || lang.startsWith(`${baseLang}-`);
  });
  if (prefixMatches.length > 0) {
    return preferQuality(prefixMatches);
  }

  // 3. Name-based match for regional voices with non-standard BCP-47 tags
  const namePattern = LANGUAGE_NAME_PATTERNS[baseLang];
  if (namePattern) {
    const nameMatches = voices.filter((v) => namePattern.test(v.name));
    if (nameMatches.length > 0) {
      return preferQuality(nameMatches);
    }
  }

  return null;
}

export function checkVoiceAvailability(locale: string): {
  voicesLoaded: boolean;
  voiceAvailable: boolean;
  matchedVoiceName: string | null;
} {
  if (!isSpeechSynthesisSupported()) {
    return {
      voicesLoaded: true,
      voiceAvailable: false,
      matchedVoiceName: null,
    };
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) {
    // Do NOT falsely claim a voice is available before voices are loaded
    return {
      voicesLoaded: false,
      voiceAvailable: false,
      matchedVoiceName: null,
    };
  }
  const matched = selectBestVoice(voices, locale);
  return {
    voicesLoaded: true,
    voiceAvailable: Boolean(matched),
    matchedVoiceName: matched?.name ?? null,
  };
}

export function subscribeVoicesChanged(callback: () => void): () => void {
  if (!isSpeechSynthesisSupported()) {
    return () => {};
  }
  const synth = window.speechSynthesis;
  synth.addEventListener?.("voiceschanged", callback);
  return () => {
    synth.removeEventListener?.("voiceschanged", callback);
  };
}

export async function waitForBrowserVoices(
  timeoutMs = 1500
): Promise<SpeechSynthesisVoice[]> {
  if (!isSpeechSynthesisSupported()) return [];

  const synth = window.speechSynthesis;
  const initial = synth.getVoices();
  if (initial.length > 0) return initial;

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener?.("voiceschanged", onChanged);
      clearTimeout(timer);
      resolve(synth.getVoices());
    };
    const onChanged = () => {
      if (synth.getVoices().length > 0) {
        done();
      }
    };
    const timer = setTimeout(done, timeoutMs);
    synth.addEventListener?.("voiceschanged", onChanged);
  });
}

/**
 * Splits longer AI replies (such as final summaries) at sentence boundaries
 * so browser SpeechSynthesis never cuts off or stalls mid-utterance.
 */
export function splitTextForSpeech(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  if (normalized.length <= 180) return [normalized];

  const rawChunks = normalized.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let current = "";

  for (const part of rawChunks) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (!current) {
      current = trimmed;
    } else if (current.length + 1 + trimmed.length <= 180) {
      current = `${current} ${trimmed}`;
    } else {
      chunks.push(current);
      current = trimmed;
    }
  }
  if (current) {
    chunks.push(current);
  }

  return chunks.length > 0 ? chunks : [normalized];
}

async function fetchNeuralAudio(
  text: string,
  language: SupportedLanguage,
  signal: AbortSignal
) {
  const cacheKey = `${language}::${text}`;
  const cached = getCachedAudio(cacheKey);
  if (cached) {
    return {
      ok: true as const,
      blob: cached.blob,
      provider: cached.provider,
    };
  }

  const existing = inFlightClientFetches.get(cacheKey);
  if (existing) {
    return existing;
  }

  const fetchPromise = (async () => {
    try {
      const res = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, language }),
        signal,
      });

      if (!res.ok) {
        const retryHeader = res.headers.get("Retry-After");
        const retrySecs = retryHeader ? Number(retryHeader) : NaN;
        const retryAfterMs =
          Number.isFinite(retrySecs) && retrySecs > 0
            ? Math.min(30 * 60 * 1000, Math.max(60_000, retrySecs * 1000))
            : DEFAULT_CLIENT_COOLDOWN_MS;

        let reason = `tts-http-${res.status}`;
        if (res.status === 503 && typeof res.json === "function") {
          const errPayload = (await res.json().catch(() => null)) as
            | { code?: string }
            | null;
          if (errPayload?.code === "GEMINI_NOT_CONFIGURED") {
            reason = "gemini-not-configured";
          }
        }

        return {
          ok: false as const,
          status: res.status,
          retryAfterMs,
          reason,
        };
      }

      const contentType = res.headers.get("Content-Type") || "";
      const blob = await res.blob();
      if (!blob || blob.size < 44 || (!contentType.startsWith("audio/") && !blob.type.startsWith("audio/"))) {
        return {
          ok: false as const,
          status: 502,
          reason: "invalid-audio-response",
        };
      }

      const provider =
        res.headers.get("X-VoiceHelp-TTS-Provider") || "gemini";
      setCachedAudio(cacheKey, { blob, provider });
      return {
        ok: true as const,
        blob,
        provider,
      };
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return { ok: false as const, status: 0, reason: "aborted" };
      }
      return { ok: false as const, status: 0, reason: "network-error" };
    } finally {
      inFlightClientFetches.delete(cacheKey);
    }
  })();

  inFlightClientFetches.set(cacheKey, fetchPromise);
  return fetchPromise;
}

async function speakWithBrowserSpeechSynthesis(
  text: string,
  locale: string,
  token: number,
  callbacks?: SpeakCallbacks,
  options?: SpeakOptions
): Promise<void> {
  if (!isSpeechSynthesisSupported()) {
    callbacks?.onNoVoiceAvailable?.(options?.language);
    callbacks?.onEnd?.();
    return;
  }

  const voices = await waitForBrowserVoices(1500);
  if (token !== activePlaybackToken) return;

  const matchedVoice = selectBestVoice(voices, locale);
  if (!matchedVoice) {
    // Do NOT silently send regional script to an incompatible voice or pretend it spoke
    callbacks?.onNoVoiceAvailable?.(options?.language);
    callbacks?.onEnd?.();
    return;
  }

  const chunks = splitTextForSpeech(text);
  if (chunks.length === 0) {
    callbacks?.onEnd?.();
    return;
  }

  activeBackend = "speechSynthesis";
  let settled = false;
  let started = false;
  let blockTimer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (blockTimer) {
      clearTimeout(blockTimer);
      blockTimer = null;
    }
  };

  try {
    const speakChunk = (index: number) => {
      if (settled || token !== activePlaybackToken) return;
      if (index >= chunks.length) {
        settled = true;
        activeBackend = "none";
        speechPaused = false;
        cleanup();
        callbacks?.onEnd?.();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunks[index]);
      utterance.lang = locale;
      utterance.voice = matchedVoice;
      utterance.rate = 0.96;
      utterance.pitch = 1;

      utterance.onstart = () => {
        if (token !== activePlaybackToken) return;
        if (!started) {
          started = true;
          cleanup();
          callbacks?.onStart?.("browser");
        }
      };

      utterance.onend = () => {
        if (settled || token !== activePlaybackToken) return;
        speakChunk(index + 1);
      };

      utterance.onerror = (event) => {
        if (settled || token !== activePlaybackToken) return;
        settled = true;
        activeBackend = "none";
        speechPaused = false;
        cleanup();
        const errCode = event?.error || "synthesis-error";
        if (errCode === "not-allowed") {
          pendingAutoplayRequest = { text, locale, callbacks, options };
          callbacks?.onAutoplayBlocked?.();
        } else if (errCode === "interrupted" || errCode === "canceled") {
          callbacks?.onEnd?.();
        } else {
          callbacks?.onError?.(errCode);
          callbacks?.onEnd?.();
        }
      };

      if (index === 0) {
        blockTimer = setTimeout(() => {
          if (
            !started &&
            !settled &&
            token === activePlaybackToken &&
            !window.speechSynthesis.speaking &&
            !window.speechSynthesis.pending
          ) {
            settled = true;
            activeBackend = "none";
            pendingAutoplayRequest = { text, locale, callbacks, options };
            callbacks?.onAutoplayBlocked?.();
          }
        }, 800);
      }

      window.speechSynthesis.speak(utterance);
    };

    speakChunk(0);
  } catch {
    cleanup();
    activeBackend = "none";
    callbacks?.onError?.("synthesis-exception");
    callbacks?.onEnd?.();
  }
}

async function playAudioBlob(
  blob: Blob,
  provider: "gemini" | "secondary",
  text: string,
  locale: string,
  token: number,
  callbacks?: SpeakCallbacks,
  options?: SpeakOptions
): Promise<void> {
  const audio = getSharedAudio();
  if (!audio) {
    await speakWithBrowserSpeechSynthesis(text, locale, token, callbacks, options);
    return;
  }

  // Ensure AudioContext is active if supported
  if (sharedAudioContext && sharedAudioContext.state === "suspended") {
    void sharedAudioContext.resume().catch(() => {});
  }

  const blobUrl = URL.createObjectURL(blob);
  activeBlobUrl = blobUrl;
  activeBackend = "audio";
  speechPaused = false;

  let settled = false;
  const finish = (kind: "end" | "error" | "blocked", reason?: string) => {
    if (settled) return;
    settled = true;
    activeBackend = "none";
    speechPaused = false;
    if (activeBlobUrl === blobUrl) {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // ignore
      }
      activeBlobUrl = null;
    }
    if (token !== activePlaybackToken) return;
    if (kind === "end") {
      callbacks?.onEnd?.();
    } else if (kind === "blocked") {
      pendingAutoplayRequest = { text, locale, callbacks, options };
      callbacks?.onAutoplayBlocked?.();
    } else {
      callbacks?.onNotice?.(
        "AI voice is temporarily unavailable. Trying another voice provider."
      );
      void speakWithBrowserSpeechSynthesis(text, locale, token, callbacks, options);
      void reason;
    }
  };

  audio.muted = false;
  audio.src = blobUrl;

  audio.onplay = () => {
    if (token === activePlaybackToken) {
      audioUnlocked = true;
      speechPaused = false;
      callbacks?.onStart?.(provider);
    }
  };

  audio.onended = () => finish("end");
  audio.onerror = () => finish("error", "audio-playback-error");

  try {
    await audio.play();
  } catch (playErr) {
    const name = playErr instanceof Error ? playErr.name : "";
    if (name === "AbortError") return;
    if (name === "NotAllowedError") {
      finish("blocked");
    } else {
      finish("error", name || "audio-play-failed");
    }
  }
}

async function runSpeechPipeline(
  text: string,
  locale: string,
  token: number,
  callbacks?: SpeakCallbacks,
  options?: SpeakOptions
): Promise<void> {
  const language = options?.language;
  const canTryPrimary =
    Boolean(language) &&
    isAudioPlaybackSupported() &&
    !options?.forceBrowserFallback &&
    !isNeuralTtsInCooldown();

  if (canTryPrimary && language) {
    const cacheKey = `${language}::${text}`;
    if (!getCachedAudio(cacheKey)) {
      callbacks?.onPreparing?.();
    }

    const controller = new AbortController();
    activeFetchController = controller;
    const result = await fetchNeuralAudio(text, language, controller.signal);
    if (activeFetchController === controller) {
      activeFetchController = null;
    }

    if (token !== activePlaybackToken || (!result.ok && result.reason === "aborted")) {
      return;
    }

    if (result.ok) {
      const providerName =
        result.provider === "secondary" ? "secondary" : "gemini";
      await playAudioBlob(
        result.blob,
        providerName,
        text,
        locale,
        token,
        callbacks,
        options
      );
      return;
    }

    // Circuit breaker on 429 or unconfigured Gemini key: use browser fallback immediately
    if (result.status === 429 || result.reason === "gemini-not-configured") {
      clientNeuralCooldownUntil =
        Date.now() + (result.retryAfterMs ?? DEFAULT_CLIENT_COOLDOWN_MS);
    }

    callbacks?.onNotice?.(
      result.reason === "gemini-not-configured"
        ? "AI voice service is not configured. Using browser voice fallback."
        : "AI voice is temporarily unavailable. Trying another voice provider."
    );
  }

  // Fallback: Browser Web Speech API
  await speakWithBrowserSpeechSynthesis(text, locale, token, callbacks, options);
}

export function speakText(
  text: string,
  locale: string,
  callbacks?: SpeakCallbacks,
  options?: SpeakOptions
): () => void {
  const trimmed = text.trim();
  if (!trimmed) {
    callbacks?.onEnd?.();
    return () => {};
  }

  stopSpeaking();
  pendingAutoplayRequest = null;
  const token = activePlaybackToken;

  void runSpeechPipeline(trimmed, locale, token, callbacks, options);

  return () => {
    if (token === activePlaybackToken) {
      stopSpeaking();
    }
  };
}
