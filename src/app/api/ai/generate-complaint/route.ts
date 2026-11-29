import { NextResponse } from "next/server";
import { AIServiceError, generateStructuredComplaint } from "@/lib/ai/gemini";
import { aiRateLimiter } from "@/lib/rate-limit";
import { getAuthContext } from "@/lib/supabase/server";
import { generateComplaintInputSchema } from "@/lib/validators";

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext();
    if (!auth.configured) {
      return NextResponse.json(
        {
          error:
            "Supabase is not configured yet. Please configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
          code: "SUPABASE_NOT_CONFIGURED",
        },
        { status: 503 }
      );
    }

    if (!auth.user) {
      return NextResponse.json(
        { error: "Authentication required to use AI complaint generation." },
        { status: 401 }
      );
    }

    const rateResult = aiRateLimiter.check(auth.user.id);
    if (!rateResult.allowed) {
      return NextResponse.json(
        {
          error: `Too many AI requests. Please wait ${rateResult.retryAfterSeconds} seconds before trying again, or edit your complaint manually.`,
          code: "RATE_LIMIT_EXCEEDED",
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateResult.retryAfterSeconds),
          },
        }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const parsed = generateComplaintInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid complaint input.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const result = await generateStructuredComplaint(
      parsed.data.complaintText,
      parsed.data.language
    );

    return NextResponse.json({
      data: result,
      remainingRequests: rateResult.remaining,
    });
  } catch (error) {
    const isDev = process.env.NODE_ENV !== "production";
    if (error instanceof AIServiceError) {
      console.error("[VoiceHelp Generate Complaint Error]", {
        message: error.message,
        code: error.code,
        statusCode: error.statusCode,
        debugDetail: error.debugDetail,
      });
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          ...(isDev && error.debugDetail ? { detail: error.debugDetail } : {}),
        },
        { status: error.statusCode }
      );
    }
    console.error("[VoiceHelp Unexpected Generate Complaint Error]", error);
    return NextResponse.json(
      {
        error:
          "Unexpected error while generating structured complaint. You can continue with manual entry.",
      },
      { status: 500 }
    );
  }
}
