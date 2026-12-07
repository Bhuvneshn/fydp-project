// Buddy pairing: students going to an event alone opt in and are matched into small buddy groups,
// first come first served. A new student is paired with whoever has waited longest. If nobody is
// waiting, they join an existing group with room (up to GROUP_MAX), so nobody is left out. If
// there's nobody at all, the event page and the reminder email point to other events where people
// are waiting.
// First-years are only grouped with other first-years, and students who blocked each other are
// never grouped. Students who ask for it are only grouped with the same gender. Group members see each other's first name and year, and in the 2 days before the
// event they confirm they're still going. Two members see each other's email once both have.
import { db } from '../db.js';
import { MEET_MINUTES_BEFORE, notifyGrouped } from './notify.js';

export const GROUP_MAX = 4;
export const CONFIRM_HOURS = 48;

// Confirming opens CONFIRM_HOURS before the start and stays open until the event ends.
export const confirmOpensAt = (startAt) => new Date(new Date(startAt).getTime() - CONFIRM_HOURS * 3600_000);

const handleOf = (email) => email.split('@')[0];

// SQL that's true when students a and b can be in a group together on event ev: both first-years
// or neither, the same gender if either asked for that, neither has blocked the other, and neither
// asked to move away from the other here.
const compatible = (a, b, ev = ':event') => `
  COALESCE((SELECT year = 1 FROM users WHERE id = ${a}), false) = COALESCE((SELECT year = 1 FROM users WHERE id = ${b}), false)
  AND (
    NOT EXISTS (SELECT 1 FROM users x WHERE x.id IN (${a}, ${b}) AND x.same_gender_only)
    OR (SELECT gender FROM users WHERE id = ${a}) = (SELECT gender FROM users WHERE id = ${b})
  )
  AND NOT EXISTS (
    SELECT 1 FROM user_blocks k
    WHERE (k.blocker_id = ${a} AND k.blocked_id = ${b}) OR (k.blocker_id = ${b} AND k.blocked_id = ${a})
  )
  AND NOT EXISTS (
    SELECT 1 FROM buddy_skips s
    WHERE s.event_id = ${ev} AND ((s.user_id = ${a} AND s.skipped_id = ${b}) OR (s.user_id = ${b} AND s.skipped_id = ${a}))
  )`;

const findRow = db.prepare('SELECT * FROM event_buddies WHERE event_id = ? AND user_id = ?');
// Others waiting on this event who could be paired with :me.
const WAITING_FOR_ME = `
  FROM event_buddies b
  WHERE b.event_id = :event AND b.user_id != :me AND b.group_id IS NULL AND ${compatible(':me', 'b.user_id')}
`;
const nextWaiting = db.prepare(`SELECT b.user_id ${WAITING_FOR_ME} ORDER BY b.created_at, b.user_id LIMIT 1`);
const countWaiting = db.prepare(`SELECT COUNT(*) AS n ${WAITING_FOR_ME}`);
const countAllWaiting = db.prepare('SELECT COUNT(*) AS n FROM event_buddies WHERE event_id = ? AND group_id IS NULL');

// A group on this event with room, where :me gets on with everyone. Smallest first, so groups
// grow to 3 before any reaches 4.
const SIZE = '(SELECT COUNT(*) FROM event_buddies m WHERE m.group_id = g.id)';
const openGroup = db.prepare(`
  SELECT g.id FROM buddy_groups g
  WHERE g.event_id = :event AND ${SIZE} < :max
    AND NOT EXISTS (SELECT 1 FROM event_buddies m WHERE m.group_id = g.id AND NOT (${compatible(':me', 'm.user_id')}))
  ORDER BY ${SIZE}, g.created_at, g.id LIMIT 1
`);
const newGroup = db.prepare('INSERT INTO buddy_groups (event_id) VALUES (?) RETURNING id');
const setGroup = db.prepare('UPDATE event_buddies SET group_id = ? WHERE event_id = ? AND user_id = ?');
const membersOf = db.prepare('SELECT user_id FROM event_buddies WHERE group_id = ? ORDER BY created_at, user_id');

const lockEvent = db.prepare('SELECT pg_advisory_xact_lock(hashtext(?))');

// Pairing runs one at a time per event, so two people can't be matched into different groups at
// once. Matches made along the way are emailed once the transaction has committed.
async function inTransaction(eventId, fn) {
  const made = [];
  const result = await db.transaction(async () => {
    await lockEvent.get(eventId);
    return fn(made);
  });
  for (const { groupId, joined } of made) {
    notifyGrouped(eventId, groupId, joined).catch((err) => console.error(`Buddy email for ${eventId} failed:`, err.message));
  }
  return result;
}

// Put this (unmatched) user with whoever has waited longest, or else into a group with room.
async function match(eventId, userId, made) {
  const other = await nextWaiting.get({ event: eventId, me: userId });
  if (other) {
    const { id } = await newGroup.get(eventId);
    await setGroup.run(id, eventId, userId);
    await setGroup.run(id, eventId, other.user_id);
    made.push({ groupId: id, joined: [other.user_id, userId] });
    return;
  }
  const group = await openGroup.get({ event: eventId, me: userId, max: GROUP_MAX });
  if (group) {
    await setGroup.run(group.id, eventId, userId);
    made.push({ groupId: group.id, joined: [userId] });
  }
}

// After someone leaves a group: a group left with one person is dissolved and that person is
// matched again.
async function afterLeaving(eventId, groupId, made) {
  const rest = await membersOf.all(groupId);
  if (rest.length > 1) return;
  await db.prepare('DELETE FROM buddy_groups WHERE id = ?').run(groupId);
  if (rest.length === 1) await match(eventId, rest[0].user_id, made);
}

// Take this user out of their group; they stay opted in, waiting.
async function leaveGroup(eventId, userId, made) {
  const row = await findRow.get(eventId, userId);
  if (row?.group_id == null) return;
  await setGroup.run(null, eventId, userId);
  await afterLeaving(eventId, row.group_id, made);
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

// Turning pairing off (or leaving the event) takes you out of your group.
export function optOut(eventId, userId) {
  return inTransaction(eventId, async (made) => {
    // Remove the row first, so the people left behind can't be matched with you again.
    const row = await db.prepare('DELETE FROM event_buddies WHERE event_id = ? AND user_id = ? RETURNING group_id').get(eventId, userId);
    if (row?.group_id != null) await afterLeaving(eventId, row.group_id, made);
  });
}

// "Find me a different group": you leave your group and are matched again, never with the
// people you just left (for this event). Returns false if you weren't in a group.
export function swapGroup(eventId, userId) {
  return inTransaction(eventId, async (made) => {
    const row = await findRow.get(eventId, userId);
    if (row?.group_id == null) return false;
    await db
      .prepare(
        `INSERT INTO buddy_skips (event_id, user_id, skipped_id)
         SELECT ?, ?, user_id FROM event_buddies WHERE group_id = ? AND user_id != ? ON CONFLICT DO NOTHING`
      )
      .run(eventId, userId, row.group_id, userId);
    await leaveGroup(eventId, userId, made);
    await match(eventId, userId, made);
    return true;
  });
}

const sameGroup = db.prepare(`
  SELECT o.user_id FROM event_buddies me JOIN event_buddies o ON o.group_id = me.group_id AND o.user_id != me.user_id
  WHERE me.event_id = ? AND me.user_id = ? AND o.user_id = ?
`);

// Whether otherId is in userId's buddy group for this event.
export async function inMyGroup(eventId, userId, otherId) {
  return Boolean(await sameGroup.get(eventId, userId, otherId));
}

// Block someone in your group on this event. On every event where you're grouped with them, you
// leave the group and are matched again (a group left with just them is dissolved, and they're
// matched again too). Returns false if they aren't in your group here.
export async function blockBuddy(eventId, userId, blockedId) {
  if (!(await inMyGroup(eventId, userId, blockedId))) return false;
  await db
    .prepare('INSERT INTO user_blocks (blocker_id, blocked_id) VALUES (?, ?) ON CONFLICT DO NOTHING')
    .run(userId, blockedId);
  const shared = await db
    .prepare(
      `SELECT me.event_id FROM event_buddies me JOIN event_buddies o ON o.group_id = me.group_id
       WHERE me.user_id = ? AND o.user_id = ?`
    )
    .all(userId, blockedId);
  for (const { event_id: id } of shared) {
    await inTransaction(id, async (made) => {
      // Someone may have changed the groups since; only act if you're still together.
      if (!(await inMyGroup(id, userId, blockedId))) return;
      await leaveGroup(id, userId, made);
      await match(id, userId, made);
    });
  }
  return true;
}

export const MESSAGE_MAX = 500;
const MESSAGES_PER_MINUTE = 10;

// Your group's chat, oldest first. Returns null if you aren't in a group.
export async function groupMessages(eventId, userId) {
  const row = await findRow.get(eventId, userId);
  if (row?.group_id == null) return null;
  const rows = await db
    .prepare(
      `SELECT m.id, m.user_id, m.body, m.created_at, u.first_name FROM buddy_messages m JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ? ORDER BY m.id DESC LIMIT 200`
    )
    .all(row.group_id);
  return rows.reverse().map((m) => ({
    id: m.id,
    mine: m.user_id === userId,
    name: m.first_name ?? 'Student',
    body: m.body,
    createdAt: m.created_at,
  }));
}

// Post to your group's chat. Returns an error message, or null once sent.
export async function postMessage(eventId, userId, text) {
  const body = String(text ?? '').trim();
  if (!body) return 'Write a message first.';
  if (body.length > MESSAGE_MAX) return `Keep it under ${MESSAGE_MAX} characters.`;
  const row = await findRow.get(eventId, userId);
  if (row?.group_id == null) return "You aren't in a buddy group for this event.";
  const { n } = await db
    .prepare('SELECT COUNT(*) AS n FROM buddy_messages WHERE user_id = ? AND created_at > ?')
    .get(userId, new Date(Date.now() - 60_000).toISOString());
  if (n >= MESSAGES_PER_MINUTE) return 'Slow down a little, then try again.';
  await db.prepare('INSERT INTO buddy_messages (group_id, user_id, body) VALUES (?, ?, ?)').run(row.group_id, userId, body);
  return null;
}

// Mark yourself as still going. Returns an error message, or null once confirmed.
export async function confirmGoing(event, userId) {
  const now = new Date();
  if (now < confirmOpensAt(event.start_at)) return `You can confirm from ${CONFIRM_HOURS / 24} days before the event.`;
  if (now > new Date(event.end_at ?? event.start_at)) return 'This event has ended.';
  const { changes } = await db
    .prepare('UPDATE event_buddies SET confirmed_at = COALESCE(confirmed_at, now_iso()) WHERE event_id = ? AND user_id = ?')
    .run(event.id, userId);
  return changes ? null : "Turn on pairing first.";
}

// The rest of someone's group, as they're allowed to see it: email (and the handle, which is
// the start of the email) only for members who've confirmed, once you have too.
export async function groupFor(eventId, userId) {
  const row = await findRow.get(eventId, userId);
  if (row?.group_id == null) return null;
  const members = await db
    .prepare(
      `SELECT u.id, u.email, u.first_name, u.year, b.confirmed_at FROM event_buddies b JOIN users u ON u.id = b.user_id
       WHERE b.group_id = ? AND b.user_id != ? ORDER BY b.created_at, b.user_id`
    )
    .all(row.group_id, userId);
  return members.map((u) => {
    const shared = Boolean(row.confirmed_at && u.confirmed_at);
    return {
      id: u.id,
      name: u.first_name,
      year: u.year,
      confirmed: Boolean(u.confirmed_at),
      handle: shared ? handleOf(u.email) : null,
      email: shared ? u.email : null,
    };
  });
}

// When nobody here can be paired with you: up to 3 other upcoming events (in the next 2 weeks)
// where a student you could be grouped with is waiting, or a group you'd fit in has room. Events
// sharing a category with this one come first, then the soonest. Events you're already pairing
// on, hosting, or that are full are left out.
const ELSEWHERE_DAYS = 14;
const elsewhereQuery = db.prepare(`
  SELECT * FROM (
    SELECT e.id, e.title, e.start_at, e.end_at, e.all_day,
      (SELECT COUNT(*) FROM event_buddies b
        WHERE b.event_id = e.id AND b.group_id IS NULL AND b.user_id != :me AND ${compatible(':me', 'b.user_id', 'e.id')}) AS waiting,
      EXISTS (
        SELECT 1 FROM buddy_groups g WHERE g.event_id = e.id AND ${SIZE} < :max
          AND NOT EXISTS (SELECT 1 FROM event_buddies m WHERE m.group_id = g.id AND NOT (${compatible(':me', 'm.user_id', 'e.id')}))
      ) AS has_room,
      EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(CAST(e.categories AS jsonb)) c
        WHERE c IN (SELECT jsonb_array_elements_text(CAST(t.categories AS jsonb)) FROM events t WHERE t.id = :event)
      ) AS same_kind
    FROM events e
    WHERE e.id != :event AND e.start_at > :now AND e.start_at <= :until
      AND e.host_user_id IS DISTINCT FROM :me
      AND NOT EXISTS (SELECT 1 FROM event_buddies x WHERE x.event_id = e.id AND x.user_id = :me)
      AND (e.capacity IS NULL OR e.capacity > (SELECT COUNT(*) FROM event_rsvps r WHERE r.event_id = e.id)
        OR EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = e.id AND r.user_id = :me))
  ) x
  WHERE waiting > 0 OR has_room
  ORDER BY same_kind DESC, start_at
  LIMIT 3
`);

export async function pairingElsewhere(eventId, userId, now = new Date()) {
  const rows = await elsewhereQuery.all({
    event: eventId,
    me: userId,
    max: GROUP_MAX,
    now: now.toISOString(),
    until: new Date(now.getTime() + ELSEWHERE_DAYS * 864e5).toISOString(),
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    startAt: r.start_at,
    endAt: r.end_at,
    allDay: Boolean(r.all_day),
    waiting: Number(r.waiting),
  }));
}

// What the event page shows: whether you're opted in and confirmed, the rest of your group once
// matched, and how many others you could be paired with are waiting. userId is null for guests,
// who just see how many people are waiting.
export async function buddyState(eventId, userId, startAt, allDay) {
  const row = userId == null ? null : await findRow.get(eventId, userId);
  const { n } = userId == null ? await countAllWaiting.get(eventId) : await countWaiting.get({ event: eventId, me: userId });
  return {
    optedIn: Boolean(row),
    confirmed: Boolean(row?.confirmed_at),
    confirmOpensAt: confirmOpensAt(startAt).toISOString(),
    group: row?.group_id != null ? await groupFor(eventId, userId) : null,
    waitingCount: n,
    // Opted in with nobody to pair with yet: where people you could be grouped with are waiting.
    elsewhere: row && row.group_id == null ? await pairingElsewhere(eventId, userId) : [],
    meetAt: allDay ? null : new Date(new Date(startAt).getTime() - MEET_MINUTES_BEFORE * 60_000).toISOString(),
  };
}
