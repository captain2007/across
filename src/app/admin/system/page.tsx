"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface Health {
  status: string;
  service: string;
  region: string;
  database: string;
  latencyMs: number;
  pushConfigured: boolean;
  fcmConfigured: boolean;
  timestamp: string;
  error: string | null;
}

export default function AdminSystemPage() {
  const [health, setHealth] = useState<Health | null>(null);

  async function refresh() {
    const res = await fetch("/api/health", { cache: "no-store" });
    setHealth(await res.json());
  }

  useEffect(() => {
    refresh();
  }, []);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Service health</h2>
        <Button size="sm" variant="outline" onClick={refresh}>
          Recheck
        </Button>
      </div>

      {health && (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-5 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Overall status</span>
            <Badge variant={health.status === "healthy" ? "success" : "destructive"}>
              {health.status}
            </Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Database</span>
            <span className="font-medium">{health.database}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">DB latency</span>
            <span className="tabular-nums">{health.latencyMs} ms</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Deployment region</span>
            <span>{health.region}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Web Push (VAPID)</span>
            <Badge variant={health.pushConfigured ? "success" : "secondary"}>
              {health.pushConfigured ? "Configured" : "In-app fallback only"}
            </Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">FCM</span>
            <Badge variant={health.fcmConfigured ? "success" : "secondary"}>
              {health.fcmConfigured ? "Configured" : "Optional / unconfigured"}
            </Badge>
          </div>
          {health.error && (
            <p className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">
              {health.error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
