// Emails about events: one to each student when they're put in a buddy group, and a reminder
// about a day before each event a student is going to. Both only go out when email sending is set up.
import { db } from '../db.js';
import { emailConfigured, sendEmail } from '../email.js';

// Suggested meeting time, before the event starts.
export const MEET_MINUTES_BEFORE = 10;
const REMINDER_HOURS = 24;
export const REMINDER_EVERY_MS = 15 * 60 * 1000;

const APP_URL = process.env.APP_URL?.replace(/\/$/, '');
const whenFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto', weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
const timeFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', hour: 'numeric', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', weekday: 'long', month: 'long', day: 'numeric' });

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const placeOf = (e) => e.building_name ?? e.location ?? 'the venue';
const whenOf = (e) => (e.all_day ? `${dayFmt.format(new Date(e.start_at))}, all day` : whenFmt.format(new Date(e.start_at)));
const meetAt = (e) => timeFmt.format(new Date(new Date(e.start_at).getTime() - MEET_MINUTES_BEFORE * 60_000));
const linkTo = (e) => (APP_URL ? `${APP_URL}/events/${encodeURIComponent(e.id)}` : null);

const findEvent = db.prepare(
  `SELECT e.*, b.name AS building_name FROM events e LEFT JOIN buildings b ON b.code = e.building_code WHERE e.id = ?`
);
const findUser = db.prepare('SELECT id, email, first_name FROM users WHERE id = ?');

const groupOf = db.prepare(
  `SELECT u.id, u.email, u.first_name FROM event_buddies b JOIN users u ON u.id = b.user_id
   WHERE b.group_id = ? ORDER BY b.created_at, b.user_id`
);

// First names only: emails are shared on the event page once buddies confirm they're going.
const nameOf = (u) => u.first_name ?? 'a student';
const hi = (u) => (u.first_name ? `Hi ${u.first_name},` : 'Hi,');
const listNames = (people) => {
  const names = people.map(nameOf);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
};

const CONFIRM_NOTE = "In the 2 days before the event, confirm on the event page that you're still going. You'll see each other's emails once you've both confirmed.";

function buddyLine(event, others) {
  const meet = event.all_day ? '' : ` Meet outside ${placeOf(event)} at ${meetAt(event)}.`;
  return `Your buddy group: ${listNames(others)}.${meet}`;
}

function compose(paragraphs, event) {
  const link = linkTo(event);
  const all = link ? [...paragraphs, `See the event: ${link}`] : paragraphs;
  return {
    text: all.join('\n\n'),
    html: all.map((p) => `<p>${escape(p)}</p>`).join(''),
  };
}

// Students who just joined a group get an email about everyone in it; students already in it
// hear who joined.
export async function notifyGrouped(eventId, groupId, joinedIds) {
  if (!emailConfigured) return;
  const [event, members] = await Promise.all([findEvent.get(eventId), groupOf.all(groupId)]);
  if (!event || members.length < 2) return;
  const about = `${event.title}, ${whenOf(event)}, at ${placeOf(event)}.`;
  for (const me of members) {
    const others = members.filter((u) => u.id !== me.id);
    const joined = joinedIds.includes(me.id);
    const newcomers = others.filter((u) => joinedIds.includes(u.id));
    if (!joined && newcomers.length === 0) continue;
    await sendEmail({
      to: me.email,
      ...(joined
        ? { subject: `You have ${others.length > 1 ? 'buddies' : 'a buddy'} for ${event.title}` }
        : { subject: `${listNames(newcomers)} joined your buddy group for ${event.title}` }),
      ...compose([hi(me), buddyLine(event, others), CONFIRM_NOTE, about], event),
    });
  }
}

// Claims every reminder now due in one statement, so a reminder is never sent twice, then sends
// them. Returns how many were sent.
export async function sendReminders(now = new Date()) {
  if (!emailConfigured) return 0;
  const due = await db
    .prepare(
      `UPDATE event_rsvps r SET reminded_at = now_iso() FROM events e
       WHERE e.id = r.event_id AND r.reminded_at IS NULL AND e.start_at > ? AND e.start_at <= ?
       RETURNING r.event_id, r.user_id`
    )
    .all(now.toISOString(), new Date(now.getTime() + REMINDER_HOURS * 3600_000).toISOString());

  let sent = 0;
  for (const { event_id: eventId, user_id: userId } of due) {
    try {
      const [event, me] = await Promise.all([findEvent.get(eventId), findUser.get(userId)]);
      const row = await db.prepare('SELECT group_id FROM event_buddies WHERE event_id = ? AND user_id = ?').get(eventId, userId);
      const others = row?.group_id ? (await groupOf.all(row.group_id)).filter((u) => u.id !== userId) : [];
      await sendEmail({
        to: me.email,
        subject: `Reminder: ${event.title}`,
        ...compose(
          [hi(me), `${event.title} is ${whenOf(event)}, at ${placeOf(event)}.`, ...(others.length ? [buddyLine(event, others), CONFIRM_NOTE] : [])],
          event
        ),
      });
      sent++;
    } catch (err) {
      console.error(`Reminder for ${eventId} to user ${userId} failed:`, err.message);
    }
  }
  return sent;
}
