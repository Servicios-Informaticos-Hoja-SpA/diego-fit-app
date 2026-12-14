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
import { useTheme } from "@/components/theme/ThemeProvider";
import { DEFAULT_ACCENT_HEX, DEFAULT_BRAND_NAME } from "@/lib/theme/color-engine";
import type { CoachBranding, UserDoc } from "@/types/user";

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserDoc | null;
  coachBranding: CoachBranding | null;
  isAccountActive: boolean;
  loading: boolean;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserDoc | null>(null);
  const [coachBranding, setCoachBranding] = useState<CoachBranding | null>(null);
  const [isAccountActive, setIsAccountActive] = useState<boolean>(true);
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
        setBrandIdentity({
          brandName: DEFAULT_BRAND_NAME,
          logoUrl: null,
          accentHex: DEFAULT_ACCENT_HEX,
        });
        setLoading(false);
        return;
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

        let active = Boolean(userData.active);
        let resolvedBranding: CoachBranding | null = null;

        if (userData.role === "client" && userData.coachId) {
          const coachSnap = await getDoc(doc(db, "users", userData.coachId));
          if (coachSnap.exists()) {
            const coachData = coachSnap.data() as UserDoc;
            if (!coachData.active) {
              active = false;
            }
            resolvedBranding = coachData.branding ?? null;
          }
        } else if (userData.branding) {
          resolvedBranding = userData.branding;
        }

        setIsAccountActive(active);
        setCoachBranding(resolvedBranding);

        if (resolvedBranding) {
          setBrandIdentity({
            brandName: resolvedBranding.brandName || DEFAULT_BRAND_NAME,
            logoUrl: resolvedBranding.logoUrl ?? null,
            accentHex: resolvedBranding.accentHex || DEFAULT_ACCENT_HEX,
          });
        }
      } catch (err) {
        console.error("[AuthProvider] Failed to load profile:", err);
        setProfile(null);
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
    const auth = getFirebaseAuth();
    await firebaseSignOut(auth);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      profile,
      coachBranding,
      isAccountActive,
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
