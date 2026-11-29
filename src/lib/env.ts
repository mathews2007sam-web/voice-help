export interface SupabaseEnvStatus {
  configured: boolean;
  url?: string;
  anonKey?: string;
  missing: string[];
}

export interface GeminiEnvStatus {
  configured: boolean;
  apiKey?: string;
  model: string;
  missing: string[];
}

export interface SecondaryTtsEnvStatus {
  provider: "google_cloud" | "azure" | "custom" | "none";
  apiKey?: string;
  region?: string;
  url?: string;
}

function isPlaceholder(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  return (
    lower.includes("your-project-ref") ||
    lower.includes("your-supabase-") ||
    lower.includes("your-gemini-") ||
    lower.includes("your_supabase_") ||
    lower.includes("your_gemini_") ||
    lower.includes("your_service_role_")
  );
}

export function getSupabaseEnv(): SupabaseEnvStatus {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const missing: string[] = [];
  if (isPlaceholder(url)) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (isPlaceholder(anonKey)) missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");

  if (missing.length > 0) {
    return { configured: false, missing };
  }

  return {
    configured: true,
    url: url!.trim(),
    anonKey: anonKey!.trim(),
    missing: [],
  };
}

export function getGeminiEnv(): GeminiEnvStatus {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  if (isPlaceholder(apiKey)) {
    return {
      configured: false,
      model,
      missing: ["GEMINI_API_KEY"],
    };
  }

  return {
    configured: true,
    apiKey: apiKey!.trim(),
    model,
    missing: [],
  };
}

export function getSecondaryTtsEnv(): SecondaryTtsEnvStatus {
  const googleCloudKey = process.env.GOOGLE_CLOUD_TTS_API_KEY;
  if (!isPlaceholder(googleCloudKey)) {
    return {
      provider: "google_cloud",
      apiKey: googleCloudKey!.trim(),
    };
  }

  const azureKey = process.env.AZURE_SPEECH_KEY;
  const azureRegion = process.env.AZURE_SPEECH_REGION;
  if (!isPlaceholder(azureKey) && !isPlaceholder(azureRegion)) {
    return {
      provider: "azure",
      apiKey: azureKey!.trim(),
      region: azureRegion!.trim(),
    };
  }

  const customUrl = process.env.SECONDARY_TTS_URL;
  if (!isPlaceholder(customUrl)) {
    return {
      provider: "custom",
      url: customUrl!.trim(),
      apiKey: isPlaceholder(process.env.SECONDARY_TTS_API_KEY)
        ? undefined
        : process.env.SECONDARY_TTS_API_KEY!.trim(),
    };
  }

  return { provider: "none" };
}
