import { Check, Clock, XCircle } from "lucide-react";
import {
  ACTIVE_PROGRESS_STEPS,
  STATUS_STYLES,
  type ComplaintStatus,
} from "@/lib/constants";
import type { ComplaintHistory } from "@/lib/types";

export function StatusProgress({
  currentStatus,
  history,
}: {
  currentStatus: ComplaintStatus;
  history: ComplaintHistory[];
}) {
  const isRejected = currentStatus === "Rejected";
  const activeStepIndex = ACTIVE_PROGRESS_STEPS.indexOf(currentStatus);

  return (
    <div className="space-y-6">
      {/* Visual Progress Indicator */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
          <div>
            <p className="text-xs uppercase tracking-wider font-semibold text-slate-500">
              Current Complaint Progress
            </p>
            <p className="text-sm text-slate-600 mt-0.5">
              {STATUS_STYLES[currentStatus]?.description}
            </p>
          </div>
          {isRejected && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-100 text-rose-800 text-xs font-semibold">
              <XCircle className="w-4 h-4" />
              Complaint Rejected
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          {ACTIVE_PROGRESS_STEPS.map((step, index) => {
            const reached = !isRejected && activeStepIndex >= index;
            const isCurrent = !isRejected && activeStepIndex === index;

            return (
              <div
                key={step}
                className={`relative rounded-xl border p-3.5 transition ${
                  isCurrent
                    ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                    : reached
                    ? "bg-blue-50 text-blue-900 border-blue-200"
                    : "bg-white text-slate-400 border-slate-200"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                      isCurrent
                        ? "bg-white text-blue-600"
                        : reached
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    {reached && !isCurrent ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      index + 1
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{step}</p>
                    <p
                      className={`text-xs ${
                        isCurrent
                          ? "text-blue-100"
                          : reached
                          ? "text-blue-700"
                          : "text-slate-400"
                      }`}
                    >
                      {isCurrent
                        ? "Current Stage"
                        : reached
                        ? "Completed"
                        : "Pending"}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Status History Timeline */}
      <div>
        <h3 className="text-base font-semibold text-slate-900 mb-3">
          Status History &amp; Administrative Updates
        </h3>
        {history.length === 0 ? (
          <p className="text-sm text-slate-500 bg-slate-50 rounded-xl border border-slate-200 p-4">
            No status updates logged yet.
          </p>
        ) : (
          <ol className="relative border-l-2 border-blue-200 ml-3 space-y-5">
            {history.map((entry) => (
              <li key={entry.id} className="ml-6">
                <span className="absolute -left-[9px] mt-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 ring-4 ring-white" />
                <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      {entry.previous_status ? (
                        <span className="text-xs font-medium text-slate-500">
                          {entry.previous_status} &rarr;
                        </span>
                      ) : null}
                      <span className="text-sm font-bold text-slate-900">
                        {entry.new_status}
                      </span>
                    </div>
                    <time className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <Clock className="w-3.5 h-3.5" />
                      {new Date(entry.updated_at).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </time>
                  </div>
                  {entry.admin_comment && (
                    <p className="mt-2 text-sm text-slate-700 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                      <span className="font-semibold text-slate-800">
                        Comment:{" "}
                      </span>
                      {entry.admin_comment}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
