import Link from "next/link";
import { ArrowRight, Globe2, Lock, Mic, ShieldCheck, Timer } from "lucide-react";
import { AcrossLogo } from "@/components/brand/AcrossLogo";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  const highlights = [
    {
      icon: Globe2,
      title: "Built across borders",
      description:
        "Fast, lightweight web messaging designed to stay responsive between India, mainland China, and everywhere else.",
    },
    {
      icon: Timer,
      title: "Disappearing media",
      description:
        "Share View Once, Allow Replay (2 views), or Keep in Chat photos, videos, and voice notes with server-side enforcement.",
    },
    {
      icon: Mic,
      title: "Voice & rich media",
      description:
        "Record voice messages right in your browser, compress images automatically, and play videos across iOS Safari and desktop.",
    },
    {
      icon: Lock,
      title: "Request-gated privacy",
      description:
        "No cold DMs. Nobody can message you until you explicitly accept their connection request.",
    },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="safe-top sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
          <AcrossLogo size={30} showWordmark />
          <div className="flex items-center gap-2">
            <Link href="/auth/login">
              <Button variant="ghost" size="sm">
                Sign in
              </Button>
            </Link>
            <Link href="/auth/register">
              <Button size="sm">Create account</Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 py-16 md:py-24">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary/60 px-3 py-1 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
            Browser-native · No app install required
          </p>
          <h1 className="mt-6 text-4xl font-semibold tracking-tight sm:text-5xl md:text-6xl">
            Beyond Borders.
            <br />
            <span className="text-primary">Closer Together.</span>
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
            ACROSS is a private, real-time messaging website built for clean,
            distraction-free conversations across geographies—complete with
            message requests, voice notes, disappearing media, and seamless
            mobile Safari support.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/auth/register">
              <Button size="lg">
                Start messaging
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/auth/login">
              <Button variant="outline" size="lg">
                Sign in to ACROSS
              </Button>
            </Link>
          </div>
        </div>

        <section className="mt-16 grid gap-4 sm:grid-cols-2">
          {highlights.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-2xl border border-border bg-card p-6 transition-colors hover:border-primary/40"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-base font-semibold">{item.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>
            );
          })}
        </section>
      </main>

      <footer className="safe-bottom border-t border-border bg-card/50">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-5 py-6 text-xs text-muted-foreground sm:flex-row">
          <span>© {new Date().getFullYear()} ACROSS · Beyond Borders. Closer Together.</span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="hover:text-foreground">
              Privacy & Transparency
            </Link>
            <Link href="/auth/login" className="hover:text-foreground">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
