import { redirect } from "next/navigation";
import { Mic } from "lucide-react";
import { getAuthContext } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import { ComplaintWizard } from "@/components/ComplaintWizard";

export default async function RegisterComplaintPage() {
  const auth = await getAuthContext();

  if (!auth.configured) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-10">
        <SetupNotice missingVars={auth.missingEnv} />
      </div>
    );
  }

  if (!auth.user) {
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

      <ComplaintWizard />
    </div>
  );
}
