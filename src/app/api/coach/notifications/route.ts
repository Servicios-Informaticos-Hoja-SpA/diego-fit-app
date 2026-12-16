import { NextResponse } from "next/server";
import { z } from "zod";
import {
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";

export interface CoachNotificationItem {
  id: string;
  title: string;
  detail: string;
  date: string;
  clientId?: string;
  read: boolean;
}

const patchSchema = z.object({
  action: z.enum(["mark_read", "mark_all_read", "clear_all"]),
  id: z.string().min(1).max(120).optional(),
});

export async function GET(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const db = getAdminDb();
    const stateRef = db
      .collection("users")
      .doc(auth.uid)
      .collection("coachNotificationState")
      .doc("meta");

    const [stateSnap, logsSnap, clientsSnap] = await Promise.all([
      stateRef.get(),
      db
        .collection("workoutLogs")
        .where("coachId", "==", auth.uid)
        .limit(40)
        .get(),
      db
        .collection("users")
        .where("coachId", "==", auth.uid)
        .get(),
    ]);

    const stateData = (stateSnap.data() as {
      readIds?: string[];
      clearedAt?: string;
    }) ?? {};
    const readSet = new Set(stateData.readIds ?? []);
    const clearedAt = stateData.clearedAt ?? "";

    const clientNames = new Map<string, string>();
    for (const d of clientsSnap.docs) {
      const u = d.data() as { firstName?: string; lastName?: string; email?: string };
      clientNames.set(
        d.id,
        `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.email || "Alumno"
      );
    }

    const items: CoachNotificationItem[] = [];

    for (const d of logsSnap.docs) {
      const log = d.data() as {
        clientId: string;
        completedAt: string;
        scheduledDate: string;
        durationSec?: number;
        clientFeedback?: string;
      };
      if (clearedAt && log.completedAt <= clearedAt) continue;

      const id = `log_${d.id}`;
      const name = clientNames.get(log.clientId) || "Alumno";
      const mins = Math.round((log.durationSec ?? 0) / 60);
      items.push({
        id,
        title: `${name} completó su entrenamiento`,
        detail: log.clientFeedback
          ? `${mins} min · "${log.clientFeedback}"`
          : `${mins} min · ${log.scheduledDate}`,
        date: log.completedAt,
        clientId: log.clientId,
        read: readSet.has(id),
      });
    }

    items.sort((a, b) => b.date.localeCompare(a.date));
    const trimmed = items.slice(0, 20);
    const unreadCount = trimmed.filter((i) => !i.read).length;

    return NextResponse.json({ items: trimmed, unreadCount });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const body = await request.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
    }

    const db = getAdminDb();
    const stateRef = db
      .collection("users")
      .doc(auth.uid)
      .collection("coachNotificationState")
      .doc("meta");

    const snap = await stateRef.get();
    const current = (snap.data() as { readIds?: string[]; clearedAt?: string }) ?? {};
    const readIds = new Set(current.readIds ?? []);

    if (parsed.data.action === "mark_read" && parsed.data.id) {
      readIds.add(parsed.data.id);
      await stateRef.set(
        { readIds: Array.from(readIds).slice(-100), clearedAt: current.clearedAt ?? "" },
        { merge: true }
      );
    } else if (parsed.data.action === "mark_all_read") {
      const logsSnap = await db
        .collection("workoutLogs")
        .where("coachId", "==", auth.uid)
        .limit(40)
        .get();
      for (const d of logsSnap.docs) readIds.add(`log_${d.id}`);
      await stateRef.set(
        { readIds: Array.from(readIds).slice(-100), clearedAt: current.clearedAt ?? "" },
        { merge: true }
      );
    } else if (parsed.data.action === "clear_all") {
      await stateRef.set(
        { readIds: [], clearedAt: new Date().toISOString() },
        { merge: true }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
