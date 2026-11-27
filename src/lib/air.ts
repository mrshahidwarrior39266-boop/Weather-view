import {
  AVERAGING_LABEL,
  POLLUTANTS,
  POLLUTANT_ORDER,
  categoryFor,
  indexFor,
  mean,
  nowcast,
  toDisplayUnit,
  type Averaging,
  type Category,
  type PollutantKey,
  type PollutantReading,
} from './aqi';
import { clockOf, epochOf } from './format';

const AQ_API = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const GEO_API = 'https://geocoding-api.open-meteo.com/v1/search';

export interface Place {
  name: string;
  lat: number;
  lon: number;
}

export interface HourPoint {
  local: string;
  label: string;
  aqi: number;
  cat: number;
}

export interface Station {
  id: string;
  name: string;
  provider: string;
  lat: number;
  lon: number;
  distanceKm: number;
  regulatory: boolean;
  pm25: number | null;
  lastUpdated: string | null;
  demo?: boolean;
}

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface Confidence {
  level: ConfidenceLevel;
  label: string;
  detail: string;
}

export interface Snapshot {
  place: Place;
  timezone: string;
  utcOffsetSeconds: number;
  observed: string;
  observedEpoch: number;
  fetchedAt: number;
  aqi: number;
  category: Category;
  readings: PollutantReading[];
  primary: PollutantReading;
  hours: HourPoint[];
  nowIdx: number;
  best: { startLocal: string; endLocal: string; aqi: number } | null;
  confidence: Confidence;
  stations: Station[];
  stationsConfigured: boolean;
  grid: string;
}

const PAST_HOURS = 24;
const FUTURE_HOURS = 36;

/* ------------------------------------------------------------------ */
/* Fetching                                                            */
/* ------------------------------------------------------------------ */

interface AqResponse {
  latitude: number;
  longitude: number;
  timezone: string;
  utc_offset_seconds: number;
  current: Record<string, number | string>;
  hourly: { time: string[] } & Record<string, (number | null)[]>;
}

async function fetchAir(place: Place): Promise<AqResponse> {
  const url = new URL(AQ_API);
  url.searchParams.set('latitude', place.lat.toFixed(4));
  url.searchParams.set('longitude', place.lon.toFixed(4));
  const fields = POLLUTANT_ORDER.map((k) => POLLUTANTS[k].field).join(',');
  url.searchParams.set('current', fields);
  url.searchParams.set('hourly', fields);
  url.searchParams.set('past_days', '2');
  url.searchParams.set('forecast_days', '2');
  url.searchParams.set('timezone', 'auto');

  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Air data unavailable (${res.status})`);
  return (await res.json()) as AqResponse;
}

async function fetchStations(place: Place, demo: boolean): Promise<{ stations: Station[]; configured: boolean }> {
  if (demo) return { stations: demoStations(place.lat, place.lon), configured: true };
  try {
    const res = await fetch(`/api/stations?lat=${place.lat.toFixed(3)}&lon=${place.lon.toFixed(3)}`);
    if (!res.ok) return { stations: [], configured: false };
    const body = (await res.json()) as { stations?: Station[]; configured?: boolean };
    return { stations: Array.isArray(body.stations) ? body.stations : [], configured: Boolean(body.configured) };
  } catch {
    return { stations: [], configured: false };
  }
}

/* ------------------------------------------------------------------ */
/* Snapshot                                                            */
/* ------------------------------------------------------------------ */

function seriesFor(data: AqResponse, key: PollutantKey): (number | null)[] {
  const field = POLLUTANTS[key].field;
  const series = data.hourly[field];
  return Array.isArray(series) ? series : [];
}

function reading(key: PollutantKey, ugm3: number | null, averaging: Averaging): PollutantReading {
  const meta = POLLUTANTS[key];
  return {
    key,
    label: meta.label,
    symbol: meta.symbol,
    value: ugm3 == null ? null : toDisplayUnit(key, ugm3),
    unit: meta.unit,
    index: indexFor(key, ugm3, averaging),
    averaging: AVERAGING_LABEL[averaging],
  };
}

function buildReadings(data: AqResponse, nowIdx: number): PollutantReading[] {
  const at = (key: PollutantKey) => {
    const s = seriesFor(data, key);
    const v = s[nowIdx];
    return v == null || !Number.isFinite(v) ? null : v;
  };

  const pm25 = nowcast(seriesFor(data, 'pm2_5'), nowIdx);
  const pm10 = nowcast(seriesFor(data, 'pm10'), nowIdx);

  // Ozone reports the worse of its 8-hour and 1-hour sub-indices.
  const o3eight = mean(seriesFor(data, 'o3'), nowIdx, 8);
  const o3one = at('o3');
  const o3eightIndex = indexFor('o3', o3eight, 'mean8');
  const o3oneIndex = indexFor('o3', o3one, 'mean1');
  const o3 = o3oneIndex > o3eightIndex ? reading('o3', o3one, 'mean1') : reading('o3', o3eight, 'mean8');

  const co = mean(seriesFor(data, 'co'), nowIdx, 8);

  return [
    reading('pm2_5', pm25, 'nowcast'),
    reading('pm10', pm10, 'nowcast'),
    o3,
    reading('no2', at('no2'), 'mean1'),
    reading('so2', at('so2'), 'mean1'),
    reading('co', co, 'mean8'),
  ].sort((a, b) => b.index - a.index);
}

function hourlyPoint(data: AqResponse, idx: number): HourPoint {
  const time = data.hourly.time[idx];
  let worst = 0;
  for (const key of POLLUTANT_ORDER) {
    const v = seriesFor(data, key)[idx];
    const averaging: Averaging = key === 'o3' || key === 'co' ? 'mean8' : 'mean1';
    worst = Math.max(worst, indexFor(key, v, averaging));
  }
  return { local: time, label: clockOf(time), aqi: worst, cat: categoryFor(worst).index };
}

function bestWindow(hours: HourPoint[], nowIdx: number): Snapshot['best'] {
  const span = Math.min(24, hours.length - nowIdx);
  const len = 3;
  if (span < len) return null;

  let best: { start: number; end: number; aqi: number } | null = null;
  for (let i = nowIdx; i <= nowIdx + span - len; i++) {
    let peak = 0;
    for (let j = i; j < i + len; j++) peak = Math.max(peak, hours[j].aqi);
    if (!best || peak < best.aqi) best = { start: i, end: i + len - 1, aqi: peak };
  }
  if (!best) return null;
  return {
    startLocal: hours[best.start].local,
    endLocal: hours[best.end].local,
    aqi: best.aqi,
  };
}

function stationAgeMinutes(station: Station, now = Date.now()): number {
  if (!station.lastUpdated) return Infinity;
  const t = Date.parse(station.lastUpdated);
  return Number.isFinite(t) ? (now - t) / 60000 : Infinity;
}

function confidenceFor(stations: Station[], now = Date.now()): Confidence {
  const reporting = stations
    .filter((s) => s.pm25 != null && stationAgeMinutes(s, now) <= 90)
    .sort((a, b) => a.distanceKm - b.distanceKm);
  const nearest = reporting[0];

  if (!nearest) {
    const anyMonitor = stations.length > 0;
    return {
      level: 'low',
      label: 'Modelled',
      detail: anyMonitor
        ? 'No monitor nearby has reported in the last 90 minutes, so this is the CAMS model.'
        : 'No regulatory monitor in range — this is the CAMS model, not a measurement.',
    };
  }

  if (nearest.distanceKm <= 5 && nearest.regulatory) {
    return {
      level: 'high',
      label: 'Measured',
      detail: `${nearest.name} (${nearest.distanceKm.toFixed(1)} km) reported ${Math.round(
        stationAgeMinutes(nearest, now),
      )} min ago.`,
    };
  }
  if (nearest.distanceKm <= 15) {
    return {
      level: 'medium',
      label: 'Nearby monitor',
      detail: `${nearest.name} is ${nearest.distanceKm.toFixed(1)} km away${
        nearest.regulatory ? '' : ' and is a low-cost sensor'
      }, last report ${Math.round(stationAgeMinutes(nearest, now))} min ago.`,
    };
  }
  return {
    level: 'low',
    label: 'Modelled',
    detail: `The nearest reporting monitor is ${nearest.distanceKm.toFixed(
      0,
    )} km away, so the model is doing most of the work here.`,
  };
}

export async function loadSnapshot(place: Place, opts: { demo?: boolean } = {}): Promise<Snapshot> {
  const [data, stationData] = await Promise.all([fetchAir(place), fetchStations(place, Boolean(opts.demo))]);

  const times = data.hourly.time ?? [];
  if (times.length === 0) throw new Error('No hourly data returned');

  const currentTime = String(data.current?.time ?? '');
  let nowIdx = times.lastIndexOf(currentTime);
  if (nowIdx < 0) {
    nowIdx = times.findIndex((t) => t > currentTime);
    nowIdx = nowIdx < 0 ? times.length - 1 : Math.max(0, nowIdx - 1);
  }

  const first = Math.max(0, nowIdx - PAST_HOURS);
  const last = Math.min(times.length - 1, nowIdx + FUTURE_HOURS);
  const hours: HourPoint[] = [];
  for (let i = first; i <= last; i++) hours.push(hourlyPoint(data, i));
  const localNow = nowIdx - first;

  const readings = buildReadings(data, nowIdx);
  const primary = readings[0];
  const aqi = primary.index;

  const observed = times[nowIdx] ?? currentTime;
  const offset = data.utc_offset_seconds ?? 0;

  return {
    place: { name: place.name, lat: place.lat, lon: place.lon },
    timezone: data.timezone ?? 'UTC',
    utcOffsetSeconds: offset,
    observed,
    observedEpoch: epochOf(observed, offset),
    fetchedAt: Date.now(),
    aqi,
    category: categoryFor(aqi),
    readings,
    primary,
    hours,
    nowIdx: localNow,
    best: bestWindow(hours, localNow),
    confidence: confidenceFor(stationData.stations),
    stations: stationData.stations,
    stationsConfigured: stationData.configured,
    grid: 'CAMS 11–40 km grid',
  };
}

/* ------------------------------------------------------------------ */
/* Geocoding and initial location                                      */
/* ------------------------------------------------------------------ */

export async function searchPlaces(query: string): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = new URL(GEO_API);
  url.searchParams.set('name', q);
  url.searchParams.set('count', '5');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');
  const res = await fetch(url);
  if (!res.ok) return [];
  const body = (await res.json()) as {
    results?: { name: string; latitude: number; longitude: number; admin1?: string; country_code?: string }[];
  };
  return (body.results ?? []).map((r) => ({
    name: [r.name, r.admin1, r.country_code].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }));
}

const TZ_CITIES: Record<string, Place> = {
  'Europe/London': { name: 'London', lat: 51.5072, lon: -0.1276 },
  'Europe/Berlin': { name: 'Berlin', lat: 52.52, lon: 13.405 },
  'Europe/Paris': { name: 'Paris', lat: 48.8566, lon: 2.3522 },
  'Europe/Madrid': { name: 'Madrid', lat: 40.4168, lon: -3.7038 },
  'Europe/Rome': { name: 'Rome', lat: 41.9028, lon: 12.4964 },
  'Europe/Warsaw': { name: 'Warsaw', lat: 52.2297, lon: 21.0122 },
  'America/New_York': { name: 'New York', lat: 40.7128, lon: -74.006 },
  'America/Chicago': { name: 'Chicago', lat: 41.8781, lon: -87.6298 },
  'America/Denver': { name: 'Denver', lat: 39.7392, lon: -104.9903 },
  'America/Los_Angeles': { name: 'Los Angeles', lat: 34.0522, lon: -118.2437 },
  'America/Sao_Paulo': { name: 'São Paulo', lat: -23.5505, lon: -46.6333 },
  'Asia/Tokyo': { name: 'Tokyo', lat: 35.6762, lon: 139.6503 },
  'Asia/Shanghai': { name: 'Shanghai', lat: 31.2304, lon: 121.4737 },
  'Asia/Kolkata': { name: 'Delhi', lat: 28.6139, lon: 77.209 },
  'Asia/Dubai': { name: 'Dubai', lat: 25.2048, lon: 55.2708 },
  'Australia/Sydney': { name: 'Sydney', lat: -33.8688, lon: 151.2093 },
  'Africa/Johannesburg': { name: 'Johannesburg', lat: -26.2041, lon: 28.0473 },
};

function timezoneFallback(): Place {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TZ_CITIES[tz]) return TZ_CITIES[tz];
  } catch {
    /* ignore */
  }
  return { name: 'London', lat: 51.5072, lon: -0.1276 };
}

export function geolocate(): Promise<Place | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
    let settled = false;
    const done = (value: Place | null) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    const timer = setTimeout(() => done(null), 8000);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer);
        done({
          name: 'My location',
          lat: Number(pos.coords.latitude.toFixed(4)),
          lon: Number(pos.coords.longitude.toFixed(4)),
        });
      },
      () => {
        clearTimeout(timer);
        done(null);
      },
      { timeout: 8000, maximumAge: 10 * 60 * 1000, enableHighAccuracy: false },
    );
  });
}

export async function resolveInitialPlace(): Promise<Place> {
  return (await geolocate()) ?? timezoneFallback();
}

/* ------------------------------------------------------------------ */
/* Demo monitors — only ever shown with an explicit ?demo=1             */
/* ------------------------------------------------------------------ */

export function demoStations(lat: number, lon: number): Station[] {
  const now = Date.now();
  const spec = [
    { name: 'Riverside Park', provider: 'Sample city network', km: 1.2, bearing: 38, pm25: 7.4, age: 8, regulatory: true },
    { name: 'Primary school', provider: 'Sample community sensors', km: 2.8, bearing: 122, pm25: 11.2, age: 22, regulatory: false },
    { name: 'Ring road north', provider: 'Sample traffic site', km: 4.6, bearing: 210, pm25: 9.1, age: 41, regulatory: true },
    { name: 'City background', provider: 'Sample reference', km: 9.4, bearing: 300, pm25: 14.8, age: 130, regulatory: true },
  ];
  return spec.map((s, i) => {
    const rad = (s.bearing * Math.PI) / 180;
    const dLat = (s.km / 111) * Math.cos(rad);
    const dLon = (s.km / (111 * Math.cos((lat * Math.PI) / 180))) * Math.sin(rad);
    return {
      id: `demo-${i}`,
      name: s.name,
      provider: s.provider,
      lat: lat + dLat,
      lon: lon + dLon,
      distanceKm: s.km,
      regulatory: s.regulatory,
      pm25: s.pm25,
      lastUpdated: new Date(now - s.age * 60000).toISOString(),
      demo: true,
    };
  });
}
