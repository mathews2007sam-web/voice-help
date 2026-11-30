import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/server";
import { createComplaintSchema } from "@/lib/validators";

function generateTrackingCode(): string {
  const year = new Date().getUTCFullYear();
  const hex = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `VH-${year}-${hex}`;
}

function formatDatabaseInsertError(error: {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}): string {
  switch (error.code) {
    case "42501":
      return "Your account does not have database permission to save this complaint. Please sign out and sign in again.";
    case "23503":
      return "Your citizen profile record is incomplete. Please refresh the page or visit Profile before submitting.";
    case "23514":
      return "One or more complaint fields did not meet the required format or length.";
    case "42883":
      return "Database trigger function error while generating your tracking ID. Please retry.";
    default:
      return error.message
        ? `Unable to save complaint: ${error.message}`
        : "Unable to save complaint to the database. Please try again.";
  }
}

export async function GET() {
  const auth = await getAuthContext();
  if (!auth.configured || !auth.supabase) {
    return NextResponse.json(
      {
        error:
          "Database configuration is unavailable. Please configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY before submitting complaints.",
        missingEnv: auth.missingEnv,
      },
      { status: 503 }
    );
  }

  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await auth.supabase
    .from("complaints")
    .select("*")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[VoiceHelp Complaints Fetch Error]", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    return NextResponse.json(
      {
        error: `Failed to load complaints from database: ${error.message}`,
        code: error.code,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ complaints: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth.configured || !auth.supabase) {
    return NextResponse.json(
      {
        error:
          "Database configuration is unavailable. Please configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY before submitting complaints.",
        missingEnv: auth.missingEnv,
      },
      { status: 503 }
    );
  }

  if (!auth.user) {
    return NextResponse.json(
      { error: "Please log in before submitting a complaint." },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const parsed = createComplaintSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid complaint data.",
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  const {
    title,
    description,
    original_text,
    category,
    language,
    location,
    idempotency_key,
  } = parsed.data;

  // Prevent accidental duplicate submissions on repeated clicks or retries
  if (idempotency_key) {
    const { data: existing, error: lookupError } = await auth.supabase
      .from("complaints")
      .select("*")
      .eq("user_id", auth.user.id)
      .eq("idempotency_key", idempotency_key)
      .maybeSingle();

    if (lookupError) {
      console.error("[VoiceHelp Idempotency Lookup Error]", {
        code: lookupError.code,
        message: lookupError.message,
        details: lookupError.details,
        hint: lookupError.hint,
      });
    }

    if (existing) {
      return NextResponse.json(
        { complaint: existing, deduplicated: true },
        { status: 200 }
      );
    }
  }

  // Ensure citizen profile exists before inserting (required by complaints.user_id FK)
  if (!auth.profile) {
    const fallbackName =
      (auth.user.user_metadata?.full_name as string | undefined)?.trim() ||
      auth.user.email?.split("@")[0] ||
      "Citizen";
    const { error: profileUpsertError } = await auth.supabase
      .from("profiles")
      .upsert(
        {
          id: auth.user.id,
          full_name: fallbackName.length >= 2 ? fallbackName : "Citizen",
          email: auth.user.email ?? "",
          role: "citizen",
        },
        { onConflict: "id" }
      );

    if (profileUpsertError) {
      console.error("[VoiceHelp Profile Ensure Error]", {
        code: profileUpsertError.code,
        message: profileUpsertError.message,
        details: profileUpsertError.details,
        hint: profileUpsertError.hint,
      });
    }
  }

  let lastError: {
    message: string;
    code?: string;
    details?: string | null;
    hint?: string | null;
  } | null = null;

  // Generate tracking_code server-side (avoids pgcrypto search_path trigger issue)
  // and retry up to 3 times if a rare tracking_code collision occurs.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const trackingCode = generateTrackingCode();

    const { data: inserted, error } = await auth.supabase
      .from("complaints")
      .insert({
        user_id: auth.user.id,
        tracking_code: trackingCode,
        title,
        description,
        original_text,
        category,
        language,
        state: location.state,
        district: location.district,
        city: location.city,
        locality: location.locality,
        street: location.street,
        landmark: location.landmark || null,
        status: "Submitted",
        idempotency_key: idempotency_key || null,
      })
      .select("*")
      .single();

    if (!error && inserted) {
      return NextResponse.json({ complaint: inserted }, { status: 201 });
    }

    lastError = error;

    // Handle unique constraint violation (idempotency_key deduplication or tracking_code collision)
    if (error?.code === "23505") {
      if (idempotency_key) {
        const { data: existing } = await auth.supabase
          .from("complaints")
          .select("*")
          .eq("user_id", auth.user.id)
          .eq("idempotency_key", idempotency_key)
          .maybeSingle();

        if (existing) {
          return NextResponse.json(
            { complaint: existing, deduplicated: true },
            { status: 200 }
          );
        }
      }
      if (error.message?.includes("tracking_code")) {
        continue;
      }
    }

    break;
  }

  console.error("[VoiceHelp Complaint Insert Error]", {
    code: lastError?.code ?? null,
    message: lastError?.message ?? "Unknown database error",
    details: lastError?.details ?? null,
    hint: lastError?.hint ?? null,
    userId: auth.user.id,
  });

  const isDev = process.env.NODE_ENV !== "production";

  return NextResponse.json(
    {
      error: formatDatabaseInsertError(lastError ?? {}),
      code: lastError?.code ?? "DATABASE_INSERT_FAILED",
      ...(isDev && lastError
        ? {
            details: lastError.message,
            hint: lastError.hint ?? undefined,
          }
        : {}),
    },
    { status: 500 }
  );
}
