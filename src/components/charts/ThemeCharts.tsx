import React, {useState} from 'react';
import {useTheme} from '../../context/ThemeContext.tsx';

export interface ChartPoint {
  label: string;
  primary: number;
  secondary?: number;
  tertiary?: number;
}

export const TrendBarChart: React.FC<{
  title: string;
  subtitle?: string;
  data: ChartPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  unitPrefix?: string;
  rightSlot?: React.ReactNode;
}> = ({
  title,
  subtitle,
  data,
  primaryLabel,
  secondaryLabel,
  unitPrefix = '',
  rightSlot,
}) => {
  const {theme} = useTheme();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const isDark = theme.mode === 'dark';
  const primaryColor = theme.primaryColor || '#0787F5';
  const secondaryColor = isDark ? '#38bdf8' : '#0ea5e9';
  const gridColor = isDark ? '#1e293b' : '#cbd5e1';
  const labelColor = isDark ? '#ffffff' : '#000000';

  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [d.primary, d.secondary || 0])
  );

  const width = 640;
  const height = 220;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const groupW = data.length > 0 ? innerW / data.length : innerW;
  const barW = Math.min(26, Math.max(8, groupW * (secondaryLabel ? 0.3 : 0.45)));

  return (
    <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold" style={{color: 'var(--brand-primary)'}}>
            {title}
          </h3>
          {subtitle && (
            <p className="text-xs text-black dark:text-white mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3 text-xs text-black dark:text-white">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-xs"
                style={{backgroundColor: primaryColor}}
              />
              {primaryLabel}
            </span>
            {secondaryLabel && (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs opacity-60"
                  style={{backgroundColor: secondaryColor}}
                />
                {secondaryLabel}
              </span>
            )}
          </div>
          {rightSlot}
        </div>
      </div>

      {data.length === 0 ? (
        <div className="h-52 flex items-center justify-center text-xs text-black dark:text-white">
          No chart data in selected range
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-56 overflow-visible"
            role="img"
            aria-label={title}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + innerH * (1 - t);
              const val = Math.round(maxVal * t);
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    x2={width - padR}
                    y1={y}
                    y2={y}
                    stroke={gridColor}
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fill={labelColor}
                    className="font-mono"
                  >
                    {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                  </text>
                </g>
              );
            })}

            {data.map((d, idx) => {
              const cx = padL + groupW * idx + groupW / 2;
              const h1 = (d.primary / maxVal) * innerH;
              const y1 = padT + innerH - h1;
              const h2 = d.secondary !== undefined ? (d.secondary / maxVal) * innerH : 0;
              const y2 = padT + innerH - h2;

              return (
                <g
                  key={d.label}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={secondaryLabel ? cx - barW - 2 : cx - barW / 2}
                    y={y1}
                    width={barW}
                    height={Math.max(2, h1)}
                    rx={4}
                    fill={primaryColor}
                    opacity={hoveredIdx === null || hoveredIdx === idx ? 1 : 0.45}
                  />
                  {secondaryLabel && (
                    <rect
                      x={cx + 2}
                      y={y2}
                      width={barW}
                      height={Math.max(2, h2)}
                      rx={4}
                      fill={secondaryColor}
                      opacity={hoveredIdx === null || hoveredIdx === idx ? 0.55 : 0.25}
                    />
                  )}
                  <text
                    x={cx}
                    y={height - 8}
                    textAnchor="middle"
                    fontSize="10"
                    fill={labelColor}
                  >
                    {d.label}
                  </text>
                </g>
              );
            })}
          </svg>

          {hoveredIdx !== null && data[hoveredIdx] && (
            <div className="mt-2 px-3 py-1.5 rounded-lg border border-[var(--brand-primary)]/40 bg-white dark:bg-slate-800 text-xs flex items-center justify-between">
              <span className="font-semibold text-black dark:text-white">
                {data[hoveredIdx].label}
              </span>
              <span className="font-mono text-black dark:text-white tabular-nums">
                {primaryLabel}: {unitPrefix}
                {data[hoveredIdx].primary.toLocaleString()}
                {secondaryLabel && data[hoveredIdx].secondary !== undefined
                  ? ` · ${secondaryLabel}: ${unitPrefix}${data[hoveredIdx].secondary!.toLocaleString()}`
                  : ''}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const HorizontalBreakdownChart: React.FC<{
  title: string;
  subtitle?: string;
  items: Array<{label: string; value: number; meta?: string}>;
  valueSuffix?: string;
}> = ({title, subtitle, items, valueSuffix = ''}) => {
  const {theme} = useTheme();
  const primaryColor = theme.primaryColor || '#0787F5';
  const maxVal = Math.max(1, ...items.map((i) => i.value));

  return (
    <div className="rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold" style={{color: 'var(--brand-primary)'}}>
          {title}
        </h3>
        {subtitle && (
          <p className="text-xs text-black dark:text-white mt-0.5">
            {subtitle}
          </p>
        )}
      </div>
      {items.length === 0 ? (
        <div className="py-10 text-center text-xs text-black dark:text-white">
          No records available
        </div>
      ) : (
        <div className="space-y-3.5">
          {items.map((item) => (
            <div key={item.label} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-black dark:text-white truncate">
                  {item.label}
                </span>
                <span className="font-mono tabular-nums text-black dark:text-white shrink-0">
                  {item.value.toLocaleString()}
                  {valueSuffix}
                  {item.meta ? ` · ${item.meta}` : ''}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, Math.max(4, (item.value / maxVal) * 100))}%`,
                    backgroundColor: primaryColor,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export interface PieSliceItem {
  key: 'LOSS' | 'NORMAL' | 'MORE';
  label: string;
  value: number;
  color: string;
  detailText: string;
}

export const AllocationVariancePieChart: React.FC<{
  slices: PieSliceItem[];
  activeKey: 'ALL' | 'LOSS' | 'MORE' | 'NORMAL' | 'ACTIVE';
  onSelectSlice?: (key: 'LOSS' | 'NORMAL' | 'MORE') => void;
}> = ({slices, activeKey, onSelectSlice}) => {
  const {theme} = useTheme();
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const isDark = theme.mode === 'dark';
  const labelColor = isDark ? '#ffffff' : '#0f172a';

  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const nonZero = slices.filter((s) => s.value > 0);

  const width = 340;
  const height = 250;
  const cx = 165;
  const cy = 128;
  const r = 92;

  const computedArcs = (() => {
    if (total <= 0) return [];
    let angle = -Math.PI / 2;
    return nonZero.map((slice) => {
      const fraction = slice.value / total;
      const sweep = fraction * Math.PI * 2;
      const start = angle;
      const end = angle + sweep;
      const mid = angle + sweep / 2;
      angle = end;

      const x1 = cx + r * Math.cos(start);
      const y1 = cy + r * Math.sin(start);
      const x2 = cx + r * Math.cos(end);
      const y2 = cy + r * Math.sin(end);
      const largeArc = sweep > Math.PI ? 1 : 0;
      const path = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;

      const insideX = cx + r * 0.56 * Math.cos(mid);
      const insideY = cy + r * 0.56 * Math.sin(mid);

      const lineStartX = cx + r * 0.94 * Math.cos(mid);
      const lineStartY = cy + r * 0.94 * Math.sin(mid);
      const elbowX = cx + r * 1.15 * Math.cos(mid);
      const elbowY = cy + r * 1.15 * Math.sin(mid);
      const isRight = Math.cos(mid) >= 0;
      const tailX = elbowX + (isRight ? 22 : -22);

      return {
        ...slice,
        fraction,
        pct: Math.round(fraction * 100),
        path,
        insideX,
        insideY,
        lineStartX,
        lineStartY,
        elbowX,
        elbowY,
        tailX,
        isRight,
      };
    });
  })();

  const activeSliceInfo =
    computedArcs.find((a) => a.key === hoveredKey) ||
    computedArcs.find((a) => a.key === activeKey);

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative shrink-0 w-full sm:w-[310px] flex flex-col items-center">
        {total === 0 ? (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full max-w-[310px] h-[230px]"
            role="img"
            aria-label="Allocation Variance Pie Chart"
          >
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={isDark ? '#334155' : '#cbd5e1'}
              strokeWidth={2}
              strokeDasharray="6 4"
            />
            <text
              x={cx}
              y={cy + 4}
              textAnchor="middle"
              fontSize="12"
              fill={labelColor}
            >
              No allocations recorded
            </text>
          </svg>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full max-w-[310px] h-[230px] overflow-visible"
            role="img"
            aria-label="Allocation Variance Pie Chart"
          >
            {nonZero.length === 1 ? (
              <g
                onClick={() => onSelectSlice?.(nonZero[0].key)}
                onMouseEnter={() => setHoveredKey(nonZero[0].key)}
                onMouseLeave={() => setHoveredKey(null)}
                className="cursor-pointer"
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill={nonZero[0].color}
                  stroke="#ffffff"
                  strokeWidth={2}
                />
                <text
                  x={cx}
                  y={cy - 4}
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight="700"
                  fill="#ffffff"
                >
                  {nonZero[0].label}
                </text>
                <text
                  x={cx}
                  y={cy + 14}
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="600"
                  fill="#ffffff"
                >
                  {nonZero[0].value} (100%)
                </text>
              </g>
            ) : (
              computedArcs.map((arc) => {
                const isSelected = activeKey === arc.key;
                const isDimmed =
                  (activeKey === 'LOSS' ||
                    activeKey === 'NORMAL' ||
                    activeKey === 'MORE') &&
                  !isSelected;
                return (
                  <g
                    key={arc.key}
                    onClick={() => onSelectSlice?.(arc.key)}
                    onMouseEnter={() => setHoveredKey(arc.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    className="cursor-pointer transition-opacity"
                    opacity={isDimmed && hoveredKey !== arc.key ? 0.45 : 1}
                  >
                    <path
                      d={arc.path}
                      fill={arc.color}
                      stroke="#ffffff"
                      strokeWidth={isSelected ? 3 : 2}
                    />
                    {arc.fraction >= 0.14 ? (
                      <>
                        <text
                          x={arc.insideX}
                          y={arc.insideY - 4}
                          textAnchor="middle"
                          fontSize="11.5"
                          fontWeight="700"
                          fill="#ffffff"
                        >
                          {arc.label}
                        </text>
                        <text
                          x={arc.insideX}
                          y={arc.insideY + 11}
                          textAnchor="middle"
                          fontSize="10.5"
                          fontWeight="600"
                          fill="#ffffff"
                        >
                          {arc.pct}%
                        </text>
                      </>
                    ) : (
                      <g>
                        <polyline
                          points={`${arc.lineStartX},${arc.lineStartY} ${arc.elbowX},${arc.elbowY} ${arc.tailX},${arc.elbowY}`}
                          fill="none"
                          stroke={arc.color}
                          strokeWidth={1.4}
                        />
                        <text
                          x={arc.tailX + (arc.isRight ? 4 : -4)}
                          y={arc.elbowY + 3.5}
                          textAnchor={arc.isRight ? 'start' : 'end'}
                          fontSize="10.5"
                          fontWeight="700"
                          fill={labelColor}
                        >
                          {arc.label} ({arc.pct}%)
                        </text>
                      </g>
                    )}
                  </g>
                );
              })
            )}
          </svg>
        )}

        {activeSliceInfo && (
          <div className="mt-1 px-2.5 py-1 rounded-lg border border-[var(--brand-primary)]/30 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-mono text-black dark:text-white text-center">
            <span className="font-bold">{activeSliceInfo.label}:</span>{' '}
            {activeSliceInfo.value} ({activeSliceInfo.pct}%) · {activeSliceInfo.detailText}
          </div>
        )}
      </div>

      {/* Right-side vertical legend matching reference style */}
      <div className="flex-1 w-full space-y-2.5">
        {slices.map((s) => {
          const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
          const isSelected = activeKey === s.key;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => onSelectSlice?.(s.key)}
              onMouseEnter={() => setHoveredKey(s.key)}
              onMouseLeave={() => setHoveredKey(null)}
              className={`w-full text-left flex items-center justify-between gap-3 px-3 py-2 rounded-xl border transition-colors ${
                isSelected
                  ? 'border-[var(--brand-primary)] bg-slate-50 dark:bg-slate-800/80'
                  : 'border-slate-200 dark:border-slate-800 hover:border-[var(--brand-primary)]/60'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-3.5 h-3.5 rounded-xs shrink-0"
                  style={{backgroundColor: s.color}}
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-black dark:text-white">
                    {s.label}
                  </p>
                  <p className="text-[11px] font-mono text-black dark:text-white truncate">
                    {s.detailText}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0 font-mono">
                <span className="text-xs font-bold text-black dark:text-white tabular-nums">
                  {s.value}
                </span>
                <span className="block text-[10.5px] text-black dark:text-white tabular-nums">
                  {pct}%
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
