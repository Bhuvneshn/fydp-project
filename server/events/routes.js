import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { db, lockUser, toId } from '../db.js';
import { allowGuests, requireVerified } from '../auth.js';
import { HOSTED_CATEGORIES, MAX_GROUP, MAX_UPCOMING_HOSTED, MIN_GROUP, validateHostedEvent } from './hosted.js';
import { canPost } from '../clubs/posters.js';
import { checkinState, saveCheckin } from './checkins.js';
import { buddyState, confirmGoing, groupMessages, optIn, optOut, postMessage, swapGroup } from './buddies.js';

export const eventsRouter = Router();
// Anyone can browse events (the list and event pages). Everything else needs a verified account.
const forGuests = (req) => req.method === 'GET' && /^\/[^/]*$/.test(req.path) && req.path !== '/host-options';
eventsRouter.use((req, res, next) => (forGuests(req) ? allowGuests : requireVerified)(req, res, next));

export const SOURCE_LABELS = {
  wusa: 'WUSA',
  uwaterloo: 'UWaterloo',
  athletics: 'Warriors Athletics',
  club: 'Club',
  student: 'Student-run',
};
// Map layers the user can toggle; each source belongs to one.
export const SOURCE_LAYERS = { wusa: 'campus', uwaterloo: 'campus', athletics: 'athletics', club: 'clubs', student: 'student' };

const handleOf = (email) => email.split('@')[0];

// Events that say newcomers are welcome, plus first-years-only meetups.
const BEGINNER = /\b(beginners?|no experience|all (skill )?levels|all welcome|everyone welcome|newcomers?|first[- ]years?|intro(duction)? to|learn to|learn how)\b/i;
const isBeginnerFriendly = (row) =>
  Boolean(row.first_years_only) || BEGINNER.test(`${row.title} ${row.description ?? ''} ${row.categories}`);

// Free when the listing says so; student-run events never charge.
const isFree = (row) => row.source === 'student' || /\bfree\b|^\$?0(\.00)?$/i.test(row.cost ?? '');

// :me is the signed-in user, for "am I going" and "have I saved it".
const SELECT = `
  SELECT e.*, b.name AS building_name, b.lat, b.lng, h.email AS host_email, c.name AS club_name,
         (SELECT COUNT(*) FROM event_rsvps r WHERE r.event_id = e.id) AS going_count,
         EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = e.id AND r.user_id = :me) AS going,
         EXISTS (SELECT 1 FROM saved_events s WHERE s.event_id = e.id AND s.user_id = :me) AS saved
  FROM events e
  LEFT JOIN buildings b ON b.code = e.building_code
  LEFT JOIN users h ON h.id = e.host_user_id
  LEFT JOIN clubs c ON c.id = e.club_id
`;

export function toEvent(row, { full = false, userId } = {}) {
  // Guests don't see who hosts a student-run event, since that's the host's email handle.
  const hidden = userId == null && row.source === 'student' && !row.club_id;
  const event = {
    id: row.id,
    source: row.source,
    // Events a club's exec posted are hosted like student-run ones, but belong to the club.
    sourceLabel: row.club_id ? SOURCE_LABELS.club : SOURCE_LABELS[row.source] ?? row.source,
    layer: row.club_id ? 'clubs' : SOURCE_LAYERS[row.source] ?? 'campus',
    club: row.club_id ? { id: row.club_id, name: row.club_name } : null,
    feed: row.feed,
    title: row.title,
    startAt: row.start_at,
    endAt: row.end_at,
    allDay: Boolean(row.all_day),
    location: row.location,
    building: row.building_code
      ? { code: row.building_code, name: row.building_name, lat: row.lat, lng: row.lng }
      : null,
    imageUrl: row.image_url,
    organizer: hidden ? 'A UWaterloo student' : row.organizer,
    categories: JSON.parse(row.categories),
    cost: row.cost,
    url: row.url,
    extra: JSON.parse(row.extra),
    host: row.club_id || hidden ? null : row.host_email ? handleOf(row.host_email) : null,
    isHost: row.host_user_id != null && row.host_user_id === userId,
    capacity: row.capacity,
    firstYearsOnly: Boolean(row.first_years_only),
    beginnerFriendly: isBeginnerFriendly(row),
    free: isFree(row),
    goingCount: row.going_count,
    going: Boolean(row.going),
    saved: Boolean(row.saved),
  };
  if (full) {
    event.description = row.description;
    // When we last fetched it from its source; student-run events don't have one.
    event.updatedAt = row.source === 'student' ? null : row.imported_at;
  }
  return event;
}

function findEvent(id, userId) {
  return db.prepare(`${SELECT} WHERE e.id = :id`).get({ id, me: userId });
}

// Upcoming events (including ones in progress). ?days= limits how far ahead (default 60).
// Off-campus varsity games are left out; the map only shows what's on or near campus.
eventsRouter.get('/', async (req, res) => {
  const days = Math.min(Number(req.query.days) || 60, 365);
  const now = new Date();
  const until = new Date(now.getTime() + days * 864e5).toISOString();
  const rows = await db
    .prepare(
      `${SELECT} WHERE COALESCE(e.end_at, e.start_at) >= :now AND e.start_at <= :until
         AND NOT (e.source = 'athletics' AND e.building_code IS NULL)
       ORDER BY e.start_at`
    )
    .all({ now: now.toISOString(), until, me: req.session.userId ?? null });
  const { t: lastImportedAt } = await db.prepare("SELECT MAX(imported_at) AS t FROM events WHERE source != 'student'").get();
  res.json({ events: rows.map((r) => toEvent(r, { userId: req.session.userId })), lastImportedAt });
});

// Choices for the host-an-event form.
eventsRouter.get('/host-options', async (req, res) => {
  res.json({
    categories: HOSTED_CATEGORIES,
    groupSize: { min: MIN_GROUP, max: MAX_GROUP },
    buildings: await db.prepare('SELECT code, name, lat, lng FROM buildings ORDER BY code').all(),
  });
});

// Host a student-run event. The host is automatically going.
eventsRouter.post('/', async (req, res) => {
  const userId = req.session.userId;
  const [values, error] = await validateHostedEvent(req.body);
  if (error) return res.status(400).json({ error });

  // Posting as a club needs the student to be one of its verified execs.
  let club = null;
  if (req.body.clubId) {
    club = await db.prepare('SELECT id, name FROM clubs WHERE id = ?').get(toId(req.body.clubId));
    if (!club || !(await canPost(club.id, userId))) return res.status(403).json({ error: "You can't post events for that club." });
  }

  const { email } = await db.prepare('SELECT email FROM users WHERE id = ?').get(userId);
  const id = `student:${randomBytes(6).toString('base64url')}`;
  const atLimit = await db.transaction(async () => {
    await lockUser(userId);
    const { n } = await db
      .prepare('SELECT COUNT(*) AS n FROM events WHERE host_user_id = ? AND start_at >= ?')
      .get(userId, new Date().toISOString());
    if (n >= MAX_UPCOMING_HOSTED) return true;

    await db.prepare(
      `INSERT INTO events (id, source, title, description, start_at, end_at, location, building_code,
                           organizer, categories, imported_at, host_user_id, capacity, extra, first_years_only, club_id)
       VALUES (:id, 'student', :title, :description, :start_at, :end_at, :location, :building_code,
               :organizer, :categories, :created_at, :host_user_id, :capacity, :extra, :first_years_only, :club_id)`
    ).run({
      ...values,
      id,
      organizer: club?.name ?? handleOf(email),
      created_at: new Date().toISOString(),
      host_user_id: userId,
      club_id: club?.id ?? null,
    });
    await db.prepare('INSERT INTO event_rsvps (event_id, user_id) VALUES (?, ?)').run(id, userId);
    return false;
  });
  if (atLimit) return res.status(400).json({ error: `You can host at most ${MAX_UPCOMING_HOSTED} upcoming events.` });
  res.status(201).json({ event: toEvent(await findEvent(id, userId), { full: true, userId }) });
});

eventsRouter.get('/:id', async (req, res) => {
  const userId = req.session.userId ?? null;
  const row = await findEvent(req.params.id, userId);
  if (!row) return res.status(404).json({ error: 'Event not found.' });
  const rsvps = await db
    .prepare(
      `SELECT u.first_name, u.year FROM event_rsvps r JOIN users u ON u.id = r.user_id
       WHERE r.event_id = ? ORDER BY r.created_at`
    )
    .all(row.id);
  // Only students with an account see who else is going, and only by first name.
  const attendees = userId == null ? [] : rsvps.map((a) => a.first_name ?? 'Student');
  const firstYearCount = rsvps.filter((a) => a.year === 1).length;
  const pairing = await buddyState(row.id, userId, row.start_at, row.all_day);
  const checkin = await checkinState(row, userId);
  // Counted on the team's stats page as "found an event".
  if (userId != null) {
    await db.prepare('INSERT INTO event_views (event_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING').run(row.id, userId);
  }
  res.json({ event: { ...toEvent(row, { full: true, userId }), attendees, firstYearCount, pairing, checkin } });
});

// Hosts cancel their own events.
eventsRouter.delete('/:id', async (req, res) => {
  const { changes } = await db
    .prepare('DELETE FROM events WHERE id = ? AND host_user_id = ?')
    .run(req.params.id, req.session.userId);
  if (changes === 0) return res.status(404).json({ error: 'Event not found.' });
  res.json({ ok: true });
});

// Returns [status, error] if the user can't join this event, else null.
function joinError(row, user) {
  if (new Date(row.end_at ?? row.start_at) < new Date()) return [400, 'This event has ended.'];
  if (row.first_years_only && !row.going && user.year !== 1) {
    return [403, 'This event is for first-years only. If you are one, add your year on your profile.'];
  }
  if (!row.going && row.capacity != null && row.going_count >= row.capacity) return [409, 'This event is full.'];
  return null;
}

const addRsvp = db.prepare('INSERT INTO event_rsvps (event_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING');
const lockEvent = db.prepare('SELECT id FROM events WHERE id = ? FOR UPDATE');

// Join an event. Full and finished events can't be joined.
eventsRouter.post('/:id/rsvp', async (req, res) => {
  const userId = req.session.userId;
  // Locking the event stops two people taking the last spot at once.
  const err = await db.transaction(async () => {
    await lockEvent.get(req.params.id);
    const row = await findEvent(req.params.id, userId);
    if (!row) return [404, 'Event not found.'];
    const user = await db.prepare('SELECT year FROM users WHERE id = ?').get(userId);
    const error = joinError(row, user);
    if (!error) await addRsvp.run(row.id, userId);
    return error;
  });
  if (err) return res.status(err[0]).json({ error: err[1] });
  res.json({ event: toEvent(await findEvent(req.params.id, userId), { userId }) });
});

// Leaving also turns off buddy pairing and takes you out of your buddy group.
eventsRouter.delete('/:id/rsvp', async (req, res) => {
  const userId = req.session.userId;
  const row = await findEvent(req.params.id, userId);
  if (!row) return res.status(404).json({ error: 'Event not found.' });
  if (row.host_user_id === userId) return res.status(400).json({ error: "You're hosting this one. Cancel the event instead." });
  await optOut(row.id, userId);
  await db.prepare('DELETE FROM event_rsvps WHERE event_id = ? AND user_id = ?').run(row.id, userId);
  res.json({ event: toEvent(await findEvent(row.id, userId), { userId }) });
});

// Ask to be paired with someone else going alone. You have to join the event first.
eventsRouter.post('/:id/buddy', async (req, res) => {
  const userId = req.session.userId;
  const row = await findEvent(req.params.id, userId);
  if (!row) return res.status(404).json({ error: 'Event not found.' });
  if (row.host_user_id === userId) return res.status(400).json({ error: "You're hosting this one, so you won't be going alone." });
  if (new Date(row.end_at ?? row.start_at) < new Date()) return res.status(400).json({ error: 'This event has ended.' });
  if (!row.going) return res.status(400).json({ error: 'Join the event first, then turn on pairing.' });
  await optIn(row.id, userId);
  res.json({ pairing: await buddyState(row.id, userId, row.start_at, row.all_day) });
});

eventsRouter.delete('/:id/buddy', async (req, res) => {
  const userId = req.session.userId;
  const row = await findEvent(req.params.id, userId);
  if (!row) return res.status(404).json({ error: 'Event not found.' });
  await optOut(row.id, userId);
  res.json({ pairing: await buddyState(row.id, userId, row.start_at, row.all_day) });
});

// Leave your buddy group and be matched with different people.
eventsRouter.post('/:id/buddy/swap', async (req, res) => {
  const userId = req.session.userId;
  const row = await findEvent(req.params.id, userId);
  if (!row) return res.status(404).json({ error: 'Event not found.' });
  if (!(await swapGroup(row.id, userId))) return res.status(400).json({ error: "You aren't in a buddy group for this event." });
  res.json({ pairing: await buddyState(row.id, userId, row.start_at, row.all_day) });
});

// "I'm still going", in the 2 days before the event. Buddies see each other's email once both have.
eventsRouter.post('/:id/buddy/confirm', async (req, res) => {
  const userId = req.session.userId;
  const row = await findEvent(req.params.id, userId);
  if (!row) return res.status(404).json({ error: 'Event not found.' });
  const error = await confirmGoing(row, userId);
  if (error) return res.status(400).json({ error });
  res.json({ pairing: await buddyState(row.id, userId, row.start_at, row.all_day) });
});

// Your buddy group's chat. The page polls this while it's open.
eventsRouter.get('/:id/buddy/messages', async (req, res) => {
  const messages = await groupMessages(req.params.id, req.session.userId);
  if (!messages) return res.status(404).json({ error: "You aren't in a buddy group for this event." });
  res.json({ messages });
});

eventsRouter.post('/:id/buddy/messages', async (req, res) => {
  const error = await postMessage(req.params.id, req.session.userId, req.body.body);
  if (error) return res.status(400).json({ error });
  res.status(201).json({ messages: await groupMessages(req.params.id, req.session.userId) });
});

// After the event: { attended, metBuddy }.
eventsRouter.post('/:id/checkin', async (req, res) => {
  const userId = req.session.userId;
  const row = await findEvent(req.params.id, userId);
  if (!row) return res.status(404).json({ error: 'Event not found.' });
  const error = await saveCheckin(row, userId, req.body);
  if (error) return res.status(400).json({ error });
  res.json({ checkin: await checkinState(row, userId) });
});

// Save an event for later without joining it. Saving twice is a no-op.
eventsRouter.post('/:id/save', async (req, res) => {
  const { changes } = await db
    .prepare('INSERT INTO saved_events (user_id, event_id) SELECT ?, id FROM events WHERE id = ? ON CONFLICT DO NOTHING')
    .run(req.session.userId, req.params.id);
  if (changes === 0 && !(await db.prepare('SELECT 1 FROM events WHERE id = ?').get(req.params.id))) {
    return res.status(404).json({ error: 'Event not found.' });
  }
  res.json({ saved: true });
});

eventsRouter.delete('/:id/save', async (req, res) => {
  await db.prepare('DELETE FROM saved_events WHERE user_id = ? AND event_id = ?').run(req.session.userId, req.params.id);
  res.json({ saved: false });
});
