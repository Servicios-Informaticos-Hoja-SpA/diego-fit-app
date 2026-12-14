import { NextResponse } from "next/server";
import {
  ApiAuthError,
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { extractYouTubeVideoId } from "@/lib/media/youtube";
import { createExerciseSchema } from "@/lib/validations/exercises";
import type { ExerciseDoc } from "@/types/exercise";

export async function POST(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const body = await request.json();
    const parsed = createExerciseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Datos de ejercicio inválidos.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;

    // Only master can add directly to the global library
    if (input.scope === "global" && auth.role !== "master") {
      throw new ApiAuthError(
        "Solo el entrenador maestro puede agregar ejercicios a la biblioteca global.",
        403,
        "FORBIDDEN"
      );
    }

    const youtubeVideoId = extractYouTubeVideoId(input.youtubeUrl);
    if (input.youtubeUrl && input.youtubeUrl.trim() && !youtubeVideoId) {
      return NextResponse.json(
        { error: "El enlace de YouTube no tiene un formato válido." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const docRef = db.collection("exercises").doc();
    const nowIso = new Date().toISOString();

    const exerciseDoc: ExerciseDoc = {
      id: docRef.id,
      scope: input.scope,
      ownerCoachId: input.scope === "global" ? null : auth.uid,
      clonedFromId: null,
      archived: false,
      name: input.name,
      aliases: input.aliases,
      primaryMuscle: input.primaryMuscle,
      secondaryMuscles: input.secondaryMuscles,
      equipment: input.equipment,
      movementPattern: input.movementPattern ?? null,
      category: input.category,
      defaultMetricType: input.defaultMetricType,
      difficulty: input.difficulty ?? null,
      unilateral: input.unilateral,
      instructions: input.instructions,
      technicalCues: input.technicalCues ?? null,
      youtubeUrl: input.youtubeUrl?.trim() || null,
      youtubeVideoId,
      youtubeStartSec: input.youtubeStartSec ?? null,
      youtubeEndSec: input.youtubeEndSec ?? null,
      fallbackMediaUrl: input.fallbackMediaUrl?.trim() || null,
      alternativeExerciseIds: input.alternativeExerciseIds,
      source: "manual",
      externalSourceId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await docRef.set(exerciseDoc);
    return NextResponse.json({ exercise: exerciseDoc }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
