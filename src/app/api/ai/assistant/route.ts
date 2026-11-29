
import { NextResponse } from "next/server";
import {
  AIServiceError,
  runConversationalAssistantTurn,
} from "@/lib/ai/gemini";
import { aiRateLimiter } from "@/lib/rate-limit";
import { getAuthContext } from "@/lib/supabase/server";
import { assistantTurnInputSchema } from "@/lib/validators";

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
        {
          error: "Authentication required to use the VoiceHelp assistant.",
        },
        { status: 401 }
      );
    }

    const rateResult = aiRateLimiter.check(auth.user.id);

    if (!rateResult.allowed) {
      return NextResponse.json(
        {
          error: `Too many assistant requests. Please wait ${rateResult.retryAfterSeconds} seconds before trying again, or edit the form manually.`,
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

    const parsed = assistantTurnInputSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Invalid assistant request.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const result = await runConversationalAssistantTurn({
      language: parsed.data.language,
      userMessage: parsed.data.userMessage,
      conversationHistory: parsed.data.conversationHistory,
      currentDraft: parsed.data.currentDraft,
      pendingField: parsed.data.pendingField ?? null,
      askedLandmark: parsed.data.askedLandmark,
      complaintFollowupCount:
        parsed.data.complaintFollowupCount,
      readyForReview: parsed.data.readyForReview,
    });

    return NextResponse.json({
      data: result,
      remainingRequests: rateResult.remaining,
    });
  } catch (error) {
    const isDev = process.env.NODE_ENV !== "production";

    // Log the actual AI service error in the terminal.
    if (error instanceof AIServiceError) {
      console.error("[VoiceHelp AI Service Error]", {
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

    // Log unexpected errors for debugging.
    console.error(
      "[VoiceHelp Unexpected Assistant Error]",
      error
    );

    return NextResponse.json(
      {
        error:
          "Unexpected error in the VoiceHelp assistant. You can edit the form fields manually.",
        code: "UNEXPECTED_ASSISTANT_ERROR",
        ...(isDev && error instanceof Error ? { detail: error.message } : {}),
      },
      { status: 500 }
    );
  }
}
