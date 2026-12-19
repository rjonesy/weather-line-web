import type {Preferences} from './preferences.ts';

type Reading = number | undefined;
const known = (n: Reading): n is number => n !== undefined && Number.isFinite(n);
const join = (...values: string[]) => values.join(' · ');
const decimal = (n: number, places: number) => String(Number(n.toFixed(places)));

// Convert the original WeatherKit measurements, before any display rounding.
export function temperatureUnits(celsius: Reading, unit: Preferences['unit']) {
  if (!known(celsius)) return;
  const c = Math.round(celsius) + '°C', f = Math.round(celsius * 9 / 5 + 32) + '°F';
  return unit === 'F' ? join(f, c) : join(c, f);
}

export function rangeUnits(range: {high?: number; low?: number}, unit: Preferences['unit']) {
  const {high, low} = range;
  if (!known(high) || !known(low)) return temperatureUnits(high ?? low, unit);
  const c = Math.round(high) + '° / ' + Math.round(low) + '°C';
  const f = Math.round(high * 9 / 5 + 32) + '° / ' + Math.round(low * 9 / 5 + 32) + '°F';
  return unit === 'F' ? join(f, c) : join(c, f);
}

export function windUnits(kmh: Reading, unit: Preferences['wind']) {
  if (!known(kmh)) return;
  const mph = Math.round(kmh / 1.609344) + ' mph', metric = Math.round(kmh) + ' km/h';
  return join(...(unit === 'mph' ? [mph, metric] : [metric, mph]), decimal(kmh / 3.6, 1) + ' m/s');
}

export function rainUnits(mm: Reading, unit: Preferences['rain'], rate = false) {
  if (!known(mm)) return;
  const amount = (n: number) => n > 0 && n < 0.005 ? '<0.01' : decimal(n, 2);
  const suffix = rate ? '/h' : '';
  const inches = amount(mm / 25.4) + ' in' + suffix, metric = amount(mm) + ' mm' + suffix;
  return unit === 'in' ? join(inches, metric) : join(metric, inches);
}

export function percentUnits(value: Reading, chance = false) {
  if (!known(value)) return;
  const percent = Math.round(value * 100);
  if (percent === 0 || percent === 100) return join(percent + '%', percent + (chance ? ' in 100' : '/100'));
  let a = percent, b = 100;
  while (b) [a, b] = [b, a % b];
  return join(percent + '%', (percent / a) + (chance ? ' in ' : '/') + (100 / a));
}

export function uvUnits(value: Reading) {
  if (!known(value)) return;
  const index = Math.round(value);
  return join('UV ' + value, index < 3 ? 'Low' : index < 6 ? 'Moderate' : index < 8 ? 'High' : index < 11 ? 'Very high' : 'Extreme');
}

export function precipDayUnits(days: Reading, month: number) {
  if (!known(days)) return;
  const count = [31, 28.2425, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return join(decimal(days, 1) + (days === 1 ? ' day' : ' days'), Math.round(days / count * 100) + '% of month');
}

export function clockUnits(time: string | undefined, timeZone: string) {
  if (!time || !Number.isFinite(Date.parse(time))) return;
  const date = new Date(time);
  const format = (hourCycle: 'h12' | 'h23') => new Intl.DateTimeFormat('en-US', {
    timeZone, hour: hourCycle === 'h12' ? 'numeric' : '2-digit', minute: '2-digit', hourCycle,
  }).format(date).replace(/\s/g, ' ');
  return join(format('h12'), format('h23'));
}
