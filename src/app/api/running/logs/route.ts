import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ApiAuthError,
  handleApiError,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import type { RunningLogDoc } from "@/types/running";
import type { UserDoc } from "@/types/user";

const createRunSchema = z.object({
  clientId: z.string().min(1).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida."),
  title: z.string().trim().min(1).max(120),
  distanceKm: z.number().positive().max(300),
  movingTimeSec: z.number().int().positive().max(86400),
  avgHr: z.number().int().min(40).max(240).nullable().optional(),
  elevationGainM: z.number().min(0).max(10000).nullable().optional(),
  notes: z.string().trim().max(500).optional().default(""),
});

async function resolveTargetClient(
  requestedClientId: string | null,
  authUid: string,
  authRole: "master" | "coach" | "client"
): Promise<string> {
  const targetId =
    authRole === "client" ? authUid : requestedClientId || authUid;

  const db = getAdminDb();
  const snap = await db.collection("users").doc(targetId).get();
  if (!snap.exists) {
    throw new ApiAuthError("Alumno no encontrado.", 404, "NOT_FOUND");
  }
  const user = snap.data() as UserDoc;
  if (
    authRole === "coach" &&
    user.uid !== authUid &&
    user.coachId !== authUid
  ) {
    throw new ApiAuthError("Sin permisos para este alumno.", 403, "FORBIDDEN");
  }
  return targetId;
}

export async function GET(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope");

    const db = getAdminDb();

    if (
      scope === "coach" &&
      (auth.role === "coach" || auth.role === "master")
    ) {
      const clientsSnap = await db
        .collection("users")
        .where("coachId", "==", auth.uid)
        .select("role")
        .get();
      const clientIds = clientsSnap.docs
        .filter((d) => (d.data() as UserDoc).role === "client")
        .map((d) => d.id);

      const snaps = await Promise.all(
        clientIds.map((cid) =>
          db
            .collection("users")
            .doc(cid)
            .collection("runningLogs")
            .get()
            .then((s) =>
              s.docs.map((d) => ({
                ...(d.data() as RunningLogDoc),
                id: d.id,
                clientId: cid,
              }))
            )
        )
      );

      const items = snaps
        .flat()
        .sort((a, b) =>
          b.date !== a.date
            ? b.date.localeCompare(a.date)
            : (b.createdAt || "").localeCompare(a.createdAt || "")
        );

      return NextResponse.json({ items });
    }

    const targetId = await resolveTargetClient(
      searchParams.get("clientId"),
      auth.uid,
      auth.role
    );

    const snap = await db
      .collection("users")
      .doc(targetId)
      .collection("runningLogs")
      .get();

    const items: RunningLogDoc[] = snap.docs
      .map((d) => ({ ...(d.data() as RunningLogDoc), id: d.id }))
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

export async function POST(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    const body = await request.json();
    const parsed = createRunSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos." },
        { status: 400 }
      );
    }

    const targetId = await resolveTargetClient(
      parsed.data.clientId ?? null,
      auth.uid,
      auth.role
    );

    const paceSecPerKm =
      parsed.data.distanceKm > 0
        ? Math.round(parsed.data.movingTimeSec / parsed.data.distanceKm)
        : null;

    const db = getAdminDb();
    const ref = db
      .collection("users")
      .doc(targetId)
      .collection("runningLogs")
      .doc();
    const nowIso = new Date().toISOString();

    const docData: RunningLogDoc = {
      id: ref.id,
      clientId: targetId,
      date: parsed.data.date,
      title: parsed.data.title,
      distanceKm: Number(parsed.data.distanceKm.toFixed(2)),
      movingTimeSec: parsed.data.movingTimeSec,
      paceSecPerKm,
      avgHr: parsed.data.avgHr ?? null,
      elevationGainM: parsed.data.elevationGainM ?? null,
      notes: parsed.data.notes,
      source: "manual",
      externalId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await ref.set(docData);

    // If a client logs a run, auto-complete any scheduled running session for that date
    // and notify their assigned coach.
    if (auth.role === "client") {
      try {
        const [clientSnap, sessSnap] = await Promise.all([
          db.collection("users").doc(targetId).get(),
          db
            .collection("scheduledSessions")
            .where("clientId", "==", targetId)
            .get(),
        ]);

        const matchingSessions = sessSnap.docs.filter((d) => {
          const s = d.data() as {
            date?: string;
            type?: string;
            status?: string;
          };
          return (
            s.date === parsed.data.date &&
            s.type === "running" &&
            s.status !== "completed"
          );
        });

        const batch = db.batch();
        let hasWrites = false;

        for (const sDoc of matchingSessions) {
          batch.update(sDoc.ref, {
            status: "completed",
            activeLock: null,
            updatedAt: nowIso,
          });
          hasWrites = true;
        }

        const clientData = clientSnap.data() as UserDoc | undefined;
        if (clientData?.coachId) {
          const notifRef = db.collection("notifications").doc();
          const clientName =
            `${clientData.firstName ?? ""} ${clientData.lastName ?? ""}`.trim() ||
            "Alumno";
          const mins = Math.round(docData.movingTimeSec / 60);
          batch.set(notifRef, {
            id: notifRef.id,
            recipientUid: clientData.coachId,
            type: "new_run",
            title: `${clientName} registró una corrida`,
            body: `${docData.distanceKm} km · ${mins} min (${docData.date})`,
            read: false,
            link: `/coach/alumnos/${encodeURIComponent(targetId)}`,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          hasWrites = true;
        }

        if (hasWrites) {
          await batch.commit();
        }
      } catch {
        // Non-blocking enrichment
      }
    }

    return NextResponse.json({ item: docData }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ error: "ID requerido." }, { status: 400 });
    }
    const targetId = await resolveTargetClient(
      searchParams.get("clientId"),
      auth.uid,
      auth.role
    );

    await getAdminDb()
      .collection("users")
      .doc(targetId)
      .collection("runningLogs")
      .doc(id)
      .delete();

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
