/**
 * Idempotent initialization script for Firebase Auth + Firestore.
 * Creates:
 *   1) Diego (master)
 *   2) Coach de prueba (coach)
 *   3) Alumno de prueba (client assigned to Diego)
 *
 * Usage:
 *   node --env-file=.env.local scripts/seed-users.mjs
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const rawPrivateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY;

if (!projectId || !clientEmail || !rawPrivateKey) {
  console.error(
    "Missing Firebase Admin env vars. Ensure .env.local defines FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL, and FIREBASE_ADMIN_PRIVATE_KEY."
  );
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

const SEED_ACCOUNTS = [
  {
    key: "master",
    email: process.env.SEED_MASTER_EMAIL || "diego@diegofit.local",
    password: process.env.SEED_MASTER_PASSWORD || "DiegoFit2026!",
    role: "master",
    firstName: "Diego",
    lastName: "Master",
    brandName: "Diego Fit",
    loginSlug: "diego",
    accentHex: "#D4FF00",
    mustChangePassword: false,
    onboardingCompleted: true,
    tourCompleted: true,
  },
  {
    key: "coach",
    email: process.env.SEED_COACH_EMAIL || "coach.prueba@diegofit.local",
    password: process.env.SEED_COACH_PASSWORD || "CoachPrueba2026!",
    role: "coach",
    firstName: "Matías",
    lastName: "Entrenador",
    brandName: "Matías Performance",
    loginSlug: "matias",
    accentHex: "#38BDF8",
    mustChangePassword: false,
    onboardingCompleted: false,
    tourCompleted: false,
  },
  {
    key: "client",
    email: process.env.SEED_CLIENT_EMAIL || "alumno.prueba@diegofit.local",
    password: process.env.SEED_CLIENT_PASSWORD || "AlumnoPrueba2026!",
    role: "client",
    firstName: "Martín",
    lastName: "López",
    mustChangePassword: false,
    onboardingCompleted: false,
    tourCompleted: false,
  },
];

async function upsertUser(spec, masterUid) {
  let userRecord;
  try {
    userRecord = await auth.getUserByEmail(spec.email);
    console.log(`[exists] ${spec.role}: ${spec.email} (${userRecord.uid})`);
  } catch {
    userRecord = await auth.createUser({
      email: spec.email,
      password: spec.password,
      displayName: `${spec.firstName} ${spec.lastName}`,
      disabled: false,
    });
    console.log(`[created] ${spec.role}: ${spec.email} (${userRecord.uid})`);
  }

  const coachId =
    spec.role === "master"
      ? null
      : spec.role === "coach"
      ? userRecord.uid
      : masterUid;

  await auth.setCustomUserClaims(userRecord.uid, {
    role: spec.role,
    coachId,
    active: true,
  });

  const now = new Date().toISOString();
  const docRef = db.collection("users").doc(userRecord.uid);
  const existing = await docRef.get();

  if (!existing.exists) {
    await docRef.set({
      uid: userRecord.uid,
      role: spec.role,
      coachId,
      active: true,
      email: spec.email,
      firstName: spec.firstName,
      lastName: spec.lastName,
      phone: null,
      photoUrl: null,
      mustChangePassword: spec.mustChangePassword,
      onboardingCompleted: spec.onboardingCompleted,
      tourCompleted: spec.tourCompleted,
      preferredUnit: "kg",
      preferredTheme: "dark",
      autoPlayVideos: true,
      ...(spec.role !== "client"
        ? {
            branding: {
              brandName: spec.brandName,
              loginSlug: spec.loginSlug || null,
              logoUrl: null,
              accentHex: spec.accentHex,
              bio: "Preparación física y rendimiento deportivo.",
              instagramHandle: "",
              whatsappNumber: "",
            },
          }
        : {
            clientProfile: {
              birthDate: null,
              gender: null,
              heightCm: 176,
              initialWeightKg: 74,
              goal: "Fuerza relativa, agilidad y prevención de lesiones",
              injuriesNotes: null,
            },
          }),
      createdAt: now,
      updatedAt: now,
    });
  } else if (spec.role !== "client" && spec.loginSlug) {
    const data = existing.data();
    if (!data?.branding?.loginSlug) {
      await docRef.update({
        "branding.loginSlug": spec.loginSlug,
        updatedAt: now,
      });
    }
  }

  return userRecord.uid;
}

async function main() {
  const masterUid = await upsertUser(SEED_ACCOUNTS[0], null);
  await upsertUser(SEED_ACCOUNTS[1], masterUid);
  await upsertUser(SEED_ACCOUNTS[2], masterUid);

  console.log("\nSeed completado. Cuentas listas:");
  for (const acc of SEED_ACCOUNTS) {
    console.log(`  - [${acc.role}] ${acc.email} / ${acc.password}`);
  }
}

main().catch((err) => {
  console.error("Error ejecutando seed-users:", err);
  process.exit(1);
});
