import { AlertTriangle, Terminal } from "lucide-react";

export function SetupNotice({
  title = "Backend Configuration Required",
  missingVars,
}: {
  title?: string;
  missingVars: string[];
}) {
  return (
    <div className="max-w-3xl mx-auto my-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-xs">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-3 text-sm text-amber-950">
          <h2 className="text-lg font-bold">{title}</h2>
          <p>
            VoiceHelp connects to a real Supabase PostgreSQL database and Google
            Gemini backend. The following environment variables are not yet
            configured in <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono text-xs">.env.local</code>:
          </p>
          <ul className="list-disc list-inside font-mono text-xs space-y-1 bg-white/80 rounded-xl p-3 border border-amber-200">
            {missingVars.map((v) => (
              <li key={v}>{v}</li>
            ))}
          </ul>
          <div className="flex items-start gap-2 text-xs text-amber-900 bg-amber-100/60 rounded-xl p-3">
            <Terminal className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Copy <code>.env.example</code> to <code>.env.local</code>, add your
              Supabase &amp; Gemini credentials, run{" "}
              <code>supabase/migrations/001_initial_schema.sql</code> in the
              Supabase SQL Editor, and restart the server.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
