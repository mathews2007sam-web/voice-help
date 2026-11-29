"use client";

import { useCallback, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Filter,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
} from "lucide-react";
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  type ComplaintStatus,
} from "@/lib/constants";
import type { ComplaintWithHistory } from "@/lib/types";
import { CategoryBadge, StatusBadge } from "./StatusBadge";
import { StatusProgress } from "./StatusProgress";

export function AdminDashboardClient({
  initialComplaints,
}: {
  initialComplaints: ComplaintWithHistory[];
}) {
  const [complaints, setComplaints] =
    useState<ComplaintWithHistory[]>(initialComplaints);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialComplaints[0]?.id ?? null
  );

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const selectedComplaint =
    complaints.find((c) => c.id === selectedId) ?? complaints[0] ?? null;

  const [nextStatus, setNextStatus] = useState<ComplaintStatus>(
    selectedComplaint?.status ?? "Under Review"
  );
  const [adminComment, setAdminComment] = useState("");
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateSuccess, setUpdateSuccess] = useState<string | null>(null);

  function handleSelectComplaint(item: ComplaintWithHistory) {
    setSelectedId(item.id);
    setNextStatus(item.status);
    setAdminComment("");
    setUpdateError(null);
    setUpdateSuccess(null);
  }

  const fetchFilteredComplaints = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (categoryFilter !== "All") params.set("category", categoryFilter);
      if (statusFilter !== "All") params.set("status", statusFilter);

      const res = await fetch(`/api/admin/complaints?${params.toString()}`);
      const payload = await res.json();
      if (!res.ok) {
        setListError(payload.error || "Failed to load complaints.");
        return;
      }

      const list = (payload.complaints as ComplaintWithHistory[]) ?? [];
      setComplaints(list);
      if (list.length > 0 && !list.some((c) => c.id === selectedId)) {
        setSelectedId(list[0].id);
      }
    } catch {
      setListError("Network error while refreshing complaints.");
    } finally {
      setLoadingList(false);
    }
  }, [search, categoryFilter, statusFilter, selectedId]);

  async function handleStatusUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedComplaint) return;

    setUpdating(true);
    setUpdateError(null);
    setUpdateSuccess(null);

    try {
      const res = await fetch(
        `/api/admin/complaints/${selectedComplaint.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: nextStatus,
            admin_comment: adminComment.trim(),
          }),
        }
      );

      const payload = await res.json();
      if (!res.ok) {
        setUpdateError(payload.error || "Failed to update complaint status.");
        return;
      }

      const updated = payload.complaint as ComplaintWithHistory;
      setComplaints((prev) =>
        prev.map((item) =>
          item.id === updated.id
            ? { ...item, ...updated, citizen: item.citizen }
            : item
        )
      );
      setAdminComment("");
      setUpdateSuccess(
        `Status updated to "${updated.status}" and logged to complaint history.`
      );
    } catch {
      setUpdateError("Network error while saving status update.");
    } finally {
      setUpdating(false);
    }
  }

  const totalCount = complaints.length;
  const pendingReviewCount = complaints.filter(
    (c) => c.status === "Submitted" || c.status === "Under Review"
  ).length;
  const inProgressCount = complaints.filter(
    (c) => c.status === "In Progress"
  ).length;
  const resolvedCount = complaints.filter(
    (c) => c.status === "Resolved"
  ).length;

  return (
    <div className="space-y-6">
      {/* Top Admin Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Filtered Complaints
          </p>
          <p className="text-3xl font-extrabold text-slate-900 mt-2">
            {totalCount}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Submitted / Review
          </p>
          <p className="text-3xl font-extrabold text-blue-600 mt-2">
            {pendingReviewCount}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            In Progress
          </p>
          <p className="text-3xl font-extrabold text-indigo-600 mt-2">
            {inProgressCount}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Resolved
          </p>
          <p className="text-3xl font-extrabold text-emerald-600 mt-2">
            {resolvedCount}
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") fetchFilteredComplaints();
              }}
              placeholder="Search Complaint ID (VH-...), title, or area..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
            />
          </div>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:border-blue-600 outline-none"
          >
            <option value="All">All Categories</option>
            {COMPLAINT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:border-blue-600 outline-none"
            >
              <option value="All">All Statuses</option>
              {COMPLAINT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={fetchFilteredComplaints}
              disabled={loadingList}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition disabled:opacity-60 cursor-pointer"
            >
              {loadingList ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Filter className="w-4 h-4" />
              )}
              Apply
            </button>
          </div>
        </div>
      </div>

      {listError && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 flex items-center gap-2.5 text-sm text-rose-800">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>{listError}</span>
        </div>
      )}

      {/* Split View: Complaints Queue & Inspector/Updater */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Citizen Complaints ({complaints.length})
            </h2>
            <button
              type="button"
              onClick={fetchFilteredComplaints}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>

          {complaints.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No complaints match the current search or filter criteria.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {complaints.map((item) => {
                const isSelected = selectedComplaint?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectComplaint(item)}
                    className={`w-full text-left p-4 transition cursor-pointer ${
                      isSelected
                        ? "bg-blue-50/80 border-l-4 border-l-blue-600"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <span className="font-mono text-xs font-bold text-slate-800">
                        {item.tracking_code}
                      </span>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="text-sm font-bold text-slate-900 line-clamp-1">
                      {item.title}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span>{item.category}</span>
                      <span>
                        {new Date(item.created_at).toLocaleDateString("en-IN", {
                          dateStyle: "medium",
                        })}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Inspector & Status Update Panel */}
        <div className="lg:col-span-7">
          {!selectedComplaint ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
              Select a complaint from the list to inspect details and update its
              status.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200">
                      {selectedComplaint.tracking_code}
                    </span>
                    <CategoryBadge category={selectedComplaint.category} />
                    <StatusBadge status={selectedComplaint.status} />
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {selectedComplaint.title}
                  </h2>
                </div>
              </div>

              {/* Citizen & Location Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1">
                  <p className="text-xs font-semibold uppercase text-slate-500 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-blue-600" />
                    Registered Citizen
                  </p>
                  <p className="font-semibold text-slate-900">
                    {selectedComplaint.citizen?.full_name ?? "Citizen"}
                  </p>
                  <p className="text-xs text-slate-600">
                    {selectedComplaint.citizen?.email ?? selectedComplaint.user_id}
                  </p>
                  <p className="text-xs text-slate-500">
                    Language: {selectedComplaint.language}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1">
                  <p className="text-xs font-semibold uppercase text-slate-500 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-blue-600" />
                    Location
                  </p>
                  <p className="text-slate-800">
                    {selectedComplaint.street}, {selectedComplaint.locality}
                  </p>
                  <p className="text-slate-700">
                    {selectedComplaint.city ? `${selectedComplaint.city}, ` : ""}
                    {selectedComplaint.district}, {selectedComplaint.state}
                  </p>
                  {selectedComplaint.landmark && (
                    <p className="text-xs text-slate-500">
                      Landmark: {selectedComplaint.landmark}
                    </p>
                  )}
                </div>
              </div>

              {/* Descriptions */}
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Structured Complaint Description
                  </p>
                  <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                    {selectedComplaint.description}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Original Spoken / Typed Input ({selectedComplaint.language})
                  </p>
                  <p className="text-sm text-slate-700">
                    {selectedComplaint.original_text}
                  </p>
                </div>
              </div>

              {/* Admin Status Update Form */}
              <form
                onSubmit={handleStatusUpdate}
                className="rounded-2xl bg-blue-50/70 border border-blue-200 p-5 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-blue-600" />
                  <h3 className="text-base font-bold text-slate-900">
                    Update Complaint Status (Simulated Admin Action)
                  </h3>
                </div>

                {updateError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{updateError}</span>
                  </div>
                )}

                {updateSuccess && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{updateSuccess}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="admin-next-status"
                      className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
                    >
                      New Status
                    </label>
                    <select
                      id="admin-next-status"
                      value={nextStatus}
                      onChange={(e) =>
                        setNextStatus(e.target.value as ComplaintStatus)
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:border-blue-600 outline-none"
                    >
                      {COMPLAINT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-comment"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
                  >
                    Administrative Comment
                  </label>
                  <textarea
                    id="admin-comment"
                    rows={3}
                    value={adminComment}
                    onChange={(e) => setAdminComment(e.target.value)}
                    placeholder="Add review notes or resolution update visible to the citizen..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:border-blue-600 outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={updating}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition disabled:opacity-60 cursor-pointer"
                >
                  {updating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Saving Status Update...
                    </>
                  ) : (
                    "Save Status Update"
                  )}
                </button>
              </form>

              {/* Complaint History */}
              <StatusProgress
                currentStatus={selectedComplaint.status}
                history={selectedComplaint.history}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
