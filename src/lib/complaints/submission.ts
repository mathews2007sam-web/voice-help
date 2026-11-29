import type { ComplaintCategory, SupportedLanguage } from "@/lib/constants";
import type { Complaint, LocationDetails } from "@/lib/types";

export interface SubmitComplaintInput {
  title: string;
  description: string;
  original_text: string;
  category: ComplaintCategory;
  language: SupportedLanguage;
  location: LocationDetails;
  idempotency_key: string;
}

export interface SubmitComplaintResult {
  ok: boolean;
  complaint?: Complaint;
  error?: string;
  unauthorized?: boolean;
}

export async function submitComplaintToDatabase(
  input: SubmitComplaintInput
): Promise<SubmitComplaintResult> {
  try {
    const res = await fetch("/api/complaints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: input.title.trim(),
        description: input.description.trim(),
        original_text: input.original_text.trim(),
        category: input.category,
        language: input.language,
        location: {
          state: input.location.state.trim(),
          district: input.location.district.trim(),
          city: input.location.city.trim(),
          locality: input.location.locality.trim(),
          street: input.location.street.trim(),
          landmark: input.location.landmark?.trim() || "",
        },
        idempotency_key: input.idempotency_key,
      }),
    });

    const payload = await res.json().catch(() => ({}));

    if (res.status === 401) {
      return {
        ok: false,
        unauthorized: true,
        error:
          payload.error ||
          "Your login session has expired. Please sign in again (your complaint draft is still preserved here).",
      };
    }

    if (!res.ok) {
      const detailSuffix =
        typeof payload.details === "string" &&
        payload.details &&
        !String(payload.error || "").includes(payload.details)
          ? ` (${payload.details})`
          : "";
      return {
        ok: false,
        error:
          (payload.error || "Failed to submit complaint. Please try again.") +
          detailSuffix,
      };
    }

    return {
      ok: true,
      complaint: payload.complaint as Complaint,
    };
  } catch {
    return {
      ok: false,
      error:
        "Network error while saving your complaint. Your draft is safe — please retry.",
    };
  }
}
