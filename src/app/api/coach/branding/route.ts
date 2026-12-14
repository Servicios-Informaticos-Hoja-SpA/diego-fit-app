import { NextResponse } from "next/server";
import { z } from "zod";
import {
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { DEFAULT_ACCENT_HEX, DEFAULT_BRAND_NAME } from "@/lib/theme/color-engine";

const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "coach",
  "master",
  "login",
  "logout",
  "hoy",
  "perfil",
  "progreso",
  "historial",
  "onboarding",
  "entrenar",
  "recuperar-contrasena",
  "cuenta-inactiva",
]);

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const updateBrandingSchema = z.object({
  brandName: z.string().trim().min(1, "Ingresá un nombre de marca.").max(60),
  loginSlug: z
    .string()
    .trim()
    .max(32, "El enlace corto no puede superar 32 caracteres.")
    .optional()
    .nullable(),
  logoUrl: z
    .string()
    .trim()
    .url("La URL del logo no es válida.")
    .optional()
    .nullable()
    .or(z.literal("")),
  accentHex: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color hexadecimal inválido.")
    .default(DEFAULT_ACCENT_HEX),
  bio: z.string().trim().max(300).optional().default(""),
  whatsappNumber: z.string().trim().max(30).optional().default(""),
  instagramHandle: z.string().trim().max(50).optional().default(""),
});

function normalizeSlug(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned || null;
}

export async function PATCH(request: Request) {
  try {
    const auth = await verifyServerAuth(request);
    requireRole(auth, ["master", "coach"]);

    const body = await request.json();
    const parsed = updateBrandingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const slug = normalizeSlug(data.loginSlug);

    if (slug) {
      if (slug.length < 3) {
        return NextResponse.json(
          { error: "El enlace corto debe tener al menos 3 caracteres." },
          { status: 400 }
        );
      }
      if (!SLUG_REGEX.test(slug)) {
        return NextResponse.json(
          {
            error:
              "El enlace corto solo puede contener letras minúsculas, números y guiones.",
          },
          { status: 400 }
        );
      }
      if (RESERVED_SLUGS.has(slug)) {
        return NextResponse.json(
          { error: `El nombre "${slug}" está reservado. Elegí otro.` },
          { status: 400 }
        );
      }

      const db = getAdminDb();
      const conflictSnap = await db
        .collection("users")
        .where("branding.loginSlug", "==", slug)
        .limit(2)
        .get();

      const conflict = conflictSnap.docs.find((d) => d.id !== auth.uid);
      if (conflict) {
        return NextResponse.json(
          {
            error: `El enlace "/login/${slug}" ya está en uso por otro entrenador.`,
          },
          { status: 409 }
        );
      }
    }

    const nextBranding = {
      brandName: data.brandName || DEFAULT_BRAND_NAME,
      loginSlug: slug,
      logoUrl: data.logoUrl ? data.logoUrl : null,
      accentHex: data.accentHex || DEFAULT_ACCENT_HEX,
      bio: data.bio || "",
      whatsappNumber: data.whatsappNumber || "",
      instagramHandle: data.instagramHandle || "",
    };

    const db = getAdminDb();
    await db.collection("users").doc(auth.uid).update({
      branding: nextBranding,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({ branding: nextBranding });
  } catch (error) {
    return handleApiError(error);
  }
}
