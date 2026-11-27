// Sends any reminders now due, once. The server also does this every 15 minutes on its own.
// Usage: npm run send:reminders
import { emailConfigured } from '../email.js';
import { sendReminders } from '../events/notify.js';

if (!emailConfigured) {
  console.log('Email sending is not set up, so no reminders were sent. See .env.example.');
} else {
  console.log(`Sent ${await sendReminders()} reminders.`);
}
