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

    const [stateSnap, logsSnap, clientsSnap, notifSnap] = await Promise.all([
      stateRef.get(),
      db
        .collection("workoutLogs")
        .where("coachId", "==", auth.uid)
        .select(
          "clientId",
          "completedAt",
          "scheduledDate",
          "durationSec",
          "clientFeedback"
        )
        .get(),
      db
        .collection("users")
        .where("coachId", "==", auth.uid)
        .select("firstName", "lastName", "email")
        .get(),
      db
        .collection("notifications")
        .where("recipientUid", "==", auth.uid)
        .select("type", "title", "body", "read", "link", "createdAt")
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

    const recentLogs = logsSnap.docs
      .map((d) => ({
        docId: d.id,
        ...(d.data() as {
          clientId: string;
          completedAt: string;
          scheduledDate: string;
          durationSec?: number;
          clientFeedback?: string;
        }),
      }))
      .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))
      .slice(0, 40);

    for (const log of recentLogs) {
      if (log.clientId === auth.uid) continue;
      if (clearedAt && log.completedAt <= clearedAt) continue;

      const id = `log_${log.docId}`;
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

    for (const d of notifSnap.docs) {
      const n = d.data() as {
        type?: string;
        title?: string;
        body?: string;
        read?: boolean;
        link?: string | null;
        createdAt?: string;
      };
      if (
        n.type !== "new_message" &&
        n.type !== "new_note" &&
        n.type !== "new_run"
      ) {
        continue;
      }
      if (clearedAt && (n.createdAt ?? "") <= clearedAt) continue;
      const queryMatch = (n.link ?? "").match(/[?&]clientId=([^&]+)/);
      const pathMatch = (n.link ?? "").match(/\/coach\/alumnos\/([^/?#]+)/);
      const rawClientId = queryMatch?.[1] || pathMatch?.[1];
      const id = `msg_${d.id}`;
      items.push({
        id,
        title: n.title || "Nueva actividad",
        detail: n.body || "",
        date: n.createdAt || new Date().toISOString(),
        clientId: rawClientId ? decodeURIComponent(rawClientId) : undefined,
        read: Boolean(n.read) || readSet.has(id),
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

    const nowIso = new Date().toISOString();

    if (parsed.data.action === "mark_read" && parsed.data.id) {
      readIds.add(parsed.data.id);
      await stateRef.set(
        { readIds: Array.from(readIds).slice(-100), clearedAt: current.clearedAt ?? "" },
        { merge: true }
      );
      if (parsed.data.id.startsWith("msg_")) {
        const rawNotifId = parsed.data.id.slice(4);
        const notifRef = db.collection("notifications").doc(rawNotifId);
        const notifSnap = await notifRef.get();
        if (
          notifSnap.exists &&
          (notifSnap.data() as { recipientUid?: string })?.recipientUid === auth.uid
        ) {
          await notifRef.update({ read: true, updatedAt: nowIso });
        }
      }
    } else if (parsed.data.action === "mark_all_read") {
      const [logsSnap, notifSnap] = await Promise.all([
        db.collection("workoutLogs").where("coachId", "==", auth.uid).get(),
        db
          .collection("notifications")
          .where("recipientUid", "==", auth.uid)
          .get(),
      ]);
      const recentLogIds = logsSnap.docs
        .map((d) => ({
          id: d.id,
          completedAt: String((d.data() as { completedAt?: string }).completedAt ?? ""),
        }))
        .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
        .slice(0, 40);
      for (const l of recentLogIds) readIds.add(`log_${l.id}`);

      const batch = db.batch();
      let batchCount = 0;
      for (const d of notifSnap.docs) {
        readIds.add(`msg_${d.id}`);
        if (!(d.data() as { read?: boolean }).read) {
          batch.update(d.ref, { read: true, updatedAt: nowIso });
          batchCount++;
        }
      }
      if (batchCount > 0) await batch.commit();

      await stateRef.set(
        { readIds: Array.from(readIds).slice(-150), clearedAt: current.clearedAt ?? "" },
        { merge: true }
      );
    } else if (parsed.data.action === "clear_all") {
      const notifSnap = await db
        .collection("notifications")
        .where("recipientUid", "==", auth.uid)
        .get();
      const batch = db.batch();
      let batchCount = 0;
      for (const d of notifSnap.docs) {
        if (!(d.data() as { read?: boolean }).read) {
          batch.update(d.ref, { read: true, updatedAt: nowIso });
          batchCount++;
        }
      }
      if (batchCount > 0) await batch.commit();

      await stateRef.set(
        { readIds: [], clearedAt: nowIso },
        { merge: true }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
