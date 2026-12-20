"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/database";

export default function SettingsPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { theme, setTheme } = useTheme();
  const [me, setMe] = useState<Profile | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const { data: profile } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", data.user.id)
        .single();
      if (profile) setMe(profile as Profile);
    });
  }, [supabase]);

  async function handleLogout() {
    if (me) {
      await supabase
        .from("profiles")
        .update({ is_online: false, last_seen: new Date().toISOString() })
        .eq("id", me.id);
    }
    await supabase.auth.signOut();
    router.push("/auth/login");
    router.refresh();
  }

  async function handleDeleteAccount() {
    const confirmed = window.confirm(
      "Permanently delete your ACROSS account and messages? This cannot be undone."
    );
    if (!confirmed) return;
    setDeleting(true);
    try {
      const res = await fetch("/api/account/delete", { method: "POST" });
      if (res.ok) {
        await supabase.auth.signOut();
        router.push("/");
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AppShell isAdmin={me?.role === "admin"}>
      <div className="safe-top flex-1 overflow-y-auto px-4 py-6 pb-24 sm:px-6">
        <div className="mx-auto max-w-xl space-y-6">
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

          <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <h2 className="text-sm font-semibold">Appearance</h2>
            <div className="flex gap-2">
              {(["light", "dark", "system"] as const).map((mode) => (
                <Button
                  key={mode}
                  variant={theme === mode ? "default" : "outline"}
                  size="sm"
                  onClick={() => setTheme(mode)}
                  className="capitalize"
                >
                  {mode}
                </Button>
              ))}
            </div>
          </section>

          <section className="space-y-2 rounded-2xl border border-border bg-card p-5">
            <h2 className="text-sm font-semibold">Privacy & Transparency</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              ACROSS encrypts data in transit and at rest. Messages are not
              end-to-end encrypted in this version so authorized administrators
              can moderate reports.
            </p>
            <Link
              href="/privacy"
              className="inline-block text-xs font-medium text-primary hover:underline"
            >
              Read full Privacy & Transparency Policy
            </Link>
          </section>

          <section className="flex flex-wrap gap-3 rounded-2xl border border-border bg-card p-5">
            <Button variant="outline" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
              Sign out
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteAccount}
              disabled={deleting}
            >
              <Trash2 className="h-4 w-4" />
              {deleting ? "Deleting…" : "Delete account"}
            </Button>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
