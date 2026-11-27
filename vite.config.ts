import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fetchStations } from './worker/openaq.js';

/**
 * Dev-only mirror of the deployed Worker route so the station layer can be
 * exercised locally with the same URL the browser uses in production.
 */
function stationsApi(openaqKey: string) {
  return {
    name: 'stations-api',
    configureServer(server: { middlewares: { use: Function } }) {
      server.middlewares.use('/api/stations', async (req: any, res: any) => {
        const url = new URL(req.url ?? '', 'http://localhost');
        const lat = Number(url.searchParams.get('lat'));
        const lon = Number(url.searchParams.get('lon'));
        res.setHeader('content-type', 'application/json');
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
          res.statusCode = 400;
          res.end(JSON.stringify({ stations: [], configured: Boolean(openaqKey), error: 'lat/lon required' }));
          return;
        }
        try {
          const body = await fetchStations({ lat, lon, key: openaqKey });
          res.end(JSON.stringify(body));
        } catch {
          res.end(JSON.stringify({ stations: [], configured: Boolean(openaqKey), error: 'upstream' }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), stationsApi(env.OPENAQ_API_KEY ?? '')],
    server: { host: '0.0.0.0', port: 3000, strictPort: false },
    build: { target: 'es2020', assetsInlineLimit: 2048 },
  };
});
