import { NextResponse } from "next/server";
import webpush from "web-push";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const sendPushSchema = z.object({
  recipientId: z.string().uuid(),
  title: z.string().min(1).max(80),
  url: z.string().min(1).max(200).default("/notifications"),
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

    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT || "mailto:admin@across.app";

    if (!publicKey || !privateKey) {
      return NextResponse.json({
        delivered: 0,
        skipped: true,
        reason: "VAPID keys not configured; relying on in-app notifications.",
      });
    }

    const body = await request.json();
    const parsed = sendPushSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid push payload" }, { status: 400 });
    }

    webpush.setVapidDetails(subject, publicKey, privateKey);

    const admin = createAdminSupabaseClient();
    const { data: subs } = await admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth_key, provider")
      .eq("user_id", parsed.data.recipientId)
      .eq("provider", "web_push");

    if (!subs || subs.length === 0) {
      return NextResponse.json({ delivered: 0, skipped: true });
    }

    // Privacy-by-default: generic body text without exposing message contents
    const payload = JSON.stringify({
      title: parsed.data.title,
      body: "Open ACROSS to view your update.",
      url: parsed.data.url,
      tag: "across-update",
    });

    let delivered = 0;
    for (const sub of subs) {
      if (!sub.p256dh || !sub.auth_key) continue;
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth_key },
          },
          payload
        );
        delivered += 1;
      } catch {
        // Remove stale or expired subscription
        await admin.from("push_subscriptions").delete().eq("id", sub.id);
      }
    }

    return NextResponse.json({ delivered });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Push dispatch failed" },
      { status: 500 }
    );
  }
}
