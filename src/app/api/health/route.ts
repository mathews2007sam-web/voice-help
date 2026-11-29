import { NextResponse } from "next/server";
import { getGeminiEnv, getSupabaseEnv } from "@/lib/env";

export async function GET() {
  const supabaseEnv = getSupabaseEnv();
  const geminiEnv = getGeminiEnv();

  return NextResponse.json({
    supabaseConfigured: supabaseEnv.configured,
    geminiConfigured: geminiEnv.configured,
    missing: [...supabaseEnv.missing, ...geminiEnv.missing],
    geminiModel: geminiEnv.model,
  });
}
