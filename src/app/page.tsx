"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";

export default function RootRedirectPage() {
  const { profile, loading, isAccountActive } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;

    if (!profile) {
      router.replace("/login");
      return;
    }

    if (!isAccountActive) {
      router.replace("/cuenta-inactiva");
      return;
    }

    if (profile.mustChangePassword || !profile.onboardingCompleted) {
      router.replace("/onboarding");
      return;
    }

    router.replace(profile.role === "client" ? "/hoy" : "/coach");
  }, [loading, profile, isAccountActive, router]);

  return (
    <main className="min-h-screen flex items-center justify-center bg-background">
      <div className="text-xs uppercase tracking-widest text-muted-foreground">
        Verificando acceso...
      </div>
    </main>
  );
}
