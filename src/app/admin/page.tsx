"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { formatFileSize } from "@/lib/utils";

interface Analytics {
  totalUsers: number;
  activeUsers24h: number;
  newRegistrations7d: number;
  totalMessages: number;
  messages24h: number;
  pendingRequests: number;
  openReports: number;
  totalStorageBytes: number;
}

export default function AdminOverviewPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/analytics")
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load analytics");
        setData(json);
      })
      .catch((err) => setError(err.message));
  }, []);

  if (error) {
    return (
      <div className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading platform analytics…
      </div>
    );
  }

  const cards = [
    { label: "Total users", value: data.totalUsers.toLocaleString() },
    { label: "Active (24h)", value: data.activeUsers24h.toLocaleString() },
    { label: "New signups (7d)", value: data.newRegistrations7d.toLocaleString() },
    { label: "Total messages", value: data.totalMessages.toLocaleString() },
    { label: "Messages (24h)", value: data.messages24h.toLocaleString() },
    { label: "Pending requests", value: data.pendingRequests.toLocaleString() },
    { label: "Open reports", value: data.openReports.toLocaleString() },
    { label: "Media storage", value: formatFileSize(data.totalStorageBytes) },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-border bg-card p-5"
          >
            <p className="text-xs font-medium text-muted-foreground">
              {card.label}
            </p>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
              {card.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
