"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Edit3,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Pause,
  PhoneCall,
  Play,
  PlusCircle,
  Repeat,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  User,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  COMPLAINT_CATEGORIES,
  LOCALIZED_ASSISTANT_PROMPTS,
  SUPPORTED_LANGUAGES,
  type ComplaintCategory,
  type SupportedLanguage,
} from "@/lib/constants";
import {
  CONFIRMATION_UI_COPY,
  buildReadableComplaintSummary,
} from "@/lib/complaints/confirmation";
import {
  buildDraftFromFormState,
  getFormSyncProgress,
  validateComplaintDraftForReview,
} from "@/lib/complaints/form-sync";
import type {
  AssistantChatMessage,
  AssistantPendingField,
  AssistantTurnResponse,
  LocationDetails,
} from "@/lib/types";
import {
  checkVoiceAvailability,
  ensureMicrophonePermission,
  getSpeechRecognitionConstructor,
  isAudioPlaybackSupported,
  isSpeechSynthesisSupported,
  mapSpeechErrorMessage,
  pauseSpeaking,
  resumeAutoplayBlockedPlayback,
  resumeSpeaking,
  speakText,
  stopSpeaking,
  subscribeVoicesChanged,
  unlockAudioPlayback,
  type SpeechRecognitionLike,
} from "@/lib/speech";

interface ConversationalAssistantProps {
  language: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  title: string;
  onTitleChange: (val: string) => void;
  description: string;
  onDescriptionChange: (val: string) => void;
  category: ComplaintCategory;
  onCategoryChange: (val: ComplaintCategory) => void;
  originalText: string;
  onOriginalTextChange: (val: string) => void;
  duration: string;
  onDurationChange: (val: string) => void;
  severity: string;
  onSeverityChange: (val: string) => void;
  additionalDetails: string;
  onAdditionalDetailsChange: (val: string) => void;
  location: LocationDetails;
  onLocationChange: (loc: LocationDetails) => void;
  onProceedToReview: () => void;
  onDirectSubmit: () => Promise<void>;
  submitting: boolean;
  submitError: string | null;
}

const CONVERSATION_STAGES: Array<{
  key: AssistantPendingField | "ready";
  label: string;
}> = [
  { key: "complaint", label: "Issue" },
  { key: "locality", label: "Area" },
  { key: "city", label: "City" },
  { key: "district", label: "District" },
  { key: "state", label: "State" },
  { key: "street", label: "Street" },
  { key: "landmark", label: "Landmark" },
  { key: "ready", label: "Confirm" },
];

export function ConversationalAssistant({
  language,
  onLanguageChange,
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  category,
  onCategoryChange,
  originalText,
  onOriginalTextChange,
  duration,
  onDurationChange,
  severity,
  onSeverityChange,
  additionalDetails,
  onAdditionalDetailsChange,
  location,
  onLocationChange,
  onProceedToReview,
  onDirectSubmit,
  submitting,
  submitError,
}: ConversationalAssistantProps) {
  const selectedLangMeta =
    SUPPORTED_LANGUAGES.find((l) => l.value === language) ??
    SUPPORTED_LANGUAGES[0];

  const speechRecSupported = useSyncExternalStore(
    () => () => {},
    () => Boolean(getSpeechRecognitionConstructor()),
    () => null
  );
  const ttsSupported = useSyncExternalStore(
    () => () => {},
    () => isSpeechSynthesisSupported() || isAudioPlaybackSupported(),
    () => null
  );
  const audioSupported = useSyncExternalStore(
    () => () => {},
    () => isAudioPlaybackSupported(),
    () => true
  );
  const voiceAvailabilityKey = useSyncExternalStore(
    subscribeVoicesChanged,
    () => {
      const res = checkVoiceAvailability(selectedLangMeta.locale);
      return `${res.voicesLoaded}:${res.voiceAvailable}`;
    },
    () => "false:true"
  );
  const [, voiceAvailableStr] = voiceAvailabilityKey.split(":");
  const browserVoiceAvailable = voiceAvailableStr === "true";

  const [conversationStarted, setConversationStarted] = useState(false);
  const [messages, setMessages] = useState<AssistantChatMessage[]>([]);
  const [hasCategorySelected, setHasCategorySelected] = useState(
    Boolean(title.trim() || description.trim())
  );
  const [pendingField, setPendingField] =
    useState<AssistantPendingField | null>("complaint");
  const [askedLandmark, setAskedLandmark] = useState(false);
  const [complaintFollowupCount, setComplaintFollowupCount] = useState(0);
  const [readyForReviewState, setReadyForReviewState] = useState(false);
  const [recentlyUpdatedFields, setRecentlyUpdatedFields] = useState<string[]>(
    []
  );

  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [autoListenEnabled, setAutoListenEnabled] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [isPreparingVoice, setIsPreparingVoice] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isSpeechPaused, setIsSpeechPaused] = useState(false);
  const [activeVoiceProvider, setActiveVoiceProvider] = useState<
    "gemini" | "secondary" | "browser" | null
  >(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [manualInput, setManualInput] = useState("");
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [voiceHint, setVoiceHint] = useState<string | null>(null);
  const [formValidationError, setFormValidationError] = useState<string | null>(
    null
  );

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const isListeningRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const isPausedRef = useRef(false);
  const assistantLoadingRef = useRef(false);
  const transcriptBufferRef = useRef("");
  const msgCounterRef = useRef(1);
  const autoListenRef = useRef(autoListenEnabled);
  const voiceOutputRef = useRef(voiceOutputEnabled);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const startVoiceFnRef = useRef<() => Promise<void>>(async () => {});
  const manualInputRef = useRef<HTMLInputElement | null>(null);

  const latestStateRef = useRef({
    language,
    messages,
    title,
    description,
    category,
    hasCategorySelected,
    originalText,
    duration,
    severity,
    additionalDetails,
    location,
    pendingField,
    askedLandmark,
    complaintFollowupCount,
    readyForReviewState,
  });

  useEffect(() => {
    autoListenRef.current = autoListenEnabled;
    voiceOutputRef.current = voiceOutputEnabled;
    isSpeakingRef.current = isSpeaking;
    isPausedRef.current = isPaused;
    assistantLoadingRef.current = assistantLoading;
    latestStateRef.current = {
      language,
      messages,
      title,
      description,
      category,
      hasCategorySelected,
      originalText,
      duration,
      severity,
      additionalDetails,
      location,
      pendingField,
      askedLandmark,
      complaintFollowupCount,
      readyForReviewState,
    };
  });

  useEffect(() => {
    return () => {
      stopSpeaking();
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
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, assistantLoading, interimText, readyForReviewState]);

  function createMsgId(prefix: string) {
    msgCounterRef.current += 1;
    return `${prefix}-${msgCounterRef.current}`;
  }

  function stopVoiceTurn(sendCaptured = true) {
    if (!sendCaptured) {
      isListeningRef.current = false;
      transcriptBufferRef.current = "";
    }
    setIsListening(false);
    setInterimText("");
    if (recognitionRef.current) {
      try {
        if (sendCaptured) {
          recognitionRef.current.stop();
        } else {
          recognitionRef.current.abort();
        }
      } catch {
        // ignore
      }
    }
  }

  function handleStopAISpeech() {
    stopSpeaking();
    isSpeakingRef.current = false;
    setIsPreparingVoice(false);
    setIsSpeaking(false);
    setIsSpeechPaused(false);
  }

  function handlePauseOrResumeSpeech() {
    if (isSpeechPaused) {
      if (resumeSpeaking()) {
        setIsSpeechPaused(false);
        isSpeakingRef.current = true;
        setIsSpeaking(true);
      }
    } else if (isSpeaking) {
      if (pauseSpeaking()) {
        setIsSpeechPaused(true);
      }
    }
  }

  function handleEnableBlockedAudio() {
    setAutoplayBlocked(false);
    setVoiceNotice(null);
    if (!resumeAutoplayBlockedPlayback()) {
      handleRepeatCurrentQuestion();
    }
  }

  function speakAssistantMessage(
    text: string,
    locale: string,
    allowAutoListen: boolean,
    targetLanguage: SupportedLanguage = latestStateRef.current.language
  ) {
    if (isListeningRef.current || isPausedRef.current) return;
    if (
      !voiceOutputRef.current ||
      (!isSpeechSynthesisSupported() && !isAudioPlaybackSupported())
    ) {
      return;
    }

    setAutoplayBlocked(false);
    setVoiceNotice(null);
    setIsSpeechPaused(false);
    speakText(
      text,
      locale,
      {
        onPreparing: () => {
          isSpeakingRef.current = true;
          setIsPreparingVoice(true);
          setAutoplayBlocked(false);
        },
        onStart: (provider) => {
          isSpeakingRef.current = true;
          setIsPreparingVoice(false);
          setIsSpeaking(true);
          setIsSpeechPaused(false);
          setActiveVoiceProvider(provider);
          setAutoplayBlocked(false);
        },
        onEnd: () => {
          isSpeakingRef.current = false;
          setIsPreparingVoice(false);
          setIsSpeaking(false);
          setIsSpeechPaused(false);
          if (
            allowAutoListen &&
            autoListenRef.current &&
            !isPausedRef.current &&
            !isListeningRef.current &&
            !assistantLoadingRef.current &&
            getSpeechRecognitionConstructor()
          ) {
            setTimeout(() => {
              if (
                !isSpeakingRef.current &&
                !isListeningRef.current &&
                !isPausedRef.current &&
                !assistantLoadingRef.current
              ) {
                void startVoiceFnRef.current();
              }
            }, 350);
          }
        },
        onNotice: (msg) => {
          setVoiceNotice(msg);
        },
        onNoVoiceAvailable: (lang) => {
          const langLabel = lang ?? targetLanguage;
          setVoiceNotice(
            `No supported ${langLabel} voice is available on this device. You can continue the conversation in text below.`
          );
        },
        onError: () => {
          isSpeakingRef.current = false;
          setIsPreparingVoice(false);
          setIsSpeaking(false);
          setIsSpeechPaused(false);
        },
        onAutoplayBlocked: () => {
          isSpeakingRef.current = false;
          setIsPreparingVoice(false);
          setIsSpeaking(false);
          setIsSpeechPaused(false);
          setAutoplayBlocked(true);
        },
      },
      { language: targetLanguage }
    );
  }

  function startConversationInLanguage(chosenLang: SupportedLanguage) {
    unlockAudioPlayback();
    handleStopAISpeech();
    stopVoiceTurn(false);
    setIsPaused(false);
    isPausedRef.current = false;
    setErrorMsg(null);
    setVoiceHint(null);
    setFormValidationError(null);
    onLanguageChange(chosenLang);

    const meta =
      SUPPORTED_LANGUAGES.find((l) => l.value === chosenLang) ??
      SUPPORTED_LANGUAGES[0];
    const greeting = LOCALIZED_ASSISTANT_PROMPTS[chosenLang].greeting;

    setConversationStarted(true);
    setPendingField("complaint");
    setAskedLandmark(false);
    setComplaintFollowupCount(0);
    setReadyForReviewState(false);
    setMessages([
      {
        id: createMsgId("greeting"),
        role: "assistant",
        text: greeting,
        fieldHint: "complaint",
      },
    ]);

    speakAssistantMessage(greeting, meta.locale, true, chosenLang);
  }

  function handleLanguageSwitch(newLang: SupportedLanguage) {
    unlockAudioPlayback();
    if (!conversationStarted) {
      startConversationInLanguage(newLang);
      return;
    }

    handleStopAISpeech();
    stopVoiceTurn(false);
    setErrorMsg(null);
    setVoiceHint(null);
    onLanguageChange(newLang);

    const meta =
      SUPPORTED_LANGUAGES.find((l) => l.value === newLang) ??
      SUPPORTED_LANGUAGES[0];

    const hasUserTurns = messages.some((m) => m.role === "user");
    if (!hasUserTurns) {
      const greeting = LOCALIZED_ASSISTANT_PROMPTS[newLang].greeting;
      setMessages([
        {
          id: createMsgId("greeting"),
          role: "assistant",
          text: greeting,
          fieldHint: "complaint",
        },
      ]);
      speakAssistantMessage(greeting, meta.locale, true, newLang);
    } else {
      const lastAi = [...messages]
        .reverse()
        .find((m) => m.role === "assistant");
      if (lastAi) {
        speakAssistantMessage(lastAi.text, meta.locale, false, newLang);
      }
    }
  }

  function handleResetConversation() {
    unlockAudioPlayback();
    handleStopAISpeech();
    stopVoiceTurn(false);
    setIsPaused(false);
    isPausedRef.current = false;
    setErrorMsg(null);
    setVoiceHint(null);
    setFormValidationError(null);
    setRecentlyUpdatedFields([]);
    setManualInput("");
    setInterimText("");
    setHasCategorySelected(false);
    setPendingField("complaint");
    setAskedLandmark(false);
    setComplaintFollowupCount(0);
    setReadyForReviewState(false);
    onTitleChange("");
    onDescriptionChange("");
    onOriginalTextChange("");
    onDurationChange("");
    onSeverityChange("");
    onAdditionalDetailsChange("");
    onLocationChange({
      state: "",
      district: "",
      city: "",
      locality: "",
      street: "",
      landmark: "",
    });
    const greeting = LOCALIZED_ASSISTANT_PROMPTS[language].greeting;
    setMessages([
      {
        id: createMsgId("greeting"),
        role: "assistant",
        text: greeting,
        fieldHint: "complaint",
      },
    ]);
    speakAssistantMessage(greeting, selectedLangMeta.locale, true);
  }

  function handleTogglePause() {
    if (isPaused) {
      setIsPaused(false);
      isPausedRef.current = false;
      setVoiceHint(null);
      if (isSpeechPaused && resumeSpeaking()) {
        setIsSpeechPaused(false);
        isSpeakingRef.current = true;
        setIsSpeaking(true);
      } else if (autoListenRef.current && getSpeechRecognitionConstructor()) {
        void startVoiceTurn();
      }
    } else {
      setIsPaused(true);
      isPausedRef.current = true;
      if (isSpeaking && pauseSpeaking()) {
        setIsSpeechPaused(true);
      } else {
        handleStopAISpeech();
      }
      stopVoiceTurn(false);
      setVoiceHint("Conversation paused. Tap Resume whenever you're ready.");
    }
  }

  async function sendTurnToAssistant(userUtterance: string) {
    const trimmed = userUtterance.trim();
    if (!trimmed || assistantLoadingRef.current) return;

    assistantLoadingRef.current = true;
    setAssistantLoading(true);
    setIsPaused(false);
    isPausedRef.current = false;

    const snapshot = latestStateRef.current;
    const langMeta =
      SUPPORTED_LANGUAGES.find((l) => l.value === snapshot.language) ??
      SUPPORTED_LANGUAGES[0];

    const userMsg: AssistantChatMessage = {
      id: createMsgId("user"),
      role: "user",
      text: trimmed,
    };

    const nextHistory = [...snapshot.messages, userMsg];
    setMessages(nextHistory);
    setManualInput("");
    setErrorMsg(null);
    setVoiceHint(null);
    setFormValidationError(null);

    const currentDraft = buildDraftFromFormState({
      title: snapshot.title,
      description: snapshot.description,
      category: snapshot.category,
      hasCategorySelected: snapshot.hasCategorySelected,
      originalText: snapshot.originalText,
      duration: snapshot.duration,
      severity: snapshot.severity,
      additionalDetails: snapshot.additionalDetails,
      location: snapshot.location,
    });

    try {
      const res = await fetch("/api/ai/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: snapshot.language,
          userMessage: trimmed,
          conversationHistory: snapshot.messages.map((m) => ({
            role: m.role,
            text: m.text,
          })),
          currentDraft,
          pendingField: snapshot.pendingField,
          askedLandmark: snapshot.askedLandmark,
          complaintFollowupCount: snapshot.complaintFollowupCount,
          readyForReview: snapshot.readyForReviewState,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detailSuffix =
          typeof payload.detail === "string" && payload.detail
            ? ` (${payload.detail})`
            : "";
        setErrorMsg(
          (payload.error ||
            "VoiceHelp AI could not process that response. You can retry or fill the form fields manually.") +
            detailSuffix
        );
        return;
      }

      const data = payload.data as AssistantTurnResponse;

      onTitleChange(data.updatedDraft.title);
      onDescriptionChange(data.updatedDraft.description);
      onOriginalTextChange(data.updatedDraft.original_text);
      onDurationChange(data.updatedDraft.duration ?? "");
      onSeverityChange(data.updatedDraft.severity ?? "");
      onAdditionalDetailsChange(data.updatedDraft.additional_details ?? "");
      if (data.updatedDraft.category) {
        onCategoryChange(data.updatedDraft.category);
        setHasCategorySelected(true);
      }
      onLocationChange({
        state: data.updatedDraft.location.state,
        district: data.updatedDraft.location.district,
        city: data.updatedDraft.location.city,
        locality: data.updatedDraft.location.locality,
        street: data.updatedDraft.location.street,
        landmark: data.updatedDraft.location.landmark,
      });

      setRecentlyUpdatedFields(data.updatedFields);
      setPendingField(data.nextField);
      setAskedLandmark(data.askedLandmark);
      setComplaintFollowupCount(data.complaintFollowupCount);
      setReadyForReviewState(data.readyForReview);

      const aiMsg: AssistantChatMessage = {
        id: createMsgId("assistant"),
        role: "assistant",
        text: data.assistantReply,
        fieldHint: data.readyForReview ? "ready" : data.nextField,
      };
      setMessages((prev) => [...prev, aiMsg]);

      // If citizen confirmed submission by voice during review, trigger explicit DB submit
      if (data.readyForReview && data.confirmationAction === "submit") {
        await onDirectSubmit();
        return;
      }

      // Auto-listen stays active even during final confirmation so user can answer by voice ("Yes, submit" / "Edit ...")
      speakAssistantMessage(
        data.assistantReply,
        langMeta.locale,
        true,
        snapshot.language
      );
    } catch {
      setErrorMsg(
        "Network error reaching VoiceHelp assistant. Please try again or edit the form fields directly."
      );
    } finally {
      assistantLoadingRef.current = false;
      setAssistantLoading(false);
    }
  }

  async function startVoiceTurn() {
    if (assistantLoadingRef.current || isListeningRef.current) return;

    // Stop AI voice before opening mic so they never talk over each other
    handleStopAISpeech();
    setIsPaused(false);
    isPausedRef.current = false;
    setAutoplayBlocked(false);
    setErrorMsg(null);
    setVoiceHint(null);
    setInterimText("");
    transcriptBufferRef.current = "";

    const SpeechRecognitionCtor = getSpeechRecognitionConstructor();
    if (!SpeechRecognitionCtor) {
      setErrorMsg(
        "Browser speech recognition is unavailable here (use Chrome or Edge), or type your response in the text box below."
      );
      return;
    }

    const micPerm = await ensureMicrophonePermission();
    if (!micPerm.granted) {
      setErrorMsg(micPerm.errorMessage);
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = selectedLangMeta.locale;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        isListeningRef.current = true;
        setIsListening(true);
      };

      recognition.onresult = (event) => {
        let finalChunk = "";
        let interimChunk = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const chunk = res[0]?.transcript ?? "";
          if (res.isFinal) {
            finalChunk += chunk + " ";
          } else {
            interimChunk += chunk;
          }
        }

        if (finalChunk.trim()) {
          transcriptBufferRef.current = transcriptBufferRef.current
            ? `${transcriptBufferRef.current} ${finalChunk.trim()}`
            : finalChunk.trim();
        }
        setInterimText(interimChunk.trim() || transcriptBufferRef.current);
      };

      recognition.onerror = (event) => {
        if (event.error === "aborted" && !isListeningRef.current) {
          return;
        }
        isListeningRef.current = false;
        setIsListening(false);
        setInterimText("");
        if (event.error === "no-speech") {
          setVoiceHint(mapSpeechErrorMessage("no-speech"));
        } else {
          setErrorMsg(mapSpeechErrorMessage(event.error));
        }
      };

      recognition.onend = () => {
        const captured = transcriptBufferRef.current.trim();
        const shouldSend = isListeningRef.current && captured.length > 0;
        isListeningRef.current = false;
        setIsListening(false);
        setInterimText("");
        transcriptBufferRef.current = "";

        if (shouldSend) {
          void sendTurnToAssistant(captured);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      isListeningRef.current = false;
      setIsListening(false);
      setErrorMsg(
        "Failed to start voice recognition. Please type your response manually below."
      );
    }
  }

  useEffect(() => {
    startVoiceFnRef.current = startVoiceTurn;
  });

  function handleRepeatCurrentQuestion() {
    unlockAudioPlayback();
    const lastAi = [...messages].reverse().find((m) => m.role === "assistant");
    if (!lastAi) return;
    stopVoiceTurn(false);
    setIsPaused(false);
    isPausedRef.current = false;
    speakAssistantMessage(lastAi.text, selectedLangMeta.locale, true, language);
  }

  function handleManualSend(e: React.FormEvent) {
    e.preventDefault();
    if (!manualInput.trim()) return;
    unlockAudioPlayback();
    handleStopAISpeech();
    void sendTurnToAssistant(manualInput);
  }

  function handleChoiceEdit() {
    unlockAudioPlayback();
    handleStopAISpeech();
    stopVoiceTurn(false);
    const promptText = LOCALIZED_ASSISTANT_PROMPTS[language].editPrompt;
    setMessages((prev) => [
      ...prev,
      {
        id: createMsgId("assistant"),
        role: "assistant",
        text: promptText,
        fieldHint: "ready",
      },
    ]);
    speakAssistantMessage(promptText, selectedLangMeta.locale, true, language);
    manualInputRef.current?.focus();
  }

  function handleChoiceAddDetails() {
    unlockAudioPlayback();
    handleStopAISpeech();
    stopVoiceTurn(false);
    const promptText = LOCALIZED_ASSISTANT_PROMPTS[language].addDetailsPrompt;
    setMessages((prev) => [
      ...prev,
      {
        id: createMsgId("assistant"),
        role: "assistant",
        text: promptText,
        fieldHint: "complaint",
      },
    ]);
    speakAssistantMessage(promptText, selectedLangMeta.locale, true, language);
    manualInputRef.current?.focus();
  }

  function handleValidateAndReview(e: React.FormEvent) {
    e.preventDefault();
    setFormValidationError(null);

    const validationError = validateComplaintDraftForReview({
      title,
      description,
      location,
    });
    if (validationError) {
      setFormValidationError(validationError);
      return;
    }

    if (!originalText.trim()) {
      onOriginalTextChange(description.trim());
    }

    handleStopAISpeech();
    stopVoiceTurn(false);
    onProceedToReview();
  }

  const { filledCount, totalCount, allRequiredReady } = getFormSyncProgress({
    title,
    description,
    hasCategory: hasCategorySelected,
    location,
  });

  const activeStageKey = pendingField ?? "ready";
  const activeStageIndex = CONVERSATION_STAGES.findIndex(
    (s) => s.key === activeStageKey
  );
  const isHighlighted = (field: string) => recentlyUpdatedFields.includes(field);
  const confirmCopy = CONFIRMATION_UI_COPY[language];
  const currentDraftForSummary = buildDraftFromFormState({
    title,
    description,
    category,
    hasCategorySelected,
    originalText,
    duration,
    severity,
    additionalDetails,
    location,
  });

  const samplePhrase =
    language === "Tamil"
      ? "எங்கள் பகுதியில் நான்கு நாட்களாக குப்பை அள்ளப்படாமல் உள்ளது."
      : selectedLangMeta.sampleComplaint;

  // Step 0: Friendly Language Selection before starting voice conversation
  if (!conversationStarted) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 sm:p-10 space-y-6">
        <div className="max-w-2xl mx-auto text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center mx-auto shadow-md shadow-blue-600/20">
            <PhoneCall className="w-7 h-7" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Speak Naturally with VoiceHelp
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Choose your preferred language below. VoiceHelp will greet you
            aloud right away, listen patiently to your issue, and fill out your
            complaint automatically.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 max-w-4xl mx-auto">
          {SUPPORTED_LANGUAGES.map((lang) => (
            <button
              key={lang.value}
              type="button"
              onClick={() => startConversationInLanguage(lang.value)}
              className="group text-left rounded-2xl border-2 border-slate-200 bg-white hover:border-blue-600 hover:bg-blue-50/70 p-5 transition shadow-2xs hover:shadow-md cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xl font-extrabold text-slate-900 group-hover:text-blue-700">
                  {lang.nativeLabel}
                </span>
                <span className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center transition">
                  <Mic className="w-4 h-4" />
                </span>
              </div>
              <p className="text-sm font-semibold text-slate-700">
                {lang.label}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Tap to start speaking ({lang.locale})
              </p>
            </button>
          ))}
        </div>

        <div className="max-w-2xl mx-auto rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-600 text-center">
          No microphone? No problem — you can also type in any of the 4
          languages once the conversation starts, or switch to the Classic Form
          above.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Language & Voice Call Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <PhoneCall className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                VoiceHelp Conversational Assistant
              </h2>
              <p className="text-xs text-slate-500">
                Speaking in {selectedLangMeta.nativeLabel} (
                {selectedLangMeta.label}) &bull; Explain your issue naturally in
                your own words
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const next = !voiceOutputEnabled;
                setVoiceOutputEnabled(next);
                if (!next) {
                  handleStopAISpeech();
                }
              }}
              disabled={ttsSupported === false}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                voiceOutputEnabled
                  ? "bg-blue-50 text-blue-700 border-blue-200"
                  : "bg-slate-100 text-slate-600 border-slate-200"
              }`}
            >
              {voiceOutputEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  AI Voice: On
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5" />
                  AI Voice: Muted
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleTogglePause}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                isPaused
                  ? "bg-amber-50 text-amber-800 border-amber-300"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Resume
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  Pause
                </>
              )}
            </button>

            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoListenEnabled}
                onChange={(e) => setAutoListenEnabled(e.target.checked)}
                className="accent-blue-600"
              />
              Auto-listen
            </label>

            <button
              type="button"
              onClick={handleResetConversation}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restart
            </button>
          </div>
        </div>

        {/* Language Switcher */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {SUPPORTED_LANGUAGES.map((lang) => {
            const active = lang.value === language;
            return (
              <button
                key={lang.value}
                type="button"
                onClick={() => handleLanguageSwitch(lang.value)}
                className={`text-left rounded-xl border-2 px-3.5 py-2 transition cursor-pointer ${
                  active
                    ? "border-blue-600 bg-blue-50/90"
                    : "border-slate-200 bg-white hover:border-blue-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">
                    {lang.nativeLabel}
                  </span>
                  {active && (
                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  {lang.label} &bull; {lang.locale}
                </p>
              </button>
            );
          })}
        </div>

        {/* Conversation Progress Indicator */}
        <div className="pt-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1.5">
            <span>Conversation Progress</span>
            <span>
              {allRequiredReady
                ? "All required details collected"
                : `${filledCount}/${totalCount} details captured`}
            </span>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
            {CONVERSATION_STAGES.map((stage, idx) => {
              const isStageDone =
                stage.key === "complaint"
                  ? hasCategorySelected &&
                    title.trim().length >= 3 &&
                    description.trim().length >= 10
                  : stage.key === "ready"
                  ? readyForReviewState
                  : stage.key === "landmark"
                  ? Boolean(location.landmark?.trim()) || askedLandmark
                  : location[stage.key].trim().length >= 2;
              const current = activeStageIndex === idx && !allRequiredReady;
              return (
                <div
                  key={stage.key}
                  className={`rounded-lg px-2 py-1 text-center text-[11px] font-semibold border transition ${
                    current
                      ? "bg-blue-600 text-white border-blue-600"
                      : isStageDone
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-slate-50 text-slate-400 border-slate-200"
                  }`}
                >
                  {stage.label}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Browser Voice Fallback Notices (only shown if neither browser TTS nor HTMLAudio playback is available) */}
      {ttsSupported === false && !audioSupported && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-xs sm:text-sm text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Audio playback is not supported in this browser. All AI responses
            are displayed clearly in text below.
          </span>
        </div>
      )}

      {voiceNotice && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex items-start justify-between gap-2.5 text-xs sm:text-sm text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{voiceNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setVoiceNotice(null)}
            className="text-xs font-semibold text-amber-800 hover:underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split Interface: Conversation Focus (Left) + Live Form Preview (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Conversational Assistant */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
          {/* Live Call Status Header */}
          <div className="px-5 py-3.5 bg-gradient-to-r from-blue-600 to-blue-700 text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center transition ${
                  isSpeaking || isPreparingVoice
                    ? "bg-white text-blue-600 animate-pulse"
                    : isListening
                    ? "bg-rose-500 text-white animate-pulse"
                    : isPaused
                    ? "bg-amber-400 text-slate-900"
                    : "bg-white/15 text-white"
                }`}
              >
                {isListening ? (
                  <Mic className="w-4 h-4" />
                ) : isPaused ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Bot className="w-5 h-5" />
                )}
              </div>
              <div>
                <p className="text-sm font-bold">VoiceHelp Live Assistant</p>
                <p className="text-[11px] text-blue-100">
                  {isPreparingVoice
                    ? `Preparing ${selectedLangMeta.label} voice...`
                    : isSpeechPaused
                    ? "AI voice paused"
                    : isSpeaking
                    ? `Speaking in ${selectedLangMeta.nativeLabel}...`
                    : isListening
                    ? `Listening in ${selectedLangMeta.label}...`
                    : assistantLoading
                    ? "Thinking & updating details..."
                    : isPaused
                    ? "Paused"
                    : `Connected (${selectedLangMeta.nativeLabel}${
                        activeVoiceProvider === "browser"
                          ? " • Browser Voice"
                          : activeVoiceProvider === "secondary"
                          ? " • Neural Voice"
                          : activeVoiceProvider === "gemini"
                          ? " • Gemini Voice"
                          : browserVoiceAvailable
                          ? " • Browser Voice"
                          : ""
                      })`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isSpeaking && (
                <button
                  type="button"
                  onClick={handlePauseOrResumeSpeech}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition cursor-pointer"
                >
                  {isSpeechPaused ? (
                    <>
                      <Play className="w-3 h-3" />
                      Resume Speech
                    </>
                  ) : (
                    <>
                      <Pause className="w-3 h-3" />
                      Pause Speech
                    </>
                  )}
                </button>
              )}

              {(isSpeaking || isPreparingVoice || isSpeechPaused) && (
                <button
                  type="button"
                  onClick={handleStopAISpeech}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold transition cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" />
                  Stop Speech
                </button>
              )}

              <button
                type="button"
                onClick={handleRepeatCurrentQuestion}
                disabled={assistantLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              >
                <Repeat className="w-3.5 h-3.5" />
                Repeat
              </button>
            </div>
          </div>

          {autoplayBlocked && (
            <div className="px-5 py-3 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-blue-900">
                Please enable audio to hear the assistant.
              </span>
              <button
                type="button"
                onClick={handleEnableBlockedAudio}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Enable Audio
              </button>
            </div>
          )}

          {/* Conversation Transcript */}
          <div
            ref={chatScrollRef}
            className="p-5 space-y-4 bg-slate-50/70 h-[380px] overflow-y-auto"
          >
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-2.5 ${
                    isUser ? "justify-end" : "justify-start"
                  }`}
                >
                  {!isUser && (
                    <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-2xs ${
                      isUser
                        ? "bg-blue-600 text-white rounded-tr-sm"
                        : "bg-white text-slate-800 border border-slate-200 rounded-tl-sm"
                    }`}
                  >
                    <p className="whitespace-pre-line">{msg.text}</p>
                    {!isUser && (
                      <div className="mt-2 flex items-center justify-between gap-3 pt-1.5 border-t border-slate-100">
                        <span className="text-[11px] font-medium text-slate-400">
                          VoiceHelp
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            unlockAudioPlayback();
                            speakAssistantMessage(
                              msg.text,
                              selectedLangMeta.locale,
                              false,
                              language
                            );
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          <Volume2 className="w-3 h-3" />
                          Listen again
                        </button>
                      </div>
                    )}
                  </div>

                  {isUser && (
                    <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                      <User className="w-4 h-4" />
                    </div>
                  )}
                </div>
              );
            })}

            {isListening && (
              <div className="flex items-start gap-2.5 justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-tr-sm px-4 py-2.5 text-sm bg-blue-50 text-blue-900 border border-blue-200 italic">
                  {interimText || `Listening in ${selectedLangMeta.label}...`}
                </div>
                <div className="w-8 h-8 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 animate-pulse">
                  <Mic className="w-4 h-4" />
                </div>
              </div>
            )}

            {assistantLoading && (
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-sm px-4 py-3 text-sm text-slate-500 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  Listening &amp; thinking...
                </div>
              </div>
            )}
          </div>

          {/* Explicit Final Confirmation Choices (shown once all required info is ready) */}
          {(readyForReviewState || allRequiredReady) && (
            <div className="px-5 py-4 bg-emerald-50/70 border-t border-emerald-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                  {confirmCopy.summaryHeader}
                </p>
                <span className="text-[11px] font-medium text-emerald-700">
                  Confirm by voice or click below
                </span>
              </div>
              <p className="text-xs text-slate-700">
                {buildReadableComplaintSummary(currentDraftForSummary)}
              </p>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 flex items-start gap-2 text-xs text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={submitting || assistantLoading}
                  onClick={() => void onDirectSubmit()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      {confirmCopy.submitBtn}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={submitting || assistantLoading}
                  onClick={handleChoiceEdit}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  {confirmCopy.editBtn}
                </button>

                <button
                  type="button"
                  disabled={submitting || assistantLoading}
                  onClick={handleChoiceAddDetails}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  {confirmCopy.addDetailsBtn}
                </button>
              </div>
            </div>
          )}

          {/* Voice Dock & Manual Text Fallback */}
          <div className="p-5 bg-white border-t border-slate-200 space-y-3.5">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex items-start gap-2 text-xs sm:text-sm text-rose-800"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {!errorMsg && voiceHint && (
              <div className="rounded-xl bg-slate-100 border border-slate-200 px-3.5 py-2 text-xs text-slate-700">
                {voiceHint}
              </div>
            )}

            {speechRecSupported === false && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                Browser speech recognition is unavailable here (try Chrome or
                Edge). You can still converse naturally using the text box
                below.
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={
                    isListening
                      ? () => stopVoiceTurn(true)
                      : () => {
                          unlockAudioPlayback();
                          void startVoiceTurn();
                        }
                  }
                  disabled={
                    assistantLoading ||
                    submitting ||
                    speechRecSupported === false
                  }
                  className={`inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl font-semibold text-sm sm:text-base shadow-sm transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    isListening
                      ? "bg-rose-600 hover:bg-rose-700 text-white ring-4 ring-rose-100 animate-pulse"
                      : "bg-blue-600 hover:bg-blue-700 text-white"
                  }`}
                >
                  {isListening ? (
                    <>
                      <Square className="w-4 h-4 fill-current" />
                      Stop &amp; Send
                    </>
                  ) : (
                    <>
                      <Mic className="w-5 h-5" />
                      Tap to Speak ({selectedLangMeta.nativeLabel})
                    </>
                  )}
                </button>

                {isListening && (
                  <button
                    type="button"
                    onClick={() => stopVoiceTurn(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                  >
                    <MicOff className="w-4 h-4" />
                    Cancel
                  </button>
                )}
              </div>

              {!messages.some((m) => m.role === "user") && (
                <button
                  type="button"
                  disabled={assistantLoading}
                  onClick={() => {
                    unlockAudioPlayback();
                    void sendTurnToAssistant(samplePhrase);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold hover:bg-blue-100 transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Try Sample {selectedLangMeta.label}
                </button>
              )}
            </div>

            <form onSubmit={handleManualSend} className="flex gap-2">
              <input
                ref={manualInputRef}
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                disabled={assistantLoading || submitting}
                placeholder={`Type your reply in ${selectedLangMeta.label} anytime...`}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
              />
              <button
                type="submit"
                disabled={assistantLoading || submitting || !manualInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition disabled:opacity-40 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                Send
              </button>
            </form>
          </div>
        </div>

        {/* Right: Auto-Populated Editable Complaint Preview */}
        <form
          onSubmit={handleValidateAndReview}
          className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Live Complaint Preview
              </h3>
              <p className="text-xs text-slate-500">
                Auto-filled as we talk. You can edit any field anytime.
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                allRequiredReady
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-blue-50 text-blue-700 border border-blue-200"
              }`}
            >
              {filledCount}/{totalCount} Ready
            </span>
          </div>

          {formValidationError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex items-start gap-2 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{formValidationError}</span>
            </div>
          )}

          {(duration || severity) && (
            <div className="flex flex-wrap gap-2">
              {duration && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 text-xs font-medium">
                  Duration: {duration}
                </span>
              )}
              {severity && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-medium">
                  Severity: {severity}
                </span>
              )}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Complaint Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => onTitleChange(e.target.value)}
                placeholder="Auto-fills from your complaint"
                className={`w-full px-3 py-2 rounded-lg border text-sm text-slate-900 outline-none focus:border-blue-600 ${
                  isHighlighted("title")
                    ? "border-emerald-400 bg-emerald-50/40"
                    : "border-slate-300"
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Category *
              </label>
              <select
                value={category}
                onChange={(e) => {
                  onCategoryChange(e.target.value as ComplaintCategory);
                  setHasCategorySelected(true);
                }}
                className={`w-full px-3 py-2 rounded-lg border bg-white text-sm text-slate-900 outline-none focus:border-blue-600 ${
                  isHighlighted("category")
                    ? "border-emerald-400 bg-emerald-50/40"
                    : "border-slate-300"
                }`}
              >
                {COMPLAINT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Description *
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => onDescriptionChange(e.target.value)}
                placeholder="Generated automatically from conversation"
                className={`w-full px-3 py-2 rounded-lg border text-sm text-slate-900 outline-none focus:border-blue-600 ${
                  isHighlighted("description")
                    ? "border-emerald-400 bg-emerald-50/40"
                    : "border-slate-300"
                }`}
              />
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-600" />
                Location Details
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                    State *
                  </label>
                  <input
                    type="text"
                    value={location.state}
                    onChange={(e) =>
                      onLocationChange({ ...location, state: e.target.value })
                    }
                    placeholder="State"
                    className={`w-full px-3 py-1.5 rounded-lg border text-sm outline-none focus:border-blue-600 ${
                      isHighlighted("state")
                        ? "border-emerald-400 bg-emerald-50/40"
                        : "border-slate-300"
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                    District *
                  </label>
                  <input
                    type="text"
                    value={location.district}
                    onChange={(e) =>
                      onLocationChange({
                        ...location,
                        district: e.target.value,
                      })
                    }
                    placeholder="District"
                    className={`w-full px-3 py-1.5 rounded-lg border text-sm outline-none focus:border-blue-600 ${
                      isHighlighted("district")
                        ? "border-emerald-400 bg-emerald-50/40"
                        : "border-slate-300"
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                    City / Town *
                  </label>
                  <input
                    type="text"
                    value={location.city}
                    onChange={(e) =>
                      onLocationChange({ ...location, city: e.target.value })
                    }
                    placeholder="City or Town"
                    className={`w-full px-3 py-1.5 rounded-lg border text-sm outline-none focus:border-blue-600 ${
                      isHighlighted("city")
                        ? "border-emerald-400 bg-emerald-50/40"
                        : "border-slate-300"
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                    Area / Locality *
                  </label>
                  <input
                    type="text"
                    value={location.locality}
                    onChange={(e) =>
                      onLocationChange({
                        ...location,
                        locality: e.target.value,
                      })
                    }
                    placeholder="Area / Locality"
                    className={`w-full px-3 py-1.5 rounded-lg border text-sm outline-none focus:border-blue-600 ${
                      isHighlighted("locality")
                        ? "border-emerald-400 bg-emerald-50/40"
                        : "border-slate-300"
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                    Street *
                  </label>
                  <input
                    type="text"
                    value={location.street}
                    onChange={(e) =>
                      onLocationChange({ ...location, street: e.target.value })
                    }
                    placeholder="Street Name"
                    className={`w-full px-3 py-1.5 rounded-lg border text-sm outline-none focus:border-blue-600 ${
                      isHighlighted("street")
                        ? "border-emerald-400 bg-emerald-50/40"
                        : "border-slate-300"
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                    Landmark (Optional)
                  </label>
                  <input
                    type="text"
                    value={location.landmark ?? ""}
                    onChange={(e) =>
                      onLocationChange({
                        ...location,
                        landmark: e.target.value,
                      })
                    }
                    placeholder="Optional landmark"
                    className={`w-full px-3 py-1.5 rounded-lg border text-sm outline-none focus:border-blue-600 ${
                      isHighlighted("landmark")
                        ? "border-emerald-400 bg-emerald-50/40"
                        : "border-slate-300"
                    }`}
                  />
                </div>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className={`w-full py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
              allRequiredReady
                ? "bg-blue-600 text-white hover:bg-blue-700 shadow-sm"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300"
            }`}
          >
            Open Full Review &amp; Submit
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
