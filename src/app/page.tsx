import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Languages,
  LogIn,
  MapPin,
  Mic,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import {
  CATEGORY_DESCRIPTIONS,
  COMPLAINT_CATEGORIES,
  SUPPORTED_LANGUAGES,
} from "@/lib/constants";
import { CategoryIcon } from "@/components/StatusBadge";
import { getAuthContext } from "@/lib/supabase/server";

export default async function HomePage() {
  const auth = await getAuthContext();

  return (
    <div className="bg-slate-50">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-blue-50 via-white to-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
          <div className="max-w-3xl mx-auto text-center">
            <div className="inline-flex items-center justify-center mb-5">
              <Logo size="lg" />
            </div>

            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-100/80 text-blue-800 text-xs sm:text-sm font-semibold mb-6">
              <Sparkles className="w-4 h-4 text-blue-600" />
              AI-Powered Multilingual Civic Complaint Assistant
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-tight">
              Your Voice, Your Complaint,{" "}
              <span className="text-blue-600">Your Solution.</span>
            </h1>

            <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl mx-auto">
              VoiceHelp empowers citizens to report civic issues effortlessly
              by speaking in{" "}
              <strong className="text-slate-800">
                Tamil, English, Hindi, or Telugu
              </strong>
              . Our AI structures your complaint accurately, assigns the right
              category, and gives you a unique tracking ID from submission to
              resolution.
            </p>

            {/* Primary CTA Buttons */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
              <Link
                href={auth.user ? "/register-complaint" : "/register"}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-blue-600 text-white font-semibold text-base shadow-md shadow-blue-600/20 hover:bg-blue-700 transition"
              >
                <Mic className="w-5 h-5" />
                Get Started
                <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                href="/track"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white text-blue-700 border-2 border-blue-200 font-semibold text-base hover:bg-blue-50 hover:border-blue-300 transition"
              >
                <Search className="w-5 h-5" />
                Complaint Tracking
              </Link>
            </div>

            {/* Auth Quick Actions */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {auth.user ? (
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition"
                >
                  Open Citizen Dashboard
                  <ArrowRight className="w-4 h-4" />
                </Link>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-100 transition"
                  >
                    <LogIn className="w-4 h-4 text-blue-600" />
                    Login
                  </Link>
                  <Link
                    href="/register"
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-sm font-semibold hover:bg-blue-100 transition"
                  >
                    <UserPlus className="w-4 h-4" />
                    Register
                  </Link>
                </>
              )}
            </div>

            {/* Supported Languages Strip */}
            <div className="mt-10 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl mx-auto">
              {SUPPORTED_LANGUAGES.map((lang) => (
                <div
                  key={lang.value}
                  className="rounded-xl bg-white border border-slate-200 px-3 py-2.5 shadow-2xs"
                >
                  <p className="text-sm font-bold text-slate-900">
                    {lang.nativeLabel}
                  </p>
                  <p className="text-xs text-slate-500">
                    {lang.label} ({lang.locale})
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Designed for Every Citizen
          </h2>
          <p className="mt-2 text-slate-600">
            Speak naturally in your preferred language — VoiceHelp handles
            structuring, categorization, and transparent tracking.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs hover:shadow-md transition">
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
              <Mic className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              Voice-First Input
            </h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Record complaints with a single large microphone button in Tamil,
              English, Hindi, or Telugu, with full manual editing and text
              fallback.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs hover:shadow-md transition">
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
              <Languages className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              Gemini AI Structuring
            </h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Converts spoken complaints into a clear title, professional
              description, and suggested civic category while preserving your
              exact meaning.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs hover:shadow-md transition">
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
              <MapPin className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              Accurate Location Entry
            </h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Capture exact State, District, City/Town, Area, Street, and
              optional landmarks manually — nothing is assumed or fabricated.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs hover:shadow-md transition">
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              Private &amp; Trackable
            </h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Protected by Supabase Row Level Security. Track your Complaint ID
              through every stage with full history and admin comments.
            </p>
          </div>
        </div>
      </section>

      {/* Supported Categories */}
      <section className="bg-white border-y border-slate-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                Supported Civic Categories
              </h2>
              <p className="mt-1 text-slate-600 text-sm sm:text-base">
                AI suggests the most suitable category and you can refine it
                before submission.
              </p>
            </div>
            <Link
              href={auth.user ? "/register-complaint" : "/register"}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700"
            >
              Report an issue now
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {COMPLAINT_CATEGORIES.map((category) => (
              <div
                key={category}
                className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-3"
              >
                <div className="w-9 h-9 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <CategoryIcon category={category} className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {category}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {CATEGORY_DESCRIPTIONS[category]}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="bg-blue-700 rounded-3xl p-8 sm:p-12 text-white shadow-lg">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-center">
            <div className="lg:col-span-2 space-y-4">
              <h2 className="text-2xl sm:text-3xl font-bold">
                From Spoken Words to Structured Action in 4 Simple Steps
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                {[
                  "1. Select Tamil, English, Hindi, or Telugu & speak or type",
                  "2. Review AI-structured title, description & missing details",
                  "3. Enter exact street & locality details manually",
                  "4. Submit & track your unique Complaint ID in real time",
                ].map((step) => (
                  <div
                    key={step}
                    className="flex items-start gap-2.5 bg-blue-800/60 border border-blue-500/40 rounded-xl p-3.5"
                  >
                    <CheckCircle2 className="w-5 h-5 text-blue-200 shrink-0 mt-0.5" />
                    <span className="text-sm font-medium text-blue-50">
                      {step}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white text-slate-900 rounded-2xl p-6 space-y-4">
              <h3 className="text-lg font-bold">Ready to submit a complaint?</h3>
              <p className="text-sm text-slate-600">
                Create a free citizen account to register voice complaints and
                view your personal tracking dashboard.
              </p>
              <div className="flex flex-col gap-2.5">
                <Link
                  href={auth.user ? "/register-complaint" : "/register"}
                  className="w-full text-center px-5 py-3 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700 transition"
                >
                  {auth.user ? "Register New Complaint" : "Create Citizen Account"}
                </Link>
                <Link
                  href="/track"
                  className="w-full text-center px-5 py-3 rounded-xl bg-slate-100 text-slate-800 font-semibold hover:bg-slate-200 transition"
                >
                  Track Existing Complaint
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
