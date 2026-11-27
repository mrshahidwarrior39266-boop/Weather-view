import { useState } from 'react';
import {
  CATEGORIES,
  EPA_NOTE,
  adviceFor,
  categoryFor,
  type Sensitivity,
} from '../lib/aqi';
import type { Snapshot } from '../lib/air';
import { ago, km } from '../lib/format';

interface Props {
  snapshot: Snapshot;
  sensitive: Sensitivity;
  setSensitive: (value: Sensitivity) => void;
}

export function WhyPanel({ snapshot, sensitive, setSensitive }: Props) {
  const [open, setOpen] = useState(false);
  const { confidence } = snapshot;

  return (
    <section className="card why" data-open={open || undefined}>
      <button
        className="why-head"
        aria-expanded={open}
        aria-controls="why-body"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="why-titles">
          <span className="section-title">Why this number</span>
          <span className="section-sub">
            {snapshot.readings.length} pollutants · {confidence.label.toLowerCase()} · the receipts
          </span>
        </span>
        <span className="chev" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="14" height="14">
            <path d="M3.5 6 L8 10.5 L12.5 6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
        </span>
      </button>

      <div className="why-body" id="why-body">
        <div className="why-inner">
          <div className="pollutants">
            {snapshot.readings.map((reading) => {
              const color = categoryFor(reading.index).color;
              return (
                <div className="pollutant" key={reading.key}>
                  <div className="p-name">
                    <span className="p-sym">{reading.symbol}</span>
                    <span className="p-label">{reading.label}</span>
                  </div>
                  <div className="p-bar" aria-hidden="true">
                    <span style={{ width: `${Math.min(100, (reading.index / 300) * 100)}%`, background: color }} />
                  </div>
                  <div className="p-val">
                    <span className="p-index">{reading.index}</span>
                    <span className="p-conc">
                      {reading.value ?? '—'} {reading.unit}
                    </span>
                  </div>
                  <div className="p-avg">{reading.averaging}</div>
                </div>
              );
            })}
          </div>

          <div className="advice-block">
            <div className="advice-head">
              <span className="mini-label">What to do</span>
              <div className="seg-toggle" role="group" aria-label="Advice for">
                <button data-on={sensitive === 'general' || undefined} onClick={() => setSensitive('general')}>
                  Me
                </button>
                <button data-on={sensitive === 'sensitive' || undefined} onClick={() => setSensitive('sensitive')}>
                  Sensitive group
                </button>
              </div>
            </div>
            <p className="advice">{adviceFor(snapshot.primary.key, snapshot.category, sensitive)}</p>
            <p className="advice-note">
              Advice follows EPA’s pollutant-specific activity guidance for {snapshot.primary.symbol}.
            </p>
          </div>

          <div className="sources">
            <span className="mini-label">Where this came from</span>
            <ul>
              <li>
                <span className="src-dot" data-level={confidence.level} aria-hidden="true" />
                <span>
                  <strong>{confidence.label}.</strong> {confidence.detail}
                </span>
              </li>
              <li>
                <span className="src-dot" data-level="low" aria-hidden="true" />
                <span>
                  <strong>Model layer.</strong> {snapshot.grid} via Open-Meteo / Copernicus CAMS,
                  sampled at {snapshot.place.lat.toFixed(3)}, {snapshot.place.lon.toFixed(3)}. Modelled,
                  not measured.
                </span>
              </li>
              {snapshot.stations.map((station) => (
                <li key={station.id}>
                  <span className="src-dot" data-level={station.regulatory ? 'high' : 'medium'} aria-hidden="true" />
                  <span>
                    <strong>{station.name}</strong> — {station.provider}, {km(station.distanceKm)} away,
                    {station.lastUpdated ? ` last report ${ago(Date.parse(station.lastUpdated))}` : ' no recent report'}
                    {station.demo ? ' (sample data)' : ''}.
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <p className="fineprint">{EPA_NOTE}</p>
        </div>
      </div>
    </section>
  );
}
