import { NextResponse } from "next/server";
import {
  ApiAuthError,
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { extractYouTubeVideoId } from "@/lib/media/youtube";
import { updateExerciseSchema } from "@/lib/validations/exercises";
import type { ExerciseDoc } from "@/types/exercise";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateExerciseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Datos inválidos.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const ref = db.collection("exercises").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: "Ejercicio no encontrado." },
        { status: 404 }
      );
    }

    const existing = snap.data() as ExerciseDoc;

    // Master can edit global and their own personal; coach can edit ONLY own personal
    if (existing.scope === "global" && auth.role !== "master") {
      throw new ApiAuthError(
        "No puedes editar un ejercicio global. Clónalo a tu biblioteca personal.",
        403,
        "FORBIDDEN"
      );
    }
    if (existing.scope === "personal" && existing.ownerCoachId !== auth.uid) {
      throw new ApiAuthError(
        "No tienes permisos para editar este ejercicio.",
        403,
        "FORBIDDEN"
      );
    }

    const input = parsed.data;
    const updatePayload: Record<string, unknown> = {
      ...input,
      updatedAt: new Date().toISOString(),
    };

    if (input.youtubeUrl !== undefined) {
      const cleaned = input.youtubeUrl?.trim() || null;
      const vid = extractYouTubeVideoId(cleaned);
      if (cleaned && !vid) {
        return NextResponse.json(
          { error: "El enlace de YouTube no tiene un formato válido." },
          { status: 400 }
        );
      }
      updatePayload.youtubeUrl = cleaned;
      updatePayload.youtubeVideoId = vid;
    }

    await ref.update(updatePayload);
    const updatedSnap = await ref.get();

    return NextResponse.json({
      exercise: { ...(updatedSnap.data() as ExerciseDoc), id: updatedSnap.id },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
