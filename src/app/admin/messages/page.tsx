"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatConversationTime } from "@/lib/utils";
import type { Conversation, Message } from "@/types/database";

export default function AdminMessagesPage() {
  const supabase = useMemo(() => createClient(), []);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);

  useEffect(() => {
    supabase
      .from("conversations")
      .select("*")
      .order("last_message_at", { ascending: false })
      .limit(50)
      .then(({ data }) => setConversations((data ?? []) as Conversation[]));
  }, [supabase]);

  async function selectConversation(id: string) {
    setSelectedId(id);
    const { data } = await supabase
      .from("messages")
      .select("*, sender:profiles(username, display_name)")
      .eq("conversation_id", id)
      .order("created_at", { ascending: true })
      .limit(100);
    setMessages((data ?? []) as Message[]);
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-[280px_1fr]">
      <div className="rounded-2xl border border-border bg-card p-2">
        <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
          Recent conversations
        </p>
        <div className="space-y-1">
          {conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => selectConversation(c.id)}
              className={`w-full rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                selectedId === c.id
                  ? "bg-accent text-accent-foreground"
                  : "hover:bg-muted"
              }`}
            >
              <div className="flex justify-between gap-2">
                <span className="truncate font-medium">
                  {c.id.slice(0, 8)}…
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {formatConversationTime(c.last_message_at)}
                </span>
              </div>
              <p className="mt-0.5 truncate text-muted-foreground">
                {c.last_message_preview || "No messages"}
              </p>
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4">
        <p className="mb-3 text-xs text-muted-foreground">
          Administrative moderation view (disclosed in Privacy & Transparency Policy).
        </p>
        {!selectedId ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            Select a conversation to inspect messages.
          </p>
        ) : messages.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            No messages in this conversation.
          </p>
        ) : (
          <div className="space-y-2.5">
            {messages.map((m) => (
              <div key={m.id} className="rounded-xl border border-border p-3 text-xs">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="font-medium text-foreground">
                    @{m.sender?.username || m.sender_id.slice(0, 6)}
                  </span>
                  <span>{new Date(m.created_at).toLocaleString()}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm">
                  {m.deleted_at ? "(deleted)" : m.body || `[${m.type} attachment]`}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
