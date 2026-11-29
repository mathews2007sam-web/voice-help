import type { ComplaintCategory } from "@/lib/constants";
import type { AssistantDraft, LocationDetails } from "@/lib/types";
import { locationSchema } from "@/lib/validators";

export interface FormSyncProgress {
  filledCount: number;
  totalCount: number;
  allRequiredReady: boolean;
}

export function getFormSyncProgress(params: {
  title: string;
  description: string;
  hasCategory: boolean;
  location: LocationDetails;
}): FormSyncProgress {
  const checks = [
    params.title.trim().length >= 3,
    params.description.trim().length >= 10,
    params.hasCategory,
    params.location.state.trim().length >= 2,
    params.location.district.trim().length >= 2,
    params.location.city.trim().length >= 2,
    params.location.locality.trim().length >= 2,
    params.location.street.trim().length >= 2,
  ];
  const filledCount = checks.filter(Boolean).length;
  return {
    filledCount,
    totalCount: checks.length,
    allRequiredReady: filledCount === checks.length,
  };
}

export function validateComplaintDraftForReview(params: {
  title: string;
  description: string;
  location: LocationDetails;
}): string | null {
  if (params.title.trim().length < 3) {
    return "Complaint title must be at least 3 characters (speak your issue or enter manually).";
  }
  if (params.description.trim().length < 10) {
    return "Complaint description must be at least 10 characters.";
  }
  const locCheck = locationSchema.safeParse(params.location);
  if (!locCheck.success) {
    return (
      locCheck.error.issues[0]?.message ??
      "Please complete all required location fields before reviewing."
    );
  }
  return null;
}

export function buildDraftFromFormState(params: {
  title: string;
  description: string;
  category: ComplaintCategory;
  hasCategorySelected: boolean;
  originalText: string;
  duration?: string;
  severity?: string;
  additionalDetails?: string;
  location: LocationDetails;
}): AssistantDraft {
  return {
    title: params.title,
    description: params.description,
    category: params.hasCategorySelected ? params.category : "",
    original_text: params.originalText,
    duration: params.duration ?? "",
    severity: params.severity ?? "",
    additional_details: params.additionalDetails ?? "",
    location: {
      state: params.location.state,
      district: params.location.district,
      city: params.location.city,
      locality: params.location.locality,
      street: params.location.street,
      landmark: params.location.landmark ?? "",
    },
  };
}
