// Jobs Vercel Cron calls on a schedule (see vercel.json). Each request must carry
// "Authorization: Bearer <CRON_SECRET>", which Vercel adds for its own cron calls.
import { Router } from 'express';
import { sendReminders } from './events/notify.js';
import { importEvents } from './events/importEvents.js';
import { runSpotCheck } from './events/spotCheck.js';

export const cronRouter = Router();

cronRouter.use((req, res, next) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.get('authorization') !== `Bearer ${secret}`) return res.status(401).json({ error: 'Unauthorized.' });
  next();
});

// Once a day: reminders, then the spot check of a few events against their original listing.
cronRouter.get('/reminders', async (req, res) => {
  const sent = await sendReminders();
  res.json({ sent, spotCheck: await runSpotCheck() });
});

// Refreshes events from WUSA, the UWaterloo calendars and Warriors Athletics.
cronRouter.get('/import', async (req, res) => {
  const { empty } = await importEvents();
  res.json({ ok: true, empty });
});
