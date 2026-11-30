import { redirect } from "next/navigation";
import { AlertTriangle, Mic } from "lucide-react";
import { getGeminiEnv } from "@/lib/env";
import { getAuthContext } from "@/lib/supabase/server";
import { ComplaintWizard } from "@/components/ComplaintWizard";

export default async function RegisterComplaintPage() {
  const auth = await getAuthContext();
  const gemini = getGeminiEnv();

  if (auth.configured && !auth.user) {
    redirect("/login?redirect=/register-complaint");
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
          <Mic className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Register a Civic Complaint
          </h1>
          <p className="text-sm sm:text-base text-slate-600 mt-1">
            Have a two-way voice conversation in Tamil, English, Hindi, or
            Telugu — VoiceHelp AI asks follow-up questions, fills your form
            automatically, and lets you review before submitting.
          </p>
        </div>
      </div>

      {(!auth.configured || !gemini.configured) && (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs sm:text-sm text-amber-950"
        >
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            {!auth.configured && (
              <p>
                <strong>Database not configured:</strong> You can explore the
                multilingual voice &amp; manual complaint interface here, but
                saving complaints requires{" "}
                <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
              </p>
            )}
            {!gemini.configured && (
              <p>
                <strong>Gemini AI key not set:</strong> AI conversation and
                structuring require <code className="font-mono">GEMINI_API_KEY</code>.
                Browser speech-to-text, browser voice fallback, and manual form
                entry remain available.
              </p>
            )}
          </div>
        </div>
      )}

      <ComplaintWizard />
    </div>
  );
}
