# Air

Urban air quality that shows its work.

Most AQI apps give you a number and a colour, then leave you to guess why three apps
disagree about the same street. Air answers one question — *is it okay to go outside
right now, and why?* — and then lets you check the answer: the pollutant driving the
number, how it was averaged, which monitor or model produced it, and how old it is.

## What it does

- **One nowcast** with an honest confidence badge: *Measured*, *Nearby monitor*, or *Modelled*.
- **Why this number** — sub-indices for PM2.5, PM10, O₃, NO₂, SO₂ and CO, each with its
  averaging window, plus a per-source ledger.
- **Cleanest stretch** — the best three-hour window in the next 24 hours.
- **36-hour timeline** you can scrub, with observed and forecast hours distinguished.
- **Nearby monitors** — distance, operator, freshness, and a radar plot.
- **Pollutant-specific advice**, toggled for general or sensitive groups.

No accounts, no database, no tracking. The last place, its snapshot and the advice
toggle live in `localStorage`; colours follow the system theme.

## Run it

```sh
npm install
npm run dev      # http://localhost:3000
npm test         # AQI engine tests
npm run build    # typecheck + production build
```

Optional ground-truth layer: copy `.env.example` to `.env` and add a free
[OpenAQ](https://explore.openaq.org/register) key. Without it the app runs on the
CAMS model and says so. `?demo=1` shows the full monitor UI with clearly labelled
sample data.

## Data and method

| Layer | Source | Notes |
| --- | --- | --- |
| Model + forecast | [Open-Meteo Air Quality](https://open-meteo.com/en/docs/air-quality-api) (Copernicus CAMS) | No key, hourly, 5-day horizon |
| Monitors | [OpenAQ v3](https://docs.openaq.org) | Server-side proxy only; CORS blocks browser calls |
| Index | US EPA AQI, **2024** breakpoints | 40 CFR Part 58 App. G |
| Advice | EPA pollutant-specific activity guidance | Per-pollutant, not one generic string |

The AQI is computed here, not taken from a provider, so it can be decomposed:
concentrations are truncated to regulatory precision, linearly interpolated inside
the band, and the index is the worst sub-index. PM uses EPA **NowCast** (12-hour
weighted mean); ozone reports the worse of its 8-hour and 1-hour index; CO uses an
8-hour mean; NO₂ and SO₂ use 1-hour values.

### Known limits

- CAMS is a model grid (11 km Europe, 40 km globally). It smooths out street-scale
  hotspots; that is exactly why the confidence badge exists.
- Low-cost sensors are not regulatory instruments. A monitor within 5 km gets
  *Measured*, but "measured" is not "compliance-grade".
- Only the US EPA scale is implemented. EAQI and DAQI are deliberately out of scope
  for now — mixing scales without labels is how AQI apps lose trust.
- Not a medical device and not a substitute for official alerts.

## House style

The motion is deliberately small: 110–200 ms state changes on `transform` and
`opacity` only, a 1 s count-up that runs once per location (never on a refresh),
and a scrub that writes to the DOM directly so a 60 fps drag costs zero React
renders. Motion is opt-in under `prefers-reduced-motion`.

## Deploy

**Vercel.** Import the repo at [vercel.com/new](https://vercel.com/new) — the Vite
preset builds `dist/` and deploys it. `api/stations.js` is the serverless
counterpart of the station proxy; add `OPENAQ_API_KEY` under *Project → Settings →
Environment Variables*, then redeploy to turn the badge from *Modelled* to
*Measured*.

**Freebuff Sites.** `deploy.json` targets it directly: static assets from `dist/`
plus the Worker in `worker/index.js`, which serves `/api/stations` and falls through
to `ASSETS`. Add `OPENAQ_API_KEY` as a project secret there too.

Any static host works, but `/api/stations` needs a serverless route — without one
the page runs on the model alone and says so.

## Credits

Air quality data by [Open-Meteo](https://open-meteo.com) and
[Copernicus CAMS](https://atmosphere.copernicus.eu). Station data by
[OpenAQ](https://openaq.org). AQI method by the
[US EPA](https://www.airnow.gov/aqi/aqi-basics/).
