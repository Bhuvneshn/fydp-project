// After an event, students who joined say whether they went and, if they were in a buddy group,
// whether they met. They're asked on Home and the event page for CHECKIN_DAYS after it ends.
import { db } from '../db.js';

export const CHECKIN_DAYS = 14;

const ended = (e) => new Date(e.end_at ?? e.start_at) < new Date();
const expired = (e) => new Date(e.end_at ?? e.start_at) < new Date(Date.now() - CHECKIN_DAYS * 864e5);

// Events you joined (not hosted) that ended recently and you haven't answered for, newest first.
export function pendingCheckins(userId) {
  return db
    .prepare(
      `SELECT e.*, b.group_id IS NOT NULL AS had_group
       FROM event_rsvps r JOIN events e ON e.id = r.event_id
       LEFT JOIN event_buddies b ON b.event_id = r.event_id AND b.user_id = r.user_id
       WHERE r.user_id = :me AND e.host_user_id IS DISTINCT FROM :me
         AND COALESCE(e.end_at, e.start_at) < :now AND COALESCE(e.end_at, e.start_at) >= :since
         AND NOT EXISTS (SELECT 1 FROM event_checkins c WHERE c.event_id = e.id AND c.user_id = :me)
       ORDER BY e.start_at DESC`
    )
    .all({ me: userId, now: new Date().toISOString(), since: new Date(Date.now() - CHECKIN_DAYS * 864e5).toISOString() });
}

// For the event page: null unless you joined this event and it has ended. `answer` is what you
// said, if you've answered; `due` means it should ask.
export async function checkinState(event, userId) {
  if (userId == null || !event.going || event.host_user_id === userId || !ended(event)) return null;
  const answer = await db.prepare('SELECT attended, met_buddy FROM event_checkins WHERE event_id = ? AND user_id = ?').get(event.id, userId);
  const group = await db.prepare('SELECT group_id FROM event_buddies WHERE event_id = ? AND user_id = ?').get(event.id, userId);
  return {
    due: !answer && !expired(event),
    hadGroup: group?.group_id != null,
    answer: answer ? { attended: answer.attended, metBuddy: answer.met_buddy } : null,
  };
}

// { attended, metBuddy }. metBuddy is only asked when you went and had a buddy group.
// Answering again replaces your answer. Returns an error message, or null once saved.
export async function saveCheckin(event, userId, { attended, metBuddy }) {
  if (typeof attended !== 'boolean') return 'Say whether you went.';
  if (!event.going) return "You didn't join this event.";
  if (event.host_user_id === userId) return 'Hosts are counted as going.';
  if (!ended(event)) return "This event hasn't ended yet.";
  const group = await db.prepare('SELECT group_id FROM event_buddies WHERE event_id = ? AND user_id = ?').get(event.id, userId);
  const hadGroup = group?.group_id != null;
  const asked = hadGroup && attended;
  if (asked && typeof metBuddy !== 'boolean') return 'Say whether you met your buddy group.';
  await db
    .prepare(
      `INSERT INTO event_checkins (event_id, user_id, event_title, attended, had_group, met_buddy)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (event_id, user_id) DO UPDATE SET
         attended = excluded.attended, had_group = excluded.had_group, met_buddy = excluded.met_buddy, created_at = now_iso()`
    )
    .run(event.id, userId, event.title, attended, hadGroup, asked ? metBuddy : null);
  return null;
}
