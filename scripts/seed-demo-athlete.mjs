/**
 * Idempotent script that creates a rich demo athlete assigned to Diego (master)
 * with 7 weeks of progressive workout history, PR progression, body metrics,
 * notes, and an active session scheduled for today.
 *
 * Usage:
 *   node --env-file=.env.local scripts/seed-demo-athlete.mjs
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const rawPrivateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY;

if (!projectId || !clientEmail || !rawPrivateKey) {
  console.error("Missing Firebase Admin env vars in .env.local");
  process.exit(1);
}

const app =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey: rawPrivateKey.replace(/\\n/g, "\n"),
        }),
      });

const auth = getAuth(app);
const db = getFirestore(app);

const MASTER_EMAIL = process.env.SEED_MASTER_EMAIL || "diego@diegofit.local";
const DEMO_EMAIL = "lucas.silva@diegofit.local";
const DEMO_PASSWORD = "LucasDemo2026!";

function getSantiagoTodayIso() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

function addDaysIso(iso, deltaDays) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function getWeekStartMonday(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const diff = dow === 0 ? -6 : 1 - dow;
  return addDaysIso(iso, diff);
}

function findExercise(allExercises, patterns, fallbackName) {
  for (const pat of patterns) {
    const regex = new RegExp(pat, "i");
    const found = allExercises.find((e) => regex.test(e.name));
    if (found) return found;
  }
  return {
    id: `fallback_${fallbackName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
    name: fallbackName,
    metricType: "weight_reps",
  };
}

function calcVolume(entries) {
  let vol = 0;
  for (const entry of entries) {
    for (const s of entry.sets) {
      if (!s.completed) continue;
      const w = Number(s.actualWeight || 0);
      const reps = Number.parseInt(String(s.actualReps || "0"), 10) || 0;
      if (w > 0 && reps > 0) vol += w * reps;
    }
  }
  return Math.round(vol);
}

async function main() {
  // 1. Find Diego (master)
  const masterAuth = await auth.getUserByEmail(MASTER_EMAIL);
  const masterUid = masterAuth.uid;
  console.log(`[master] ${MASTER_EMAIL} (${masterUid})`);

  // 2. Upsert Demo Athlete (Lucas Silva)
  let demoAuth;
  try {
    demoAuth = await auth.getUserByEmail(DEMO_EMAIL);
    console.log(`[exists] demo client: ${DEMO_EMAIL} (${demoAuth.uid})`);
  } catch {
    demoAuth = await auth.createUser({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
      displayName: "Lucas Silva",
      disabled: false,
    });
    console.log(`[created] demo client: ${DEMO_EMAIL} (${demoAuth.uid})`);
  }

  const clientId = demoAuth.uid;
  await auth.setCustomUserClaims(clientId, {
    role: "client",
    coachId: masterUid,
    active: true,
  });

  const todayIso = getSantiagoTodayIso();
  const currentMonday = getWeekStartMonday(todayIso);
  const nowIso = new Date().toISOString();

  await db
    .collection("users")
    .doc(clientId)
    .set(
      {
        uid: clientId,
        role: "client",
        coachId: masterUid,
        active: true,
        email: DEMO_EMAIL,
        firstName: "Lucas",
        lastName: "Silva",
        phone: "+56 9 8421 3390",
        photoUrl: null,
        mustChangePassword: false,
        onboardingCompleted: true,
        tourCompleted: true,
        preferredUnit: "kg",
        preferredTheme: "dark",
        autoPlayVideos: true,
        clientProfile: {
          birthDate: "1998-05-14",
          gender: "Masculino",
          heightCm: 179,
          initialWeightKg: 78.4,
          goal: "Potencia de tren inferior, velocidad de cambio de dirección y fuerza relativa para fútbol",
          injuriesNotes:
            "Esguince leve de tobillo derecho hace 8 meses (recuperado, mantener propiocepción en entrada en calor).",
        },
        paymentReminder: {
          enabled: true,
          dueDate: addDaysIso(todayIso, 12),
          note: "Plan mensual personalizado · Al día",
        },
        createdAt: `${addDaysIso(todayIso, -56)}T12:00:00.000Z`,
        updatedAt: nowIso,
      },
      { merge: true }
    );

  // 3. Load real exercises from Firestore global library
  const exSnap = await db.collection("exercises").get();
  const allExercises = exSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  console.log(`[exercises] loaded ${allExercises.length} from Firestore`);

  const exSquat = findExercise(
    allExercises,
    ["sentadilla con barra", "sentadilla trasera", "sentadilla frontal", "sentadilla"],
    "Sentadilla con barra"
  );
  const exRdl = findExercise(
    allExercises,
    ["peso muerto rumano", "peso muerto"],
    "Peso muerto rumano con barra"
  );
  const exLunge = findExercise(
    allExercises,
    ["estocada", "zancada", "búlgara", "bulgara"],
    "Sentadilla búlgara con mancuernas"
  );
  const exHipThrust = findExercise(
    allExercises,
    ["puente de glúteo", "hip thrust", "empuje de cadera", "glúteo"],
    "Empuje de cadera con barra"
  );
  const exBench = findExercise(
    allExercises,
    ["press de banca", "press con mancuerna", "press plano", "flexiones"],
    "Press de banca con mancuernas"
  );
  const exRow = findExercise(
    allExercises,
    ["remo con barra", "remo con mancuerna", "remo"],
    "Remo con mancuerna a un brazo"
  );
  const exOhp = findExercise(
    allExercises,
    ["press militar", "press de hombros", "press vertical"],
    "Press militar con mancuernas"
  );
  const exMobility = findExercise(
    allExercises,
    ["movilidad", "cadera", "estiramiento", "activación"],
    "Movilidad dinámica de cadera"
  );
  const exCore = findExercise(
    allExercises,
    ["plancha", "dead bug", "pallof", "core", "abdom"],
    "Plancha frontal con control respiratorio"
  );
  const exAgility = findExercise(
    allExercises,
    ["sprint", "salto", "pliomet", "agilidad", "desplazamiento", "box jump"],
    "Saltos pliométricos y aceleración 10m"
  );

  // 4. Clean previous demo documents for idempotency
  const oldLegacySessions = await db
    .collection("sessions")
    .where("clientId", "==", clientId)
    .get();
  const oldSessions = await db
    .collection("scheduledSessions")
    .where("clientId", "==", clientId)
    .get();
  const oldLogs = await db
    .collection("workoutLogs")
    .where("clientId", "==", clientId)
    .get();
  const oldMetrics = await db
    .collection("users")
    .doc(clientId)
    .collection("bodyMetrics")
    .get();
  const oldShared = await db
    .collection("users")
    .doc(clientId)
    .collection("sharedNotes")
    .get();
  const oldPrivate = await db
    .collection("users")
    .doc(clientId)
    .collection("privateCoachNotes")
    .get();

  let cleanupBatch = db.batch();
  let ops = 0;
  for (const snap of [
    oldLegacySessions,
    oldSessions,
    oldLogs,
    oldMetrics,
    oldShared,
    oldPrivate,
  ]) {
    for (const d of snap.docs) {
      cleanupBatch.delete(d.ref);
      ops++;
      if (ops >= 400) {
        await cleanupBatch.commit();
        cleanupBatch = db.batch();
        ops = 0;
      }
    }
  }
  if (ops > 0) await cleanupBatch.commit();

  // Helper to build a full training session + completed log
  function buildLowerBodySession(weekIdx, dateIso, weekStart, isCompleted) {
    // weekIdx: 0 (6 weeks ago) -> 6 (current week)
    const squatW = 70 + weekIdx * 5; // 70 -> 100 kg
    const rdlW = 65 + weekIdx * 5; // 65 -> 95 kg
    const hipW = 80 + weekIdx * 7.5; // 80 -> 125 kg
    const lungeW = 16 + weekIdx * 2; // 16 -> 28 kg (per hand)

    const sessionId = `demo_lucas_sess_${dateIso}_lower`;
    const phases = [
      {
        phase: "pre",
        blocks: [
          {
            id: "blk_pre_1",
            name: "Movilidad y activación de tobillo/cadera",
            format: "standard",
            items: [
              {
                id: "item_pre_1",
                itemType: "exercise",
                exerciseId: exMobility.id,
                exerciseNameSnapshot: exMobility.name,
                metricType: "time",
                notes: "Control de dorsiflexión tobillo derecho.",
                sets: [
                  { setNumber: 1, targetTimeSec: 60, restSec: 30 },
                  { setNumber: 2, targetTimeSec: 60, restSec: 30 },
                ],
              },
            ],
          },
        ],
      },
      {
        phase: "main",
        blocks: [
          {
            id: "blk_main_1",
            name: "Fuerza principal tren inferior",
            format: "standard",
            items: [
              {
                id: "item_sq",
                itemType: "exercise",
                exerciseId: exSquat.id,
                exerciseNameSnapshot: exSquat.name,
                metricType: "weight_reps",
                notes: "Bajada controlada 3s, subida explosiva.",
                sets: [
                  { setNumber: 1, targetReps: "6", targetWeight: squatW - 5, targetRpe: 7, restSec: 120, tempo: "3-1-X-0" },
                  { setNumber: 2, targetReps: "6", targetWeight: squatW, targetRpe: 8, restSec: 120, tempo: "3-1-X-0" },
                  { setNumber: 3, targetReps: "5", targetWeight: squatW, targetRpe: 8.5, restSec: 150, tempo: "3-1-X-0" },
                  { setNumber: 4, targetReps: "5", targetWeight: squatW + 2.5, targetRpe: 9, restSec: 150, tempo: "3-1-X-0" },
                ],
              },
              {
                id: "item_rdl",
                itemType: "exercise",
                exerciseId: exRdl.id,
                exerciseNameSnapshot: exRdl.name,
                metricType: "weight_reps",
                notes: "Mantener barra pegada a los muslos, bisagra limpia.",
                sets: [
                  { setNumber: 1, targetReps: "8", targetWeight: rdlW - 5, targetRpe: 7.5, restSec: 90 },
                  { setNumber: 2, targetReps: "8", targetWeight: rdlW, targetRpe: 8, restSec: 90 },
                  { setNumber: 3, targetReps: "8", targetWeight: rdlW, targetRpe: 8.5, restSec: 90 },
                ],
              },
            ],
          },
          {
            id: "blk_main_2",
            name: "Unilateral + Cadena posterior",
            format: "superset",
            items: [
              {
                id: "item_hip",
                itemType: "exercise",
                exerciseId: exHipThrust.id,
                exerciseNameSnapshot: exHipThrust.name,
                metricType: "weight_reps",
                sets: [
                  { setNumber: 1, targetReps: "10", targetWeight: hipW, targetRpe: 8, restSec: 60 },
                  { setNumber: 2, targetReps: "10", targetWeight: hipW, targetRpe: 8.5, restSec: 60 },
                  { setNumber: 3, targetReps: "8", targetWeight: hipW + 5, targetRpe: 9, restSec: 60 },
                ],
              },
              {
                id: "item_lunge",
                itemType: "exercise",
                exerciseId: exLunge.id,
                exerciseNameSnapshot: exLunge.name,
                metricType: "weight_reps",
                sets: [
                  { setNumber: 1, targetReps: "8", targetWeight: lungeW, targetRpe: 8, restSec: 60 },
                  { setNumber: 2, targetReps: "8", targetWeight: lungeW, targetRpe: 8, restSec: 60 },
                  { setNumber: 3, targetReps: "8", targetWeight: lungeW, targetRpe: 8.5, restSec: 60 },
                ],
              },
            ],
          },
        ],
      },
      {
        phase: "post",
        blocks: [
          {
            id: "blk_post_1",
            name: "Core anti-rotación",
            format: "standard",
            items: [
              {
                id: "item_core",
                itemType: "exercise",
                exerciseId: exCore.id,
                exerciseNameSnapshot: exCore.name,
                metricType: "time",
                sets: [
                  { setNumber: 1, targetTimeSec: 45, restSec: 30 },
                  { setNumber: 2, targetTimeSec: 45, restSec: 30 },
                  { setNumber: 3, targetTimeSec: 45, restSec: 30 },
                ],
              },
            ],
          },
        ],
      },
    ];

    const sessionDoc = {
      id: sessionId,
      coachId: masterUid,
      clientId,
      date: dateIso,
      weekStartDate: weekStart,
      order: 0,
      type: "training",
      title: `Tren Inferior + Potencia · S${weekIdx + 1}`,
      estimatedMinutes: 55,
      focusTags: ["Fuerza", "Tren Inferior", "Potencia"],
      coachNotes:
        weekIdx >= 4
          ? "Excelente estabilidad de rodilla en las últimas semanas. Priorizá velocidad concéntrica."
          : "Enfocarse en profundidad constante y control excéntrico.",
      sourceTemplateId: null,
      phases,
      status: isCompleted ? "completed" : "scheduled",
      activeLock: null,
      createdAt: `${dateIso}T08:00:00.000Z`,
      updatedAt: `${dateIso}T19:30:00.000Z`,
    };

    if (!isCompleted) return { sessionDoc, logDoc: null };

    const entries = phases.flatMap((ph) =>
      ph.blocks.flatMap((blk) =>
        blk.items.map((item) => ({
          itemId: item.id,
          itemType: item.itemType,
          exerciseId: item.exerciseId,
          exerciseNameSnapshot: item.exerciseNameSnapshot,
          sets: item.sets.map((s) => ({
            setNumber: s.setNumber,
            prescribedReps: s.targetReps ?? null,
            prescribedWeight: s.targetWeight ?? null,
            actualReps: s.targetReps ?? null,
            actualWeight: s.targetWeight ?? null,
            actualTimeSec: s.targetTimeSec ?? null,
            actualRpe: s.targetRpe ?? null,
            completed: true,
          })),
        }))
      )
    );

    const feedbacks = [
      "Buenas sensaciones generales, el tobillo respondió sin molestias.",
      "Subimos carga en sentadilla y salió sólida. Última serie exigente.",
      "Un poco fatigado del partido del domingo, pero completé todo el volumen.",
      "Me sentí muy rápido en la fase concéntrica. Nuevo récord personal.",
      "Excelente sesión presencial, mejoró mucho la bisagra en RDL.",
      "Piernas firmes, gran transferencia a la cancha esta semana.",
      "Récord en sentadilla y empuje de cadera con buena técnica.",
    ];

    const logDoc = {
      id: `demo_lucas_log_${dateIso}_lower`,
      sessionId,
      clientId,
      coachId: masterUid,
      scheduledDate: dateIso,
      completedAt: `${dateIso}T19:15:00.000Z`,
      completedByUid: weekIdx % 2 === 0 ? clientId : masterUid,
      completedByRole: weekIdx % 2 === 0 ? "client" : "master",
      durationSec: (52 + (weekIdx % 4) * 3) * 60,
      totalVolumeKg: calcVolume(entries),
      entries,
      clientFeedback: feedbacks[weekIdx % feedbacks.length],
      postNotes:
        weekIdx === 5
          ? [
              {
                id: `pn_${dateIso}`,
                authorId: masterUid,
                authorRole: "master",
                content:
                  "Gran salto de calidad técnica en los 95 kg. La semana próxima probamos 100 kg en la última serie.",
                createdAt: `${dateIso}T20:00:00.000Z`,
              },
            ]
          : [],
      createdAt: `${dateIso}T19:15:00.000Z`,
      updatedAt: `${dateIso}T19:15:00.000Z`,
    };

    return { sessionDoc, logDoc };
  }

  function buildUpperBodySession(weekIdx, dateIso, weekStart, isCompleted) {
    const benchW = 22 + weekIdx * 2; // 22 -> 34 kg
    const rowW = 20 + weekIdx * 2; // 20 -> 32 kg
    const ohpW = 14 + Math.floor(weekIdx * 1.5); // 14 -> 23 kg

    const sessionId = `demo_lucas_sess_${dateIso}_upper`;
    const phases = [
      {
        phase: "pre",
        blocks: [
          {
            id: "blk_pre_u",
            name: "Activación escapular y torácica",
            format: "standard",
            items: [
              {
                id: "item_pre_u",
                itemType: "exercise",
                exerciseId: exMobility.id,
                exerciseNameSnapshot: exMobility.name,
                metricType: "time",
                sets: [{ setNumber: 1, targetTimeSec: 60, restSec: 30 }],
              },
            ],
          },
        ],
      },
      {
        phase: "main",
        blocks: [
          {
            id: "blk_main_u1",
            name: "Empuje y tracción horizontal",
            format: "superset",
            items: [
              {
                id: "item_bench",
                itemType: "exercise",
                exerciseId: exBench.id,
                exerciseNameSnapshot: exBench.name,
                metricType: "weight_reps",
                sets: [
                  { setNumber: 1, targetReps: "8", targetWeight: benchW - 2, targetRpe: 7.5, restSec: 75 },
                  { setNumber: 2, targetReps: "8", targetWeight: benchW, targetRpe: 8, restSec: 75 },
                  { setNumber: 3, targetReps: "8", targetWeight: benchW, targetRpe: 8.5, restSec: 75 },
                  { setNumber: 4, targetReps: "6", targetWeight: benchW + 2, targetRpe: 9, restSec: 90 },
                ],
              },
              {
                id: "item_row",
                itemType: "exercise",
                exerciseId: exRow.id,
                exerciseNameSnapshot: exRow.name,
                metricType: "weight_reps",
                sets: [
                  { setNumber: 1, targetReps: "10", targetWeight: rowW, targetRpe: 8, restSec: 60 },
                  { setNumber: 2, targetReps: "10", targetWeight: rowW, targetRpe: 8, restSec: 60 },
                  { setNumber: 3, targetReps: "10", targetWeight: rowW + 2, targetRpe: 8.5, restSec: 60 },
                ],
              },
            ],
          },
          {
            id: "blk_main_u2",
            name: "Estabilidad vertical de hombro",
            format: "standard",
            items: [
              {
                id: "item_ohp",
                itemType: "exercise",
                exerciseId: exOhp.id,
                exerciseNameSnapshot: exOhp.name,
                metricType: "weight_reps",
                sets: [
                  { setNumber: 1, targetReps: "8", targetWeight: ohpW, targetRpe: 8, restSec: 90 },
                  { setNumber: 2, targetReps: "8", targetWeight: ohpW, targetRpe: 8.5, restSec: 90 },
                  { setNumber: 3, targetReps: "8", targetWeight: ohpW + 2, targetRpe: 9, restSec: 90 },
                ],
              },
            ],
          },
        ],
      },
      {
        phase: "post",
        blocks: [
          {
            id: "blk_post_u",
            name: "Core y control postural",
            format: "standard",
            items: [
              {
                id: "item_core_u",
                itemType: "exercise",
                exerciseId: exCore.id,
                exerciseNameSnapshot: exCore.name,
                metricType: "time",
                sets: [
                  { setNumber: 1, targetTimeSec: 50, restSec: 30 },
                  { setNumber: 2, targetTimeSec: 50, restSec: 30 },
                ],
              },
            ],
          },
        ],
      },
    ];

    const sessionDoc = {
      id: sessionId,
      coachId: masterUid,
      clientId,
      date: dateIso,
      weekStartDate: weekStart,
      order: 0,
      type: "training",
      title: `Tren Superior + Core · S${weekIdx + 1}`,
      estimatedMinutes: 45,
      focusTags: ["Tren Superior", "Fuerza", "Core"],
      coachNotes: "Controlar retracción escapular y evitar hiperextensión lumbar en press.",
      sourceTemplateId: null,
      phases,
      status: isCompleted ? "completed" : "scheduled",
      activeLock: null,
      createdAt: `${dateIso}T08:00:00.000Z`,
      updatedAt: `${dateIso}T18:45:00.000Z`,
    };

    if (!isCompleted) return { sessionDoc, logDoc: null };

    const entries = phases.flatMap((ph) =>
      ph.blocks.flatMap((blk) =>
        blk.items.map((item) => ({
          itemId: item.id,
          itemType: item.itemType,
          exerciseId: item.exerciseId,
          exerciseNameSnapshot: item.exerciseNameSnapshot,
          sets: item.sets.map((s) => ({
            setNumber: s.setNumber,
            prescribedReps: s.targetReps ?? null,
            prescribedWeight: s.targetWeight ?? null,
            actualReps: s.targetReps ?? null,
            actualWeight: s.targetWeight ?? null,
            actualTimeSec: s.targetTimeSec ?? null,
            actualRpe: s.targetRpe ?? null,
            completed: true,
          })),
        }))
      )
    );

    const logDoc = {
      id: `demo_lucas_log_${dateIso}_upper`,
      sessionId,
      clientId,
      coachId: masterUid,
      scheduledDate: dateIso,
      completedAt: `${dateIso}T18:40:00.000Z`,
      completedByUid: clientId,
      completedByRole: "client",
      durationSec: (44 + (weekIdx % 3) * 3) * 60,
      totalVolumeKg: calcVolume(entries),
      entries,
      clientFeedback:
        weekIdx >= 4
          ? "Mucho mejor control del hombro derecho en el press militar."
          : "Buen ritmo en la superserie, descansos justos.",
      postNotes: [],
      createdAt: `${dateIso}T18:40:00.000Z`,
      updatedAt: `${dateIso}T18:40:00.000Z`,
    };

    return { sessionDoc, logDoc };
  }

  function buildSpeedAgilitySession(weekIdx, dateIso, weekStart, status) {
    const squatPowerW = 55 + weekIdx * 4;
    const sessionId = `demo_lucas_sess_${dateIso}_speed`;
    const phases = [
      {
        phase: "pre",
        blocks: [
          {
            id: "blk_pre_s",
            name: "Activación neuromuscular",
            format: "standard",
            items: [
              {
                id: "item_pre_s",
                itemType: "exercise",
                exerciseId: exMobility.id,
                exerciseNameSnapshot: exMobility.name,
                metricType: "time",
                sets: [{ setNumber: 1, targetTimeSec: 60, restSec: 30 }],
              },
            ],
          },
        ],
      },
      {
        phase: "main",
        blocks: [
          {
            id: "blk_main_s1",
            name: "Potencia y velocidad específica fútbol",
            format: "standard",
            items: [
              {
                id: "item_agil",
                itemType: "exercise",
                exerciseId: exAgility.id,
                exerciseNameSnapshot: exAgility.name,
                metricType: "reps",
                notes: "Máxima intención de despegue. Recuperación completa entre series.",
                sets: [
                  { setNumber: 1, targetReps: "5", restSec: 90 },
                  { setNumber: 2, targetReps: "5", restSec: 90 },
                  { setNumber: 3, targetReps: "5", restSec: 90 },
                  { setNumber: 4, targetReps: "5", restSec: 90 },
                ],
              },
              {
                id: "item_sq_pwr",
                itemType: "exercise",
                exerciseId: exSquat.id,
                exerciseNameSnapshot: exSquat.name,
                metricType: "weight_reps",
                notes: "Velocidad explosiva (carga submáxima ~65%).",
                sets: [
                  { setNumber: 1, targetReps: "4", targetWeight: squatPowerW, targetRpe: 6.5, restSec: 90 },
                  { setNumber: 2, targetReps: "4", targetWeight: squatPowerW, targetRpe: 7, restSec: 90 },
                  { setNumber: 3, targetReps: "4", targetWeight: squatPowerW, targetRpe: 7, restSec: 90 },
                ],
              },
            ],
          },
        ],
      },
      {
        phase: "post",
        blocks: [
          {
            id: "blk_post_s",
            name: "Vuelta a la calma y core",
            format: "standard",
            items: [
              {
                id: "item_core_s",
                itemType: "exercise",
                exerciseId: exCore.id,
                exerciseNameSnapshot: exCore.name,
                metricType: "time",
                sets: [
                  { setNumber: 1, targetTimeSec: 45, restSec: 30 },
                  { setNumber: 2, targetTimeSec: 45, restSec: 30 },
                ],
              },
            ],
          },
        ],
      },
    ];

    const sessionDoc = {
      id: sessionId,
      coachId: masterUid,
      clientId,
      date: dateIso,
      weekStartDate: weekStart,
      order: 0,
      type: "training",
      title: `Velocidad + Agilidad Fútbol · S${weekIdx + 1}`,
      estimatedMinutes: 50,
      focusTags: ["Velocidad", "Fútbol", "Pliometría"],
      coachNotes: "Sesión orientada a transferencia pre-partido. Calidad sobre fatiga.",
      sourceTemplateId: null,
      phases,
      status,
      activeLock: null,
      createdAt: `${dateIso}T08:00:00.000Z`,
      updatedAt: `${dateIso}T19:00:00.000Z`,
    };

    if (status !== "completed") return { sessionDoc, logDoc: null };

    const entries = phases.flatMap((ph) =>
      ph.blocks.flatMap((blk) =>
        blk.items.map((item) => ({
          itemId: item.id,
          itemType: item.itemType,
          exerciseId: item.exerciseId,
          exerciseNameSnapshot: item.exerciseNameSnapshot,
          sets: item.sets.map((s) => ({
            setNumber: s.setNumber,
            prescribedReps: s.targetReps ?? null,
            prescribedWeight: s.targetWeight ?? null,
            actualReps: s.targetReps ?? null,
            actualWeight: s.targetWeight ?? null,
            actualTimeSec: s.targetTimeSec ?? null,
            actualRpe: s.targetRpe ?? null,
            completed: true,
          })),
        }))
      )
    );

    const logDoc = {
      id: `demo_lucas_log_${dateIso}_speed`,
      sessionId,
      clientId,
      coachId: masterUid,
      scheduledDate: dateIso,
      completedAt: `${dateIso}T17:45:00.000Z`,
      completedByUid: masterUid,
      completedByRole: "master",
      durationSec: 48 * 60,
      totalVolumeKg: calcVolume(entries),
      entries,
      clientFeedback: "Piernas frescas para el fin de semana. Muy buenos tiempos de reacción.",
      postNotes: [],
      createdAt: `${dateIso}T17:45:00.000Z`,
      updatedAt: `${dateIso}T17:45:00.000Z`,
    };

    return { sessionDoc, logDoc };
  }

  function buildRestSession(dateIso, weekStart) {
    return {
      id: `demo_lucas_sess_${dateIso}_rest`,
      coachId: masterUid,
      clientId,
      date: dateIso,
      weekStartDate: weekStart,
      order: 0,
      type: "rest",
      title: "Descanso activo y recuperación",
      estimatedMinutes: 15,
      focusTags: ["Recuperación", "Movilidad"],
      coachNotes:
        "Caminata suave 20 min + movilidad de cadera e isquiotibiales. Priorizar 8h de sueño e hidratación.",
      sourceTemplateId: null,
      phases: [],
      status: dateIso < todayIso ? "completed" : "scheduled",
      activeLock: null,
      createdAt: `${dateIso}T08:00:00.000Z`,
      updatedAt: `${dateIso}T08:00:00.000Z`,
    };
  }

  // 5. Generate 6 past weeks + current week
  const sessionsToWrite = [];
  const logsToWrite = [];

  for (let w = 0; w < 6; w++) {
    const weekOffset = (w - 6) * 7; // -42, -35, -28, -21, -14, -7
    const wkStart = addDaysIso(currentMonday, weekOffset);
    const mon = wkStart;
    const wed = addDaysIso(wkStart, 2);
    const thu = addDaysIso(wkStart, 3);
    const fri = addDaysIso(wkStart, 4);

    const s1 = buildLowerBodySession(w, mon, wkStart, true);
    sessionsToWrite.push(s1.sessionDoc);
    if (s1.logDoc) logsToWrite.push(s1.logDoc);

    const s2 = buildUpperBodySession(w, wed, wkStart, true);
    sessionsToWrite.push(s2.sessionDoc);
    if (s2.logDoc) logsToWrite.push(s2.logDoc);

    sessionsToWrite.push(buildRestSession(thu, wkStart));

    // Make week 2 Friday missed for realistic adherence (~94%)
    const friStatus = w === 2 ? "missed" : "completed";
    const s3 = buildSpeedAgilitySession(w, fri, wkStart, friStatus);
    sessionsToWrite.push(s3.sessionDoc);
    if (s3.logDoc) logsToWrite.push(s3.logDoc);
  }

  // Current week (weekIdx = 6):
  // Fill Mon, Wed, Fri, and ensure TODAY has a ready-to-train scheduled session!
  const curMon = currentMonday;
  const curWed = addDaysIso(currentMonday, 2);
  const curThu = addDaysIso(currentMonday, 3);
  const curFri = addDaysIso(currentMonday, 4);

  const scheduledDays = new Set([curMon, curWed, curThu, curFri]);

  const curLower = buildLowerBodySession(6, curMon, currentMonday, curMon < todayIso);
  sessionsToWrite.push(curLower.sessionDoc);
  if (curLower.logDoc) logsToWrite.push(curLower.logDoc);

  const curUpper = buildUpperBodySession(6, curWed, currentMonday, curWed < todayIso);
  sessionsToWrite.push(curUpper.sessionDoc);
  if (curUpper.logDoc) logsToWrite.push(curUpper.logDoc);

  sessionsToWrite.push(buildRestSession(curThu, currentMonday));

  const curSpeed = buildSpeedAgilitySession(
    6,
    curFri,
    currentMonday,
    curFri < todayIso ? "completed" : "scheduled"
  );
  sessionsToWrite.push(curSpeed.sessionDoc);
  if (curSpeed.logDoc) logsToWrite.push(curSpeed.logDoc);

  // If today is Sat/Sun/Tue (not already a training session), add an active training session for TODAY
  if (!scheduledDays.has(todayIso) || todayIso === curThu) {
    const todaySpeed = buildSpeedAgilitySession(6, todayIso, currentMonday, "scheduled");
    todaySpeed.sessionDoc.id = `demo_lucas_sess_${todayIso}_today`;
    todaySpeed.sessionDoc.title = "Fuerza Explosiva + Transferencia · Hoy";
    todaySpeed.sessionDoc.order = todayIso === curThu ? 1 : 0;
    sessionsToWrite.push(todaySpeed.sessionDoc);
  }

  // 6. Body metrics (8 weekly entries showing steady athletic recomposition)
  const weightSeries = [78.4, 78.1, 77.6, 77.3, 76.9, 76.5, 76.1, 75.8];
  const metricNotes = [
    "Evaluación inicial",
    "Buena hidratación",
    "Ajuste de ingesta post-entreno",
    "Estable con aumento de carga",
    "Mejor composición corporal",
    "Pre-partido liga amateur",
    "Semana de pico de fuerza",
    "Control actual · óptimo",
  ];

  // 7. Write everything in batches
  let batch = db.batch();
  let count = 0;
  async function flushIfNeeded() {
    if (count >= 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }

  for (const s of sessionsToWrite) {
    batch.set(
      db.collection("scheduledSessions").doc(s.id),
      JSON.parse(JSON.stringify(s))
    );
    count++;
    await flushIfNeeded();
  }

  for (const l of logsToWrite) {
    batch.set(db.collection("workoutLogs").doc(l.id), JSON.parse(JSON.stringify(l)));
    count++;
    await flushIfNeeded();
  }

  for (let i = 0; i < weightSeries.length; i++) {
    const dIso = addDaysIso(todayIso, -(7 - i) * 7);
    const ref = db
      .collection("users")
      .doc(clientId)
      .collection("bodyMetrics")
      .doc(`demo_metric_${i + 1}`);
    batch.set(ref, {
      date: dIso,
      weightKg: weightSeries[i],
      notes: metricNotes[i],
      recordedBy: i % 2 === 0 ? masterUid : clientId,
      createdAt: `${dIso}T09:00:00.000Z`,
    });
    count++;
    await flushIfNeeded();
  }

  const sharedNotes = [
    {
      id: "demo_shared_1",
      content:
        "Excelente consistencia en las últimas 6 semanas. Ya superaste los 95 kg en sentadilla manteniendo velocidad concéntrica.",
      authorRole: "master",
      scope: "general",
      createdAt: `${addDaysIso(todayIso, -2)}T15:00:00.000Z`,
    },
    {
      id: "demo_shared_2",
      content:
        "Recordá completar los 10 minutos de movilidad de tobillo antes de los partidos del fin de semana.",
      authorRole: "master",
      scope: "general",
      createdAt: `${addDaysIso(todayIso, -9)}T14:20:00.000Z`,
    },
  ];

  const privateNotes = [
    {
      id: "demo_priv_1",
      content:
        "Asimetría en zancada izquierda/derecha prácticamente corregida. Próximo mesociclo: introducir contrastes de potencia (francés).",
      authorRole: "master",
      createdAt: `${addDaysIso(todayIso, -3)}T20:10:00.000Z`,
    },
    {
      id: "demo_priv_2",
      content:
        "Tolera muy bien volumen moderado-alto de tren inferior siempre que mantengamos RPE ≤ 8.5 a 48h del partido.",
      authorRole: "master",
      createdAt: `${addDaysIso(todayIso, -16)}T18:00:00.000Z`,
    },
  ];

  for (const n of sharedNotes) {
    batch.set(
      db.collection("users").doc(clientId).collection("sharedNotes").doc(n.id),
      n
    );
    count++;
    await flushIfNeeded();
  }

  for (const n of privateNotes) {
    batch.set(
      db
        .collection("users")
        .doc(clientId)
        .collection("privateCoachNotes")
        .doc(n.id),
      n
    );
    count++;
    await flushIfNeeded();
  }

  if (count > 0) await batch.commit();

  console.log("\nAlumno demo cargado correctamente:");
  console.log(`  - Nombre: Lucas Silva (${clientId})`);
  console.log(`  - Email: ${DEMO_EMAIL}`);
  console.log(`  - Contraseña: ${DEMO_PASSWORD}`);
  console.log(`  - Sesiones creadas: ${sessionsToWrite.length}`);
  console.log(`  - Entrenamientos completados (workoutLogs): ${logsToWrite.length}`);
  console.log(`  - Registros de peso corporal: ${weightSeries.length}`);
  console.log(`  - Notas compartidas / privadas: ${sharedNotes.length} / ${privateNotes.length}`);
}

main().catch((err) => {
  console.error("Error ejecutando seed-demo-athlete:", err);
  process.exit(1);
});
