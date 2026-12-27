import type { Firestore } from "firebase-admin/firestore";
import {
  LOGIN_SLUG_MAX_LEN,
  RESERVED_LOGIN_SLUGS,
  buildBaseSlugCandidate,
} from "@/lib/branding/slug";

/**
 * Checks whether a loginSlug is already used by another user document.
 */
export async function isLoginSlugTaken(
  db: Firestore,
  slug: string,
  excludeUid?: string
): Promise<boolean> {
  const snap = await db
    .collection("users")
    .where("branding.loginSlug", "==", slug)
    .limit(2)
    .get();

  return snap.docs.some((d) => d.id !== excludeUid);
}

/**
 * Generates a short, collision-free loginSlug derived from brand/name.
 * Tries `base`, then `base-2`, `base-3`, ... checking Firestore for conflicts.
 */
export async function generateUniqueLoginSlug(
  db: Firestore,
  opts: {
    brandName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    excludeUid?: string;
  }
): Promise<string> {
  const base = buildBaseSlugCandidate(
    opts.brandName,
    opts.firstName,
    opts.lastName
  );

  if (!RESERVED_LOGIN_SLUGS.has(base)) {
    const taken = await isLoginSlugTaken(db, base, opts.excludeUid);
    if (!taken) return base;
  }

  for (let suffix = 2; suffix <= 99; suffix++) {
    const suffixStr = `-${suffix}`;
    const trimmedBase = base
      .slice(0, LOGIN_SLUG_MAX_LEN - suffixStr.length)
      .replace(/-+$/g, "");
    const candidate = `${trimmedBase || "coach"}${suffixStr}`;
    if (RESERVED_LOGIN_SLUGS.has(candidate)) continue;
    const taken = await isLoginSlugTaken(db, candidate, opts.excludeUid);
    if (!taken) return candidate;
  }

  const fallback = `${base.slice(0, 18).replace(/-+$/g, "") || "coach"}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  return fallback;
}
