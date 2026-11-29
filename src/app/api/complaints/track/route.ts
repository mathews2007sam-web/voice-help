import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/server";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const queryId = searchParams.get("id")?.trim();

  if (!queryId) {
    return NextResponse.json(
      { error: "Please enter a Complaint ID to track." },
      { status: 400 }
    );
  }

  const auth = await getAuthContext();
  if (!auth.configured || !auth.supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured.", missingEnv: auth.missingEnv },
      { status: 503 }
    );
  }

  if (!auth.user) {
    return NextResponse.json(
      { error: "Please log in to track your complaints securely." },
      { status: 401 }
    );
  }

  const isUuid = UUID_REGEX.test(queryId);
  let complaintQuery = auth.supabase.from("complaints").select("*");

  if (isUuid) {
    complaintQuery = complaintQuery.eq("id", queryId);
  } else {
    complaintQuery = complaintQuery.eq("tracking_code", queryId.toUpperCase());
  }

  const { data: complaint, error } = await complaintQuery.maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Unable to query complaint tracking details." },
      { status: 500 }
    );
  }

  // RLS ensures users only see their own complaints (or all if admin).
  // Double-check ownership in server route as defense in depth.
  if (!complaint || (!auth.isAdmin && complaint.user_id !== auth.user.id)) {
    return NextResponse.json(
      {
        error:
          "No complaint found with that ID for your account. Verify the Complaint ID (e.g., VH-2026-XXXXXX) and try again.",
      },
      { status: 404 }
    );
  }

  const { data: history, error: historyError } = await auth.supabase
    .from("complaint_history")
    .select("*")
    .eq("complaint_id", complaint.id)
    .order("updated_at", { ascending: true });

  if (historyError) {
    return NextResponse.json(
      { error: "Failed to load complaint status history." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    complaint: {
      ...complaint,
      history: history ?? [],
    },
  });
}
