import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    const admin = createAdminSupabaseClient();

    let usernameTaken = false;
    let emailTaken = false;

    if (username.length >= 3) {
      const { data } = await admin
        .from("profiles")
        .select("id")
        .eq("username", username)
        .maybeSingle();
      usernameTaken = Boolean(data);
    }

    if (email && email.includes("@")) {
      const { data: usersPage } = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      emailTaken = Boolean(
        usersPage?.users?.some((u) => (u.email || "").toLowerCase() === email)
      );
    }

    return NextResponse.json({ usernameTaken, emailTaken });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Check failed" },
      { status: 500 }
    );
  }
}
