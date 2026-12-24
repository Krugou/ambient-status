import * as L from './lib.js';

const $ = (id) => document.getElementById(id);
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const POLL = 10 * 60e3;

// ?now=2026-01-15T14:30 previews the board at another time.
const preview = Date.parse(new URLSearchParams(location.search).get('now') ?? '');
const offset = Number.isNaN(preview) ? 0 : preview - Date.now();
const now = () => new Date(Date.now() + offset);

const store = {
  get: (key, fallback = '') => {
    try { return localStorage.getItem(`ambient.${key}`) ?? fallback; } catch { return fallback; }
  },
  set: (key, value) => {
    try { localStorage.setItem(`ambient.${key}`, value); } catch { /* storage blocked: lasts until reload */ }
  },
};

const mem = {
  focus: store.get('focus'),
  events: store.get('events'),
  settingsText: store.get('settings', L.DEFAULT_SETTINGS),
  crt: store.get('crt') === '1',
  peek: false,
  repos: {}, // name -> { run, failed }
  weather: null,
  kp: null,
  helper: null, // state from server.mjs
  helperDown: false,
};
let settings = L.parseSettings(mem.settingsText).settings;

// ---------- rendering ----------

const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };

const el = (tag, className, ...children) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
};

// Swap children only when something changed, so the screen stays still.
const fill = (parent, nodes) => {
  const next = el('div', '', ...nodes);
  if (parent.innerHTML !== next.innerHTML) parent.replaceChildren(...next.childNodes);
};

const row = (label, value, className, detail) => el('div', '',
  el('dt', '', label),
  el('dd', '', el('span', className, value), ...(detail ? [el('span', 'detail', `  ${detail}`)] : [])));

function renderHeader(date, phase) {
  const min = L.minutesOf(date);
  text($('clock'), L.clock(min));
  text($('date'), `${date.toLocaleDateString('en-GB', { weekday: 'long' })} // ${L.isoDate(date)}`.toUpperCase());
  const left = { work: `${L.duration(settings.end - min)} LEFT`, before: `STARTS IN ${L.duration(settings.start - min)}` };
  text($('left'), left[phase] ?? 'DAY COMPLETE');
  const ratio = phase === 'work' || phase === 'before' ? L.progress(min, settings) : 1;
  text($('cells'), `[${L.bar(ratio, 32)}]`);
  text($('percent'), `${Math.floor(ratio * 100)}%`);
}

function renderFocus() {
  const focus = L.parseFocus(mem.focus);
  $('focus-now').className = focus.now ? '' : 'empty';
  text($('focus-now'), focus.now || 'NOTHING SET. PRESS F.');
  text($('focus-next'), focus.next ? `NEXT: ${focus.next}` : '');
  $('focus-next').hidden = !focus.next;
}

function renderEvents(date) {
  const typed = L.parseEvents(mem.events, date).events;
  // Helper events belong to the day they were expanded for.
  const feed = mem.helper?.date === L.isoDate(date) ? mem.helper.events : [];
  const events = L.markEvents([...typed, ...feed], L.minutesOf(date));
  const marks = { now: '■', next: '>', past: ' ', later: ' ' };
  const spoken = { now: 'now: ', next: 'next: ', past: 'past: ', later: '' };
  fill($('events'), events.length
    ? events.map((e) => {
      const time = e.allDay ? 'ALL DAY' : e.end > e.start ? `${L.clock(e.start)}–${L.clock(e.end)}` : L.clock(e.start);
      const mark = el('span', '', marks[e.state]);
      mark.setAttribute('aria-hidden', 'true');
      return el('li', e.state, mark, el('span', '', el('span', 'sr', spoken[e.state]), time), el('span', 'title', e.title));
    })
    : [el('li', 'empty', 'NOTHING LOCKED IN. PRESS E TO ADD.')]);
}

function renderSystems() {
  const rows = settings.repos.map((name) => {
    const repo = mem.repos[name];
    if (!repo) return row(name, '– CHECKING', 'idle');
    if (repo.failed) return row(name, '? NO DATA', 'warn');
    const [className, label] = L.runState(repo.run);
    return row(name, label, className, repo.run && L.ago(Date.now() - Date.parse(repo.run.updated_at)));
  });
  for (const h of mem.helper?.health ?? []) rows.push(row(h.name, h.label, h.state, h.detail));
  if (mem.helperDown) rows.push(row('local helper', '▲ DOWN', 'bad'));
  rows.push(navigator.onLine ? row('network', '● ONLINE', 'ok') : row('network', '▲ OFFLINE', 'bad'));
  fill($('systems'), rows);
}

function renderOutside(evening) {
  const w = mem.weather;
  text($('outside-title'), `OUTSIDE${settings.place ? ` // ${settings.place.toUpperCase()}` : ''}`);
  if (!w?.data) {
    const why = !settings.place ? 'NO PLACE SET. PRESS S.' : w?.error ?? 'CHECKING';
    return fill($('weather'), [row('WEATHER', why, 'idle')]);
  }
  const { current: c, hourly: h, daily: d } = w.data;
  const t = Date.now() / 1000;
  const rain = L.maxBetween(h.time, h.precipitation_probability, t - 3600, t + 6 * 3600);
  const rows = [
    row('NOW', `${L.temp(c.temperature_2m)} ${L.weatherWord(c.weather_code)}`, '', `FEELS ${L.temp(c.apparent_temperature)}`),
    row('WIND', `${Math.round(c.wind_speed_10m)} m/s ${L.compass(c.wind_direction_10m)}`),
    row('PRECIP', `${c.precipitation.toFixed(1)} mm`, '', rain === null ? '' : `${rain}% NEXT 6h`),
    row('SUN', L.sunLine(d, 0)),
  ];
  if (evening) {
    const kp = mem.kp && L.maxKp(mem.kp, Date.now(), Date.now() + 12 * 3600e3);
    const cloud = `SKY ${c.cloud_cover}% CLOUD`;
    rows.push(row('AURORA', kp == null ? 'NO KP DATA' : `KP ${kp.toFixed(1)} MAX NEXT 12h`, kp >= 5 ? 'ok' : '', cloud));
  }
  if (Date.now() - w.at > 3 * POLL) rows.push(row('DATA', `STALE, ${L.ago(Date.now() - w.at)}`, 'warn'));
  fill($('weather'), rows);
}

function render() {
  const date = now();
  const phase = L.phaseAt(date, settings);
  const over = phase === 'done' || phase === 'off';
  const evening = over && !mem.peek;
  document.documentElement.style.setProperty('--warm', `${L.warmth(L.minutesOf(date), phase, settings.amber)}%`);
  document.body.classList.toggle('evening', evening);
  document.body.classList.toggle('crt', mem.crt);
  text($('over-a'), phase === 'off' ? 'DAY OFF //' : 'DAY COMPLETE //');
  $('peek').hidden = !over;
  text($('peek'), mem.peek ? '[D] HIDE DAY' : '[D] SHOW DAY');
  renderHeader(date, phase);
  renderFocus();
  renderEvents(date);
  renderSystems();
  renderOutside(evening);
}

// ---------- data ----------

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15e3) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function locate(place) {
  const saved = JSON.parse(store.get('location', 'null'));
  if (saved?.place === place) return saved;
  const found = (await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(place)}`)).results?.[0];
  if (!found) return null;
  const spot = { place, lat: found.latitude, lon: found.longitude };
  store.set('location', JSON.stringify(spot));
  return spot;
}

async function pollWeather() {
  const { place } = settings;
  if (!place) { mem.weather = null; return; }
  const old = mem.weather?.place === place ? mem.weather : { place };
  mem.weather = old;
  let result;
  try {
    const spot = await locate(place);
    if (!spot) result = { place, error: 'PLACE NOT FOUND. PRESS S.' };
    else {
      const data = await getJson('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
        latitude: spot.lat, longitude: spot.lon,
        current: 'temperature_2m,apparent_temperature,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m',
        hourly: 'precipitation_probability',
        daily: 'sunrise,sunset,daylight_duration',
        wind_speed_unit: 'ms', timezone: 'auto', timeformat: 'unixtime', forecast_days: 2,
      }));
      result = { place, data, at: Date.now() };
    }
  } catch {
    result = { ...old, error: 'NO DATA' };
  }
  if (settings.place === place) mem.weather = result; // the place may have changed meanwhile
}

async function pollKp() {
  try { mem.kp = await getJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json'); } catch { mem.kp = null; }
}

const pollRepos = () => Promise.all(settings.repos.map(async (name) => {
  try {
    const data = await getJson(`https://api.github.com/repos/${name}/actions/runs?per_page=1`);
    mem.repos[name] = { run: data.workflow_runs[0] };
  } catch {
    mem.repos[name] = { failed: true };
  }
}));

async function pollAll() {
  await Promise.all([pollWeather(), pollKp(), pollRepos()].map((p) => p.then(render)));
}

function connectHelper() {
  const source = new EventSource('api/state');
  source.onmessage = (e) => {
    mem.helper = JSON.parse(e.data);
    mem.helperDown = false;
    mem.focus = mem.helper.focus;
    render();
  };
  source.onerror = () => { mem.helperDown = true; render(); };
}

async function saveFocus(value) {
  if (LOCAL) {
    const res = await fetch('api/focus', { method: 'PUT', body: value }).catch(() => null);
    if (!res?.ok) return ['LOCAL HELPER DID NOT SAVE. IS IT RUNNING?'];
  } else store.set('focus', value);
  mem.focus = value;
  return [];
}

// ---------- keyboard ----------

const EDITORS = {
  f: {
    title: 'FOCUS', rows: 2, enterSaves: true,
    help: 'LINE 1: THE ONE THING. LINE 2: WHAT COMES NEXT.\nSHIFT+ENTER FOR A NEW LINE.',
    value: () => mem.focus,
    save: saveFocus,
  },
  e: {
    title: 'EVENTS', rows: 8,
    help: 'ONE PER LINE. REPEATS DAILY UNLESS YOU ADD DAYS OR A DATE.\n10:00-10:30 DAILY\nmon,wed 13:00-14:00 SYNC\n2026-01-31 16:00 DEADLINE',
    value: () => mem.events,
    save: (value) => {
      const { errors } = L.parseEvents(value, now());
      if (!errors.length) store.set('events', mem.events = value);
      return errors;
    },
  },
  s: {
    title: 'SETTINGS', rows: 8,
    help: 'REPOS: PUBLIC GITHUB REPOS, OWNER/NAME, SPACE BETWEEN.\nSAVED IN THIS BROWSER ONLY.',
    value: () => mem.settingsText,
    save: (value) => {
      const { settings: next, errors } = L.parseSettings(value);
      if (errors.length) return errors;
      settings = next;
      store.set('settings', mem.settingsText = value);
      pollAll();
      return [];
    },
  },
};
let editing = null;

function openEditor(key) {
  editing = EDITORS[key];
  text($('editor-title'), editing.title);
  text($('editor-help'), editing.help);
  text($('editor-error'), '');
  text($('save'), editing.enterSaves ? '[ENTER] SAVE' : '[CTRL+ENTER] SAVE');
  $('editor-text').rows = editing.rows;
  $('editor-text').value = editing.value();
  $('editor').showModal();
  $('editor-text').focus();
  if (editing.enterSaves) $('editor-text').select();
}

async function save() {
  const errors = await editing.save($('editor-text').value.trim());
  text($('editor-error'), errors.join('\n'));
  if (errors.length) return;
  $('editor').close();
  render();
}

async function press(key) {
  if (EDITORS[key]) return openEditor(key);
  if (key === 'c') store.set('crt', (mem.crt = !mem.crt) ? '1' : '0');
  else if (key === 'd') mem.peek = !mem.peek;
  else if (key === 'x') await saveFocus(L.parseFocus(mem.focus).next);
  else return;
  render();
}

document.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if ($('editor').open) {
    if (e.key === 'Enter' && e.target === $('editor-text') && (e.ctrlKey || e.metaKey || (editing.enterSaves && !e.shiftKey))) {
      e.preventDefault();
      save();
    }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const key = e.key.toLowerCase();
  if ('fxescd'.includes(key) && key.length === 1) { e.preventDefault(); press(key); }
});
document.querySelector('footer').addEventListener('click', (e) => {
  const key = e.target.dataset.key;
  if (key) press(key);
});
$('save').addEventListener('click', save);
$('cancel').addEventListener('click', () => $('editor').close());

// ---------- start ----------

// Redraw as the minute turns. Nothing ticks in between.
(function tick() {
  render();
  setTimeout(tick, 60e3 - (now().getTime() % 60e3) + 20);
})();
pollAll();
setInterval(pollAll, POLL);
addEventListener('online', pollAll);
addEventListener('offline', render);
if (LOCAL) connectHelper();
