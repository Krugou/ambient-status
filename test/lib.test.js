import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../site/lib.js';

const { settings } = L.parseSettings('');
const thursday = (h, m = 0) => new Date(2026, 0, 15, h, m);

test('settings: defaults are valid and bad lines are reported', () => {
  assert.deepEqual(L.parseSettings(L.DEFAULT_SETTINGS).errors, []);
  assert.equal(L.parseSettings('start = 08:30').settings.start, 510);
  assert.equal(L.parseSettings('start = 18:00').errors.length, 1);
  assert.equal(L.parseSettings('nope\ncolour = red\nrepos = x\ndays = moo\nend = 25:00').errors.length, 5);
  assert.deepEqual(L.parseSettings('repos =').settings.repos, []);
});

test('phase follows the working day', () => {
  const at = (h, m) => L.phaseAt(thursday(h, m), settings);
  assert.deepEqual([at(3), at(7), at(9), at(16, 59), at(17)], ['done', 'before', 'work', 'work', 'done']);
  assert.equal(L.phaseAt(new Date(2026, 0, 17, 12), settings), 'off');
});

test('progress bar keeps its width', () => {
  assert.equal(L.bar(0.62, 10), '▓▓▓▓▓▓░░░░');
  for (const r of [0, 0.5, 1]) assert.equal(L.bar(r, 24).length, 24);
});

test('events: daily, weekday, dated and unreadable lines', () => {
  const { events, errors } = L.parseEvents(
    '10:00-10:30 DAILY\nthu 13:00–14:00 SYNC\nmon 9:00 NOT TODAY\n2026-01-15 16:00 DEADLINE\n2026-01-16 16:00 NO\nlunch\n14:00-13:00 BACKWARDS', thursday(9));
  assert.deepEqual(events.map((e) => e.title), ['DAILY', 'SYNC', 'DEADLINE']);
  assert.equal(errors.length, 2);
});

test('events are marked past, now, next and later', () => {
  const ev = (start, end) => ({ start, end, title: '' });
  const marked = L.markEvents([ev(900, 960), ev(600, 630), ev(700, 760), ev(800, 830)], 720);
  assert.deepEqual(marked.map((e) => e.state), ['past', 'now', 'next', 'later']);
  assert.equal(L.markEvents([ev(700, 720)], 720)[0].state, 'past');
});

test('palette warms over half an hour', () => {
  assert.deepEqual([950, 960, 975, 990].map((m) => L.warmth(m, 'work', 960)), [0, 0, 50, 100]);
  assert.equal(L.warmth(600, 'off', 960), 100);
});

test('polar night and midnight sun', () => {
  assert.equal(L.sunLine({ daylight_duration: [0] }, 0), 'NO SUNRISE TODAY');
  assert.equal(L.sunLine({ daylight_duration: [86400] }, 0), 'NO SUNSET TODAY');
});

test('Kp maximum includes the running three-hour slot and ignores the past', () => {
  const rows = [['00', 9], ['12', 4.33], ['15', 2], ['21', 8]].map(([h, kp]) => ({ time_tag: `2026-01-15T${h}:00:00`, kp }));
  const at = (h) => Date.parse(`2026-01-15T${h}:00:00Z`);
  assert.equal(L.maxKp(rows, at('13'), at('18')), 4.33);
  assert.equal(L.maxKp([], at('13'), at('18')), null);
});

test('temperature never shows minus zero', () => {
  assert.deepEqual([-0.2, 0.3, 4.4, -7.6].map(L.temp), ['0°', '0°', '+4°', '-8°']);
});
