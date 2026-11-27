import test from 'node:test';
import assert from 'node:assert/strict';
// Node strips TypeScript types on import, so the source is tested directly.
import { categoryFor, indexFor, mean, nowcast, truncate } from '../src/lib/aqi.ts';

/** 1 ppb of a gas = MW / 24.45 µg/m³ at 25 °C. */
const ppbToUg = (ppb, mw) => (ppb * mw) / 24.45;
/** 1 ppm = 1000 ppb — ozone and CO tables are written in ppm. */
const ppmToUg = (ppm, mw) => (ppm * mw * 1000) / 24.45;

test('PM2.5 uses the 2024 breakpoints', () => {
  assert.equal(indexFor('pm2_5', 0, 'nowcast'), 0);
  assert.equal(indexFor('pm2_5', 9.0, 'nowcast'), 50);
  assert.equal(indexFor('pm2_5', 9.1, 'nowcast'), 51);
  assert.equal(indexFor('pm2_5', 35.4, 'nowcast'), 100);
  assert.equal(indexFor('pm2_5', 35.5, 'nowcast'), 101);
  assert.equal(indexFor('pm2_5', 55.4, 'nowcast'), 150);
  assert.equal(indexFor('pm2_5', 125.5, 'nowcast'), 201);
  assert.equal(indexFor('pm2_5', 225.5, 'nowcast'), 301);
  assert.equal(indexFor('pm2_5', 325.4, 'nowcast'), 500);
});

test('concentrations are truncated, not rounded, before lookup', () => {
  assert.equal(truncate(9.06, 1), 9);
  assert.equal(indexFor('pm2_5', 9.06, 'nowcast'), 50);
  assert.equal(indexFor('pm2_5', 9.19, 'nowcast'), 51);
});

test('PM10 interpolates across its bands', () => {
  assert.equal(indexFor('pm10', 54, 'nowcast'), 50);
  assert.equal(indexFor('pm10', 55, 'nowcast'), 51);
  assert.equal(indexFor('pm10', 154, 'nowcast'), 100);
});

test('ozone is read in ppm, not ppb', () => {
  // 0.054 ppm = 54 ppb = 106 µg/m³ — the 8-hour Good ceiling.
  assert.equal(indexFor('o3', ppmToUg(0.054, 48), 'mean8'), 50);
  assert.equal(indexFor('o3', ppmToUg(0.055, 48), 'mean8'), 51);
  assert.equal(indexFor('o3', ppmToUg(0.071, 48), 'mean8'), 101);

  // Regression: a real, unremarkable ozone reading used to read as 500.
  const typical = indexFor('o3', 28, 'mean8');
  assert.ok(typical > 5 && typical < 30, `28 µg/m³ ozone should be low, got ${typical}`);
});

test('the 1-hour ozone table does not invent a reading below its floor', () => {
  assert.equal(indexFor('o3', ppmToUg(0.013, 48), 'mean1'), 0);
  assert.equal(indexFor('o3', ppmToUg(0.01, 48), 'mean1'), 0);
  assert.equal(indexFor('o3', ppmToUg(0.125, 48), 'mean1'), 101);
  assert.equal(indexFor('o3', ppmToUg(0.2, 48), 'mean1'), 195);
});

test('NO2, SO2 and CO use their own units', () => {
  const no2 = indexFor('no2', ppbToUg(53, 46.0055), 'mean1');
  assert.ok(Math.abs(no2 - 50) <= 1, `NO2 Good anchor should be ~50, got ${no2}`);

  const so2 = indexFor('so2', ppbToUg(36, 64.066), 'mean1');
  assert.ok(Math.abs(so2 - 51) <= 1, `SO2 should land just over 50, got ${so2}`);

  assert.equal(indexFor('co', ppmToUg(4.4, 28.01), 'mean8'), 50);
  assert.equal(indexFor('co', ppmToUg(9.4, 28.01), 'mean8'), 100);
});

test('categories follow the EPA bands', () => {
  assert.equal(categoryFor(50).index, 1);
  assert.equal(categoryFor(51).index, 2);
  assert.equal(categoryFor(100).index, 2);
  assert.equal(categoryFor(101).index, 3);
  assert.equal(categoryFor(200).index, 4);
  assert.equal(categoryFor(300).index, 5);
  assert.equal(categoryFor(301).index, 6);
  assert.equal(categoryFor(12).color, '#00E400');
});

test('NowCast collapses to the value when air is steady', () => {
  const steady = new Array(30).fill(12);
  assert.equal(nowcast(steady, 29), 12);
});

test('NowCast weights the recent hours when air is changing', () => {
  const rising = [];
  for (let i = 0; i < 30; i++) rising.push(10 + i * 2);
  const value = nowcast(rising, 29);
  const simple = mean(rising, 29, 12);
  assert.ok(value > simple, 'rising air should read above the plain 12-hour mean');
  assert.ok(value < rising[29], 'and below the current hour');
});

test('missing data does not produce a reading', () => {
  assert.equal(indexFor('pm2_5', null, 'nowcast'), 0);
  assert.equal(nowcast([null, null], 1), null);
  assert.equal(mean([null, null], 1, 8), null);
});
