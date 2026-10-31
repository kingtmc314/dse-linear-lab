import { Minus, Move, Plus, RotateCcw } from "lucide-react";
import { PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import type { ParsedConstraint, Point, SolveResult } from "@/lib/linear-programming";
import { formatValue } from "@/lib/linear-programming";

interface CoordinateGraphProps {
  result: SolveResult;
}

const colours = ["#4C6FFF", "#E97852", "#0E9F8A", "#A964F7", "#D29B17"];
const WIDTH = 540;
const HEIGHT = 430;

function canonical(constraint: ParsedConstraint) {
  return constraint.comparator === "<="
    ? { a: constraint.a, b: constraint.b, rhs: constraint.rhs }
    : { a: -constraint.a, b: -constraint.b, rhs: -constraint.rhs };
}

function lineSegment(
  constraint: ParsedConstraint,
  domain: { minX: number; maxX: number; minY: number; maxY: number },
) {
  const item = canonical(constraint);
  const candidates: Point[] = [];
  const add = (point: Point) => {
    if (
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
      candidates.findIndex(
        item => Math.abs(item.x - point.x) < 1e-6 && Math.abs(item.y - point.y) < 1e-6,
      ) === index,
  );
  return unique.length >= 2 ? [unique[0], unique[1]] : null;
}

export default function CoordinateGraph({ result }: CoordinateGraphProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragging = useRef<{ x: number; y: number; pan: { x: number; y: number } } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const axisMax = result.axisMax;

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [axisMax]);

  const domain = useMemo(() => {
    const range = axisMax / zoom;
    const maxStart = Math.max(0, axisMax - range);
    const minX = Math.min(maxStart, Math.max(0, pan.x));
    const minY = Math.min(maxStart, Math.max(0, pan.y));
    return { minX, maxX: minX + range, minY, maxY: minY + range, range };
  }, [axisMax, pan.x, pan.y, zoom]);

  const toSvg = (point: Point) => ({
    x: ((point.x - domain.minX) / domain.range) * WIDTH,
    y: HEIGHT - ((point.y - domain.minY) / domain.range) * HEIGHT,
  });

  const polygonPoints = result.feasiblePolygon
    .map(toSvg)
    .map(point => `${point.x},${point.y}`)
    .join(" ");

  const rawTickGap = domain.range / 7;
  const tickMagnitude = 10 ** Math.floor(Math.log10(Math.max(rawTickGap, 0.1)));
  const tickFactor = rawTickGap / tickMagnitude;
  const tickGap = (tickFactor <= 1 ? 1 : tickFactor <= 2 ? 2 : tickFactor <= 5 ? 5 : 10) * tickMagnitude;
  const ticks = Array.from(
    { length: Math.floor((domain.maxX - domain.minX) / tickGap) + 3 },
    (_, index) => Math.ceil(domain.minX / tickGap) * tickGap + index * tickGap,
  ).filter(tick => tick >= domain.minX - 1e-8 && tick <= domain.maxX + 1e-8);

  const startDrag = (event: PointerEvent<SVGSVGElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = { x: event.clientX, y: event.clientY, pan };
  };

  const drag = (event: PointerEvent<SVGSVGElement>) => {
    if (!dragging.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const dx = ((event.clientX - dragging.current.x) / rect.width) * domain.range;
    const dy = ((event.clientY - dragging.current.y) / rect.height) * domain.range;
    const maxStart = Math.max(0, axisMax - domain.range);
    setPan({
      x: Math.min(maxStart, Math.max(0, dragging.current.pan.x - dx)),
      y: Math.min(maxStart, Math.max(0, dragging.current.pan.y + dy)),
    });
  };

  return (
    <section className="graph-panel" aria-label="線性規劃坐標圖">
      <div className="panel-heading graph-heading">
        <div>
          <p className="eyebrow">REAL-TIME PLOT</p>
          <h2>可行域</h2>
        </div>
        <div className="graph-actions" aria-label="圖像控制">
          <button
            className="icon-button"
            aria-label="縮小圖像"
            onClick={() => setZoom(current => Math.max(1, Number((current - 0.25).toFixed(2))))}
          >
            <Minus size={16} />
          </button>
          <button
            className="zoom-readout"
            aria-label={`目前縮放 ${Math.round(zoom * 100)}%`}
            onClick={() => setZoom(1)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            className="icon-button"
            aria-label="放大圖像"
            onClick={() => setZoom(current => Math.min(2.5, Number((current + 0.25).toFixed(2))))}
          >
            <Plus size={16} />
          </button>
          <button
            className="icon-button"
            aria-label="重設圖像位置"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      <div className="graph-stage">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label="顯示線性不等式、可行域和頂點的直角坐標平面"
          onPointerDown={startDrag}
          onPointerMove={drag}
          onPointerUp={() => {
            dragging.current = null;
          }}
          onPointerCancel={() => {
            dragging.current = null;
          }}
        >
          <defs>
            <linearGradient id="region-fill" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0%" stopColor="#6C7DFF" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#65D6B7" stopOpacity="0.16" />
            </linearGradient>
          </defs>
          <rect width={WIDTH} height={HEIGHT} rx="18" fill="#FBFCFF" />
          {ticks.map(tick => {
            const x = toSvg({ x: tick, y: 0 }).x;
            const y = toSvg({ x: 0, y: tick }).y;
            return (
              <g key={tick}>
                <line x1={x} y1="0" x2={x} y2={HEIGHT} className="graph-gridline" />
                <line x1="0" y1={y} x2={WIDTH} y2={y} className="graph-gridline" />
                {tick !== 0 && <text x={x} y={HEIGHT - 10} className="axis-label" textAnchor="middle">{tick}</text>}
                {tick !== 0 && <text x="11" y={y + 4} className="axis-label">{tick}</text>}
              </g>
            );
          })}
          {domain.minY <= 0 && domain.maxY >= 0 && (
            <line x1="0" y1={toSvg({ x: 0, y: 0 }).y} x2={WIDTH} y2={toSvg({ x: 0, y: 0 }).y} className="graph-axis" />
          )}
          {domain.minX <= 0 && domain.maxX >= 0 && (
            <line x1={toSvg({ x: 0, y: 0 }).x} y1="0" x2={toSvg({ x: 0, y: 0 }).x} y2={HEIGHT} className="graph-axis" />
          )}
          {polygonPoints && <polygon points={polygonPoints} fill="url(#region-fill)" stroke="#5269F7" strokeWidth="2.5" />}
          {result.constraints.map((constraint, index) => {
            const segment = lineSegment(constraint, domain);
            if (!segment) return null;
            const start = toSvg(segment[0]);
            const end = toSvg(segment[1]);
            return (
              <line
                key={`${constraint.raw}-${index}`}
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                stroke={colours[index % colours.length]}
                strokeWidth="2.75"
                strokeLinecap="round"
              />
            );
          })}
          {result.vertices.map((point, index) => {
            const position = toSvg(point);
            return (
              <g key={`${point.x}-${point.y}`}>
                <circle cx={position.x} cy={position.y} r="5.5" fill="#141B3A" stroke="#fff" strokeWidth="2.5" />
                <text x={position.x + 9} y={position.y - 9} className="point-label">
                  {String.fromCharCode(65 + index)}({formatValue(point.x)}, {formatValue(point.y)})
                </text>
              </g>
            );
          })}
          {result.optimum && (() => {
            const point = toSvg(result.optimum.point);
            return <circle cx={point.x} cy={point.y} r="10" fill="none" stroke="#F0B85B" strokeWidth="3" className="optimum-ring" />;
          })()}
          <text x={WIDTH - 24} y={HEIGHT - 14} className="axis-title">x</text>
          <text x="15" y="25" className="axis-title">y</text>
        </svg>
        <div className="graph-hint"><Move size={14} /> 拖曳圖像 · 使用 + / − 縮放</div>
      </div>

      <div className="plot-legend">
        <span><i className="legend-region" /> 可行域</span>
        {result.constraints.map((constraint, index) => (
          <span key={`${constraint.raw}-legend`}><i style={{ background: colours[index % colours.length] }} /> 限制 {index + 1}</span>
        ))}
      </div>
    </section>
  );
}
