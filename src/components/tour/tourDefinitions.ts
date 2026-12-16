export interface TourStep {
  id: string;
  route: string;
  target?: string; // matches [data-tour="..."]
  title: string;
  description: string;
}

export interface TourDefinition {
  id: string;
  title: string;
  subtitle: string;
  roles: Array<"master" | "coach" | "client">;
  steps: TourStep[];
}

export const TOUR_DEFINITIONS: TourDefinition[] = [
  {
    id: "general_client",
    title: "Tour general (Alumno)",
    subtitle: "Recorrido por tu entrenamiento diario, calendario y progreso.",
    roles: ["client"],
    steps: [
      {
        id: "gc-1",
        route: "/hoy",
        title: "Bienvenido a tu panel",
        description:
          "Acá ves tu sesión de hoy y tu semana. Pulsa en cualquier sesión para ver los ejercicios, videos y registrar tus cargas.",
      },
      {
        id: "gc-2",
        route: "/historial",
        title: "Calendario e historial",
        description:
          "Revisa tus días completados, sesiones programadas y el detalle de cada entrenamiento.",
      },
      {
        id: "gc-3",
        route: "/progreso",
        title: "Tu progreso y Running",
        description:
          "Consulta tus récords personales (PR), peso corporal, evaluaciones físicas y tus corridas.",
      },
      {
        id: "gc-4",
        route: "/perfil",
        target: "profile-photo",
        title: "Tu perfil y tutoriales",
        description:
          "Acá puedes subir tu foto, configurar tu ID de Intervals.icu y repetir cualquier tutorial cuando tengas dudas.",
      },
    ],
  },
  {
    id: "general_coach",
    title: "Tour general (Coach / Master)",
    subtitle: "Cómo gestionar alumnos, planificar rutinas, pizarras y plantillas.",
    roles: ["coach", "master"],
    steps: [
      {
        id: "gco-1",
        route: "/coach",
        title: "Tu Dashboard",
        description:
          "Resumen diario de sesiones programadas, notas de pendientes y último feedback de tus alumnos.",
      },
      {
        id: "gco-2",
        route: "/coach/alumnos",
        title: "Tus alumnos",
        description:
          "Crea alumnos, edita sus fichas, planifica sus semanas, registra evaluaciones y descarga informes.",
      },
      {
        id: "gco-3",
        route: "/coach/plantillas",
        title: "Plantillas reutilizables",
        description:
          "Arma bloques, rutinas o semanas completas una sola vez y asígnalas a cualquier alumno en segundos.",
      },
      {
        id: "gco-4",
        route: "/coach/pizarras",
        title: "Pizarras tácticas",
        description:
          "Dibuja jugadas animadas paso a paso o abre una pizarra libre en cancha en vivo.",
      },
      {
        id: "gco-5",
        route: "/coach/perfil",
        target: "coach-tutorials",
        title: "Perfil y submarca",
        description:
          "Personaliza tu logo, color de acento, link de ingreso para alumnos y accede a tutoriales específicos.",
      },
    ],
  },
  {
    id: "running_client",
    title: "Cómo conectar Running e Intervals.icu",
    subtitle: "Paso a paso para sincronizar tu reloj o registrar corridas manuales.",
    roles: ["client", "coach", "master"],
    steps: [
      {
        id: "rc-1",
        route: "/perfil",
        target: "intervals-id-input",
        title: "1. Pega tu ID de Intervals.icu",
        description:
          "Entra a intervals.icu (gratis), conecta tu Garmin/Strava/reloj, copia tu Athlete ID (ej. i12345) en este campo y guarda.",
      },
      {
        id: "rc-2",
        route: "/progreso",
        target: "running-panel",
        title: "2. Sincroniza o registra manual",
        description:
          "En este panel pulsa «Sincronizar Intervals» para importar tus corridas, o usa «+ Registrar corrida» si saliste sin reloj.",
      },
    ],
  },
  {
    id: "tactical_coach",
    title: "Uso de Pizarras Tácticas",
    subtitle: "Cómo usar la pizarra libre en cancha y crear jugadas animadas.",
    roles: ["coach", "master"],
    steps: [
      {
        id: "tc-1",
        route: "/coach/pizarras",
        target: "free-board-btn",
        title: "Pizarra libre en cancha",
        description:
          "Pulsa este botón para abrir una cancha al instante sin formularios: mueve jugadores, dibuja flechas y anima en vivo.",
      },
      {
        id: "tc-2",
        route: "/coach/pizarras",
        target: "new-board-btn",
        title: "Guardar jugadas por pasos",
        description:
          "Usa «+ Nueva pizarra» para armar secuencias de varios pasos y luego insertarlas dentro de las rutinas de tus alumnos.",
      },
    ],
  },
  {
    id: "templates_coach",
    title: "Plantillas y Asignación Rápida",
    subtitle: "Crea Bloques, Rutinas o Semanas y asígnalas directo.",
    roles: ["coach", "master"],
    steps: [
      {
        id: "tpl-1",
        route: "/coach/plantillas",
        target: "template-create-btns",
        title: "3 niveles de plantillas",
        description:
          "Elige crear un Bloque suelto, una Rutina completa o una Semana (Lun–Dom) combinando tus rutinas.",
      },
    ],
  },
];
