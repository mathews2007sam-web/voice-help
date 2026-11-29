import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "@/lib/env";
import type { Profile } from "@/lib/types";

export async function createServerSupabaseClient(): Promise<SupabaseClient | null> {
  const env = getSupabaseEnv();
  if (!env.configured || !env.url || !env.anonKey) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component where setting cookies is ignored.
          // Session refresh is handled in src/proxy.ts.
        }
      },
    },
  });
}

export interface AuthContext {
  configured: boolean;
  missingEnv: string[];
  supabase: SupabaseClient | null;
  user: User | null;
  profile: Profile | null;
  isAdmin: boolean;
}

export async function getAuthContext(): Promise<AuthContext> {
  const env = getSupabaseEnv();
  if (!env.configured) {
    return {
      configured: false,
      missingEnv: env.missing,
      supabase: null,
      user: null,
      profile: null,
      isAdmin: false,
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      configured: false,
      missingEnv: env.missing,
      supabase: null,
      user: null,
      profile: null,
      isAdmin: false,
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      configured: true,
      missingEnv: [],
      supabase,
      user: null,
      profile: null,
      isAdmin: false,
    };
  }

  const { data: profileData, error: profileSelectError } = await supabase
    .from("profiles")
    .select("id, full_name, email, role, created_at")
    .eq("id", user.id)
    .maybeSingle();

  if (profileSelectError) {
    console.error("[VoiceHelp Profile Select Error]", {
      code: profileSelectError.code,
      message: profileSelectError.message,
      details: profileSelectError.details,
      hint: profileSelectError.hint,
    });
  }

  let profile = (profileData as Profile | null) ?? null;

  // Fallback: ensure citizen profile row exists if auth user was created before migration
  if (!profile && user.email) {
    const derivedName =
      (user.user_metadata?.full_name as string | undefined)?.trim() ||
      user.email.split("@")[0] ||
      "Citizen";

    const { data: inserted, error: profileUpsertError } = await supabase
      .from("profiles")
      .upsert(
        {
          id: user.id,
          full_name: derivedName.length >= 2 ? derivedName : "Citizen",
          email: user.email,
          role: "citizen",
        },
        { onConflict: "id" }
      )
      .select("id, full_name, email, role, created_at")
      .maybeSingle();

    if (profileUpsertError) {
      console.error("[VoiceHelp Profile Upsert Error]", {
        code: profileUpsertError.code,
        message: profileUpsertError.message,
        details: profileUpsertError.details,
        hint: profileUpsertError.hint,
      });
    }

    profile = (inserted as Profile | null) ?? null;
  }

  return {
    configured: true,
    missingEnv: [],
    supabase,
    user,
    profile,
    isAdmin: profile?.role === "admin",
  };
}
