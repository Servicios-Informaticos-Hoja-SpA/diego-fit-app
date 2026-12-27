export const RESERVED_LOGIN_SLUGS = new Set([
  "admin",
  "api",
  "assets",
  "coach",
  "cuenta-inactiva",
  "entrenar",
  "historial",
  "hoy",
  "login",
  "logout",
  "master",
  "onboarding",
  "perfil",
  "progreso",
  "public",
  "recuperar-contrasena",
  "static",
]);

export const LOGIN_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const LOGIN_SLUG_MIN_LEN = 3;
export const LOGIN_SLUG_MAX_LEN = 32;

/**
 * Live input sanitizer for text fields (allows trailing hyphen while user types).
 */
export function sanitizeLoginSlugInput(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-/, "")
    .slice(0, LOGIN_SLUG_MAX_LEN);
}

/**
 * Canonical normalized slug (strips leading/trailing hyphens).
 */
export function normalizeLoginSlug(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, LOGIN_SLUG_MAX_LEN)
    .replace(/-+$/g, "");
  return cleaned || null;
}

/**
 * Returns a localized validation error string if invalid, or null if valid.
 */
export function validateLoginSlug(slug: string): string | null {
  if (slug.length < LOGIN_SLUG_MIN_LEN) {
    return `El enlace corto debe tener al menos ${LOGIN_SLUG_MIN_LEN} caracteres.`;
  }
  if (slug.length > LOGIN_SLUG_MAX_LEN) {
    return `El enlace corto no puede superar ${LOGIN_SLUG_MAX_LEN} caracteres.`;
  }
  if (!LOGIN_SLUG_REGEX.test(slug)) {
    return "El enlace corto solo puede contener letras minúsculas, números y guiones.";
  }
  if (RESERVED_LOGIN_SLUGS.has(slug)) {
    return `El nombre "${slug}" está reservado. Elige otro.`;
  }
  return null;
}

/**
 * Builds a clean, short default slug candidate from a coach's brand or name.
 */
export function buildBaseSlugCandidate(
  brandName?: string | null,
  firstName?: string | null,
  lastName?: string | null
): string {
  const candidates = [
    normalizeLoginSlug(brandName),
    normalizeLoginSlug(firstName),
    normalizeLoginSlug(`${firstName ?? ""} ${lastName ?? ""}`),
  ];

  for (const cand of candidates) {
    if (
      cand &&
      cand.length >= LOGIN_SLUG_MIN_LEN &&
      !RESERVED_LOGIN_SLUGS.has(cand)
    ) {
      return cand.slice(0, 24).replace(/-+$/g, "") || "entrenador";
    }
  }

  return "entrenador";
}
