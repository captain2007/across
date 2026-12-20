"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, MessageCircle, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { getCountryLabel } from "@/lib/utils";
import type { MessageRequest, Profile } from "@/types/database";

export default function RequestsPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [me, setMe] = useState<Profile | null>(null);
  const [tab, setTab] = useState<"incoming" | "sent" | "accepted">("incoming");
  const [requests, setRequests] = useState<MessageRequest[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;

    const [{ data: profile }, { data: rows }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", auth.user.id).single(),
      supabase
        .from("message_requests")
        .select(
          "*, sender:profiles!message_requests_sender_id_fkey(*), recipient:profiles!message_requests_recipient_id_fkey(*)"
        )
        .or(`sender_id.eq.${auth.user.id},recipient_id.eq.${auth.user.id}`)
        .order("updated_at", { ascending: false }),
    ]);

    if (profile) setMe(profile as Profile);
    setRequests((rows ?? []) as MessageRequest[]);
  }, [supabase]);

  useEffect(() => {
    load();
  }, [load]);

  async function accept(req: MessageRequest) {
    setBusyId(req.id);
    setError(null);
    try {
      const { data: convId, error: rpcErr } = await supabase.rpc(
        "accept_message_request",
        { p_request_id: req.id }
      );
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      if (convId) {
        router.push(`/chat/${convId}`);
        return;
      }
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function updateStatus(reqId: string, status: "declined" | "cancelled") {
    setBusyId(reqId);
    setError(null);
    try {
      const { error: updErr } = await supabase
        .from("message_requests")
        .update({ status })
        .eq("id", reqId);
      if (updErr) setError(updErr.message);
      await load();
    } finally {
      setBusyId(null);
    }
  }

  const incoming = requests.filter(
    (r) => r.recipient_id === me?.id && r.status === "pending"
  );
  const sent = requests.filter(
    (r) => r.sender_id === me?.id && r.status === "pending"
  );
  const accepted = requests.filter((r) => r.status === "accepted");

  const activeList =
    tab === "incoming" ? incoming : tab === "sent" ? sent : accepted;

  return (
    <AppShell isAdmin={me?.role === "admin"} pendingRequests={incoming.length}>
      <div className="safe-top flex-1 overflow-y-auto px-4 py-6 pb-24 sm:px-6">
        <div className="mx-auto max-w-2xl space-y-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Message requests
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage incoming invitations, outgoing requests, and accepted
              connections.
            </p>
          </div>

          <div className="flex gap-2 rounded-2xl border border-border bg-card p-1">
            {(
              [
                ["incoming", `Incoming (${incoming.length})`],
                ["sent", `Sent (${sent.length})`],
                ["accepted", `Accepted (${accepted.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex-1 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                  tab === key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {error && (
            <div className="rounded-xl bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
              {error}
            </div>
          )}

          {activeList.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
              No {tab} requests right now.
            </div>
          ) : (
            <div className="space-y-3">
              {activeList.map((req) => {
                const other =
                  req.sender_id === me?.id ? req.recipient : req.sender;
                return (
                  <div
                    key={req.id}
                    className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <Avatar
                        src={other?.avatar_url}
                        name={other?.display_name || "User"}
                      />
                      <div>
                        <p className="text-sm font-semibold">
                          {other?.display_name || "User"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          @{other?.username} · {getCountryLabel(other?.country || "")}
                        </p>
                        {req.intro_message && (
                          <p className="mt-1.5 text-xs text-foreground/85">
                            “{req.intro_message}”
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {tab === "incoming" && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => accept(req)}
                            disabled={busyId === req.id}
                          >
                            <Check className="h-4 w-4" />
                            Accept
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => updateStatus(req.id, "declined")}
                            disabled={busyId === req.id}
                          >
                            <X className="h-4 w-4" />
                            Decline
                          </Button>
                        </>
                      )}
                      {tab === "sent" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => updateStatus(req.id, "cancelled")}
                          disabled={busyId === req.id}
                        >
                          Cancel
                        </Button>
                      )}
                      {tab === "accepted" && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => router.push("/chat")}
                        >
                          <MessageCircle className="h-4 w-4" />
                          Open chat
                        </Button>
                      )}
                      {tab === "accepted" && <Badge variant="success">Connected</Badge>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
