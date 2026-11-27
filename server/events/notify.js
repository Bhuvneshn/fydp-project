// Emails about events: one to each buddy when they're paired, and a reminder about a day before
// each event a student is going to. Both only go out when email sending is set up.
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

const nameOf = (u) => u.first_name ?? u.email.split('@')[0];
const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const placeOf = (e) => e.building_name ?? e.location ?? 'the venue';
const whenOf = (e) => (e.all_day ? `${dayFmt.format(new Date(e.start_at))}, all day` : whenFmt.format(new Date(e.start_at)));
const meetAt = (e) => timeFmt.format(new Date(new Date(e.start_at).getTime() - MEET_MINUTES_BEFORE * 60_000));
const linkTo = (e) => (APP_URL ? `${APP_URL}/events/${encodeURIComponent(e.id)}` : null);

const findEvent = db.prepare(
  `SELECT e.*, b.name AS building_name FROM events e LEFT JOIN buildings b ON b.code = e.building_code WHERE e.id = ?`
);
const findUser = db.prepare('SELECT id, email, first_name FROM users WHERE id = ?');

function buddyLine(event, buddy) {
  const meet = event.all_day ? '' : ` Meet outside ${placeOf(event)} at ${meetAt(event)}.`;
  return `You're paired with ${nameOf(buddy)} (${buddy.email}).${meet}`;
}

function compose(paragraphs, event) {
  const link = linkTo(event);
  const all = link ? [...paragraphs, `See the event: ${link}`] : paragraphs;
  return {
    text: all.join('\n\n'),
    html: all.map((p) => `<p>${escape(p)}</p>`).join(''),
  };
}

// Each of the two students gets an email about the other.
export async function notifyPaired(eventId, aId, bId) {
  if (!emailConfigured) return;
  const [event, a, b] = await Promise.all([findEvent.get(eventId), findUser.get(aId), findUser.get(bId)]);
  if (!event || !a || !b) return;
  for (const [me, buddy] of [[a, b], [b, a]]) {
    await sendEmail({
      to: me.email,
      subject: `You have a buddy for ${event.title}`,
      ...compose([`Hi ${nameOf(me)},`, `${buddyLine(event, buddy)} Say hi before the event so you can find each other.`, `${event.title}, ${whenOf(event)}, at ${placeOf(event)}.`], event),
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
      const pair = await db
        .prepare('SELECT buddy_user_id FROM event_buddies WHERE event_id = ? AND user_id = ?')
        .get(eventId, userId);
      const buddy = pair?.buddy_user_id ? await findUser.get(pair.buddy_user_id) : null;
      await sendEmail({
        to: me.email,
        subject: `Reminder: ${event.title}`,
        ...compose(
          [`Hi ${nameOf(me)},`, `${event.title} is ${whenOf(event)}, at ${placeOf(event)}.`, ...(buddy ? [buddyLine(event, buddy)] : [])],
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
