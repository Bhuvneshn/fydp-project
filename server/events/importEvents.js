// Imports upcoming events from all sources into the `events` table.
// Usage: npm run import:events
import { db } from '../db.js';
import { adminEmails } from '../admins.js';
import { sendEmail } from '../email.js';
import { importBuildings } from './importBuildings.js';
import { loadBuildings, resolveBuilding } from './locate.js';
import { fetchWusaEvents } from './sources/wusa.js';
import { fetchUWaterlooEvents } from './sources/uwaterloo.js';
import { fetchAthleticsEvents } from './sources/athletics.js';
import { fetchClubEvents } from './sources/clubs.js';

const DAYS_AHEAD = 120;
// Past events are kept for a term, so the stats page can count who joined them.
const KEEP_PAST_DAYS = 180;
const MIN_BUILDINGS = 50;

const SOURCES = {
  wusa: async (range) => ({ events: await fetchWusaEvents(range), failures: [] }),
  uwaterloo: fetchUWaterlooEvents,
  athletics: async () => ({ events: await fetchAthleticsEvents(), failures: [] }),
  club: fetchClubEvents,
};
// Student-run events (source 'student') are created in the app, not imported.

const upsert = db.prepare(`
  INSERT INTO events (id, source, feed, title, description, start_at, end_at, all_day, location,
                      building_code, url, image_url, organizer, categories, cost, extra, imported_at)
  VALUES (:id, :source, :feed, :title, :description, :start_at, :end_at, :all_day, :location,
          :building_code, :url, :image_url, :organizer, :categories, :cost, :extra, :imported_at)
  ON CONFLICT (id) DO UPDATE SET
    feed = excluded.feed, title = excluded.title, description = excluded.description,
    start_at = excluded.start_at, end_at = excluded.end_at, all_day = excluded.all_day,
    location = excluded.location, building_code = excluded.building_code, url = excluded.url,
    image_url = excluded.image_url, organizer = excluded.organizer, categories = excluded.categories,
    cost = excluded.cost, extra = excluded.extra, imported_at = excluded.imported_at
`);

function toRow(e, importedAt) {
  return {
    id: `${e.source}:${e.sourceId}`,
    source: e.source,
    feed: e.feed,
    title: e.title,
    description: e.description,
    start_at: e.startAt,
    end_at: e.endAt,
    all_day: e.allDay ? 1 : 0,
    location: e.location,
    // Sources can pin buildingCode (null = known off campus); otherwise resolve from text.
    building_code: e.buildingCode === undefined ? resolveBuilding(e.location, ...e.locationHints) : e.buildingCode,
    url: e.url,
    image_url: e.imageUrl,
    organizer: e.organizer,
    categories: JSON.stringify(e.categories),
    cost: e.cost,
    extra: JSON.stringify(e.extra),
    imported_at: importedAt,
  };
}

export async function importEvents(sourceNames = Object.keys(SOURCES)) {
  // A few buildings come from seed.sql, so ask for the full list rather than any at all.
  if ((await db.prepare('SELECT COUNT(*) AS n FROM buildings').get()).n < MIN_BUILDINGS) {
    console.log(`Imported ${await importBuildings()} buildings.`);
  }
  await loadBuildings();

  const today = new Date();
  const range = {
    from: today.toISOString().slice(0, 10),
    to: new Date(today.getTime() + DAYS_AHEAD * 864e5).toISOString().slice(0, 10),
  };

  const empty = [];
  for (const name of sourceNames) {
    const importedAt = new Date().toISOString();
    const { n: upcoming } = await db
      .prepare('SELECT COUNT(*) AS n FROM events WHERE source = ? AND start_at >= ?')
      .get(name, importedAt);
    let result;
    try {
      result = await SOURCES[name](range);
    } catch (err) {
      console.error(`${name}: failed (${err.message}); keeping existing events.`);
      continue;
    }

    // A source that had upcoming events and now lists none has most likely changed its format.
    if (result.events.length === 0 && upcoming > 0) {
      console.error(`${name}: returned no events but ${upcoming} upcoming are stored; keeping them.`);
      empty.push({ name, upcoming });
      continue;
    }

    const rows = result.events.map((e) => toRow(e, importedAt));
    for (const row of rows) await upsert.run(row);

    // Drop upcoming events this source no longer lists (cancelled / moved), unless a sub-feed failed.
    let removed = 0;
    if (result.failures.length === 0) {
      ({ changes: removed } = await db
        .prepare('DELETE FROM events WHERE source = ? AND start_at >= ? AND imported_at < ?')
        .run(name, importedAt, importedAt));
    }

    const mapped = rows.filter((r) => r.building_code).length;
    console.log(`${name}: ${rows.length} events (${mapped} on campus map), ${removed} removed.`);
    result.failures.forEach((f) => console.warn(`  feed failed: ${f}`));
  }

  const cutoff = new Date(Date.now() - KEEP_PAST_DAYS * 864e5).toISOString();
  await db.prepare('DELETE FROM events WHERE COALESCE(end_at, start_at) < ?').run(cutoff);

  if (empty.length) await alertAdmins(empty);
  return { empty: empty.map((e) => e.name) };
}

async function alertAdmins(empty) {
  const lines = empty.map((e) => `- ${e.name}: 0 events returned, kept ${e.upcoming} upcoming event${e.upcoming === 1 ? "" : "s"}`);
  const text = `The event import found sources that returned nothing:\n\n${lines.join('\n')}\n\n` +
    `The existing events were kept. The source may have changed its format, so check the importer in server/events/sources/.`;
  for (const to of adminEmails) {
    try {
      await sendEmail({ to, subject: `UWClubs import: ${empty.map((e) => e.name).join(', ')} returned no events`, text });
    } catch (err) {
      console.error(`Could not email ${to}: ${err.message}`);
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const only = process.argv.slice(2);
  await importEvents(only.length ? only : undefined);
}
