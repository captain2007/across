"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, Loader2, LogOut, Save, ShieldCheck, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useTheme } from "@/components/theme-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { COUNTRY_OPTIONS } from "@/lib/utils";
import { compressImageIfNeeded } from "@/lib/utils/media";
import { profileUpdateSchema } from "@/lib/validators";
import type { Profile, ProfileVisibility } from "@/types/database";

const AVATARS_BUCKET = process.env.NEXT_PUBLIC_AVATARS_BUCKET || "across-avatars";

export default function ProfilePage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { theme, setTheme } = useTheme();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [country, setCountry] = useState("IN");
  const [visibility, setVisibility] = useState<ProfileVisibility>("everyone");
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const { data: row } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", data.user.id)
        .single();
      if (row) {
        const p = row as Profile;
        setProfile(p);
        setUsername(p.username);
        setDisplayName(p.display_name);
        setBio(p.bio || "");
        setCountry(p.country || "IN");
        setVisibility(p.visibility);
      }
    });
  }, [supabase]);

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !profile) return;

    setUploadingAvatar(true);
    setMessage(null);
    try {
      const compressed = await compressImageIfNeeded(file);
      const ext = compressed.name.split(".").pop() || "jpg";
      const path = `${profile.id}/avatar-${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from(AVATARS_BUCKET)
        .upload(path, compressed, { upsert: true });
      if (uploadErr) throw uploadErr;

      const { data: urlData } = supabase.storage
        .from(AVATARS_BUCKET)
        .getPublicUrl(path);

      await supabase
        .from("profiles")
        .update({ avatar_url: urlData.publicUrl })
        .eq("id", profile.id);

      setProfile({ ...profile, avatar_url: urlData.publicUrl });
      setMessage("Profile picture updated.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not upload avatar.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setMessage(null);

    const parsed = profileUpdateSchema.safeParse({
      username,
      display_name: displayName,
      bio,
      country,
      visibility,
    });
    if (!parsed.success) {
      setMessage(parsed.error.issues[0]?.message || "Invalid profile details.");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update(parsed.data)
        .eq("id", profile.id);

      if (error) {
        setMessage(error.message);
        return;
      }
      setProfile({ ...profile, ...parsed.data });
      setMessage("Profile saved.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    if (profile) {
      await supabase
        .from("profiles")
        .update({ is_online: false, last_seen: new Date().toISOString() })
        .eq("id", profile.id);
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
    <AppShell isAdmin={profile?.role === "admin"}>
      <div className="safe-top flex-1 overflow-y-auto px-4 py-6 pb-24 sm:px-6">
        <div className="mx-auto max-w-xl space-y-6">
          <h1 className="text-2xl font-semibold tracking-tight">Your profile</h1>

          <div className="flex items-center gap-4 rounded-2xl border border-border bg-card p-5">
            <div className="relative">
              <Avatar
                src={profile?.avatar_url}
                name={displayName || profile?.display_name || "A"}
                size="xl"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploadingAvatar}
                className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow"
                aria-label="Change profile picture"
              >
                {uploadingAvatar ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="h-3.5 w-3.5" />
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleAvatarChange}
              />
            </div>
            <div>
              <p className="text-base font-semibold">{displayName || "—"}</p>
              <p className="text-xs text-muted-foreground">@{username || "—"}</p>
              {profile?.created_at && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Joined {new Date(profile.created_at).toLocaleDateString()}
                </p>
              )}
            </div>
          </div>

          <form
            onSubmit={handleSave}
            className="space-y-4 rounded-2xl border border-border bg-card p-5"
          >
            {message && (
              <div className="rounded-xl bg-secondary px-3.5 py-2 text-xs text-foreground">
                {message}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Username
              </label>
              <Input
                value={username}
                onChange={(e) =>
                  setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Display name
              </label>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Bio</label>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={3}
                maxLength={200}
                className="flex w-full rounded-xl border border-input bg-background px-3.5 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Country
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Profile visibility
                </label>
                <select
                  value={visibility}
                  onChange={(e) =>
                    setVisibility(e.target.value as ProfileVisibility)
                  }
                  className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value="everyone">Everyone</option>
                  <option value="connections">Connections only</option>
                  <option value="nobody">Hidden from search</option>
                </select>
              </div>
            </div>

            <Button type="submit" disabled={saving}>
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save changes
            </Button>
          </form>

          {/* Settings moved cleanly to the bottom of Profile */}
          <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
            <h2 className="text-base font-semibold tracking-tight">Settings</h2>

            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Appearance</p>
              <div className="flex flex-wrap gap-2">
                {(["light", "dark", "system"] as const).map((mode) => (
                  <Button
                    key={mode}
                    type="button"
                    variant={theme === mode ? "default" : "outline"}
                    size="sm"
                    onClick={() => setTheme(mode)}
                    className="capitalize"
                  >
                    {mode}
                  </Button>
                ))}
              </div>
            </div>

            {profile?.role === "admin" && (
              <Link href="/admin" className="block">
                <Button type="button" variant="secondary" className="w-full justify-start">
                  <ShieldCheck className="h-4 w-4" />
                  Open Admin Dashboard
                </Button>
              </Link>
            )}

            <div className="flex flex-wrap gap-3 border-t border-border pt-4">
              <Button type="button" variant="outline" onClick={handleLogout}>
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={handleDeleteAccount}
                disabled={deleting}
              >
                <Trash2 className="h-4 w-4" />
                {deleting ? "Deleting…" : "Delete account"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
