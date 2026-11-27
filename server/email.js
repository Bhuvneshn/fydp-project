import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import nodemailer from 'nodemailer';
import { db, lockUser } from './db.js';

// One-time verification codes sent during registration. They're emailed from a Gmail account
// (SMTP_USER and SMTP_PASS, an app password) or with Resend (RESEND_API_KEY). With neither, the
// code is printed to the server console instead, which is enough for local development.

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_AFTER_MS = 60 * 1000;
export const MAX_ATTEMPTS = 5;

const { RESEND_API_KEY, SMTP_USER, SMTP_PASS } = process.env;

// Gmail by default; SMTP_HOST and SMTP_PORT point it at another mail server.
const smtpPort = Number(process.env.SMTP_PORT || 465);
const smtp =
  SMTP_USER && SMTP_PASS
    ? nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: SMTP_USER, pass: SMTP_PASS },
      })
    : null;

const EMAIL_FROM =
  process.env.EMAIL_FROM || (smtp ? `UWClubs <${SMTP_USER}>` : 'UWClubs <onboarding@resend.dev>');

export const requireEmailVerification =
  process.env.REQUIRE_EMAIL_VERIFICATION === 'true';

if (requireEmailVerification && !smtp && !RESEND_API_KEY) {
  throw new Error('REQUIRE_EMAIL_VERIFICATION needs SMTP_USER and SMTP_PASS, or RESEND_API_KEY, or nobody could receive a code.');
}

// Thrown when a code can't be issued; status is the HTTP status to answer with.
export class CodeError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function generateCode() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export async function issueVerificationCode(user) {
  const code = generateCode();
  const codeHash = await bcrypt.hash(code, 10);

  await db.transaction(async () => {
    await lockUser(user.id);
    // Codes cost an email each, so a new one can only be asked for once a minute.
    const last = await db.prepare('SELECT expires_at FROM verification_codes WHERE user_id = ?').get(user.id);
    if (last && Date.now() < last.expires_at - CODE_TTL_MS + RESEND_AFTER_MS) {
      throw new CodeError('Wait a minute before asking for another code.', 429);
    }
    await db.prepare('DELETE FROM verification_codes WHERE user_id = ?').run(user.id);
    await db.prepare(
      'INSERT INTO verification_codes (user_id, code_hash, expires_at) VALUES (?, ?, ?)'
    ).run(user.id, codeHash, Date.now() + CODE_TTL_MS);
  });

  try {
    await sendVerificationEmail(user.email, code);
  } catch (err) {
    // A code that never arrived shouldn't hold up asking for another.
    await db.prepare('DELETE FROM verification_codes WHERE user_id = ?').run(user.id);
    console.error(`Verification email to ${user.email} failed:`, err.message);
    throw new CodeError("We couldn't send the email. Try again in a moment.", 502);
  }
}

// Returns null on success, or an error message.
export async function checkVerificationCode(userId, code) {
  const row = await db
    .prepare('SELECT * FROM verification_codes WHERE user_id = ?')
    .get(userId);

  if (!row) return 'No active code. Request a new one.';
  if (Date.now() > row.expires_at) return 'Code expired. Request a new one.';

  // Checked and counted in one statement, so parallel guesses can't get past the limit.
  const { changes } = await db
    .prepare('UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ? AND attempts < ?')
    .run(row.id, MAX_ATTEMPTS);
  if (changes === 0) return 'Too many attempts. Request a new one.';

  if (!(await bcrypt.compare(String(code ?? ''), row.code_hash))) {
    return 'Incorrect code.';
  }

  await db.prepare('DELETE FROM verification_codes WHERE user_id = ?').run(userId);
  await db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(userId);
  return null;
}

async function sendVerificationEmail(to, code) {
  await sendEmail({
    to,
    subject: `${code} is your UWClubs code`,
    text: `Your UWClubs verification code is ${code}.\n\nIt expires in 10 minutes. If you didn't sign up for UWClubs, you can ignore this email.`,
    html: `<p>Your UWClubs verification code is</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>It expires in 10 minutes. If you didn't sign up for UWClubs, you can ignore this email.</p>`,
  });
}

// Whether emails actually go out. Without it, only verification codes are printed to the console.
export const emailConfigured = Boolean(smtp || RESEND_API_KEY);

export async function sendEmail({ to, subject, text, html }) {
  const message = { from: EMAIL_FROM, to, subject, text, html };
  if (smtp) {
    await smtp.sendMail(message);
  } else if (RESEND_API_KEY) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...message, to: [to] }),
    });
    if (!res.ok) throw new Error(`Resend answered ${res.status}: ${await res.text()}`);
  } else {
    console.log(`[email] To ${to}: ${subject}\n${text}`);
  }
}
