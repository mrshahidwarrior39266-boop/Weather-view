import type { CSSProperties } from 'react';
import { CATEGORIES, categoryFor, reason, verdict, type Category, type Sensitivity } from '../lib/aqi';
import type { Snapshot } from '../lib/air';
import { ago, clockOf, num } from '../lib/format';
import { AnimatedNumber } from './AnimatedNumber';

const RANGES: [number, number][] = [
  [0, 50],
  [50, 100],
  [100, 150],
  [150, 200],
  [200, 300],
  [300, 500],
];

function markerPercent(aqi: number, category: Category): number {
  const [lo, hi] = RANGES[category.index - 1];
  const fraction = Math.min(1, Math.max(0, (aqi - lo) / (hi - lo)));
  return ((category.index - 1 + fraction) / 6) * 100;
}

interface Props {
  snapshot: Snapshot;
  mode: 'cold' | 'place' | 'refresh';
  sensitive: Sensitivity;
  stale: boolean;
}

export function Hero({ snapshot, mode, sensitive, stale }: Props) {
  const { category } = snapshot;
  const style = { '--cat': category.color } as CSSProperties;

  return (
    <section className="hero" style={style}>
      <div className="place-line">
        <span className="place">{snapshot.place.name}</span>
        <span className="place-meta">
          {snapshot.place.lat.toFixed(2)}, {snapshot.place.lon.toFixed(2)} · observed{' '}
          {clockOf(snapshot.observed)} · {ago(snapshot.observedEpoch)}
          {stale ? ' · offline copy' : ''}
        </span>
      </div>

      <div
        className="scale"
        role="img"
        aria-label={`Air quality index ${snapshot.aqi} out of 500. ${category.label}.`}
      >
        {CATEGORIES.map((c) => (
          <span
            key={c.index}
            className="seg"
            data-active={c.index === category.index || undefined}
            style={{ background: c.color }}
          />
        ))}
        <span className="marker" style={{ left: `${markerPercent(snapshot.aqi, category)}%` }} />
      </div>

      <div className="readout">
        <h1 className="numeral" aria-label={`Air quality index ${snapshot.aqi}, ${category.label}`}>
          <AnimatedNumber value={snapshot.aqi} animate={mode !== 'refresh'} />
        </h1>

        <div className="readout-side">
          <div className="cat-row">
            <span className="cat">{category.short}</span>
            <span className="conf" data-level={snapshot.confidence.level}>
              <span className="conf-dot" aria-hidden="true" />
              {snapshot.confidence.label}
            </span>
          </div>
          <p className="verdict">{verdict(category, sensitive)}</p>
          <p className="why-line">{reason(snapshot.primary.key, category)}</p>
          <p className="primary-line">
            <span className="primary-sym">{snapshot.primary.symbol}</span>{' '}
            {snapshot.primary.value ?? '—'} {snapshot.primary.unit} · {snapshot.primary.averaging}
          </p>
        </div>
      </div>

      {snapshot.best && (
        <div className="window">
          <span className="window-label">Cleanest stretch next 24 h</span>
          <span className="window-value">
            {clockOf(snapshot.best.startLocal)}–{clockOf(snapshot.best.endLocal)}
          </span>
          <span className="window-note">
            AQI {num(snapshot.best.aqi)} · {categoryFor(snapshot.best.aqi).short.toLowerCase()}
          </span>
        </div>
      )}
    </section>
  );
}
