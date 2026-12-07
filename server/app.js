import express from 'express';
import session from 'express-session';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { authRouter } from './auth.js';
import { PostgresSessionStore } from './sessionStore.js';
import { clubsRouter } from './clubs/routes.js';
import { eventsRouter } from './events/routes.js';
import { teamsRouter } from './athletics/teams.js';
import { profileRouter } from './profile.js';
import { statsRouter } from './stats.js';
import { moderationRouter } from './moderation.js';
import { cronRouter } from './cron.js';

const app = express();
const isProd = process.env.NODE_ENV === 'production';

// An empty SESSION_SECRET= line (as copied from .env.example) counts as unset.
const sessionSecret = process.env.SESSION_SECRET || (isProd ? null : 'dev-only-secret-change-me');
if (!sessionSecret) {
  throw new Error('SESSION_SECRET must be set in production.');
}

// Hosts like Render and Railway sit behind a proxy that handles HTTPS. Trusting it lets the
// secure session cookie be set in production; without it nobody could stay logged in.
if (isProd) app.set('trust proxy', 1);

app.use(express.json());
// Scheduled jobs come in without a session, so they're mounted before the session middleware.
app.use('/api/cron', cronRouter);
// Sessions only matter for the API; static files shouldn't touch the session table.
app.use(
  '/api',
  session({
    name: 'sid',
    store: new PostgresSessionStore(),
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    // Stay logged in while active: each request pushes expiry another 30 days out.
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: 30 * 24 * 60 * 60 * 1000,
    },
  })
);

app.use('/api/auth', authRouter);
app.use('/api/clubs', clubsRouter);
app.use('/api/events', eventsRouter);
app.use('/api/teams', teamsRouter);
app.use('/api/profile', profileRouter);
app.use('/api/stats', statsRouter);
app.use('/api', moderationRouter);

// API errors are JSON, never the SPA's HTML or an HTML stack trace, so the client can show them.
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.use('/api', (err, req, res, next) => {
  console.error(`${req.method} ${req.originalUrl}:`, err);
  if (res.headersSent) return next(err);
  res.status(err.status ?? 500).json({ error: 'Something went wrong on the server. Try again in a moment.' });
});

// The built React app is in public/, and Express serves it, on Vercel too: Vercel's CDN only
// picks up files that are in the repo before the build, and public/ is made by the build.
// Written as new URL(...) so Vercel's file tracing bundles the whole folder into the function.
// Any other path is a page of the app, so it gets index.html. In development Vite serves it all.
const publicDir = fileURLToPath(new URL('../public', import.meta.url));
app.use(
  express.static(publicDir, {
    // Files in assets/ have a content hash in their names, so browsers and the CDN can keep them.
    setHeaders(res, filePath) {
      if (/[\\/]assets[\\/]/.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  })
);
const indexHtml = new URL('../public/index.html', import.meta.url);
app.get('/{*splat}', (req, res) => {
  if (!existsSync(indexHtml)) return res.status(404).send('Run npm run build first.');
  res.type('html').send(readFileSync(indexHtml));
});

export default app;

