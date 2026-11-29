import type { AssistantDraft, AssistantPendingField } from "@/lib/types";

export function createEmptyAssistantDraft(): AssistantDraft {
  return {
    title: "",
    description: "",
    category: "",
    original_text: "",
    duration: "",
    severity: "",
    additional_details: "",
    location: {
      state: "",
      district: "",
      city: "",
      locality: "",
      street: "",
      landmark: "",
    },
  };
}

export function cloneAssistantDraft(draft: AssistantDraft): AssistantDraft {
  return {
    title: draft.title,
    description: draft.description,
    category: draft.category,
    original_text: draft.original_text,
    duration: draft.duration ?? "",
    severity: draft.severity ?? "",
    additional_details: draft.additional_details ?? "",
    location: { ...draft.location },
  };
}

export function hasCoreComplaintDetails(draft: AssistantDraft): boolean {
  return (
    draft.title.trim().length >= 3 &&
    draft.description.trim().length >= 10 &&
    Boolean(draft.category)
  );
}

export const REQUIRED_LOCATION_ORDER: Array<
  Exclude<AssistantPendingField, "complaint" | "landmark">
> = ["state", "district", "city", "locality", "street"];

export function getNextMissingLocationField(
  draft: AssistantDraft,
  askedLandmark: boolean
): AssistantPendingField | null {
  for (const field of REQUIRED_LOCATION_ORDER) {
    if (draft.location[field].trim().length < 2) {
      return field;
    }
  }
  if (!draft.location.landmark.trim() && !askedLandmark) {
    return "landmark";
  }
  return null;
}

export function isFieldMissing(
  draft: AssistantDraft,
  field: AssistantPendingField,
  askedLandmark: boolean
): boolean {
  if (field === "complaint") {
    return !hasCoreComplaintDetails(draft);
  }
  if (field === "landmark") {
    return !draft.location.landmark.trim() && !askedLandmark;
  }
  return draft.location[field].trim().length < 2;
}
