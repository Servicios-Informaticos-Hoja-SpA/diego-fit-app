"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Calendar,
  ClipboardList,
  Dumbbell,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Shield,
  Sun,
  TrendingUp,
  User,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { useTheme } from "@/components/theme/ThemeProvider";
import { Button } from "@/components/ui/button";
import { AppPageSkeleton } from "@/components/ui/Skeletons";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/user";

interface AppShellProps {
  children: ReactNode;
  allowedRoles: UserRole[];
  fullWidth?: boolean;
}

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
}

const CLIENT_NAV: NavItem[] = [
  { label: "Hoy", href: "/hoy", icon: Dumbbell },
  { label: "Historial", href: "/historial", icon: Calendar },
  { label: "Mi Coach", href: "/mensajes", icon: MessageSquare },
  { label: "Progreso", href: "/progreso", icon: TrendingUp },
  { label: "Perfil", href: "/perfil", icon: User },
];

const COACH_NAV: NavItem[] = [
  { label: "Resumen", href: "/coach", icon: LayoutDashboard },
  { label: "Agenda", href: "/coach/agenda", icon: Calendar },
  { label: "Alumnos", href: "/coach/alumnos", icon: Users },
  { label: "Mensajes", href: "/coach/mensajes", icon: MessageSquare },
  { label: "Biblioteca", href: "/coach/biblioteca", icon: Dumbbell },
  { label: "Pizarras", href: "/coach/pizarras", icon: ClipboardList },
  { label: "Plantillas", href: "/coach/plantillas", icon: Layers },
  { label: "Perfil", href: "/coach/perfil", icon: User },
];

const MASTER_EXTRA_NAV: NavItem[] = [
  { label: "Entrenadores", href: "/master/entrenadores", icon: Shield },
];

export function AppShell({ children, allowedRoles, fullWidth = false }: AppShellProps) {
  const { profile, loading, isAccountActive, signOut, getIdToken } = useAuth();
  const { mode, toggleMode, brand } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);

  useEffect(() => {
    if (!profile || !isAccountActive) return;
    let cancelled = false;

    async function fetchUnread() {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      try {
        const token = await getIdToken();
        if (!token || cancelled) return;
        const res = await fetch("/api/messages", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as { totalUnread?: number };
          setUnreadMessages(data.totalUnread ?? 0);
        }
      } catch {
        // Non-blocking badge
      }
    }

    void fetchUnread();
    const handleUpdate = () => void fetchUnread();
    window.addEventListener("df-messages-updated", handleUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener("df-messages-updated", handleUpdate);
    };
  }, [profile, isAccountActive, getIdToken, pathname]);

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
      <div className="min-h-screen bg-background flex flex-col lg:flex-row">
        <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-border bg-card p-5 space-y-6 animate-pulse">
          <div className="space-y-2.5">
            <div className="h-7 w-32 rounded bg-secondary" />
            <div className="h-3 w-24 rounded bg-secondary/70" />
          </div>
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-9 w-full rounded-lg bg-secondary/60" />
            ))}
          </div>
        </aside>
        <main className="flex-1 lg:pl-60 p-4 sm:p-6 lg:p-8">
          <div className="max-w-6xl mx-auto">
            <AppPageSkeleton />
          </div>
        </main>
      </div>
    );
  }

  const isClient = profile.role === "client";
  const logoFallbackInitials =
    profile.role === "coach"
      ? `${profile.firstName?.[0] ?? ""}${profile.lastName?.[0] ?? ""}`.toUpperCase() ||
        null
      : null;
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
            fallbackInitials={logoFallbackInitials}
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
                <span className="flex-1">{item.label}</span>
                {unreadMessages > 0 &&
                  (item.href === "/coach/mensajes" ||
                    item.href === "/mensajes") && (
                    <span className="inline-flex min-w-[20px] h-5 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg px-1.5 text-[10px] font-black tabular-metrics">
                      {unreadMessages}
                    </span>
                  )}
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

      {/* Mobile Top Header (with iOS/Android PWA safe-area top padding) */}
      <header
        className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 pb-3 border-b border-border bg-background/95 backdrop-blur-md"
        style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}
      >
        <BrandLogo
          brandName={brand.brandName}
          logoUrl={brand.logoUrl}
          fallbackInitials={logoFallbackInitials}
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
      <main className="w-full flex-1 lg:pl-60 pb-28 lg:pb-8 min-w-0">
        <div
          className={cn(
            "w-full mx-auto p-4 sm:p-6 lg:p-8",
            fullWidth ? "max-w-[1600px]" : "max-w-6xl"
          )}
        >
          {children}
        </div>
      </main>

      {/* Mobile "Más" Drawer for Coach/Master overflow links */}
      {!isClient && mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="fixed bottom-20 inset-x-3 rounded-2xl border border-border bg-card p-4 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Más secciones
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-muted-foreground hover:text-foreground"
                aria-label="Cerrar menú"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {navItems.slice(4).map((item) => {
                const active =
                  pathname === item.href || pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition-colors",
                      active
                        ? "bg-brand-accent text-brand-accent-fg"
                        : "bg-secondary/40 text-foreground hover:bg-secondary"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Floating Dock (Max 5 spacious slots) */}
      {(() => {
        const primaryItems = isClient ? navItems : navItems.slice(0, 4);
        const overflowItems = isClient ? [] : navItems.slice(4);
        const isOverflowActive = overflowItems.some(
          (item) => pathname === item.href || pathname.startsWith(item.href)
        );
        const colCount = primaryItems.length + (overflowItems.length > 0 ? 1 : 0);

        return (
          <nav
            aria-label="Navegación principal móvil"
            className="lg:hidden fixed bottom-3 inset-x-3 z-50"
            style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
          >
            <div
              className="grid gap-1 rounded-2xl border border-border bg-card/95 backdrop-blur-md p-1.5 shadow-xl"
              style={{
                gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
              }}
            >
              {primaryItems.map((item) => {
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
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl text-[10px] leading-tight font-semibold transition-colors min-w-0",
                      active
                        ? "bg-brand-accent text-brand-accent-fg"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate max-w-full">{item.label}</span>
                  </Link>
                );
              })}

              {overflowItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl text-[10px] leading-tight font-semibold transition-colors min-w-0",
                    mobileMenuOpen || isOverflowActive
                      ? "bg-brand-accent text-brand-accent-fg"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {mobileMenuOpen ? (
                    <X className="h-4 w-4 shrink-0" />
                  ) : (
                    <Menu className="h-4 w-4 shrink-0" />
                  )}
                  <span className="truncate max-w-full">Más</span>
                </button>
              )}
            </div>
          </nav>
        );
      })()}
    </div>
  );
}
