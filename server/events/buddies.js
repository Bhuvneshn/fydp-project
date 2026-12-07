// Buddy pairing: students going to an event alone opt in, and are matched two at a time,
// first come first served. First-years are only paired with other first-years, so someone new to
// campus meets someone else who's new. Matched buddies see each other's name, year and email.
import { db } from '../db.js';
import { MEET_MINUTES_BEFORE, notifyPaired } from './notify.js';

const handleOf = (email) => email.split('@')[0];

const findRow = db.prepare('SELECT * FROM event_buddies WHERE event_id = ? AND user_id = ?');
// Others waiting on this event who could be paired with :me: both first-years or neither, and
// neither has blocked the other.
const WAITING_FOR_ME = `
  FROM event_buddies b JOIN users u ON u.id = b.user_id
  WHERE b.event_id = :event AND b.user_id != :me AND b.buddy_user_id IS NULL
    AND COALESCE(u.year = 1, false) = COALESCE((SELECT year = 1 FROM users WHERE id = :me), false)
    AND NOT EXISTS (
      SELECT 1 FROM user_blocks k
      WHERE (k.blocker_id = :me AND k.blocked_id = b.user_id) OR (k.blocker_id = b.user_id AND k.blocked_id = :me)
    )
`;
const nextWaiting = db.prepare(`SELECT b.user_id ${WAITING_FOR_ME} ORDER BY b.created_at, b.user_id LIMIT 1`);
const countWaiting = db.prepare(`SELECT COUNT(*) AS n ${WAITING_FOR_ME}`);
const setBuddy = db.prepare('UPDATE event_buddies SET buddy_user_id = ? WHERE event_id = ? AND user_id = ?');

const lockEvent = db.prepare('SELECT pg_advisory_xact_lock(hashtext(?))');

// Pairing runs one at a time per event, so two people can't be matched with the same person.
// Pairs made along the way are emailed once the transaction has committed.
async function inTransaction(eventId, fn) {
  const made = [];
  await db.transaction(async () => {
    await lockEvent.get(eventId);
    await fn(made);
  });
  for (const [a, b] of made) {
    notifyPaired(eventId, a, b).catch((err) => console.error(`Pairing email for ${eventId} failed:`, err.message));
  }
}

// Pair this (unmatched) user with whoever has been waiting longest, if anyone.
async function match(eventId, userId, made) {
  const other = await nextWaiting.get({ event: eventId, me: userId });
  if (!other) return;
  await setBuddy.run(other.user_id, eventId, userId);
  await setBuddy.run(userId, eventId, other.user_id);
  made.push([userId, other.user_id]);
}

// The caller must already be going. Opting in again is a no-op.
export function optIn(eventId, userId) {
  return inTransaction(eventId, async (made) => {
    const { changes } = await db
      .prepare('INSERT INTO event_buddies (event_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING')
      .run(eventId, userId);
    if (changes) await match(eventId, userId, made);
  });
}

// Turning pairing off (or leaving the event) frees your buddy to be matched with someone else.
export function optOut(eventId, userId) {
  return inTransaction(eventId, async (made) => {
    const row = await findRow.get(eventId, userId);
    if (!row) return;
    await db.prepare('DELETE FROM event_buddies WHERE event_id = ? AND user_id = ?').run(eventId, userId);
    if (row.buddy_user_id != null) {
      await setBuddy.run(null, eventId, row.buddy_user_id);
      await match(eventId, row.buddy_user_id, made);
    }
  });
}

// Block your buddy on this event: you're both unpaired here and anywhere else you're paired with
// each other, and each of you is matched with someone else if anyone is waiting. Returns the
// blocked student's id, or null if you have no buddy on this event.
export async function blockBuddy(eventId, userId) {
  const row = await findRow.get(eventId, userId);
  const blockedId = row?.buddy_user_id;
  if (blockedId == null) return null;
  await db
    .prepare('INSERT INTO user_blocks (blocker_id, blocked_id) VALUES (?, ?) ON CONFLICT DO NOTHING')
    .run(userId, blockedId);
  const shared = await db
    .prepare('SELECT event_id FROM event_buddies WHERE user_id = ? AND buddy_user_id = ?')
    .all(userId, blockedId);
  for (const { event_id: id } of shared) {
    await inTransaction(id, async (made) => {
      // Someone may have changed the pairing since; only undo it if it's still the two of you.
      const mine = await findRow.get(id, userId);
      if (mine?.buddy_user_id !== blockedId) return;
      await setBuddy.run(null, id, userId);
      await setBuddy.run(null, id, blockedId);
      await match(id, userId, made);
      await match(id, blockedId, made);
    });
  }
  return blockedId;
}

// What the event page shows: whether you're opted in, your buddy once matched,
// and how many others you could be paired with are waiting for one.
const countAllWaiting = db.prepare('SELECT COUNT(*) AS n FROM event_buddies WHERE event_id = ? AND buddy_user_id IS NULL');

// userId is null for guests, who just see how many people are waiting.
export async function buddyState(eventId, userId, startAt, allDay) {
  const row = userId == null ? null : await findRow.get(eventId, userId);
  const { n } = userId == null ? await countAllWaiting.get(eventId) : await countWaiting.get({ event: eventId, me: userId });
  let buddy = null;
  if (row?.buddy_user_id != null) {
    const u = await db.prepare('SELECT email, first_name, year FROM users WHERE id = ?').get(row.buddy_user_id);
    buddy = { handle: handleOf(u.email), email: u.email, name: u.first_name, year: u.year };
  }
  return {
    optedIn: Boolean(row),
    buddy,
    waitingCount: n,
    meetAt: allDay ? null : new Date(new Date(startAt).getTime() - MEET_MINUTES_BEFORE * 60_000).toISOString(),
  };
}
