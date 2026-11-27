/**
 * OpenAQ v3 station lookup. Runs server-side only: OpenAQ's CORS preflight
 * fails in browsers, and the API key must never reach the client.
 *
 * Deliberately forgiving — any upstream shape change returns an empty station
 * list so the model layer still renders. A missing station layer is a smaller
 * failure than a blank page.
 */

const API = 'https://api.openaq.org/v3';

const toRad = (d) => (d * Math.PI) / 180;

export function haversineKm(aLat, aLon, bLat, bLon) {
  const R = 6371;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

async function getJson(url, key, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'X-API-Key': key, accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function pickPm25(payload) {
  if (!payload || !Array.isArray(payload.results)) return { value: null, at: null };
  for (const row of payload.results) {
    const name = row?.parameter?.name ?? row?.parameter?.displayName ?? '';
    if (String(name).toLowerCase() === 'pm25') {
      const value = typeof row.value === 'number' ? row.value : Number(row.value);
      return {
        value: Number.isFinite(value) ? value : null,
        at: row?.datetime?.utc ?? row?.datetime?.local ?? null,
      };
    }
  }
  return { value: null, at: null };
}

export async function fetchStations({ lat, lon, key }) {
  if (!key) return { stations: [], configured: false };

  const radius = 25000;
  const list = await getJson(
    `${API}/locations?coordinates=${lat},${lon}&radius=${radius}&limit=24&order_by=distance`,
    key,
  );

  const results = Array.isArray(list?.results) ? list.results : [];
  if (results.length === 0) return { stations: [], configured: true };

  const mapped = results
    .map((location) => {
      const c = location?.coordinates ?? {};
      const sLat = Number(c.latitude);
      const sLon = Number(c.longitude);
      // OpenAQ's `distance` has come back in both metres and kilometres; the
      // coordinates are always there, so measure it ourselves.
      const distanceKm = haversineKm(lat, lon, sLat, sLon);
      return {
        id: String(location?.id ?? `${sLat},${sLon}`),
        name: location?.name ?? 'Unnamed monitor',
        provider: location?.provider?.name ?? location?.locality ?? 'OpenAQ',
        lat: sLat,
        lon: sLon,
        distanceKm,
        regulatory: Boolean(location?.isMonitor),
        pm25: null,
        lastUpdated: location?.datetimeLast?.utc ?? location?.lastUpdated ?? null,
      };
    })
    .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 6);

  const detailed = await Promise.all(
    mapped.map(async (station) => {
      const latest = await getJson(`${API}/locations/${station.id}/latest`, key);
      const { value, at } = pickPm25(latest);
      return { ...station, pm25: value, lastUpdated: at ?? station.lastUpdated };
    }),
  );

  return { stations: detailed, configured: true };
}
