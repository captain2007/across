import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const subscribeSchema = z.object({
  provider: z.enum(["web_push", "fcm"]).default("web_push"),
  endpoint: z.string().url().or(z.string().min(10)),
  p256dh: z.string().optional(),
  authKey: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = subscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
    }

    const { error } = await supabase.from("push_subscriptions").upsert(
      {
        user_id: user.id,
        provider: parsed.data.provider,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.p256dh ?? null,
        auth_key: parsed.data.authKey ?? null,
        user_agent: request.headers.get("user-agent")?.slice(0, 240) ?? null,
      },
      { onConflict: "endpoint" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await supabase
      .from("user_settings")
      .update({ push_enabled: true })
      .eq("user_id", user.id);

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Subscription failed" },
      { status: 500 }
    );
  }
}
