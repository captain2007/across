"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { AdminAuditLog } from "@/types/database";

export default function AdminAuditPage() {
  const supabase = useMemo(() => createClient(), []);
  const [logs, setLogs] = useState<AdminAuditLog[]>([]);

  useEffect(() => {
    supabase
      .from("admin_audit_logs")
      .select("*, admin:profiles(id, username, display_name)")
      .order("created_at", { ascending: false })
      .limit(100)
      .then(({ data }) => setLogs((data ?? []) as AdminAuditLog[]));
  }, [supabase]);

  return (
    <div className="mx-auto max-w-5xl overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-border bg-muted/50 text-muted-foreground">
          <tr>
            <th className="px-4 py-3 font-medium">Timestamp</th>
            <th className="px-4 py-3 font-medium">Actor</th>
            <th className="px-4 py-3 font-medium">Action</th>
            <th className="px-4 py-3 font-medium">Target</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {logs.map((log) => (
            <tr key={log.id}>
              <td className="px-4 py-3 tabular-nums text-muted-foreground">
                {new Date(log.created_at).toLocaleString()}
              </td>
              <td className="px-4 py-3 font-medium">
                @{log.admin?.username || "system"}
              </td>
              <td className="px-4 py-3">{log.action}</td>
              <td className="px-4 py-3 text-muted-foreground">
                {log.target_type} ({log.target_id?.slice(0, 8) || "—"})
              </td>
            </tr>
          ))}
          {logs.length === 0 && (
            <tr>
              <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                No audit log entries yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
