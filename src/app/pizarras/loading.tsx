import { ExerciseGridSkeleton } from "@/components/ui/Skeletons";

export default function ClientTacticalBoardsLoading() {
  return (
    <div className="w-full max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 space-y-5">
      <div className="h-9 w-56 rounded-lg bg-muted animate-pulse" />
      <ExerciseGridSkeleton count={3} />
    </div>
  );
}
