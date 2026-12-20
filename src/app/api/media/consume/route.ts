import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const MEDIA_BUCKET = process.env.NEXT_PUBLIC_MEDIA_BUCKET || "across-media";

const consumeSchema = z.object({
  attachmentId: z.string().uuid(),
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
    const parsed = consumeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid attachment ID" }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const { data: rows, error } = await admin.rpc("consume_disappearing_media", {
      p_attachment_id: parsed.data.attachmentId,
      p_viewer_id: user.id,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const result = Array.isArray(rows) ? rows[0] : rows;
    if (!result || !result.allowed) {
      return NextResponse.json(
        {
          allowed: false,
          reason: result?.reason || "Media is no longer available.",
          isExhausted: result?.is_exhausted ?? true,
          viewCount: result?.view_count ?? 0,
          maxViews: result?.max_views ?? null,
        },
        { status: 403 }
      );
    }

    // Short-lived signed URL: 60s for disappearing media, 15m for keep_in_chat
    const ttlSeconds = result.disappearing_mode === "keep_in_chat" ? 900 : 60;
    const { data: signed, error: signErr } = await admin.storage
      .from(MEDIA_BUCKET)
      .createSignedUrl(result.storage_path, ttlSeconds);

    if (signErr || !signed?.signedUrl) {
      return NextResponse.json(
        { error: signErr?.message || "Failed to generate signed URL" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      allowed: true,
      signedUrl: signed.signedUrl,
      mimeType: result.mime_type,
      disappearingMode: result.disappearing_mode,
      viewCount: result.view_count,
      maxViews: result.max_views,
      remainingViews: result.remaining_views,
      isExhausted: result.is_exhausted,
      expiresInSeconds: ttlSeconds,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to open media" },
      { status: 500 }
    );
  }
}
