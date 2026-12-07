// The team's stats page: how many students get from finding an event to meeting their buddy
// group. "Found" counts students who opened an event page while logged in, so it starts from
// when that was added. Joined counts come from events still stored (see KEEP_PAST_DAYS).
import { Router } from 'express';
import { db } from './db.js';
import { requireVerified } from './auth.js';
import { requireAdmin } from './admins.js';

export const statsRouter = Router();
statsRouter.use(requireVerified, requireAdmin);

statsRouter.get('/', async (req, res) => {
  const s = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM users) AS signed_up,
         (SELECT COUNT(DISTINCT user_id) FROM event_views) AS found,
         (SELECT COUNT(DISTINCT r.user_id) FROM event_rsvps r JOIN events e ON e.id = r.event_id
           WHERE e.host_user_id IS DISTINCT FROM r.user_id) AS joined,
         (SELECT COUNT(DISTINCT user_id) FROM event_checkins WHERE attended) AS attended,
         (SELECT COUNT(DISTINCT user_id) FROM event_buddies) AS pairing_on,
         (SELECT COUNT(DISTINCT user_id) FROM event_buddies WHERE group_id IS NOT NULL) AS grouped,
         (SELECT COUNT(DISTINCT user_id) FROM event_checkins WHERE met_buddy) AS met_buddy,
         (SELECT COUNT(*) FROM event_rsvps r JOIN events e ON e.id = r.event_id
           WHERE e.host_user_id IS DISTINCT FROM r.user_id) AS rsvps,
         (SELECT COUNT(*) FROM event_checkins) AS checkins,
         (SELECT COUNT(*) FROM event_checkins WHERE attended) AS checkins_attended,
         (SELECT COUNT(*) FROM event_checkins WHERE had_group AND attended) AS group_checkins,
         (SELECT COUNT(*) FROM event_checkins WHERE met_buddy) AS group_met,
         (SELECT COUNT(*) FROM buddy_groups) AS groups,
         (SELECT COUNT(*) FROM events WHERE source = 'student') AS hosted`
    )
    .get();
  const n = (v) => Number(v);
  const recent = await db
    .prepare(
      `SELECT event_id, event_title, COUNT(*) AS answers, COUNT(*) FILTER (WHERE attended) AS went,
              COUNT(*) FILTER (WHERE had_group AND attended) AS with_group, COUNT(*) FILTER (WHERE met_buddy) AS met,
              MAX(created_at) AS last_at
       FROM event_checkins GROUP BY event_id, event_title ORDER BY last_at DESC LIMIT 20`
    )
    .all();
  // Spot checks from the last 7 days: totals, and the ones that need a look.
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const spot = await db
    .prepare(`SELECT COUNT(*) AS checked, COUNT(*) FILTER (WHERE status = 'ok') AS ok, MAX(checked_at) AS last_at FROM event_spot_checks WHERE checked_at >= ?`)
    .get(since);
  const spotProblems = await db
    .prepare(
      `SELECT c.*, EXISTS (SELECT 1 FROM events e WHERE e.id = c.event_id) AS still_listed FROM event_spot_checks c
       WHERE c.checked_at >= ? AND c.status <> 'ok' ORDER BY c.checked_at DESC LIMIT 30`
    )
    .all(since);
  res.json({
    spotCheck: {
      checked: n(spot.checked),
      ok: n(spot.ok),
      lastAt: spot.last_at,
      problems: spotProblems.map((p) => ({
        id: p.id,
        eventId: p.event_id,
        title: p.event_title,
        source: p.source,
        url: p.url,
        status: p.status,
        detail: p.detail,
        checkedAt: p.checked_at,
        stillListed: p.still_listed,
      })),
    },
    funnel: [
      { key: 'signed_up', label: 'Signed up', count: n(s.signed_up) },
      { key: 'found', label: 'Opened an event page', count: n(s.found) },
      { key: 'joined', label: 'Joined an event', count: n(s.joined) },
      { key: 'attended', label: 'Said they went', count: n(s.attended) },
    ],
    pairing: [
      { key: 'pairing_on', label: 'Turned on pairing', count: n(s.pairing_on) },
      { key: 'grouped', label: 'Matched into a group', count: n(s.grouped) },
      { key: 'met_buddy', label: 'Said they met their group', count: n(s.met_buddy) },
    ],
    totals: {
      rsvps: n(s.rsvps),
      checkins: n(s.checkins),
      checkinsAttended: n(s.checkins_attended),
      groupCheckins: n(s.group_checkins),
      groupMet: n(s.group_met),
      groups: n(s.groups),
      hosted: n(s.hosted),
    },
    recent: recent.map((r) => ({
      eventId: r.event_id,
      title: r.event_title,
      answers: n(r.answers),
      went: n(r.went),
      withGroup: n(r.with_group),
      met: n(r.met),
    })),
  });
});
