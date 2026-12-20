import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  const startedAt = Date.now();
  let databaseOk = false;
  let errorMessage: string | null = null;

  try {
    const supabase = createServerSupabaseClient();
    const { error } = await supabase
      .from("profiles")
      .select("id", { head: true, count: "exact" })
      .limit(1);
    databaseOk = !error;
    if (error) errorMessage = error.message;
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : "Database check failed";
  }

  return NextResponse.json({
    status: databaseOk ? "healthy" : "degraded",
    service: "ACROSS",
    region: process.env.VERCEL_REGION || process.env.NEXT_PUBLIC_DEPLOYMENT_REGION || "local",
    database: databaseOk ? "connected" : "unreachable",
    latencyMs: Date.now() - startedAt,
    pushConfigured: Boolean(
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
    ),
    fcmConfigured: Boolean(process.env.FCM_SERVER_KEY),
    timestamp: new Date().toISOString(),
    error: errorMessage,
  });
}
