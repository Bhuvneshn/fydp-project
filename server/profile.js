// The profile page: your name, year and program, what you're going to or saved, and who you're paired with.
import { Router } from 'express';
import { db } from './db.js';
import { publicUser, requireVerified } from './auth.js';
import { SOURCE_LAYERS } from './events/routes.js';

export const profileRouter = Router();
profileRouter.use(requireVerified);

// 5 means fifth year or later.
const MAX_YEAR = 5;

const handleOf = (email) => email.split('@')[0];
const cleanText = (v, max) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};

const eventSummary = (row) => ({
  id: row.id,
  title: row.title,
  startAt: row.start_at,
  endAt: row.end_at,
  allDay: Boolean(row.all_day),
  location: row.location,
  layer: SOURCE_LAYERS[row.source] ?? 'campus',
});

profileRouter.get('/', async (req, res) => {
  const params = { me: req.session.userId, now: new Date().toISOString() };
  const going = await db
    .prepare(
      `SELECT e.*, e.host_user_id IS NOT DISTINCT FROM :me AS hosting
       FROM event_rsvps r JOIN events e ON e.id = r.event_id
       WHERE r.user_id = :me AND COALESCE(e.end_at, e.start_at) >= :now
       ORDER BY e.start_at`
    )
    .all(params);
  const buddies = await db
    .prepare(
      `SELECT e.*, u.email AS buddy_email, u.first_name AS buddy_first_name, u.year AS buddy_year
       FROM event_buddies b JOIN events e ON e.id = b.event_id JOIN users u ON u.id = b.buddy_user_id
       WHERE b.user_id = :me AND COALESCE(e.end_at, e.start_at) >= :now
       ORDER BY e.start_at`
    )
    .all(params);
  const saved = await db
    .prepare(
      `SELECT e.* FROM saved_events s JOIN events e ON e.id = s.event_id
       WHERE s.user_id = :me AND COALESCE(e.end_at, e.start_at) >= :now
       ORDER BY e.start_at`
    )
    .all(params);
  res.json({
    going: going.map((r) => ({ ...eventSummary(r), hosting: r.hosting })),
    saved: saved.map(eventSummary),
    buddies: buddies.map((r) => ({
      event: eventSummary(r),
      buddy: { handle: handleOf(r.buddy_email), email: r.buddy_email, name: r.buddy_first_name, year: r.buddy_year },
    })),
  });
});

profileRouter.put('/', async (req, res) => {
  const year = req.body.year === '' || req.body.year == null ? null : Number(req.body.year);
  if (year !== null && !(Number.isInteger(year) && year >= 1 && year <= MAX_YEAR)) {
    return res.status(400).json({ error: 'Choose a year from the list.' });
  }
  const user = await db
    .prepare('UPDATE users SET first_name = ?, year = ?, program = ? WHERE id = ? RETURNING *')
    .get(cleanText(req.body.firstName, 40), year, cleanText(req.body.program, 80), req.session.userId);
  res.json({ user: publicUser(user) });
});
