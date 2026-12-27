import { AppPageSkeleton } from "@/components/ui/Skeletons";

export default function MasterLoading() {
  return (
    <div className="min-h-screen bg-background flex flex-col lg:flex-row">
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-border bg-card p-5 space-y-6 animate-pulse">
        <div className="h-7 w-32 rounded bg-secondary" />
        <div className="space-y-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-9 w-full rounded-lg bg-secondary/60" />
          ))}
        </div>
      </aside>
      <main className="flex-1 lg:pl-60 p-4 sm:p-6 lg:p-8">
        <div className="max-w-6xl mx-auto">
          <AppPageSkeleton />
        </div>
      </main>
    </div>
  );
}
