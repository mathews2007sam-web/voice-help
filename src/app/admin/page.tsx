import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { getAuthContext } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import { AdminDashboardClient } from "@/components/AdminDashboardClient";
import type { ComplaintWithHistory } from "@/lib/types";

export default async function AdminPage() {
  const auth = await getAuthContext();

  if (!auth.configured || !auth.supabase) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-10">
        <SetupNotice missingVars={auth.missingEnv} />
      </div>
    );
  }

  if (!auth.user) {
    redirect("/login?redirect=/admin");
  }

  // Strict server-side administrator verification (never relies on frontend button hiding)
  if (!auth.isAdmin) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-4 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            403 &mdash; Administrator Access Denied
          </h1>
          <p className="text-sm text-slate-600">
            Your account does not have administrator privileges. Public
            administrator registration is disabled; admin roles are assigned
            exclusively in the database by system operators.
          </p>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition"
          >
            Return to Citizen Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const { data } = await auth.supabase
    .from("complaints")
    .select(
      `
      *,
      citizen:profiles!complaints_user_id_fkey(full_name, email),
      history:complaint_history(*)
    `
    )
    .order("created_at", { ascending: false });

  const initialComplaints = ((data as ComplaintWithHistory[] | null) ?? []).map(
    (row) => ({
      ...row,
      history: Array.isArray(row.history)
        ? [...row.history].sort(
            (a, b) =>
              new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime()
          )
        : [],
    })
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
              Administrator Dashboard
            </h1>
            <p className="text-sm sm:text-base text-slate-600 mt-1">
              Review all citizen complaints, update statuses, and record
              administrative comments.
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold">
          <ShieldCheck className="w-4 h-4" />
          Verified Admin: {auth.profile?.full_name ?? auth.user.email}
        </span>
      </div>

      <AdminDashboardClient initialComplaints={initialComplaints} />
    </div>
  );
}
