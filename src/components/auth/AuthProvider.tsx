"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  onAuthStateChanged,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { getFirebaseAuth, getFirebaseDb } from "@/lib/firebase/client";
import { clearAllClientCache } from "@/lib/cache/client-cache";
import { useTheme } from "@/components/theme/ThemeProvider";
import { DEFAULT_ACCENT_HEX, DEFAULT_BRAND_NAME } from "@/lib/theme/color-engine";
import type { CoachBranding, InactiveReason, UserDoc } from "@/types/user";

function isDeactivationTimeReached(iso?: string | null): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  return !Number.isNaN(ms) && ms <= Date.now();
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserDoc | null;
  coachBranding: CoachBranding | null;
  isAccountActive: boolean;
  inactiveReason: InactiveReason;
  loading: boolean;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const AUTH_CACHE_PREFIX = "df_cached_auth_";

interface CachedAuthSnapshot {
  profile: UserDoc;
  coachBranding: CoachBranding | null;
  isAccountActive: boolean;
  inactiveReason?: InactiveReason;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserDoc | null>(null);
  const [coachBranding, setCoachBranding] = useState<CoachBranding | null>(null);
  const [isAccountActive, setIsAccountActive] = useState<boolean>(true);
  const [inactiveReason, setInactiveReason] = useState<InactiveReason>(null);
  const [loading, setLoading] = useState<boolean>(() =>
    Boolean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY)
  );

  const { setBrandIdentity } = useTheme();

  const loadUserProfile = useCallback(
    async (user: FirebaseUser | null) => {
      if (!user) {
        setProfile(null);
        setCoachBranding(null);
        setIsAccountActive(true);
        setInactiveReason(null);
        const onBrandedLoginRoute =
          typeof window !== "undefined" &&
          window.location.pathname.startsWith("/login/");
        if (!onBrandedLoginRoute) {
          setBrandIdentity({
            brandName: DEFAULT_BRAND_NAME,
            logoUrl: null,
            accentHex: DEFAULT_ACCENT_HEX,
          });
        }
        setLoading(false);
        return;
      }

      // Instant stale-while-revalidate hydration from localStorage so UI renders in 0ms
      let hydratedFromCache = false;
      try {
        if (typeof window !== "undefined") {
          const raw = window.localStorage.getItem(
            `${AUTH_CACHE_PREFIX}${user.uid}`
          );
          if (raw) {
            const cached = JSON.parse(raw) as CachedAuthSnapshot;
            if (cached?.profile?.uid === user.uid) {
              setProfile(cached.profile);
              setCoachBranding(cached.coachBranding);
              setIsAccountActive(cached.isAccountActive);
              setInactiveReason(cached.inactiveReason ?? null);
              if (cached.coachBranding) {
                setBrandIdentity({
                  brandName:
                    cached.coachBranding.brandName || DEFAULT_BRAND_NAME,
                  logoUrl: cached.coachBranding.logoUrl ?? null,
                  accentHex:
                    cached.coachBranding.accentHex || DEFAULT_ACCENT_HEX,
                });
              }
              setLoading(false);
              hydratedFromCache = true;
            }
          }
        }
      } catch {
        // Ignore malformed cache
      }

      try {
        const db = getFirebaseDb();
        const userSnap = await getDoc(doc(db, "users", user.uid));

        if (!userSnap.exists()) {
          setProfile(null);
          setIsAccountActive(false);
          setLoading(false);
          return;
        }

        const userData = userSnap.data() as UserDoc;
        setProfile(userData);

        let active =
          Boolean(userData.active) &&
          !isDeactivationTimeReached(userData.deactivationScheduledAt);
        let nextInactiveReason: InactiveReason = active ? null : "self";
        let resolvedBranding: CoachBranding | null = null;

        if (userData.role === "client" && userData.coachId) {
          const coachSnap = await getDoc(doc(db, "users", userData.coachId));
          if (coachSnap.exists()) {
            const coachData = coachSnap.data() as UserDoc;
            const coachInactive =
              !coachData.active ||
              isDeactivationTimeReached(coachData.deactivationScheduledAt);
            if (coachInactive) {
              active = false;
              // Only mark as coach_inactive when the student's own account is active
              if (nextInactiveReason === null) {
                nextInactiveReason = "coach_inactive";
              }
            }
            resolvedBranding = coachData.branding ?? null;
          }
        } else if (userData.branding) {
          resolvedBranding = userData.branding;
        }

        setIsAccountActive(active);
        setInactiveReason(nextInactiveReason);
        setCoachBranding(resolvedBranding);

        try {
          if (typeof window !== "undefined") {
            const snap: CachedAuthSnapshot = {
              profile: userData,
              coachBranding: resolvedBranding,
              isAccountActive: active,
              inactiveReason: nextInactiveReason,
            };
            window.localStorage.setItem(
              `${AUTH_CACHE_PREFIX}${user.uid}`,
              JSON.stringify(snap)
            );
          }
        } catch {
          // Ignore localStorage quota issues
        }

        if (resolvedBranding) {
          setBrandIdentity({
            brandName: resolvedBranding.brandName || DEFAULT_BRAND_NAME,
            logoUrl: resolvedBranding.logoUrl ?? null,
            accentHex: resolvedBranding.accentHex || DEFAULT_ACCENT_HEX,
          });
        }
      } catch (err) {
        console.error("[AuthProvider] Failed to load profile:", err);
        if (!hydratedFromCache) {
          setProfile(null);
        }
      } finally {
        setLoading(false);
      }
    },
    [setBrandIdentity]
  );

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_FIREBASE_API_KEY) {
      return;
    }

    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      void loadUserProfile(user);
    });

    return () => unsubscribe();
  }, [loadUserProfile]);

  const getIdToken = useCallback(
    async (forceRefresh = false): Promise<string | null> => {
      if (!firebaseUser) return null;
      return firebaseUser.getIdToken(forceRefresh);
    },
    [firebaseUser]
  );

  const refreshProfile = useCallback(async () => {
    if (!firebaseUser) return;
    await loadUserProfile(firebaseUser);
  }, [firebaseUser, loadUserProfile]);

  const signOut = useCallback(async () => {
    clearAllClientCache();
    const auth = getFirebaseAuth();
    await firebaseSignOut(auth);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      profile,
      coachBranding,
      isAccountActive,
      inactiveReason,
      loading,
      getIdToken,
      refreshProfile,
      signOut,
    }),
    [
      firebaseUser,
      profile,
      coachBranding,
      isAccountActive,
      inactiveReason,
      loading,
      getIdToken,
      refreshProfile,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
