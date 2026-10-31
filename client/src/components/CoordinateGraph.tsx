import { Minus, Move, Plus, RotateCcw } from "lucide-react";
import { PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { getCopy } from "@/lib/copy";
import type { Locale } from "@/lib/locale";
import type { ParsedConstraint, Point, SolveResult } from "@/lib/linear-programming";
import { constraintNumbers, formatExactNumber, formatRational } from "@/lib/linear-programming";

interface CoordinateGraphProps {
  result: SolveResult;
  locale: Locale;
}

const colours = ["#4C6FFF", "#E97852", "#0E9F8A", "#A964F7", "#D29B17"];
const WIDTH = 540;
const HEIGHT = 430;

function lineSegment(
  constraint: ParsedConstraint,
  variables: [string, string],
  domain: { minX: number; maxX: number; minY: number; maxY: number },
) {
  const item = constraintNumbers(constraint, variables);
  const candidates: Array<{ x: number; y: number }> = [];
  const add = (point: { x: number; y: number }) => {
    if (
      Number.isFinite(point.x) &&
      Number.isFinite(point.y) &&
      point.x >= domain.minX - 1e-7 &&
      point.x <= domain.maxX + 1e-7 &&
      point.y >= domain.minY - 1e-7 &&
      point.y <= domain.maxY + 1e-7
    ) {
      candidates.push(point);
    }
  };

  if (Math.abs(item.b) > 1e-9) {
    add({ x: domain.minX, y: (item.rhs - item.a * domain.minX) / item.b });
    add({ x: domain.maxX, y: (item.rhs - item.a * domain.maxX) / item.b });
  }
  if (Math.abs(item.a) > 1e-9) {
    add({ x: (item.rhs - item.b * domain.minY) / item.a, y: domain.minY });
    add({ x: (item.rhs - item.b * domain.maxY) / item.a, y: domain.maxY });
  }

  const unique = candidates.filter(
    (point, index) =>
      candidates.findIndex(candidate => Math.abs(candidate.x - point.x) < 1e-6 && Math.abs(candidate.y - point.y) < 1e-6) === index,
  );
  return unique.length >= 2 ? [unique[0], unique[1]] : null;
}

function feasibleSideArrow(
  constraint: ParsedConstraint,
  variables: [string, string],
  segment: Array<{ x: number; y: number }>,
  range: number,
  index: number,
) {
  const { a, b } = constraintNumbers(constraint, variables);
  const magnitude = Math.hypot(a, b);
  if (magnitude < 1e-12) return null;

  const fractionAlongLine = 0.32 + (index % 3) * 0.18;
  const anchor = {
    x: segment[0].x + (segment[1].x - segment[0].x) * fractionAlongLine,
    y: segment[0].y + (segment[1].y - segment[0].y) * fractionAlongLine,
  };
  const length = range * 0.105;
  return {
    start: anchor,
    // For canonical a·x + b·y ≤ c, the feasible side points along −(a,b).
    end: { x: anchor.x - (a / magnitude) * length, y: anchor.y - (b / magnitude) * length },
  };
}

function niceTickGap(range: number) {
  const raw = range / 7;
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(raw, 0.0001)));
  const factor = raw / magnitude;
  return (factor <= 1 ? 1 : factor <= 2 ? 2 : factor <= 5 ? 5 : 10) * magnitude;
}

function ticksFor(minimum: number, maximum: number, gap: number) {
  return Array.from(
    { length: Math.floor((maximum - minimum) / gap) + 3 },
    (_, index) => Math.ceil(minimum / gap) * gap + index * gap,
  ).filter(tick => tick >= minimum - 1e-8 && tick <= maximum + 1e-8);
}

export default function CoordinateGraph({ result, locale }: CoordinateGraphProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragging = useRef<{ x: number; y: number; pan: { x: number; y: number } } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const boundsKey = `${result.bounds.minX}:${result.bounds.maxX}:${result.bounds.minY}:${result.bounds.maxY}`;
  const copy = getCopy(locale).graph;

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [boundsKey]);

  const domain = useMemo(() => {
    const range = result.bounds.span / zoom;
    const maxOffset = Math.max(0, result.bounds.span - range);
    const offsetX = Math.min(maxOffset, Math.max(0, pan.x));
    const offsetY = Math.min(maxOffset, Math.max(0, pan.y));
    return {
      minX: result.bounds.minX + offsetX,
      maxX: result.bounds.minX + offsetX + range,
      minY: result.bounds.minY + offsetY,
      maxY: result.bounds.minY + offsetY + range,
      range,
      maxOffset,
    };
  }, [pan.x, pan.y, result.bounds, zoom]);

  const toSvg = (point: { x: number; y: number }) => ({
    x: ((point.x - domain.minX) / domain.range) * WIDTH,
    y: HEIGHT - ((point.y - domain.minY) / domain.range) * HEIGHT,
  });

  const polygonPoints = result.feasiblePolygon.map(toSvg).map(point => `${point.x},${point.y}`).join(" ");
  const tickGap = niceTickGap(domain.range);
  const xTicks = ticksFor(domain.minX, domain.maxX, tickGap);
  const yTicks = ticksFor(domain.minY, domain.maxY, tickGap);
  const zeroVisibleX = domain.minX <= 0 && domain.maxX >= 0;
  const zeroVisibleY = domain.minY <= 0 && domain.maxY >= 0;
  const axisX = zeroVisibleX ? toSvg({ x: 0, y: 0 }).x : 12;
  const axisY = zeroVisibleY ? toSvg({ x: 0, y: 0 }).y : HEIGHT - 12;

  const startDrag = (event: PointerEvent<SVGSVGElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = { x: event.clientX, y: event.clientY, pan };
  };

  const drag = (event: PointerEvent<SVGSVGElement>) => {
    if (!dragging.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const dx = ((event.clientX - dragging.current.x) / rect.width) * domain.range;
    const dy = ((event.clientY - dragging.current.y) / rect.height) * domain.range;
    setPan({
      x: Math.min(domain.maxOffset, Math.max(0, dragging.current.pan.x - dx)),
      y: Math.min(domain.maxOffset, Math.max(0, dragging.current.pan.y + dy)),
    });
  };

  return (
    <section className="graph-panel" aria-label={copy.title}>
      <div className="panel-heading graph-heading">
        <div>
          <p className="eyebrow">{copy.kicker}</p>
          <h2>{copy.title}</h2>
        </div>
        <div className="graph-actions" aria-label={copy.controls}>
          <button className="icon-button" aria-label={copy.zoomOut} onClick={() => setZoom(current => Math.max(1, Number((current - 0.25).toFixed(2))))}>
            <Minus size={16} />
          </button>
          <button className="zoom-readout" aria-label={`${copy.reset}; ${copy.zoom(Math.round(zoom * 100))}`} onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <button className="icon-button" aria-label={copy.zoomIn} onClick={() => setZoom(current => Math.min(2.5, Number((current + 0.25).toFixed(2))))}>
            <Plus size={16} />
          </button>
          <button className="icon-button" aria-label={copy.reset} onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      <div className="graph-stage">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={copy.aria}
          aria-describedby="graph-instruction"
          onPointerDown={startDrag}
          onPointerMove={drag}
          onPointerUp={() => { dragging.current = null; }}
          onPointerCancel={() => { dragging.current = null; }}
        >
          <defs>
            <linearGradient id="region-fill" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0%" stopColor="#6C7DFF" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#65D6B7" stopOpacity="0.16" />
            </linearGradient>
            {colours.map((colour, index) => (
              <marker key={colour} id={`feasible-arrow-${index}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
                <path d="M 1 1 L 9 5 L 1 9 z" fill={colour} />
              </marker>
            ))}
          </defs>
          <rect width={WIDTH} height={HEIGHT} rx="18" fill="#FBFCFF" />
          {xTicks.map(tick => {
            const x = toSvg({ x: tick, y: 0 }).x;
            return (
              <g key={`x-${tick}`}>
                <line x1={x} y1="0" x2={x} y2={HEIGHT} className="graph-gridline" />
                {Math.abs(tick) > 1e-8 && <text x={x} y={Math.min(HEIGHT - 7, axisY + 16)} className="axis-label" textAnchor="middle">{formatExactNumber(tick)}</text>}
              </g>
            );
          })}
          {yTicks.map(tick => {
            const y = toSvg({ x: 0, y: tick }).y;
            return (
              <g key={`y-${tick}`}>
                <line x1="0" y1={y} x2={WIDTH} y2={y} className="graph-gridline" />
                {Math.abs(tick) > 1e-8 && <text x={Math.min(WIDTH - 26, axisX + 8)} y={y + 4} className="axis-label">{formatExactNumber(tick)}</text>}
              </g>
            );
          })}
          {zeroVisibleY && <line x1="0" y1={axisY} x2={WIDTH} y2={axisY} className="graph-axis" />}
          {zeroVisibleX && <line x1={axisX} y1="0" x2={axisX} y2={HEIGHT} className="graph-axis" />}
          {polygonPoints && <polygon points={polygonPoints} fill="url(#region-fill)" stroke="#5269F7" strokeWidth="2.5" />}
          {result.constraints.map((constraint, index) => {
            const segment = lineSegment(constraint, result.variables, domain);
            if (!segment) return null;
            const start = toSvg(segment[0]);
            const end = toSvg(segment[1]);
            const arrow = feasibleSideArrow(constraint, result.variables, segment, domain.range, index);
            const arrowStart = arrow ? toSvg(arrow.start) : null;
            const arrowEnd = arrow ? toSvg(arrow.end) : null;
            const colour = colours[index % colours.length];
            return (
              <g key={`${constraint.raw}-${index}`}>
                <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke={colour} strokeWidth="2.75" strokeLinecap="round" />
                {arrowStart && arrowEnd && <line className="graph-feasible-arrow" x1={arrowStart.x} y1={arrowStart.y} x2={arrowEnd.x} y2={arrowEnd.y} stroke={colour} strokeWidth="2.2" strokeLinecap="round" markerEnd={`url(#feasible-arrow-${index % colours.length})`} />}
              </g>
            );
          })}
          {result.vertices.map((point, index) => {
            const position = toSvg(point);
            return (
              <g key={`${point.exactX.numerator}/${point.exactX.denominator}-${point.exactY.numerator}/${point.exactY.denominator}`}>
                <circle cx={position.x} cy={position.y} r="5.5" fill="#141B3A" stroke="#fff" strokeWidth="2.5" />
                <text x={position.x + 9} y={position.y - 9} className="point-label">
                  {String.fromCharCode(65 + index)}({formatRational(point.exactX)}, {formatRational(point.exactY)})
                </text>
              </g>
            );
          })}
          {result.optimum && (() => {
            const point = toSvg(result.optimum.point);
            return <circle cx={point.x} cy={point.y} r="10" fill="none" stroke="#F0B85B" strokeWidth="3" className="optimum-ring" />;
          })()}
          <text x={WIDTH - 24} y={Math.max(20, axisY - 9)} className="axis-title">{result.variables[0]}</text>
          <text x={Math.min(WIDTH - 26, axisX + 9)} y="25" className="axis-title">{result.variables[1]}</text>
        </svg>
        <div id="graph-instruction" className="graph-hint"><Move size={14} /> {copy.drag}</div>
      </div>

      <div className="plot-legend">
        <span><i className="legend-region" /> {copy.region}</span>
        {result.constraints.map((constraint, index) => (
          <span key={`${constraint.raw}-legend`}><i style={{ background: colours[index % colours.length] }} /> {copy.constraint(index + 1)}</span>
        ))}
        {result.constraints.length > 0 && <span className="direction-key"><svg viewBox="0 0 24 12" aria-hidden="true"><path d="M2 6h16m-5-4 5 4-5 4" /></svg> {copy.direction}</span>}
      </div>
    </section>
  );
}
