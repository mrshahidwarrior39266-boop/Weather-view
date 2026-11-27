import { useCallback, useEffect, useRef, useState } from 'react';
import type { Sensitivity } from '../lib/aqi';
import {
  geolocate,
  loadSnapshot,
  resolveInitialPlace,
  type Place,
  type Snapshot,
} from '../lib/air';

const CACHE_KEY = 'air.snapshot.v1';
const PLACE_KEY = 'air.place.v1';
const SENSITIVE_KEY = 'air.sensitive.v1';
const POLL_MS = 10 * 60 * 1000;

export type LoadMode = 'cold' | 'place' | 'refresh';
export type Status = 'boot' | 'loading' | 'ready' | 'error';

interface Cached {
  snapshot: Snapshot;
  place: Place;
}

function readCache(): Cached | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Cached;
    if (!parsed?.snapshot?.hours?.length || !parsed?.place?.lat) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readSensitivity(): Sensitivity {
  try {
    return localStorage.getItem(SENSITIVE_KEY) === 'sensitive' ? 'sensitive' : 'general';
  } catch {
    return 'general';
  }
}

function writeCache(snapshot: Snapshot, place: Place) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ snapshot, place }));
    localStorage.setItem(PLACE_KEY, JSON.stringify(place));
  } catch {
    /* storage full or blocked — cache is an optimisation, not a requirement */
  }
}

export function useAir() {
  const cached = useRef<Cached | null>(typeof localStorage !== 'undefined' ? readCache() : null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(cached.current?.snapshot ?? null);
  const [place, setPlace] = useState<Place | null>(cached.current?.place ?? null);
  const [status, setStatus] = useState<Status>(cached.current ? 'ready' : 'boot');
  const [mode, setMode] = useState<LoadMode>(cached.current ? 'refresh' : 'cold');
  const [error, setError] = useState<string | null>(null);
  const [sensitive, setSensitiveState] = useState<Sensitivity>(readSensitivity);
  const [stale, setStale] = useState(false);

  const request = useRef(0);
  const started = useRef(false);

  const run = useCallback(async (target: Place, nextMode: LoadMode) => {
    const id = ++request.current;
    setMode(nextMode);
    setStatus((s) => (s === 'ready' ? s : 'loading'));
    setError(null);
    try {
      const demo =
        typeof location !== 'undefined' && new URLSearchParams(location.search).get('demo') === '1';
      const next = await loadSnapshot(target, { demo });
      if (id !== request.current) return;
      setSnapshot(next);
      setPlace(target);
      setStatus('ready');
      setStale(false);
      writeCache(next, target);
    } catch (err) {
      if (id !== request.current) return;
      setError(err instanceof Error ? err.message : 'Could not load air quality');
      setStatus((s) => (s === 'ready' ? s : 'error'));
      setStale(true);
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    if (cached.current) {
      // Warm start: paint the stored snapshot immediately, then revalidate.
      void run(cached.current.place, 'refresh');
      return;
    }

    void (async () => {
      setStatus('loading');
      const initial = await resolveInitialPlace();
      void run(initial, 'cold');
    })();
  }, [run]);

  useEffect(() => {
    if (!place) return;
    const timer = setInterval(() => void run(place, 'refresh'), POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void run(place, 'refresh');
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [place, run]);

  const choose = useCallback(
    (next: Place) => {
      void run(next, 'place');
    },
    [run],
  );

  const refresh = useCallback(() => {
    if (place) void run(place, 'refresh');
  }, [place, run]);

  const locate = useCallback(async () => {
    const found = await geolocate();
    if (found) choose(found);
  }, [choose]);

  const setSensitive = useCallback((value: Sensitivity) => {
    setSensitiveState(value);
    try {
      localStorage.setItem(SENSITIVE_KEY, value);
    } catch {
      /* ignore */
    }
  }, []);

  return { snapshot, status, mode, error, stale, sensitive, setSensitive, choose, refresh, locate };
}
