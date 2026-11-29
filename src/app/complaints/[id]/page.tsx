import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Calendar, Languages, MapPin } from "lucide-react";
import { getAuthContext } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import { CategoryBadge, StatusBadge } from "@/components/StatusBadge";
import { StatusProgress } from "@/components/StatusProgress";
import type { Complaint, ComplaintHistory } from "@/lib/types";

export default async function ComplaintDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const auth = await getAuthContext();

  if (!auth.configured || !auth.supabase) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-10">
        <SetupNotice missingVars={auth.missingEnv} />
      </div>
    );
  }

  if (!auth.user) {
    redirect(`/login?redirect=/complaints/${id}`);
  }

  const { data: complaintData } = await auth.supabase
    .from("complaints")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  const complaint = complaintData as Complaint | null;

  if (!complaint || (!auth.isAdmin && complaint.user_id !== auth.user.id)) {
    notFound();
  }

  const { data: historyData } = await auth.supabase
    .from("complaint_history")
    .select("*")
    .eq("complaint_id", complaint.id)
    .order("updated_at", { ascending: true });

  const history = (historyData as ComplaintHistory[] | null) ?? [];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </Link>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-sm font-bold px-3 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200">
                {complaint.tracking_code}
              </span>
              <CategoryBadge category={complaint.category} />
              <StatusBadge status={complaint.status} />
            </div>
            <h1 className="text-2xl font-bold text-slate-900">
              {complaint.title}
            </h1>
          </div>

          <div className="text-xs text-slate-500 space-y-1">
            <p className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              Submitted:{" "}
              {new Date(complaint.created_at).toLocaleString("en-IN", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
            <p className="flex items-center gap-1.5">
              <Languages className="w-3.5 h-3.5" />
              Language: {complaint.language}
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <h2 className="text-xs uppercase tracking-wider font-semibold text-slate-500 mb-1.5">
              Structured Description
            </h2>
            <p className="text-sm sm:text-base text-slate-800 leading-relaxed whitespace-pre-line">
              {complaint.description}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <h2 className="text-xs uppercase tracking-wider font-semibold text-slate-500 mb-1">
              Original Complaint Text ({complaint.language})
            </h2>
            <p className="text-sm text-slate-700">{complaint.original_text}</p>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-2.5">
            <MapPin className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
            <div className="text-sm text-slate-700">
              <p className="font-semibold text-slate-900">Location Details</p>
              <p>
                {complaint.street}, {complaint.locality}
              </p>
              <p>
                {complaint.city ? `${complaint.city}, ` : ""}
                {complaint.district}, {complaint.state}
              </p>
              {complaint.landmark && (
                <p className="text-slate-500">Landmark: {complaint.landmark}</p>
              )}
            </div>
          </div>
        </div>

        <div className="pt-2">
          <StatusProgress
            currentStatus={complaint.status}
            history={history}
          />
        </div>
      </div>
    </div>
  );
}
