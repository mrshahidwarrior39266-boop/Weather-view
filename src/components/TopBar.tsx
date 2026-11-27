import { useEffect, useRef, useState, type FormEvent } from 'react';
import { searchPlaces, type Place } from '../lib/air';

interface Props {
  onSelect: (place: Place) => void;
  onLocate: () => void;
  mini: { aqi: number; show: boolean } | null;
}

export function TopBar({ onSelect, onLocate, mini }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (form.current && !form.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || query.trim().length < 2) return;
    setBusy(true);
    try {
      const found = await searchPlaces(query);
      setResults(found);
      setOpen(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href="/" aria-label="Air home">
          <span className="brand-mark" aria-hidden="true" />
          Air
        </a>

        {mini && (
          <span className="mini" data-show={mini.show || undefined} aria-hidden={!mini.show}>
            <span className="mini-dot" style={{ background: `var(--mini-${Math.min(6, Math.ceil(mini.aqi / 50) || 1)})` }} />
            <span className="mini-num">{mini.aqi}</span>
          </span>
        )}

        <div className="topbar-actions">
          <form ref={form} className="search" role="search" onSubmit={submit}>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search a city"
              aria-label="Search for a city"
              autoComplete="off"
              spellCheck={false}
            />
            <button type="submit" className="search-go" aria-label="Search" disabled={busy}>
              ↵
            </button>
            {open && (
              <div className="results" role="listbox" aria-label="Search results">
                {results.length === 0 && <p className="results-empty">No match</p>}
                {results.map((place) => (
                  <button
                    key={`${place.lat},${place.lon}`}
                    role="option"
                    aria-selected={false}
                    className="result"
                    onClick={() => {
                      onSelect(place);
                      setOpen(false);
                      setQuery('');
                    }}
                  >
                    {place.name}
                  </button>
                ))}
              </div>
            )}
          </form>

          <button className="icon-btn" onClick={onLocate} aria-label="Use my location" title="Use my location">
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
              <circle cx="10" cy="10" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <circle cx="10" cy="10" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.55" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
