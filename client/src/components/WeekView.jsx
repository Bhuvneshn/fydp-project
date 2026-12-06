import { useState } from 'react';
import { dateKey, formatLongDate } from '../eventTime.js';
import EventCard from './EventCard.jsx';
import { BackIcon } from './Icons.jsx';

// Dates as "YYYY-MM-DD" keys in Waterloo time; arithmetic on them in UTC avoids time zone drift.
const toUtc = (key) => new Date(`${key}T00:00:00Z`);
const addDays = (key, n) => new Date(toUtc(key).getTime() + n * 864e5).toISOString().slice(0, 10);
const mondayOf = (key) => addDays(key, -((toUtc(key).getUTCDay() + 6) % 7));
const weekdayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', weekday: 'short' });
const rangeFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', month: 'short', day: 'numeric' });

// The days an event covers, so multi-day and all-day events show on each of their days.
function eventDays(event) {
  const first = dateKey(event.startAt);
  const end = event.endAt ? new Date(new Date(event.endAt).getTime() - (event.allDay ? 60_000 : 0)) : null;
  const last = end && end > new Date(event.startAt) ? dateKey(end) : first;
  const days = [first];
  for (let d = first; d < last && days.length < 31; ) days.push((d = addDays(d, 1)));
  return days;
}

// A Monday to Sunday strip with dots for each day's events, and an agenda from the chosen day to
// the end of the week.
export default function WeekView({ events, now }) {
  const today = dateKey(now);
  const [selected, setSelected] = useState(today);
  const monday = mondayOf(selected);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  const byDay = new Map(days.map((d) => [d, []]));
  for (const e of events) {
    for (const d of eventDays(e)) byDay.get(d)?.push(e);
  }
  const agenda = days.filter((d) => d >= selected);

  return (
    <section className="week-view" aria-label="Week">
      <div className="week-head">
        <button type="button" className="btn-icon" aria-label="Previous week" onClick={() => setSelected(addDays(monday, -7))}>
          <BackIcon />
        </button>
        <strong>{rangeFmt.format(toUtc(days[0]))} – {rangeFmt.format(toUtc(days[6]))}</strong>
        <button type="button" className="btn-icon flip" aria-label="Next week" onClick={() => setSelected(addDays(monday, 7))}>
          <BackIcon />
        </button>
        {selected !== today && <button type="button" className="link-btn" onClick={() => setSelected(today)}>Today</button>}
      </div>

      <div className="week-strip" role="group" aria-label="Days">
        {days.map((d) => {
          const list = byDay.get(d);
          return (
            <button
              key={d}
              type="button"
              className={`week-day${d === today ? ' today' : ''}`}
              aria-pressed={d === selected}
              aria-label={`${formatLongDate(`${d}T12:00:00`)}, ${list.length} event${list.length === 1 ? '' : 's'}`}
              onClick={() => setSelected(d)}
            >
              <span className="week-day-name">{weekdayFmt.format(toUtc(d))}</span>
              <span className="week-day-num">{Number(d.slice(8))}</span>
              <span className="week-dots" aria-hidden="true">
                {list.slice(0, 3).map((e) => <span key={e.id} className={`dot ${e.layer}${e.going ? ' going' : ''}`} />)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="week-agenda">
        {agenda.map((d) => {
          const list = byDay.get(d);
          return (
            <section key={d} className="day-group" aria-label={formatLongDate(`${d}T12:00:00`)}>
              <h2 className={d === today ? 'day-heading lead' : 'day-heading'}>
                {d === today ? 'Today · ' : ''}{formatLongDate(`${d}T12:00:00`)}
                <span className="day-count">{list.length}</span>
              </h2>
              {list.length === 0 ? (
                <p className="muted small-text">Nothing on this day.</p>
              ) : (
                list.map((e) => <EventCard key={e.id} event={e} now={now} />)
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}
