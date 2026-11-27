import { fetchStations } from '../worker/openaq.js';

/**
 * Vercel counterpart of the Worker's /api/stations route. Same job: keep the
 * OpenAQ key on the server, since its CORS preflight fails in browsers.
 */
export default async function handler(req, res) {
  const lat = Number(req.query?.lat);
  const lon = Number(req.query?.lon);
  const key = process.env.OPENAQ_API_KEY ?? '';

  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'public, max-age=300, s-maxage=600');

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    res.status(400).json({ stations: [], configured: Boolean(key), error: 'lat/lon required' });
    return;
  }

  try {
    res.status(200).json(await fetchStations({ lat, lon, key }));
  } catch {
    res.status(200).json({ stations: [], configured: Boolean(key), error: 'upstream' });
  }
}
