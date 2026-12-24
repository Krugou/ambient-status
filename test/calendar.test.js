import test from 'node:test';
import assert from 'node:assert/strict';
import { eventsOn } from '../calendar.mjs';

const wrap = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const day = new Date(2026, 0, 15); // Thursday
const titles = (ics, d = day) => eventsOn(ics, d).map((e) => e.title);

test('single, all-day, cancelled and other-day events', () => {
  const ics = wrap(
    ['UID:1', 'DTSTART:20260115T100000', 'DTEND:20260115T103000', 'SUMMARY:DAILY'],
    ['UID:2', 'DTSTART;VALUE=DATE:20260115', 'DTEND;VALUE=DATE:20260116', 'SUMMARY:RELEASE'],
    ['UID:3', 'DTSTART:20260115T110000', 'DTEND:20260115T113000', 'STATUS:CANCELLED', 'SUMMARY:NO'],
    ['UID:4', 'DTSTART:20260114T110000', 'DTEND:20260114T113000', 'SUMMARY:YESTERDAY'],
    ['UID:5', 'DTSTART;VALUE=DATE:20260114', 'DTEND;VALUE=DATE:20260115', 'SUMMARY:ENDED'],
  );
  assert.deepEqual(eventsOn(ics, day), [
    { start: 600, end: 630, title: 'DAILY' },
    { allDay: true, start: 0, end: 1440, title: 'RELEASE' },
  ]);
});

test('weekly series with a skipped and a moved occurrence', () => {
  const ics = wrap(
    ['UID:s', 'DTSTART:20250102T130000', 'DTEND:20250102T140000', 'RRULE:FREQ=WEEKLY;BYDAY=TH', 'EXDATE:20260108T130000', 'SUMMARY:SYNC'],
    ['UID:s', 'RECURRENCE-ID:20260122T130000', 'DTSTART:20260115T150000', 'DTEND:20260115T160000', 'SUMMARY:SYNC MOVED'],
  );
  assert.deepEqual(titles(ics), ['SYNC', 'SYNC MOVED']);
  assert.deepEqual(titles(ics, new Date(2026, 0, 8)), []);
  assert.deepEqual(titles(ics, new Date(2026, 0, 22)), []);
});

test('time zones defined in the feed are respected', () => {
  const ics = ['BEGIN:VCALENDAR', 'BEGIN:VTIMEZONE', 'TZID:Odd Zone', 'BEGIN:STANDARD', 'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0500', 'TZOFFSETTO:+0500', 'END:STANDARD', 'END:VTIMEZONE', 'BEGIN:VEVENT', 'UID:z',
    'DTSTART;TZID=Odd Zone:20260115T170000', 'DTEND;TZID=Odd Zone:20260115T173000', 'SUMMARY:ZONED', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const expected = new Date(Date.UTC(2026, 0, 15, 12));
  assert.equal(eventsOn(ics, expected)[0].start, expected.getHours() * 60 + expected.getMinutes());
});
