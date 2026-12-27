"use client";

import type { PitchType, TacticalSport } from "@/types/tactical";

export function getSportSurfaceBg(sport: TacticalSport = "football"): string {
  switch (sport) {
    case "basketball":
      return "#28190f";
    case "futsal":
      return "#0e2034";
    case "rugby":
      return "#0d2217";
    case "hockey":
      return "#0a2429";
    case "football":
    default:
      return "#0f2419";
  }
}

export function SvgSportSurface({
  sport = "football",
  pitchType,
}: {
  sport?: TacticalSport;
  pitchType: PitchType;
}) {
  if (sport === "basketball") {
    return (
      <>
        {/* Warm high-contrast hardwood court */}
        <rect x={0} y={0} width={100} height={66} fill="#26170e" />
        <rect x={4} y={4} width={92} height={58} fill="#382314" />
        {[4, 12, 20, 28, 36, 44, 52].map((y) => (
          <rect
            key={y}
            x={4}
            y={y}
            width={92}
            height={4}
            fill="rgba(255,215,165,0.035)"
          />
        ))}

        {/* Painted keys */}
        {pitchType === "full" ? (
          <>
            <rect
              x={4}
              y={25}
              width={18}
              height={16}
              fill="rgba(15,23,42,0.34)"
            />
            <rect
              x={78}
              y={25}
              width={18}
              height={16}
              fill="rgba(15,23,42,0.34)"
            />
          </>
        ) : (
          <rect
            x={38}
            y={4}
            width={24}
            height={23}
            fill="rgba(15,23,42,0.34)"
          />
        )}

        <g stroke="rgba(255,248,235,0.44)" strokeWidth="0.45" fill="none">
          <rect x="4" y="4" width="92" height="58" rx="0.4" />
          {pitchType === "full" ? (
            <>
              <line x1="50" y1="4" x2="50" y2="62" />
              <circle cx="50" cy="33" r="6.5" />
              {/* Left side key & 3pt */}
              <rect x="4" y="25" width="18" height="16" />
              <circle cx="22" cy="33" r="6" />
              <path d="M 4 9 L 13 9 A 24.4 24.4 0 0 1 13 57 L 4 57" />
              <line x1="7" y1="29.5" x2="7" y2="36.5" strokeWidth="0.65" />
              <circle
                cx="8.6"
                cy="33"
                r="1.25"
                stroke="#F97316"
                strokeWidth="0.55"
              />
              {/* Right side key & 3pt */}
              <rect x="78" y="25" width="18" height="16" />
              <circle cx="78" cy="33" r="6" />
              <path d="M 96 9 L 87 9 A 24.4 24.4 0 0 0 87 57 L 96 57" />
              <line x1="93" y1="29.5" x2="93" y2="36.5" strokeWidth="0.65" />
              <circle
                cx="91.4"
                cy="33"
                r="1.25"
                stroke="#F97316"
                strokeWidth="0.55"
              />
            </>
          ) : (
            <>
              <rect x="38" y="4" width="24" height="23" />
              <circle cx="50" cy="27" r="9" />
              <path d="M 14 4 L 14 15 A 36.5 36.5 0 0 0 86 15 L 86 4" />
              <line x1="44" y1="7" x2="56" y2="7" strokeWidth="0.7" />
              <circle
                cx="50"
                cy="9"
                r="1.5"
                stroke="#F97316"
                strokeWidth="0.6"
              />
              <path d="M 40 62 A 10 10 0 0 1 60 62" />
            </>
          )}
        </g>
      </>
    );
  }

  if (sport === "rugby") {
    return (
      <>
        <rect x={0} y={0} width={100} height={66} fill="#0d2217" />
        {[0, 20, 40, 60, 80].map((x) => (
          <rect
            key={x}
            x={x}
            y={0}
            width={10}
            height={66}
            fill="rgba(255,255,255,0.024)"
          />
        ))}

        {/* In-goal shading */}
        {pitchType === "full" ? (
          <>
            <rect x={4} y={4} width={8} height={58} fill="rgba(0,0,0,0.18)" />
            <rect x={88} y={4} width={8} height={58} fill="rgba(0,0,0,0.18)" />
          </>
        ) : (
          <rect x={4} y={4} width={92} height={10} fill="rgba(0,0,0,0.18)" />
        )}

        <g stroke="rgba(255,255,255,0.36)" strokeWidth="0.45" fill="none">
          <rect x="4" y="4" width="92" height="58" rx="0.4" />
          {pitchType === "full" ? (
            <>
              {/* Try lines */}
              <line x1="12" y1="4" x2="12" y2="62" strokeWidth="0.55" />
              <line x1="88" y1="4" x2="88" y2="62" strokeWidth="0.55" />
              {/* 22m lines */}
              <line x1="29" y1="4" x2="29" y2="62" />
              <line x1="71" y1="4" x2="71" y2="62" />
              {/* 10m dashed lines */}
              <line
                x1="42"
                y1="4"
                x2="42"
                y2="62"
                strokeDasharray="1.8 1.4"
              />
              <line
                x1="58"
                y1="4"
                x2="58"
                y2="62"
                strokeDasharray="1.8 1.4"
              />
              {/* Halfway */}
              <line x1="50" y1="4" x2="50" y2="62" strokeWidth="0.55" />
              {/* 5m lateral dashed channels */}
              <line
                x1="12"
                y1="9"
                x2="88"
                y2="9"
                strokeDasharray="1.4 1.6"
                strokeOpacity="0.65"
              />
              <line
                x1="12"
                y1="57"
                x2="88"
                y2="57"
                strokeDasharray="1.4 1.6"
                strokeOpacity="0.65"
              />
              {/* H-Posts */}
              <g stroke="#FACC15" strokeWidth="0.65">
                <line x1="12" y1="29" x2="12" y2="37" />
                <line x1="9.8" y1="29" x2="12.5" y2="29" />
                <line x1="9.8" y1="37" x2="12.5" y2="37" />
                <line x1="88" y1="29" x2="88" y2="37" />
                <line x1="87.5" y1="29" x2="90.2" y2="29" />
                <line x1="87.5" y1="37" x2="90.2" y2="37" />
              </g>
            </>
          ) : (
            <>
              {/* Try line */}
              <line x1="4" y1="14" x2="96" y2="14" strokeWidth="0.55" />
              {/* 22m line */}
              <line x1="4" y1="34" x2="96" y2="34" />
              {/* 10m dashed line */}
              <line
                x1="4"
                y1="49"
                x2="96"
                y2="49"
                strokeDasharray="1.8 1.4"
              />
              {/* 5m lateral channels */}
              <line
                x1="10"
                y1="14"
                x2="10"
                y2="62"
                strokeDasharray="1.4 1.6"
                strokeOpacity="0.65"
              />
              <line
                x1="90"
                y1="14"
                x2="90"
                y2="62"
                strokeDasharray="1.4 1.6"
                strokeOpacity="0.65"
              />
              {/* H-Post */}
              <g stroke="#FACC15" strokeWidth="0.7">
                <line x1="44.5" y1="14" x2="55.5" y2="14" />
                <line x1="44.5" y1="11.2" x2="44.5" y2="14.5" />
                <line x1="55.5" y1="11.2" x2="55.5" y2="14.5" />
              </g>
            </>
          )}
        </g>
      </>
    );
  }

  if (sport === "futsal") {
    return (
      <>
        <rect x={0} y={0} width={100} height={66} fill="#0c1c2e" />
        <rect x={4} y={4} width={92} height={58} fill="#122b46" />
        <g stroke="rgba(255,255,255,0.4)" strokeWidth="0.45" fill="none">
          <rect x="4" y="4" width="92" height="58" rx="0.4" />
          {pitchType === "full" ? (
            <>
              <line x1="50" y1="4" x2="50" y2="62" />
              <circle cx="50" cy="33" r="6.8" />
              <circle cx="50" cy="33" r="0.55" fill="rgba(255,255,255,0.6)" />
              {/* 6m Areas */}
              <path
                d="M 4 20 A 13 13 0 0 1 4 46"
                fill="rgba(14,165,233,0.1)"
              />
              <path
                d="M 96 20 A 13 13 0 0 0 96 46"
                fill="rgba(14,165,233,0.1)"
              />
              {/* 9m Dashed Free-throw arcs */}
              <path
                d="M 4 15.5 A 17.5 17.5 0 0 1 4 50.5"
                strokeDasharray="1.5 1.3"
                strokeOpacity="0.6"
              />
              <path
                d="M 96 15.5 A 17.5 17.5 0 0 0 96 50.5"
                strokeDasharray="1.5 1.3"
                strokeOpacity="0.6"
              />
              {/* 6m & 10m spots + Goals */}
              <circle cx="17" cy="33" r="0.5" fill="rgba(255,255,255,0.65)" />
              <circle cx="24" cy="33" r="0.45" fill="rgba(255,255,255,0.5)" />
              <circle cx="83" cy="33" r="0.5" fill="rgba(255,255,255,0.65)" />
              <circle cx="76" cy="33" r="0.45" fill="rgba(255,255,255,0.5)" />
              <rect x="2.3" y="29" width="1.7" height="8" />
              <rect x="96" y="29" width="1.7" height="8" />
            </>
          ) : (
            <>
              <rect x="44" y="2.3" width="12" height="1.7" />
              <path
                d="M 31 4 A 19 19 0 0 0 69 4"
                fill="rgba(14,165,233,0.1)"
              />
              <path
                d="M 24 4 A 26 26 0 0 0 76 4"
                strokeDasharray="1.5 1.3"
                strokeOpacity="0.6"
              />
              <circle cx="50" cy="23" r="0.55" fill="rgba(255,255,255,0.65)" />
              <circle cx="50" cy="33" r="0.5" fill="rgba(255,255,255,0.5)" />
              <path d="M 41 62 A 9 9 0 0 1 59 62" />
            </>
          )}
        </g>
      </>
    );
  }

  if (sport === "hockey") {
    return (
      <>
        <rect x={0} y={0} width={100} height={66} fill="#0a2429" />
        <rect x={4} y={4} width={92} height={58} fill="#0f3556" />
        <g stroke="rgba(255,255,255,0.42)" strokeWidth="0.45" fill="none">
          <rect x="4" y="4" width="92" height="58" rx="0.4" />
          {pitchType === "full" ? (
            <>
              <line x1="50" y1="4" x2="50" y2="62" />
              {/* 23m lines */}
              <line x1="27" y1="4" x2="27" y2="62" />
              <line x1="73" y1="4" x2="73" y2="62" />
              {/* Shooting circles (D) */}
              <path d="M 4 17 A 16 16 0 0 1 4 49" />
              <path
                d="M 4 13 A 20 20 0 0 1 4 53"
                strokeDasharray="1.4 1.3"
                strokeOpacity="0.65"
              />
              <path d="M 96 17 A 16 16 0 0 0 96 49" />
              <path
                d="M 96 13 A 20 20 0 0 0 96 53"
                strokeDasharray="1.4 1.3"
                strokeOpacity="0.65"
              />
              <circle cx="11.5" cy="33" r="0.5" fill="rgba(255,255,255,0.7)" />
              <circle cx="88.5" cy="33" r="0.5" fill="rgba(255,255,255,0.7)" />
              <rect x="2.3" y="29.5" width="1.7" height="7" />
              <rect x="96" y="29.5" width="1.7" height="7" />
            </>
          ) : (
            <>
              <rect x="44.5" y="2.3" width="11" height="1.7" />
              <path d="M 26 4 A 24 24 0 0 0 74 4" />
              <path
                d="M 21 4 A 29 29 0 0 0 79 4"
                strokeDasharray="1.4 1.3"
                strokeOpacity="0.65"
              />
              <circle cx="50" cy="16.5" r="0.55" fill="rgba(255,255,255,0.7)" />
              <line x1="4" y1="40" x2="96" y2="40" />
            </>
          )}
        </g>
      </>
    );
  }

  // Default: Football
  return (
    <>
      {[0, 20, 40, 60, 80].map((x) => (
        <rect
          key={x}
          x={x}
          y={0}
          width={10}
          height={66}
          fill="rgba(255,255,255,0.025)"
        />
      ))}
      <g stroke="rgba(255,255,255,0.34)" strokeWidth="0.45" fill="none">
        <rect x="4" y="4" width="92" height="58" rx="0.5" />
        {pitchType === "full" ? (
          <>
            <line x1="50" y1="4" x2="50" y2="62" />
            <circle cx="50" cy="33" r="8.5" />
            <circle cx="50" cy="33" r="0.6" fill="rgba(255,255,255,0.5)" />
            <rect x="4" y="15" width="14" height="36" />
            <rect x="4" y="24" width="5.5" height="18" />
            <rect x="82" y="15" width="14" height="36" />
            <rect x="90.5" y="24" width="5.5" height="18" />
          </>
        ) : (
          <>
            <rect x="24" y="4" width="52" height="20" />
            <rect x="37" y="4" width="26" height="8" />
            <circle cx="50" cy="17.5" r="0.6" fill="rgba(255,255,255,0.5)" />
            <path d="M 41 24 A 9 9 0 0 0 59 24" />
            <path d="M 40 62 A 10 10 0 0 1 60 62" />
          </>
        )}
      </g>
    </>
  );
}

export function SvgSportBall({
  sport = "football",
}: {
  sport?: TacticalSport;
}) {
  if (sport === "basketball") {
    return (
      <g>
        <circle r="2.0" fill="#F97316" stroke="#09090B" strokeWidth="0.45" />
        <line
          x1="-1.9"
          y1="0"
          x2="1.9"
          y2="0"
          stroke="#09090B"
          strokeWidth="0.28"
        />
        <line
          x1="0"
          y1="-1.9"
          x2="0"
          y2="1.9"
          stroke="#09090B"
          strokeWidth="0.28"
        />
        <path
          d="M -1.3 -1.3 Q -0.4 0 -1.3 1.3"
          fill="none"
          stroke="#09090B"
          strokeWidth="0.28"
        />
        <path
          d="M 1.3 -1.3 Q 0.4 0 1.3 1.3"
          fill="none"
          stroke="#09090B"
          strokeWidth="0.28"
        />
      </g>
    );
  }

  if (sport === "rugby") {
    return (
      <g transform="rotate(-26)">
        <ellipse
          rx="2.35"
          ry="1.45"
          fill="#FAFAFA"
          stroke="#09090B"
          strokeWidth="0.45"
        />
        <path
          d="M -2.1 0 Q 0 -0.7 2.1 0"
          fill="none"
          stroke="#B45309"
          strokeWidth="0.32"
        />
        <path
          d="M -2.1 0 Q 0 0.7 2.1 0"
          fill="none"
          stroke="#B45309"
          strokeWidth="0.32"
        />
        <line
          x1="-0.75"
          y1="-0.3"
          x2="0.75"
          y2="-0.3"
          stroke="#09090B"
          strokeWidth="0.28"
        />
      </g>
    );
  }

  if (sport === "hockey") {
    return (
      <g>
        <circle r="1.55" fill="#FFFFFF" stroke="#09090B" strokeWidth="0.45" />
        <circle cx="-0.4" cy="-0.35" r="0.22" fill="#94A3B8" />
        <circle cx="0.45" cy="0.3" r="0.22" fill="#94A3B8" />
      </g>
    );
  }

  if (sport === "futsal") {
    return (
      <g>
        <circle r="1.85" fill="#FFFFFF" stroke="#09090B" strokeWidth="0.45" />
        <circle
          r="0.95"
          fill="none"
          stroke="#0284C7"
          strokeWidth="0.4"
          strokeDasharray="1.1 0.7"
        />
        <circle r="0.38" fill="#09090B" />
      </g>
    );
  }

  // Default Football
  return (
    <g>
      <circle r="1.9" fill="#FFFFFF" stroke="#09090B" strokeWidth="0.45" />
      <polygon
        points="0,-0.85 0.8,-0.25 0.5,0.68 -0.5,0.68 -0.8,-0.25"
        fill="#09090B"
      />
      <line
        x1="0"
        y1="-0.85"
        x2="0"
        y2="-1.8"
        stroke="#09090B"
        strokeWidth="0.25"
      />
      <line
        x1="0.8"
        y1="-0.25"
        x2="1.7"
        y2="-0.5"
        stroke="#09090B"
        strokeWidth="0.25"
      />
      <line
        x1="-0.8"
        y1="-0.25"
        x2="-1.7"
        y2="-0.5"
        stroke="#09090B"
        strokeWidth="0.25"
      />
    </g>
  );
}

export function drawCanvasSportSurface(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sport: TacticalSport = "football",
  pitchType: PitchType
) {
  const sx = width / 100;
  const sy = height / 66;
  const sr = Math.min(sx, sy);

  ctx.save();
  ctx.fillStyle = getSportSurfaceBg(sport);
  ctx.fillRect(0, 0, width, height);

  if (sport === "basketball") {
    ctx.fillStyle = "#382314";
    ctx.fillRect(4 * sx, 4 * sy, 92 * sx, 58 * sy);
    ctx.fillStyle = "rgba(255,215,165,0.035)";
    for (const y of [4, 12, 20, 28, 36, 44, 52]) {
      ctx.fillRect(4 * sx, y * sy, 92 * sx, 4 * sy);
    }

    ctx.fillStyle = "rgba(15,23,42,0.34)";
    if (pitchType === "full") {
      ctx.fillRect(4 * sx, 25 * sy, 18 * sx, 16 * sy);
      ctx.fillRect(78 * sx, 25 * sy, 18 * sx, 16 * sy);
    } else {
      ctx.fillRect(38 * sx, 4 * sy, 24 * sx, 23 * sy);
    }

    ctx.strokeStyle = "rgba(255,248,235,0.44)";
    ctx.lineWidth = 0.45 * sr;
    ctx.strokeRect(4 * sx, 4 * sy, 92 * sx, 58 * sy);

    if (pitchType === "full") {
      ctx.beginPath();
      ctx.moveTo(50 * sx, 4 * sy);
      ctx.lineTo(50 * sx, 62 * sy);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(50 * sx, 33 * sy, 6.5 * sr, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeRect(4 * sx, 25 * sy, 18 * sx, 16 * sy);
      ctx.beginPath();
      ctx.arc(22 * sx, 33 * sy, 6 * sr, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeRect(78 * sx, 25 * sy, 18 * sx, 16 * sy);
      ctx.beginPath();
      ctx.arc(78 * sx, 33 * sy, 6 * sr, 0, Math.PI * 2);
      ctx.stroke();

      // Left 3pt
      const aL = Math.atan2(24, 13 - 8.6);
      ctx.beginPath();
      ctx.moveTo(4 * sx, 9 * sy);
      ctx.lineTo(13 * sx, 9 * sy);
      ctx.arc(8.6 * sx, 33 * sy, 24.4 * sr, -aL, aL);
      ctx.lineTo(4 * sx, 57 * sy);
      ctx.stroke();

      // Right 3pt
      ctx.beginPath();
      ctx.moveTo(96 * sx, 9 * sy);
      ctx.lineTo(87 * sx, 9 * sy);
      ctx.arc(91.4 * sx, 33 * sy, 24.4 * sr, Math.PI + aL, Math.PI - aL, true);
      ctx.lineTo(96 * sx, 57 * sy);
      ctx.stroke();

      // Rims
      ctx.strokeStyle = "#F97316";
      ctx.lineWidth = 0.55 * sr;
      ctx.beginPath();
      ctx.arc(8.6 * sx, 33 * sy, 1.25 * sr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(91.4 * sx, 33 * sy, 1.25 * sr, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeRect(38 * sx, 4 * sy, 24 * sx, 23 * sy);
      ctx.beginPath();
      ctx.arc(50 * sx, 27 * sy, 9 * sr, 0, Math.PI * 2);
      ctx.stroke();

      const aH = Math.atan2(6, 36);
      ctx.beginPath();
      ctx.moveTo(14 * sx, 4 * sy);
      ctx.lineTo(14 * sx, 15 * sy);
      ctx.arc(50 * sx, 9 * sy, 36.5 * sr, Math.PI - aH, aH, true);
      ctx.lineTo(86 * sx, 4 * sy);
      ctx.stroke();

      ctx.strokeStyle = "#F97316";
      ctx.lineWidth = 0.6 * sr;
      ctx.beginPath();
      ctx.arc(50 * sx, 9 * sy, 1.5 * sr, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (sport === "rugby") {
    ctx.fillStyle = "rgba(255,255,255,0.024)";
    for (const x of [0, 20, 40, 60, 80]) {
      ctx.fillRect(x * sx, 0, 10 * sx, height);
    }
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    if (pitchType === "full") {
      ctx.fillRect(4 * sx, 4 * sy, 8 * sx, 58 * sy);
      ctx.fillRect(88 * sx, 4 * sy, 8 * sx, 58 * sy);
    } else {
      ctx.fillRect(4 * sx, 4 * sy, 92 * sx, 10 * sy);
    }

    ctx.strokeStyle = "rgba(255,255,255,0.36)";
    ctx.lineWidth = 0.45 * sr;
    ctx.strokeRect(4 * sx, 4 * sy, 92 * sx, 58 * sy);

    if (pitchType === "full") {
      for (const x of [12, 29, 50, 71, 88]) {
        ctx.beginPath();
        ctx.moveTo(x * sx, 4 * sy);
        ctx.lineTo(x * sx, 62 * sy);
        ctx.stroke();
      }
      ctx.setLineDash([1.8 * sr, 1.4 * sr]);
      for (const x of [42, 58]) {
        ctx.beginPath();
        ctx.moveTo(x * sx, 4 * sy);
        ctx.lineTo(x * sx, 62 * sy);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.strokeStyle = "#FACC15";
      ctx.lineWidth = 0.65 * sr;
      ctx.beginPath();
      ctx.moveTo(12 * sx, 29 * sy);
      ctx.lineTo(12 * sx, 37 * sy);
      ctx.moveTo(88 * sx, 29 * sy);
      ctx.lineTo(88 * sx, 37 * sy);
      ctx.stroke();
    } else {
      for (const y of [14, 34]) {
        ctx.beginPath();
        ctx.moveTo(4 * sx, y * sy);
        ctx.lineTo(96 * sx, y * sy);
        ctx.stroke();
      }
      ctx.setLineDash([1.8 * sr, 1.4 * sr]);
      ctx.beginPath();
      ctx.moveTo(4 * sx, 49 * sy);
      ctx.lineTo(96 * sx, 49 * sy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "#FACC15";
      ctx.lineWidth = 0.7 * sr;
      ctx.beginPath();
      ctx.moveTo(44.5 * sx, 14 * sy);
      ctx.lineTo(55.5 * sx, 14 * sy);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (sport === "futsal" || sport === "hockey") {
    ctx.fillStyle = sport === "futsal" ? "#122b46" : "#0f3556";
    ctx.fillRect(4 * sx, 4 * sy, 92 * sx, 58 * sy);
    ctx.strokeStyle = "rgba(255,255,255,0.42)";
    ctx.lineWidth = 0.45 * sr;
    ctx.strokeRect(4 * sx, 4 * sy, 92 * sx, 58 * sy);

    if (pitchType === "full") {
      ctx.beginPath();
      ctx.moveTo(50 * sx, 4 * sy);
      ctx.lineTo(50 * sx, 62 * sy);
      ctx.stroke();

      if (sport === "hockey") {
        for (const x of [27, 73]) {
          ctx.beginPath();
          ctx.moveTo(x * sx, 4 * sy);
          ctx.lineTo(x * sx, 62 * sy);
          ctx.stroke();
        }
      } else {
        ctx.beginPath();
        ctx.arc(50 * sx, 33 * sy, 6.8 * sr, 0, Math.PI * 2);
        ctx.stroke();
      }

      const dRad = (sport === "hockey" ? 16 : 13) * sr;
      ctx.beginPath();
      ctx.arc(4 * sx, 33 * sy, dRad, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(96 * sx, 33 * sy, dRad, Math.PI / 2, -Math.PI / 2);
      ctx.stroke();
    } else {
      const dRad = (sport === "hockey" ? 24 : 19) * sr;
      ctx.beginPath();
      ctx.arc(50 * sx, 4 * sy, dRad, 0, Math.PI);
      ctx.stroke();
      if (sport === "hockey") {
        ctx.beginPath();
        ctx.moveTo(4 * sx, 40 * sy);
        ctx.lineTo(96 * sx, 40 * sy);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  // Default Football
  ctx.fillStyle = "rgba(255,255,255,0.025)";
  for (const x of [0, 20, 40, 60, 80]) {
    ctx.fillRect(x * sx, 0, 10 * sx, height);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.34)";
  ctx.lineWidth = 0.45 * sr;
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.strokeRect(4 * sx, 4 * sy, 92 * sx, 58 * sy);

  if (pitchType === "full") {
    ctx.beginPath();
    ctx.moveTo(50 * sx, 4 * sy);
    ctx.lineTo(50 * sx, 62 * sy);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(50 * sx, 33 * sy, 8.5 * sx, 8.5 * sy, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(50 * sx, 33 * sy, 0.6 * sr, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeRect(4 * sx, 15 * sy, 14 * sx, 36 * sy);
    ctx.strokeRect(4 * sx, 24 * sy, 5.5 * sx, 18 * sy);
    ctx.strokeRect(82 * sx, 15 * sy, 14 * sx, 36 * sy);
    ctx.strokeRect(90.5 * sx, 24 * sy, 5.5 * sx, 18 * sy);
  } else {
    ctx.strokeRect(24 * sx, 4 * sy, 52 * sx, 20 * sy);
    ctx.strokeRect(37 * sx, 4 * sy, 26 * sx, 8 * sy);
    ctx.beginPath();
    ctx.arc(50 * sx, 17.5 * sy, 0.6 * sr, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(50 * sx, 24 * sy, 9 * sx, 9 * sy, 0, 0, Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(50 * sx, 62 * sy, 10 * sx, 10 * sy, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawCanvasSportBall(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  sr: number,
  sport: TacticalSport = "football"
) {
  ctx.save();
  if (sport === "basketball") {
    ctx.beginPath();
    ctx.arc(px, py, 2.0 * sr, 0, Math.PI * 2);
    ctx.fillStyle = "#F97316";
    ctx.fill();
    ctx.lineWidth = 0.45 * sr;
    ctx.strokeStyle = "#09090B";
    ctx.stroke();
    ctx.lineWidth = 0.28 * sr;
    ctx.beginPath();
    ctx.moveTo(px - 1.9 * sr, py);
    ctx.lineTo(px + 1.9 * sr, py);
    ctx.moveTo(px, py - 1.9 * sr);
    ctx.lineTo(px, py + 1.9 * sr);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (sport === "rugby") {
    ctx.translate(px, py);
    ctx.rotate((-26 * Math.PI) / 180);
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.35 * sr, 1.45 * sr, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#FAFAFA";
    ctx.fill();
    ctx.lineWidth = 0.45 * sr;
    ctx.strokeStyle = "#09090B";
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (sport === "hockey") {
    ctx.beginPath();
    ctx.arc(px, py, 1.55 * sr, 0, Math.PI * 2);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.lineWidth = 0.45 * sr;
    ctx.strokeStyle = "#09090B";
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.arc(px, py, 1.85 * sr, 0, Math.PI * 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 0.45 * sr;
  ctx.strokeStyle = "#09090B";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px, py, 0.7 * sr, 0, Math.PI * 2);
  ctx.fillStyle = sport === "futsal" ? "#0284C7" : "#09090B";
  ctx.fill();
  ctx.restore();
}
