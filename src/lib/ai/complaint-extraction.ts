import { Type } from "@google/genai";
import { COMPLAINT_CATEGORIES, type SupportedLanguage } from "@/lib/constants";
import type { AIComplaintResponse, AssistantDraft } from "@/lib/types";
import { aiComplaintResponseSchema } from "@/lib/validators";
import {
  AIServiceError,
  callGeminiJsonWithFallback,
  parseCleanJson,
} from "./client";
import { cleanExtractedValue } from "./location-extraction";

/**
 * Redacts obvious PII (emails, phone numbers) before sending text to external AI API.
 */
export function sanitizeComplaintTextForAI(text: string): string {
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[email redacted]")
    .replace(/(?:\+?\d[\d\s-]{8,}\d)/g, "[phone redacted]")
    .trim();
}

export function buildComplaintPrompt(
  sanitizedText: string,
  language: SupportedLanguage
): string {
  return `You are VoiceHelp, an AI civic complaint structuring assistant.
Your job is to convert a citizen's spoken or typed civic complaint into a clear, respectful, structured civic complaint record.

Citizen's selected language: ${language}
Allowed categories (choose EXACTLY one):
${COMPLAINT_CATEGORIES.map((c, idx) => `${idx + 1}. ${c}`).join("\n")}

Strict rules:
1. Understand the complaint accurately whether written in Tamil, English, Hindi, or Telugu (or mixed script/transliteration).
2. Preserve the EXACT original meaning. Never exaggerate, alter facts, or invent location details, dates, numbers, or causes not stated by the citizen.
3. Generate a concise, clear English complaint "title" (4 to 10 words).
4. Generate a formal, polite, well-structured English "description" suitable for municipal review, faithfully reflecting what the citizen reported.
5. Choose the single best "category" from the allowed list above.
6. Set "language" to "${language}".
7. Check if essential issue details are missing (for example: if the complaint is too vague to understand what is broken, or lacks duration/severity when helpful). Do NOT ask for address/street/state here because location is collected in a dedicated form step. Do NOT invent missing details — instead list concise, helpful questions in "missing_information" (or return [] if the issue itself is already clear).

Example:
Input (Tamil): "எங்கள் தெருவில் நான்கு நாட்களாக குடிநீர் வரவில்லை."
Output:
{
  "title": "Drinking Water Supply Problem",
  "description": "Residents of our street have not received drinking water for the past four days. Kindly investigate the issue and restore the water supply as soon as possible.",
  "category": "Water Supply",
  "language": "Tamil",
  "missing_information": []
}

Citizen complaint text:
"""
${sanitizedText}
"""`;
}

export async function generateStructuredComplaint(
  complaintText: string,
  language: SupportedLanguage
): Promise<AIComplaintResponse> {
  const sanitizedText = sanitizeComplaintTextForAI(complaintText);
  const prompt = buildComplaintPrompt(sanitizedText, language);

  const { rawText } = await callGeminiJsonWithFallback({
    prompt,
    temperature: 0.2,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        description: { type: Type.STRING },
        category: {
          type: Type.STRING,
          enum: [...COMPLAINT_CATEGORIES],
        },
        language: {
          type: Type.STRING,
          enum: ["Tamil", "English", "Hindi", "Telugu"],
        },
        missing_information: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: [
        "title",
        "description",
        "category",
        "language",
        "missing_information",
      ],
    },
  });

  const parsedJson = parseCleanJson(rawText);
  const validated = aiComplaintResponseSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new AIServiceError(
      "AI response failed structure validation. Please retry or use manual complaint entry.",
      502,
      "AI_VALIDATION_FAILED"
    );
  }

  return {
    ...validated.data,
    language,
  };
}

export function mergeComplaintUpdates(params: {
  draft: AssistantDraft;
  extracted: {
    title?: string;
    description?: string;
    category?: AssistantDraft["category"];
    duration?: string;
    severity?: string;
    additional_details?: string;
  };
  userMessage: string;
  isComplaintPhase: boolean;
}): string[] {
  const { draft, extracted, userMessage, isComplaintPhase } = params;
  const updatedFields: string[] = [];

  const newTitle = cleanExtractedValue(extracted.title);
  const newDescription = cleanExtractedValue(extracted.description);
  const newCategory = extracted.category || "";
  const newDuration = cleanExtractedValue(extracted.duration);
  const newSeverity = cleanExtractedValue(extracted.severity);
  const newAdditional = cleanExtractedValue(extracted.additional_details);

  if (newTitle && (isComplaintPhase || newTitle !== draft.title)) {
    if (newTitle !== draft.title) {
      draft.title = newTitle;
      updatedFields.push("title");
    }
  }

  if (
    newDescription &&
    (isComplaintPhase || newDescription !== draft.description)
  ) {
    if (newDescription !== draft.description) {
      draft.description = newDescription;
      updatedFields.push("description");
    }
  }

  if (newCategory && (isComplaintPhase || newCategory !== draft.category)) {
    if (newCategory !== draft.category) {
      draft.category = newCategory;
      updatedFields.push("category");
    }
  }

  if (newDuration && newDuration !== draft.duration) {
    draft.duration = newDuration;
    updatedFields.push("duration");
  }

  if (newSeverity && newSeverity !== draft.severity) {
    draft.severity = newSeverity;
    updatedFields.push("severity");
  }

  if (newAdditional && newAdditional !== draft.additional_details) {
    draft.additional_details = newAdditional;
    updatedFields.push("additional_details");
  }

  if (
    isComplaintPhase ||
    updatedFields.some(
      (f) =>
        f === "title" ||
        f === "description" ||
        f === "duration" ||
        f === "severity" ||
        f === "additional_details"
    )
  ) {
    const trimmedMsg = userMessage.trim();
    if (trimmedMsg && !draft.original_text.includes(trimmedMsg)) {
      draft.original_text = draft.original_text
        ? `${draft.original_text} ${trimmedMsg}`
        : trimmedMsg;
    }
  }

  return updatedFields;
}
