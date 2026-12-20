"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Info } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { formatConversationTime } from "@/lib/utils";
import type { NotificationItem, Profile } from "@/types/database";

export default function NotificationsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [me, setMe] = useState<Profile | null>(null);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const [{ data: profile }, { data: rows }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", data.user.id).single(),
        supabase
          .from("notifications")
          .select("*")
          .eq("user_id", data.user.id)
          .order("created_at", { ascending: false })
          .limit(50),
      ]);
      if (profile) setMe(profile as Profile);
      setItems((rows ?? []) as NotificationItem[]);
    });
  }, [supabase]);

  async function markAllRead() {
    if (!me) return;
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", me.id)
      .eq("is_read", false);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  }

  async function enableWebPush() {
    if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) {
      setPushStatus("Browser push notifications are unavailable here. In-site alerts remain active.");
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setPushStatus("Notification permission was not granted.");
      return;
    }

    const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidPublicKey) {
      setPushStatus("Server VAPID keys are not configured yet. In-site alerts are active.");
      return;
    }

    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidPublicKey,
      });
      const json = sub.toJSON();
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "web_push",
          endpoint: json.endpoint,
          p256dh: json.keys?.p256dh,
          authKey: json.keys?.auth,
        }),
      });
      setPushStatus("Browser push notifications enabled (content hidden by default).");
    } catch {
      setPushStatus("Could not register push notifications on this network. In-site alerts remain active.");
    }
  }

  const unread = items.filter((n) => !n.is_read).length;

  return (
    <AppShell isAdmin={me?.role === "admin"} unreadNotifications={unread}>
      <div className="safe-top flex-1 overflow-y-auto px-4 py-6 pb-24 sm:px-6">
        <div className="mx-auto max-w-2xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Real-time in-site alerts for messages, requests, and disappearing media.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={enableWebPush}>
                <Bell className="h-4 w-4" />
                Enable push
              </Button>
              {unread > 0 && (
                <Button variant="secondary" size="sm" onClick={markAllRead}>
                  <CheckCheck className="h-4 w-4" />
                  Mark read
                </Button>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl border border-border bg-secondary/50 p-3.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p>
              On iPhone Safari, push notifications require iOS 16.4+ and adding ACROSS to
              your Home Screen. On networks where push endpoints are restricted (including
              parts of mainland China), this Notification Centre works directly inside the
              browser.
            </p>
          </div>

          {pushStatus && (
            <p className="text-xs font-medium text-primary">{pushStatus}</p>
          )}

          {items.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
              You&apos;re all caught up.
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((n) => (
                <Link
                  key={n.id}
                  href={n.link_url || "/chat"}
                  className={`block rounded-2xl border p-4 transition-colors hover:border-primary/40 ${
                    n.is_read
                      ? "border-border bg-card"
                      : "border-primary/30 bg-accent/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">{n.title}</p>
                    <span className="text-[11px] text-muted-foreground">
                      {formatConversationTime(n.created_at)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{n.body}</p>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
