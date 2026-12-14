"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { WorkoutRunner } from "@/components/workout/WorkoutRunner";

function CoachLiveSessionContent() {
  const params = useParams<{ sessionId: string }>();
  return <WorkoutRunner sessionId={params.sessionId} mode="coach" />;
}

export default function CoachLiveSessionPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">
            Iniciando modo presencial...
          </div>
        </div>
      }
    >
      <CoachLiveSessionContent />
    </Suspense>
  );
}
