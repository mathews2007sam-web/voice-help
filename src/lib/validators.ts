import { z } from "zod";
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  type SupportedLanguage,
} from "./constants";

export const SUPPORTED_LANGUAGE_VALUES = [
  "Tamil",
  "English",
  "Hindi",
  "Telugu",
] as const;

export interface PasswordValidationResult {
  valid: boolean;
  checks: {
    minLength: boolean;
    hasUppercase: boolean;
    hasLowercase: boolean;
    hasNumber: boolean;
  };
  message?: string;
}

export function validatePassword(password: string): PasswordValidationResult {
  const checks = {
    minLength: password.length >= 8,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
  };

  const valid =
    checks.minLength &&
    checks.hasUppercase &&
    checks.hasLowercase &&
    checks.hasNumber;

  let message: string | undefined;
  if (!checks.minLength) {
    message = "Password must be at least 8 characters long.";
  } else if (!checks.hasUppercase) {
    message = "Password must include at least one uppercase letter.";
  } else if (!checks.hasLowercase) {
    message = "Password must include at least one lowercase letter.";
  } else if (!checks.hasNumber) {
    message = "Password must include at least one number.";
  }

  return { valid, checks, message };
}

export const generateComplaintInputSchema = z.object({
  complaintText: z
    .string()
    .trim()
    .min(5, "Please provide at least 5 characters describing the civic issue.")
    .max(2500, "Complaint text cannot exceed 2,500 characters."),
  language: z.enum(SUPPORTED_LANGUAGE_VALUES),
});

export const ttsInputSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Text to speak is required.")
    .max(1500, "Speech text cannot exceed 1,500 characters."),
  language: z.enum(SUPPORTED_LANGUAGE_VALUES),
});

export const aiComplaintResponseSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "AI title is too short.")
    .max(160, "AI title is too long."),
  description: z
    .string()
    .trim()
    .min(10, "AI description is too short.")
    .max(2500, "AI description is too long."),
  category: z.enum(COMPLAINT_CATEGORIES),
  language: z.enum(SUPPORTED_LANGUAGE_VALUES),
  missing_information: z.array(z.string().trim().min(1)).default([]),
});

export const locationSchema = z.object({
  state: z.string().trim().min(2, "State is required (at least 2 characters).").max(100),
  district: z
    .string()
    .trim()
    .min(2, "District is required (at least 2 characters).")
    .max(100),
  city: z
    .string()
    .trim()
    .min(2, "City or town is required (at least 2 characters).")
    .max(100),
  locality: z
    .string()
    .trim()
    .min(2, "Area / locality is required (at least 2 characters).")
    .max(150),
  street: z
    .string()
    .trim()
    .min(2, "Street name is required (at least 2 characters).")
    .max(180),
  landmark: z.string().trim().max(180).optional().default(""),
});

export const createComplaintSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Complaint title must be at least 3 characters.")
    .max(160, "Complaint title cannot exceed 160 characters."),
  description: z
    .string()
    .trim()
    .min(10, "Complaint description must be at least 10 characters.")
    .max(3000, "Complaint description cannot exceed 3,000 characters."),
  original_text: z
    .string()
    .trim()
    .min(3, "Original complaint text is required.")
    .max(3000, "Original text cannot exceed 3,000 characters."),
  category: z.enum(COMPLAINT_CATEGORIES),
  language: z.enum(SUPPORTED_LANGUAGE_VALUES),
  location: locationSchema,
  idempotency_key: z.string().trim().min(8).max(128).optional(),
});

export const adminUpdateStatusSchema = z.object({
  status: z.enum(COMPLAINT_STATUSES),
  admin_comment: z
    .string()
    .trim()
    .max(1000, "Administrative comment cannot exceed 1,000 characters.")
    .optional()
    .default(""),
});

export const ASSISTANT_FIELD_VALUES = [
  "complaint",
  "state",
  "district",
  "city",
  "locality",
  "street",
  "landmark",
] as const;

export const assistantTurnInputSchema = z.object({
  language: z.enum(SUPPORTED_LANGUAGE_VALUES),
  userMessage: z
    .string()
    .trim()
    .min(1, "Please speak or type your response.")
    .max(2000, "Message cannot exceed 2,000 characters."),
  conversationHistory: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().trim().max(2000),
      })
    )
    .max(30)
    .default([]),
  currentDraft: z.object({
    title: z.string().max(160).default(""),
    description: z.string().max(3000).default(""),
    category: z
      .union([z.enum(COMPLAINT_CATEGORIES), z.literal(""), z.null()])
      .transform((v) => v ?? "")
      .default(""),
    original_text: z.string().max(3000).default(""),
    duration: z
      .string()
      .max(200)
      .nullish()
      .transform((v) => v ?? "")
      .default(""),
    severity: z
      .string()
      .max(100)
      .nullish()
      .transform((v) => v ?? "")
      .default(""),
    additional_details: z
      .string()
      .max(1000)
      .nullish()
      .transform((v) => v ?? "")
      .default(""),
    location: z.object({
      state: z.string().max(100).default(""),
      district: z.string().max(100).default(""),
      city: z.string().max(100).default(""),
      locality: z.string().max(150).default(""),
      street: z.string().max(180).default(""),
      landmark: z.string().max(180).default(""),
    }),
  }),
  pendingField: z.enum(ASSISTANT_FIELD_VALUES).nullable().optional(),
  askedLandmark: z.boolean().optional().default(false),
  complaintFollowupCount: z.number().int().min(0).max(5).optional().default(0),
  readyForReview: z.boolean().optional().default(false),
});

export const assistantModelOutputSchema = z.object({
  title: z
    .string()
    .trim()
    .max(160)
    .nullish()
    .transform((v) => v ?? "")
    .default(""),
  description: z
    .string()
    .trim()
    .max(3000)
    .nullish()
    .transform((v) => v ?? "")
    .default(""),
  category: z
    .union([z.enum(COMPLAINT_CATEGORIES), z.literal(""), z.null()])
    .transform((v) => v ?? "")
    .default(""),
  duration: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((v) => v ?? "")
    .default(""),
  severity: z
    .string()
    .trim()
    .max(100)
    .nullish()
    .transform((v) => v ?? "")
    .default(""),
  additional_details: z
    .string()
    .trim()
    .max(1000)
    .nullish()
    .transform((v) => v ?? "")
    .default(""),
  complaint_needs_clarification: z.boolean().default(false),
  clarification_question: z
    .string()
    .trim()
    .max(600)
    .nullish()
    .transform((v) => v ?? "")
    .default(""),
  answer_unclear: z.boolean().default(false),
  next_requested_field: z
    .union([z.enum(ASSISTANT_FIELD_VALUES), z.literal(""), z.null()])
    .transform((v) => v ?? "")
    .default(""),
  location_updates: z
    .object({
      state: z
        .string()
        .trim()
        .max(100)
        .nullish()
        .transform((v) => v ?? "")
        .default(""),
      district: z
        .string()
        .trim()
        .max(100)
        .nullish()
        .transform((v) => v ?? "")
        .default(""),
      city: z
        .string()
        .trim()
        .max(100)
        .nullish()
        .transform((v) => v ?? "")
        .default(""),
      locality: z
        .string()
        .trim()
        .max(150)
        .nullish()
        .transform((v) => v ?? "")
        .default(""),
      street: z
        .string()
        .trim()
        .max(180)
        .nullish()
        .transform((v) => v ?? "")
        .default(""),
      landmark: z
        .string()
        .trim()
        .max(180)
        .nullish()
        .transform((v) => v ?? "")
        .default(""),
    })
    .default({
      state: "",
      district: "",
      city: "",
      locality: "",
      street: "",
      landmark: "",
    }),
  landmark_skipped: z.boolean().default(false),
  confirmation_intent: z
    .enum(["none", "submit", "edit", "add_details"])
    .optional()
    .default("none"),
  assistant_reply: z.string().trim().min(1).max(1500),
});

export function normalizeLanguage(input: string): SupportedLanguage {
  const lower = input.trim().toLowerCase();
  if (lower.startsWith("ta") || lower === "tamil") return "Tamil";
  if (lower.startsWith("hi") || lower === "hindi") return "Hindi";
  if (lower.startsWith("te") || lower === "telugu") return "Telugu";
  return "English";
}
