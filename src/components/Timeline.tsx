import { useCallback, useMemo, useRef, useState } from 'react';
import { CATEGORIES } from '../lib/aqi';
import type { HourPoint } from '../lib/air';
import { weekday } from '../lib/format';

const W = 1000;
const H = 150;
const PAD_T = 12;
const PAD_B = 10;

const BANDS: [number, number][] = [
  [0, 50],
  [50, 100],
  [100, 150],
  [150, 200],
  [200, 300],
  [300, 500],
];

interface Props {
  hours: HourPoint[];
  nowIdx: number;
}

/**
 * Strip + trend chart sharing one scrub surface.
 *
 * During a drag the playhead, the dot and the readout are written straight to
 * the DOM — React state only changes when the gesture ends, so 60 fps holds on
 * a throttled phone.
 */
export function Timeline({ hours, nowIdx }: Props) {
  const [selected, setSelected] = useState(nowIdx);
  const playhead = useRef<SVGGElement | null>(null);
  const dot = useRef<SVGCircleElement | null>(null);
  const strip = useRef<HTMLDivElement | null>(null);
  const readTime = useRef<HTMLSpanElement | null>(null);
  const readAqi = useRef<HTMLSpanElement | null>(null);
  const readCat = useRef<HTMLSpanElement | null>(null);
  const activeCell = useRef<HTMLElement | null>(null);
  const dragging = useRef(false);

  const n = hours.length;
  const peak = Math.max(...hours.map((h) => h.aqi), 50);
  const ymax = Math.max(100, Math.ceil((peak * 1.2) / 50) * 50);

  const x = useCallback((i: number) => (i / Math.max(1, n - 1)) * W, [n]);
  const y = useCallback(
    (aqi: number) => PAD_T + (1 - Math.min(Math.max(aqi, 0), ymax) / ymax) * (H - PAD_T - PAD_B),
    [ymax],
  );

  const paths = useMemo(() => {
    const line = (points: [number, number][]) =>
      points.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');

    const past: [number, number][] = [];
    for (let i = 0; i <= Math.min(nowIdx, n - 1); i++) past.push([x(i), y(hours[i].aqi)]);

    const future: [number, number][] = [];
    for (let i = nowIdx; i < n; i++) future.push([x(i), y(hours[i].aqi)]);

    const pastPath = line(past);
    const futurePath = line(future);
    const areaPath =
      future.length > 1
        ? `${futurePath} L${x(n - 1).toFixed(1)} ${H} L${x(nowIdx).toFixed(1)} ${H} Z`
        : '';

    return { pastPath, futurePath, areaPath };
  }, [hours, n, nowIdx, x, y]);

  const paint = useCallback(
    (raw: number) => {
      const i = Math.min(n - 1, Math.max(0, raw));
      const hour = hours[i];
      playhead.current?.setAttribute('transform', `translate(${x(i).toFixed(1)},0)`);
      dot.current?.setAttribute('cy', y(hour.aqi).toFixed(1));
      if (readTime.current) readTime.current.textContent = `${weekday(hour.local)} ${hour.label}`;
      if (readAqi.current) readAqi.current.textContent = String(hour.aqi);
      if (readCat.current) readCat.current.textContent = CATEGORIES[hour.cat - 1].short;

      const cell = strip.current?.children[i] as HTMLElement | undefined;
      if (cell && cell !== activeCell.current) {
        activeCell.current?.removeAttribute('data-active');
        cell.setAttribute('data-active', '');
        activeCell.current = cell;
      }
      return i;
    },
    [hours, n, x, y],
  );

  const indexAt = useCallback(
    (clientX: number) => {
      const node = strip.current;
      if (!node) return selected;
      const rect = node.getBoundingClientRect();
      const t = (clientX - rect.left) / rect.width;
      return Math.round(Math.min(1, Math.max(0, t)) * (n - 1));
    },
    [n, selected],
  );

  const commit = useCallback(
    (raw: number) => {
      const i = paint(raw);
      setSelected(i);
    },
    [paint],
  );

  const hour = hours[Math.min(n - 1, Math.max(0, selected))];

  return (
    <section className="card timeline">
      <div className="timeline-head">
        <div>
          <h2 className="section-title">Hour by hour</h2>
          <p className="section-sub">
            24 hours back, 36 ahead. Drag across to scrub. Solid is observed, dashed is forecast —
            both hourly estimates from the same model run.
          </p>
        </div>
        <div className="timeline-readout" aria-live="polite">
          <span className="t-time" ref={readTime}>
            {weekday(hour.local)} {hour.label}
          </span>
          <span className="t-aqi">
            <span ref={readAqi}>{hour.aqi}</span>
            <span className="t-unit">AQI</span>
          </span>
          <span className="t-cat" ref={readCat}>
            {CATEGORIES[hour.cat - 1].short}
          </span>
        </div>
      </div>

      <div className="chart">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {BANDS.map(([lo, hi], i) =>
            lo >= ymax ? null : (
              <rect
                key={i}
                x={0}
                y={y(Math.min(hi, ymax))}
                width={W}
                height={Math.max(0, y(lo) - y(Math.min(hi, ymax)))}
                fill={CATEGORIES[i].color}
                opacity={0.07}
              />
            ),
          )}

          {paths.areaPath && <path d={paths.areaPath} fill="var(--chart-fill)" />}
          <path d={paths.pastPath} fill="none" stroke="var(--text)" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          <path
            d={paths.futurePath}
            fill="none"
            stroke="var(--text)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeDasharray="4 4"
            opacity={0.75}
            vectorEffect="non-scaling-stroke"
          />

          <line
            x1={x(nowIdx)}
            x2={x(nowIdx)}
            y1={0}
            y2={H}
            stroke="var(--hairline)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />

          <g ref={playhead} transform={`translate(${x(nowIdx).toFixed(1)},0)`}>
            <line x1={0} x2={0} y1={0} y2={H} stroke="var(--cat)" strokeWidth={1} opacity={0.55} vectorEffect="non-scaling-stroke" />
            <circle ref={dot} cx={0} cy={y(hours[nowIdx].aqi)} r={3.5} fill="var(--cat)" />
          </g>
        </svg>
      </div>

      <div
        className="strip"
        ref={strip}
        tabIndex={0}
        role="group"
        aria-label="Hourly air quality. Use the left and right arrow keys, or drag, to inspect an hour."
        onPointerDown={(event) => {
          dragging.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          commit(indexAt(event.clientX));
        }}
        onPointerMove={(event) => {
          if (dragging.current) paint(indexAt(event.clientX));
        }}
        onPointerUp={(event) => {
          if (!dragging.current) return;
          dragging.current = false;
          commit(indexAt(event.clientX));
          event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            event.preventDefault();
            commit(selected + (event.key === 'ArrowRight' ? 1 : -1));
          }
        }}
      >
        {hours.map((h, i) => (
          <span
            key={h.local}
            className="cell"
            data-future={i > nowIdx || undefined}
            data-now={i === nowIdx || undefined}
            style={{ background: CATEGORIES[h.cat - 1].color }}
          />
        ))}
      </div>

      <div className="axis">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const i = Math.round(f * (n - 1));
          return (
            <span key={f} className="axis-tick">
              {weekday(hours[i].local)} {hours[i].label}
            </span>
          );
        })}
      </div>
    </section>
  );
}
