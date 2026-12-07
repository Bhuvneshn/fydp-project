import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db } from './db.js';
import { isUWaterlooEmail, normalizeEmail, validatePassword } from './validation.js';
import { isAdmin } from './admins.js';
import {
  CodeError,
  checkVerificationCode,
  issueVerificationCode,
  requireEmailVerification,
} from './email.js';

export const authRouter = Router();

const findUserByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
const findUserById = db.prepare('SELECT * FROM users WHERE id = ?');

const EMAIL_TAKEN = 'An account with that email already exists.';

export function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    emailVerified: Boolean(user.email_verified),
    firstName: user.first_name,
    year: user.year,
    program: user.program,
    interests: user.interests == null ? null : JSON.parse(user.interests),
    // Only ever sent to the student themselves.
    gender: user.gender,
    sameGenderOnly: Boolean(user.same_gender_only),
    isAdmin: isAdmin(user.email),
  };
}

export function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Not logged in.' });
  }
  next();
}

// Everything except logging in and verifying needs a verified email, once verification is on.
// The answer is kept in the session, so this only reads the database until you're verified.
export async function requireVerified(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: 'Not logged in.' });
  if (!requireEmailVerification || req.session.emailVerified) return next();
  const user = await findUserById.get(req.session.userId);
  if (!user) return res.status(401).json({ error: 'Not logged in.' });
  if (!user.email_verified) return res.status(403).json({ error: 'Verify your email first.' });
  req.session.emailVerified = true;
  next();
}

// For pages anyone can read: guests get through with no user, signed-in students still need
// to be verified like everywhere else.
export function allowGuests(req, res, next) {
  if (!req.session.userId) return next();
  return requireVerified(req, res, next);
}

// Sends the code, or answers with why it couldn't be sent. Returns whether it was sent.
async function sendCode(user, res) {
  try {
    await issueVerificationCode(user);
    return true;
  } catch (err) {
    if (!(err instanceof CodeError)) throw err;
    res?.status(err.status).json({ error: err.message });
    return false;
  }
}

// Sends a code after signing up or logging in. Returns null when one is on its way, or a message
// for the verify page, so it never claims a code was sent when the email failed.
async function sendCodeForVerifyPage(user) {
  try {
    await issueVerificationCode(user);
    return null;
  } catch (err) {
    if (!(err instanceof CodeError)) throw err;
    // A code went out less than a minute ago and is still good.
    if (err.status === 429) return null;
    return err.message;
  }
}

// What the sign-up pages need before there's an account.
authRouter.get('/options', (req, res) => {
  res.json({ verificationRequired: requireEmailVerification });
});

authRouter.post('/register', async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const { password } = req.body;

  if (!isUWaterlooEmail(email)) {
    return res.status(400).json({ error: 'Only @uwaterloo.ca email addresses can register.' });
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return res.status(400).json({ error: passwordError });
  }
  if (await findUserByEmail.get(email)) {
    return res.status(409).json({ error: EMAIL_TAKEN });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  // Two sign-ups can pass the check above at once; the UNIQUE email decides which one wins.
  const user = await db
    .prepare('INSERT INTO users (email, password_hash) VALUES (?, ?) ON CONFLICT (email) DO NOTHING RETURNING *')
    .get(email, passwordHash);
  if (!user) return res.status(409).json({ error: EMAIL_TAKEN });

  // If the email fails, the account still exists and the verify page says so and can resend it.
  const codeError = await sendCodeForVerifyPage(user);

  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'Session error.' });
    req.session.userId = user.id;
    res.status(201).json({ user: publicUser(user), verificationRequired: requireEmailVerification, codeError });
  });
});

authRouter.post('/login', async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const { password } = req.body;

  if (!isUWaterlooEmail(email)) {
    return res.status(400).json({ error: 'Only @uwaterloo.ca email addresses are allowed.' });
  }

  const user = await findUserByEmail.get(email);
  const ok = user && (await bcrypt.compare(String(password ?? ''), user.password_hash));
  if (!ok) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  // Logging in to an unverified account goes to the verify page, so send it a fresh code.
  const needsCode = requireEmailVerification && !user.email_verified;
  const codeError = needsCode ? await sendCodeForVerifyPage(user) : null;

  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'Session error.' });
    req.session.userId = user.id;
    res.json({
      user: publicUser(user),
      verificationRequired: needsCode,
      codeError,
    });
  });
});

authRouter.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('sid');
    res.json({ ok: true });
  });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await findUserById.get(req.session.userId);
  if (!user) return res.status(401).json({ error: 'Not logged in.' });
  res.json({ user: publicUser(user), verificationRequired: requireEmailVerification });
});

authRouter.post('/verify', requireAuth, async (req, res) => {
  const error = await checkVerificationCode(req.session.userId, req.body.code);
  if (error) return res.status(400).json({ error });
  req.session.emailVerified = true;
  res.json({ user: publicUser(await findUserById.get(req.session.userId)) });
});

authRouter.post('/resend-code', requireAuth, async (req, res) => {
  const user = await findUserById.get(req.session.userId);
  if (user.email_verified) return res.status(400).json({ error: 'Email already verified.' });
  if (await sendCode(user, res)) res.json({ ok: true });
});
