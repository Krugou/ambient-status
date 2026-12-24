import ICAL from 'ical.js';

const minutes = (date, midnight) => Math.round((date - midnight) / 60000);

// Expands an iCalendar document into the events that touch the given local day.
export function eventsOn(ics, day) {
  const from = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const to = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  const root = new ICAL.Component(ICAL.parse(ics));
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz);

  const all = root.getAllSubcomponents('vevent').map((v) => new ICAL.Event(v));
  const masters = new Set(all.filter((e) => !e.isRecurrenceException()).map((e) => e.uid));
  const out = [];

  const add = (item, startTime, endTime) => {
    if (item.component.getFirstPropertyValue('status') === 'CANCELLED') return;
    const start = startTime.toJSDate();
    const end = endTime.toJSDate();
    if (start >= to || (end <= from && start < from)) return;
    const title = item.summary || 'BUSY';
    if (startTime.isDate) out.push({ allDay: true, start: 0, end: 1440, title });
    else {
      out.push({
        start: Math.max(0, minutes(start, from)),
        end: Math.min(1439, minutes(end, from)),
        title,
      });
    }
  };

  for (const event of all) {
    if (event.isRecurrenceException()) {
      // Normally reached through its series; only stands alone if the series is missing.
      if (!masters.has(event.uid)) add(event, event.startDate, event.endDate);
    } else if (event.isRecurring()) {
      const it = event.iterator();
      // Look a month past today: a later occurrence may have been moved to today.
      const limit = new Date(to.getTime() + 31 * 86400e3);
      for (let next = it.next(); next && next.toJSDate() < limit; next = it.next()) {
        const o = event.getOccurrenceDetails(next);
        add(o.item, o.startDate, o.endDate);
      }
    } else add(event, event.startDate, event.endDate);
  }
  return out;
}
