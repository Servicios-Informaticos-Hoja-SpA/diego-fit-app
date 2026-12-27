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
  featured?: boolean;
  steps: TourStep[];
}

export const TOUR_DEFINITIONS: TourDefinition[] = [
  {
    id: "general_client",
    title: "Tour general (Alumno)",
    subtitle:
      "Recorrido rápido por tus entrenamientos, historial, pizarras, chat con tu coach, progreso y perfil.",
    roles: ["client"],
    featured: true,
    steps: [
      {
        id: "gc-1",
        route: "/hoy",
        title: "Tu entrenamiento de hoy",
        description:
          "Aquí ves tus rutinas de la semana (fuerza, táctica o corrida), puedes exportar tu semana en PDF y entrenar incluso sin conexión. En móvil horizontal el entrenamiento se adapta sin scroll.",
      },
      {
        id: "gc-2",
        route: "/historial",
        title: "Calendario e historial",
        description:
          "Revisa tus días completados, corridas, detalle serie por serie y exporta tu historial en PDF o Excel (.csv).",
      },
      {
        id: "gc-3",
        route: "/pizarras",
        title: "Pizarras tácticas asignadas",
        description:
          "Revisa las jugadas y carpetas que te asignó tu entrenador. Al girar tu teléfono a horizontal se ven a pantalla completa.",
      },
      {
        id: "gc-4",
        route: "/mensajes",
        title: "Chat con tu Coach",
        description:
          "Envía consultas, recibe indicaciones y abre enlaces compartidos directamente desde aquí.",
      },
      {
        id: "gc-5",
        route: "/progreso",
        title: "Progreso y Running",
        description:
          "Sigue tu evolución de cargas, récords personales (PR), peso corporal, evaluaciones y corridas registradas.",
      },
      {
        id: "gc-6",
        route: "/perfil",
        target: "profile-photo",
        title: "Tu perfil y tutoriales",
        description:
          "Sube tu foto, elige tu unidad (kg/lb), cambia entre modo claro/oscuro y repite las guías cuando lo necesites.",
      },
    ],
  },
  {
    id: "general_coach",
    title: "Tour general (Coach / Master)",
    subtitle:
      "Conoce toda la app: dashboard, agenda, tu entrenamiento personal, alumnos, biblioteca, plantillas, pizarras, guías y marca.",
    roles: ["coach", "master"],
    featured: true,
    steps: [
      {
        id: "gco-1",
        route: "/coach",
        title: "Dashboard operativo",
        description:
          "Resumen diario con sesiones de alumnos hoy, notificaciones, último feedback, corridas recientes, pendientes sincronizados y alertas de planificación.",
      },
      {
        id: "gco-2",
        route: "/coach/agenda",
        title: "Agenda del entrenador",
        description:
          "Visualiza tu mes o semana completa, asigna plantillas en bloque a uno o varios alumnos (o a tu propio entreno) y gestiona pendientes por día.",
      },
      {
        id: "gco-3",
        route: "/coach/mi-entreno",
        title: "Mi Entreno (tu rutina personal)",
        description:
          "Lleva tu propio calendario de entrenamientos, corridas, historial detallado y récords personales sin mezclarlo con las métricas de tus alumnos.",
      },
      {
        id: "gco-4",
        route: "/coach/alumnos",
        title: "Alumnos y ficha completa",
        description:
          "Crea accesos listos para WhatsApp, planifica semanas, registra evaluaciones físicas, revisa el historial serie por serie y exporta informes PDF o Excel.",
      },
      {
        id: "gco-5",
        route: "/coach/mensajes",
        title: "Mensajes con tus alumnos",
        description:
          "Centraliza todas las conversaciones en una sola bandeja con avisos de no leídos, fotos de perfil y enlaces directos.",
      },
      {
        id: "gco-6",
        route: "/coach/biblioteca",
        title: "Biblioteca de ejercicios",
        description:
          "Filtra en vista Tarjetas o Lista, agrega videos de YouTube con inicio/fin, define alternativas aprobadas y clona ejercicios globales.",
      },
      {
        id: "gco-7",
        route: "/coach/plantillas",
        title: "Plantillas reutilizables",
        description:
          "Arma Bloques, Rutinas (fuerza, corrida simple o por etapas, táctica) y Semanas completas listas para asignar en un clic.",
      },
      {
        id: "gco-8",
        route: "/coach/pizarras",
        title: "Pizarras tácticas",
        description:
          "Dibuja jugadas animadas por pasos, organízalas en carpetas, asígnalas a tus alumnos o abre una pizarra libre en cancha a pantalla completa.",
      },
      {
        id: "gco-9",
        route: "/coach/guias",
        title: "Guías y documentación",
        description:
          "Encuentra aquí el manual paso a paso, preguntas frecuentes y todos los tours interactivos por módulo cuando tengas una duda.",
      },
      {
        id: "gco-10",
        route: "/coach/perfil",
        title: "Perfil, marca y parámetros",
        description:
          "Configura tu nombre comercial, logo, color de acento, enlace corto de acceso para tus alumnos y tus parámetros personalizados.",
      },
    ],
  },
  {
    id: "running_client",
    title: "Cómo registrar tus corridas",
    subtitle: "Completa corridas asignadas o carga salidas extra y archivos .GPX.",
    roles: ["client"],
    steps: [
      {
        id: "rc-1",
        route: "/hoy",
        title: "1. Corridas asignadas por tu coach",
        description:
          "Si hoy tienes una corrida, ábrela desde aquí para ver tus etapas de ritmo y registrar distancia, tiempo, FC o importar un archivo .GPX.",
      },
      {
        id: "rc-2",
        route: "/progreso",
        target: "running-panel",
        title: "2. Corridas extra e historial",
        description:
          "Usa «Registrar corrida» para anotar cualquier salida adicional o importar datos desde tu reloj (Garmin, Apple Watch, Strava).",
      },
    ],
  },
  {
    id: "agenda_coach",
    title: "Agenda y Planificación Rápida",
    subtitle: "Planifica por día, asigna plantillas a varios alumnos y lleva tus pendientes.",
    roles: ["coach", "master"],
    steps: [
      {
        id: "agc-1",
        route: "/coach/agenda",
        title: "Calendario interactivo",
        description:
          "Alterna entre vista Mes y Semana, filtra por alumno o tipo de sesión y toca cualquier día para ver o asignar sesiones en línea.",
      },
      {
        id: "agc-2",
        route: "/coach/agenda",
        title: "Control de próxima semana",
        description:
          "El aviso superior te muestra qué alumnos aún no tienen rutinas asignadas para la semana siguiente para duplicar o cargar una plantilla en segundos.",
      },
    ],
  },
  {
    id: "self_training_coach",
    title: "Uso de Mi Entreno Personal",
    subtitle: "Planifica y registra tus propias sesiones sin afectar métricas de alumnos.",
    roles: ["coach", "master"],
    steps: [
      {
        id: "stc-1",
        route: "/coach/mi-entreno",
        title: "Tu semana personal",
        description:
          "Carga cualquiera de tus plantillas de rutina o semana en tu calendario personal y ejecútalas con el mismo modo entrenamiento de tus alumnos.",
      },
      {
        id: "stc-2",
        route: "/coach/mi-entreno",
        title: "Historial detallado y progreso",
        description:
          "Revisa cada sesión completada serie por serie, tus corridas registradas y tus récords personales (PR) por ejercicio.",
      },
    ],
  },
  {
    id: "running_coach",
    title: "Cómo planificar Corridas",
    subtitle: "Crea sesiones simples o por etapas de ritmo y asígnalas a cualquier alumno.",
    roles: ["coach", "master"],
    steps: [
      {
        id: "rco-1",
        route: "/coach/plantillas",
        title: "Crea una rutina de Corrida",
        description:
          "Toca «+ Rutina», elige la pestaña «Corrida» y define un objetivo simple o etapas con cambios de ritmo (calentamiento, pasadas, soltar).",
      },
      {
        id: "rco-2",
        route: "/coach/agenda",
        title: "Asigna al día del alumno",
        description:
          "Desde Agenda o la ficha del alumno, asigna la rutina de corrida. El alumno podrá completarla a mano o subiendo su archivo .GPX.",
      },
    ],
  },
  {
    id: "tactical_coach",
    title: "Uso de Pizarras Tácticas",
    subtitle: "Pizarra libre en cancha, jugadas animadas, carpetas y pantalla completa.",
    roles: ["coach", "master"],
    steps: [
      {
        id: "tc-1",
        route: "/coach/pizarras",
        title: "Pizarra libre o jugadas guardadas",
        description:
          "Abre una pizarra libre en cancha para dibujar al instante o crea jugadas paso a paso para guardarlas en carpetas y asignarlas a tus alumnos.",
      },
      {
        id: "tc-2",
        route: "/coach/pizarras",
        title: "Pantalla completa, PNG y Video",
        description:
          "Gira el teléfono a horizontal para ver la cancha a pantalla completa, descarga pasos en PNG o exporta la animación en video.",
      },
    ],
  },
  {
    id: "templates_coach",
    title: "Plantillas y Asignación Rápida",
    subtitle: "Bloques minimizables, rutinas y semanas listas para reutilizar.",
    roles: ["coach", "master"],
    steps: [
      {
        id: "tpl-1",
        route: "/coach/plantillas",
        title: "Bloques, Rutinas y Semanas",
        description:
          "Crea bloques reutilizables y súmalos a tus rutinas con el buscador. Los bloques se pueden minimizar y reordenar fácilmente.",
      },
      {
        id: "tpl-2",
        route: "/coach/plantillas",
        title: "Asigna en un clic",
        description:
          "Usa «Asignar» en cualquier rutina o semana para cargarla directo en el calendario del alumno.",
      },
    ],
  },
  {
    id: "messages_coach",
    title: "Mensajes y Notificaciones",
    subtitle: "Centraliza las consultas y avisos de tus alumnos.",
    roles: ["coach", "master"],
    steps: [
      {
        id: "msgc-1",
        route: "/coach/mensajes",
        title: "Bandeja unificada",
        description:
          "En PC ves la lista a la izquierda y el chat a la derecha. En móvil/PWA se abre a pantalla completa con avisos de mensajes sin leer.",
      },
    ],
  },
];
