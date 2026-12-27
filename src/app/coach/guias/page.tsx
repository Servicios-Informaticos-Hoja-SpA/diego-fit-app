"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  Compass,
  Copy,
  FileText,
  Footprints,
  HelpCircle,
  Layers,
  Mail,
  Play,
  Search,
  Settings,
  Smartphone,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useGuidedTour } from "@/components/tour/GuidedTourProvider";
import { TOUR_DEFINITIONS } from "@/components/tour/tourDefinitions";
import { Button } from "@/components/ui/button";

const SUPPORT_EMAIL = "contacto@hojadev.xyz";

type GuideCategory =
  | "all"
  | "inicio"
  | "planificacion"
  | "biblioteca"
  | "running"
  | "pizarras"
  | "gestion";

interface GuideSection {
  heading: string;
  paragraphs?: string[];
  steps?: string[];
  note?: string;
}

interface GuideDocument {
  id: string;
  category: Exclude<GuideCategory, "all">;
  categoryLabel: string;
  readTimeMin: number;
  title: string;
  summary: string;
  intro: string;
  sections: GuideSection[];
  href?: string;
  hrefLabel?: string;
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const CATEGORIES: Array<{
  id: GuideCategory;
  label: string;
  icon: typeof BookOpen;
}> = [
  { id: "all", label: "Todo", icon: BookOpen },
  { id: "inicio", label: "Primeros pasos", icon: Smartphone },
  { id: "planificacion", label: "Agenda y Rutinas", icon: Calendar },
  { id: "biblioteca", label: "Biblioteca y Plantillas", icon: Layers },
  { id: "running", label: "Running", icon: Footprints },
  { id: "pizarras", label: "Pizarras", icon: ClipboardList },
  { id: "gestion", label: "Evaluación y Marca", icon: Settings },
];

const GUIDE_DOCUMENTS: GuideDocument[] = [
  {
    id: "primeros-pasos-alumnos",
    category: "inicio",
    categoryLabel: "Primeros pasos",
    readTimeMin: 3,
    title: "Cómo crear alumnos, entregar accesos e instalar la app (PWA)",
    summary:
      "Guía completa para dar de alta a tus alumnos, compartir su clave por WhatsApp y dejar la app instalada en iPhone o Android.",
    intro:
      "La plataforma funciona por invitación privada: tus alumnos no necesitan registrarse solos ni descargar nada desde App Store o Play Store. Tú creas su cuenta, les envías sus credenciales en un mensaje y en menos de un minuto ya pueden entrar con tu marca.",
    sections: [
      {
        heading: "1. Crear un nuevo alumno",
        paragraphs: [
          "Cada alumno tiene su propio perfil aislado donde solo ve sus rutinas, historial, progreso, pizarras asignadas y chat directo contigo.",
        ],
        steps: [
          "Entra a la sección Alumnos y presiona «+ Nuevo alumno».",
          "Completa su nombre, apellido y correo electrónico. Opcionalmente agrega su teléfono, objetivo principal y recordatorio de cuota.",
          "Elige cómo entregarle el acceso: «Clave temporal» (la opción más rápida y cómoda) o «Enlace de establecimiento».",
          "Al guardar aparecerá un resumen con sus datos y el botón «Copiar p/ WhatsApp», que arma el mensaje listo con tu portal, correo y clave.",
        ],
        note: "Cuando el alumno inicia sesión por primera vez, la app le pedirá cambiar su clave temporal por una contraseña personal y completar un breve onboarding.",
      },
      {
        heading: "2. Recuperar clave o pausar una cuenta",
        paragraphs: [
          "Si un alumno olvida su contraseña o pausa sus entrenamientos por un tiempo, nunca pierdes su historial ni sus marcas.",
        ],
        steps: [
          "En la lista de Alumnos, usa «Nueva clave» (o el menú ⋯ en móvil) para generar una clave temporal nueva al instante.",
          "Para pausar su acceso y liberar un cupo de tu plan, presiona «Desactivar». Cuando vuelva, presiona «Reactivar» y todo su historial seguirá intacto.",
        ],
      },
      {
        heading: "3. Instalar la app en iPhone y Android (PWA)",
        paragraphs: [
          "La plataforma está diseñada como Progressive Web App (PWA): al agregarla a la pantalla de inicio se abre a pantalla completa como una aplicación nativa y guarda respaldo local para entrenar incluso sin señal.",
        ],
        steps: [
          "En iPhone (Safari): abre el enlace de acceso, toca el botón Compartir (cuadro con flecha hacia arriba) y selecciona «Agregar a inicio».",
          "En Android (Chrome): abre el enlace, toca el menú ⋮ arriba a la derecha y selecciona «Instalar aplicación».",
          "Comparte siempre tu enlace personalizado (/login/tu-marca) para que el ícono y la pantalla de ingreso muestren tu propio nombre y color.",
        ],
      },
    ],
    href: "/coach/alumnos",
    hrefLabel: "Ir a Alumnos",
  },
  {
    id: "agenda-y-planificacion",
    category: "planificacion",
    categoryLabel: "Agenda y Rutinas",
    readTimeMin: 4,
    title: "Agenda del entrenador, regla semanal y sesiones en vivo",
    summary:
      "Aprende a organizar tu mes o semana, asignar plantillas en bloque, trabajar semanas adelantadas y dirigir sesiones presenciales.",
    intro:
      "La Agenda centraliza la operación diaria de todos tus alumnos en un solo calendario. Está pensada para que puedas planificar con anticipación sin que tus alumnos se confundan ni se adelanten.",
    sections: [
      {
        heading: "1. Cómo funciona la visibilidad semanal para alumnos",
        paragraphs: [
          "Por diseño, los alumnos solo ven las sesiones de su semana vigente (de lunes a domingo). Tú puedes planificar 2, 3 o 4 semanas hacia adelante con total tranquilidad: las sesiones futuras se liberan automáticamente cada lunes a las 00:00 (hora Chile).",
        ],
        note: "En el Dashboard y en la parte superior de la Agenda verás siempre el aviso «Sin planificar próxima semana» con la lista exacta de alumnos que aún no tienen carga asignada.",
      },
      {
        heading: "2. Planificar rápido desde la Agenda",
        steps: [
          "Abre Agenda y alterna entre vista Mes o Semana según necesites panorama general o detalle diario.",
          "Filtra por un alumno específico, por «Yo (Mi entreno)» o por tipo de sesión (Entrenamiento, Corrida, Táctica).",
          "Toca cualquier día del calendario para abrir el panel del día: verás las sesiones programadas, podrás asignar una plantilla a uno o varios alumnos a la vez y anotar pendientes rápidos.",
          "Si necesitas editar ejercicios o series en detalle, toca el nombre del alumno para abrir su ficha completa.",
        ],
      },
      {
        heading: "3. Dirigir una sesión presencial «En vivo»",
        paragraphs: [
          "Cuando entrenas presencialmente con un alumno, puedes llevar el registro desde tu propio celular o tablet sin que ambos escriban al mismo tiempo.",
        ],
        steps: [
          "Presiona el botón «En vivo» en la sesión del día (desde Dashboard, Agenda o la ficha del alumno).",
          "La sesión se bloquea automáticamente en el teléfono del alumno con un aviso de «Sesión dirigida en vivo», evitando registros duplicados.",
          "Registra pesos, repeticiones y descansos en tiempo real. Al cerrar, la sesión queda guardada en el historial y progreso del alumno.",
        ],
      },
    ],
    href: "/coach/agenda",
    hrefLabel: "Abrir Agenda",
  },
  {
    id: "mi-entreno-coach",
    category: "planificacion",
    categoryLabel: "Agenda y Rutinas",
    readTimeMin: 2,
    title: "Cómo llevar tu propia rutina en «Mi Entreno»",
    summary:
      "Registra tus entrenamientos, corridas y récords personales sin crearte como alumno ni alterar tus estadísticas de coach.",
    intro:
      "Si entrenas tus propias rutinas o quieres probar una plantilla antes de asignarla, la sección «Mi Entreno» te da un espacio personal completamente separado de tus alumnos.",
    sections: [
      {
        heading: "1. Asignarte rutinas o semanas",
        steps: [
          "Entra a «Mi Entreno» desde el menú lateral o selecciona «Yo (Mi entreno)» dentro de la Agenda.",
          "En el panel derecho elige cualquiera de tus plantillas de rutina o semana y presiona «Cargar» para asignarla a la fecha seleccionada.",
          "Presiona «Iniciar entrenamiento» para usar el mismo cronómetro, videos y tabla de series que usan tus alumnos.",
        ],
      },
      {
        heading: "2. Historial detallado y récords personales",
        paragraphs: [
          "En la pestaña Historial puedes tocar cualquier sesión completada para revisar ejercicio por ejercicio, serie por serie (peso real, repeticiones, objetivo prescripto y RPE), además de tus corridas personales.",
          "Tus sesiones y corridas en «Mi Entreno» nunca aparecen en el cumplimiento semanal ni en las notificaciones de tus alumnos.",
        ],
      },
    ],
    href: "/coach/mi-entreno",
    hrefLabel: "Ir a Mi Entreno",
  },
  {
    id: "biblioteca-y-plantillas",
    category: "biblioteca",
    categoryLabel: "Biblioteca y Plantillas",
    readTimeMin: 4,
    title: "Biblioteca de ejercicios y sistema de Plantillas reutilizables",
    summary:
      "Sácale provecho al catálogo global, crea ejercicios con videos recortados de YouTube y arma Bloques, Rutinas y Semanas.",
    intro:
      "Un buen sistema de plantillas te ahorra horas cada semana. La app separa el contenido en dos pilares: tu Biblioteca de ejercicios y tus Plantillas (Bloques, Rutinas y Semanas).",
    sections: [
      {
        heading: "1. Biblioteca de ejercicios (Global vs. Personal)",
        paragraphs: [
          "Cuentas con un catálogo base en español (Global) enfocado en pesos libres, funcional, movilidad y bandas. Los ejercicios globales no se editan directamente para proteger al resto de entrenadores, pero puedes clonar cualquiera a tu biblioteca personal.",
        ],
        steps: [
          "Usa el buscador y el botón «Filtros» para encontrar ejercicios por músculo, equipamiento, tipo de carga u origen.",
          "Presiona «Clonar» en un ejercicio global si quieres cambiarle el nombre, video o indicaciones técnicas.",
          "Al crear un ejercicio propio, puedes pegar un enlace de YouTube (público o no listado) y definir segundo de inicio y fin para que el alumno vea justo la ejecución.",
          "Agrega «Alternativas aprobadas» para que el alumno pueda sustituir el ejercicio en un toque si no tiene el material disponible.",
        ],
      },
      {
        heading: "2. Diferencia entre Bloque, Rutina y Semana",
        steps: [
          "Bloque: un grupo reutilizable de ejercicios (por ejemplo, «Activación de cadera» o «Core 3 rondas»). Luego puedes insertarlo dentro de cualquier rutina.",
          "Rutina: una sesión completa (Entreno, Corrida, Táctica o Descanso) con uno o más bloques minimizables.",
          "Semana: una estructura de Lunes a Domingo con tus rutinas ya ubicadas por día, lista para aplicar en un clic a cualquier alumno.",
        ],
        note: "También puedes guardar como plantilla cualquier semana que ya hayas armado en la ficha de un alumno usando el botón «Guardar semana».",
      },
    ],
    href: "/coach/plantillas",
    hrefLabel: "Ir a Plantillas",
  },
  {
    id: "running-y-etapas",
    category: "running",
    categoryLabel: "Running",
    readTimeMin: 3,
    title: "Planificación de Running, etapas de ritmo y carga de archivos .GPX",
    summary:
      "Diseña sesiones de trote continuo o intervalos con cambios de ritmo calculados y recibe registros reales desde relojes deportivos.",
    intro:
      "Las sesiones de corrida tienen su propio flujo dedicado, tanto para planificar objetivos claros como para comparar lo prescripto contra lo que el alumno realmente corrió.",
    sections: [
      {
        heading: "1. Crear una sesión de Corrida (Simple o Por etapas)",
        steps: [
          "Al crear una rutina o asignar una sesión, selecciona la pestaña «Corrida».",
          "Modo Simple: define tipo de sesión (fondo, tempo, intervalos, regenerativo), distancia objetivo (km), tiempo (min), ritmo objetivo (/km) y zona o FC.",
          "Modo Por etapas: arma la estructura paso a paso agregando bloques de Calentamiento, Ritmo, Pasadas (con repeticiones) y Soltar. La app calcula automáticamente la distancia total, el tiempo estimado y en qué minuto exacto cambia cada ritmo.",
        ],
      },
      {
        heading: "2. Cómo registra la corrida el alumno",
        paragraphs: [
          "El alumno puede ingresar una hora de inicio para ver a qué hora reloj le toca cada cambio de ritmo. Al terminar, tiene dos opciones igual de rápidas:",
        ],
        steps: [
          "Carga manual: ingresa distancia real, tiempo real, frecuencia cardíaca promedio y desnivel positivo; el ritmo promedio se calcula solo.",
          "Importar archivo .GPX: sube el archivo exportado desde Garmin, Apple Watch, Coros o Strava para rellenar automáticamente distancia, tiempo y desnivel.",
        ],
        note: "Además de las corridas asignadas, el alumno puede cargar salidas extra desde el botón «Corrida» en Hoy o desde su pestaña Progreso.",
      },
    ],
    href: "/coach/plantillas",
    hrefLabel: "Crear rutina de corrida",
  },
  {
    id: "pizarras-tacticas",
    category: "pizarras",
    categoryLabel: "Pizarras",
    readTimeMin: 3,
    title: "Pizarras tácticas animadas, carpetas y vista a pantalla completa",
    summary:
      "Crea jugadas paso a paso para fútbol, futsal, básquet, rugby o hockey, organízalas en carpetas y compártelas con tus alumnos.",
    intro:
      "El módulo de Pizarras Tácticas te permite explicar movimientos colectivos e individuales de forma visual, tanto en vivo durante una práctica como asignadas para estudio previo.",
    sections: [
      {
        heading: "1. Pizarra libre vs. Jugadas guardadas",
        steps: [
          "Pizarra libre (en cancha): abre una cancha limpia al instante para dibujar y explicar rápido en terreno sin necesidad de guardar.",
          "Nueva pizarra: crea una jugada estructurada por pasos. Mueve jugadores, traza flechas de carrera, conducción, pase o disparo y presiona «+ Agregar paso»: los jugadores y el balón avanzan automáticamente a la posición destino para generar la animación.",
        ],
      },
      {
        heading: "2. Carpetas, asignación y pantalla completa",
        steps: [
          "Agrupa tus jugadas en Carpetas (por ejemplo: «Salida desde el fondo», «Balón detenido») y asígnalas a uno o varios alumnos.",
          "Tus alumnos verán sus jugadas asignadas en la sección «Pizarras» de su menú, y también puedes insertar una pizarra dentro de cualquier bloque de entrenamiento.",
          "Al girar el celular a horizontal, las pizarras se ajustan automáticamente a pantalla completa sin recortes y las opciones quedan en el menú desplegable ⋯.",
        ],
      },
    ],
    href: "/coach/pizarras",
    hrefLabel: "Ir a Pizarras",
  },
  {
    id: "evaluaciones-informes-marca",
    category: "gestion",
    categoryLabel: "Evaluación y Marca",
    readTimeMin: 3,
    title: "Evaluaciones físicas, informes PDF/Excel y marca personal",
    summary:
      "Registra evaluaciones y reevaluaciones con evolución automática, exporta reportes desde PWA y personaliza tu identidad visual.",
    intro:
      "Para profesionalizar el seguimiento de tus alumnos, cada ficha cuenta con evaluaciones comparativas, reportes descargables y tu propia identidad de marca en toda la app.",
    sections: [
      {
        heading: "1. Evaluaciones iniciales y reevaluaciones",
        steps: [
          "Abre la ficha de un alumno y entra a la pestaña «Evaluación».",
          "La primera evaluación se crea como «Evaluación inicial». Luego puedes crear tantas reevaluaciones como necesites con el nombre que prefieras (ej. «Control Mes 2», «Pretemporada»).",
          "La app compara automáticamente cada nueva medición contra la anterior y actualiza el gráfico de peso corporal del alumno.",
        ],
      },
      {
        heading: "2. Exportar informes en PDF y Excel (.csv)",
        paragraphs: [
          "Desde la ficha del alumno (Historial y Evaluación) puedes descargar un Excel (.csv) con todas las cargas prescriptas vs. reales, o abrir el visor de informes PDF.",
          "El visor PDF se abre dentro de la misma app con botón «← Volver», «Guardar / Compartir» (abre la hoja nativa de iPhone/Android para guardar en Archivos o enviar por WhatsApp) e «Imprimir / PDF».",
        ],
      },
      {
        heading: "3. Personalizar tu marca y parámetros",
        steps: [
          "En Perfil configura tu nombre comercial, sube tu logo (o pega un enlace) y elige tu color de acento.",
          "Define tu enlace corto (/login/tu-marca) y tu WhatsApp de contacto.",
          "En la pestaña «Parámetros» del perfil puedes renombrar u ocultar categorías y músculos según tu metodología.",
        ],
      },
    ],
    href: "/coach/perfil",
    hrefLabel: "Ir a Perfil y Marca",
  },
];

const FAQ_ITEMS: FaqItem[] = [
  {
    id: "faq-semana-futura",
    question: "¿Por qué mi alumno no ve las rutinas de la próxima semana?",
    answer:
      "Por diseño, los alumnos solo ven su semana vigente (lunes a domingo) para mantener el foco y evitar que se adelanten. Todo lo que planifiques para semanas futuras se libera automáticamente el lunes a las 00:00 (hora Chile).",
  },
  {
    id: "faq-desactivar-alumno",
    question: "¿Qué pasa si desactivo a un alumno? ¿Se borra su historial?",
    answer:
      "No se borra nada. Al desactivarlo solo se pausa su acceso a la app (y libera un cupo activo de tu plan). Si vuelve más adelante, lo reactivas en 1 clic y recupera todo su historial, progreso y evaluaciones.",
  },
  {
    id: "faq-offline",
    question: "¿Qué pasa si el alumno entrena sin señal en el gimnasio?",
    answer:
      "La app guarda automáticamente un respaldo local de su semana y ejercicios apenas entra con conexión. Si pierde señal durante el entrenamiento, puede seguir registrando series y corridas normalmente y todo se sincroniza al recuperar internet.",
  },
  {
    id: "faq-pdf-iphone",
    question: "¿Cómo descargo un informe en PDF desde iPhone en la PWA?",
    answer:
      "Al tocar cualquier botón de PDF se abre el visor interno de la app (siempre con botón ← Volver). Desde ahí puedes tocar «Imprimir / PDF» o «Guardar / Compartir» para enviarlo por WhatsApp o guardarlo en Archivos.",
  },
  {
    id: "faq-mi-entreno",
    question: "¿Cómo entreno mis propias rutinas sin aparecer como alumno?",
    answer:
      "Usa la sección «Mi Entreno» del menú lateral (o elige «Yo (Mi entreno)» en la Agenda). Tus sesiones, corridas y récords se guardan aparte y nunca se mezclan con las estadísticas de tus alumnos.",
  },
  {
    id: "faq-reloj-gpx",
    question:
      "¿Cómo suben sus corridas los alumnos que usan Apple Watch, Garmin o Strava?",
    answer:
      "Pueden ingresar distancia, tiempo y frecuencia cardíaca a mano en 10 segundos, o exportar el archivo .GPX desde su reloj/Strava y cargarlo directo en el botón «Importar .GPX» para completar distancia, tiempo y desnivel automáticamente.",
  },
];

export default function CoachGuidesPage() {
  const { startTour } = useGuidedTour();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<GuideCategory>("all");
  const [sectionTab, setSectionTab] = useState<"manual" | "tours">("manual");
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const coachTours = useMemo(
    () => TOUR_DEFINITIONS.filter((t) => t.roles.includes("coach")),
    []
  );
  const featuredTour = coachTours.find((t) => t.featured);
  const moduleTours = coachTours.filter((t) => !t.featured);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GUIDE_DOCUMENTS.filter((doc) => {
      if (category !== "all" && doc.category !== category) return false;
      if (!q) return true;
      const bodyText = doc.sections
        .map((s) =>
          [s.heading, ...(s.paragraphs ?? []), ...(s.steps ?? []), s.note ?? ""].join(
            " "
          )
        )
        .join(" ");
      return `${doc.title} ${doc.summary} ${doc.intro} ${bodyText}`
        .toLowerCase()
        .includes(q);
    });
  }, [search, category]);

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter((f) =>
      `${f.question} ${f.answer}`.toLowerCase().includes(q)
    );
  }, [search]);

  const activeDocIndex = activeDocId
    ? GUIDE_DOCUMENTS.findIndex((d) => d.id === activeDocId)
    : -1;
  const activeDoc =
    activeDocIndex >= 0 ? GUIDE_DOCUMENTS[activeDocIndex] : null;
  const prevDoc =
    activeDocIndex > 0 ? GUIDE_DOCUMENTS[activeDocIndex - 1] : null;
  const nextDoc =
    activeDocIndex >= 0 && activeDocIndex < GUIDE_DOCUMENTS.length - 1
      ? GUIDE_DOCUMENTS[activeDocIndex + 1]
      : null;

  async function handleCopyEmail() {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  function openDocument(id: string) {
    setActiveDocId(id);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  const supportCard = (
    <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-accent/15 border border-brand-accent/30 text-brand-accent">
          <Mail className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-bold">
            ¿Tienes otra consulta o necesitas soporte?
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            Escríbenos directamente a{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-semibold text-brand-accent hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>{" "}
            y te ayudamos a resolverlo.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleCopyEmail}
          className="rounded-full text-xs h-9 px-3.5 gap-1.5"
        >
          {copiedEmail ? (
            <>
              <Check className="h-3.5 w-3.5 text-brand-accent" />
              Copiado
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copiar correo
            </>
          )}
        </Button>
        <a
          href={`mailto:${SUPPORT_EMAIL}?subject=Consulta%20Diego%20Fit%20App`}
          className="inline-flex h-9 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg px-4 text-xs font-bold uppercase tracking-wider whitespace-nowrap"
        >
          Escribir
        </a>
      </div>
    </div>
  );

  return (
    <AppShell allowedRoles={["master", "coach"]}>
      {activeDoc ? (
        /* FULL-DOCUMENT READER VIEW */
        <article className="max-w-3xl mx-auto space-y-6 pb-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveDocId(null)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-xs font-semibold hover:border-brand-accent transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver a guías
            </button>

            {activeDoc.href && activeDoc.hrefLabel && (
              <Link
                href={activeDoc.href}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-accent text-brand-accent-fg px-4 text-xs font-bold uppercase tracking-wider"
              >
                {activeDoc.hrefLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          <div className="rounded-2xl border border-border bg-card p-5 sm:p-8 space-y-6">
            {/* Document Header */}
            <header className="space-y-3 border-b border-border pb-5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className="rounded-full border border-brand-accent/35 bg-brand-accent/10 px-2.5 py-0.5 text-brand-accent uppercase tracking-wider">
                  {activeDoc.categoryLabel}
                </span>
                <span className="inline-flex items-center gap-1 text-muted-foreground tabular-metrics">
                  <Clock className="h-3 w-3" />
                  {activeDoc.readTimeMin} min de lectura
                </span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-tight">
                {activeDoc.title}
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {activeDoc.intro}
              </p>
            </header>

            {/* Document Body Sections */}
            <div className="space-y-6">
              {activeDoc.sections.map((sec) => (
                <section key={sec.heading} className="space-y-3">
                  <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-foreground">
                    {sec.heading}
                  </h2>

                  {sec.paragraphs?.map((p, idx) => (
                    <p
                      key={idx}
                      className="text-sm text-foreground/85 leading-relaxed"
                    >
                      {p}
                    </p>
                  ))}

                  {sec.steps && sec.steps.length > 0 && (
                    <ol className="space-y-2.5 pt-1">
                      {sec.steps.map((step, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-3 rounded-xl border border-border/70 bg-secondary/20 px-3.5 py-2.5 text-sm text-foreground/90 leading-relaxed"
                        >
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg font-black text-[11px] shrink-0 mt-0.5 tabular-metrics">
                            {idx + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  )}

                  {sec.note && (
                    <div className="rounded-xl border border-brand-accent/30 bg-brand-accent/8 px-4 py-3 text-xs sm:text-sm text-foreground/90 leading-relaxed">
                      <strong className="text-brand-accent">
                        Importante:{" "}
                      </strong>
                      {sec.note}
                    </div>
                  )}
                </section>
              ))}
            </div>

            {/* Prev / Next Document Navigation */}
            <div className="pt-5 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {prevDoc ? (
                <button
                  type="button"
                  onClick={() => openDocument(prevDoc.id)}
                  className="rounded-xl border border-border bg-secondary/20 p-3 text-left hover:border-brand-accent transition-colors space-y-0.5"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <ArrowLeft className="h-3 w-3" /> Guía anterior
                  </div>
                  <div className="text-xs font-bold text-foreground line-clamp-1">
                    {prevDoc.title}
                  </div>
                </button>
              ) : (
                <div />
              )}

              {nextDoc && (
                <button
                  type="button"
                  onClick={() => openDocument(nextDoc.id)}
                  className="rounded-xl border border-border bg-secondary/20 p-3 text-left sm:text-right hover:border-brand-accent transition-colors space-y-0.5"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground inline-flex items-center sm:justify-end gap-1 w-full">
                    Siguiente guía <ArrowRight className="h-3 w-3" />
                  </div>
                  <div className="text-xs font-bold text-foreground line-clamp-1">
                    {nextDoc.title}
                  </div>
                </button>
              )}
            </div>
          </div>

          {supportCard}
        </article>
      ) : (
        /* INDEX VIEW (Documents + FAQ + Interactive Tours) */
        <div className="space-y-5">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-border pb-3.5">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
                GUÍAS Y TUTORIALES
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                Documentación completa para leer con calma, preguntas frecuentes
                y tours interactivos por cada módulo.
              </p>
            </div>

            <div className="inline-flex items-center rounded-full border border-border bg-card p-1 self-start sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => setSectionTab("manual")}
                className="rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                style={{
                  backgroundColor:
                    sectionTab === "manual"
                      ? "var(--brand-accent)"
                      : "transparent",
                  color:
                    sectionTab === "manual"
                      ? "var(--brand-accent-fg)"
                      : "var(--muted-foreground)",
                }}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Documentos y FAQ
              </button>
              <button
                type="button"
                onClick={() => setSectionTab("tours")}
                className="rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                style={{
                  backgroundColor:
                    sectionTab === "tours"
                      ? "var(--brand-accent)"
                      : "transparent",
                  color:
                    sectionTab === "tours"
                      ? "var(--brand-accent-fg)"
                      : "var(--muted-foreground)",
                }}
              >
                <Compass className="h-3.5 w-3.5" />
                Tours ({coachTours.length})
              </button>
            </div>
          </div>

          {sectionTab === "tours" ? (
            <div className="space-y-4">
              {featuredTour && (
                <div className="rounded-2xl border border-brand-accent-border bg-brand-accent-soft p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-accent text-brand-accent-fg">
                      <Compass className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-widest text-brand-accent">
                        Recomendado · {featuredTour.steps.length} pasos
                      </div>
                      <h2 className="text-base font-extrabold mt-0.5">
                        {featuredTour.title}
                      </h2>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        {featuredTour.subtitle}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    onClick={() => startTour(featuredTour.id)}
                    className="rounded-full font-bold uppercase tracking-wider text-xs h-10 px-5 gap-1.5 shrink-0"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Iniciar tour general
                  </Button>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Tours guiados por módulo ({moduleTours.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {moduleTours.map((tour) => (
                    <div
                      key={tour.id}
                      className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="text-sm font-bold">{tour.title}</div>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          {tour.subtitle}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                        <span className="text-[11px] text-muted-foreground tabular-metrics">
                          {tour.steps.length}{" "}
                          {tour.steps.length === 1 ? "paso" : "pasos"}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => startTour(tour.id)}
                          className="rounded-full text-xs font-semibold gap-1.5 px-3.5 h-8"
                        >
                          <Play className="h-3 w-3" />
                          Iniciar
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {supportCard}
            </div>
          ) : (
            <>
              {/* Search + Category Pills */}
              <div className="space-y-3">
                <div className="relative">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder='Busca en las guías (ej. "GPX", "clave", "PDF", "semana", "iPhone")...'
                    className="w-full rounded-xl border border-input bg-card pl-10 pr-9 py-2 text-sm"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {CATEGORIES.map((cat) => {
                    const Icon = cat.icon;
                    const active = category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors shrink-0"
                        style={{
                          backgroundColor: active
                            ? "var(--brand-accent)"
                            : "var(--card)",
                          color: active
                            ? "var(--brand-accent-fg)"
                            : "var(--muted-foreground)",
                          borderColor: active
                            ? "var(--brand-accent)"
                            : "var(--border)",
                        }}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Document Cards Grid */}
              <div className="space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  <FileText className="h-3.5 w-3.5 text-brand-accent" />
                  Documentos de ayuda ({filteredDocs.length})
                </div>

                {filteredDocs.length === 0 ? (
                  <div className="rounded-2xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
                    No encontramos documentos para «{search}». Prueba con otra
                    palabra clave.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-stretch">
                    {filteredDocs.map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => openDocument(doc.id)}
                        className="group text-left rounded-2xl border border-border bg-card p-4 sm:p-5 hover:border-brand-accent/70 transition-colors flex flex-col justify-between gap-4 h-full"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                            <span className="rounded-full border border-border bg-secondary/50 px-2.5 py-0.5 text-muted-foreground uppercase tracking-wider">
                              {doc.categoryLabel}
                            </span>
                            <span className="inline-flex items-center gap-1 text-muted-foreground tabular-metrics">
                              <Clock className="h-3 w-3" />
                              {doc.readTimeMin} min
                            </span>
                          </div>
                          <h2 className="text-base font-extrabold text-foreground group-hover:text-brand-accent transition-colors leading-snug">
                            {doc.title}
                          </h2>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {doc.summary}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-border/60 text-xs font-bold text-brand-accent">
                          <span>Leer documento completo</span>
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* FAQ Accordions */}
              {filteredFaqs.length > 0 && (
                <div className="space-y-3 pt-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    <HelpCircle className="h-3.5 w-3.5 text-brand-accent" />
                    Preguntas frecuentes ({filteredFaqs.length})
                  </div>

                  <div className="rounded-2xl border border-border bg-card divide-y divide-border overflow-hidden">
                    {filteredFaqs.map((faq) => (
                      <details key={faq.id} className="group">
                        <summary className="px-4 sm:px-5 py-3.5 cursor-pointer list-none flex items-center justify-between gap-3 hover:bg-secondary/25 transition-colors">
                          <span className="text-sm font-semibold text-foreground">
                            {faq.question}
                          </span>
                          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180 shrink-0" />
                        </summary>
                        <div className="px-4 sm:px-5 pb-4 pt-1 text-xs text-muted-foreground leading-relaxed">
                          {faq.answer}
                        </div>
                      </details>
                    ))}
                  </div>
                </div>
              )}

              {/* Support Contact Card */}
              {supportCard}
            </>
          )}
        </div>
      )}
    </AppShell>
  );
}
