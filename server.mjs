// Optional local helper: serves site/ and adds what a web page cannot see by itself.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, statfs } from 'node:fs/promises';
import { existsSync, watch } from 'node:fs';
import { extname, join, sep } from 'node:path';
import { eventsOn } from './calendar.mjs';
import { isoDate } from './site/lib.js';

const PORT = Number(process.env.PORT) || 4180;
const SITE = join(import.meta.dirname, 'site');
const LOCAL = join(import.meta.dirname, 'local');
const FOCUS = join(LOCAL, 'focus.txt');
const CONFIG = join(LOCAL, 'config.json');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

await mkdir(LOCAL, { recursive: true });
if (!existsSync(FOCUS)) await writeFile(FOCUS, '');
if (!existsSync(CONFIG)) {
  await writeFile(CONFIG, JSON.stringify({ calendar: '', disk: process.platform === 'win32' ? 'C:\\' : '/', diskWarnGb: 20, pings: [] }, null, 2) + '\n');
}

const state = { date: '', focus: '', events: [], health: [] };
const clients = new Set();
const send = (res) => res.write(`data: ${JSON.stringify(state)}\n\n`);
const broadcast = () => clients.forEach(send);

async function readFocus() {
  const focus = (await readFile(FOCUS, 'utf8').catch(() => state.focus)).trim();
  if (focus === state.focus) return;
  state.focus = focus;
  broadcast();
}

async function checkDisk({ disk, diskWarnGb = 20 }) {
  try {
    const s = await statfs(disk);
    const free = Math.floor((s.bavail * s.bsize) / 1024 ** 3);
    const low = free < diskWarnGb;
    return { name: `disk ${disk}`, state: low ? 'bad' : 'ok', label: low ? '▲ LOW' : '● OK', detail: `${free} GB FREE` };
  } catch {
    return { name: `disk ${disk}`, state: 'warn', label: '? NO DATA' };
  }
}

async function checkPing({ name, url }) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    await res.body?.cancel();
    return res.ok ? { name, state: 'ok', label: '● UP' } : { name, state: 'bad', label: '▲ FAIL', detail: `HTTP ${res.status}` };
  } catch {
    return { name, state: 'bad', label: '▲ DOWN' };
  }
}

async function readCalendar(source) {
  if (!/^(https?|webcal):/.test(source)) return readFile(source, 'utf8');
  const res = await fetch(source.replace(/^webcal:/, 'https:'), { signal: AbortSignal.timeout(20e3) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

let ics = null;
async function poll() {
  const health = [];
  let config = {};
  try { config = JSON.parse(await readFile(CONFIG, 'utf8')); } catch {
    health.push({ name: 'local/config.json', state: 'bad', label: '▲ UNREADABLE' });
  }
  if (config.disk) health.push(await checkDisk(config));
  health.push(...await Promise.all((config.pings ?? []).map(checkPing)));

  const today = new Date();
  let events = [];
  if (config.calendar) {
    let ok = true;
    // On failure keep the last good feed, but say that it failed.
    try { ics = await readCalendar(config.calendar); } catch { ok = false; }
    try { if (ics) events = eventsOn(ics, today); } catch { ok = false; }
    health.push(ok ? { name: 'calendar', state: 'ok', label: '● SYNCED' } : { name: 'calendar', state: 'bad', label: '▲ FAIL' });
  }
  Object.assign(state, { date: isoDate(today), events, health });
  broadcast();
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2000) return null;
  }
  return body;
}

const server = createServer(async (req, res) => {
  const reply = (code, body = '', type = 'text/plain') => {
    res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache' });
    res.end(body);
  };
  try {
    // Only answer to our own name, so other web sites cannot reach the helper through DNS tricks.
    if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) return reply(403);
    const { pathname } = new URL(req.url, 'http://localhost');

    if (pathname === '/api/state' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return send(res);
    }
    // Cross-site PUT needs a CORS preflight, which is never granted here.
    if (pathname === '/api/focus' && req.method === 'PUT') {
      const body = await readBody(req);
      if (body === null) return reply(413);
      await writeFile(FOCUS, body.trim() + '\n');
      await readFocus();
      return reply(204);
    }
    if (req.method !== 'GET') return reply(405);
    const file = join(SITE, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
    if (!file.startsWith(SITE + sep) || !existsSync(file)) return reply(404, 'NOT FOUND');
    reply(200, await readFile(file), TYPES[extname(file)] ?? 'application/octet-stream');
  } catch (err) {
    console.error(err.message);
    if (!res.headersSent) reply(500);
  }
});

await readFocus();
let pending;
watch(LOCAL, (_, name) => {
  clearTimeout(pending);
  pending = setTimeout(name === 'config.json' ? poll : readFocus, 100);
});
server.listen(PORT, '127.0.0.1', () => console.log(`AMBIENT STATUS // http://localhost:${PORT}`));
poll();
setInterval(poll, 5 * 60e3);
