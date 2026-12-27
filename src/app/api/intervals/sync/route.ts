import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ApiAuthError,
  handleApiError,
  verifyServerAuth,
} from "@/lib/auth/server";
import { addDaysIso, getSantiagoTodayIso } from "@/lib/date/santiago";
import { getAdminDb } from "@/lib/firebase/admin";
import type { RunningLogDoc } from "@/types/running";
import type { UserDoc } from "@/types/user";

const syncSchema = z.object({
  clientId: z.string().min(1).optional(),
  athleteId: z.string().trim().min(1).max(64).optional(),
  daysBack: z.number().int().min(1).max(180).optional().default(45),
});

const linkSchema = z.object({
  clientId: z.string().min(1).optional(),
  intervalsAthleteId: z.string().trim().max(64).nullable().optional(),
  intervalsApiKey: z.string().trim().max(128).nullable().optional(),
});

const RUN_TYPES = new Set([
  "Run",
  "VirtualRun",
  "TrailRun",
  "Treadmill",
  "Track",
]);

interface IntervalsActivity {
  id: string;
  start_date_local?: string;
  name?: string;
  type?: string;
  distance?: number; // meters
  moving_time?: number; // seconds
  elapsed_time?: number; // seconds
  average_heartrate?: number;
  total_elevation_gain?: number;
}

async function resolveTargetUser(
  requestedClientId: string | null | undefined,
  authUid: string,
  authRole: "master" | "coach" | "client"
): Promise<UserDoc> {
  const targetId =
    authRole === "client" ? authUid : requestedClientId || authUid;

  const snap = await getAdminDb().collection("users").doc(targetId).get();
  if (!snap.exists) {
    throw new ApiAuthError("Alumno no encontrado.", 404, "NOT_FOUND");
  }
  const user = { ...(snap.data() as UserDoc), uid: snap.id };
  if (
    authRole === "coach" &&
    user.uid !== authUid &&
    user.coachId !== authUid
  ) {
    throw new ApiAuthError("Sin permisos para este alumno.", 403, "FORBIDDEN");
  }
  return user;
}

export async function PATCH(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    const body = await request.json();
    const parsed = linkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
    }

    const user = await resolveTargetUser(
      parsed.data.clientId,
      auth.uid,
      auth.role
    );
    const updatePatch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };
    if (parsed.data.intervalsAthleteId !== undefined) {
      updatePatch.intervalsAthleteId =
        parsed.data.intervalsAthleteId?.trim() || null;
    }
    if (parsed.data.intervalsApiKey !== undefined) {
      if (user.uid !== auth.uid) {
        throw new ApiAuthError(
          "Solo el propio usuario puede modificar su API Key personal de Intervals.",
          403,
          "FORBIDDEN"
        );
      }
      updatePatch.intervalsApiKey = parsed.data.intervalsApiKey?.trim() || null;
    }

    await getAdminDb().collection("users").doc(user.uid).update(updatePatch);

    return NextResponse.json({
      intervalsAthleteId: updatePatch.intervalsAthleteId ?? user.intervalsAthleteId ?? null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    const body = await request.json().catch(() => ({}));
    const parsed = syncSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Parámetros inválidos." }, { status: 400 });
    }

    const user = await resolveTargetUser(
      parsed.data.clientId,
      auth.uid,
      auth.role
    );

    const personalKey = user.intervalsApiKey?.trim() || "";
    const apiKey = personalKey || process.env.INTERVALS_API_KEY?.trim() || "";
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Falta configurar la API Key de Intervals.icu (puedes pegar tu clave personal en Mi Perfil).",
        },
        { status: 400 }
      );
    }

    const athleteId =
      parsed.data.athleteId ||
      user.intervalsAthleteId?.trim() ||
      (personalKey ? "0" : "");
    if (!athleteId) {
      return NextResponse.json(
        {
          error:
            "Configura tu Athlete ID o tu API Key personal de Intervals.icu en Mi Perfil.",
        },
        { status: 400 }
      );
    }

    const newest = getSantiagoTodayIso();
    const oldest = addDaysIso(newest, -parsed.data.daysBack);
    const basicAuth = Buffer.from(`API_KEY:${apiKey}`).toString("base64");

    const url = `https://intervals.icu/api/v1/athlete/${encodeURIComponent(
      athleteId
    )}/activities?oldest=${oldest}&newest=${newest}`;

    const res = await fetch(url, {
      headers: {
        Authorization: `Basic ${basicAuth}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      const msg =
        res.status === 401 || res.status === 403
          ? "Sin acceso a ese atleta en Intervals.icu. Verifica que el Athlete ID sea correcto y esté vinculado a tu cuenta."
          : `Error de Intervals.icu (HTTP ${res.status}).`;
      return NextResponse.json({ error: msg }, { status: res.status });
    }

    const activities = (await res.json()) as IntervalsActivity[];
    const runs = (Array.isArray(activities) ? activities : []).filter(
      (a) =>
        (!a.type || RUN_TYPES.has(a.type)) &&
        typeof a.distance === "number" &&
        a.distance > 50
    );

    const db = getAdminDb();
    const col = db
      .collection("users")
      .doc(user.uid)
      .collection("runningLogs");
    const nowIso = new Date().toISOString();
    const batch = db.batch();

    for (const run of runs) {
      const docId = `iv_${run.id}`;
      const distanceKm = Number(((run.distance ?? 0) / 1000).toFixed(2));
      const movingTimeSec = Math.round(
        run.moving_time ?? run.elapsed_time ?? 0
      );
      const paceSecPerKm =
        distanceKm > 0 && movingTimeSec > 0
          ? Math.round(movingTimeSec / distanceKm)
          : null;

      const docData: RunningLogDoc = {
        id: docId,
        clientId: user.uid,
        date: (run.start_date_local || newest).slice(0, 10),
        title: run.name?.trim() || "Corrida (Intervals.icu)",
        distanceKm,
        movingTimeSec,
        paceSecPerKm,
        avgHr: run.average_heartrate ? Math.round(run.average_heartrate) : null,
        elevationGainM: run.total_elevation_gain
          ? Math.round(run.total_elevation_gain)
          : null,
        notes: "",
        source: "intervals",
        externalId: String(run.id),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      batch.set(col.doc(docId), docData, { merge: true });
    }

    await batch.commit();

    return NextResponse.json({
      synced: runs.length,
      athleteId,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
