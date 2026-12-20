"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Search, UserPlus } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { getCountryLabel } from "@/lib/utils";
import type { Profile } from "@/types/database";

export default function DiscoverPage() {
  const supabase = useMemo(() => createClient(), []);
  const [me, setMe] = useState<Profile | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(false);
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());
  const [intro, setIntro] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const [{ data: profile }, { data: outgoing }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", data.user.id).single(),
        supabase
          .from("message_requests")
          .select("recipient_id")
          .eq("sender_id", data.user.id)
          .in("status", ["pending", "accepted"]),
      ]);
      if (profile) setMe(profile as Profile);
      setSentIds(new Set((outgoing ?? []).map((r) => r.recipient_id)));
    });
  }, [supabase]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim() || !me) return;
    setLoading(true);
    setFeedback(null);
    try {
      const q = query.trim().toLowerCase();
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .neq("id", me.id)
        .eq("status", "active")
        .or(`username.ilike.%${q}%,display_name.ilike.%${q}%`)
        .limit(20);

      if (error) {
        setFeedback(error.message);
        return;
      }
      setResults((data ?? []) as Profile[]);
      if (!data || data.length === 0) {
        setFeedback("No matching users found.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function sendRequest(recipient: Profile) {
    if (!me) return;
    setFeedback(null);
    const { error } = await supabase.from("message_requests").insert({
      sender_id: me.id,
      recipient_id: recipient.id,
      intro_message: (intro[recipient.id] || "").trim(),
    });
    if (error) {
      setFeedback(error.message);
      return;
    }
    await supabase.from("notifications").insert({
      user_id: recipient.id,
      actor_id: me.id,
      type: "message_request",
      title: "New message request",
      body: `${me.display_name} (@${me.username}) wants to connect.`,
      link_url: "/requests",
    });
    setSentIds((prev) => new Set(prev).add(recipient.id));
    setFeedback(`Request sent to @${recipient.username}.`);
  }

  return (
    <AppShell isAdmin={me?.role === "admin"}>
      <div className="safe-top flex-1 overflow-y-auto px-4 py-6 pb-24 sm:px-6">
        <div className="mx-auto max-w-2xl space-y-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Discover</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Search by username to send a private message request. Conversations
              begin only after your request is accepted.
            </p>
          </div>

          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search @username or name…"
                className="pl-9"
              />
            </div>
            <Button type="submit" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Search"}
            </Button>
          </form>

          {feedback && (
            <div className="rounded-xl border border-border bg-secondary/60 px-4 py-2.5 text-xs text-foreground">
              {feedback}
            </div>
          )}

          <div className="space-y-3">
            {results.map((person) => {
              const alreadySent = sentIds.has(person.id);
              return (
                <div
                  key={person.id}
                  className="rounded-2xl border border-border bg-card p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Avatar
                        src={person.avatar_url}
                        name={person.display_name}
                        size="lg"
                        online={person.is_online}
                      />
                      <div>
                        <p className="font-semibold">{person.display_name}</p>
                        <p className="text-xs text-muted-foreground">
                          @{person.username}
                        </p>
                        <Badge className="mt-1">
                          {getCountryLabel(person.country)}
                        </Badge>
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant={alreadySent ? "outline" : "default"}
                      disabled={alreadySent}
                      onClick={() => sendRequest(person)}
                    >
                      <UserPlus className="h-4 w-4" />
                      {alreadySent ? "Requested" : "Send request"}
                    </Button>
                  </div>

                  {person.bio && (
                    <p className="mt-2.5 text-xs text-muted-foreground">
                      {person.bio}
                    </p>
                  )}

                  {!alreadySent && (
                    <Input
                      className="mt-3 h-9 text-xs"
                      placeholder="Optional intro message…"
                      value={intro[person.id] || ""}
                      onChange={(e) =>
                        setIntro((prev) => ({
                          ...prev,
                          [person.id]: e.target.value,
                        }))
                      }
                      maxLength={300}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
