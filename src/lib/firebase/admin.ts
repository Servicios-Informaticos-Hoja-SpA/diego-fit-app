import { cert, getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import {
  getFirestore,
  initializeFirestore,
  type Firestore,
} from "firebase-admin/firestore";
import { getStorage, type Storage } from "firebase-admin/storage";

function cleanEnvValue(val: string | undefined): string {
  if (!val) return "";
  let trimmed = val.trim();
  while (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizePrivateKey(raw: string): string {
  let key = cleanEnvValue(raw)
    .replace(/\\\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

  // If newlines inside the PEM body were flattened into spaces on paste, reconstruct valid PEM
  const beginHeader = "-----BEGIN PRIVATE KEY-----";
  const endHeader = "-----END PRIVATE KEY-----";
  if (key.includes(beginHeader) && key.includes(endHeader)) {
    const startIdx = key.indexOf(beginHeader) + beginHeader.length;
    const endIdx = key.indexOf(endHeader);
    const body = key.slice(startIdx, endIdx).replace(/\s+/g, "");
    const wrapped = body.match(/.{1,64}/g)?.join("\n") ?? body;
    key = `${beginHeader}\n${wrapped}\n${endHeader}\n`;
  }

  return key;
}

function getAdminCredentials() {
  const projectId = cleanEnvValue(process.env.FIREBASE_ADMIN_PROJECT_ID);
  const clientEmail = cleanEnvValue(process.env.FIREBASE_ADMIN_CLIENT_EMAIL);
  const rawPrivateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY;

  if (!projectId || !clientEmail || !rawPrivateKey) {
    throw new Error(
      "Missing Firebase Admin environment variables. Check FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL, and FIREBASE_ADMIN_PRIVATE_KEY."
    );
  }

  return {
    projectId,
    clientEmail,
    privateKey: normalizePrivateKey(rawPrivateKey),
  };
}

export function getAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  return initializeApp({
    credential: cert(getAdminCredentials()),
    storageBucket:
      cleanEnvValue(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET) ||
      undefined,
  });
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminStorage(): Storage {
  return getStorage(getAdminApp());
}

let cachedAdminDb: Firestore | null = null;

export function getAdminDb(): Firestore {
  if (cachedAdminDb) return cachedAdminDb;
  const app = getAdminApp();
  try {
    cachedAdminDb = initializeFirestore(app, { preferRest: true });
  } catch {
    cachedAdminDb = getFirestore(app);
  }
  return cachedAdminDb;
}
