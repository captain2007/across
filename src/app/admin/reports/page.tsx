"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import type { UserReport } from "@/types/database";

export default function AdminReportsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [reports, setReports] = useState<UserReport[]>([]);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("user_reports")
      .select(
        "*, reporter:profiles!user_reports_reporter_id_fkey(username, display_name), reported_user:profiles!user_reports_reported_user_id_fkey(username, display_name)"
      )
      .order("created_at", { ascending: false })
      .limit(50);
    setReports((data ?? []) as UserReport[]);
  }, [supabase]);

  useEffect(() => {
    load();
  }, [load]);

  async function updateReport(
    reportId: string,
    status: "reviewing" | "resolved" | "dismissed"
  ) {
    await fetch("/api/admin/reports", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportId, status }),
    });
    await load();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-3">
      {reports.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No abuse reports filed.
        </div>
      ) : (
        reports.map((r) => (
          <div key={r.id} className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">{r.reason}</p>
                <p className="text-xs text-muted-foreground">
                  Reporter: @{r.reporter?.username || "unknown"} · Reported: @
                  {r.reported_user?.username || "unknown"}
                </p>
              </div>
              <Badge
                variant={
                  r.status === "resolved"
                    ? "success"
                    : r.status === "open"
                    ? "destructive"
                    : "secondary"
                }
              >
                {r.status}
              </Badge>
            </div>
            {r.details && (
              <p className="mt-2 text-xs text-muted-foreground">{r.details}</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => updateReport(r.id, "reviewing")}
              >
                Mark reviewing
              </Button>
              <Button size="sm" onClick={() => updateReport(r.id, "resolved")}>
                Resolve
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => updateReport(r.id, "dismissed")}
              >
                Dismiss
              </Button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
