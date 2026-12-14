"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import {
  Calendar,
  ClipboardList,
  Dumbbell,
  Layers,
  LayoutDashboard,
  LogOut,
  Moon,
  Shield,
  Sun,
  TrendingUp,
  User,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { useTheme } from "@/components/theme/ThemeProvider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/user";

interface AppShellProps {
  children: ReactNode;
  allowedRoles: UserRole[];
}

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
}

const CLIENT_NAV: NavItem[] = [
  { label: "Hoy", href: "/hoy", icon: Dumbbell },
  { label: "Historial", href: "/historial", icon: Calendar },
  { label: "Progreso", href: "/progreso", icon: TrendingUp },
  { label: "Perfil", href: "/perfil", icon: User },
];

const COACH_NAV: NavItem[] = [
  { label: "Resumen", href: "/coach", icon: LayoutDashboard },
  { label: "Alumnos", href: "/coach/alumnos", icon: Users },
  { label: "Biblioteca", href: "/coach/biblioteca", icon: Dumbbell },
  { label: "Pizarras", href: "/coach/pizarras", icon: ClipboardList },
  { label: "Plantillas", href: "/coach/plantillas", icon: Layers },
  { label: "Perfil", href: "/coach/perfil", icon: User },
];

const MASTER_EXTRA_NAV: NavItem[] = [
  { label: "Entrenadores", href: "/master/entrenadores", icon: Shield },
];

export function AppShell({ children, allowedRoles }: AppShellProps) {
  const { profile, loading, isAccountActive, signOut } = useAuth();
  const { mode, toggleMode, brand } = useTheme();
  const pathname = usePathname();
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

    if (!allowedRoles.includes(profile.role)) {
      router.replace(profile.role === "client" ? "/hoy" : "/coach");
    }
  }, [loading, profile, isAccountActive, allowedRoles, router]);

  if (
    loading ||
    !profile ||
    !isAccountActive ||
    profile.mustChangePassword ||
    !profile.onboardingCompleted ||
    !allowedRoles.includes(profile.role)
  ) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-xs uppercase tracking-widest text-muted-foreground">
          Cargando sesión...
        </div>
      </div>
    );
  }

  const isClient = profile.role === "client";
  const navItems = isClient
    ? CLIENT_NAV
    : profile.role === "master"
    ? [...COACH_NAV, ...MASTER_EXTRA_NAV]
    : COACH_NAV;

  async function handleSignOut() {
    await signOut();
    router.replace("/login");
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col lg:flex-row">
      {/* Desktop Sidebar (PC for both Client and Coach/Master) */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-border bg-card">
        <div className="p-5 border-b border-border">
          <BrandLogo
            brandName={brand.brandName}
            logoUrl={brand.logoUrl}
            size={26}
          />
          <div className="mt-2 text-xs text-muted-foreground truncate">
            {profile.firstName} {profile.lastName} ·{" "}
            <span className="uppercase">{profile.role}</span>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active =
              pathname === item.href ||
              (item.href !== "/coach" &&
                item.href !== "/hoy" &&
                pathname.startsWith(item.href));
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors",
                  active
                    ? "bg-secondary text-foreground border-l-2 border-brand-accent"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-border space-y-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={toggleMode}
            className="w-full justify-start gap-2.5 text-xs text-muted-foreground"
          >
            {mode === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
            {mode === "dark" ? "Modo claro" : "Modo oscuro"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleSignOut}
            className="w-full justify-start gap-2.5 text-xs text-muted-foreground hover:text-destructive"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </Button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 border-b border-border bg-background/90 backdrop-blur-md">
        <BrandLogo
          brandName={brand.brandName}
          logoUrl={brand.logoUrl}
          size={24}
        />
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleMode}
            aria-label="Cambiar tema"
          >
            {mode === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleSignOut}
            aria-label="Cerrar sesión"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 lg:pl-60 pb-24 lg:pb-8">
        <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8">{children}</div>
      </main>

      {/* Mobile Floating Dock */}
      <nav
        aria-label="Navegación principal móvil"
        className="lg:hidden fixed bottom-3 inset-x-4 z-40"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div
          className="grid rounded-full border border-border bg-card/90 backdrop-blur-md p-1.5 shadow-xl"
          style={{
            gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))`,
          }}
        >
          {navItems.map((item) => {
            const active =
              pathname === item.href ||
              (item.href !== "/coach" &&
                item.href !== "/hoy" &&
                pathname.startsWith(item.href));
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full text-xs font-semibold transition-colors",
                  active
                    ? "bg-brand-accent text-brand-accent-fg"
                    : "text-muted-foreground"
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
