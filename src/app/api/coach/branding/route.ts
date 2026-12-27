import { NextResponse } from "next/server";
import { z } from "zod";
import {
  handleApiError,
  requireRole,
  verifyServerAuth,
} from "@/lib/auth/server";
import { normalizeLoginSlug, validateLoginSlug } from "@/lib/branding/slug";
import {
  generateUniqueLoginSlug,
  isLoginSlugTaken,
} from "@/lib/branding/slug.server";
import { getAdminDb } from "@/lib/firebase/admin";
import { DEFAULT_ACCENT_HEX, DEFAULT_BRAND_NAME } from "@/lib/theme/color-engine";
import type { UserDoc } from "@/types/user";

const RASTER_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const logoDataUrlOrHttpUrl = z
  .string()
  .trim()
  .max(350_000, "La imagen subida es demasiado pesada.")
  .refine(
    (val) =>
      val === "" ||
      val.startsWith("https://") ||
      val.startsWith("http://") ||
      RASTER_DATA_URL_RE.test(val),
    "La URL o imagen del logo no es válida (solo JPG, PNG o WebP)."
  )
  .optional()
  .nullable();

const updateBrandingSchema = z.object({
  brandName: z.string().trim().min(1, "Ingresa un nombre de marca.").max(60),
  loginSlug: z
    .string()
    .trim()
    .max(32, "El enlace corto no puede superar 32 caracteres.")
    .optional()
    .nullable(),
  logoUrl: logoDataUrlOrHttpUrl,
  logoSource: z.enum(["default", "upload", "link"]).optional(),
  logoUploadedUrl: logoDataUrlOrHttpUrl,
  logoLinkUrl: z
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
    const db = getAdminDb();
    let slug = normalizeLoginSlug(data.loginSlug);

    if (slug) {
      const validationError = validateLoginSlug(slug);
      if (validationError) {
        return NextResponse.json({ error: validationError }, { status: 400 });
      }
      if (await isLoginSlugTaken(db, slug, auth.uid)) {
        return NextResponse.json(
          {
            error: `El enlace "/login/${slug}" ya está en uso por otro entrenador.`,
          },
          { status: 409 }
        );
      }
    } else {
      const userSnap = await db.collection("users").doc(auth.uid).get();
      const userDoc = userSnap.data() as UserDoc | undefined;
      slug = await generateUniqueLoginSlug(db, {
        brandName: data.brandName,
        firstName: userDoc?.firstName,
        lastName: userDoc?.lastName,
        excludeUid: auth.uid,
      });
    }

    const uploadedUrl = data.logoUploadedUrl
      ? data.logoUploadedUrl
      : data.logoUrl?.startsWith("data:image/")
      ? data.logoUrl
      : null;
    const linkUrl = data.logoLinkUrl
      ? data.logoLinkUrl
      : data.logoUrl && !data.logoUrl.startsWith("data:image/")
      ? data.logoUrl
      : null;
    const resolvedSource =
      data.logoSource ??
      (data.logoUrl
        ? data.logoUrl.startsWith("data:image/")
          ? "upload"
          : "link"
        : "default");

    const resolvedLogoUrl =
      resolvedSource === "upload"
        ? uploadedUrl
        : resolvedSource === "link"
        ? linkUrl
        : null;

    const nextBranding = {
      brandName: data.brandName || DEFAULT_BRAND_NAME,
      loginSlug: slug,
      logoUrl: resolvedLogoUrl,
      logoSource: resolvedSource,
      logoUploadedUrl: uploadedUrl,
      logoLinkUrl: linkUrl,
      accentHex: data.accentHex || DEFAULT_ACCENT_HEX,
      bio: data.bio || "",
      whatsappNumber: data.whatsappNumber || "",
      instagramHandle: data.instagramHandle || "",
    };

    await db.collection("users").doc(auth.uid).update({
      branding: nextBranding,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({ branding: nextBranding });
  } catch (error) {
    return handleApiError(error);
  }
}
