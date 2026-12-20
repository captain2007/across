import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Activity,
  FileWarning,
  LayoutDashboard,
  MessageSquare,
  ScrollText,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/auth/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, status")
    .eq("id", user.id)
    .single();

  if (!profile || profile.role !== "admin" || profile.status !== "active") {
    redirect("/chat");
  }

  const tabs = [
    { href: "/admin", label: "Overview", icon: LayoutDashboard },
    { href: "/admin/users", label: "Users", icon: Users },
    { href: "/admin/messages", label: "Messages", icon: MessageSquare },
    { href: "/admin/reports", label: "Reports", icon: FileWarning },
    { href: "/admin/audit", label: "Audit Logs", icon: ScrollText },
    { href: "/admin/system", label: "System", icon: Activity },
  ];

  return (
    <AppShell isAdmin>
      <div className="safe-top flex h-full flex-col overflow-hidden">
        <header className="border-b border-border bg-card px-4 pt-4 sm:px-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-lg font-semibold tracking-tight">
                ACROSS Admin Dashboard
              </h1>
              <p className="text-xs text-muted-foreground">
                Server-authorized moderation, analytics, and audit logs.
              </p>
            </div>
          </div>
          <nav className="mt-3 flex gap-1 overflow-x-auto pb-2" aria-label="Admin sections">
            {tabs.map((t) => {
              const Icon = t.icon;
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </Link>
              );
            })}
          </nav>
        </header>
        <div className="flex-1 overflow-y-auto px-4 py-6 pb-24 sm:px-6">
          {children}
        </div>
      </div>
    </AppShell>
  );
}
