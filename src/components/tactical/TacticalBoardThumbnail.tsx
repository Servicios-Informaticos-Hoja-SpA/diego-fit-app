"use client";

import { Play } from "lucide-react";
import {
  SvgSportBall,
  SvgSportSurface,
  getSportSurfaceBg,
} from "@/components/tactical/TacticalSportSurfaces";
import type { TacticalBoardDoc } from "@/types/tactical";

interface TacticalBoardThumbnailProps {
  board: TacticalBoardDoc;
  onClick?: () => void;
  className?: string;
}

export function TacticalBoardThumbnail({
  board,
  onClick,
  className = "",
}: TacticalBoardThumbnailProps) {
  const sport = board.sport ?? "football";
  const firstStep = board.steps[0];
  const arrows = firstStep?.arrows ?? [];
  const pieces = firstStep?.pieces ?? [];
  const freehand = firstStep?.freehandPaths ?? [];

  const inner = (
    <div
      className={`relative aspect-[100/66] w-full overflow-hidden rounded-xl border border-border/80 group ${className}`}
      style={{ backgroundColor: getSportSurfaceBg(sport) }}
    >
      <svg
        viewBox="0 0 100 66"
        className="h-full w-full block transition-transform duration-200 group-hover:scale-[1.02]"
      >
        <SvgSportSurface sport={sport} pitchType={board.pitchType} />

        {freehand.map((fp) => {
          if (!fp.points || fp.points.length < 2) return null;
          const d = fp.points
            .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y * 0.66}`)
            .join(" ");
          return (
            <path
              key={fp.id}
              d={d}
              fill="none"
              stroke={fp.color || "#FAFAFA"}
              strokeWidth={fp.width ?? 0.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={fp.dashed ? "2.1 1.4" : undefined}
              strokeOpacity="0.88"
            />
          );
        })}

        {arrows.map((arr) => {
          const x1 = arr.from.x;
          const y1 = arr.from.y * 0.66;
          const x2 = arr.to.x;
          const y2 = arr.to.y * 0.66;
          const stroke =
            arr.kind === "shot"
              ? "#EF4444"
              : arr.variant === "kick"
              ? "#FACC15"
              : arr.kind === "pass" || arr.kind === "dribble"
              ? "var(--brand-accent)"
              : "#FAFAFA";
          const d =
            arr.variant === "kick"
              ? `M ${x1} ${y1} Q ${(x1 + x2) / 2} ${
                  (y1 + y2) / 2 - Math.min(10, Math.hypot(x2 - x1, y2 - y1) * 0.24)
                } ${x2} ${y2}`
              : `M ${x1} ${y1} L ${x2} ${y2}`;
          return (
            <path
              key={arr.id}
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={arr.kind === "shot" ? "1.15" : "0.85"}
              strokeDasharray={
                arr.kind === "run" && arr.variant !== "screen"
                  ? "1.9 1.2"
                  : arr.kind === "pass"
                  ? "2.8 1.2"
                  : undefined
              }
              strokeLinecap="round"
            />
          );
        })}

        {pieces.map((p) => {
          const py = p.y * 0.66;
          if (p.type === "team_a") {
            return (
              <g key={p.id} transform={`translate(${p.x}, ${py})`}>
                <circle
                  r="2.6"
                  fill="var(--brand-accent)"
                  stroke="#09090B"
                  strokeWidth="0.45"
                />
                {p.label && (
                  <text
                    y="0.9"
                    textAnchor="middle"
                    fill="var(--brand-accent-fg)"
                    fontSize="2.2"
                    fontWeight="800"
                  >
                    {p.label}
                  </text>
                )}
              </g>
            );
          }
          if (p.type === "team_b") {
            return (
              <g key={p.id} transform={`translate(${p.x}, ${py})`}>
                <circle
                  r="2.6"
                  fill="var(--brand-complementary)"
                  stroke="#09090B"
                  strokeWidth="0.45"
                />
                {p.label && (
                  <text
                    y="0.9"
                    textAnchor="middle"
                    fill="#FAFAFA"
                    fontSize="2.2"
                    fontWeight="800"
                  >
                    {p.label}
                  </text>
                )}
              </g>
            );
          }
          if (p.type === "gk") {
            return (
              <g key={p.id} transform={`translate(${p.x}, ${py})`}>
                <rect
                  x="-2.4"
                  y="-2.4"
                  width="4.8"
                  height="4.8"
                  rx="1"
                  fill="#E4E4E7"
                  stroke="#09090B"
                  strokeWidth="0.45"
                />
                <text
                  y="0.9"
                  textAnchor="middle"
                  fill="#09090B"
                  fontSize="2.1"
                  fontWeight="800"
                >
                  {p.label || "1"}
                </text>
              </g>
            );
          }
          if (p.type === "ball") {
            return (
              <g key={p.id} transform={`translate(${p.x}, ${py})`}>
                <SvgSportBall sport={sport} />
              </g>
            );
          }
          return null;
        })}
      </svg>

      {/* Subtle hover play badge */}
      {onClick && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/35 transition-colors">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-accent text-brand-accent-fg opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100 transition-all shadow-lg">
            <Play className="h-4 w-4 fill-current ml-0.5" />
          </span>
        </div>
      )}

      {/* Compact step count pill */}
      <span className="absolute bottom-2 right-2 rounded-full bg-zinc-950/80 border border-white/15 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs tabular-metrics">
        {board.steps.length} paso{board.steps.length === 1 ? "" : "s"}
      </span>
    </div>
  );

  if (!onClick) return inner;

  return (
    <button
      type="button"
      onClick={onClick}
      className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent rounded-xl"
      aria-label={`Abrir pizarra ${board.title}`}
    >
      {inner}
    </button>
  );
}
