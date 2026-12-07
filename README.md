# FYDP Project

Campus life app for UWaterloo students: an events map where students can also host and join events, intramural team matching, and a clubs directory. Accounts are restricted to **@uwaterloo.ca** emails.

## Stack

- **Frontend** (`client/`): React 19 + React Router, built with Vite
- **Backend** (`server/`): Node.js 22.13+ with Express 5, `express-session` cookie sessions, `bcryptjs` password hashing, and Postgres through `pg`, hosted on Supabase

```
client/            React app
  src/pages/       Login, Register, Verify, Events, EventDetail, HostEvent, Intramurals, Clubs, ...
  src/components/  CampusMap (MapLibre), Layout, ...
  src/auth.jsx     Auth context (current user, login/register/verify/logout)
  src/App.jsx      Routes + redirect guards
server/            Express API
  auth.js          /api/auth routes
  email.js         Verification codes, emailed from Gmail or with Resend
  validation.js    @uwaterloo.ca check
  clubs/
    scrapeWusa.js  Imports clubs from clubs.wusa.ca
    routes.js      /api/clubs
  events/
    importBuildings.js  Campus building codes + coordinates (UW map API)
    importEvents.js     Runs every event source below
    sources/            wusa.js, uwaterloo.js, athletics.js, clubs.js (scaffolding)
    locate.js           Matches venue text ("The Bomber", "MC 4060") to a building
    hosted.js           Validation for student-run events
    routes.js           /api/events (list, detail, host, join)
  athletics/
    teams.js            /api/teams (intramural team finder)
    intramurals.js      List of intramural sports (update each term)
```

## Getting started

```bash
npm install            # also installs client/ deps
cp .env.example .env   # set DATABASE_URL, then run npm run db:setup
npm run dev            # API on :3000, React (Vite) on :5173
```

Then import the data (clubs, buildings, events, varsity schedule; about 30 seconds):

```bash
npm run import:all     # = scrape:clubs + import:events
```

Re-run `npm run import:events` daily (e.g. cron) to keep events fresh. On Vercel this happens on its own (see Hosting).

Open http://localhost:5173. Vite proxies `/api` to the Express server.

All data lives in Postgres. Set `DATABASE_URL` in `.env`, then run `npm run db:setup` to create the tables and add the demo events (`supabase/schema.sql` and `supabase/seed.sql`). It's safe to run again. Only the server talks to the database, so the client needs no Supabase keys.

For production: `npm run build && npm start`, then Express serves the built React app (built into `public/`) and the API together on http://localhost:3000.

## Hosting on Vercel

The repo deploys to Vercel as is. `index.js` hands Vercel the Express app (`server/app.js`), `npm run build` puts the website in `public/`, which Vercel serves from its CDN, and every other path goes to the app. `server/server.js` is only for running a normal server, locally or elsewhere.

Set these in the Vercel project's environment variables:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Supabase's **transaction pooler** string (port 6543), not the session pooler |
| `SESSION_SECRET` | A long random string (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `CRON_SECRET` | Another long random string; Vercel sends it with its scheduled calls |
| `APP_URL` | The site's address, for links in emails |
| `ADMIN_EMAILS` | The team's emails, for the reports and stats pages, import alerts and spot-check emails |
| `SMTP_USER`, `SMTP_PASS` (or `RESEND_API_KEY`, `EMAIL_FROM`) and `REQUIRE_EMAIL_VERIFICATION` | Once email sending is set up |

`vercel.json` schedules two jobs: importing events at 09:00 UTC and sending reminders at 13:00 UTC (8 am in Waterloo during standard time). On Vercel's free plan cron jobs run once a day, so reminders arrive some time in the 24 hours before an event. Both are at `/api/cron/*` and need `Authorization: Bearer $CRON_SECRET`. The reminders job also runs the daily spot check (see Sources).

## Clubs directory

`/clubs` lists every club from the [WUSA clubs directory](https://clubs.wusa.ca/find-a-club), with search, filters (category, member count, year founded, which links a club has, meeting info) and sorting. Filters live in the URL, so filtered views can be shared. `/clubs/:id` shows a club's full profile.

### Data source

`npm run scrape:clubs` uses the public JSON API behind clubs.wusa.ca (`POST /api/v1/clubs_listing/{active,inactive}` + `GET /api/v1/clubs/:id/profile`) and upserts into the `clubs` table. Re-run it whenever you want fresh data; clubs removed from WUSA are deleted. Executive names are not stored, only the count.

### Active / Inactive

A club is **Active** if WUSA lists it as active for the current term (the same split as the Active/Inactive lists on clubs.wusa.ca), and **Inactive** otherwise. Re-run `npm run scrape:clubs` at the start of each term to pick up changes.

## Events map

`/events` lists upcoming events by day beside a 3D campus map (map camera adapted from [Spots](https://github.com/notAkki/spots), MIT; see `THIRD_PARTY_NOTICES.md`). Each building with events gets a pin showing how many; a blue ring marks buildings where you're going, and selecting a pin narrows the list to that building. Filters: today / next 7 days, search, and "Near me" sorts each day by distance. The map uses OpenFreeMap's light or dark style to match the app's theme.

**Layers** toggle what's on the map:

| Layer | What |
|---|---|
| Campus | WUSA and uwaterloo.ca events |
| Athletics | Varsity home and on-campus neutral-site games (away games aren't shown) |
| Student-run | Events students host in the app |
| Clubs | Scaffolding only: `server/events/sources/clubs.js` returns nothing yet and lists options for sourcing club events |

**Hosting and joining.** Anyone signed in can host an event (`/events/new`): name, category, date and time (Waterloo time; an end before the start runs past midnight), a campus building plus room, or "somewhere else" with free-text location (listed without a pin), optional capacity and description. Any event, imported or student-run, can be joined; the event page shows who's going and how many spots are left. Hosts are automatically going and can cancel their event. Limits: 10 upcoming hosted events per person, 12 hours long, 180 days out.

The map uses MapLibre GL with OpenFreeMap's free styles, so no Mapbox token is needed.

### Sources (`npm run import:events`)

| Source | What | How |
|---|---|---|
| WUSA | Clubs, Bomber, Glow, Thrift, ICSN… | `wusa.ca/wp-json/tribe/events/v1/events` (The Events Calendar REST API) |
| uwaterloo.ca | Official university + faculty events | iCal feeds: `uwaterloo.ca/{events/events,engineering/events,math/events,…}/ical` |
| Warriors Athletics | Varsity games with results, tickets, streams | `athletics.uwaterloo.ca/services/responsive-calendar.ashx` (month JSON) |
| Buildings | ~200 building codes + coordinates | `portalapi2.uwaterloo.ca/v2/map/Buildings` (UW campus map API) |

Venues are matched to buildings by leading code ("MC 4060", "E2 - …"), aliases ("The Bomber" → SLC, "Carl Totzke Court" → PAC) and building names. Off-campus events stay in the list without a pin. Upcoming events a source stops listing are removed on the next import; past events are kept for 180 days, for the stats page.

### Spot check (`npm run spot-check`)

Once a day, `server/events/spotCheck.js` opens the original listing for 12 upcoming imported events (those not checked for longest first) and checks the page still has the title and the date. UWaterloo and WUSA pages are checked for both. The Athletics site draws its game pages with JavaScript, so for those it only checks the page loads. Results go in the `event_spot_checks` table, problems are emailed to `ADMIN_EMAILS`, and the last 7 days show on `/stats`. It never changes events; someone has to look.

## Intramurals

`/intramurals` is team matching: captains post "we have 4 of 6, need 2 more"; free agents post that they're looking for a team. Others tap **I'm in** (or **Invite to my team**) with an optional note; the poster accepts or declines under **My activity**. Accepting a player fills a spot, and the post is marked filled when the roster is full. The poster sees requesters' emails; requesters see the poster's email once accepted.

Intramural registration itself stays on warrior.uwaterloo.ca (its robots.txt disallows scraping), so the sport list in `server/athletics/intramurals.js` is maintained by hand.

## Sessions

Logins last 30 days from your last visit. Sessions are stored in the `sessions` table in Postgres (`server/sessionStore.js`), so restarting the server, including `node --watch` reloads in development, doesn't log anyone out. The browser also keeps the signed-in user in localStorage so pages render immediately; the server's cookie is still the source of truth, and the app returns to the login page only when the API says the session is gone, not when the server is briefly unreachable. Set `SESSION_SECRET` in production; changing it logs everyone out.

## How the email restriction works

`server/validation.js` → `isUWaterlooEmail()` only accepts addresses whose domain is exactly `uwaterloo.ca`.
It is enforced server-side on both `/api/auth/register` and `/api/auth/login`; the frontend checks too, but only for nicer UX.

## API

| Method | Path                     | Description                                  |
|--------|--------------------------|----------------------------------------------|
| GET    | `/api/auth/options`      | Whether sign-up needs email verification     |
| POST   | `/api/auth/register`     | `{ email, password }` — create account        |
| POST   | `/api/auth/login`        | `{ email, password }` — start session         |
| POST   | `/api/auth/logout`       | End session                                  |
| GET    | `/api/auth/me`           | Current user                                 |
| POST   | `/api/auth/verify`       | `{ code }` — confirm the emailed one-time code |
| POST   | `/api/auth/resend-code`  | Issue a new one-time code                    |
| GET    | `/api/profile`           | Upcoming events you're going to, and your buddy groups |
| PUT    | `/api/profile`           | `{ firstName, year, program, gender, sameGenderOnly }` — update your profile (gender is private) |
| GET    | `/api/profile/checkins`  | Recent events you joined and haven't said whether you went to |
| GET    | `/api/profile/interest-options` | Interests to pick from, in groups       |
| PUT    | `/api/profile/interests` | `{ interests }` — at least 3, or `[]` to skip   |
| POST   | `/api/reports`           | `{ kind: 'event'\|'buddy', eventId, userId, reason, details }` — report a student-run event or someone in your buddy group |
| GET/PATCH | `/api/reports[/:id]`  | Team only (`ADMIN_EMAILS`): list reports, mark one reviewed |
| POST   | `/api/blocks`            | `{ eventId, userId }` — block someone in your buddy group; you're never grouped again |
| GET    | `/api/stats`             | Team only: found / joined / went / met-buddy numbers |
| GET/DELETE | `/api/blocks[/:userId]` | Students you've blocked; unblock |
| GET    | `/api/clubs`             | All clubs with active/inactive status (no login needed) |
| GET    | `/api/clubs/:id`         | Full club profile with upcoming club events (no login needed) |
| GET    | `/api/clubs/mine`        | Clubs you can post events for                |
| POST   | `/api/clubs/:id/poster-code` | Email a code to the club's WUSA address, so an exec can post for it |
| POST   | `/api/clubs/:id/poster-verify` | `{ code }` — become able to post events for the club |
| GET    | `/api/events`            | Upcoming on-campus events with building coordinates (`?days=60`, no login needed) |
| GET    | `/api/events/:id`        | Event detail. The guest list and student hosts are only shown when logged in |
| GET    | `/api/events/host-options` | Categories and buildings for hosting       |
| POST   | `/api/events`            | Host a student-run event                     |
| DELETE | `/api/events/:id`        | Host: cancel event                           |
| POST/DELETE | `/api/events/:id/rsvp` | Join / leave an event                     |
| POST/DELETE | `/api/events/:id/save` | Save an event for later / unsave it       |
| POST/DELETE | `/api/events/:id/buddy` | Turn buddy pairing on / off (groups of 2 to 4) |
| POST   | `/api/events/:id/buddy/swap` | Leave your group and be matched with different people |
| POST   | `/api/events/:id/buddy/confirm` | In the 2 days before: still going (emails shared once both confirm) |
| GET/POST | `/api/events/:id/buddy/messages` | Your buddy group's chat |
| POST   | `/api/events/:id/checkin` | After the event: `{ attended, metBuddy }` |
| GET    | `/api/teams`             | Open team-finder posts (`?kind=team\|player&sport=`) |
| GET    | `/api/teams/mine`        | My posts (with requests) and my requests     |
| POST   | `/api/teams`             | Create a post                                |
| PATCH/DELETE | `/api/teams/:id`   | Owner: update status / roster count, or delete |
| POST/DELETE | `/api/teams/:id/responses` | Request to join / withdraw            |
| PATCH  | `/api/teams/:id/responses/:rid` | Owner: accept or decline            |

## Email verification

On registration a 6-digit one-time code is generated, hashed, and stored with a 10-minute expiry and a 5-attempt limit (`server/email.js`), then emailed. A new code can be requested once a minute. With no email settings, the code is printed to the server console instead, which is all you need locally.

To send real emails, use one of:

- **Gmail (no domain needed).** Turn on 2-Step Verification for the Gmail account, create an app password under Google Account > Security > App passwords, and set `SMTP_USER` (the Gmail address) and `SMTP_PASS` (the app password). Gmail allows about 500 emails a day.
- **[Resend](https://resend.com).** Verify a sending domain, then set `RESEND_API_KEY` and `EMAIL_FROM` (for example `UWClubs <hello@yourdomain.com>`). Resend's default test sender only delivers to the account owner's own address.

With sending set up, the server also emails both students when they're paired for an event, and sends a reminder about a day before each event a student joined (checked every 15 minutes; `npm run send:reminders` runs it once). Set `APP_URL` to include a link to the event. A student who turned on pairing but still has nobody is told so in that reminder, along with up to 3 other events in the next 2 weeks where students they could be grouped with are waiting. The event page shows the same list.

Then set `REQUIRE_EMAIL_VERIFICATION=true`. The server refuses to start without one of these, since nobody could get a code.

Students are then sent to `/verify` after registering or logging in, and every clubs, events and teams API route answers 403 until their email is verified (`requireVerified` in `server/auth.js`).
