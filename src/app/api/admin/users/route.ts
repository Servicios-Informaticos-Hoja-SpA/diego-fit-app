import { NextResponse } from "next/server";
import {
  ApiAuthError,
  generateSecureTempPassword,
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
import { DEFAULT_ACCENT_HEX } from "@/lib/theme/color-engine";
import { getSampleTacticalBoards } from "@/lib/tactical/sampleBoards";
import { createUserSchema } from "@/lib/validations/users";
import type { TacticalBoardDoc } from "@/types/tactical";
import type { PaginatedUsersResponse, UserDoc } from "@/types/user";

export async function GET(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const { searchParams } = new URL(request.url);
    const roleFilter = searchParams.get("role") ?? "client";
    const statusFilter = searchParams.get("status") ?? "all"; // all | active | inactive
    const search = (searchParams.get("search") ?? "").trim().toLowerCase();
    const coachIdFilter = searchParams.get("coachId");
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(searchParams.get("limit") ?? "10", 10) || 10)
    );

    if (roleFilter === "coach" && auth.role !== "master") {
      throw new ApiAuthError(
        "Solo el administrador maestro puede listar entrenadores.",
        403,
        "FORBIDDEN"
      );
    }

    const db = getAdminDb();
    // Single-field where queries only (avoids requiring undeployed composite indexes)
    const snap =
      roleFilter === "client" && auth.role === "coach"
        ? await db
            .collection("users")
            .where("coachId", "==", auth.uid)
            .get()
        : await db
            .collection("users")
            .where("role", "==", roleFilter)
            .get();

    let users: Array<UserDoc & { readOnly?: boolean }> = snap.docs
      .map((doc) => {
        const data = doc.data() as UserDoc;
        const readOnly =
          auth.role === "master" &&
          data.role === "client" &&
          data.coachId !== auth.uid;
        return { ...data, uid: data.uid || doc.id, readOnly };
      })
      .filter((u) => {
        if (u.role !== roleFilter) return false;
        if (roleFilter === "client" && coachIdFilter && u.coachId !== coachIdFilter) {
          return false;
        }
        return true;
      });

    if (statusFilter === "active") {
      users = users.filter((u) => u.active);
    } else if (statusFilter === "inactive") {
      users = users.filter((u) => !u.active);
    }

    if (search) {
      users = users.filter((u) => {
        const haystack =
          `${u.firstName} ${u.lastName} ${u.email} ${u.branding?.brandName ?? ""}`.toLowerCase();
        return haystack.includes(search);
      });
    }

    users.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

    const total = users.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    const items = users.slice(start, start + limit);

    const response: PaginatedUsersResponse = {
      items,
      total,
      page: safePage,
      limit,
      totalPages,
    };

    return NextResponse.json(response);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const body = await request.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Datos inválidos.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;

    // Only master can create coaches
    if (input.role === "coach" && auth.role !== "master") {
      throw new ApiAuthError(
        "Solo el entrenador maestro puede crear cuentas de entrenador.",
        403,
        "FORBIDDEN"
      );
    }

    const adminAuth = getAdminAuth();
    const db = getAdminDb();

    // Resolve and validate unique short loginSlug BEFORE creating Auth user
    let resolvedCoachSlug: string | null = null;
    if (input.role === "coach") {
      const requestedRaw = input.branding?.loginSlug;
      if (requestedRaw && requestedRaw.trim()) {
        const normalized = normalizeLoginSlug(requestedRaw);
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
          return NextResponse.json({ error: validationError }, { status: 400 });
        }
        if (await isLoginSlugTaken(db, normalized)) {
          return NextResponse.json(
            {
              error: `El enlace "/login/${normalized}" ya está en uso por otro entrenador.`,
            },
            { status: 409 }
          );
        }
        resolvedCoachSlug = normalized;
      } else {
        resolvedCoachSlug = await generateUniqueLoginSlug(db, {
          brandName: input.branding?.brandName,
          firstName: input.firstName,
          lastName: input.lastName,
        });
      }
    }

    const initialPassword =
      input.credentialMode === "temp_password"
        ? input.temporaryPassword && input.temporaryPassword.length >= 8
          ? input.temporaryPassword
          : generateSecureTempPassword(12)
        : generateSecureTempPassword(20);

    let createdAuthUser;
    try {
      const dbCheck = getAdminDb();
      if (input.role === "client" && auth.role === "coach") {
        const coachSnap = await dbCheck.collection("users").doc(auth.uid).get();
        const coachData = coachSnap.data() as UserDoc | undefined;
        const maxClients = coachData?.subscription?.maxActiveClients;
        if (typeof maxClients === "number" && maxClients > 0) {
          const activeSnap = await dbCheck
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
                error: `Límite de alumnos activos alcanzado (${activeCount}/${maxClients}) para tu plan. Contacta al administrador para ampliar tu cupo.`,
              },
              { status: 400 }
            );
          }
        }
      }

      createdAuthUser = await adminAuth.createUser({
        email: input.email,
        password: initialPassword,
        displayName: `${input.firstName} ${input.lastName}`.trim(),
        disabled: false,
      });
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: string }).code)
          : "";
      if (code === "auth/email-already-exists") {
        return NextResponse.json(
          { error: "Ya existe una cuenta registrada con ese email." },
          { status: 409 }
        );
      }
      throw err;
    }

    const uid = createdAuthUser.uid;
    const assignedCoachId = input.role === "client" ? auth.uid : uid;

    await adminAuth.setCustomUserClaims(uid, {
      role: input.role,
      coachId: assignedCoachId,
      active: true,
    });

    const nowIso = new Date().toISOString();
    const userDoc: UserDoc = {
      uid,
      role: input.role,
      coachId: assignedCoachId,
      active: true,
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone ?? null,
      photoUrl: input.photoUrl || null,
      mustChangePassword: input.credentialMode === "temp_password",
      onboardingCompleted: false,
      tourCompleted: false,
      preferredUnit: "kg",
      preferredTheme: "dark",
      autoPlayVideos: true,
      ...(input.role === "client"
        ? {
            clientProfile: {
              birthDate: input.clientProfile?.birthDate || null,
              gender: input.clientProfile?.gender || null,
              heightCm: input.clientProfile?.heightCm ?? null,
              initialWeightKg: input.clientProfile?.initialWeightKg ?? null,
              goal: input.clientProfile?.goal || null,
              injuriesNotes: input.clientProfile?.injuriesNotes || null,
            },
            ...(input.paymentReminder
              ? { paymentReminder: input.paymentReminder }
              : {}),
          }
        : {
            branding: {
              brandName:
                input.branding?.brandName ||
                `${input.firstName} ${input.lastName}`.trim(),
              loginSlug: resolvedCoachSlug,
              accentHex: input.branding?.accentHex || DEFAULT_ACCENT_HEX,
              logoUrl: null,
              bio: "",
              instagramHandle: "",
              whatsappNumber: input.phone ?? "",
            },
            ...(input.subscription ? { subscription: input.subscription } : {}),
          }),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.collection("users").doc(uid).set(userDoc);

    // Seed 5 personal starter tactical boards (1 per sport) for every new coach.
    // Boards remain fully owned/editable/deletable by that coach.
    if (input.role === "coach") {
      try {
        const samples = getSampleTacticalBoards("all");
        const batch = db.batch();
        for (const sample of samples) {
          const ref = db.collection("tacticalBoards").doc();
          const boardDoc: TacticalBoardDoc = {
            ...sample,
            id: ref.id,
            coachId: uid,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          const clean = JSON.parse(JSON.stringify(boardDoc)) as TacticalBoardDoc;
          batch.set(ref, clean);
        }
        await batch.commit();
      } catch (seedErr) {
        console.error(
          "[POST /api/admin/users] Failed to seed starter tactical boards:",
          seedErr
        );
      }
    }

    let resetLink: string | null = null;
    if (input.credentialMode === "reset_link") {
      resetLink = await adminAuth.generatePasswordResetLink(input.email);
    }

    return NextResponse.json(
      {
        user: userDoc,
        credentials: {
          mode: input.credentialMode,
          // Returned once for the coach to share; NEVER stored in Firestore
          temporaryPassword:
            input.credentialMode === "temp_password" ? initialPassword : null,
          resetLink,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
