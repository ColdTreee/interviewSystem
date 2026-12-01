import React from 'react';
import { motion } from 'framer-motion';
import { tokens } from '@fluentui/react-components';
import type { Criterion } from '../../types';
import { clampToScale, getDimChartLabel, getScaleConfig } from '../../lib/scoring';

export interface AnimatedRadarChartProps {
  criteria: Criterion[];
  dimensions: Record<string, number> | null | undefined;
  maxScore?: number;
  compareDimensions?: Record<string, number> | null;
  primaryLabel?: string;
  compareLabel?: string;
  interactive?: boolean;
  disabled?: boolean;
  step?: number;
  compact?: boolean;
  showLegend?: boolean;
  onChangeDimension?: (criterionId: string, value: number) => void;
  onFocusCriterion?: (criterionId: string) => void;
}

/**
 * Smooth damped spring interpolator for an array of normalized 0..100 percentages.
 * Starts from 0 on mount so polygons bloom outward organically, then springs between data updates.
 */
function useSpringArray(targets: number[], stiffness = 210, damping = 23): number[] {
  const [values, setValues] = React.useState<number[]>(() => targets.map(() => 0));
  const currentRef = React.useRef<number[]>(targets.map(() => 0));
  const velocityRef = React.useRef<number[]>(targets.map(() => 0));
  const targetsRef = React.useRef<number[]>(targets);

  React.useEffect(() => {
    targetsRef.current = targets;
    if (currentRef.current.length !== targets.length) {
      currentRef.current = targets.map((_, idx) => currentRef.current[idx] ?? 0);
      velocityRef.current = targets.map(() => 0);
    }

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;

      const cur = currentRef.current;
      const vel = velocityRef.current;
      const tgt = targetsRef.current;
      let moving = false;

      for (let i = 0; i < tgt.length; i += 1) {
        const x = cur[i] ?? 0;
        const v = vel[i] ?? 0;
        const t = tgt[i] ?? 0;
        const force = -stiffness * (x - t) - damping * v;
        const nextV = v + force * dt;
        const nextX = x + nextV * dt;
        cur[i] = nextX;
        vel[i] = nextV;
        if (Math.abs(nextX - t) > 0.08 || Math.abs(nextV) > 0.08) {
          moving = true;
        } else {
          cur[i] = t;
          vel[i] = 0;
        }
      }

      setValues([...cur]);
      if (moving) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [targets.join(','), stiffness, damping]);

  return values;
}

export const AnimatedRadarChart: React.FC<AnimatedRadarChartProps> = ({
  criteria,
  dimensions,
  maxScore = 100,
  compareDimensions,
  primaryLabel = '当前评分',
  compareLabel = '对比参考',
  interactive = false,
  disabled = false,
  step = 1,
  compact = false,
  showLegend = true,
  onChangeDimension,
  onFocusCriterion
}) => {
  const n = criteria?.length ?? 0;
  const scaleMax = maxScore > 0 ? maxScore : 100;
  const fallbackVal = getScaleConfig(scaleMax).defaultVal;
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const [draggingIdx, setDraggingIdx] = React.useState<number | null>(null);
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);
  const gradId = React.useId();

  const targetPcts = React.useMemo(
    () =>
      (criteria || []).map((c) => {
        const val = clampToScale(dimensions?.[c.id] ?? fallbackVal, scaleMax);
        return Math.min(100, Math.max(0, (val / scaleMax) * 100));
      }),
    [criteria, dimensions, fallbackVal, scaleMax]
  );

  const compareTargetPcts = React.useMemo(
    () =>
      compareDimensions
        ? (criteria || []).map((c) => {
            const val = clampToScale(compareDimensions[c.id] ?? 0, scaleMax);
            return Math.min(100, Math.max(0, (val / scaleMax) * 100));
          })
        : [],
    [criteria, compareDimensions, scaleMax]
  );

  const animatedPcts = useSpringArray(targetPcts);
  const animatedComparePcts = useSpringArray(compareTargetPcts, 190, 24);

  if (n === 0) {
    return (
      <div style={{ padding: 20, textAlign: 'center', color: tokens.colorNeutralForeground3 }}>
        暂无评分维度
      </div>
    );
  }

  // Fallback for < 3 dimensions: animated horizontal Fluent bars
  if (n < 3) {
    return (
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12, padding: 8 }}>
        {criteria.map((c, idx) => {
          const val = clampToScale(dimensions?.[c.id] ?? fallbackVal, scaleMax);
          const pct = Math.min(100, Math.max(0, animatedPcts[idx] ?? 0));
          return (
            <div key={c.id}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.86rem',
                  marginBottom: 5
                }}
              >
                <span style={{ fontWeight: 600 }}>{c.name}</span>
                <strong className="score-num" style={{ color: tokens.colorBrandForeground1 }}>
                  {val}
                  {scaleMax !== 100 ? `/${scaleMax}` : ''}
                </strong>
              </div>
              <div
                style={{
                  height: 10,
                  borderRadius: 999,
                  background: tokens.colorNeutralBackground4,
                  overflow: 'hidden'
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${pct}%`,
                    borderRadius: 999,
                    background: 'linear-gradient(90deg, #0f6cbd, #4f46e5)'
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  const width = compact ? 330 : 380;
  const height = compact ? 276 : 318;
  const cx = width / 2;
  const cy = height / 2 + 4;
  const radius = compact ? 84 : 100;
  const levels = [20, 40, 60, 80, 100];

  const pointAt = (idx: number, pct: number) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * idx) / n;
    const clampedPct = Math.max(0, Math.min(105, pct));
    const r = (radius * clampedPct) / 100;
    return {
      x: +(cx + r * Math.cos(angle)).toFixed(2),
      y: +(cy + r * Math.sin(angle)).toFixed(2),
      angle
    };
  };

  const computeAxisValueFromClientPos = (clientX: number, clientY: number, axisIdx: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const svgY = ((clientY - rect.top) / rect.height) * height;
    const dx = svgX - cx;
    const dy = svgY - cy;
    const angle = -Math.PI / 2 + (2 * Math.PI * axisIdx) / n;
    const proj = dx * Math.cos(angle) + dy * Math.sin(angle);
    const ratio = Math.max(0, Math.min(1, proj / radius));
    const raw = ratio * scaleMax;
    const snapped = Math.round(raw / step) * step;
    return clampToScale(snapped, scaleMax);
  };

  const findNearestAxis = (clientX: number, clientY: number): number => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const svgY = ((clientY - rect.top) / rect.height) * height;
    let angle = Math.atan2(svgY - cy, svgX - cx) + Math.PI / 2;
    if (angle < 0) angle += Math.PI * 2;
    const sector = (Math.PI * 2) / n;
    return Math.round(angle / sector) % n;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive || disabled || !onChangeDimension) return;
    const axisIdx = findNearestAxis(e.clientX, e.clientY);
    setDraggingIdx(axisIdx);
    e.currentTarget.setPointerCapture(e.pointerId);
    const val = computeAxisValueFromClientPos(e.clientX, e.clientY, axisIdx);
    if (val != null) {
      onChangeDimension(criteria[axisIdx].id, val);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIdx === null || !interactive || disabled || !onChangeDimension) return;
    const val = computeAxisValueFromClientPos(e.clientX, e.clientY, draggingIdx);
    if (val != null) {
      onChangeDimension(criteria[draggingIdx].id, val);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIdx !== null) {
      setDraggingIdx(null);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const dataPoints = criteria.map((_, i) => pointAt(i, animatedPcts[i] ?? 0));
  const comparePoints = compareDimensions
    ? criteria.map((_, i) => pointAt(i, animatedComparePcts[i] ?? 0))
    : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', gap: 10 }}>
      {compareDimensions && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            fontSize: '0.78rem',
            color: tokens.colorNeutralForeground2
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 3,
                background: 'rgba(15, 108, 189, 0.28)',
                border: '2px solid #0f6cbd'
              }}
            />
            {primaryLabel}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 3,
                background: 'rgba(14, 147, 132, 0.16)',
                border: '2px dashed #0e9384'
              }}
            />
            {compareLabel}
          </span>
        </div>
      )}

      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${getDimChartLabel(criteria)}，${criteria.map((criterion) =>
          `${criterion.name} ${clampToScale(dimensions?.[criterion.id] ?? fallbackVal, scaleMax)}/${scaleMax}`
        ).join('，')}`}
        onPointerDown={interactive ? handlePointerDown : undefined}
        onPointerMove={interactive ? handlePointerMove : undefined}
        onPointerUp={interactive ? handlePointerUp : undefined}
        onPointerCancel={interactive ? handlePointerUp : undefined}
        style={{
          width: '100%',
          maxWidth: compact ? 330 : 380,
          height: 'auto',
          overflow: 'visible',
          fontFamily: 'var(--app-font-family)',
          cursor: interactive && !disabled ? (draggingIdx !== null ? 'grabbing' : 'pointer') : 'default',
          touchAction: interactive && !disabled ? 'none' : 'auto',
          userSelect: 'none'
        }}
      >
        <defs>
          <radialGradient id={`radar-fill-${gradId}`} cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#2e8be0" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#4f46e5" stopOpacity="0.16" />
          </radialGradient>
        </defs>

        {/* Staggered Concentric Fluent Grid Polygons */}
        {levels.map((lvl, lvlIdx) => {
          const pts = criteria
            .map((_, i) => {
              const p = pointAt(i, lvl);
              return `${p.x},${p.y}`;
            })
            .join(' ');
          return (
            <motion.polygon
              key={lvl}
              points={pts}
              initial={{ opacity: 0, scale: 0.72 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{
                delay: lvlIdx * 0.04,
                duration: 0.32,
                ease: [0.1, 0.9, 0.2, 1]
              }}
              style={{ transformOrigin: `${cx}px ${cy}px` }}
              fill={lvl === 100 ? 'rgba(15, 108, 189, 0.035)' : 'none'}
              stroke="var(--colorNeutralStroke2)"
              strokeWidth={lvl === 100 ? 1.4 : 1}
            />
          );
        })}

        {/* Radial Axes */}
        {criteria.map((c, i) => {
          const p = pointAt(i, 100);
          const highlighted = draggingIdx === i || hoveredIdx === i;
          return (
            <line
              key={c.id}
              x1={cx}
              y1={cy}
              x2={p.x}
              y2={p.y}
              stroke={highlighted ? '#0f6cbd' : 'var(--colorNeutralStroke2)'}
              strokeWidth={highlighted ? 1.8 : 1}
              strokeDasharray={highlighted ? undefined : '3,3'}
            />
          );
        })}

        {/* Scale Level Labels */}
        {[40, 80, 100].map((lvl) => {
          const y = cy - (radius * lvl) / 100 + 3;
          const labelNum = Math.round(((scaleMax * lvl) / 100) * 10) / 10;
          return (
            <text
              key={lvl}
              className="score-num"
              x={cx + 5}
              y={y}
              fontSize="10"
              fontFamily="var(--score-font-family)"
              fill="var(--colorNeutralForeground4)"
              style={{ pointerEvents: 'none' }}
            >
              {labelNum}
            </text>
          );
        })}

        {/* Optional Secondary Comparison Polygon */}
        {comparePoints.length > 0 && (
          <polygon
            points={comparePoints.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="rgba(14, 147, 132, 0.14)"
            stroke="#0e9384"
            strokeWidth={2}
            strokeDasharray="5,4"
            strokeLinejoin="round"
          />
        )}

        {/* Primary Spring-Morphing Data Polygon */}
        <polygon
          points={dataPoints.map((p) => `${p.x},${p.y}`).join(' ')}
          fill={`url(#radar-fill-${gradId})`}
          stroke="#0f6cbd"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />

        {/* Interactive Vertex Handles */}
        {dataPoints.map((p, i) => {
          const active = draggingIdx === i || hoveredIdx === i;
          return (
            <g
              key={criteria[i].id}
              onMouseEnter={interactive ? () => setHoveredIdx(i) : undefined}
              onMouseLeave={interactive ? () => setHoveredIdx(null) : undefined}
            >
              {active && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={11}
                  fill="rgba(15, 108, 189, 0.22)"
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={active ? 6.5 : 4.8}
                fill={active ? '#4f46e5' : '#0f6cbd'}
                stroke="#ffffff"
                strokeWidth={2.2}
                style={{ transition: 'r 120ms ease' }}
              />
            </g>
          );
        })}

        {/* Axis Dimension Labels + Live Score */}
        {criteria.map((c, i) => {
          const val = clampToScale(dimensions?.[c.id] ?? fallbackVal, scaleMax);
          const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
          const labelRadius = radius + (compact ? 22 : 26);
          const lx = cx + labelRadius * Math.cos(angle);
          const ly = cy + labelRadius * Math.sin(angle);
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);
          let anchor: 'start' | 'middle' | 'end' = 'middle';
          if (!compact && cosA > 0.25) anchor = 'start';
          else if (!compact && cosA < -0.25) anchor = 'end';
          const dy = sinA > 0.5 ? 10 : sinA < -0.5 ? -4 : 4;
          const active = draggingIdx === i || hoveredIdx === i;
          return (
            <text
              key={c.id}
              x={lx}
              y={ly + dy}
              textAnchor={anchor}
              fontSize={compact ? 11.5 : 12.5}
              fontWeight={active ? 800 : 700}
              fill="var(--colorNeutralForeground1)"
              style={{ cursor: onFocusCriterion ? 'pointer' : 'default' }}
              onClick={onFocusCriterion ? () => onFocusCriterion(c.id) : undefined}
            >
              {c.name}
              <tspan
                className="score-num"
                fontFamily="var(--score-font-family)"
                fill={active ? '#4f46e5' : '#0f6cbd'}
                fontWeight={800}
              >
                {' '}
                {val}
              </tspan>
            </text>
          );
        })}
      </svg>

      {interactive && !disabled && (
        <div
          style={{
            fontSize: '0.75rem',
            color: tokens.colorNeutralForeground3,
            marginTop: -6
          }}
        >
          提示：可直接点击或拖动雷达顶点实时调整各维度评分
        </div>
      )}

      {/* Animated Dimension Legend Pills */}
      {showLegend && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 8,
            width: '100%'
          }}
        >
          {criteria.map((c, idx) => {
            const val = clampToScale(dimensions?.[c.id] ?? fallbackVal, scaleMax);
            const pct = Math.min(100, Math.max(0, animatedPcts[idx] ?? 0));
            const suffix = scaleMax === 100 ? '' : `/${scaleMax}`;
            return (
              <motion.button
                key={c.id}
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => onFocusCriterion?.(c.id)}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={{
                  border: `1px solid ${hoveredIdx === idx ? '#0f6cbd' : tokens.colorNeutralStroke2}`,
                  background: tokens.colorNeutralBackground2,
                  borderRadius: 10,
                  padding: '6px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  minWidth: 96,
                  cursor: onFocusCriterion ? 'pointer' : 'default',
                  color: tokens.colorNeutralForeground1,
                  textAlign: 'left',
                  transition: 'border-color 150ms ease'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: '0.78rem'
                  }}
                >
                  <span style={{ color: tokens.colorNeutralForeground2 }}>{c.name}</span>
                  <strong className="score-num" style={{ color: tokens.colorBrandForeground1 }}>
                    {val}
                    {suffix}
                  </strong>
                </div>
                <div
                  style={{
                    height: 4,
                    borderRadius: 999,
                    background: tokens.colorNeutralBackground4,
                    overflow: 'hidden'
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${pct}%`,
                      borderRadius: 999,
                      background: 'linear-gradient(90deg, #0f6cbd, #4f46e5)'
                    }}
                  />
                </div>
              </motion.button>
            );
          })}
        </div>
      )}
    </div>
  );
};
