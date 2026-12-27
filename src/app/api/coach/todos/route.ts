import { NextResponse } from "next/server";
import { z } from "zod";
import {
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";

const DAY_MS = 24 * 60 * 60 * 1000;

const createTodoSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Escribe una tarea pendiente.")
    .max(240, "Máximo 240 caracteres."),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

const patchTodoSchema = z.object({
  id: z.string().trim().min(1).max(128),
  completed: z.boolean().optional(),
  text: z.string().trim().min(1).max(240).optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

export interface CoachTodoItem {
  id: string;
  text: string;
  date: string | null;
  completed: boolean;
  completedAt: string | null;
  createdAt: string;
}

/**
 * GET /api/coach/todos
 * Returns active pending tasks + tasks completed within the last 24 hours.
 * Automatically purges completed tasks older than 24 hours.
 */
export async function GET(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const db = getAdminDb();
    const colRef = db
      .collection("users")
      .doc(auth.uid)
      .collection("coachTodos");
    const snap = await colRef.get();

    const nowMs = Date.now();
    const expiredIds: string[] = [];
    const items: CoachTodoItem[] = [];

    for (const d of snap.docs) {
      const data = d.data();
      const text = String(data.text || "");
      if (!text) continue;
      const completed = Boolean(data.completed);
      const completedAt =
        typeof data.completedAt === "string" ? data.completedAt : null;

      if (completed && completedAt) {
        const doneMs = Date.parse(completedAt);
        if (Number.isFinite(doneMs) && nowMs - doneMs >= DAY_MS) {
          expiredIds.push(d.id);
          continue;
        }
      }

      items.push({
        id: d.id,
        text,
        date: typeof data.date === "string" ? data.date : null,
        completed,
        completedAt,
        createdAt: String(data.createdAt || ""),
      });
    }

    // Lazily delete expired (>24h completed) todos in background
    if (expiredIds.length > 0) {
      const batch = db.batch();
      for (const id of expiredIds) {
        batch.delete(colRef.doc(id));
      }
      await batch.commit();
    }

    // Pending first (newest first), then completed (most recently completed first)
    items.sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return b.createdAt.localeCompare(a.createdAt);
    });

    return NextResponse.json({ items });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST /api/coach/todos
 * Adds a new pending task for the authenticated coach/master.
 */
export async function POST(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const body = await request.json();
    const parsed = createTodoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Tarea inválida." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const ref = db
      .collection("users")
      .doc(auth.uid)
      .collection("coachTodos")
      .doc();

    const item: CoachTodoItem = {
      id: ref.id,
      text: parsed.data.text,
      date: parsed.data.date ?? null,
      completed: false,
      completedAt: null,
      createdAt: new Date().toISOString(),
    };

    await ref.set(item);
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * PATCH /api/coach/todos
 * Marks a task as completed (auto-expires after 24h) or pending again.
 */
export async function PATCH(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const body = await request.json();
    const parsed = patchTodoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos inválidos." },
        { status: 400 }
      );
    }

    const { id, completed, text, date } = parsed.data;
    const updates: Record<string, unknown> = {};
    if (typeof completed === "boolean") {
      updates.completed = completed;
      updates.completedAt = completed ? new Date().toISOString() : null;
    }
    if (typeof text === "string") {
      updates.text = text;
    }
    if (date !== undefined) {
      updates.date = date;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "No hay cambios para guardar." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    await db
      .collection("users")
      .doc(auth.uid)
      .collection("coachTodos")
      .doc(id)
      .update(updates);

    return NextResponse.json({ id, ...updates });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * DELETE /api/coach/todos?id=<todoId>
 * Permanently removes a task immediately.
 */
export async function DELETE(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();
    if (!id || id.length > 128) {
      return NextResponse.json(
        { error: "ID de tarea requerido." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    await db
      .collection("users")
      .doc(auth.uid)
      .collection("coachTodos")
      .doc(id)
      .delete();

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
