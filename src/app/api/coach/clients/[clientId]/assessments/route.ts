import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ApiAuthError,
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import type { ClientAssessmentDoc } from "@/types/assessment";
import type { UserDoc } from "@/types/user";

const nullableNum = z.number().min(0).max(500).nullable().optional();

const createAssessmentSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida."),
  label: z.string().trim().min(1).max(80).default("Evaluación Inicial"),
  anthropometry: z
    .object({
      weightKg: nullableNum,
      heightCm: nullableNum,
      bodyFatPct: nullableNum,
      muscleMassPct: nullableNum,
      waistCm: nullableNum,
      hipCm: nullableNum,
      thighCm: nullableNum,
      calfCm: nullableNum,
      chestCm: nullableNum,
      armCm: nullableNum,
    })
    .default({}),
  mobilityRom: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        name: z.string().trim().min(1).max(120),
        unit: z.enum(["cm", "grados", "fms_0_3", "si_no"]),
        bilateral: z.boolean(),
        leftValue: z.string().trim().max(32).optional(),
        rightValue: z.string().trim().max(32).optional(),
        singleValue: z.string().trim().max(32).optional(),
        painFlag: z.boolean().optional(),
        notes: z.string().trim().max(300).optional(),
      })
    )
    .max(30)
    .default([]),
  benchmarks: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        exerciseId: z.string().nullable().optional(),
        name: z.string().trim().min(1).max(120),
        category: z.enum([
          "fuerza",
          "potencia",
          "velocidad",
          "resistencia",
          "otro",
        ]),
        value: z.string().trim().min(1).max(80),
        unit: z.enum(["kg", "reps", "cm", "seg", "m", "nivel", "libre"]),
        notes: z.string().trim().max(300).optional(),
      })
    )
    .max(30)
    .default([]),
  redFlags: z.string().trim().max(600).optional().default(""),
  priorities: z.string().trim().max(600).optional().default(""),
  generalNotes: z.string().trim().max(1000).optional().default(""),
});

async function assertCanAccessClient(
  clientId: string,
  authUid: string,
  authRole: "master" | "coach" | "client",
  writeMode: boolean
): Promise<UserDoc> {
  const db = getAdminDb();
  const snap = await db.collection("users").doc(clientId).get();
  if (!snap.exists) {
    throw new ApiAuthError("Alumno no encontrado.", 404, "NOT_FOUND");
  }
  const client = snap.data() as UserDoc;
  if (client.role !== "client") {
    throw new ApiAuthError("El usuario no es un alumno.", 400, "INVALID_ROLE");
  }

  if (writeMode) {
    if (client.coachId !== authUid) {
      throw new ApiAuthError(
        "Solo el entrenador asignado puede registrar evaluaciones.",
        403,
        "FORBIDDEN"
      );
    }
  } else {
    const allowed =
      authRole === "master" ||
      (authRole === "coach" && client.coachId === authUid) ||
      (authRole === "client" && client.uid === authUid);
    if (!allowed) {
      throw new ApiAuthError("Sin permisos para ver evaluaciones.", 403, "FORBIDDEN");
    }
  }
  return client;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ clientId: string }> }
) {
  try {
    const auth = await verifyServerAuth(request);
    const { clientId } = await context.params;
    await assertCanAccessClient(clientId, auth.uid, auth.role, false);

    const db = getAdminDb();
    const snap = await db
      .collection("users")
      .doc(clientId)
      .collection("assessments")
      .get();

    const items: ClientAssessmentDoc[] = snap.docs
      .map((d) => ({ ...(d.data() as ClientAssessmentDoc), id: d.id }))
      .sort((a, b) =>
        b.date !== a.date
          ? b.date.localeCompare(a.date)
          : b.createdAt.localeCompare(a.createdAt)
      );

    return NextResponse.json({ items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ clientId: string }> }
) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const { clientId } = await context.params;
    await assertCanAccessClient(clientId, auth.uid, auth.role, true);

    const body = await request.json();
    const parsed = createAssessmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const ref = db
      .collection("users")
      .doc(clientId)
      .collection("assessments")
      .doc();

    const nowIso = new Date().toISOString();
    const docData: ClientAssessmentDoc = {
      id: ref.id,
      clientId,
      coachId: auth.uid,
      ...parsed.data,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await ref.set(JSON.parse(JSON.stringify(docData)));

    // If weight was recorded, also sync a bodyMetric point so the weight chart reflects it!
    if (
      parsed.data.anthropometry.weightKg &&
      parsed.data.anthropometry.weightKg > 0
    ) {
      await db
        .collection("users")
        .doc(clientId)
        .collection("bodyMetrics")
        .add({
          date: parsed.data.date,
          weightKg: parsed.data.anthropometry.weightKg,
          notes: parsed.data.label,
          recordedBy: auth.uid,
          createdAt: nowIso,
        });
    }

    return NextResponse.json({ item: docData }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ clientId: string }> }
) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const { clientId } = await context.params;
    await assertCanAccessClient(clientId, auth.uid, auth.role, true);

    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ error: "ID requerido." }, { status: 400 });
    }

    const db = getAdminDb();
    await db
      .collection("users")
      .doc(clientId)
      .collection("assessments")
      .doc(id)
      .delete();

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
