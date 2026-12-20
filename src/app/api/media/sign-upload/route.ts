import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { signUploadSchema } from "@/lib/validators";
import {
  ALLOWED_AUDIO_TYPES,
  ALLOWED_IMAGE_TYPES,
  ALLOWED_VIDEO_TYPES,
  MAX_AUDIO_BYTES,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
} from "@/lib/utils/media";

const MEDIA_BUCKET = process.env.NEXT_PUBLIC_MEDIA_BUCKET || "across-media";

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
    const parsed = signUploadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid upload payload" },
        { status: 400 }
      );
    }

    const { conversationId, fileName, mimeType, fileSizeBytes, mediaKind } =
      parsed.data;

    // Verify membership
    const { data: membership } = await supabase
      .from("conversation_members")
      .select("conversation_id")
      .eq("conversation_id", conversationId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!membership) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const baseMime = mimeType.split(";")[0];
    if (
      mediaKind === "image" &&
      (!ALLOWED_IMAGE_TYPES.includes(baseMime) || fileSizeBytes > MAX_IMAGE_BYTES)
    ) {
      return NextResponse.json(
        { error: "Invalid image format or file too large." },
        { status: 400 }
      );
    }
    if (
      mediaKind === "video" &&
      (!ALLOWED_VIDEO_TYPES.includes(baseMime) || fileSizeBytes > MAX_VIDEO_BYTES)
    ) {
      return NextResponse.json(
        { error: "Invalid video format or file too large." },
        { status: 400 }
      );
    }
    if (
      mediaKind === "voice" &&
      (!ALLOWED_AUDIO_TYPES.includes(baseMime) || fileSizeBytes > MAX_AUDIO_BYTES)
    ) {
      return NextResponse.json(
        { error: "Invalid audio format or file too large." },
        { status: 400 }
      );
    }

    const safeExt =
      fileName
        .split(".")
        .pop()
        ?.replace(/[^a-zA-Z0-9]/g, "")
        .slice(0, 8) || "bin";
    const storagePath = `${conversationId}/${randomUUID()}.${safeExt}`;

    const admin = createAdminSupabaseClient();
    const { data, error } = await admin.storage
      .from(MEDIA_BUCKET)
      .createSignedUploadUrl(storagePath);

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Could not create signed upload URL" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      storagePath,
      signedUrl: data.signedUrl,
      token: data.token,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload signing failed" },
      { status: 500 }
    );
  }
}
