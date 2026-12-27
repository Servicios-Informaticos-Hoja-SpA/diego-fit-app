import {
  buildNextStepFromArrows,
  reconcileStepArrows,
  type TacticalBoardDoc,
  type TacticalSport,
  type TacticalStep,
} from "@/types/tactical";

type SampleBoardTemplate = Omit<
  TacticalBoardDoc,
  "id" | "coachId" | "createdAt" | "updatedAt"
>;

function makeFootballSample(): SampleBoardTemplate {
  const step1 = reconcileStepArrows({
    id: "sample_fb_1",
    title: "Paso 1 · Pared en el eje",
    coachNote:
      "El 10 inicia con balón, combina con el 9 y pica al espacio a espaldas del central mientras el 7 abre por banda.",
    pieces: [
      { id: "fb_a10", type: "team_a", label: "10", x: 34, y: 58 },
      { id: "fb_a9", type: "team_a", label: "9", x: 52, y: 44 },
      { id: "fb_a7", type: "team_a", label: "7", x: 60, y: 74 },
      { id: "fb_b4", type: "team_b", label: "4", x: 58, y: 34 },
      { id: "fb_b2", type: "team_b", label: "2", x: 74, y: 60 },
      { id: "fb_gk", type: "gk", label: "1", x: 92, y: 50 },
      { id: "fb_ball", type: "ball", x: 36.4, y: 56.5 },
    ],
    arrows: [
      {
        id: "fb_s1_a1",
        kind: "pass",
        from: { x: 36.4, y: 56.5 },
        to: { x: 52, y: 44 },
        sourcePieceId: "fb_a10",
      },
      {
        id: "fb_s1_a2",
        kind: "run",
        from: { x: 34, y: 58 },
        to: { x: 56, y: 30 },
        sourcePieceId: "fb_a10",
      },
      {
        id: "fb_s1_a3",
        kind: "run",
        from: { x: 60, y: 74 },
        to: { x: 74, y: 66 },
        sourcePieceId: "fb_a7",
      },
      {
        id: "fb_s1_a4",
        kind: "run",
        from: { x: 58, y: 34 },
        to: { x: 54, y: 44 },
        sourcePieceId: "fb_b4",
      },
    ],
    freehandPaths: [],
    labels: [{ id: "fb_l1", text: "Pared", x: 46, y: 48 }],
  });

  const step2Base = buildNextStepFromArrows(step1, 2);
  const step2 = reconcileStepArrows({
    ...step2Base,
    id: "sample_fb_2",
    title: "Paso 2 · Descarga y ruptura",
    coachNote:
      "El 9 devuelve al espacio para el 10, que conduce hacia línea de fondo mientras el 9 y el 7 atacan el área.",
    arrows: [
      {
        id: "fb_s2_a1",
        kind: "pass",
        from: { x: 52, y: 44 },
        to: { x: 56, y: 30 },
        sourcePieceId: "fb_a9",
      },
      {
        id: "fb_s2_a2",
        kind: "dribble",
        from: { x: 56, y: 30 },
        to: { x: 76, y: 34 },
        sourcePieceId: "fb_a10",
      },
      {
        id: "fb_s2_a3",
        kind: "run",
        from: { x: 52, y: 44 },
        to: { x: 78, y: 46 },
        sourcePieceId: "fb_a9",
      },
      {
        id: "fb_s2_a4",
        kind: "run",
        from: { x: 74, y: 66 },
        to: { x: 80, y: 60 },
        sourcePieceId: "fb_a7",
      },
    ],
  });

  const step3Base = buildNextStepFromArrows(step2, 3);
  const step3 = reconcileStepArrows({
    ...step3Base,
    id: "sample_fb_3",
    title: "Paso 3 · Centro atrás y definición",
    coachNote:
      "El 10 mete el pase atrás al punto penal y el 7 define de primera al segundo palo.",
    arrows: [
      {
        id: "fb_s3_a1",
        kind: "pass",
        from: { x: 76, y: 34 },
        to: { x: 80, y: 60 },
        sourcePieceId: "fb_a10",
      },
      {
        id: "fb_s3_a2",
        kind: "shot",
        from: { x: 80, y: 60 },
        to: { x: 94, y: 46 },
        sourcePieceId: "fb_a7",
      },
    ],
  });

  return {
    sport: "football",
    title: "Pared y definición al segundo palo",
    description:
      "Combinación rápida entre 10 y 9 con descarga al espacio y llegada del 7.",
    pitchType: "full",
    durationPerStepMs: 1600,
    steps: [step1, step2, step3],
  };
}

function makeFutsalSample(): SampleBoardTemplate {
  const step1 = reconcileStepArrows({
    id: "sample_fs_1",
    title: "Paso 1 · Pase al ala y corte",
    coachNote:
      "El cierre toca al ala y corta en diagonal arrastrando marca mientras el ala opuesto ocupa el eje.",
    pieces: [
      { id: "fs_gk", type: "gk", label: "1", x: 10, y: 50 },
      { id: "fs_a2", type: "team_a", label: "2", x: 34, y: 50 },
      { id: "fs_a3", type: "team_a", label: "3", x: 54, y: 24 },
      { id: "fs_a4", type: "team_a", label: "4", x: 54, y: 76 },
      { id: "fs_a5", type: "team_a", label: "5", x: 76, y: 50 },
      { id: "fs_b2", type: "team_b", label: "2", x: 64, y: 34 },
      { id: "fs_b3", type: "team_b", label: "3", x: 70, y: 60 },
      { id: "fs_ball", type: "ball", x: 36.4, y: 50 },
    ],
    arrows: [
      {
        id: "fs_s1_a1",
        kind: "pass",
        from: { x: 36.4, y: 50 },
        to: { x: 54, y: 24 },
        sourcePieceId: "fs_a2",
      },
      {
        id: "fs_s1_a2",
        kind: "run",
        from: { x: 34, y: 50 },
        to: { x: 62, y: 68 },
        sourcePieceId: "fs_a2",
      },
      {
        id: "fs_s1_a3",
        kind: "run",
        from: { x: 54, y: 76 },
        to: { x: 42, y: 50 },
        sourcePieceId: "fs_a4",
      },
      {
        id: "fs_s1_a4",
        kind: "dribble",
        from: { x: 54, y: 24 },
        to: { x: 68, y: 30 },
        sourcePieceId: "fs_a3",
      },
    ],
    freehandPaths: [],
    labels: [{ id: "fs_l1", text: "Rotación", x: 42, y: 66 }],
  });

  const step2Base = buildNextStepFromArrows(step1, 2);
  const step2 = reconcileStepArrows({
    ...step2Base,
    id: "sample_fs_2",
    title: "Paso 2 · Descarga de pívot y tiro",
    coachNote:
      "El ala filtra al pívot, que descarga de primera para la llegada del cierre al segundo palo.",
    arrows: [
      {
        id: "fs_s2_a1",
        kind: "pass",
        from: { x: 68, y: 30 },
        to: { x: 76, y: 50 },
        sourcePieceId: "fs_a3",
      },
      {
        id: "fs_s2_a2",
        kind: "run",
        from: { x: 62, y: 68 },
        to: { x: 76, y: 66 },
        sourcePieceId: "fs_a2",
      },
      {
        id: "fs_s2_a3",
        kind: "pass",
        from: { x: 76, y: 50 },
        to: { x: 76, y: 66 },
        sourcePieceId: "fs_a5",
      },
      {
        id: "fs_s2_a4",
        kind: "shot",
        from: { x: 76, y: 66 },
        to: { x: 95, y: 48 },
        sourcePieceId: "fs_a2",
      },
    ],
  });

  return {
    sport: "futsal",
    title: "Rotación de 3 y descarga al pívot",
    description:
      "Movimiento base de futsal/handball con corte y finalización de segunda línea.",
    pitchType: "full",
    durationPerStepMs: 1600,
    steps: [step1, step2],
  };
}

function makeBasketballSample(): SampleBoardTemplate {
  const step1 = reconcileStepArrows({
    id: "sample_bk_1",
    title: "Paso 1 · Cortina y salida en drible",
    coachNote:
      "El pívot 5 sube a bloquear al defensor del base 1. El 1 sale en drible rodeando la cortina hacia el codo.",
    pieces: [
      { id: "bk_a1", type: "team_a", label: "1", x: 50, y: 66 },
      { id: "bk_a2", type: "team_a", label: "2", x: 20, y: 34 },
      { id: "bk_a5", type: "team_a", label: "5", x: 66, y: 44 },
      { id: "bk_b1", type: "team_b", label: "1", x: 50, y: 54 },
      { id: "bk_b5", type: "team_b", label: "5", x: 68, y: 32 },
      { id: "bk_ball", type: "ball", x: 52.5, y: 65 },
    ],
    arrows: [
      {
        id: "bk_s1_a1",
        kind: "run",
        variant: "screen",
        from: { x: 66, y: 44 },
        to: { x: 56, y: 56 },
        sourcePieceId: "bk_a5",
      },
      {
        id: "bk_s1_a2",
        kind: "dribble",
        from: { x: 50, y: 66 },
        to: { x: 38, y: 44 },
        sourcePieceId: "bk_a1",
      },
      {
        id: "bk_s1_a3",
        kind: "run",
        from: { x: 20, y: 34 },
        to: { x: 16, y: 20 },
        sourcePieceId: "bk_a2",
      },
    ],
    freehandPaths: [],
    labels: [{ id: "bk_l1", text: "Pick & Roll", x: 56, y: 64 }],
  });

  const step2Base = buildNextStepFromArrows(step1, 2);
  const step2 = reconcileStepArrows({
    ...step2Base,
    id: "sample_bk_2",
    title: "Paso 2 · Continuación (Roll) y definición",
    coachNote:
      "El 5 gira hacia la pintura tras la cortina, recibe el pase interior y finaliza cerca del aro.",
    arrows: [
      {
        id: "bk_s2_a1",
        kind: "run",
        from: { x: 56, y: 56 },
        to: { x: 52, y: 26 },
        sourcePieceId: "bk_a5",
      },
      {
        id: "bk_s2_a2",
        kind: "pass",
        from: { x: 38, y: 44 },
        to: { x: 52, y: 26 },
        sourcePieceId: "bk_a1",
      },
      {
        id: "bk_s2_a3",
        kind: "shot",
        from: { x: 52, y: 26 },
        to: { x: 50, y: 14 },
        sourcePieceId: "bk_a5",
      },
    ],
  });

  return {
    sport: "basketball",
    title: "Pick & Roll central",
    description:
      "Bloqueo directo del pívot 5 al base 1 con continuación al aro y tiro corto.",
    pitchType: "half",
    durationPerStepMs: 1600,
    steps: [step1, step2],
  };
}

function makeRugbySample(): SampleBoardTemplate {
  const step1 = reconcileStepArrows({
    id: "sample_rg_1",
    title: "Paso 1 · Salida y fijación",
    coachNote:
      "El 9 saca la guinda al 10, que ataca la línea en carry fijando a la defensa mientras el wing 14 pica al fondo.",
    pieces: [
      { id: "rg_a9", type: "team_a", label: "9", x: 30, y: 72 },
      { id: "rg_a10", type: "team_a", label: "10", x: 44, y: 66 },
      { id: "rg_a12", type: "team_a", label: "12", x: 60, y: 62 },
      { id: "rg_a14", type: "team_a", label: "14", x: 84, y: 58 },
      { id: "rg_b10", type: "team_b", label: "10", x: 48, y: 38 },
      { id: "rg_b12", type: "team_b", label: "12", x: 64, y: 38 },
      { id: "rg_ball", type: "ball", x: 32.2, y: 71 },
    ],
    arrows: [
      {
        id: "rg_s1_a1",
        kind: "pass",
        from: { x: 32.2, y: 71 },
        to: { x: 44, y: 66 },
        sourcePieceId: "rg_a9",
      },
      {
        id: "rg_s1_a2",
        kind: "dribble",
        from: { x: 44, y: 66 },
        to: { x: 48, y: 50 },
        sourcePieceId: "rg_a10",
      },
      {
        id: "rg_s1_a3",
        kind: "run",
        from: { x: 60, y: 62 },
        to: { x: 60, y: 46 },
        sourcePieceId: "rg_a12",
      },
      {
        id: "rg_s1_a4",
        kind: "run",
        from: { x: 84, y: 58 },
        to: { x: 84, y: 26 },
        sourcePieceId: "rg_a14",
      },
    ],
    freehandPaths: [],
    labels: [{ id: "rg_l1", text: "Ruck", x: 26, y: 78 }],
  });

  const step2Base = buildNextStepFromArrows(step1, 2);
  const step2 = reconcileStepArrows({
    ...step2Base,
    id: "sample_rg_2",
    title: "Paso 2 · Kick cruzado al espacio",
    coachNote:
      "Al subir la defensa sobre el 10 y el 12, el apertura mete un kick aéreo cruzado para la llegada del wing 14 al in-goal.",
    arrows: [
      {
        id: "rg_s2_a1",
        kind: "pass",
        variant: "kick",
        from: { x: 48, y: 50 },
        to: { x: 84, y: 26 },
        sourcePieceId: "rg_a10",
      },
      {
        id: "rg_s2_a2",
        kind: "dribble",
        from: { x: 84, y: 26 },
        to: { x: 84, y: 12 },
        sourcePieceId: "rg_a14",
      },
    ],
  });

  return {
    sport: "rugby",
    title: "Salida de ruck + kick cruzado",
    description:
      "Ataque frontal del 10 para fijar marcas y patada táctica al espacio exterior del 14.",
    pitchType: "half",
    durationPerStepMs: 1700,
    steps: [step1, step2],
  };
}

function makeHockeySample(): SampleBoardTemplate {
  const step1 = reconcileStepArrows({
    id: "sample_hk_1",
    title: "Paso 1 · Apertura y desborde",
    coachNote:
      "Push rápido a banda derecha para ganar línea de fondo mientras el delantero 9 busca el punto penal dentro del círculo.",
    pieces: [
      { id: "hk_a5", type: "team_a", label: "5", x: 52, y: 74 },
      { id: "hk_a11", type: "team_a", label: "11", x: 76, y: 56 },
      { id: "hk_a9", type: "team_a", label: "9", x: 46, y: 46 },
      { id: "hk_b4", type: "team_b", label: "4", x: 56, y: 30 },
      { id: "hk_gk", type: "gk", label: "1", x: 50, y: 8 },
      { id: "hk_ball", type: "ball", x: 54.4, y: 73 },
    ],
    arrows: [
      {
        id: "hk_s1_a1",
        kind: "pass",
        from: { x: 54.4, y: 73 },
        to: { x: 76, y: 56 },
        sourcePieceId: "hk_a5",
      },
      {
        id: "hk_s1_a2",
        kind: "dribble",
        from: { x: 76, y: 56 },
        to: { x: 80, y: 24 },
        sourcePieceId: "hk_a11",
      },
      {
        id: "hk_s1_a3",
        kind: "run",
        from: { x: 46, y: 46 },
        to: { x: 52, y: 26 },
        sourcePieceId: "hk_a9",
      },
    ],
    freehandPaths: [],
    labels: [{ id: "hk_l1", text: "Círculo", x: 50, y: 38 }],
  });

  const step2Base = buildNextStepFromArrows(step1, 2);
  const step2 = reconcileStepArrows({
    ...step2Base,
    id: "sample_hk_2",
    title: "Paso 2 · Pase atrás y remate",
    coachNote:
      "El extremo mete pase atrás al punto penal y el 9 define antes de que salga el arquero.",
    arrows: [
      {
        id: "hk_s2_a1",
        kind: "pass",
        from: { x: 80, y: 24 },
        to: { x: 52, y: 26 },
        sourcePieceId: "hk_a11",
      },
      {
        id: "hk_s2_a2",
        kind: "shot",
        from: { x: 52, y: 26 },
        to: { x: 50, y: 5 },
        sourcePieceId: "hk_a9",
      },
    ],
  });

  return {
    sport: "hockey",
    title: "Desborde y pase al punto penal",
    description:
      "Secuencia clásica de entrada al círculo por derecha y definición de primera.",
    pitchType: "half",
    durationPerStepMs: 1600,
    steps: [step1, step2],
  };
}

export function getSampleTacticalBoards(
  filterSport?: TacticalSport | "all"
): SampleBoardTemplate[] {
  const all: SampleBoardTemplate[] = [
    makeFootballSample(),
    makeFutsalSample(),
    makeBasketballSample(),
    makeRugbySample(),
    makeHockeySample(),
  ];
  if (!filterSport || filterSport === "all") return all;
  return all.filter((b) => b.sport === filterSport);
}

export type { TacticalStep };
