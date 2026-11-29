export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  item(index: number): SpeechRecognitionAlternativeLike;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionResultListLike {
  length: number;
  item(index: number): SpeechRecognitionResultLike;
  [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

export interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: ((this: SpeechRecognitionLike, ev: Event) => void) | null;
  onend: ((this: SpeechRecognitionLike, ev: Event) => void) | null;
  onresult:
    | ((this: SpeechRecognitionLike, ev: SpeechRecognitionEventLike) => void)
    | null;
  onerror:
    | ((this: SpeechRecognitionLike, ev: SpeechRecognitionErrorEventLike) => void)
    | null;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

export function getSpeechRecognitionConstructor():
  | SpeechRecognitionConstructor
  | undefined {
  if (typeof window === "undefined") return undefined;
  return window.SpeechRecognition || window.webkitSpeechRecognition;
}

export function mapSpeechErrorMessage(errorCode: string): string {
  switch (errorCode) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was denied. Please allow microphone access in your browser settings or type your response manually below.";
    case "audio-capture":
      return "No microphone was detected on your device. Please connect a microphone or type your response manually below.";
    case "no-speech":
      return "No speech was detected. Tap the microphone whenever you're ready to speak, or type below.";
    case "network":
      return "Speech recognition service encountered a network error. Please check your connection or use manual text input.";
    case "aborted":
      return "Voice listening was paused.";
    case "language-not-supported":
      return "Your browser speech recognition engine does not support this language locale. Please type your response manually below.";
    default:
      return `Voice recognition error (${errorCode}). You can continue by typing manually below.`;
  }
}

export async function ensureMicrophonePermission(): Promise<
  { granted: true } | { granted: false; errorMessage: string }
> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return { granted: true };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return { granted: true };
  } catch (permErr) {
    const name = permErr instanceof Error ? permErr.name : "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return { granted: false, errorMessage: mapSpeechErrorMessage("not-allowed") };
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return { granted: false, errorMessage: mapSpeechErrorMessage("audio-capture") };
    }
    return {
      granted: false,
      errorMessage:
        "Unable to access your microphone. Please check browser permissions or type your answer manually.",
    };
  }
}
