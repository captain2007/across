"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  MessageCircle,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  User,
  UserPlus,
} from "lucide-react";
import { AcrossLogo } from "@/components/brand/AcrossLogo";
import { useTheme } from "@/components/theme-provider";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface AppShellProps {
  children: React.ReactNode;
  isAdmin?: boolean;
  unreadNotifications?: number;
  pendingRequests?: number;
  hideMobileNav?: boolean;
}

export function AppShell({
  children,
  isAdmin = false,
  unreadNotifications = 0,
  pendingRequests = 0,
  hideMobileNav = false,
}: AppShellProps) {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();

  // Keep last_seen and online status accurate
  useEffect(() => {
    const supabase = createClient();
    let userId: string | null = null;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const updatePresence = (isOnline: boolean) => {
      if (!userId) return;
      supabase
        .from("profiles")
        .update({ is_online: isOnline, last_seen: new Date().toISOString() })
        .eq("id", userId)
        .then(() => {});
    };

    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) return;
      userId = data.user.id;
      updatePresence(document.visibilityState === "visible");
      intervalId = setInterval(() => {
        if (document.visibilityState === "visible") {
          updatePresence(true);
        }
      }, 60000);
    });

    const handleVisibility = () => {
      updatePresence(document.visibilityState === "visible");
    };
    const handlePageHide = () => {
      updatePresence(false);
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      if (intervalId) clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      updatePresence(false);
    };
  }, []);

  const navItems = [
    { href: "/chat", label: "Chats", icon: MessageCircle, badge: 0 },
    { href: "/discover", label: "Discover", icon: Search, badge: 0 },
    { href: "/requests", label: "Requests", icon: UserPlus, badge: pendingRequests },
    {
      href: "/notifications",
      label: "Alerts",
      icon: Bell,
      badge: unreadNotifications,
    },
    { href: "/profile", label: "Profile", icon: User, badge: 0 },
  ];

  const mobileNavItems = isAdmin
    ? [...navItems, { href: "/admin", label: "Admin", icon: ShieldCheck, badge: 0 }]
    : navItems;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background">
      {/* Desktop / Tablet left navigation rail */}
      <aside className="hidden h-full w-[72px] shrink-0 flex-col items-center justify-between border-r border-border bg-card py-4 md:flex lg:w-[220px] lg:items-stretch lg:px-3">
        <div className="flex flex-col gap-6">
          <Link href="/" prefetch={true} className="flex justify-center px-2 lg:justify-start">
            <AcrossLogo size={30} showWordmark={false} className="lg:hidden" />
            <AcrossLogo size={28} showWordmark className="hidden lg:inline-flex" />
          </Link>

          <nav className="flex flex-col gap-1" aria-label="Primary">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  className={cn(
                    "relative flex items-center justify-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-medium transition-all active:scale-95 lg:justify-start",
                    active
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <span className="hidden lg:inline">{item.label}</span>
                  {item.badge > 0 && (
                    <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground lg:static lg:ml-auto">
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  )}
                </Link>
              );
            })}

            {isAdmin && (
              <Link
                href="/admin"
                prefetch={true}
                className={cn(
                  "mt-2 flex items-center justify-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-medium transition-all active:scale-95 lg:justify-start",
                  pathname.startsWith("/admin")
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <ShieldCheck className="h-5 w-5 shrink-0" />
                <span className="hidden lg:inline">Admin</span>
              </Link>
            )}
          </nav>
        </div>

        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            className="flex items-center justify-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:justify-start"
            aria-label="Toggle color theme"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-5 w-5 shrink-0" />
            ) : (
              <Moon className="h-5 w-5 shrink-0" />
            )}
            <span className="hidden lg:inline">
              {resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
            </span>
          </button>
        </div>
      </aside>

      {/* Main content area */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {children}
      </main>

      {/* Mobile bottom navigation bar */}
      {!hideMobileNav && (
        <nav
          className="safe-bottom fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-card/95 backdrop-blur md:hidden"
          aria-label="Mobile navigation"
        >
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                className={cn(
                  "relative flex flex-1 flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-medium transition-transform active:scale-95",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
                {item.badge > 0 && (
                  <span className="absolute right-[24%] top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold text-primary-foreground">
                    {item.badge > 9 ? "9+" : item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}