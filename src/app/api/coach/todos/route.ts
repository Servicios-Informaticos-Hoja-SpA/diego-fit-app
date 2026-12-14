import { NextResponse } from "next/server";
import { z } from "zod";
import {
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";

const createTodoSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Escribí una tarea pendiente.")
    .max(240, "Máximo 240 caracteres."),
});

export interface CoachTodoItem {
  id: string;
  text: string;
  createdAt: string;
}

/**
 * GET /api/coach/todos
 * Returns the authenticated coach/master's active pending tasks.
 */
export async function GET(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const db = getAdminDb();
    const snap = await db
      .collection("users")
      .doc(auth.uid)
      .collection("coachTodos")
      .get();

    const items: CoachTodoItem[] = snap.docs
      .map((d) => ({
        id: d.id,
        text: String(d.data().text || ""),
        createdAt: String(d.data().createdAt || ""),
      }))
      .filter((t) => Boolean(t.text))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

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
      createdAt: new Date().toISOString(),
    };

    await ref.set(item);
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * DELETE /api/coach/todos?id=<todoId>
 * Permanently removes a task (used for both Complete and Delete — no history kept).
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
