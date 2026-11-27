import { useEffect, useRef, useState } from 'react';
import { Hero } from './components/Hero';
import { Stations } from './components/Stations';
import { Timeline } from './components/Timeline';
import { TopBar } from './components/TopBar';
import { WhyPanel } from './components/WhyPanel';
import { useAir } from './hooks/useAir';
import type { Place } from './lib/air';

export default function App() {
  const air = useAir();
  const { snapshot } = air;
  const sentinel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting), {
      rootMargin: '-64px 0px 0px 0px',
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [snapshot]);

  return (
    <div className="app">
      <TopBar
        onSelect={(place: Place) => air.choose(place)}
        onLocate={() => void air.locate()}
        mini={snapshot ? { aqi: snapshot.aqi, show: scrolled } : null}
      />

      <main className="page">
        {!snapshot && <Boot status={air.status} error={air.error} onRetry={air.refresh} />}

        {snapshot && (
          <>
            <Hero snapshot={snapshot} mode={air.mode} sensitive={air.sensitive} stale={air.stale} />
            <div ref={sentinel} className="sentinel" aria-hidden="true" />
            {/* Keyed by place so the scrubber resets to "now" when the city changes. */}
            <Timeline
              key={`${snapshot.place.lat},${snapshot.place.lon}`}
              hours={snapshot.hours}
              nowIdx={snapshot.nowIdx}
            />
            <WhyPanel snapshot={snapshot} sensitive={air.sensitive} setSensitive={air.setSensitive} />
            <Stations stations={snapshot.stations} origin={snapshot.place} configured={snapshot.stationsConfigured} />
          </>
        )}
      </main>

      <footer className="foot">
        <span>EPA 2024 AQI · PM NowCast · not regulatory-grade</span>
        <span className="foot-links">
          <a href="https://open-meteo.com/en/docs/air-quality-api" target="_blank" rel="noreferrer">
            Open-Meteo / CAMS
          </a>
          <a href="https://explore.openaq.org" target="_blank" rel="noreferrer">
            OpenAQ
          </a>
          <a href="?demo=1">Demo monitors</a>
        </span>
      </footer>
    </div>
  );
}

function Boot({ status, error, onRetry }: { status: string; error: string | null; onRetry: () => void }) {
  if (status === 'error') {
    return (
      <div className="card boot-error">
        <h1 className="section-title">Could not load air quality</h1>
        <p className="section-sub">{error ?? 'The data source did not respond.'}</p>
        <button className="ghost-btn" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="boot" aria-busy="true">
      <div className="sk sk-place" />
      <div className="sk sk-scale" />
      <div className="sk sk-num" />
      <p className="boot-note">{status === 'boot' ? 'Finding your air…' : 'Reading the model…'}</p>
    </div>
  );
}
