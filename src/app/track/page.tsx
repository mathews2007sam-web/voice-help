import { Search } from "lucide-react";
import { getAuthContext } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import { ComplaintTrackerClient } from "@/components/ComplaintTrackerClient";
import type { Complaint, ComplaintHistory, ComplaintWithHistory } from "@/lib/types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function TrackPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const params = await searchParams;
  const initialId = params.id?.trim() || "";
  const auth = await getAuthContext();

  if (!auth.configured) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-10">
        <SetupNotice missingVars={auth.missingEnv} />
      </div>
    );
  }

  let recentCodes: { tracking_code: string; title: string }[] = [];
  let initialComplaint: ComplaintWithHistory | null = null;
  let initialError: string | null = null;

  if (auth.user && auth.supabase) {
    const { data } = await auth.supabase
      .from("complaints")
      .select("tracking_code, title")
      .eq("user_id", auth.user.id)
      .order("created_at", { ascending: false })
      .limit(5);
    recentCodes =
      (data as { tracking_code: string; title: string }[] | null) ?? [];

    if (initialId) {
      const isUuid = UUID_REGEX.test(initialId);
      let query = auth.supabase.from("complaints").select("*");
      query = isUuid
        ? query.eq("id", initialId)
        : query.eq("tracking_code", initialId.toUpperCase());

      const { data: found } = await query.maybeSingle();
      const row = found as Complaint | null;

      if (!row || (!auth.isAdmin && row.user_id !== auth.user.id)) {
        initialError =
          "No complaint found with that ID for your account. Verify the Complaint ID (e.g., VH-2026-XXXXXX) and try again.";
      } else {
        const { data: historyRows } = await auth.supabase
          .from("complaint_history")
          .select("*")
          .eq("complaint_id", row.id)
          .order("updated_at", { ascending: true });

        initialComplaint = {
          ...row,
          history: (historyRows as ComplaintHistory[] | null) ?? [],
        };
      }
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
          <Search className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Track Complaint Status
          </h1>
          <p className="text-sm sm:text-base text-slate-600 mt-1">
            Search with your unique Complaint ID to view progress stages,
            status history, and administrative comments.
          </p>
        </div>
      </div>

      <ComplaintTrackerClient
        isAuthenticated={Boolean(auth.user)}
        recentCodes={recentCodes}
        initialId={initialId}
        initialComplaint={initialComplaint}
        initialError={initialError}
      />
    </div>
  );
}
