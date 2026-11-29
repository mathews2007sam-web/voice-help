import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/server";
import { adminUpdateStatusSchema } from "@/lib/validators";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext();
  if (!auth.configured || !auth.supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!auth.isAdmin) {
    return NextResponse.json(
      { error: "Forbidden: Only authorized administrators can update complaint statuses." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json(
      { error: "Complaint ID is required." },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = adminUpdateStatusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid status update payload.",
      },
      { status: 400 }
    );
  }

  const { data: updatedComplaint, error } = await auth.supabase.rpc(
    "admin_update_complaint_status",
    {
      p_complaint_id: id,
      p_new_status: parsed.data.status,
      p_admin_comment: parsed.data.admin_comment || null,
    }
  );

  if (error) {
    return NextResponse.json(
      {
        error: error.message || "Failed to update complaint status.",
      },
      { status: 400 }
    );
  }

  const { data: history } = await auth.supabase
    .from("complaint_history")
    .select("*")
    .eq("complaint_id", id)
    .order("updated_at", { ascending: true });

  return NextResponse.json({
    complaint: {
      ...updatedComplaint,
      history: history ?? [],
    },
  });
}
