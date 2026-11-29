"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eraser,
  Mic,
  MicOff,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import {
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "@/lib/constants";
import {
  getSpeechRecognitionConstructor,
  mapSpeechErrorMessage,
  type SpeechRecognitionLike,
} from "@/lib/speech";

interface VoiceInputPanelProps {
  language: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  text: string;
  onTextChange: (text: string) => void;
}

export function VoiceInputPanel({
  language,
  onLanguageChange,
  text,
  onTextChange,
}: VoiceInputPanelProps) {
  const speechSupported = useSyncExternalStore(
    () => () => {},
    () => Boolean(getSpeechRecognitionConstructor()),
    () => null
  );
  const [isRecording, setIsRecording] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [speechStatus, setSpeechStatus] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const isRecordingRef = useRef(false);
  const textRef = useRef(text);
  textRef.current = text;

  const selectedLangMeta =
    SUPPORTED_LANGUAGES.find((l) => l.value === language) ??
    SUPPORTED_LANGUAGES[0];

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore cleanup errors
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!isRecording) {
      return;
    }
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  function handleLanguageSelect(newLang: SupportedLanguage) {
    if (isRecording) {
      stopRecording();
    }
    setSpeechError(null);
    setSpeechStatus(null);
    onLanguageChange(newLang);
  }

  async function startRecording() {
    setSpeechError(null);
    setSpeechStatus(null);
    setInterimText("");

    const SpeechRecognitionCtor = getSpeechRecognitionConstructor();

    if (!SpeechRecognitionCtor) {
      setSpeechError(
        "Browser speech recognition is not supported in this browser (try Chrome or Edge), or type your complaint manually below."
      );
      return;
    }

    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      } catch (permErr) {
        const name = permErr instanceof Error ? permErr.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setSpeechError(mapSpeechErrorMessage("not-allowed"));
        } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
          setSpeechError(mapSpeechErrorMessage("audio-capture"));
        } else {
          setSpeechError(
            "Unable to access your microphone. Please check browser permissions or type your complaint manually below."
          );
        }
        return;
      }
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = selectedLangMeta.locale;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        isRecordingRef.current = true;
        setElapsedSeconds(0);
        setIsRecording(true);
        setSpeechStatus(
          `Listening in ${selectedLangMeta.label} (${selectedLangMeta.locale})... Speak clearly.`
        );
      };

      recognition.onresult = (event) => {
        let finalTranscript = "";
        let currentInterim = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const chunk = result[0]?.transcript ?? "";
          if (result.isFinal) {
            finalTranscript += chunk + " ";
          } else {
            currentInterim += chunk;
          }
        }

        setInterimText(currentInterim.trim());

        if (finalTranscript.trim()) {
          const existing = textRef.current.trim();
          const appended = existing
            ? `${existing} ${finalTranscript.trim()}`
            : finalTranscript.trim();
          onTextChange(appended);
        }
      };

      recognition.onerror = (event) => {
        if (event.error === "aborted" && !isRecordingRef.current) {
          return;
        }
        setSpeechError(mapSpeechErrorMessage(event.error));
        isRecordingRef.current = false;
        setIsRecording(false);
        setInterimText("");
        setSpeechStatus(null);
      };

      recognition.onend = () => {
        isRecordingRef.current = false;
        setIsRecording(false);
        setInterimText("");
        setSpeechStatus((prev) =>
          prev
            ? "Recording stopped. You can edit the recognized text below before continuing."
            : null
        );
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      isRecordingRef.current = false;
      setIsRecording(false);
      setSpeechError(
        "Failed to start voice recognition. Please use manual text input below."
      );
    }
  }

  function stopRecording() {
    isRecordingRef.current = false;
    setIsRecording(false);
    setInterimText("");
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
    }
    setSpeechStatus(
      "Recording stopped. Review or edit your complaint text below, then continue."
    );
  }

  function formatDuration(secs: number) {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }

  return (
    <div className="space-y-6">
      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-2.5">
          1. Select Complaint Language (Speech &amp; Text)
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {SUPPORTED_LANGUAGES.map((lang) => {
            const active = lang.value === language;
            return (
              <button
                key={lang.value}
                type="button"
                onClick={() => handleLanguageSelect(lang.value)}
                className={`text-left rounded-xl border-2 p-3.5 transition cursor-pointer ${
                  active
                    ? "border-blue-600 bg-blue-50/90 shadow-xs"
                    : "border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-bold text-slate-900">
                    {lang.nativeLabel}
                  </span>
                  {active && (
                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang.label} &bull; {lang.locale}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-gradient-to-b from-blue-50/60 to-white p-6 text-center space-y-4">
        <div className="flex flex-col items-center">
          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            disabled={speechSupported === false}
            aria-label={
              isRecording ? "Stop voice recording" : "Start voice recording"
            }
            className={`relative w-24 h-24 rounded-full flex items-center justify-center shadow-lg transition transform active:scale-95 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isRecording
                ? "bg-rose-600 hover:bg-rose-700 text-white ring-8 ring-rose-100 animate-pulse"
                : "bg-blue-600 hover:bg-blue-700 text-white ring-8 ring-blue-100"
            }`}
          >
            {isRecording ? (
              <Square className="w-9 h-9 fill-current" />
            ) : (
              <Mic className="w-10 h-10" />
            )}
          </button>

          <div className="mt-4 space-y-1">
            <p className="text-base font-bold text-slate-900">
              {isRecording
                ? `Recording (${formatDuration(elapsedSeconds)})`
                : `Speak in ${selectedLangMeta.nativeLabel} (${selectedLangMeta.label})`}
            </p>
            <p className="text-xs sm:text-sm text-slate-600">
              Locale:{" "}
              <code className="font-mono text-blue-700">
                {selectedLangMeta.locale}
              </code>{" "}
              &bull;{" "}
              {isRecording
                ? "Click Stop when finished. Nothing submits automatically."
                : "Click Start Recording or type manually below."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={startRecording}
            disabled={isRecording || speechSupported === false}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Mic className="w-4 h-4" />
            Start Recording
          </button>
          <button
            type="button"
            onClick={stopRecording}
            disabled={!isRecording}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <MicOff className="w-4 h-4" />
            Stop Recording
          </button>
        </div>

        {interimText && (
          <div className="max-w-xl mx-auto rounded-xl bg-white border border-blue-200 px-4 py-2.5 text-sm text-blue-800 flex items-center gap-2 text-left">
            <Volume2 className="w-4 h-4 text-blue-600 shrink-0 animate-pulse" />
            <span className="italic">{interimText}</span>
          </div>
        )}

        {speechSupported === false && (
          <div className="max-w-xl mx-auto rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-left flex items-start gap-2.5 text-sm text-amber-900">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Speech Recognition is unavailable in this browser. Please type
              your complaint manually in the text box below (Chrome or Edge
              supports Tamil, Hindi, Telugu, and English voice input).
            </span>
          </div>
        )}

        {speechError && (
          <div
            role="alert"
            className="max-w-xl mx-auto rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-left flex items-start gap-2.5 text-sm text-rose-800"
          >
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <span>{speechError}</span>
          </div>
        )}

        {!speechError && speechStatus && (
          <p className="text-xs font-medium text-blue-700">{speechStatus}</p>
        )}
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <label
            htmlFor="complaint-voice-text"
            className="block text-sm font-semibold text-slate-800"
          >
            2. Recognized / Manual Complaint Text (Editable)
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onTextChange(selectedLangMeta.sampleComplaint)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 border border-blue-200 transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Try Sample {selectedLangMeta.label} Text
            </button>
            {text && (
              <button
                type="button"
                onClick={() => onTextChange("")}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-medium hover:bg-slate-200 transition cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        <textarea
          id="complaint-voice-text"
          rows={5}
          value={text}
          onChange={(e) => onTextChange(e.target.value)}
          placeholder={selectedLangMeta.placeholder}
          className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none leading-relaxed"
        />
        <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
          <span>
            You can freely edit recognized words or type your entire complaint
            manually.
          </span>
          <span>{text.length} / 2500</span>
        </div>
      </div>
    </div>
  );
}
