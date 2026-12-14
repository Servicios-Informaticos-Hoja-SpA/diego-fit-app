"use client";

interface DataPoint {
  label: string;
  value: number;
}

interface SimpleLineChartProps {
  data: DataPoint[];
  unit?: string;
  emptyLabel?: string;
}

export function SimpleLineChart({
  data,
  unit = "",
  emptyLabel = "Sin suficientes datos para graficar.",
}: SimpleLineChartProps) {
  if (data.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }

  const width = 460;
  const height = 160;
  const padX = 28;
  const padY = 20;

  const values = data.map((d) => d.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal || 1;

  const coords = data.map((pt, idx) => {
    const x =
      data.length === 1
        ? width / 2
        : padX + (idx / (data.length - 1)) * (width - padX * 2);
    const y =
      height - padY - ((pt.value - minVal) / range) * (height - padY * 2);
    return { ...pt, x, y };
  });

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(" ");

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Gráfico de evolución"
      >
        {/* Horizontal subtle guide lines */}
        <line
          x1={padX}
          y1={padY}
          x2={width - padX}
          y2={padY}
          stroke="var(--border)"
          strokeDasharray="3 3"
        />
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="var(--border)"
        />

        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke="var(--brand-accent)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />
        )}

        {coords.map((c, idx) => (
          <g key={`${c.label}_${idx}`}>
            <circle
              cx={c.x}
              cy={c.y}
              r="4"
              fill="var(--brand-accent)"
              stroke="var(--card)"
              strokeWidth="1.5"
            />
            <text
              x={c.x}
              y={c.y - 9}
              textAnchor="middle"
              fill="var(--foreground)"
              fontSize="10"
              fontWeight="700"
            >
              {c.value}
              {unit ? ` ${unit}` : ""}
            </text>
          </g>
        ))}
      </svg>

      <div className="flex items-center justify-between text-xs text-muted-foreground tabular-metrics px-1">
        <span>{data[0]?.label}</span>
        {data.length > 1 && <span>{data[data.length - 1]?.label}</span>}
      </div>
    </div>
  );
}
