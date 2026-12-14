import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";

/**
 * Safe, zero-secret health check to verify Firebase Admin SDK credentials
 * and Firestore connectivity in production (Vercel).
 */
export async function GET() {
  const hasProjectId = Boolean(process.env.FIREBASE_ADMIN_PROJECT_ID?.trim());
  const hasClientEmail = Boolean(
    process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim()
  );
  const rawKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY ?? "";
  const hasPrivateKey = rawKey.trim().length > 0;

  if (!hasProjectId || !hasClientEmail || !hasPrivateKey) {
    return NextResponse.json(
      {
        ok: false,
        stage: "env",
        hasProjectId,
        hasClientEmail,
        hasPrivateKey,
      },
      { status: 500 }
    );
  }

  try {
    const db = getAdminDb();
    await db.collection("users").limit(1).get();
    return NextResponse.json({
      ok: true,
      stage: "ready",
    });
  } catch (err: unknown) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: string }).code)
        : "UNKNOWN";
    const message =
      err instanceof Error ? err.message.slice(0, 180) : "Admin SDK error";
    console.error("[/api/health error]", code, err);
    return NextResponse.json(
      {
        ok: false,
        stage: "firebase_admin",
        code,
        message,
      },
      { status: 500 }
    );
  }
}
