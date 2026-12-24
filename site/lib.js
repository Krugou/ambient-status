// Pure functions. No DOM, no network, so they can be tested in Node.

export const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export const DEFAULT_SETTINGS = `start = 09:00
end = 17:00
amber = 16:00
days = mon tue wed thu fri
place = Helsinki
repos = Krugou/ambient-status`;

export const pad = (n) => String(n).padStart(2, '0');
export const clock = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export const duration = (min) => `${pad(Math.floor(min / 60))}h ${pad(min % 60)}m`;
export const minutesOf = (date) => date.getHours() * 60 + date.getMinutes();
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function parseTime(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
}

const words = (text) => text.split(/[\s,]+/).filter(Boolean);

export function parseSettings(text) {
  const s = {};
  const errors = [];
  for (const line of `${DEFAULT_SETTINGS}\n${text}`.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const at = line.indexOf('=');
    const key = line.slice(0, at).trim().toLowerCase();
    const value = line.slice(at + 1).trim();
    if (at < 0) errors.push(`NOT "KEY = VALUE": ${line.trim()}`);
    else if (['start', 'end', 'amber'].includes(key)) {
      const t = parseTime(value);
      if (t === null) errors.push(`${key.toUpperCase()} NEEDS A TIME LIKE 09:00`);
      else s[key] = t;
    } else if (key === 'days') {
      const days = words(value.toLowerCase());
      const bad = days.find((d) => !DAYS.includes(d));
      if (bad) errors.push(`UNKNOWN DAY: ${bad} (USE ${DAYS.join(' ')})`);
      else s.days = days;
    } else if (key === 'place') s.place = value;
    else if (key === 'repos') {
      const repos = words(value);
      const bad = repos.find((r) => !/^[\w.-]+\/[\w.-]+$/.test(r));
      if (bad) errors.push(`REPO NEEDS OWNER/NAME: ${bad}`);
      else s.repos = repos;
    } else errors.push(`UNKNOWN SETTING: ${key}`);
  }
  if (s.end <= s.start) errors.push('END MUST BE LATER THAN START');
  return { settings: s, errors };
}

// "[mon,wed | 2026-01-31] 10:00[-10:30] TITLE", one per line. No prefix = every day.
export function parseEvents(text, date) {
  const events = [];
  const errors = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:(\d{4}-\d{2}-\d{2}|[a-z]{3}(?:,[a-z]{3})*)\s+)?(\d{1,2}:\d{2})(?:\s*[-–]\s*(\d{1,2}:\d{2}))?\s+(.+)$/i.exec(line);
    const start = m && parseTime(m[2]);
    const end = m && (m[3] ? parseTime(m[3]) : start);
    const when = m?.[1]?.toLowerCase();
    const isDate = when && /^\d/.test(when);
    const badDay = when && !isDate && when.split(',').some((d) => !DAYS.includes(d));
    if (!m || start === null || end === null || end < start || badDay) {
      errors.push(`CANNOT READ: ${line}`);
      continue;
    }
    if (when && (isDate ? when !== isoDate(date) : !when.split(',').includes(DAYS[date.getDay()]))) continue;
    events.push({ start, end, title: m[4] });
  }
  return { events, errors };
}

export const sortEvents = (events) =>
  [...events].sort((a, b) => (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0) || a.start - b.start || a.end - b.end);

// Tags every event as past, now, next or later. Only the earliest upcoming slot is "next".
export function markEvents(events, min) {
  const upcoming = events.filter((e) => !e.allDay && e.start > min).map((e) => e.start);
  const next = Math.min(...upcoming);
  return sortEvents(events).map((e) => {
    let state = 'later';
    if (e.allDay) state = 'later';
    else if (e.start > min) state = e.start === next ? 'next' : 'later';
    else state = e.end > min || e.start === min ? 'now' : 'past';
    return { ...e, state };
  });
}

// before: the two hours leading up to work. work: working. done / off: evening screen.
export function phaseAt(date, s) {
  const min = minutesOf(date);
  if (!s.days.includes(DAYS[date.getDay()])) return 'off';
  if (min >= s.end) return 'done';
  if (min >= s.start) return 'work';
  return min >= s.start - 120 ? 'before' : 'done';
}

export function progress(min, s) {
  return Math.max(0, Math.min(1, (min - s.start) / (s.end - s.start)));
}

export function bar(ratio, cells) {
  const full = Math.floor(ratio * cells + 1e-9);
  return '▓'.repeat(full) + '░'.repeat(cells - full);
}

// 0 = daytime palette, 100 = amber. Moves over 30 minutes so the shift is not noticed.
export function warmth(min, phase, amber) {
  if (phase === 'done' || phase === 'off') return 100;
  return Math.round(Math.max(0, Math.min(1, (min - amber) / 30)) * 100);
}

const WEATHER = [
  [0, 'CLEAR'], [1, 'MOSTLY CLEAR'], [2, 'PARTLY CLOUDY'], [3, 'OVERCAST'], [48, 'FOG'],
  [55, 'DRIZZLE'], [57, 'FREEZING DRIZZLE'], [61, 'LIGHT RAIN'], [63, 'RAIN'], [65, 'HEAVY RAIN'],
  [67, 'FREEZING RAIN'], [71, 'LIGHT SNOW'], [73, 'SNOW'], [75, 'HEAVY SNOW'], [77, 'SNOW GRAINS'],
  [82, 'RAIN SHOWERS'], [86, 'SNOW SHOWERS'], [99, 'THUNDERSTORM'],
];
export const weatherWord = (code) => WEATHER.find(([max]) => code <= max)?.[1] ?? 'UNKNOWN';

export const compass = (deg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];

export const temp = (t) => `${Math.round(t) > 0 ? '+' : ''}${Math.round(t) || 0}°`;

export function sunLine(daily, day) {
  const seconds = daily.daylight_duration[day];
  if (seconds < 60) return 'NO SUNRISE TODAY';
  if (seconds > 86340) return 'NO SUNSET TODAY';
  const t = (unix) => clock(minutesOf(new Date(unix * 1000)));
  return `${t(daily.sunrise[day])}–${t(daily.sunset[day])}`;
}

// Largest value among samples whose time falls within [from, to].
export function maxBetween(times, values, from, to) {
  const hits = values.filter((v, i) => v != null && times[i] >= from && times[i] <= to);
  return hits.length ? Math.max(...hits) : null;
}

export function maxKp(rows, from, to) {
  // NOAA times are UTC without a suffix; each row covers three hours.
  const times = rows.map((r) => Date.parse(`${r.time_tag}Z`));
  return maxBetween(times, rows.map((r) => Number(r.kp)), from - 3 * 3600e3 + 1, to);
}

export function ago(ms) {
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 60) return `${min}m AGO`;
  if (min < 48 * 60) return `${Math.floor(min / 60)}h AGO`;
  return `${Math.floor(min / 1440)}d AGO`;
}

export function runState(run) {
  if (!run) return ['idle', '– NONE'];
  if (run.status !== 'completed') return ['warn', '■ RUNNING'];
  if (run.conclusion === 'success') return ['ok', '● PASS'];
  if (['failure', 'timed_out', 'startup_failure'].includes(run.conclusion)) return ['bad', '▲ FAIL'];
  return ['idle', `– ${String(run.conclusion).toUpperCase()}`];
}

export function parseFocus(text) {
  const [now = '', next = ''] = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return { now, next };
}
