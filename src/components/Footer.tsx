import Link from "next/link";
import { Info } from "lucide-react";

export function Footer() {
  return (
    <footer className="bg-white border-t border-slate-200 mt-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-4 mb-6 flex items-start gap-3">
          <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            <strong className="font-semibold text-slate-900">
              Demonstration Prototype Notice:
            </strong>{" "}
            VoiceHelp is a civic-tech demonstration application. Complaints are
            stored in the VoiceHelp Supabase database with simulated
            administrative status tracking. Direct submission to official
            municipal or government portals is reserved for future authorized
            API integration.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500">
          <p>
            &copy; {new Date().getFullYear()} VoiceHelp &mdash; Your Voice, Your
            Complaint, Your Solution.
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/" className="hover:text-blue-600 transition">
              Home
            </Link>
            <Link href="/register-complaint" className="hover:text-blue-600 transition">
              Register Complaint
            </Link>
            <Link href="/track" className="hover:text-blue-600 transition">
              Track Status
            </Link>
            <Link href="/dashboard" className="hover:text-blue-600 transition">
              Dashboard
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
