import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

async function requireAdmin() {
  const supabase = createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, role, status")
    .eq("id", user.id)
    .single();

  if (!profile || profile.role !== "admin" || profile.status !== "active") {
    return null;
  }

  return user;
}

export async function GET() {
  try {
    const adminUser = await requireAdmin();
    if (!adminUser) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const admin = createAdminSupabaseClient();
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const oneDayAgo = new Date(Date.now() - 86400000).toISOString();

    const [
      usersRes,
      activeRes,
      newUsersRes,
      messagesRes,
      dailyMessagesRes,
      requestsRes,
      openReportsRes,
      storageRes,
    ] = await Promise.all([
      admin.from("profiles").select("id", { count: "exact", head: true }),
      admin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .gte("last_seen", oneDayAgo),
      admin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .gte("created_at", sevenDaysAgo),
      admin.from("messages").select("id", { count: "exact", head: true }),
      admin
        .from("messages")
        .select("id", { count: "exact", head: true })
        .gte("created_at", oneDayAgo),
      admin
        .from("message_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      admin
        .from("user_reports")
        .select("id", { count: "exact", head: true })
        .in("status", ["open", "reviewing"]),
      admin.from("message_attachments").select("file_size_bytes"),
    ]);

    const totalStorageBytes = (storageRes.data ?? []).reduce(
      (sum, row) => sum + Number(row.file_size_bytes || 0),
      0
    );

    return NextResponse.json({
      totalUsers: usersRes.count ?? 0,
      activeUsers24h: activeRes.count ?? 0,
      newRegistrations7d: newUsersRes.count ?? 0,
      totalMessages: messagesRes.count ?? 0,
      messages24h: dailyMessagesRes.count ?? 0,
      pendingRequests: requestsRes.count ?? 0,
      openReports: openReportsRes.count ?? 0,
      totalStorageBytes,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Analytics failed" },
      { status: 500 }
    );
  }
}
