export default function EntrenarLoading() {
  return (
    <div className="min-h-screen bg-background flex flex-col animate-pulse">
      <header
        className="sticky top-0 z-30 border-b border-border bg-background/95 px-4 pb-3"
        style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}
      >
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          <div className="h-8 w-20 rounded-full bg-secondary" />
          <div className="h-5 w-16 rounded bg-secondary/70" />
        </div>
      </header>
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 pt-5 space-y-5">
        <div className="space-y-2 border-b border-border pb-5">
          <div className="h-3 w-40 rounded bg-secondary/70" />
          <div className="h-9 w-64 max-w-full rounded bg-secondary" />
        </div>
        {Array.from({ length: 2 }).map((_, i) => (
          <div
            key={i}
            className="rounded-2xl border border-border bg-card p-4 space-y-3"
          >
            <div className="h-4 w-36 rounded bg-secondary" />
            <div className="h-12 w-full rounded-xl bg-secondary/60" />
            <div className="h-12 w-full rounded-xl bg-secondary/60" />
          </div>
        ))}
      </main>
    </div>
  );
}
