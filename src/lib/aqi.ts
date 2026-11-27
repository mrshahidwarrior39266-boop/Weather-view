/**
 * US EPA Air Quality Index, 2024 revision.
 * 40 CFR Part 58, Appendix G, Table 2 (amended 6 March 2024) — the PM2.5
 * annual standard moved 12.0 -> 9.0 µg/m³, so the AQI 50 anchor moved 12.0 ->
 * 9.0 and the hazardous bands were merged. Using the pre-2024 table
 * systematically under-warns; that is the single most common AQI bug.
 *
 * Method: truncate the concentration to the regulatory precision, then
 * linearly interpolate inside the band, then round the index. Never round
 * before truncating.
 */

export type PollutantKey = 'pm2_5' | 'pm10' | 'o3' | 'no2' | 'so2' | 'co';
export type Averaging = 'nowcast' | 'mean8' | 'mean1';

export interface PollutantMeta {
  key: PollutantKey;
  label: string;
  symbol: string;
  field: string;
  unit: 'µg/m³' | 'ppb' | 'ppm';
  dp: number;
}

export const POLLUTANTS: Record<PollutantKey, PollutantMeta> = {
  pm2_5: { key: 'pm2_5', label: 'PM2.5', symbol: 'PM₂.₅', field: 'pm2_5', unit: 'µg/m³', dp: 1 },
  pm10: { key: 'pm10', label: 'PM10', symbol: 'PM₁₀', field: 'pm10', unit: 'µg/m³', dp: 0 },
  o3: { key: 'o3', label: 'Ozone', symbol: 'O₃', field: 'ozone', unit: 'ppb', dp: 0 },
  no2: { key: 'no2', label: 'Nitrogen dioxide', symbol: 'NO₂', field: 'nitrogen_dioxide', unit: 'ppb', dp: 0 },
  so2: { key: 'so2', label: 'Sulfur dioxide', symbol: 'SO₂', field: 'sulphur_dioxide', unit: 'ppb', dp: 0 },
  co: { key: 'co', label: 'Carbon monoxide', symbol: 'CO', field: 'carbon_monoxide', unit: 'ppm', dp: 1 },
};

export const POLLUTANT_ORDER: PollutantKey[] = ['pm2_5', 'pm10', 'o3', 'no2', 'so2', 'co'];

export interface Category {
  index: 1 | 2 | 3 | 4 | 5 | 6;
  label: string;
  short: string;
  color: string;
}

/** Official EPA / AirNow category colours. Used as data ink, never recoloured. */
export const CATEGORIES: Category[] = [
  { index: 1, label: 'Good', short: 'Good', color: '#00E400' },
  { index: 2, label: 'Moderate', short: 'Moderate', color: '#FFFF00' },
  { index: 3, label: 'Unhealthy for sensitive groups', short: 'Sensitive groups', color: '#FF7E00' },
  { index: 4, label: 'Unhealthy', short: 'Unhealthy', color: '#FF0000' },
  { index: 5, label: 'Very unhealthy', short: 'Very unhealthy', color: '#8F3F97' },
  { index: 6, label: 'Hazardous', short: 'Hazardous', color: '#7E0023' },
];

export function categoryFor(aqi: number): Category {
  if (aqi <= 50) return CATEGORIES[0];
  if (aqi <= 100) return CATEGORIES[1];
  if (aqi <= 150) return CATEGORIES[2];
  if (aqi <= 200) return CATEGORIES[3];
  if (aqi <= 300) return CATEGORIES[4];
  return CATEGORIES[5];
}

interface Band {
  aqiLo: number;
  aqiHi: number;
  cLo: number;
  cHi: number;
}

const b = (aqiLo: number, aqiHi: number, cLo: number, cHi: number): Band => ({ aqiLo, aqiHi, cLo, cHi });

const PM25: Band[] = [
  b(0, 50, 0.0, 9.0),
  b(51, 100, 9.1, 35.4),
  b(101, 150, 35.5, 55.4),
  b(151, 200, 55.5, 125.4),
  b(201, 300, 125.5, 225.4),
  b(301, 500, 225.5, 325.4),
];

const PM10: Band[] = [
  b(0, 50, 0, 54),
  b(51, 100, 55, 154),
  b(101, 150, 155, 254),
  b(151, 200, 255, 354),
  b(201, 300, 355, 424),
  b(301, 500, 425, 604),
];

const O3_8H: Band[] = [
  b(0, 50, 0.0, 0.054),
  b(51, 100, 0.055, 0.07),
  b(101, 150, 0.071, 0.085),
  b(151, 200, 0.086, 0.105),
  b(201, 300, 0.106, 0.2),
  b(301, 500, 0.205, 0.404),
];

const O3_1H: Band[] = [
  b(101, 150, 0.125, 0.164),
  b(151, 200, 0.165, 0.204),
  b(201, 300, 0.205, 0.404),
  b(301, 500, 0.405, 0.604),
];

const CO_8H: Band[] = [
  b(0, 50, 0.0, 4.4),
  b(51, 100, 4.5, 9.4),
  b(101, 150, 9.5, 12.4),
  b(151, 200, 12.5, 15.4),
  b(201, 300, 15.5, 30.4),
  b(301, 500, 30.5, 50.4),
];

const NO2_1H: Band[] = [
  b(0, 50, 0, 53),
  b(51, 100, 54, 100),
  b(101, 150, 101, 360),
  b(151, 200, 361, 649),
  b(201, 300, 650, 1249),
  b(301, 500, 1250, 2049),
];

const SO2_1H: Band[] = [
  b(0, 50, 0, 35),
  b(51, 100, 36, 75),
  b(101, 150, 76, 185),
  b(151, 200, 186, 304),
  b(201, 300, 305, 604),
  b(301, 500, 605, 1004),
];

function bandsFor(key: PollutantKey, averaging: Averaging): Band[] {
  switch (key) {
    case 'pm2_5':
      return PM25;
    case 'pm10':
      return PM10;
    case 'o3':
      return averaging === 'mean1' ? O3_1H : O3_8H;
    case 'co':
      return CO_8H;
    case 'no2':
      return NO2_1H;
    case 'so2':
      return SO2_1H;
  }
}

/** Regulatory truncation precision per pollutant, in the index unit. */
const INDEX_DP: Record<PollutantKey, number> = {
  pm2_5: 1,
  pm10: 0,
  o3: 3,
  co: 1,
  no2: 0,
  so2: 0,
};

const MOLAR_MASS: Record<'o3' | 'no2' | 'so2' | 'co', number> = {
  o3: 48.0,
  no2: 46.0055,
  so2: 64.066,
  co: 28.01,
};

/** Volume of one mole of ideal gas at 25 °C, 1013 hPa, in litres. */
const MOLAR_VOLUME = 24.45;

export function truncate(value: number, dp: number): number {
  const f = Math.pow(10, dp);
  return Math.trunc(value * f) / f;
}

export function round(value: number, dp = 0): number {
  const f = Math.pow(10, dp);
  return Math.round(value * f) / f;
}

/**
 * Convert µg/m³ into the unit the AQI table is written in:
 * µg/m³ for particulates, **ppm** for ozone and CO, **ppb** for NO₂ and SO₂.
 * Getting this wrong is invisible until a real reading arrives: ozone in ppb
 * compared against a ppm table extrapolates straight to 500.
 * Rounded to 6 dp so a round-trip cannot land at 52.9999 and truncate down.
 */
export function toIndexUnit(key: PollutantKey, ugm3: number): number {
  if (key === 'o3' || key === 'co') {
    return round((ugm3 * MOLAR_VOLUME) / (MOLAR_MASS[key] * 1000), 6);
  }
  if (key === 'no2' || key === 'so2') {
    return round((ugm3 * MOLAR_VOLUME) / MOLAR_MASS[key], 6);
  }
  return ugm3;
}

/** Convert µg/m³ to the unit we show a person: ppb for ozone, ppm for CO. */
export function toDisplayUnit(key: PollutantKey, ugm3: number): number {
  const dp = POLLUTANTS[key].dp;
  if (key === 'o3' || key === 'no2' || key === 'so2') {
    return round((ugm3 * MOLAR_VOLUME) / MOLAR_MASS[key], dp);
  }
  if (key === 'co') {
    return round((ugm3 * MOLAR_VOLUME) / (MOLAR_MASS.co * 1000), dp);
  }
  return round(ugm3, dp);
}

/** Sub-index for one pollutant, from a concentration in µg/m³. */
export function indexFor(key: PollutantKey, ugm3: number | null, averaging: Averaging): number {
  if (ugm3 == null || !Number.isFinite(ugm3) || ugm3 < 0) return 0;
  const bands = bandsFor(key, averaging);
  const raw = toIndexUnit(key, ugm3);
  const c = truncate(raw, INDEX_DP[key]);

  // The 1-hour ozone table starts at 0.125 ppm — below that the sub-index is
  // undefined, not Hazardous. EPA falls back to the 8-hour index there.
  if (c < bands[0].cLo) return 0;

  for (const band of bands) {
    if (c > band.cHi) continue;
    const span = band.cHi - band.cLo;
    if (span <= 0) return band.aqiHi;
    const index = band.aqiLo + ((band.aqiHi - band.aqiLo) * (c - band.cLo)) / span;
    return Math.min(500, Math.round(index));
  }

  // Above the table: extend the final slope, then cap for display.
  const last = bands[bands.length - 1];
  const slope = (last.aqiHi - last.aqiLo) / (last.cHi - last.cLo);
  return Math.min(500, Math.round(last.aqiHi + (c - last.cHi) * slope));
}

/** EPA PM NowCast: 12-hour weighted average, weight falls as air gets steadier. */
export function nowcast(series: (number | null)[], idx: number): number | null {
  const recent: number[] = [];
  const day: number[] = [];
  for (let i = 0; i < 24; i++) {
    const v = series[idx - i];
    if (v == null || !Number.isFinite(v)) break;
    day.push(v);
    if (i < 12) recent.push(v);
  }
  if (recent.length === 0) return null;
  if (recent.length < 6) return recent[0];

  const range = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
  const r24 = range(day);
  const w = r24 > 0 ? Math.min(1, Math.max(0.5, range(recent) / r24)) : 1;

  let num = 0;
  let den = 0;
  for (let i = 0; i < recent.length; i++) {
    const weight = Math.pow(w, i);
    num += weight * recent[i];
    den += weight;
  }
  return round(num / den, 2);
}

export function mean(series: (number | null)[], idx: number, hours: number): number | null {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < hours; i++) {
    const v = series[idx - i];
    if (v == null || !Number.isFinite(v)) continue;
    sum += v;
    n++;
  }
  return n === 0 ? null : sum / n;
}

export interface PollutantReading {
  key: PollutantKey;
  label: string;
  symbol: string;
  value: number | null;
  unit: string;
  index: number;
  averaging: string;
}

export const AVERAGING_LABEL: Record<Averaging, string> = {
  nowcast: 'NowCast 12 h',
  mean8: '8-hour mean',
  mean1: '1-hour',
};

/* ------------------------------------------------------------------ */
/* Plain-language guidance, from EPA's pollutant-specific activity copy */
/* ------------------------------------------------------------------ */

export type Sensitivity = 'general' | 'sensitive';

const VERDICT: Record<number, string> = {
  1: 'Good to go out',
  2: 'Fine for most people',
  3: 'Sensitive groups should ease off',
  4: 'Cut back on outdoor exertion',
  5: 'Stay in if you can',
  6: 'Stay indoors',
};

export function verdict(cat: Category, sensitive: Sensitivity): string {
  if (sensitive === 'sensitive') {
    const sensitiveVerdict: Record<number, string> = {
      1: 'Good to go out',
      2: 'Fine, but watch for symptoms',
      3: 'Shorten time outside',
      4: 'Avoid long or intense exertion',
      5: 'Avoid outdoor activity',
      6: 'Stay indoors',
    };
    return sensitiveVerdict[cat.index];
  }
  return VERDICT[cat.index];
}

/** One sentence that explains why, named to the pollutant driving the number. */
export function reason(key: PollutantKey, cat: Category): string {
  const pollutant = POLLUTANTS[key].symbol;
  switch (key) {
    case 'pm2_5':
    case 'pm10':
      return cat.index <= 2
        ? `${pollutant} particles are low right now.`
        : `${pollutant} particles are the main problem — they reach deep into the lungs.`;
    case 'o3':
      return cat.index <= 2
        ? `${pollutant} is the highest of the six, but still low.`
        : `${pollutant} is driving it. Ozone peaks mid-afternoon and masks do not filter it.`;
    case 'no2':
      return cat.index <= 2
        ? `${pollutant} from traffic is the highest, but still low.`
        : `${pollutant} from traffic is driving it — worst near busy roads.`;
    case 'so2':
      return `${pollutant} is driving it; people with asthma should take it seriously.`;
    case 'co':
      return `${pollutant} is driving it; people with heart conditions are most at risk.`;
  }
}

export function adviceFor(key: PollutantKey, cat: Category, sensitive: Sensitivity): string {
  const i = cat.index;
  if (key === 'pm2_5' || key === 'pm10') {
    if (i === 1) return 'A great day to be active outside.';
    if (i === 2) return sensitive === 'sensitive'
      ? 'Consider shorter or less intense activity outdoors.'
      : 'Unusually sensitive people might notice it; everyone else is fine.';
    if (i === 3) return sensitive === 'sensitive'
      ? 'Shorten or reduce intensity, take more breaks, and keep reliever medication handy.'
      : 'Fine for most people. Sensitive groups should take it easier.';
    if (i === 4) return sensitive === 'sensitive'
      ? 'Avoid long or intense outdoor activity. Move it indoors.'
      : 'Reduce long or intense outdoor activity; take more breaks.';
    if (i === 5) return sensitive === 'sensitive'
      ? 'Avoid all outdoor physical activity.'
      : 'Avoid long or intense exertion outdoors.';
    return 'Everyone should avoid outdoor physical activity. Stay indoors, keep activity low, run a HEPA filter if you have one.';
  }
  if (key === 'o3') {
    if (i <= 2) return 'Ozone is low. Early morning is still the cleanest window.';
    if (i === 3) return sensitive === 'sensitive'
      ? 'Shift outdoor exercise to the morning; ozone climbs through the afternoon.'
      : 'Consider moving hard exercise to the morning.';
    if (i === 4) return sensitive === 'sensitive'
      ? 'No long or intense outdoor activity; go indoors if you can.'
      : 'Reduce long or intense outdoor activity, especially in the afternoon.';
    return 'Avoid outdoor exertion. Masks do not filter ozone — only distance from the source or staying indoors helps.';
  }
  if (key === 'no2') {
    if (i <= 2) return 'Traffic pollution is low.';
    if (i === 3) return sensitive === 'sensitive'
      ? 'Limit prolonged exertion, especially near busy roads.'
      : 'Worth avoiding hard efforts right beside heavy traffic.';
    if (i === 4) return sensitive === 'sensitive'
      ? 'Avoid prolonged outdoor exertion near roadways.'
      : 'Limit prolonged exertion, especially near busy roads.';
    return 'Avoid outdoor exertion, especially near roadways.';
  }
  if (key === 'so2') {
    if (i <= 2) return 'Sulfur dioxide is low.';
    if (i === 3) return sensitive === 'sensitive'
      ? 'People with asthma should limit outdoor exertion.'
      : 'Asthma sufferers should take it easier outdoors.';
    return 'People with asthma should avoid outdoor exertion.';
  }
  if (i <= 2) return 'Carbon monoxide is low.';
  return 'People with heart disease should limit outdoor exertion.';
}

export const EPA_NOTE =
  'US EPA AQI, 2024 breakpoints (40 CFR Part 58 App. G). PM uses a 12-hour NowCast, ozone and CO use 8-hour means, NO₂ and SO₂ use 1-hour values. Concentrations are truncated before interpolation, as the method requires.';
