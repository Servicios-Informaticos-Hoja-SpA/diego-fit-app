import { TodaySkeleton } from "@/components/ui/Skeletons";

export default function HoyLoading() {
  return (
    <div className="min-h-screen bg-background lg:pl-60 p-4 sm:p-6 lg:p-8">
      <div className="max-w-6xl mx-auto">
        <TodaySkeleton />
      </div>
    </div>
  );
}
