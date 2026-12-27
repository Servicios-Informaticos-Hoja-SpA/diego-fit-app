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
    subtitle: "Recorrido por tus rutinas, modo sin conexión, historial y progreso.",
    roles: ["client"],
    steps: [
      {
        id: "gc-1",
        route: "/hoy",
        title: "Tu semana y entrenamiento de hoy",
        description:
          "Acá ves tus sesiones del día (fuerza, táctica o corrida). Se pre-descargan en tu teléfono para que puedas entrenar y registrar incluso sin internet.",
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
        title: "Tu progreso, evaluaciones y Running",
        description:
          "Consulta tus series completadas, récords personales (PR), peso corporal, evaluaciones físicas y tus corridas registradas.",
      },
      {
        id: "gc-4",
        route: "/perfil",
        target: "profile-photo",
        title: "Tu perfil y tutoriales",
        description:
          "Sube tu foto de perfil, cambia entre modo oscuro o claro, elige tu unidad (kg/lb) y repite cualquier guía cuando quieras.",
      },
    ],
  },
  {
    id: "general_coach",
    title: "Tour general (Coach / Master)",
    subtitle: "Dashboard, alumnos, evaluaciones, plantillas y pizarras tácticas.",
    roles: ["coach", "master"],
    steps: [
      {
        id: "gco-1",
        route: "/coach",
        title: "Tu Dashboard",
        description:
          "Revisa las sesiones de hoy, notificaciones de alumnos, notas de pendientes (se limpian a las 24h de completadas) y últimos registros.",
      },
      {
        id: "gco-2",
        route: "/coach/alumnos",
        title: "Tus alumnos, evaluaciones e informes",
        description:
          "Administra tus alumnos, planifica rutinas o corridas, crea evaluaciones con re-evaluación (Excel/PDF) y exporta informes históricos o semanales.",
      },
      {
        id: "gco-3",
        route: "/coach/biblioteca",
        title: "Biblioteca de ejercicios",
        description:
          "Explora ejercicios en vista Tarjetas o Lista paginada, agrega videos de YouTube, clona o crea tus propios ejercicios.",
      },
      {
        id: "gco-4",
        route: "/coach/plantillas",
        target: "template-create-btns",
        title: "Plantillas en 3 niveles",
        description:
          "Crea Bloques, Rutinas (fuerza, táctica o corrida) o Semanas completas y asígnalas directo a cualquier alumno.",
      },
      {
        id: "gco-5",
        route: "/coach/pizarras",
        title: "Pizarras tácticas",
        description:
          "Dibuja jugadas animadas paso a paso (0.5× / 1×, descarga PNG) o abre una pizarra libre en cancha en vivo.",
      },
      {
        id: "gco-6",
        route: "/coach/perfil",
        target: "coach-tutorials",
        title: "Perfil y marca",
        description:
          "Personaliza tu foto, logo y color de acento. Si eres coach subarrendado, acá también tienes tu enlace corto de login.",
      },
    ],
  },
  {
    id: "running_client",
    title: "Cómo registrar tus corridas",
    subtitle: "Completa corridas asignadas o sube salidas extra y archivos .GPX.",
    roles: ["client"],
    steps: [
      {
        id: "rc-1",
        route: "/hoy",
        title: "1. Corridas asignadas por tu coach",
        description:
          "Si hoy tienes una Corrida, entra desde acá para ver las etapas/ritmos con hora estimada y registrar distancia, tiempo, FC o importar un .GPX.",
      },
      {
        id: "rc-2",
        route: "/progreso",
        target: "running-panel",
        title: "2. Corridas extra e historial",
        description:
          "Pulsa «+ Registrar corrida» para anotar cualquier salida adicional o importar un archivo .GPX desde Garmin o Strava (incluso sin internet).",
      },
    ],
  },
  {
    id: "running_coach",
    title: "Cómo planificar Corridas (21K / Running)",
    subtitle: "Usa el modo Simple o Por etapas con cálculo automático.",
    roles: ["coach", "master"],
    steps: [
      {
        id: "rco-1",
        route: "/coach/plantillas",
        target: "template-create-btns",
        title: "Crea una rutina o plantilla de Corrida",
        description:
          "Pulsa «+ Rutina», elige la pestaña «Corrida» y selecciona «Corrida simple» (rodaje continuo) o «Por etapas / intervalos» (calentamiento, pasadas, soltar) con suma automática.",
      },
    ],
  },
  {
    id: "tactical_coach",
    title: "Uso de Pizarras Tácticas",
    subtitle: "Pizarra libre en cancha, animación 0.5×/1× y descarga PNG.",
    roles: ["coach", "master"],
    steps: [
      {
        id: "tc-1",
        route: "/coach/pizarras",
        target: "free-board-btn",
        title: "Pizarra libre en cancha",
        description:
          "Abre una cancha al instante sin formularios para dibujar flechas, mover dorsales y animar jugadas en vivo durante la práctica.",
      },
      {
        id: "tc-2",
        route: "/coach/pizarras",
        target: "new-board-btn",
        title: "Guardar jugadas por pasos y PNG",
        description:
          "Usa «+ Nueva pizarra» para guardar secuencias de varios pasos, descargarlas como imagen PNG o insertarlas dentro de una rutina.",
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
          "Elige crear un Bloque suelto, una Rutina completa o una Semana (Lun–Dom) y pulsa «Asignar» para enviarla directo a la fecha de un alumno.",
      },
    ],
  },
];
