export function PageSkeleton() {
  return (
    <div className="safe-top flex flex-1 flex-col gap-4 px-4 py-6 sm:px-6">
      <div className="h-7 w-40 animate-pulse rounded-xl bg-muted" />
      <div className="h-4 w-64 animate-pulse rounded-lg bg-muted/70" />
      <div className="mt-2 space-y-3">
        <div className="h-20 w-full animate-pulse rounded-2xl bg-card border border-border" />
        <div className="h-20 w-full animate-pulse rounded-2xl bg-card border border-border" />
        <div className="h-20 w-full animate-pulse rounded-2xl bg-card border border-border" />
      </div>
    </div>
  );
}
