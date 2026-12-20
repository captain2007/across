import { AppShell } from "@/components/layout/AppShell";
import { ChatClient } from "@/components/chat/ChatClient";
import {
  getAuthenticatedContext,
  getUserConversations,
} from "@/lib/supabase/queries";

export const dynamic = "force-dynamic";

export default async function ConversationPage({
  params,
}: {
  params: { conversationId: string };
}) {
  const { profile, pendingRequests, unreadNotifications } =
    await getAuthenticatedContext();
  const conversations = await getUserConversations(profile.id);

  return (
    <AppShell
      isAdmin={profile.role === "admin"}
      pendingRequests={pendingRequests}
      unreadNotifications={unreadNotifications}
      hideMobileNav
    >
      <ChatClient
        currentUser={profile}
        initialConversations={conversations}
        activeConversationId={params.conversationId}
      />
    </AppShell>
  );
}
