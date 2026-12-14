"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { WorkoutRunner } from "@/components/workout/WorkoutRunner";

function ClientWorkoutContent() {
  const params = useParams<{ sessionId: string }>();
  return <WorkoutRunner sessionId={params.sessionId} mode="client" />;
}

export default function ClientWorkoutPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">
            Cargando entrenamiento...
          </div>
        </div>
      }
    >
      <ClientWorkoutContent />
    </Suspense>
  );
}
