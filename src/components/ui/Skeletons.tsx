"use client";

export function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* Telemetry Strip Skeleton */}
      <div className="rounded-2xl border border-border bg-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="p-4 sm:p-5 space-y-2.5">
            <div className="h-3 w-24 rounded bg-secondary" />
            <div className="h-7 w-14 rounded bg-secondary" />
            <div className="h-3 w-20 rounded bg-secondary/70" />
          </div>
        ))}
      </div>

      {/* Row 1 Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="h-3.5 w-44 rounded bg-secondary" />
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center justify-between gap-3 pt-3 border-t border-border/60"
            >
              <div className="space-y-2 flex-1">
                <div className="h-4 w-36 rounded bg-secondary" />
                <div className="h-3 w-52 rounded bg-secondary/70" />
              </div>
              <div className="h-8 w-24 rounded-md bg-secondary" />
            </div>
          ))}
        </div>
        <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="h-3.5 w-36 rounded bg-secondary" />
          <div className="h-9 w-full rounded-xl bg-secondary/70" />
          <div className="space-y-3 pt-2">
            <div className="h-4 w-full rounded bg-secondary/70" />
            <div className="h-4 w-4/5 rounded bg-secondary/70" />
          </div>
        </div>
      </div>

      {/* Row 2 Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="rounded-2xl border border-border bg-card p-5 space-y-3"
          >
            <div className="h-3.5 w-36 rounded bg-secondary" />
            <div className="h-4 w-3/4 rounded bg-secondary/70" />
            <div className="h-4 w-2/3 rounded bg-secondary/70" />
            <div className="h-4 w-1/2 rounded bg-secondary/70" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ListCardSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-border animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-2 flex-1">
            <div className="h-4 w-40 rounded bg-secondary" />
            <div className="h-3 w-64 max-w-full rounded bg-secondary/70" />
            <div className="h-3 w-48 max-w-full rounded bg-secondary/50" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-8 w-24 rounded-md bg-secondary" />
            <div className="h-8 w-20 rounded-md bg-secondary/70" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ExerciseGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl border border-border bg-card overflow-hidden"
        >
          <div className="aspect-[16/8.2] w-full bg-secondary/70" />
          <div className="p-3.5 space-y-2">
            <div className="h-3 w-28 rounded bg-secondary/70" />
            <div className="h-4 w-44 rounded bg-secondary" />
            <div className="h-3 w-36 rounded bg-secondary/60" />
            <div className="h-8 w-full rounded-lg bg-secondary/50 mt-2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TodaySkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: 7 }).map((_, i) => (
          <div
            key={i}
            className="h-16 rounded-xl border border-border bg-card"
          />
        ))}
      </div>
      <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
        <div className="h-3.5 w-32 rounded bg-secondary" />
        <div className="h-9 w-64 max-w-full rounded bg-secondary" />
        <div className="h-4 w-full max-w-md rounded bg-secondary/70" />
        <div className="h-12 w-full sm:w-56 rounded-full bg-secondary" />
      </div>
    </div>
  );
}

export function AppPageSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="h-9 w-48 rounded-lg bg-secondary" />
        <div className="h-10 w-36 rounded-full bg-secondary" />
      </div>
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <ListCardSkeleton rows={5} />
      </div>
    </div>
  );
}

export function WeekPlannerSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 animate-pulse">
      {Array.from({ length: 7 }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl border border-border bg-card p-3.5 flex flex-col justify-between gap-3 min-h-[210px]"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <div className="h-3.5 w-16 rounded bg-secondary" />
              <div className="h-3.5 w-4 rounded bg-secondary/70" />
            </div>
            <div className="h-16 w-full rounded-xl bg-secondary/60" />
          </div>
          <div className="h-8 w-full rounded-lg bg-secondary/70" />
        </div>
      ))}
    </div>
  );
}

export function AgendaSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      {/* Missing planning strip placeholder */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-2xl border border-border bg-card p-3.5 h-[72px] flex items-center justify-between">
          <div className="h-3.5 w-48 rounded bg-secondary" />
          <div className="flex gap-1.5">
            <div className="h-6 w-24 rounded-full bg-secondary/70" />
            <div className="h-6 w-24 rounded-full bg-secondary/70" />
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-3.5 h-[72px] flex items-center justify-between">
          <div className="h-3.5 w-48 rounded bg-secondary" />
          <div className="flex gap-1.5">
            <div className="h-6 w-24 rounded-full bg-secondary/70" />
          </div>
        </div>
      </div>

      {/* Side-by-side Calendar + Day Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="h-8 w-8 rounded-lg bg-secondary" />
            <div className="h-4 w-36 rounded bg-secondary" />
            <div className="h-8 w-8 rounded-lg bg-secondary" />
          </div>
          <div className="grid grid-cols-7 gap-2 pt-2">
            {Array.from({ length: 35 }).map((_, i) => (
              <div
                key={i}
                className="h-16 sm:h-20 lg:h-[88px] rounded-xl border border-border/60 bg-secondary/30 p-2 flex flex-col justify-between"
              >
                <div className="h-3 w-4 rounded bg-secondary" />
                <div className="flex -space-x-1">
                  <div className="h-5 w-5 rounded-full bg-secondary/80" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-border bg-card overflow-hidden lg:h-[580px] flex flex-col">
          <div className="px-4 py-3 border-b border-border space-y-2.5 bg-secondary/15">
            <div className="h-3 w-20 rounded bg-secondary" />
            <div className="h-5 w-44 rounded bg-secondary" />
            <div className="flex gap-1.5 pt-1">
              <div className="h-7 w-24 rounded-full bg-secondary" />
              <div className="h-7 w-28 rounded-full bg-secondary/70" />
              <div className="h-7 w-24 rounded-full bg-secondary/70" />
            </div>
          </div>
          <div className="p-4 space-y-3 flex-1">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="rounded-xl border border-border/70 bg-secondary/20 p-4 space-y-2.5"
              >
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-full bg-secondary" />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 w-32 rounded bg-secondary" />
                    <div className="h-3 w-24 rounded bg-secondary/70" />
                  </div>
                </div>
                <div className="h-3.5 w-40 rounded bg-secondary/80" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
