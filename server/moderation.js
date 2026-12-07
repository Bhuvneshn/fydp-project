// Reporting and blocking. Students can report a student-run event or someone in their buddy
// group, and block them so they're never grouped again. The team reviews reports on /reports.
import { Router } from 'express';
import { db, toId } from './db.js';
import { requireVerified } from './auth.js';
import { isAdmin } from './admins.js';
import { blockBuddy, inMyGroup } from './events/buddies.js';

export const moderationRouter = Router();
moderationRouter.use(['/reports', '/blocks'], requireVerified);

export const REPORT_REASONS = [
  'Made me feel unsafe',
  'Harassment or hateful behaviour',
  'Spam or a scam',
  'Not a real event',
  "Didn't show up",
  'Something else',
];

const handleOf = (email) => email.split('@')[0];

async function requireAdmin(req, res, next) {
  const user = await db.prepare('SELECT email FROM users WHERE id = ?').get(req.session.userId);
  if (!user || !isAdmin(user.email)) return res.status(403).json({ error: 'Only the UWClubs team can see reports.' });
  next();
}

moderationRouter.get('/reports/reasons', (req, res) => res.json({ reasons: REPORT_REASONS }));

// { kind: 'event' | 'buddy', eventId, userId, reason, details }. For a buddy, userId must be in
// your buddy group for that event, so students can only report someone they were grouped with.
moderationRouter.post('/reports', async (req, res) => {
  const userId = req.session.userId;
  const { kind } = req.body;
  if (kind !== 'event' && kind !== 'buddy') return res.status(400).json({ error: 'Choose what to report.' });
  if (!REPORT_REASONS.includes(req.body.reason)) return res.status(400).json({ error: 'Choose a reason.' });
  const details = String(req.body.details ?? '').trim().slice(0, 1000) || null;

  const event = await db
    .prepare('SELECT id, title, source, host_user_id FROM events WHERE id = ?')
    .get(String(req.body.eventId ?? ''));
  if (!event) return res.status(404).json({ error: 'Event not found.' });

  let reported = null;
  if (kind === 'event') {
    if (event.source !== 'student') return res.status(400).json({ error: 'Only student-run events can be reported here.' });
    if (event.host_user_id === userId) return res.status(400).json({ error: "You can't report your own event." });
  } else {
    const otherId = toId(req.body.userId);
    if (otherId == null || !(await inMyGroup(event.id, userId, otherId))) {
      return res.status(400).json({ error: "They aren't in your buddy group for this event." });
    }
    reported = await db.prepare('SELECT id, email FROM users WHERE id = ?').get(otherId);
  }

  const duplicate = await db
    .prepare(
      `SELECT 1 FROM reports WHERE reporter_id = ? AND kind = ? AND event_id = ?
       AND reported_user_id IS NOT DISTINCT FROM ? AND status = 'open'`
    )
    .get(userId, kind, event.id, reported?.id ?? null);
  if (duplicate) return res.status(409).json({ error: "You've already reported this. We'll take a look." });

  await db
    .prepare(
      `INSERT INTO reports (reporter_id, kind, event_id, event_title, reported_user_id, reported_email, reason, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(userId, kind, event.id, event.title, reported?.id ?? null, reported?.email ?? null, req.body.reason, details);
  res.status(201).json({ ok: true });
});

// Block someone in your buddy group on an event. { eventId, userId }
moderationRouter.post('/blocks', async (req, res) => {
  const blockedId = toId(req.body.userId);
  const ok = blockedId != null && (await blockBuddy(String(req.body.eventId ?? ''), req.session.userId, blockedId));
  if (!ok) return res.status(400).json({ error: "They aren't in your buddy group for this event." });
  res.status(201).json({ ok: true });
});

moderationRouter.get('/blocks', async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT u.id, u.email, u.first_name FROM user_blocks k JOIN users u ON u.id = k.blocked_id
       WHERE k.blocker_id = ? ORDER BY k.created_at DESC`
    )
    .all(req.session.userId);
  res.json({ blocked: rows.map((r) => ({ id: r.id, handle: handleOf(r.email), name: r.first_name })) });
});

moderationRouter.delete('/blocks/:userId', async (req, res) => {
  await db
    .prepare('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?')
    .run(req.session.userId, toId(req.params.userId));
  res.json({ ok: true });
});

// Open reports first, newest first.
moderationRouter.get('/reports', requireAdmin, async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT r.*, u.email AS reporter_email FROM reports r LEFT JOIN users u ON u.id = r.reporter_id
       ORDER BY r.status = 'open' DESC, r.created_at DESC LIMIT 200`
    )
    .all();
  res.json({
    reports: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      eventId: r.event_id,
      eventTitle: r.event_title,
      reportedEmail: r.reported_email,
      reporterEmail: r.reporter_email,
      reason: r.reason,
      details: r.details,
      status: r.status,
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at,
    })),
  });
});

moderationRouter.patch('/reports/:id', requireAdmin, async (req, res) => {
  const status = req.body.status;
  if (status !== 'open' && status !== 'reviewed') return res.status(400).json({ error: 'Invalid status.' });
  const { changes } = await db
    .prepare(`UPDATE reports SET status = ?, reviewed_at = CASE WHEN ? = 'reviewed' THEN now_iso() END WHERE id = ?`)
    .run(status, status, toId(req.params.id));
  if (changes === 0) return res.status(404).json({ error: 'Report not found.' });
  res.json({ ok: true });
});
