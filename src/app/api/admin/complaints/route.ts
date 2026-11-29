import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/server";

export async function GET(request: Request) {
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
      { error: "Forbidden: Administrator privileges are required." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search")?.trim() || "";
  const category = searchParams.get("category")?.trim() || "";
  const status = searchParams.get("status")?.trim() || "";

  let query = auth.supabase
    .from("complaints")
    .select(
      `
      *,
      citizen:profiles!complaints_user_id_fkey(full_name, email),
      history:complaint_history(*)
    `
    )
    .order("created_at", { ascending: false });

  if (category && category !== "All") {
    query = query.eq("category", category);
  }

  if (status && status !== "All") {
    query = query.eq("status", status);
  }

  if (search) {
    const safeSearch = search.replace(/[%_,]/g, "");
    query = query.or(
      `tracking_code.ilike.%${safeSearch}%,title.ilike.%${safeSearch}%,locality.ilike.%${safeSearch}%`
    );
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json(
      { error: "Failed to load administrator complaints list.", details: error.message },
      { status: 500 }
    );
  }

  const complaints = (data ?? []).map((row) => ({
    ...row,
    history: Array.isArray(row.history)
      ? [...row.history].sort(
          (a, b) =>
            new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime()
        )
      : [],
  }));

  return NextResponse.json({ complaints });
}
