// Runs the app as a long-lived server: locally, or on any host that keeps a process running.
// On Vercel the app is served from index.js instead, and cron jobs replace the timer below.
import app from './app.js';
import { emailConfigured } from './email.js';
import { REMINDER_EVERY_MS, sendReminders } from './events/notify.js';

const port = Number(process.env.PORT ?? 3000);

app.listen(port, () => {
  console.log(`FYDP site running at http://localhost:${port}`);
});

// Reminders go out about a day before each event; checked every 15 minutes while emails are on.
if (emailConfigured) {
  const remind = () => sendReminders().catch((err) => console.error('Reminders failed:', err.message));
  remind();
  setInterval(remind, REMINDER_EVERY_MS).unref();
}
