// The UWClubs team, who can review reports and see stats. A comma-separated list in ADMIN_EMAILS.
import { db } from './db.js';

const ADMIN_EMAILS = new Set(
  (process.env.ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
);

export const isAdmin = (email) => ADMIN_EMAILS.has(email);

// Route middleware, after requireVerified.
export async function requireAdmin(req, res, next) {
  const user = await db.prepare('SELECT email FROM users WHERE id = ?').get(req.session.userId);
  if (!user || !isAdmin(user.email)) return res.status(403).json({ error: 'Only the UWClubs team can see this.' });
  next();
}

export const adminEmails = [...ADMIN_EMAILS];
