import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Hourglass,
  Mic,
  Plus,
  Search,
  ShieldAlert,
} from "lucide-react";
import { getAuthContext } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import { CategoryBadge, StatusBadge } from "@/components/StatusBadge";
import type { Complaint } from "@/lib/types";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const auth = await getAuthContext();

  if (!auth.configured || !auth.supabase) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-10">
        <SetupNotice missingVars={auth.missingEnv} />
      </div>
    );
  }

  if (!auth.user) {
    redirect("/login?redirect=/dashboard");
  }

  const { data: rows, error: dbError } = await auth.supabase
    .from("complaints")
    .select("*")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false });

  const complaints = (rows as Complaint[] | null) ?? [];

  const totalCount = complaints.length;
  const submittedCount = complaints.filter((c) => c.status === "Submitted").length;
  const underReviewCount = complaints.filter(
    (c) => c.status === "Under Review"
  ).length;
  const inProgressCount = complaints.filter(
    (c) => c.status === "In Progress"
  ).length;
  const resolvedCount = complaints.filter((c) => c.status === "Resolved").length;

  const stats = [
    {
      label: "Total Complaints",
      value: totalCount,
      icon: FileText,
      tone: "bg-slate-100 text-slate-700",
    },
    {
      label: "Submitted",
      value: submittedCount,
      icon: Clock,
      tone: "bg-blue-50 text-blue-600",
    },
    {
      label: "Under Review",
      value: underReviewCount,
      icon: Search,
      tone: "bg-amber-50 text-amber-600",
    },
    {
      label: "In Progress",
      value: inProgressCount,
      icon: Hourglass,
      tone: "bg-indigo-50 text-indigo-600",
    },
    {
      label: "Resolved",
      value: resolvedCount,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600",
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Admin Forbidden Banner if redirected */}
      {params.error === "admin_forbidden" && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 border border-rose-200 p-4 flex items-center gap-3 text-sm text-rose-800"
        >
          <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
          <span>
            <strong>Access Denied:</strong> You do not have administrator
            privileges to access the Admin Dashboard.
          </span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Citizen Dashboard
          </h1>
          <p className="text-sm sm:text-base text-slate-600 mt-1">
            Welcome,{" "}
            <span className="font-semibold text-slate-800">
              {auth.profile?.full_name ?? auth.user.email}
            </span>
            . Manage and track your submitted civic complaints.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/track"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold text-sm hover:bg-slate-50 transition"
          >
            <Search className="w-4 h-4 text-blue-600" />
            Track by ID
          </Link>
          <Link
            href="/register-complaint"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            New Complaint
          </Link>
        </div>
      </div>

      {dbError && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-3 text-sm text-rose-800">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Unable to load dashboard complaints</p>
            <p className="mt-0.5 text-xs">
              Ensure the Supabase migration{" "}
              <code>supabase/migrations/001_initial_schema.sql</code> has been
              executed. Error: {dbError.message}
            </p>
          </div>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {stat.label}
                </span>
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${stat.tone}`}
                >
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <p className="text-3xl font-extrabold text-slate-900">
                {stat.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Recent Complaints */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            Recent Complaints
          </h2>
          <span className="text-xs font-medium text-slate-500">
            {totalCount} {totalCount === 1 ? "record" : "records"}
          </span>
        </div>

        {complaints.length === 0 ? (
          <div className="p-10 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
              <Mic className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-slate-900">
                No complaints registered yet
              </h3>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Start by speaking or typing your civic issue in Tamil, English,
                Hindi, or Telugu.
              </p>
            </div>
            <Link
              href="/register-complaint"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 transition"
            >
              <Mic className="w-4 h-4" />
              Register First Complaint
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {complaints.map((complaint) => (
              <div
                key={complaint.id}
                className="p-5 sm:px-6 hover:bg-slate-50/70 transition flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-200">
                      {complaint.tracking_code}
                    </span>
                    <CategoryBadge category={complaint.category} />
                    <StatusBadge status={complaint.status} />
                  </div>

                  <h3 className="text-base font-bold text-slate-900 truncate">
                    {complaint.title}
                  </h3>

                  <p className="text-xs sm:text-sm text-slate-500">
                    {complaint.locality}, {complaint.district},{" "}
                    {complaint.state} &bull; Submitted{" "}
                    {new Date(complaint.created_at).toLocaleDateString("en-IN", {
                      dateStyle: "medium",
                    })}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <Link
                    href={`/complaints/${complaint.id}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-50 text-blue-700 text-sm font-semibold hover:bg-blue-100 border border-blue-200 transition"
                  >
                    <Eye className="w-4 h-4" />
                    View Details
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
