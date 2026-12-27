import { NextResponse } from "next/server";
import {
  ApiAuthError,
  generateSecureTempPassword,
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { adminResetPasswordSchema } from "@/lib/validations/users";
import type { UserDoc } from "@/types/user";

export async function POST(
  request: Request,
  context: { params: Promise<{ uid: string }> }
) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const { uid } = await context.params;
    const body = await request.json();
    const parsed = adminResetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos inválidos.", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const targetSnap = await db.collection("users").doc(uid).get();
    if (!targetSnap.exists) {
      return NextResponse.json(
        { error: "Usuario no encontrado." },
        { status: 404 }
      );
    }

    const target = targetSnap.data() as UserDoc;

    if (target.role === "master") {
      throw new ApiAuthError("Acción no permitida sobre el usuario maestro.", 403);
    }
    if (target.role === "coach" && auth.role !== "master") {
      throw new ApiAuthError(
        "Solo el entrenador maestro puede resetear claves de entrenadores.",
        403
      );
    }
    if (target.role === "client" && target.coachId !== auth.uid) {
      throw new ApiAuthError(
        "Solo puedes resetear contraseñas de tus propios alumnos.",
        403
      );
    }

    const adminAuth = getAdminAuth();
    const input = parsed.data;

    if (input.mode === "reset_link") {
      const resetLink = await adminAuth.generatePasswordResetLink(target.email);
      await db.collection("users").doc(uid).update({
        mustChangePassword: false,
        updatedAt: new Date().toISOString(),
      });
      return NextResponse.json({
        mode: "reset_link",
        resetLink,
        temporaryPassword: null,
      });
    }

    const tempPassword =
      input.temporaryPassword && input.temporaryPassword.length >= 8
        ? input.temporaryPassword
        : generateSecureTempPassword(12);

    await adminAuth.updateUser(uid, { password: tempPassword });
    await adminAuth.revokeRefreshTokens(uid);
    await db.collection("users").doc(uid).update({
      mustChangePassword: true,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      mode: "temp_password",
      temporaryPassword: tempPassword,
      resetLink: null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
