import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { Conversation, Profile } from "@/types/database";

export async function getAuthenticatedContext() {
  const supabase = createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth/login");
  }

  const [{ data: profile }, pendingRes, unreadRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase
      .from("message_requests")
      .select("id", { count: "exact", head: true })
      .eq("recipient_id", user.id)
      .eq("status", "pending"),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false),
  ]);

  if (!profile) {
    redirect("/auth/login");
  }

  return {
    supabase,
    user,
    profile: profile as Profile,
    pendingRequests: pendingRes.count ?? 0,
    unreadNotifications: unreadRes.count ?? 0,
  };
}

export async function getUserConversations(
  userId: string
): Promise<Conversation[]> {
  const supabase = createServerSupabaseClient();

  const { data: memberships } = await supabase
    .from("conversation_members")
    .select("conversation_id")
    .eq("user_id", userId);

  const convIds = (memberships ?? []).map((m) => m.conversation_id);
  if (convIds.length === 0) return [];

  const [{ data: convs }, { data: allMembers }] = await Promise.all([
    supabase
      .from("conversations")
      .select("*")
      .in("id", convIds)
      .order("last_message_at", { ascending: false }),
    supabase
      .from("conversation_members")
      .select("conversation_id, user_id, profile:profiles(*)")
      .in("conversation_id", convIds)
      .neq("user_id", userId),
  ]);

  const peerMap = new Map<string, Profile>();
  for (const row of allMembers ?? []) {
    const p = Array.isArray(row.profile) ? row.profile[0] : row.profile;
    if (p) peerMap.set(row.conversation_id, p as Profile);
  }

  return (convs ?? []).map((conv) => ({
    ...(conv as Conversation),
    other_member: peerMap.get(conv.id),
  }));
}
