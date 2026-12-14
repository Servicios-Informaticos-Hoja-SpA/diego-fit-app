import { NextResponse } from "next/server";
import {
  ApiAuthError,
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { updateUserAdminSchema } from "@/lib/validations/users";
import type { UserDoc } from "@/types/user";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ uid: string }> }
) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const { uid } = await context.params;
    const body = await request.json();
    const parsed = updateUserAdminSchema.safeParse(body);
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
    const targetRef = db.collection("users").doc(uid);
    const targetSnap = await targetRef.get();

    if (!targetSnap.exists) {
      return NextResponse.json(
        { error: "Usuario no encontrado." },
        { status: 404 }
      );
    }

    const target = targetSnap.data() as UserDoc;

    // Authorization checks:
    // - Master can manage coach accounts and their own clients (NOT other coaches' clients)
    // - Coach can manage ONLY their own clients
    if (target.role === "master") {
      throw new ApiAuthError(
        "No se puede modificar la cuenta maestra desde esta ruta.",
        403,
        "FORBIDDEN"
      );
    }

    if (target.role === "coach" && auth.role !== "master") {
      throw new ApiAuthError(
        "Solo el entrenador maestro puede administrar entrenadores.",
        403,
        "FORBIDDEN"
      );
    }

    if (target.role === "client" && target.coachId !== auth.uid) {
      throw new ApiAuthError(
        "No tenés permisos de edición sobre los alumnos de otro entrenador.",
        403,
        "READ_ONLY_CLIENT"
      );
    }

    const input = parsed.data;
    const nowIso = new Date().toISOString();
    const updatePayload: Record<string, unknown> = {
      updatedAt: nowIso,
    };

    if (input.firstName !== undefined) updatePayload.firstName = input.firstName;
    if (input.lastName !== undefined) updatePayload.lastName = input.lastName;
    if (input.phone !== undefined) updatePayload.phone = input.phone;
    if (input.clientProfile !== undefined && target.role === "client") {
      updatePayload.clientProfile = {
        ...(target.clientProfile ?? {}),
        ...input.clientProfile,
      };
    }
    if (input.paymentReminder !== undefined && target.role === "client") {
      updatePayload.paymentReminder = input.paymentReminder;
    }
    if (input.subscription !== undefined && target.role === "coach") {
      updatePayload.subscription = input.subscription;
    }

    const adminAuth = getAdminAuth();
    let cascadedClientsCount = 0;

    if (input.active !== undefined && input.active !== target.active) {
      updatePayload.active = input.active;

      await adminAuth.updateUser(uid, { disabled: !input.active });
      await adminAuth.setCustomUserClaims(uid, {
        role: target.role,
        coachId: target.coachId,
        active: input.active,
      });

      if (!input.active) {
        await adminAuth.revokeRefreshTokens(uid);
      }

      // Cascade auth suspension/restoration to all clients of a coach
      if (target.role === "coach") {
        const clientsSnap = await db
          .collection("users")
          .where("role", "==", "client")
          .where("coachId", "==", uid)
          .get();

        for (const clientDoc of clientsSnap.docs) {
          const client = clientDoc.data() as UserDoc;
          // Disable all clients when coach is deactivated; only re-enable clients
          // whose own `active` flag is true when coach is reactivated.
          const shouldBeEnabled = input.active && client.active;
          await adminAuth.updateUser(client.uid, {
            disabled: !shouldBeEnabled,
          });
          if (!shouldBeEnabled) {
            await adminAuth.revokeRefreshTokens(client.uid);
          }
          cascadedClientsCount += 1;
        }
      }
    }

    await targetRef.update(updatePayload);
    const updatedSnap = await targetRef.get();

    return NextResponse.json({
      user: updatedSnap.data() as UserDoc,
      cascadedClientsCount,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
