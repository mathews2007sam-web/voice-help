import type { AssistantDraft } from "@/lib/types";

const EMPTY_SENTINELS = new Set([
  "unknown",
  "n/a",
  "na",
  "none",
  "not provided",
  "not mentioned",
  "not specified",
  "null",
  "nil",
]);

export function cleanExtractedValue(value: string | null | undefined): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (EMPTY_SENTINELS.has(trimmed.toLowerCase())) {
    return "";
  }
  return trimmed;
}

export const LOCATION_KEYS = [
  "state",
  "district",
  "city",
  "locality",
  "street",
  "landmark",
] as const;

export type LocationKey = (typeof LOCATION_KEYS)[number];

export function mergeLocationUpdates(
  location: AssistantDraft["location"],
  updates: Record<LocationKey, string | undefined>
): string[] {
  const updatedFields: string[] = [];

  for (const key of LOCATION_KEYS) {
    const val = cleanExtractedValue(updates[key]);
    if (val && val !== location[key]) {
      location[key] = val;
      updatedFields.push(key);
    }
  }

  return updatedFields;
}
