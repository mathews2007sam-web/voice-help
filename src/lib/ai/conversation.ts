import { Type } from "@google/genai";
import {
  COMPLAINT_CATEGORIES,
  LOCALIZED_ASSISTANT_PROMPTS,
  type SupportedLanguage,
} from "@/lib/constants";
import type {
  AssistantConfirmationAction,
  AssistantDraft,
  AssistantPendingField,
  AssistantTurnResponse,
} from "@/lib/types";
import { assistantModelOutputSchema } from "@/lib/validators";
import {
  AIServiceError,
  callGeminiJsonWithFallback,
  parseCleanJson,
} from "./client";
import {
  mergeComplaintUpdates,
  sanitizeComplaintTextForAI,
} from "./complaint-extraction";
import {
  cloneAssistantDraft,
  getNextMissingLocationField,
  hasCoreComplaintDetails,
  isFieldMissing,
} from "./conversation-state";
import { cleanExtractedValue, mergeLocationUpdates } from "./location-extraction";

const CONVERSATION_SYSTEM_INSTRUCTION = `You are VoiceHelp, a warm, patient, empathetic, natural human-like multilingual civic complaint assistant speaking with a citizen over voice.

PERSONALITY & TONE:
- Sound like a kind, attentive human civic assistance representative listening to a neighbor — NEVER like a form-filling bot, survey, or robotic customer support script.
- Use short, natural spoken responses (usually 1-2 sentences at a time, except for the final summary).
- Connect your next question naturally to what the citizen just said.
- Use gentle, varied conversational transitions only when natural (e.g., "Oh, I see.", "I understand.", "Okay, got it.", "Thanks for explaining.", "That sounds inconvenient.", "No problem, take your time.", "Thank you, that helps.") — do NOT repeat the same transition phrase across consecutive turns.
- NEVER say robotic phrases like "Enter your name", "Enter your district", "Select complaint category", or ask multiple unrelated questions at once.
- NEVER pretend to be a government official, NEVER promise a complaint will definitely be resolved, and NEVER give long speeches.

STRICT FACTUALITY & MEMORY:
- Remember everything the citizen already shared. NEVER re-ask for information already provided or confirmed.
- NEVER guess, infer, or fabricate any complaint fact or address detail (never assume state from language, never assume district/state from a city or area name unless the citizen explicitly said it or explicitly confirmed your question).
- If the citizen corrects a previous detail (e.g., "Sorry, I meant West Anna Nagar"), update that field immediately and acknowledge calmly.
- Extract ALL details provided in a single sentence (for example, complaint + duration + locality + city + state) in one step.

LANGUAGE QUALITY:
- Always reply in the selected language using natural everyday conversational phrasing in native script (Tamil script for Tamil, Devanagari for Hindi, Telugu script for Telugu, English for English).
- Never use stiff, literal textbook translations in Tamil, Hindi, or Telugu. Sound like how friendly people actually speak day to day.`;

export function buildAssistantConversationPrompt(params: {
  language: SupportedLanguage;
  userMessage: string;
  conversationHistory: Array<{ role: "user" | "assistant"; text: string }>;
  currentDraft: AssistantDraft;
  pendingField: AssistantPendingField | null;
  askedLandmark: boolean;
  complaintFollowupCount: number;
  readyForReview?: boolean;
}): string {
  const {
    language,
    userMessage,
    conversationHistory,
    currentDraft,
    pendingField,
    askedLandmark,
    complaintFollowupCount,
    readyForReview = false,
  } = params;

  const recentHistory = conversationHistory
    .slice(-14)
    .map((m) => `${m.role === "user" ? "Citizen" : "VoiceHelp AI"}: ${m.text}`)
    .join("\n");

  const missingLocationFields = (
    ["state", "district", "city", "locality", "street"] as const
  ).filter((f) => currentDraft.location[f].trim().length < 2);

  return `Selected conversation language: ${language}

Allowed civic categories (choose EXACTLY one when an issue is known, or null if not yet clear):
${COMPLAINT_CATEGORIES.map((c, idx) => `${idx + 1}. ${c}`).join("\n")}

Current conversation memory & draft:
- title: ${JSON.stringify(currentDraft.title)}
- category: ${JSON.stringify(currentDraft.category || null)}
- description: ${JSON.stringify(currentDraft.description)}
- duration: ${JSON.stringify(currentDraft.duration ?? "")}
- severity: ${JSON.stringify(currentDraft.severity ?? "")}
- additional_details: ${JSON.stringify(currentDraft.additional_details ?? "")}
- state: ${JSON.stringify(currentDraft.location.state)}
- district: ${JSON.stringify(currentDraft.location.district)}
- city: ${JSON.stringify(currentDraft.location.city)}
- locality: ${JSON.stringify(currentDraft.location.locality)}
- street: ${JSON.stringify(currentDraft.location.street)}
- landmark: ${JSON.stringify(currentDraft.location.landmark)}
- previously_asked_field: ${JSON.stringify(pendingField)}
- missing_required_location_fields: ${JSON.stringify(missingLocationFields)}
- landmark_already_asked: ${askedLandmark}
- complaint_followups_already_asked: ${complaintFollowupCount}
- already_in_final_review: ${readyForReview}

Recent conversation:
${recentHistory || "(Start of conversation)"}

Latest Citizen utterance:
"""
${userMessage}
"""

TASK & OUTPUT INSTRUCTIONS:
1. Understand the citizen's complete utterance in ${language} (including colloquial speech, mixed words, or transliteration).
2. Extract ONLY facts explicitly stated or confirmed in the latest utterance:
   - Update "title" (clear 4-10 word English title), "description" (polite, accurate English summary incorporating issue + duration/severity/additional details shared so far without inventing anything), and "category" whenever complaint details are given or refined. If the citizen is ONLY answering a location question without changing issue details, set "title": "", "description": "", "category": null.
   - Extract "duration" (e.g., "4 days", "since last week"), "severity" (e.g., "overflowing onto road", "completely dark"), and "additional_details" (e.g., "nobody has collected it") when mentioned.
   - Extract ONLY explicitly stated/confirmed address parts into "location_updates" normalized to clean standard English spelling (e.g. "தமிழ்நாடு" -> "Tamil Nadu", "சென்னை" -> "Chennai", "अन्ना नगर" -> "Anna Nagar"). NEVER infer state/district/city unless the citizen said it or confirmed it! Leave unmentioned fields as "".
   - If the citizen corrects a previous answer (complaint or location), output the corrected value so it updates memory.
3. Natural follow-up & empathy:
   - Show brief, genuine empathy for their situation without exaggerating.
   - If the issue needs a natural clarifying follow-up (e.g., how long it has been happening, whether it's still unresolved, or what specific problem exists) AND complaint_followups_already_asked < 2 AND (previously_asked_field is null or "complaint") AND missing_required_location_fields still has fields: set "complaint_needs_clarification": true, ask ONE natural follow-up question in "clarification_question" and "assistant_reply", and set "next_requested_field": "complaint".
   - Otherwise set "complaint_needs_clarification": false.
4. Natural location gathering (strictly ONE specific question at a time):
   - Look at what is still missing from missing_required_location_fields (and landmark if !landmark_already_asked and !landmark).
   - Pick the SINGLE most conversational next field to ask based on the flow (for instance, asking locality/area right after the issue, or following locality -> city -> district -> state -> street -> landmark, or state -> district -> city -> locality -> street -> landmark — whichever sounds most natural after what the citizen just said!), and set "next_requested_field" to that field ("locality" | "city" | "district" | "state" | "street" | "landmark").
   - Ask ONLY for that single chosen field in your question — do NOT combine multiple fields like "which area, city, or district?" in one question.
   - If the citizen said no/none/skip/இல்லை/नहीं/లేదు to landmark, set "landmark_skipped": true.
5. Unclear answers:
   - If the citizen's utterance is unintelligible or doesn't answer the question at all, set "answer_unclear": true and gently ask them to repeat in ${language}.
6. Final natural summary & confirmation:
   - If after applying the citizen's latest utterance ALL required details (title, description, category, state, district, city, locality, street) will be present AND (landmark is provided OR landmark_skipped OR landmark_already_asked):
     * Set "next_requested_field": "".
     * In "assistant_reply", speak warmly in ${language}: start naturally ("Alright, I think I have all the details. Let me quickly go through your complaint to make sure everything is correct."), give a concise spoken summary of the issue and full location in ${language}, and end by asking if everything looks correct or if they want to change or add anything.
   - If "already_in_final_review" is true:
     * Detect "confirmation_intent":
       - "submit" if the citizen clearly confirms submitting (e.g., "yes", "submit", "looks good", "correct", "சரி பதிவு செய்யுங்கள்", "हाँ सबमिट करें", "అవును నమోదు చేయండి").
       - "edit" if they ask to edit/change something (and apply any specific correction they stated!).
       - "add_details" if they want to add more details (and capture any details they already spoke!).
       - "none" otherwise.`;
}

function buildMissingFieldsAfterUpdates(
  draft: AssistantDraft,
  askedLandmark: boolean
): AssistantPendingField[] {
  const missing: AssistantPendingField[] = [];
  if (!hasCoreComplaintDetails(draft)) {
    missing.push("complaint");
  }
  for (const field of [
    "state",
    "district",
    "city",
    "locality",
    "street",
  ] as const) {
    if (draft.location[field].trim().length < 2) {
      missing.push(field);
    }
  }
  if (!draft.location.landmark.trim() && !askedLandmark) {
    missing.push("landmark");
  }
  return missing;
}

/**
 * Deterministically merges Gemini extraction onto currentDraft without inventing values,
 * handles complaint follow-ups, unclear answers, corrections, adaptive field order, and final review state.
 */
export function mergeAssistantExtraction(params: {
  language: SupportedLanguage;
  userMessage: string;
  currentDraft: AssistantDraft;
  extracted: ReturnType<typeof assistantModelOutputSchema.parse>;
  pendingField: AssistantPendingField | null;
  askedLandmark: boolean;
  complaintFollowupCount?: number;
  readyForReview?: boolean;
  modelUsed?: string;
}): AssistantTurnResponse {
  const {
    language,
    userMessage,
    currentDraft,
    extracted,
    pendingField,
    askedLandmark,
    complaintFollowupCount = 0,
    readyForReview: wasReadyForReview = false,
    modelUsed,
  } = params;

  const nextDraft = cloneAssistantDraft(currentDraft);

  const isComplaintPhase =
    !hasCoreComplaintDetails(currentDraft) ||
    pendingField === "complaint" ||
    pendingField === null ||
    extracted.confirmation_intent === "add_details";

  const complaintUpdated = mergeComplaintUpdates({
    draft: nextDraft,
    extracted,
    userMessage,
    isComplaintPhase,
  });

  const locationUpdated = mergeLocationUpdates(
    nextDraft.location,
    extracted.location_updates
  );

  const updatedFields = [...complaintUpdated, ...locationUpdated];

  const nextAskedLandmark =
    askedLandmark ||
    pendingField === "landmark" ||
    extracted.landmark_skipped ||
    Boolean(nextDraft.location.landmark.trim());

  const prompts = LOCALIZED_ASSISTANT_PROMPTS[language];
  let nextField: AssistantPendingField | null = null;
  let nextFollowupCount = complaintFollowupCount;

  const hasComplaint = hasCoreComplaintDetails(nextDraft);

  const clarificationLooksLikeLocation =
    /(state|district|city|town|area|locality|street|landmark|மாநிலம்|மாவட்டம்|நகரம்|ஊர்|பகுதி|ஏரியா|தெரு|राज्य|जिला|शहर|इलाका|गली|రాష్ట్రం|జిల్లా|నగరం|ప్రాంతం|వీధి)/i.test(
      extracted.clarification_question || extracted.assistant_reply
    );

  // Allow up to 2 natural complaint follow-up questions before transitioning to location
  const canAskComplaintFollowup =
    complaintFollowupCount < 2 &&
    (pendingField === null || pendingField === "complaint") &&
    extracted.complaint_needs_clarification &&
    !clarificationLooksLikeLocation &&
    !nextDraft.location.state.trim() &&
    !nextDraft.location.locality.trim() &&
    !nextDraft.location.city.trim();

  if (extracted.answer_unclear && updatedFields.length === 0 && pendingField) {
    nextField = pendingField;
  } else if (!hasComplaint || canAskComplaintFollowup) {
    nextField = "complaint";
    if (hasComplaint && canAskComplaintFollowup) {
      nextFollowupCount = complaintFollowupCount + 1;
    }
  } else {
    const requested = extracted.next_requested_field;
    if (
      requested &&
      requested !== "complaint" &&
      isFieldMissing(nextDraft, requested, nextAskedLandmark)
    ) {
      nextField = requested;
    } else {
      nextField = getNextMissingLocationField(nextDraft, nextAskedLandmark);
    }
  }

  // If citizen specifically said "I want to add more details" during review, keep nextField = null (still ready)
  const readyForReview = nextField === null;
  const confirmationAction: AssistantConfirmationAction = readyForReview
    ? extracted.confirmation_intent ?? "none"
    : "none";

  let assistantReply = cleanExtractedValue(extracted.assistant_reply);

  if (extracted.answer_unclear && updatedFields.length === 0) {
    assistantReply = assistantReply || prompts.clarifyRepeat;
  } else if (nextField === "complaint") {
    assistantReply =
      cleanExtractedValue(extracted.clarification_question) ||
      assistantReply ||
      prompts.complaint;
  } else if (nextField === null) {
    if (confirmationAction === "edit") {
      assistantReply = assistantReply || prompts.editPrompt;
    } else if (confirmationAction === "add_details") {
      assistantReply = assistantReply || prompts.addDetailsPrompt;
    } else {
      assistantReply = assistantReply || prompts.readyForReview;
    }
  } else if (!assistantReply) {
    assistantReply = prompts[nextField];
  } else if (
    pendingField === nextField &&
    updatedFields.length === 0 &&
    !wasReadyForReview
  ) {
    // Only fall back if Gemini didn't acknowledge/ask clearly and repeated empty-handed
    assistantReply = assistantReply || prompts[nextField];
  }

  // Avoid unused helper warning while keeping missing-field telemetry easy to inspect
  void buildMissingFieldsAfterUpdates;

  return {
    assistantReply,
    updatedDraft: nextDraft,
    updatedFields,
    nextField,
    askedLandmark: nextAskedLandmark,
    complaintFollowupCount: nextFollowupCount,
    readyForReview,
    confirmationAction,
    ...(modelUsed ? { modelUsed } : {}),
  };
}

export async function runConversationalAssistantTurn(params: {
  language: SupportedLanguage;
  userMessage: string;
  conversationHistory: Array<{ role: "user" | "assistant"; text: string }>;
  currentDraft: AssistantDraft;
  pendingField: AssistantPendingField | null;
  askedLandmark: boolean;
  complaintFollowupCount: number;
  readyForReview?: boolean;
}): Promise<AssistantTurnResponse> {
  const sanitizedMessage = sanitizeComplaintTextForAI(params.userMessage);
  const sanitizedHistory = params.conversationHistory.map((item) => ({
    role: item.role,
    text: sanitizeComplaintTextForAI(item.text),
  }));

  const prompt = buildAssistantConversationPrompt({
    ...params,
    userMessage: sanitizedMessage,
    conversationHistory: sanitizedHistory,
  });

  const { rawText, modelUsed } = await callGeminiJsonWithFallback({
    prompt,
    systemInstruction: CONVERSATION_SYSTEM_INSTRUCTION,
    temperature: 0.45,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        description: { type: Type.STRING },
        category: {
          type: Type.STRING,
          nullable: true,
          enum: [...COMPLAINT_CATEGORIES],
        },
        duration: { type: Type.STRING },
        severity: { type: Type.STRING },
        additional_details: { type: Type.STRING },
        complaint_needs_clarification: { type: Type.BOOLEAN },
        clarification_question: { type: Type.STRING },
        answer_unclear: { type: Type.BOOLEAN },
        next_requested_field: {
          type: Type.STRING,
          nullable: true,
          enum: [
            "complaint",
            "state",
            "district",
            "city",
            "locality",
            "street",
            "landmark",
          ],
        },
        location_updates: {
          type: Type.OBJECT,
          properties: {
            state: { type: Type.STRING },
            district: { type: Type.STRING },
            city: { type: Type.STRING },
            locality: { type: Type.STRING },
            street: { type: Type.STRING },
            landmark: { type: Type.STRING },
          },
          required: [
            "state",
            "district",
            "city",
            "locality",
            "street",
            "landmark",
          ],
        },
        landmark_skipped: { type: Type.BOOLEAN },
        confirmation_intent: {
          type: Type.STRING,
          enum: ["none", "submit", "edit", "add_details"],
        },
        assistant_reply: { type: Type.STRING },
      },
      required: [
        "title",
        "description",
        "category",
        "complaint_needs_clarification",
        "clarification_question",
        "answer_unclear",
        "location_updates",
        "landmark_skipped",
        "confirmation_intent",
        "assistant_reply",
      ],
    },
  });

  const parsedJson = parseCleanJson(rawText);
  const validated = assistantModelOutputSchema.safeParse(parsedJson);
  if (!validated.success) {
    console.error("[VoiceHelp AI Validation Failed]", {
      issues: validated.error.issues,
    });
    throw new AIServiceError(
      "AI assistant returned an unexpected format. Please try again or edit the fields manually.",
      502,
      "AI_VALIDATION_FAILED",
      validated.error.issues[0]?.message
    );
  }

  return mergeAssistantExtraction({
    language: params.language,
    userMessage: sanitizedMessage,
    currentDraft: params.currentDraft,
    extracted: validated.data,
    pendingField: params.pendingField,
    askedLandmark: params.askedLandmark,
    complaintFollowupCount: params.complaintFollowupCount,
    readyForReview: params.readyForReview,
    modelUsed,
  });
}
