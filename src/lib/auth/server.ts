import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import type { UserDoc, UserRole } from "@/types/user";

export class ApiAuthError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 401, code = "UNAUTHORIZED") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface VerifiedServerUser {
  uid: string;
  role: UserRole;
  coachId: string | null;
  user: UserDoc;
}

/**
 * Verifies the Firebase ID Token with revocation checks (`checkRevoked: true`),
 * validates the Firestore user record, and enforces coach-cascade deactivation.
 */
export async function verifyServerAuth(
  request: Request
): Promise<VerifiedServerUser> {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new ApiAuthError("Token de autenticación requerido.", 401, "NO_TOKEN");
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw new ApiAuthError("Token de autenticación vacío.", 401, "EMPTY_TOKEN");
  }

  const adminAuth = getAdminAuth();
  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(token, true);
  } catch (err: unknown) {
    const errCode =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: string }).code)
        : "";
    console.error("[verifyIdToken error]", errCode, err);

    if (
      errCode.startsWith("app/") ||
      errCode === "EAI_AGAIN" ||
      errCode === "ENOTFOUND"
    ) {
      throw new ApiAuthError(
        `Error de configuración de servidor Firebase Admin (${errCode || "CREDENTIAL_ERROR"}).`,
        500,
        "ADMIN_SDK_ERROR"
      );
    }

    throw new ApiAuthError(
      "Sesión inválida, expirada o revocada.",
      401,
      "INVALID_TOKEN"
    );
  }

  const db = getAdminDb();
  const userSnap = await db.collection("users").doc(decoded.uid).get();
  if (!userSnap.exists) {
    throw new ApiAuthError("Perfil de usuario no encontrado.", 403, "NO_PROFILE");
  }

  const user = userSnap.data() as UserDoc;
  if (!user.active) {
    throw new ApiAuthError(
      "Tu cuenta se encuentra inactiva.",
      403,
      "ACCOUNT_INACTIVE"
    );
  }

  // Cascade check: if a client's coach is inactive, block access
  if (user.role === "client" && user.coachId) {
    const coachSnap = await db.collection("users").doc(user.coachId).get();
    const coach = coachSnap.data() as UserDoc | undefined;
    if (!coach || !coach.active) {
      throw new ApiAuthError(
        "El acceso de tu entrenador se encuentra temporalmente inactivo.",
        403,
        "COACH_INACTIVE"
      );
    }
  }

  return {
    uid: decoded.uid,
    role: user.role,
    coachId: user.coachId,
    user,
  };
}

export function requireRole(
  auth: VerifiedServerUser,
  allowedRoles: UserRole[]
): void {
  if (!allowedRoles.includes(auth.role)) {
    throw new ApiAuthError(
      "No tienes permisos para realizar esta acción.",
      403,
      "FORBIDDEN"
    );
  }
}

/**
 * Generates a cryptographically secure temporary password (12 chars).
 * Never persisted in Firestore; returned once to the creating coach.
 */
export function generateSecureTempPassword(length = 12): string {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = crypto.randomBytes(length);
  let result = "";
  for (let i = 0; i < length; i++) {
    result += alphabet[bytes[i] % alphabet.length];
  }
  return result;
}

export function handleApiError(error: unknown): NextResponse {
  // Allow Next.js 16 prerender bailout errors to propagate cleanly
  if (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    String((error as { digest?: string }).digest).startsWith("NEXT_")
  ) {
    throw error;
  }

  if (error instanceof ApiAuthError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }

  console.error("[API Error]", error);
  return NextResponse.json(
    { error: "Error interno del servidor.", code: "INTERNAL_ERROR" },
    { status: 500 }
  );
}
