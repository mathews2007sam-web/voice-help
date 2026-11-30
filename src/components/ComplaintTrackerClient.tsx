"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Eye,
  Languages,
  Loader2,
  Lock,
  MapPin,
  Search,
} from "lucide-react";
import type { ComplaintWithHistory } from "@/lib/types";
import { CategoryBadge, StatusBadge } from "./StatusBadge";
import { StatusProgress } from "./StatusProgress";

const SAMPLE_DEMO_COMPLAINT: ComplaintWithHistory = {
  id: "00000000-0000-0000-0000-000000000000",
  tracking_code: "VH-DEMO-202601",
  user_id: "demo",
  title: "Drinking Water Supply Problem (Sample Demo)",
  description:
    "Residents of our street have not received drinking water for the past four days. Kindly investigate the issue and restore the water supply as soon as possible.",
  original_text: "எங்கள் தெருவில் நான்கு நாட்களாக குடிநீர் வரவில்லை.",
  category: "Water Supply",
  language: "Tamil",
  state: "Tamil Nadu",
  district: "Chennai",
  city: "Chennai",
  locality: "Anna Nagar West",
  street: "4th Main Road",
  landmark: "Near Community Hall",
  status: "In Progress",
  idempotency_key: null,
  created_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
  updated_at: new Date().toISOString(),
  history: [
    {
      id: "demo-h1",
      complaint_id: "00000000-0000-0000-0000-000000000000",
      previous_status: null,
      new_status: "Submitted",
      admin_comment: "Complaint registered by citizen (demonstration sample).",
      updated_by: null,
      updated_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: "demo-h2",
      complaint_id: "00000000-0000-0000-0000-000000000000",
      previous_status: "Submitted",
      new_status: "Under Review",
      admin_comment: "Assigned for pipeline inspection (simulated update).",
      updated_by: null,
      updated_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: "demo-h3",
      complaint_id: "00000000-0000-0000-0000-000000000000",
      previous_status: "Under Review",
      new_status: "In Progress",
      admin_comment:
        "Valve replacement scheduled for 4th Main Road (simulated update).",
      updated_by: null,
      updated_at: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
    },
  ],
};

export function ComplaintTrackerClient({
  isConfigured = true,
  isAuthenticated,
  recentCodes,
  initialId = "",
  initialComplaint = null,
  initialError = null,
}: {
  isConfigured?: boolean;
  isAuthenticated: boolean;
  recentCodes: { tracking_code: string; title: string }[];
  initialId?: string;
  initialComplaint?: ComplaintWithHistory | null;
  initialError?: string | null;
}) {
  const [queryId, setQueryId] = useState(initialId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [complaint, setComplaint] = useState<ComplaintWithHistory | null>(
    initialComplaint
  );
  const [showingDemo, setShowingDemo] = useState(false);

  const performLookup = useCallback(
    async (idToSearch: string) => {
      const trimmed = idToSearch.trim();
      if (!trimmed) {
        setError("Please enter a Complaint ID (e.g., VH-2026-A1B2C3).");
        return;
      }

      if (!isConfigured) {
        setError(
          "Database configuration is unavailable. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to look up saved complaints."
        );
        return;
      }

      if (!isAuthenticated) {
        setError(
          "Please sign in to search and view your private complaint records."
        );
        return;
      }

      setLoading(true);
      setError(null);
      setShowingDemo(false);

      try {
        const res = await fetch(
          `/api/complaints/track?id=${encodeURIComponent(trimmed)}`
        );
        const payload = await res.json();

        if (!res.ok) {
          setComplaint(null);
          setError(payload.error || "Complaint not found.");
          return;
        }

        setComplaint(payload.complaint);
      } catch {
        setError("Network error while looking up complaint status.");
      } finally {
        setLoading(false);
      }
    },
    [isAuthenticated, isConfigured]
  );

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    performLookup(queryId);
  }

  return (
    <div className="space-y-6">
      {/* Search Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-5">
        <form onSubmit={handleSearchSubmit} className="space-y-3">
          <label
            htmlFor="track-complaint-id"
            className="block text-sm font-semibold text-slate-800"
          >
            Enter Complaint ID
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="track-complaint-id"
              type="text"
              value={queryId}
              onChange={(e) => setQueryId(e.target.value)}
              placeholder="e.g. VH-2026-A3F9B2 or Complaint UUID"
              className="flex-1 px-4 py-3 rounded-xl border border-slate-300 font-mono text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-base hover:bg-blue-700 transition disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Searching...
                </>
              ) : (
                <>
                  <Search className="w-5 h-5" />
                  Track Status
                </>
              )}
            </button>
          </div>
        </form>

        {/* Quick-select user's own recent complaint IDs */}
        {isAuthenticated && recentCodes.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-500 mb-2">
              Your Recent Complaint IDs:
            </p>
            <div className="flex flex-wrap gap-2">
              {recentCodes.map((item) => (
                <button
                  key={item.tracking_code}
                  type="button"
                  onClick={() => {
                    setQueryId(item.tracking_code);
                    performLookup(item.tracking_code);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-semibold transition cursor-pointer"
                >
                  <span className="font-mono">{item.tracking_code}</span>
                  <span className="text-blue-600 max-w-[160px] truncate">
                    &mdash; {item.title}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Unauthenticated / Unconfigured Privacy Prompt */}
        {!isAuthenticated && (
          <div className="rounded-xl bg-blue-50 border border-blue-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div className="text-sm text-blue-950">
                <p className="font-semibold">
                  {isConfigured
                    ? "Sign in required to track real complaints"
                    : "Database not configured — Sample Demo available"}
                </p>
                <p className="text-xs text-blue-800 mt-0.5">
                  {isConfigured
                    ? "To protect citizen privacy, only the registering user or an authorized administrator can view private complaint records."
                    : "Live complaint tracking requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY. You can still preview the tracker workflow using the Sample Demo."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isConfigured && (
                <Link
                  href={`/login?redirect=${encodeURIComponent(
                    queryId ? `/track?id=${queryId}` : "/track"
                  )}`}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition"
                >
                  Sign In
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setShowingDemo(true);
                  setComplaint(SAMPLE_DEMO_COMPLAINT);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-blue-200 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                View Sample Demo
              </button>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-2.5 text-sm text-rose-800"
          >
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Tracked Complaint Details */}
      {complaint && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          {showingDemo && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs font-semibold text-amber-900">
              SAMPLE DATA PREVIEW: This is illustrative demonstration data, not
              a live citizen record.
            </div>
          )}

          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-sm font-bold px-3 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200">
                  {complaint.tracking_code}
                </span>
                <CategoryBadge category={complaint.category} />
                <StatusBadge status={complaint.status} />
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
                {complaint.title}
              </h2>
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Complaint Description
              </p>
              <p className="text-sm text-slate-800 leading-relaxed">
                {complaint.description}
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-600" />
                Location
              </p>
              <p className="text-sm text-slate-800">
                {complaint.street}, {complaint.locality}
              </p>
              <p className="text-sm text-slate-700">
                {complaint.city ? `${complaint.city}, ` : ""}
                {complaint.district}, {complaint.state}
              </p>
              {complaint.landmark && (
                <p className="text-xs text-slate-500">
                  Landmark: {complaint.landmark}
                </p>
              )}
            </div>
          </div>

          <StatusProgress
            currentStatus={complaint.status}
            history={complaint.history}
          />
        </div>
      )}
    </div>
  );
}
