import { NextResponse } from "next/server";
import {
  ApiAuthError,
  handleApiError,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import type { ScheduledSessionDoc } from "@/types/routine";

const LOCK_TTL_MS = 15 * 60 * 1000; // 15 minutes

function isLockStale(heartbeatIso?: string | null): boolean {
  if (!heartbeatIso) return true;
  const ts = Date.parse(heartbeatIso);
  if (Number.isNaN(ts)) return true;
  return Date.now() - ts > LOCK_TTL_MS;
}

/**
 * Acquires or refreshes the live anti-collision lock on a scheduled session.
 * Prevents coach presencial mode and client mobile mode from overwriting each other.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyServerAuth(request);
    const { id } = await context.params;
    const db = getAdminDb();
    const ref = db.collection("scheduledSessions").doc(id);
    const snap = await ref.get();

    if (!snap.exists) {
      return NextResponse.json(
        { error: "Sesión no encontrada." },
        { status: 404 }
      );
    }

    const session = snap.data() as ScheduledSessionDoc;
    const isClientOwner =
      auth.role === "client" && session.clientId === auth.uid;
    const isCoachOwner =
      (auth.role === "coach" || auth.role === "master") &&
      session.coachId === auth.uid;

    if (!isClientOwner && !isCoachOwner) {
      throw new ApiAuthError("Sin permisos sobre esta sesión.", 403);
    }

    const currentLock = session.activeLock;
    if (
      currentLock &&
      currentLock.lockedByUid !== auth.uid &&
      !isLockStale(currentLock.heartbeatAt)
    ) {
      return NextResponse.json(
        {
          error:
            currentLock.lockedByRole === "client"
              ? "El alumno está registrando esta sesión en este momento."
              : "Tu entrenador está dirigiendo y registrando esta sesión en vivo.",
          lockedByRole: currentLock.lockedByRole,
          code: "SESSION_LOCKED",
        },
        { status: 409 }
      );
    }

    const nowIso = new Date().toISOString();
    const nextLock = {
      lockedByUid: auth.uid,
      lockedByRole: auth.role,
      lockedAt:
        currentLock && currentLock.lockedByUid === auth.uid
          ? currentLock.lockedAt
          : nowIso,
      heartbeatAt: nowIso,
    };

    await ref.update({
      activeLock: nextLock,
      status: session.status === "completed" ? "completed" : "in_progress",
      updatedAt: nowIso,
    });

    return NextResponse.json({ activeLock: nextLock });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Releases the live lock if held by the caller (or by the owning coach).
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyServerAuth(request);
    const { id } = await context.params;
    const db = getAdminDb();
    const ref = db.collection("scheduledSessions").doc(id);
    const snap = await ref.get();

    if (!snap.exists) {
      return NextResponse.json({ ok: true });
    }

    const session = snap.data() as ScheduledSessionDoc;
    const canRelease =
      session.activeLock?.lockedByUid === auth.uid ||
      ((auth.role === "coach" || auth.role === "master") &&
        session.coachId === auth.uid);

    if (!canRelease) {
      throw new ApiAuthError("No puedes liberar un bloqueo ajeno.", 403);
    }

    await ref.update({
      activeLock: null,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
