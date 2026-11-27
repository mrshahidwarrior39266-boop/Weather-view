import { fetchStations } from './openaq.js';

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'public, max-age=300, s-maxage=600',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/stations') {
      const lat = Number(url.searchParams.get('lat'));
      const lon = Number(url.searchParams.get('lon'));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ stations: [], error: 'lat/lon required' }), {
          status: 400,
          headers: JSON_HEADERS,
        });
      }

      // Round to ~1 km so nearby visitors share a cache entry.
      const cacheKey = new Request(
        `https://stations.cache/${lat.toFixed(2)},${lon.toFixed(2)}`,
        { method: 'GET' },
      );
      const cache = typeof caches !== 'undefined' ? caches.default : null;
      if (cache) {
        const hit = await cache.match(cacheKey);
        if (hit) return hit;
      }

      let body;
      try {
        body = await fetchStations({ lat, lon, key: env.OPENAQ_API_KEY });
      } catch {
        body = { stations: [], configured: Boolean(env.OPENAQ_API_KEY), error: 'upstream' };
      }

      const response = new Response(JSON.stringify(body), { headers: JSON_HEADERS });
      if (cache) {
        try {
          await cache.put(cacheKey, response.clone());
        } catch {
          /* cache write is best-effort */
        }
      }
      return response;
    }

    return env.ASSETS.fetch(request);
  },
};
