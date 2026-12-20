import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AcrossLogo } from "@/components/brand/AcrossLogo";

export default function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="safe-top border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
          <AcrossLogo size={26} showWordmark />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-8 px-5 py-10 text-sm leading-relaxed">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Privacy, Security & Platform Transparency
          </h1>
          <p className="mt-2 text-muted-foreground">
            ACROSS prioritizes honest, transparent communication about how your
            messages, media, and notifications are handled.
          </p>
        </div>

        <section className="space-y-2 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold">
            Encryption & Administrative Access
          </h2>
          <p className="text-muted-foreground">
            All traffic on ACROSS is encrypted in transit (HTTPS/TLS) and stored
            data is encrypted at rest by our managed cloud database and object
            storage providers. In this initial version,{" "}
            <strong className="text-foreground">
              ACROSS is not end-to-end encrypted
            </strong>{" "}
            because authorized platform administrators require access to messages
            and reported content for legitimate moderation, abuse investigation,
            and platform administration. All administrative actions are recorded
            in an audit log.
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold">
            Disappearing Media & Screenshot Limitations
          </h2>
          <p className="text-muted-foreground">
            View Once and Allow Replay (maximum 2 views) limits are strictly
            enforced on the server using atomic database locks and short-lived
            signed URLs. However,{" "}
            <strong className="text-foreground">
              no website can guarantee screenshot prevention or detection
            </strong>{" "}
            across all browsers, operating systems, or external cameras. Only
            share disappearing media with people you trust.
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold">
            Notifications on iOS Safari & Mainland China
          </h2>
          <p className="text-muted-foreground">
            On iPhone and iPad, Web Push notifications require iOS 16.4+ and
            adding ACROSS to your Home Screen via Safari&apos;s Share menu. Push
            services such as Firebase Cloud Messaging may be unreachable on
            mainland Chinese networks. In all cases, ACROSS delivers reliable
            real-time in-site notifications inside the Notification Centre. By
            default, push notifications never expose sensitive message text.
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold">
            Cross-Border Access & Future Expansion
          </h2>
          <p className="text-muted-foreground">
            Initial infrastructure is prioritized in Singapore to balance
            latency between India and neighboring regions. Connectivity inside
            mainland China can vary by network and requires real-world testing;
            any dedicated mainland China deployment must evaluate ICP filing and
            cross-border data compliance requirements.
          </p>
        </section>
      </main>
    </div>
  );
}
