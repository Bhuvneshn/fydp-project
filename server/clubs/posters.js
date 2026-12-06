// Club execs post events for their club. To prove they're an exec, a student asks for a code,
// which is sent to the club's contact email on WUSA; entering it lets them post for that club.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { db } from '../db.js';
import { sendEmail } from '../email.js';

const CODE_TTL_MS = 30 * 60 * 1000;
const RESEND_AFTER_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

// "c****@gmail.com", so students can tell which inbox to check without showing the whole address.
export const maskEmail = (email) => email.replace(/^(.)[^@]*/, (m, first) => `${first}${'*'.repeat(Math.max(m.length - 1, 3))}`);

export const canPost = async (clubId, userId) =>
  Boolean(await db.prepare('SELECT 1 FROM club_posters WHERE club_id = ? AND user_id = ?').get(clubId, userId));

export const postableClubs = (userId) =>
  db
    .prepare('SELECT c.id, c.name FROM club_posters p JOIN clubs c ON c.id = p.club_id WHERE p.user_id = ? ORDER BY lower(c.name)')
    .all(userId);

// Returns [status, error] on failure, else null.
export async function sendPosterCode(club, user) {
  if (!club.email) return [400, "This club has no contact email on WUSA, so we can't check you're an exec."];
  if (await canPost(club.id, user.id)) return [400, 'You can already post for this club.'];
  const last = await db
    .prepare('SELECT expires_at FROM club_poster_codes WHERE club_id = ? AND user_id = ?')
    .get(club.id, user.id);
  if (last && Date.now() < last.expires_at - CODE_TTL_MS + RESEND_AFTER_MS) return [429, 'Wait a minute before asking for another code.'];

  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  await db
    .prepare(
      `INSERT INTO club_poster_codes (club_id, user_id, code_hash, expires_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (club_id, user_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0`
    )
    .run(club.id, user.id, await bcrypt.hash(code, 10), Date.now() + CODE_TTL_MS);
  try {
    await sendEmail({
      to: club.email,
      subject: `${code} lets ${user.email} post events for ${club.name}`,
      text: `${user.email} asked to post events for ${club.name} on UWClubs. If they're one of your execs, give them this code: ${code}\n\nIt expires in 30 minutes. If you don't know them, ignore this email and nothing will change.`,
      html: `<p>${user.email} asked to post events for ${club.name} on UWClubs. If they're one of your execs, give them this code:</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>It expires in 30 minutes. If you don't know them, ignore this email and nothing will change.</p>`,
    });
  } catch (err) {
    await db.prepare('DELETE FROM club_poster_codes WHERE club_id = ? AND user_id = ?').run(club.id, user.id);
    console.error(`Club code email for ${club.id} failed:`, err.message);
    return [502, "We couldn't send the email. Try again in a moment."];
  }
  return null;
}

// Returns an error message, or null once the student can post for the club.
export async function checkPosterCode(clubId, userId, code) {
  const row = await db.prepare('SELECT * FROM club_poster_codes WHERE club_id = ? AND user_id = ?').get(clubId, userId);
  if (!row) return 'Ask for a code first.';
  if (Date.now() > row.expires_at) return 'That code has expired. Ask for a new one.';
  const { changes } = await db
    .prepare('UPDATE club_poster_codes SET attempts = attempts + 1 WHERE club_id = ? AND user_id = ? AND attempts < ?')
    .run(clubId, userId, MAX_ATTEMPTS);
  if (changes === 0) return 'Too many attempts. Ask for a new code.';
  if (!(await bcrypt.compare(String(code ?? ''), row.code_hash))) return 'Incorrect code.';
  await db.transaction(async () => {
    await db.prepare('DELETE FROM club_poster_codes WHERE club_id = ? AND user_id = ?').run(clubId, userId);
    await db.prepare('INSERT INTO club_posters (club_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING').run(clubId, userId);
  });
  return null;
}
