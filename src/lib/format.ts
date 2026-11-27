const nf = (dp: number) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });

const cache = new Map<number, Intl.NumberFormat>();
export function num(value: number, dp = 0): string {
  let f = cache.get(dp);
  if (!f) {
    f = nf(dp);
    cache.set(dp, f);
  }
  return f.format(value);
}

/** Open-Meteo returns local wall-clock strings without an offset. */
export function clockOf(local: string): string {
  return local.slice(11, 16);
}

export function epochOf(local: string, utcOffsetSeconds: number): number {
  return Date.parse(`${local}:00Z`) - utcOffsetSeconds * 1000;
}

export function ago(epoch: number, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - epoch) / 60000));
  if (mins < 1) return 'just now';
  if (mins === 1) return '1 min ago';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

export function weekday(local: string): string {
  const d = new Date(`${local}:00Z`);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()];
}

export function km(value: number): string {
  if (value < 1) return `${Math.round(value * 1000)} m`;
  if (value < 10) return `${value.toFixed(1)} km`;
  return `${Math.round(value)} km`;
}
