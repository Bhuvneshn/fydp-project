// The profile page: your name, year and program, what you're going to or saved, and who you're paired with.
import { Router } from 'express';
import { db } from './db.js';
import { publicUser, requireVerified } from './auth.js';
import { SOURCE_LAYERS } from './events/routes.js';
import { INTEREST_GROUPS, INTEREST_NAMES, MIN_INTERESTS } from './interests.js';
import { pendingCheckins } from './events/checkins.js';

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
  layer: row.club_id ? 'clubs' : SOURCE_LAYERS[row.source] ?? 'campus',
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
      `SELECT e.*, u.email AS buddy_email, u.first_name AS buddy_first_name, u.year AS buddy_year,
              me.confirmed_at IS NOT NULL AND o.confirmed_at IS NOT NULL AS shared
       FROM event_buddies me JOIN events e ON e.id = me.event_id
       JOIN event_buddies o ON o.group_id = me.group_id AND o.user_id != me.user_id
       JOIN users u ON u.id = o.user_id
       WHERE me.user_id = :me AND COALESCE(e.end_at, e.start_at) >= :now
       ORDER BY e.start_at, o.created_at, o.user_id`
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
    // One entry per event, with everyone else in your buddy group for it.
    buddies: Object.values(
      buddies.reduce((byEvent, r) => {
        byEvent[r.id] ??= { event: eventSummary(r), buddies: [] };
        // Emails only once you've both confirmed you're still going.
        byEvent[r.id].buddies.push({
          handle: r.shared ? handleOf(r.buddy_email) : null,
          email: r.shared ? r.buddy_email : null,
          name: r.buddy_first_name,
          year: r.buddy_year,
        });
        return byEvent;
      }, {})
    ),
  });
});

// Recent events you joined and haven't said whether you went to, for the prompt on Home.
profileRouter.get('/checkins', async (req, res) => {
  const rows = await pendingCheckins(req.session.userId);
  res.json({ checkins: rows.map((r) => ({ event: eventSummary(r), hadGroup: r.had_group })) });
});

profileRouter.get('/interest-options', (req, res) => {
  res.json({ groups: INTEREST_GROUPS, min: MIN_INTERESTS });
});

// { interests: [...] }. An empty list means the student skipped; they can pick later.
profileRouter.put('/interests', async (req, res) => {
  const picked = [...new Set(Array.isArray(req.body.interests) ? req.body.interests : [])];
  if (picked.some((name) => !INTEREST_NAMES.has(name))) return res.status(400).json({ error: 'Pick from the list.' });
  if (picked.length > 0 && picked.length < MIN_INTERESTS) {
    return res.status(400).json({ error: `Pick at least ${MIN_INTERESTS}, or skip for now.` });
  }
  const user = await db
    .prepare('UPDATE users SET interests = ? WHERE id = ? RETURNING *')
    .get(JSON.stringify(picked), req.session.userId);
  res.json({ user: publicUser(user) });
});

const GENDERS = ['woman', 'man', 'nonbinary'];

profileRouter.put('/', async (req, res) => {
  const year = req.body.year === '' || req.body.year == null ? null : Number(req.body.year);
  if (year !== null && !(Number.isInteger(year) && year >= 1 && year <= MAX_YEAR)) {
    return res.status(400).json({ error: 'Choose a year from the list.' });
  }
  const gender = req.body.gender || null;
  if (gender !== null && !GENDERS.includes(gender)) return res.status(400).json({ error: 'Choose a gender from the list.' });
  const sameGenderOnly = req.body.sameGenderOnly === true || req.body.sameGenderOnly === 'on' || req.body.sameGenderOnly === 'true';
  if (sameGenderOnly && !gender) return res.status(400).json({ error: 'Add your gender to be grouped with the same gender only.' });
  const user = await db
    .prepare('UPDATE users SET first_name = ?, year = ?, program = ?, gender = ?, same_gender_only = ? WHERE id = ? RETURNING *')
    .get(cleanText(req.body.firstName, 40), year, cleanText(req.body.program, 80), gender, sameGenderOnly, req.session.userId);
  res.json({ user: publicUser(user) });
});
