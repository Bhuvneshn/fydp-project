// Daily spot check: opens the original listing for a handful of upcoming imported events and
// checks it still agrees with what we show. UWaterloo and WUSA pages are checked for the title and
// the date. The Athletics site draws its game pages with JavaScript, so for those we only check
// the page still loads (the importer already reads Athletics' own calendar data).
// Problems are emailed to ADMIN_EMAILS and listed on the team's stats page.
// Usage: npm run spot-check (the reminders cron also runs it once a day).
import { db } from '../db.js';
import { adminEmails } from '../admins.js';
import { sendEmail } from '../email.js';
import { decodeEntities } from './text.js';

export const SPOT_CHECK_COUNT = 12;
const DAYS_AHEAD = 21;
const TIMEOUT_MS = 8000;
const AT_ONCE = 4;

// Letters and digits only, so dashes, quotes and accents written as HTML codes still match.
const normalize = (s) => decodeEntities(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

const pageText = (html) =>
  normalize(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '));

// "December 8", "Dec 8", "Dec. 8" in Waterloo time; normalized, these become "december 8" / "dec 8".
function dateForms(startAt) {
  const fmt = (month) =>
    normalize(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', month, day: 'numeric' }).format(new Date(startAt)));
  return [...new Set([fmt('long'), fmt('short')])];
}

// The title, or its first 6 words for long ones, since pages sometimes shorten or add to it.
function titleFound(title, text) {
  const words = normalize(title).split(' ');
  return text.includes(words.slice(0, 6).join(' '));
}

// Checks one event. Returns { status: 'ok' | 'mismatch' | 'gone' | 'error', detail }.
export async function checkEvent(event, fetchPage = fetch) {
  let res;
  try {
    res = await fetchPage(event.url, {
      headers: { 'User-Agent': 'UWClubs event check (University of Waterloo student project)' },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    return { status: 'error', detail: `Couldn't load the page (${err.name === 'TimeoutError' ? 'timed out' : err.message})` };
  }
  if (res.status === 404 || res.status === 410) return { status: 'gone', detail: `The listing is gone (${res.status})` };
  if (!res.ok) return { status: 'error', detail: `The page answered ${res.status}` };
  if (event.source === 'athletics') return { status: 'ok', detail: 'Page loads' };

  const text = pageText(await res.text());
  const problems = [];
  if (!titleFound(event.title, text)) problems.push('title not on the page');
  const dates = dateForms(event.start_at);
  if (!dates.some((d) => new RegExp(`\\b${d}\\b`).test(text))) problems.push(`date not on the page (looked for ${dates.join(' or ')})`);
  return problems.length
    ? { status: 'mismatch', detail: problems.join('; ').replace(/^./, (c) => c.toUpperCase()) }
    : { status: 'ok', detail: 'Title and date match' };
}

// Upcoming imported events with a source link, least recently checked first, then soonest.
const pick = db.prepare(`
  SELECT e.* FROM events e
  WHERE e.source IN ('uwaterloo', 'wusa', 'athletics') AND e.url IS NOT NULL
    AND e.start_at > :now AND e.start_at <= :until
  ORDER BY (SELECT MAX(c.checked_at) FROM event_spot_checks c WHERE c.event_id = e.id) NULLS FIRST, e.start_at
  LIMIT :n
`);
const record = db.prepare(`
  INSERT INTO event_spot_checks (event_id, event_title, source, url, status, detail)
  VALUES (:event_id, :event_title, :source, :url, :status, :detail)
`);

export async function runSpotCheck({ count = SPOT_CHECK_COUNT, fetchPage = fetch } = {}) {
  const now = new Date();
  const events = await pick.all({
    now: now.toISOString(),
    until: new Date(now.getTime() + DAYS_AHEAD * 864e5).toISOString(),
    n: count,
  });

  const results = [];
  for (let i = 0; i < events.length; i += AT_ONCE) {
    const batch = events.slice(i, i + AT_ONCE);
    const checked = await Promise.all(batch.map((e) => checkEvent(e, fetchPage)));
    batch.forEach((e, j) => results.push({ event: e, ...checked[j] }));
  }
  for (const r of results) {
    await record.run({ event_id: r.event.id, event_title: r.event.title, source: r.event.source, url: r.event.url, status: r.status, detail: r.detail });
  }

  const problems = results.filter((r) => r.status !== 'ok');
  if (problems.length) await emailProblems(problems, results.length);
  return { checked: results.length, problems: problems.length };
}

async function emailProblems(problems, checked) {
  const lines = problems.map((p) => `- ${p.event.title} (${p.event.source}): ${p.detail}\n  ${p.event.url}`);
  const text =
    `Today's spot check opened ${checked} event listings, and ${problems.length} didn't match what UWClubs shows:\n\n` +
    `${lines.join('\n')}\n\nThe events weren't changed. Check them by hand, and the importer if a whole source looks wrong.`;
  for (const to of adminEmails) {
    try {
      await sendEmail({ to, subject: `UWClubs spot check: ${problems.length} of ${checked} events need a look`, text });
    } catch (err) {
      console.error(`Could not email ${to}: ${err.message}`);
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { checked, problems } = await runSpotCheck();
  console.log(`Checked ${checked} events, ${problems} need a look.`);
  const rows = await db.prepare('SELECT event_title, status, detail FROM event_spot_checks ORDER BY id DESC LIMIT ?').all(checked);
  rows.reverse().forEach((r) => console.log(`  ${r.status.padEnd(8)} ${r.event_title}: ${r.detail}`));
  process.exit(0);
}
