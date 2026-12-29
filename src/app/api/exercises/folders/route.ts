import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ApiAuthError,
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";

export interface ExerciseFolderDoc {
  id: string;
  coachId: string;
  name: string;
  exerciseIds: string[];
  createdAt: string;
  updatedAt: string;
}

const createFolderSchema = z.object({
  name: z.string().trim().min(1, "Nombre obligatorio").max(80),
  exerciseIds: z.array(z.string().trim().min(1)).max(500).default([]),
});

const updateFolderSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1).max(80).optional(),
  exerciseIds: z.array(z.string().trim().min(1)).max(500).optional(),
});

export async function GET(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const db = getAdminDb();
    const snap = await db
      .collection("exerciseFolders")
      .where("coachId", "==", auth.uid)
      .get();

    const items: ExerciseFolderDoc[] = snap.docs
      .map((d) => ({ ...(d.data() as ExerciseFolderDoc), id: d.id }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));

    return NextResponse.json({ items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const body = await request.json();
    const parsed = createFolderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const ref = db.collection("exerciseFolders").doc();
    const nowIso = new Date().toISOString();
    const folder: ExerciseFolderDoc = {
      id: ref.id,
      coachId: auth.uid,
      name: parsed.data.name,
      exerciseIds: Array.from(new Set(parsed.data.exerciseIds)),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await ref.set(folder);
    return NextResponse.json({ item: folder }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const body = await request.json();
    const parsed = updateFolderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const ref = db.collection("exerciseFolders").doc(parsed.data.id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: "Carpeta no encontrada." },
        { status: 404 }
      );
    }

    const existing = snap.data() as ExerciseFolderDoc;
    if (existing.coachId !== auth.uid) {
      throw new ApiAuthError("Sin permisos sobre esta carpeta.", 403, "FORBIDDEN");
    }

    const patch: Partial<ExerciseFolderDoc> = {
      updatedAt: new Date().toISOString(),
    };
    if (parsed.data.name !== undefined) patch.name = parsed.data.name;
    if (parsed.data.exerciseIds !== undefined) {
      patch.exerciseIds = Array.from(new Set(parsed.data.exerciseIds));
    }

    await ref.update(patch);
    return NextResponse.json({ item: { ...existing, ...patch, id: ref.id } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ error: "ID requerido." }, { status: 400 });
    }

    const db = getAdminDb();
    const ref = db.collection("exerciseFolders").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: "Carpeta no encontrada." },
        { status: 404 }
      );
    }

    const existing = snap.data() as ExerciseFolderDoc;
    if (existing.coachId !== auth.uid) {
      throw new ApiAuthError("Sin permisos sobre esta carpeta.", 403, "FORBIDDEN");
    }

    await ref.delete();
    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
