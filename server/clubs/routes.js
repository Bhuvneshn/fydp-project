import { Router } from 'express';
import { db, toId } from '../db.js';
import { allowGuests, requireVerified } from '../auth.js';
import { canPost, checkPosterCode, maskEmail, postableClubs, sendPosterCode } from './posters.js';

export const clubsRouter = Router();
// Anyone can browse the directory. Posting for a club needs a verified account.
clubsRouter.use((req, res, next) =>
  (req.method === 'GET' && req.path !== '/mine' ? allowGuests : requireVerified)(req, res, next)
);

function toClub(row, { full = false } = {}) {
  const club = {
    id: row.id,
    slug: row.slug,
    name: row.name,
    acronym: row.acronym,
    tagline: row.tagline,
    yearStarted: row.year_started,
    memberCount: row.member_count,
    executiveCount: row.executive_count,
    logoUrl: row.logo_url,
    // Active = listed as active for the current term on clubs.wusa.ca.
    status: row.wusa_active_this_term ? 'active' : 'inactive',
    currentTermName: row.current_term_name,
    categories: JSON.parse(row.categories),
    socials: JSON.parse(row.socials),
    hasMeetingInfo: Boolean(row.membership_and_meeting),
    hasEmail: Boolean(row.email),
    wusaLastUpdated: row.wusa_last_updated,
  };
  if (full) {
    Object.assign(club, {
      description: row.description,
      email: row.email,
      membershipAndMeeting: row.membership_and_meeting,
      activities: row.activities,
      other: row.other,
      associatedClubs: JSON.parse(row.associated_clubs),
      gallery: JSON.parse(row.gallery),
      wusaUrl: `https://clubs.wusa.ca/clubs/${row.id}`,
    });
  }
  return club;
}

// The directory is small (~300 clubs), so send it all and filter client-side.
clubsRouter.get('/', async (req, res) => {
  const rows = await db.prepare('SELECT * FROM clubs ORDER BY lower(name) COLLATE "C"').all();
  const lastScrapedAt = rows.reduce((max, r) => (r.scraped_at > max ? r.scraped_at : max), '') || null;
  res.json({ clubs: rows.map((r) => toClub(r)), lastScrapedAt });
});

// Clubs you've been verified to post events for.
clubsRouter.get('/mine', async (req, res) => {
  res.json({ clubs: await postableClubs(req.session.userId) });
});

clubsRouter.get('/:id', async (req, res) => {
  const row = await db.prepare('SELECT * FROM clubs WHERE id = ?').get(toId(req.params.id));
  if (!row) return res.status(404).json({ error: 'Club not found.' });
  const events = await db
    .prepare(
      `SELECT id, title, start_at, end_at, all_day, location FROM events
       WHERE club_id = ? AND COALESCE(end_at, start_at) >= ? ORDER BY start_at`
    )
    .all(row.id, new Date().toISOString());
  res.json({
    club: {
      ...toClub(row, { full: true }),
      canPost: req.session.userId ? await canPost(row.id, req.session.userId) : false,
      verifyEmail: row.email ? maskEmail(row.email) : null,
      events: events.map((e) => ({ id: e.id, title: e.title, startAt: e.start_at, endAt: e.end_at, allDay: Boolean(e.all_day), location: e.location, layer: 'clubs' })),
    },
  });
});

// Ask for a code, sent to the club's WUSA email, to post for the club.
clubsRouter.post('/:id/poster-code', async (req, res) => {
  const club = await db.prepare('SELECT id, name, email FROM clubs WHERE id = ?').get(toId(req.params.id));
  if (!club) return res.status(404).json({ error: 'Club not found.' });
  const user = await db.prepare('SELECT id, email FROM users WHERE id = ?').get(req.session.userId);
  const err = await sendPosterCode(club, user);
  if (err) return res.status(err[0]).json({ error: err[1] });
  res.json({ sentTo: maskEmail(club.email) });
});

clubsRouter.post('/:id/poster-verify', async (req, res) => {
  const clubId = toId(req.params.id);
  const error = await checkPosterCode(clubId, req.session.userId, req.body.code);
  if (error) return res.status(400).json({ error });
  res.json({ canPost: true });
});
