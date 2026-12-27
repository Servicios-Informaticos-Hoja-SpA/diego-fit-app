/**
 * Idempotent seed: test coach "Camila Rojas" (plan PRO) with 3 realistic athletes
 * and ~6 weeks of history: scheduled sessions (training + running with stages),
 * workout logs with progressive loads, running logs, shared conversation,
 * private coach notes, body metrics, assessments, templates, todos & notifications.
 *
 * Usage:
 *   node --env-file=.env.local scripts/seed-test-coach.mjs
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const { FIREBASE_ADMIN_PROJECT_ID: projectId, FIREBASE_ADMIN_CLIENT_EMAIL: clientEmail, FIREBASE_ADMIN_PRIVATE_KEY: rawKey } = process.env;
if (!projectId || !clientEmail || !rawKey) {
  console.error("Missing Firebase Admin env vars in .env.local");
  process.exit(1);
}

const app = getApps()[0] ?? initializeApp({ credential: cert({ projectId, clientEmail, privateKey: rawKey.replace(/\\n/g, "\n") }) });
const auth = getAuth(app);
const db = getFirestore(app);

// ---------- Date helpers (America/Santiago) ----------
function todayIso() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return `${p.find((x) => x.type === "year").value}-${p.find((x) => x.type === "month").value}-${p.find((x) => x.type === "day").value}`;
}
function addDays(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function monday(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(iso, dow === 0 ? -6 : 1 - dow);
}
const at = (iso, hh = 19, mm = 0) => `${iso}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00.000Z`;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const TODAY = todayIso();
const THIS_MONDAY = monday(TODAY);
const WEEKS_BACK = 6;
const NOW = new Date().toISOString();

// ---------- Accounts ----------
const COACH = {
  email: "camila.coach@diegofit.local",
  password: "CamilaCoach2026!",
  firstName: "Camila",
  lastName: "Rojas",
  brandName: "CR Performance",
  loginSlug: "camila",
  accentHex: "#22D3EE",
};

const ATHLETES = [
  {
    key: "runner",
    email: "valentina.runner@diegofit.local",
    password: "Valentina2026!",
    firstName: "Valentina",
    lastName: "Muñoz",
    goal: "Media maratón sub 1:50 (Santiago 21K)",
    heightCm: 165, weightKg: 58, gender: "femenino", birthDate: "1994-03-12",
    injuries: "Molestia leve en tendón de Aquiles derecho (2025).",
  },
  {
    key: "strength",
    email: "tomas.fuerza@diegofit.local",
    password: "Tomas2026!",
    firstName: "Tomás",
    lastName: "Herrera",
    goal: "Aumento de masa muscular y fuerza",
    heightCm: 181, weightKg: 79, gender: "masculino", birthDate: "1998-08-02",
    injuries: null,
  },
  {
    key: "hybrid",
    email: "ignacia.hibrido@diegofit.local",
    password: "Ignacia2026!",
    firstName: "Ignacia",
    lastName: "Soto",
    goal: "Recomposición corporal + correr 10K",
    heightCm: 170, weightKg: 66, gender: "femenino", birthDate: "1991-11-20",
    injuries: "Hombro izquierdo: evitar press tras nuca.",
  },
];

async function upsertAuth(email, password, displayName) {
  try {
    return await auth.getUserByEmail(email);
  } catch {
    return auth.createUser({ email, password, displayName, disabled: false });
  }
}

// ---------- Exercises ----------
async function loadExercises() {
  const snap = await db.collection("exercises").where("scope", "==", "global").get();
  const all = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => !e.archived);
  const find = (patterns, fallback, metric = "weight_reps") => {
    for (const p of patterns) {
      const f = all.find((e) => new RegExp(p, "i").test(e.name));
      if (f) return { id: f.id, name: f.name, metric: f.defaultMetricType || metric };
    }
    return { id: null, name: fallback, metric };
  };
  return {
    squat: find(["sentadilla trasera", "sentadilla con barra", "back squat"], "Sentadilla trasera con barra"),
    bench: find(["press de banca", "bench press"], "Press de banca con barra"),
    deadlift: find(["peso muerto rumano", "peso muerto", "deadlift"], "Peso muerto rumano"),
    row: find(["remo con barra", "remo"], "Remo con barra"),
    ohp: find(["press militar", "press de hombros", "overhead"], "Press militar con mancuernas"),
    pullup: find(["dominada", "pull-up", "jalón"], "Dominadas asistidas", "reps_only"),
    lunge: find(["zancada", "estocada", "lunge"], "Zancadas con mancuernas"),
    hipThrust: find(["hip thrust", "puente de glúteo"], "Hip thrust con barra"),
    curl: find(["curl de b[ií]ceps", "curl"], "Curl de bíceps con mancuernas"),
    plank: find(["plancha", "plank"], "Plancha frontal", "time"),
    calf: find(["gemelo", "pantorrilla", "calf"], "Elevación de talones", "reps_only"),
  };
}

// ---------- Session builders ----------
let itemSeq = 0;
function item(ex, sets, reps, weight, restSec = 90) {
  itemSeq += 1;
  return {
    id: `it_${itemSeq}`,
    itemType: "exercise",
    ...(ex.id ? { exerciseId: ex.id } : {}),
    exerciseNameSnapshot: ex.name,
    metricType: ex.metric,
    sets: Array.from({ length: sets }, (_, i) => ({
      setNumber: i + 1,
      targetReps: String(reps),
      targetWeight: weight ?? null,
      restSec,
    })),
  };
}
function phases(mainItems, preItems = [], postItems = []) {
  const p = [];
  if (preItems.length) p.push({ phase: "pre", blocks: [{ id: "blk_pre", name: "Activación", format: "standard", items: preItems }] });
  p.push({ phase: "main", blocks: [{ id: "blk_main", name: "Bloque principal", format: "standard", items: mainItems }] });
  if (postItems.length) p.push({ phase: "post", blocks: [{ id: "blk_post", name: "Core", format: "circuit", rounds: 3, items: postItems }] });
  return p;
}

function strengthDay(EX, variant, progress) {
  const k = 1 + progress * 0.025; // ~2.5% per week
  const r = (w) => Math.round((w * k) / 2.5) * 2.5;
  if (variant === "A") {
    return { title: "Fuerza A · Tren inferior", minutes: 60, tags: ["Fuerza", "Pierna"], phases: phases(
      [item(EX.squat, 4, 6, r(70), 150), item(EX.deadlift, 3, 8, r(60), 120), item(EX.lunge, 3, 10, r(14))],
      [item(EX.hipThrust, 2, 12, r(40), 60)],
      [item(EX.plank, 3, "40s", null, 30), item(EX.calf, 3, 15, null, 30)]
    ) };
  }
  return { title: "Fuerza B · Tren superior", minutes: 55, tags: ["Fuerza", "Torso"], phases: phases(
    [item(EX.bench, 4, 6, r(55), 150), item(EX.row, 4, 8, r(50), 120), item(EX.ohp, 3, 10, r(14)), item(EX.pullup, 3, 8, null)],
    [],
    [item(EX.curl, 3, 12, r(10), 60), item(EX.plank, 3, "45s", null, 30)]
  ) };
}

const RUN_TEMPLATES = {
  easy: (km, pace) => ({ title: `Rodaje suave ${km}K`, minutes: Math.round(km * 6.3), tags: ["Zona 2"], runningPlan: {
    kind: "Fondo / Rodaje", targetDistanceKm: km, targetPace: pace, targetZone: "Z2 · 140-150 bpm",
    stages: [
      { id: "s1", label: "Calentamiento", mode: "distance", value: 1, repeat: 1, targetPace: "6:40", targetZone: "Z1" },
      { id: "s2", label: "Rodaje", mode: "distance", value: km - 1.5, repeat: 1, targetPace: pace, targetZone: "Z2" },
      { id: "s3", label: "Soltar", mode: "distance", value: 0.5, repeat: 1, targetPace: "6:50", targetZone: "Z1" },
    ] } }),
  intervals: (reps) => ({ title: `Series ${reps}×800m`, minutes: 50, tags: ["Intervalos", "VO2"], runningPlan: {
    kind: "Intervalos", targetDistanceKm: 2 + reps * 0.8 + 1.5, targetPace: "4:50", targetZone: "Z4",
    intervalsDetail: `2 km calentamiento + ${reps}×800m @ 4:50/km (2' pausa) + 1.5 km soltar`,
    stages: [
      { id: "s1", label: "Calentamiento", mode: "distance", value: 2, repeat: 1, targetPace: "6:20", targetZone: "Z2" },
      { id: "s2", label: "Pasadas 800m", mode: "distance", value: 0.8, repeat: reps, restSec: 120, targetPace: "4:50", targetZone: "Z4" },
      { id: "s3", label: "Soltar", mode: "distance", value: 1.5, repeat: 1, targetPace: "6:40", targetZone: "Z1" },
    ] } }),
  tempo: (km) => ({ title: `Tempo ${km}K a ritmo de carrera`, minutes: 55, tags: ["Tempo", "Umbral"], runningPlan: {
    kind: "Tempo / Umbral", targetDistanceKm: km + 3, targetPace: "5:10", targetZone: "Z3",
    stages: [
      { id: "s1", label: "Calentamiento", mode: "distance", value: 2, repeat: 1, targetPace: "6:20", targetZone: "Z2" },
      { id: "s2", label: "Tempo", mode: "distance", value: km, repeat: 1, targetPace: "5:10", targetZone: "Z3" },
      { id: "s3", label: "Soltar", mode: "distance", value: 1, repeat: 1, targetPace: "6:40", targetZone: "Z1" },
    ] } }),
  long: (km) => ({ title: `Fondo largo ${km}K`, minutes: Math.round(km * 6.1), tags: ["Fondo", "Resistencia"], runningPlan: {
    kind: "Fondo largo", targetDistanceKm: km, targetPace: "5:55", targetZone: "Z2",
    stages: [
      { id: "s1", label: "Inicio progresivo", mode: "distance", value: 2, repeat: 1, targetPace: "6:20", targetZone: "Z1" },
      { id: "s2", label: "Fondo", mode: "distance", value: km - 4, repeat: 1, targetPace: "5:55", targetZone: "Z2" },
      { id: "s3", label: "Últimos km a ritmo 21K", mode: "distance", value: 2, repeat: 1, targetPace: "5:12", targetZone: "Z3" },
    ] } }),
};

// Weekly schedule per athlete: [dayOffset, builder(weekIdx)]
function weeklyPlan(athleteKey, EX) {
  if (athleteKey === "runner") {
    return [
      [0, (w) => ({ type: "running", ...RUN_TEMPLATES.easy(6 + Math.floor(w / 2), "6:05") })],
      [1, (w) => ({ type: "training", ...strengthDay(EX, "A", w * 0.4), title: "Fuerza para corredores" })],
      [2, (w) => ({ type: "running", ...RUN_TEMPLATES.intervals(5 + Math.min(w, 3)) })],
      [4, (w) => ({ type: "running", ...RUN_TEMPLATES.tempo(4 + Math.min(w, 4)) })],
      [5, (w) => ({ type: "running", ...RUN_TEMPLATES.long(12 + w * 1.5) })],
    ];
  }
  if (athleteKey === "strength") {
    return [
      [0, (w) => ({ type: "training", ...strengthDay(EX, "A", w) })],
      [1, (w) => ({ type: "training", ...strengthDay(EX, "B", w) })],
      [3, (w) => ({ type: "training", ...strengthDay(EX, "A", w), title: "Fuerza C · Pierna + glúteo" })],
      [4, (w) => ({ type: "training", ...strengthDay(EX, "B", w), title: "Fuerza D · Empuje + tracción" })],
    ];
  }
  return [
    [0, (w) => ({ type: "training", ...strengthDay(EX, "A", w * 0.7) })],
    [2, (w) => ({ type: "running", ...RUN_TEMPLATES.easy(5 + Math.floor(w / 2), "6:30") })],
    [3, (w) => ({ type: "training", ...strengthDay(EX, "B", w * 0.7) })],
    [5, (w) => ({ type: "running", ...RUN_TEMPLATES.intervals(4 + Math.min(w, 2)) })],
  ];
}

const FEEDBACK = [
  "Me sentí muy bien, buena energía.",
  "Cargas cómodas, podría subir un poco la próxima.",
  "Llegué cansada del trabajo pero lo completé.",
  "La última serie costó bastante, RPE 9.",
  "Dormí mal, bajé un poco el peso.",
  "Excelente sesión, sin molestias.",
  null, null,
];

function buildLogEntries(sessPhases, adherence) {
  const entries = [];
  for (const ph of sessPhases) for (const b of ph.blocks) for (const it of b.items) {
    entries.push({
      itemId: it.id,
      itemType: "exercise",
      ...(it.exerciseId ? { exerciseId: it.exerciseId } : {}),
      exerciseNameSnapshot: it.exerciseNameSnapshot,
      sets: it.sets.map((s) => {
        const done = Math.random() < adherence;
        const w = s.targetWeight ? Math.round((s.targetWeight + pick([-2.5, 0, 0, 2.5])) * 2) / 2 : null;
        return {
          setNumber: s.setNumber,
          prescribedReps: s.targetReps,
          prescribedWeight: s.targetWeight ?? null,
          actualReps: done ? String(s.targetReps).replace(/s$/, "") : "",
          actualWeight: done ? w : null,
          actualRpe: done ? Math.round(rnd(6.5, 9)) : null,
          completed: done,
        };
      }),
    });
  }
  return entries;
}
function volumeOf(entries) {
  let v = 0;
  for (const e of entries) for (const s of e.sets) if (s.completed && s.actualWeight) v += s.actualWeight * (parseInt(s.actualReps, 10) || 0);
  return Math.round(v);
}
function paceToSec(p) { const [m, s] = p.split(":").map(Number); return m * 60 + s; }

// ---------- Main ----------
async function main() {
  const EX = await loadExercises();

  // Coach
  const coachAuth = await upsertAuth(COACH.email, COACH.password, `${COACH.firstName} ${COACH.lastName}`);
  const coachId = coachAuth.uid;
  await auth.setCustomUserClaims(coachId, { role: "coach", coachId, active: true });
  await db.collection("users").doc(coachId).set({
    uid: coachId, role: "coach", coachId, active: true, email: COACH.email,
    firstName: COACH.firstName, lastName: COACH.lastName, phone: "+56 9 8765 4321", photoUrl: null,
    mustChangePassword: false, onboardingCompleted: true, tourCompleted: true,
    preferredUnit: "kg", preferredTheme: "dark", autoPlayVideos: true,
    branding: { brandName: COACH.brandName, loginSlug: COACH.loginSlug, logoUrl: null, logoSource: "default",
      accentHex: COACH.accentHex, bio: "Entrenadora de running y fuerza. Preparación para 10K, 21K y 42K.",
      instagramHandle: "@crperformance", whatsappNumber: "+56987654321" },
    subscription: { period: "mensual", planTier: "pro", maxActiveClients: 25, amount: 25000, currency: "CLP", nextDueDate: addDays(TODAY, 20), notes: "Cuenta de prueba" },
    createdAt: at(addDays(THIS_MONDAY, -WEEKS_BACK * 7 - 7), 12), updatedAt: NOW,
  }, { merge: true });
  console.log(`[coach] ${COACH.email} (${coachId})`);

  // Templates
  const tplCol = db.collection("templates");
  const tplSeed = [
    { id: `tpl_${coachId}_fuerzaA`, kind: "routine", name: "Fuerza A · Tren inferior", payload: { type: "training", ...strengthDay(EX, "A", 0) } },
    { id: `tpl_${coachId}_fuerzaB`, kind: "routine", name: "Fuerza B · Tren superior", payload: { type: "training", ...strengthDay(EX, "B", 0) } },
    { id: `tpl_${coachId}_series`, kind: "routine", name: "Series 6×800m", payload: { type: "running", ...RUN_TEMPLATES.intervals(6), phases: [] } },
    { id: `tpl_${coachId}_fondo`, kind: "routine", name: "Fondo largo 16K", payload: { type: "running", ...RUN_TEMPLATES.long(16), phases: [] } },
    { id: `tpl_${coachId}_semana21k`, kind: "week", name: "Semana base 21K", payload: { sessions: [
      { dayOffset: 0, type: "running", ...RUN_TEMPLATES.easy(7, "6:00"), phases: [] },
      { dayOffset: 2, type: "running", ...RUN_TEMPLATES.intervals(6), phases: [] },
      { dayOffset: 4, type: "running", ...RUN_TEMPLATES.tempo(6), phases: [] },
      { dayOffset: 5, type: "running", ...RUN_TEMPLATES.long(16), phases: [] },
    ] } },
  ];
  for (const t of tplSeed) {
    const { payload, ...rest } = t;
    await tplCol.doc(t.id).set(JSON.parse(JSON.stringify({ ...rest, coachId, payload, createdAt: NOW, updatedAt: NOW })));
  }

  // Todos
  const todoCol = db.collection("users").doc(coachId).collection("coachTodos");
  const todos = [
    ["Revisar ritmo de fondo de Valentina antes del sábado", addDays(TODAY, 1)],
    ["Subir cargas de sentadilla a Tomás (+5 kg)", addDays(TODAY, 2)],
    ["Reevaluar hombro de Ignacia", addDays(TODAY, 4)],
    ["Preparar semana de descarga para Valentina", null],
  ];
  for (let i = 0; i < todos.length; i++) {
    await todoCol.doc(`seed_todo_${i}`).set({ id: `seed_todo_${i}`, text: todos[i][0], date: todos[i][1], completed: false, completedAt: null, createdAt: NOW });
  }

  const credentials = [[COACH.email, COACH.password, "coach"]];

  for (const A of ATHLETES) {
    const aAuth = await upsertAuth(A.email, A.password, `${A.firstName} ${A.lastName}`);
    const uid = aAuth.uid;
    credentials.push([A.email, A.password, "alumno"]);
    await auth.setCustomUserClaims(uid, { role: "client", coachId, active: true });
    await db.collection("users").doc(uid).set({
      uid, role: "client", coachId, active: true, email: A.email,
      firstName: A.firstName, lastName: A.lastName, phone: null, photoUrl: null,
      mustChangePassword: false, onboardingCompleted: true, tourCompleted: true,
      preferredUnit: "kg", preferredTheme: "dark", autoPlayVideos: true,
      clientProfile: { birthDate: A.birthDate, gender: A.gender, heightCm: A.heightCm, initialWeightKg: A.weightKg, goal: A.goal, injuriesNotes: A.injuries },
      paymentReminder: { enabled: true, planType: "mensual", amount: 45000, currency: "CLP", nextDueDate: addDays(TODAY, 8 + ATHLETES.indexOf(A) * 5), reminderDaysBefore: 3 },
      createdAt: at(addDays(THIS_MONDAY, -WEEKS_BACK * 7 - 3), 14), updatedAt: NOW,
    }, { merge: true });

    // Clean previous seeded docs for idempotency
    for (const col of ["scheduledSessions", "workoutLogs"]) {
      const old = await db.collection(col).where("clientId", "==", uid).get();
      const b = db.batch();
      old.docs.filter((d) => d.id.startsWith("seed_")).forEach((d) => b.delete(d.ref));
      await b.commit();
    }

    const plan = weeklyPlan(A.key, EX);
    let batch = db.batch();
    let ops = 0;
    const flush = async () => { if (ops) { await batch.commit(); batch = db.batch(); ops = 0; } };
    const runLogs = [];

    // weeks: -WEEKS_BACK .. +1 (next week planned only for 2 athletes to show "missing next week")
    const lastWeek = A.key === "hybrid" ? 0 : 1;
    for (let w = -WEEKS_BACK; w <= lastWeek; w++) {
      const weekStart = addDays(THIS_MONDAY, w * 7);
      const progress = w + WEEKS_BACK;
      plan.forEach(([dayOffset, build], order) => {
        const date = addDays(weekStart, dayOffset);
        const s = build(progress);
        const sessionId = `seed_${uid.slice(0, 6)}_${date}_${order}`;
        const isPast = date < TODAY;
        const isToday = date === TODAY;
        // ~85% adherence, one missed per ~7 sessions
        const completed = isPast && Math.random() < 0.86;
        const sess = {
          id: sessionId, coachId, clientId: uid, date, weekStartDate: weekStart, order,
          type: s.type, title: s.title, estimatedMinutes: s.minutes ?? null, focusTags: s.tags ?? [],
          coachNotes: s.type === "running" ? "Respetá los ritmos de cada etapa, hidratación antes de salir." : "Técnica primero, RIR 2 en la última serie.",
          runningPlan: s.runningPlan ?? null, sourceTemplateId: null, phases: s.phases ?? [],
          status: completed ? "completed" : isPast ? "missed" : "scheduled", activeLock: null,
          createdAt: at(addDays(weekStart, -2), 21), updatedAt: NOW,
        };
        batch.set(db.collection("scheduledSessions").doc(sessionId), JSON.parse(JSON.stringify(sess)));
        ops++;
        if (!completed || isToday) return;

        if (s.type === "running" && s.runningPlan) {
          const target = s.runningPlan.targetDistanceKm;
          const km = Math.round(target * rnd(0.96, 1.05) * 100) / 100;
          const basePace = paceToSec(s.runningPlan.targetPace) + 25; // average incl. warmup
          const pace = Math.round(basePace - progress * 2 + rnd(-8, 10));
          runLogs.push({
            id: `seed_run_${sessionId}`, clientId: uid, date, title: s.title, distanceKm: km,
            movingTimeSec: Math.round(km * pace), paceSecPerKm: pace,
            avgHr: Math.round(rnd(142, 162)), elevationGainM: Math.round(rnd(15, 110)),
            notes: pick(["Buen ritmo constante.", "Calor, costó al final.", "Piernas pesadas el primer km.", ""]),
            source: "manual", externalId: null, createdAt: at(date, 21), updatedAt: at(date, 21),
          });
        }

        const entries = buildLogEntries(sess.phases, 0.93);
        const fb = s.type === "running" ? pick(["Ritmos bien logrados.", "La última pasada costó.", null]) : pick(FEEDBACK);
        const logId = `seed_log_${sessionId}`;
        batch.set(db.collection("workoutLogs").doc(logId), JSON.parse(JSON.stringify({
          id: logId, sessionId, clientId: uid, coachId, scheduledDate: date,
          completedAt: at(date, 20, Math.floor(rnd(0, 59))), completedByUid: uid, completedByRole: "client",
          durationSec: Math.round((s.minutes ?? 50) * 60 * rnd(0.9, 1.15)),
          totalVolumeKg: volumeOf(entries), entries, clientFeedback: fb,
          postNotes: Math.random() < 0.2 ? [{ id: `pn_${logId}`, authorId: coachId, authorRole: "coach", content: "¡Muy bien! Mantén esa técnica.", createdAt: at(date, 22) }] : [],
          createdAt: at(date, 20), updatedAt: at(date, 20),
        })));
        ops++;
      });
      if (ops > 350) await flush();
    }
    await flush();

    // Running logs (+ a couple of extra free runs)
    if (A.key !== "strength") {
      runLogs.push({
        id: `seed_run_extra_${uid.slice(0, 6)}`, clientId: uid, date: addDays(TODAY, -3), title: "Trote regenerativo (extra)",
        distanceKm: 4.2, movingTimeSec: 4.2 * 400, paceSecPerKm: 400, avgHr: 135, elevationGainM: 12,
        notes: "Salida suave con amigas.", source: "manual", externalId: null, createdAt: NOW, updatedAt: NOW,
      });
    }
    const runCol = db.collection("users").doc(uid).collection("runningLogs");
    for (let i = 0; i < runLogs.length; i += 400) {
      const b = db.batch();
      runLogs.slice(i, i + 400).forEach((r) => b.set(runCol.doc(r.id), r));
      await b.commit();
    }

    // Body metrics (weekly)
    const bm = db.collection("users").doc(uid).collection("bodyMetrics");
    const trend = A.key === "strength" ? 0.35 : A.key === "hybrid" ? -0.4 : -0.15;
    for (let w = -WEEKS_BACK; w <= 0; w++) {
      const date = addDays(THIS_MONDAY, w * 7);
      await bm.doc(`seed_bm_${date}`).set({
        date, weightKg: Math.round((A.weightKg + (w + WEEKS_BACK) * trend + rnd(-0.3, 0.3)) * 10) / 10,
        bodyFatPct: A.key === "strength" ? null : Math.round((A.key === "hybrid" ? 27 : 21) - (w + WEEKS_BACK) * 0.3),
        notes: null, recordedBy: uid, createdAt: at(date, 8),
      });
    }

    // Assessments: initial + re-evaluation
    const asCol = db.collection("users").doc(uid).collection("assessments");
    const benchmarks = A.key === "runner"
      ? [["Test 5K", "velocidad", ["27:40", "26:55"], "libre"], ["Sentadilla búlgara", "fuerza", ["12", "16"], "kg"], ["Salto vertical", "potencia", ["28", "31"], "cm"]]
      : A.key === "strength"
      ? [["Sentadilla 1RM estimado", "fuerza", ["95", "107.5"], "kg"], ["Press banca 1RM estimado", "fuerza", ["72.5", "80"], "kg"], ["Dominadas máx.", "resistencia", ["6", "9"], "reps"]]
      : [["Test 3K", "velocidad", ["18:20", "17:10"], "libre"], ["Hip thrust 5RM", "fuerza", ["60", "75"], "kg"], ["Plancha", "resistencia", ["60", "95"], "seg"]];
    const evals = [
      { id: "seed_eval_initial", label: "Evaluación Inicial", date: addDays(THIS_MONDAY, -WEEKS_BACK * 7), idx: 0, wDelta: 0 },
      { id: "seed_eval_re1", label: "Reevaluación mes 1", date: addDays(THIS_MONDAY, -7), idx: 1, wDelta: (WEEKS_BACK - 1) * trend },
    ];
    for (const e of evals) {
      await asCol.doc(e.id).set({
        id: e.id, clientId: uid, coachId, date: e.date, label: e.label,
        anthropometry: { weightKg: Math.round((A.weightKg + e.wDelta) * 10) / 10, heightCm: A.heightCm,
          bodyFatPct: A.key === "strength" ? 16 - e.idx : A.key === "hybrid" ? 27 - e.idx * 1.5 : 21 - e.idx,
          muscleMassPct: A.key === "strength" ? 40 + e.idx : 34 + e.idx, waistCm: A.key === "hybrid" ? 80 - e.idx * 2 : null },
        mobilityRom: [],
        benchmarks: benchmarks.map((b, i) => ({ id: `b${i}`, exerciseId: null, name: b[0], category: b[1], value: b[2][e.idx], unit: b[3] })),
        redFlags: A.injuries ?? "", priorities: A.goal, generalNotes: e.idx ? "Buena progresión general." : "Punto de partida.",
        createdAt: at(e.date, 10), updatedAt: at(e.date, 10),
      });
    }

    // Conversation (shared notes)
    const conv = {
      runner: [
        ["coach", -20, "Hola Vale! Te dejé la planificación base para la 21K. Cualquier duda me escribes."],
        ["client", -20, "Gracias Cami!! Una consulta, ¿el fondo lo hago en ayunas?"],
        ["coach", -19, "Mejor con un desayuno liviano 1h antes (pan con plátano). Lleva agua si son más de 14K."],
        ["client", -9, "Hoy sentí un poco el Aquiles en las series 😕"],
        ["coach", -9, "Ok, baja el ritmo de las pasadas a 5:00 esta semana y hace los ejercicios de gemelo excéntrico. Avísame cómo sigue."],
        ["client", -6, "Mucho mejor, ya casi no molesta 🙌"],
        ["coach", -2, "Excelente! El sábado te toca el fondo más largo hasta ahora, los últimos 2K a ritmo carrera."],
      ],
      strength: [
        ["coach", -25, "Tomás, arrancamos con 4 días de fuerza. Prioriza técnica las 2 primeras semanas."],
        ["client", -24, "Perfecto. ¿Puedo agregar abdominales los días libres?"],
        ["coach", -24, "Sí, 10 min de core está perfecto."],
        ["client", -5, "Subí la sentadilla a 82.5 y salió fluida 💪"],
        ["coach", -5, "Buenísimo! La próxima semana probamos 85 en las series de 6."],
      ],
      hybrid: [
        ["coach", -22, "Ignacia, combinamos 2 días de fuerza + 2 de running. Ojo con el hombro en los press."],
        ["client", -21, "Genial, ¿el press militar lo hago con mancuernas entonces?"],
        ["coach", -21, "Sí, mancuernas y rango cómodo. Si molesta lo cambiamos por landmine press."],
        ["client", -3, "Esta semana no alcancé a hacer las series del sábado, tuve viaje."],
        ["coach", -3, "Tranqui! Lo retomamos la próxima. Me falta armarte la semana, te aviso."],
      ],
    }[A.key];
    const sn = db.collection("users").doc(uid).collection("sharedNotes");
    for (let i = 0; i < conv.length; i++) {
      const [role, dOff, content] = conv[i];
      const isCoach = role === "coach";
      await sn.doc(`seed_msg_${i}`).set({
        id: `seed_msg_${i}`, authorId: isCoach ? coachId : uid, authorRole: isCoach ? "coach" : "client",
        authorName: isCoach ? `${COACH.firstName} ${COACH.lastName}` : `${A.firstName} ${A.lastName}`,
        scope: "general", content, createdAt: at(addDays(TODAY, dOff), 12 + i % 8, i * 7 % 60), updatedAt: at(addDays(TODAY, dOff), 12),
      });
    }
    // Last client message -> unread notification for coach
    const lastClientMsg = [...conv].reverse().find((c) => c[0] === "client");
    if (lastClientMsg) {
      await db.collection("notifications").doc(`seed_notif_msg_${uid}`).set({
        id: `seed_notif_msg_${uid}`, recipientUid: coachId, type: "new_message",
        title: `Nuevo mensaje de ${A.firstName} ${A.lastName}`, body: lastClientMsg[2], read: false,
        link: `/coach/mensajes?clientId=${encodeURIComponent(uid)}`, createdAt: at(addDays(TODAY, lastClientMsg[1]), 13), updatedAt: NOW,
      });
    }
    if (A.key !== "strength") {
      await db.collection("notifications").doc(`seed_notif_run_${uid}`).set({
        id: `seed_notif_run_${uid}`, recipientUid: coachId, type: "new_run",
        title: `${A.firstName} ${A.lastName} registró una corrida`, body: "4.2 km · 28 min (corrida extra)", read: false,
        link: `/coach/alumnos/${encodeURIComponent(uid)}`, createdAt: at(addDays(TODAY, -3), 21), updatedAt: NOW,
      });
    }

    // Private coach notes
    const pn = db.collection("users").doc(uid).collection("privateCoachNotes");
    const privNotes = {
      runner: ["Muy disciplinada. Tiende a salir rápido en los fondos, recordar control de ritmo.", "Historial de tendinopatía Aquiles: vigilar volumen semanal (+10% máx)."],
      strength: ["Buena técnica en sentadilla, mejorar bracing en peso muerto.", "Pagó plan trimestral, renovar en marzo."],
      hybrid: ["Hombro izq. sensible en rotación externa. Evitar overhead pesado.", "Viaja seguido por trabajo, dejar sesiones alternativas de hotel."],
    }[A.key];
    for (let i = 0; i < privNotes.length; i++) {
      await pn.doc(`seed_pn_${i}`).set({ id: `seed_pn_${i}`, authorId: coachId, content: privNotes[i], category: i ? "salud" : "general", pinned: i === 0, createdAt: at(addDays(TODAY, -15 + i * 6), 18), updatedAt: NOW });
    }

    console.log(`[athlete] ${A.firstName} ${A.lastName} (${uid}) · ${runLogs.length} corridas`);
  }

  console.log("\nSeed de prueba completado. Credenciales:");
  for (const [e, p, r] of credentials) console.log(`  - [${r}] ${e} / ${p}`);
  console.log(`  Portal alumnos: /login/${COACH.loginSlug}`);
}

main().catch((err) => {
  console.error("Error en seed-test-coach:", err);
  process.exit(1);
});
