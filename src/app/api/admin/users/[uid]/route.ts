import { NextResponse } from "next/server";
import {
  ApiAuthError,
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { normalizeLoginSlug, validateLoginSlug } from "@/lib/branding/slug";
import {
  generateUniqueLoginSlug,
  isLoginSlugTaken,
} from "@/lib/branding/slug.server";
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
        "No tienes permisos de edición sobre los alumnos de otro entrenador.",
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
      updatePayload.subscription = {
        ...(target.subscription ?? { period: "mensual" }),
        ...input.subscription,
      };
    }
    if (input.branding !== undefined && target.role === "coach") {
      const nextBranding = {
        brandName:
          input.branding.brandName ??
          target.branding?.brandName ??
          `${target.firstName} ${target.lastName}`.trim(),
        loginSlug: target.branding?.loginSlug ?? null,
        logoUrl: target.branding?.logoUrl ?? null,
        accentHex: target.branding?.accentHex ?? "#D4FF00",
        bio: target.branding?.bio ?? "",
        instagramHandle: target.branding?.instagramHandle ?? "",
        whatsappNumber: target.branding?.whatsappNumber ?? "",
      };

      if (input.branding.loginSlug !== undefined) {
        const rawSlug = input.branding.loginSlug;
        if (!rawSlug || !rawSlug.trim()) {
          nextBranding.loginSlug = await generateUniqueLoginSlug(db, {
            brandName: nextBranding.brandName,
            firstName: target.firstName,
            lastName: target.lastName,
            excludeUid: uid,
          });
        } else {
          const normalized = normalizeLoginSlug(rawSlug);
          if (!normalized) {
            return NextResponse.json(
              {
                error:
                  "El enlace personalizado solo puede contener letras minúsculas, números y guiones.",
              },
              { status: 400 }
            );
          }
          const validationError = validateLoginSlug(normalized);
          if (validationError) {
            return NextResponse.json(
              { error: validationError },
              { status: 400 }
            );
          }
          if (await isLoginSlugTaken(db, normalized, uid)) {
            return NextResponse.json(
              {
                error: `El enlace "/login/${normalized}" ya está en uso por otro entrenador.`,
              },
              { status: 409 }
            );
          }
          nextBranding.loginSlug = normalized;
        }
      }

      updatePayload.branding = nextBranding;
    }

    const adminAuth = getAdminAuth();
    let cascadedClientsCount = 0;

    if (input.deactivationReason !== undefined) {
      updatePayload.deactivationReason = input.deactivationReason || null;
    }

    if (input.deactivationScheduledAt !== undefined) {
      if (input.deactivationScheduledAt === null) {
        updatePayload.deactivationScheduledAt = null;
        if (input.deactivationReason === undefined) {
          updatePayload.deactivationReason = null;
        }
      } else {
        const scheduledMs = Date.parse(input.deactivationScheduledAt);
        if (Number.isNaN(scheduledMs)) {
          return NextResponse.json(
            { error: "Fecha de desactivación programada inválida." },
            { status: 400 }
          );
        }
        if (scheduledMs <= Date.now()) {
          return NextResponse.json(
            {
              error:
                "La fecha programada debe ser futura. Para desactivar ahora usa la opción inmediata.",
            },
            { status: 400 }
          );
        }
        updatePayload.deactivationScheduledAt = new Date(
          scheduledMs
        ).toISOString();
      }
    }

    if (input.active !== undefined && input.active !== target.active) {
      // Clear any pending scheduled deactivation once active state changes directly
      updatePayload.deactivationScheduledAt = null;
      if (input.active === true && input.deactivationReason === undefined) {
        updatePayload.deactivationReason = null;
      }

      // Enforce coach active client plan limit when reactivating an inactive client
      if (
        input.active === true &&
        target.role === "client" &&
        auth.role === "coach"
      ) {
        const coachSnap = await db.collection("users").doc(auth.uid).get();
        const coachData = coachSnap.data() as UserDoc | undefined;
        const maxClients = coachData?.subscription?.maxActiveClients;
        if (typeof maxClients === "number" && maxClients > 0) {
          const activeSnap = await db
            .collection("users")
            .where("coachId", "==", auth.uid)
            .get();
          const activeCount = activeSnap.docs.filter((d) => {
            const u = d.data() as { role?: string; active?: boolean };
            return u.role === "client" && u.active !== false;
          }).length;
          if (activeCount >= maxClients) {
            return NextResponse.json(
              {
                error: `Límite de alumnos activos alcanzado (${activeCount}/${maxClients}) para tu plan. Desactiva otro alumno o amplía tu cupo.`,
              },
              { status: 400 }
            );
          }
        }
      }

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

      // Cascade auth suspension/restoration to all clients of a coach (single-field query)
      if (target.role === "coach") {
        const clientsSnap = await db
          .collection("users")
          .where("coachId", "==", uid)
          .get();

        for (const clientDoc of clientsSnap.docs) {
          const client = clientDoc.data() as UserDoc;
          if (client.role !== "client") continue;
          // Disable all clients when coach is deactivated; only re-enable clients
          // whose own `active` flag is true when coach is reactivated.
          const shouldBeEnabled = input.active && client.active;
          await adminAuth.updateUser(client.uid || clientDoc.id, {
            disabled: !shouldBeEnabled,
          });
          if (!shouldBeEnabled) {
            await adminAuth.revokeRefreshTokens(client.uid || clientDoc.id);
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
