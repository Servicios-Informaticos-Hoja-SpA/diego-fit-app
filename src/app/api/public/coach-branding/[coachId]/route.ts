import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { DEFAULT_ACCENT_HEX, DEFAULT_BRAND_NAME } from "@/lib/theme/color-engine";
import type { UserDoc } from "@/types/user";

/**
 * Public read-only endpoint returning ONLY non-sensitive white-label branding
 * for a coach's custom login page (`/login/[coachId]`).
 * Never exposes PII (email, phone, subscription, etc.).
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ coachId: string }> }
) {
  try {
    const { coachId } = await context.params;
    const trimmed = coachId.trim();
    if (!trimmed || trimmed.length > 128) {
      return NextResponse.json(
        { error: "Entrenador no encontrado." },
        { status: 404 }
      );
    }

    const db = getAdminDb();
    let user: UserDoc | null = null;

    // 1) Try matching by custom short loginSlug (case-insensitive)
    const slugQuery = await db
      .collection("users")
      .where("branding.loginSlug", "==", trimmed.toLowerCase())
      .limit(1)
      .get();

    if (!slugQuery.empty) {
      user = slugQuery.docs[0].data() as UserDoc;
    } else {
      // 2) Fallback to direct UID lookup for backwards compatibility
      const snap = await db.collection("users").doc(trimmed).get();
      if (snap.exists) {
        user = snap.data() as UserDoc;
      }
    }

    if (!user) {
      return NextResponse.json(
        { error: "Entrenador no encontrado." },
        { status: 404 }
      );
    }

    if (
      (user.role !== "coach" && user.role !== "master") ||
      !user.active
    ) {
      return NextResponse.json(
        { error: "Enlace de acceso no disponible." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      coachId: user.uid,
      loginSlug: user.branding?.loginSlug || null,
      brandName:
        user.branding?.brandName ||
        `${user.firstName} ${user.lastName}`.trim() ||
        DEFAULT_BRAND_NAME,
      logoUrl: user.branding?.logoUrl || user.photoUrl || null,
      accentHex: user.branding?.accentHex || DEFAULT_ACCENT_HEX,
      bio: user.branding?.bio || "",
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "digest" in error &&
      String((error as { digest?: string }).digest).startsWith("NEXT_")
    ) {
      throw error;
    }
    return NextResponse.json(
      { error: "No se pudo cargar la marca." },
      { status: 500 }
    );
  }
}
