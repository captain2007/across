import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { adminUserActionSchema } from "@/lib/validators";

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

export async function PATCH(request: Request) {
  try {
    const adminUser = await requireAdmin();
    if (!adminUser) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = adminUserActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid action" },
        { status: 400 }
      );
    }

    const { userId, action, reason } = parsed.data;
    if (userId === adminUser.id && action !== "reactivate") {
      return NextResponse.json(
        { error: "Cannot suspend or delete your own admin account." },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();

    if (action === "delete") {
      await admin.from("admin_audit_logs").insert({
        admin_id: adminUser.id,
        action: "admin_delete_user",
        target_type: "user",
        target_id: userId,
        metadata: { reason: reason ?? null },
      });
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ success: true, status: "deleted" });
    }

    const nextStatus = action === "suspend" ? "suspended" : "active";
    const { error } = await admin
      .from("profiles")
      .update({ status: nextStatus })
      .eq("id", userId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await admin.from("admin_audit_logs").insert({
      admin_id: adminUser.id,
      action: action === "suspend" ? "suspend_user" : "reactivate_user",
      target_type: "user",
      target_id: userId,
      metadata: { reason: reason ?? null, status: nextStatus },
    });

    return NextResponse.json({ success: true, status: nextStatus });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Admin action failed" },
      { status: 500 }
    );
  }
}
