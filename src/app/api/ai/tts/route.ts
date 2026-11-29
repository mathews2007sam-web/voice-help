import { NextResponse } from "next/server";
import { AIServiceError } from "@/lib/ai/client";
import {
  getGeminiTtsCooldownRemainingSeconds,
  synthesizeSpeechWithGemini,
} from "@/lib/ai/tts";
import { ttsRateLimiter } from "@/lib/rate-limit";
import { getAuthContext } from "@/lib/supabase/server";
import { ttsInputSchema } from "@/lib/validators";

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext();
    if (!auth.configured) {
      return NextResponse.json(
        { error: "Supabase is not configured.", code: "SUPABASE_NOT_CONFIGURED" },
        { status: 503 }
      );
    }

    if (!auth.user) {
      return NextResponse.json(
        { error: "Authentication required for VoiceHelp speech playback." },
        { status: 401 }
      );
    }

    const rateResult = ttsRateLimiter.check(auth.user.id);
    if (!rateResult.allowed) {
      return NextResponse.json(
        {
          error: "AI voice is temporarily unavailable. Trying another voice provider.",
          code: "RATE_LIMIT_EXCEEDED",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateResult.retryAfterSeconds) },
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

    const parsed = ttsInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid TTS request.",
        },
        { status: 400 }
      );
    }

    const result = await synthesizeSpeechWithGemini({
      text: parsed.data.text,
      language: parsed.data.language,
    });

    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "Content-Length": String(result.buffer.length),
        "Cache-Control": "private, max-age=3600",
        "X-VoiceHelp-TTS-Provider": result.provider,
        "X-VoiceHelp-TTS-Cache": result.cached ? "HIT" : "MISS",
      },
    });
  } catch (error) {
    if (error instanceof AIServiceError) {
      const headers: Record<string, string> = {};
      if (error.statusCode === 429) {
        const cooldownSecs = getGeminiTtsCooldownRemainingSeconds();
        if (cooldownSecs > 0) {
          headers["Retry-After"] = String(cooldownSecs);
        }
      }
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode, headers }
      );
    }
    console.error("[VoiceHelp Unexpected TTS Error]", error);
    return NextResponse.json(
      {
        error: "AI voice is temporarily unavailable. Trying another voice provider.",
        code: "TTS_UNEXPECTED_ERROR",
      },
      { status: 500 }
    );
  }
}
