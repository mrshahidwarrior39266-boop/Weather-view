import { categoryFor, indexFor } from '../lib/aqi';
import type { Place, Station } from '../lib/air';
import { ago, km } from '../lib/format';

const SIZE = 152;
const C = SIZE / 2;
const R = C - 10;

function project(origin: Place, station: Station, maxKm: number): [number, number] {
  // Local flat projection: good enough for a 15 km neighbourhood.
  const dLat = station.lat - origin.lat;
  const dLon = (station.lon - origin.lon) * Math.cos((origin.lat * Math.PI) / 180);
  const bearing = Math.atan2(dLon, dLat);
  const radius = (Math.min(station.distanceKm, maxKm) / maxKm) * R;
  return [C + radius * Math.sin(bearing), C - radius * Math.cos(bearing)];
}

function dotColor(pm25: number | null): string {
  if (pm25 == null) return '#6b7683';
  return categoryFor(indexFor('pm2_5', pm25, 'mean1')).color;
}

interface Props {
  stations: Station[];
  origin: Place;
  configured: boolean;
}

export function Stations({ stations, origin, configured }: Props) {
  if (stations.length === 0) {
    return (
      <section className="card stations">
        <h2 className="section-title">Monitors nearby</h2>
        <p className="section-sub">
          {configured
            ? 'No monitor within 25 km has reported recently, so this page is running on the model alone.'
            : 'The ground-truth layer is off: no OpenAQ key is set, so this page is running on the CAMS model alone.'}
        </p>
        <div className="empty-monitors">
          <p>
            {configured
              ? 'That is why the confidence badge says modelled. Adding a city network is what turns this into a measurement.'
              : 'Set OPENAQ_API_KEY to pull real reference stations and turn the badge into “Measured”.'}
          </p>
          <div className="empty-actions">
            <a className="ghost-btn" href="?demo=1">
              Preview with sample monitors
            </a>
          </div>
        </div>
      </section>
    );
  }

  const maxKm = Math.max(5, ...stations.map((s) => s.distanceKm));
  const demo = stations.some((s) => s.demo);

  return (
    <section className="card stations">
      <div className="stations-head">
        <div>
          <h2 className="section-title">Monitors nearby</h2>
          <p className="section-sub">
            {stations.length} in range · nearest {km(stations[0].distanceKm)} · radius {Math.round(maxKm)} km
          </p>
        </div>
        {demo && <span className="demo-chip">Sample data</span>}
      </div>

      <div className="stations-grid">
        <svg className="radar" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="Monitor positions relative to you">
          {[0.33, 0.66, 1].map((f) => (
            <circle key={f} cx={C} cy={C} r={R * f} fill="none" stroke="var(--radar)" strokeWidth={1} />
          ))}
          <line x1={C} y1={C - R} x2={C} y2={C + R} stroke="var(--radar)" strokeWidth={1} />
          <line x1={C - R} y1={C} x2={C + R} y2={C} stroke="var(--radar)" strokeWidth={1} />
          <circle cx={C} cy={C} r={2.6} fill="var(--text)" />
          {stations.map((station) => {
            const [px, py] = project(origin, station, maxKm);
            return (
              <g key={station.id}>
                <circle cx={px} cy={py} r={7} fill={dotColor(station.pm25)} opacity={0.16} />
                <circle cx={px} cy={py} r={3.4} fill={dotColor(station.pm25)} />
              </g>
            );
          })}
        </svg>

        <ul className="station-list">
          {stations.map((station) => (
            <li key={station.id} className="station">
              <span className="station-dot" style={{ background: dotColor(station.pm25) }} aria-hidden="true" />
              <span className="station-name">
                {station.name}
                <span className="station-provider">
                  {station.provider}
                  {station.regulatory ? ' · regulatory' : ' · low-cost'}
                </span>
              </span>
              <span className="station-pm">{station.pm25 == null ? '—' : station.pm25.toFixed(1)}</span>
              <span className="station-meta">
                {km(station.distanceKm)}
                {station.lastUpdated ? ` · ${ago(Date.parse(station.lastUpdated))}` : ''}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {demo && <p className="fineprint">Sample monitors are generated for this preview and are not real readings.</p>}
    </section>
  );
}
