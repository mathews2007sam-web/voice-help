"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Edit3,
  FileEdit,
  Loader2,
  MapPin,
  Search,
  Send,
  Sparkles,
} from "lucide-react";
import {
  COMPLAINT_CATEGORIES,
  LOCALIZED_ASSISTANT_PROMPTS,
  SUPPORTED_LANGUAGES,
  type ComplaintCategory,
  type SupportedLanguage,
} from "@/lib/constants";
import { submitComplaintToDatabase } from "@/lib/complaints/submission";
import { speakText, stopSpeaking, unlockAudioPlayback } from "@/lib/speech";
import type { Complaint, LocationDetails } from "@/lib/types";
import { locationSchema } from "@/lib/validators";
import { VoiceInputPanel } from "./VoiceInputPanel";
import { ConversationalAssistant } from "./ConversationalAssistant";
import { CategoryBadge } from "./StatusBadge";

type WizardStep = "voice" | "details" | "review" | "success";
type RegistrationMode = "assistant" | "manual";

export function ComplaintWizard() {
  const [mode, setMode] = useState<RegistrationMode>("assistant");
  const [step, setStep] = useState<WizardStep>("voice");

  // Step 1: Voice / Manual text
  const [language, setLanguage] = useState<SupportedLanguage>("Tamil");
  const [originalText, setOriginalText] = useState("");
  const [duration, setDuration] = useState("");
  const [severity, setSeverity] = useState("");
  const [additionalDetails, setAdditionalDetails] = useState("");

  // AI state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSuggestedCategory, setAiSuggestedCategory] =
    useState<ComplaintCategory | null>(null);
  const [missingInfo, setMissingInfo] = useState<string[]>([]);

  // Step 2: Structured complaint + location (never fabricated!)
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] =
    useState<ComplaintCategory>("Water Supply");
  const [location, setLocation] = useState<LocationDetails>({
    state: "",
    district: "",
    city: "",
    locality: "",
    street: "",
    landmark: "",
  });
  const [formError, setFormError] = useState<string | null>(null);

  // Step 3/4: Submission + duplicate prevention
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  const submitLockRef = useRef(false);
  const [submittedComplaint, setSubmittedComplaint] =
    useState<Complaint | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  async function handleGenerateWithAI() {
    setAiError(null);
    const trimmed = originalText.trim();
    if (trimmed.length < 5) {
      setAiError(
        "Please speak or enter at least a brief description (5+ characters) before asking AI to structure your complaint."
      );
      return;
    }

    setAiLoading(true);
    try {
      const res = await fetch("/api/ai/generate-complaint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          complaintText: trimmed,
          language,
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        setAiError(
          payload.error ||
            "AI generation failed. You can continue using Manual Entry below."
        );
        return;
      }

      const data = payload.data;
      setTitle(data.title);
      setDescription(data.description);
      setCategory(data.category);
      setAiSuggestedCategory(data.category);
      setMissingInfo(Array.isArray(data.missing_information) ? data.missing_information : []);
      setFormError(null);
      setStep("details");
    } catch {
      setAiError(
        "Network error contacting the AI service. You can retry or continue using Manual Entry."
      );
    } finally {
      setAiLoading(false);
    }
  }

  function handleSkipAIAndEnterManually() {
    setAiError(null);
    setAiSuggestedCategory(null);
    setMissingInfo([]);
    if (!description.trim() && originalText.trim()) {
      setDescription(originalText.trim());
    }
    setFormError(null);
    setStep("details");
  }

  function handleProceedToReview(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (title.trim().length < 3) {
      setFormError("Complaint title must be at least 3 characters.");
      return;
    }
    if (description.trim().length < 10) {
      setFormError("Complaint description must be at least 10 characters.");
      return;
    }
    if (originalText.trim().length < 3) {
      setFormError("Original complaint text is missing.");
      return;
    }

    const locCheck = locationSchema.safeParse(location);
    if (!locCheck.success) {
      setFormError(
        locCheck.error.issues[0]?.message ?? "Please complete all required location fields."
      );
      return;
    }

    setSubmitError(null);
    setStep("review");
  }

  async function handleConfirmSubmit() {
    if (submitLockRef.current || submitting) {
      return;
    }

    if (title.trim().length < 3 || description.trim().length < 10) {
      setSubmitError(
        "Please make sure both the complaint title and description are filled before submitting."
      );
      return;
    }

    const locCheck = locationSchema.safeParse(location);
    if (!locCheck.success) {
      setSubmitError(
        locCheck.error.issues[0]?.message ??
          "Please complete all required location fields before submitting."
      );
      return;
    }

    const effectiveOriginal = originalText.trim() || description.trim();
    if (!originalText.trim()) {
      setOriginalText(effectiveOriginal);
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    stopSpeaking();
    unlockAudioPlayback();

    try {
      const result = await submitComplaintToDatabase({
        title,
        description,
        original_text: effectiveOriginal,
        category,
        language,
        location,
        idempotency_key: idempotencyKey,
      });

      if (!result.ok || !result.complaint) {
        setSubmitError(
          result.error || "Failed to submit complaint. Please try again."
        );
        return;
      }

      setSubmittedComplaint(result.complaint);
      setStep("success");

      // Only speak the registration confirmation after Supabase confirms success
      const langMeta =
        SUPPORTED_LANGUAGES.find((l) => l.value === language) ??
        SUPPORTED_LANGUAGES[0];
      speakText(
        LOCALIZED_ASSISTANT_PROMPTS[language].submissionSuccess,
        langMeta.locale,
        undefined,
        { language }
      );
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  }

  function handleResetWizard() {
    stopSpeaking();
    setStep("voice");
    setOriginalText("");
    setDuration("");
    setSeverity("");
    setAdditionalDetails("");
    setTitle("");
    setDescription("");
    setCategory("Water Supply");
    setAiSuggestedCategory(null);
    setMissingInfo([]);
    setLocation({
      state: "",
      district: "",
      city: "",
      locality: "",
      street: "",
      landmark: "",
    });
    setSubmittedComplaint(null);
    setAiError(null);
    setFormError(null);
    setSubmitError(null);
    setIdempotencyKey(
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
  }

  async function handleCopyId() {
    if (!submittedComplaint) return;
    try {
      await navigator.clipboard.writeText(submittedComplaint.tracking_code);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  }

  const stepsMeta = [
    { key: "voice", label: "1. Voice / Text" },
    { key: "details", label: "2. Edit & Location" },
    { key: "review", label: "3. Review & Submit" },
  ];

  return (
    <div className="space-y-6">
      {/* Mode Switcher */}
      {step !== "success" && (
        <div className="flex flex-wrap items-center gap-2 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-2xs w-fit">
          <button
            type="button"
            onClick={() => {
              setMode("assistant");
              if (step === "details") setStep("voice");
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
              mode === "assistant"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <Bot className="w-4 h-4" />
            Conversational Voice Assistant
          </button>
          <button
            type="button"
            onClick={() => setMode("manual")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
              mode === "manual"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <FileEdit className="w-4 h-4" />
            Classic / Manual Form
          </button>
        </div>
      )}

      {/* Progress Stepper (Classic Mode) */}
      {step !== "success" && mode === "manual" && (
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {stepsMeta.map((item, idx) => {
            const currentIdx = stepsMeta.findIndex((s) => s.key === step);
            const active = item.key === step;
            const completed = currentIdx > idx;
            return (
              <div
                key={item.key}
                className={`rounded-xl border px-3 py-2.5 text-center text-xs sm:text-sm font-semibold transition ${
                  active
                    ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                    : completed
                    ? "bg-blue-50 text-blue-700 border-blue-200"
                    : "bg-white text-slate-400 border-slate-200"
                }`}
              >
                {item.label}
              </div>
            );
          })}
        </div>
      )}

      {/* CONVERSATIONAL VOICE ASSISTANT MODE */}
      {mode === "assistant" && step !== "review" && step !== "success" && (
        <ConversationalAssistant
          language={language}
          onLanguageChange={setLanguage}
          title={title}
          onTitleChange={setTitle}
          description={description}
          onDescriptionChange={setDescription}
          category={category}
          onCategoryChange={setCategory}
          originalText={originalText}
          onOriginalTextChange={setOriginalText}
          duration={duration}
          onDurationChange={setDuration}
          severity={severity}
          onSeverityChange={setSeverity}
          additionalDetails={additionalDetails}
          onAdditionalDetailsChange={setAdditionalDetails}
          location={location}
          onLocationChange={setLocation}
          onProceedToReview={() => {
            setSubmitError(null);
            setStep("review");
          }}
          onDirectSubmit={handleConfirmSubmit}
          submitting={submitting}
          submitError={submitError}
        />
      )}

      {/* STEP 1 (CLASSIC MODE): VOICE & AI GENERATION */}
      {mode === "manual" && step === "voice" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          <VoiceInputPanel
            language={language}
            onLanguageChange={setLanguage}
            text={originalText}
            onTextChange={setOriginalText}
          />

          {aiError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-3 text-sm text-rose-800"
            >
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-2">
                <p>{aiError}</p>
                <button
                  type="button"
                  onClick={handleSkipAIAndEnterManually}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-900 underline cursor-pointer"
                >
                  Continue with Manual Complaint Entry &rarr;
                </button>
              </div>
            </div>
          )}

          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={handleSkipAIAndEnterManually}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold text-sm hover:bg-slate-50 transition cursor-pointer"
            >
              <Edit3 className="w-4 h-4" />
              Skip AI &amp; Enter Manually
            </button>

            <button
              type="button"
              onClick={handleGenerateWithAI}
              disabled={aiLoading}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-base hover:bg-blue-700 shadow-sm transition disabled:opacity-60 cursor-pointer"
            >
              {aiLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Analyzing with Gemini AI...
                </>
              ) : (
                <>
                  <Sparkles className="w-5 h-5" />
                  Generate Complaint with AI
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STEP 2 (CLASSIC MODE): EDIT GENERATED COMPLAINT & ENTER LOCATION */}
      {mode === "manual" && step === "details" && (
        <form
          onSubmit={handleProceedToReview}
          className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Edit Complaint Details &amp; Location
              </h2>
              <p className="text-sm text-slate-600">
                Review and refine the generated complaint and provide your exact
                location.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep("voice")}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Voice Input
            </button>
          </div>

          {/* Missing Information Prompt from AI */}
          {missingInfo.length > 0 && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-600" />
                AI noticed missing details (please add if applicable):
              </div>
              <ul className="list-disc list-inside text-sm text-amber-900 space-y-1">
                {missingInfo.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
              <p className="text-xs text-amber-800">
                VoiceHelp never guesses missing facts — feel free to include
                these details in the description below.
              </p>
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 flex items-start gap-2.5 text-sm text-rose-800"
            >
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Original Text Reference */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Original Input ({language})
            </p>
            <p className="text-sm text-slate-800">{originalText}</p>
          </div>

          {/* Structured Complaint Fields */}
          <div className="space-y-4">
            <div>
              <label
                htmlFor="complaint-title"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                Complaint Title <span className="text-rose-600">*</span>
              </label>
              <input
                id="complaint-title"
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Drinking Water Supply Problem"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="complaint-category"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Complaint Category <span className="text-rose-600">*</span>
                </label>
                {aiSuggestedCategory && (
                  <span className="text-xs font-medium text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                    AI Suggested: {aiSuggestedCategory}
                  </span>
                )}
              </div>
              <select
                id="complaint-category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as ComplaintCategory)
                }
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
              >
                {COMPLAINT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="complaint-description"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                Professional Complaint Description{" "}
                <span className="text-rose-600">*</span>
              </label>
              <textarea
                id="complaint-description"
                rows={4}
                required
                minLength={10}
                maxLength={3000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the civic issue clearly..."
                className="w-full px-4 py-3 rounded-xl border border-slate-300 text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none leading-relaxed"
              />
            </div>
          </div>

          {/* Manual Location Details */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-blue-600" />
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Location Details (Manual Entry)
                </h3>
                <p className="text-xs text-slate-500">
                  Enter the exact civic issue location. VoiceHelp does not assume
                  or fabricate your address.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="loc-state"
                  className="block text-sm font-semibold text-slate-700 mb-1"
                >
                  State <span className="text-rose-600">*</span>
                </label>
                <input
                  id="loc-state"
                  type="text"
                  required
                  value={location.state}
                  onChange={(e) =>
                    setLocation((prev) => ({ ...prev, state: e.target.value }))
                  }
                  placeholder="e.g. Tamil Nadu"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="loc-district"
                  className="block text-sm font-semibold text-slate-700 mb-1"
                >
                  District <span className="text-rose-600">*</span>
                </label>
                <input
                  id="loc-district"
                  type="text"
                  required
                  value={location.district}
                  onChange={(e) =>
                    setLocation((prev) => ({
                      ...prev,
                      district: e.target.value,
                    }))
                  }
                  placeholder="e.g. Chennai"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="loc-city"
                  className="block text-sm font-semibold text-slate-700 mb-1"
                >
                  City or Town <span className="text-rose-600">*</span>
                </label>
                <input
                  id="loc-city"
                  type="text"
                  required
                  value={location.city}
                  onChange={(e) =>
                    setLocation((prev) => ({ ...prev, city: e.target.value }))
                  }
                  placeholder="e.g. Chennai"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="loc-area"
                  className="block text-sm font-semibold text-slate-700 mb-1"
                >
                  Area / Locality <span className="text-rose-600">*</span>
                </label>
                <input
                  id="loc-area"
                  type="text"
                  required
                  value={location.locality}
                  onChange={(e) =>
                    setLocation((prev) => ({
                      ...prev,
                      locality: e.target.value,
                    }))
                  }
                  placeholder="e.g. Anna Nagar West"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="loc-street"
                  className="block text-sm font-semibold text-slate-700 mb-1"
                >
                  Street <span className="text-rose-600">*</span>
                </label>
                <input
                  id="loc-street"
                  type="text"
                  required
                  value={location.street}
                  onChange={(e) =>
                    setLocation((prev) => ({ ...prev, street: e.target.value }))
                  }
                  placeholder="e.g. 4th Main Road"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="loc-landmark"
                  className="block text-sm font-semibold text-slate-700 mb-1"
                >
                  Landmark (Optional)
                </label>
                <input
                  id="loc-landmark"
                  type="text"
                  value={location.landmark}
                  onChange={(e) =>
                    setLocation((prev) => ({
                      ...prev,
                      landmark: e.target.value,
                    }))
                  }
                  placeholder="e.g. Near Government School"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setStep("voice")}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-base hover:bg-blue-700 shadow-sm cursor-pointer"
            >
              Review Complaint
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}

      {/* STEP 3: REVIEW & SUBMIT */}
      {step === "review" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          <div className="pb-4 border-b border-slate-200">
            <h2 className="text-xl font-bold text-slate-900">
              Review Your Complaint Before Submitting
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Verify all details below. Click &ldquo;Edit Complaint&rdquo; to
              make changes or &ldquo;Confirm and Submit&rdquo; to register it.
            </p>
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-2.5 text-sm text-rose-800"
            >
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50">
            <div className="p-4 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="text-sm font-semibold text-slate-600">
                Complaint Title
              </dt>
              <dd className="mt-1 sm:mt-0 sm:col-span-2 text-base font-bold text-slate-900">
                {title}
              </dd>
            </div>

            <div className="p-4 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="text-sm font-semibold text-slate-600">Category</dt>
              <dd className="mt-1 sm:mt-0 sm:col-span-2">
                <CategoryBadge category={category} />
              </dd>
            </div>

            <div className="p-4 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="text-sm font-semibold text-slate-600">Language</dt>
              <dd className="mt-1 sm:mt-0 sm:col-span-2 text-sm font-medium text-slate-900">
                {language}
              </dd>
            </div>

            <div className="p-4 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="text-sm font-semibold text-slate-600">
                Description
              </dt>
              <dd className="mt-1 sm:mt-0 sm:col-span-2 text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                {description}
              </dd>
            </div>

            <div className="p-4 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="text-sm font-semibold text-slate-600">
                Original Input
              </dt>
              <dd className="mt-1 sm:mt-0 sm:col-span-2 text-sm text-slate-600">
                {originalText}
              </dd>
            </div>

            <div className="p-4 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="text-sm font-semibold text-slate-600">Location</dt>
              <dd className="mt-1 sm:mt-0 sm:col-span-2 text-sm text-slate-800 space-y-0.5">
                <p>
                  {location.street}, {location.locality}
                </p>
                <p>
                  {location.city}, {location.district}, {location.state}
                </p>
                {location.landmark && (
                  <p className="text-slate-500">
                    Landmark: {location.landmark}
                  </p>
                )}
              </dd>
            </div>

            <div className="p-4 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="text-sm font-semibold text-slate-600">
                Submission Date
              </dt>
              <dd className="mt-1 sm:mt-0 sm:col-span-2 text-sm text-slate-800">
                {new Date().toLocaleDateString("en-IN", { dateStyle: "long" })}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                setStep(mode === "assistant" ? "voice" : "details")
              }
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold text-sm hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <Edit3 className="w-4 h-4" />
              Edit Complaint
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmSubmit}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-base hover:bg-blue-700 shadow-sm disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Submitting Complaint...
                </>
              ) : (
                <>
                  <Send className="w-5 h-5" />
                  Confirm and Submit
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: CONFIRMATION */}
      {step === "success" && submittedComplaint && (
        <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-8 text-center space-y-6">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-slate-900">
              Complaint Registered Successfully!
            </h2>
            <p className="text-sm font-medium text-emerald-700 max-w-lg mx-auto">
              {LOCALIZED_ASSISTANT_PROMPTS[language].submissionSuccess}
            </p>
            <p className="text-sm text-slate-600 max-w-lg mx-auto">
              Your complaint has been saved in the VoiceHelp database. Use the
              unique Complaint ID below to track status updates.
            </p>
          </div>

          <div className="max-w-md mx-auto rounded-2xl bg-blue-50 border border-blue-200 p-5 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              Unique Complaint ID
            </p>
            <div className="flex items-center justify-center gap-3">
              <span className="text-2xl font-extrabold tracking-wide font-mono text-slate-900">
                {submittedComplaint.tracking_code}
              </span>
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-blue-200 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition cursor-pointer"
              >
                {copiedId ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <p className="text-xs text-slate-500 font-mono">
              Record UUID: {submittedComplaint.id}
            </p>
          </div>

          <div className="max-w-lg mx-auto rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-600">
            <strong>Demonstration Notice:</strong> This complaint is stored in
            the VoiceHelp prototype database for demonstration and simulated
            administrative review. It has not been transmitted to an external
            government department portal.
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href={`/track?id=${encodeURIComponent(submittedComplaint.tracking_code)}`}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700 shadow-sm transition"
            >
              <Search className="w-4 h-4" />
              Track Complaint
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-100 text-slate-800 font-semibold hover:bg-slate-200 transition"
            >
              <ClipboardCheck className="w-4 h-4" />
              Go to Dashboard
            </Link>
            <button
              type="button"
              onClick={handleResetWizard}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 transition cursor-pointer"
            >
              Register Another
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
