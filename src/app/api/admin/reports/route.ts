import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const updateReportSchema = z.object({
  reportId: z.string().uuid(),
  status: z.enum(["open", "reviewing", "resolved", "dismissed"]),
  adminNotes: z.string().max(1000).optional(),
});

export async function PATCH(request: Request) {
  try {
    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role, status")
      .eq("id", user.id)
      .single();

    if (!profile || profile.role !== "admin" || profile.status !== "active") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = updateReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid report update" }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const { error } = await admin
      .from("user_reports")
      .update({
        status: parsed.data.status,
        admin_notes: parsed.data.adminNotes ?? null,
        resolved_by: ["resolved", "dismissed"].includes(parsed.data.status)
          ? user.id
          : null,
        resolved_at: ["resolved", "dismissed"].includes(parsed.data.status)
          ? new Date().toISOString()
          : null,
      })
      .eq("id", parsed.data.reportId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await admin.from("admin_audit_logs").insert({
      admin_id: user.id,
      action: "update_report_status",
      target_type: "report",
      target_id: parsed.data.reportId,
      metadata: { status: parsed.data.status },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update report" },
      { status: 500 }
    );
  }
}
