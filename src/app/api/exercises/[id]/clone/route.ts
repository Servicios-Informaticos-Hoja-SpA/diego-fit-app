import { NextResponse } from "next/server";
import {
  ApiAuthError,
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import type { ExerciseDoc } from "@/types/exercise";

/**
 * Clones a global exercise into the calling coach's personal library
 * so they can customize YouTube video, cues, or alternatives without mutating global.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const { id } = await context.params;
    const db = getAdminDb();
    const sourceSnap = await db.collection("exercises").doc(id).get();

    if (!sourceSnap.exists) {
      return NextResponse.json(
        { error: "Ejercicio original no encontrado." },
        { status: 404 }
      );
    }

    const source = sourceSnap.data() as ExerciseDoc;
    if (
      auth.role !== "master" &&
      source.scope !== "global" &&
      source.ownerCoachId !== auth.uid
    ) {
      throw new ApiAuthError(
        "No tienes permisos para clonar este ejercicio personal.",
        403,
        "FORBIDDEN"
      );
    }

    const newRef = db.collection("exercises").doc();
    const nowIso = new Date().toISOString();

    const cloned: ExerciseDoc = {
      ...source,
      id: newRef.id,
      scope: "personal",
      ownerCoachId: auth.uid,
      clonedFromId: id,
      archived: false,
      source: "manual",
      externalSourceId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await newRef.set(cloned);
    return NextResponse.json({ exercise: cloned }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
