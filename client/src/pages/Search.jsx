import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { request } from '../api.js';
import { ClubLogo } from '../components/ClubBits.jsx';
import EventCard from '../components/EventCard.jsx';
import { SearchIcon } from '../components/Icons.jsx';

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'clubs', label: 'Clubs' },
  { key: 'intramurals', label: 'Intramurals' },
  { key: 'events', label: 'Events' },
];

const has = (needle, ...fields) => fields.some((f) => f?.toLowerCase().includes(needle));

// One search across events, clubs and intramural posts.
export default function Search() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'all';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([request('/api/events'), request('/api/clubs'), request('/api/teams')])
      .then(([e, c, t]) => setData({ events: e.events, clubs: c.clubs, posts: t.posts }))
      .catch((err) => setError(err.message));
  }, []);

  function set(key, value) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true }
    );
  }

  const needle = q.trim().toLowerCase();
  const results = needle && data
    ? {
        events: data.events.filter((e) => has(needle, e.title, e.organizer, e.host, e.location, ...e.categories)),
        clubs: data.clubs.filter((c) => has(needle, c.name, c.acronym, c.tagline, ...c.categories)),
        intramurals: data.posts.filter((p) => has(needle, p.sport, p.teamName, p.note, p.division, p.skill, p.author)),
      }
    : { events: [], clubs: [], intramurals: [] };
  const count = { all: results.events.length + results.clubs.length + results.intramurals.length, ...Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.length])) };
  const show = (key) => tab === 'all' || tab === key;
  // On All, each section shows its first few; its tab shows everything.
  const limit = tab === 'all' ? 5 : Infinity;

  return (
    <div className="search-page">
      <div className="page-head">
        <div>
          <h1>Search</h1>
          <p>{!needle ? 'Events, clubs and intramurals in one place' : data ? `${count[tab]} result${count[tab] === 1 ? '' : 's'}` : 'Loading…'}</p>
        </div>
      </div>
      <label className="search">
        <SearchIcon size={20} />
        <span className="sr-only">Search events, clubs and intramurals</span>
        <input type="search" autoFocus placeholder="Try hackathon, volleyball or chess" value={q} onChange={(e) => set('q', e.target.value)} />
      </label>
      <div className="chip-row" role="tablist" aria-label="Show">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" className="chip" aria-selected={tab === t.key} aria-pressed={tab === t.key} onClick={() => set('tab', t.key === 'all' ? '' : t.key)}>
            {t.label}{needle && data ? <span className="count">{count[t.key]}</span> : null}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {needle && data && count[tab] === 0 && <p className="empty">Nothing matches "{q}".</p>}

      {show('clubs') && results.clubs.length > 0 && (
        <section className="search-section" aria-label="Clubs">
          {tab === 'all' && <h2 className="section-label">Clubs</h2>}
          <ul className="profile-list">
            {results.clubs.slice(0, limit).map((c) => (
              <li key={c.id}>
                <Link to={`/clubs/${c.id}`} className="profile-item">
                  <ClubLogo club={c} />
                  <span><strong>{c.name}</strong><span className="muted">{c.tagline ?? c.categories[0]}</span></span>
                </Link>
              </li>
            ))}
          </ul>
          {tab === 'all' && results.clubs.length > limit && <button type="button" className="link-btn" onClick={() => set('tab', 'clubs')}>See all {results.clubs.length} clubs</button>}
        </section>
      )}

      {show('intramurals') && results.intramurals.length > 0 && (
        <section className="search-section" aria-label="Intramurals">
          {tab === 'all' && <h2 className="section-label">Intramurals</h2>}
          <ul className="profile-list">
            {results.intramurals.slice(0, limit).map((p) => (
              <li key={p.id}>
                <Link to="/intramurals" className="profile-item">
                  <span>
                    <strong>{p.kind === 'team' ? `${p.teamName ?? 'A team'} needs ${p.spotsLeft} more` : `${p.author} wants a team`}</strong>
                    <span className="muted">{[p.sport, p.division, p.skill].filter(Boolean).join(' · ')}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {tab === 'all' && results.intramurals.length > limit && <button type="button" className="link-btn" onClick={() => set('tab', 'intramurals')}>See all {results.intramurals.length} posts</button>}
        </section>
      )}

      {show('events') && results.events.length > 0 && (
        <section className="search-section" aria-label="Events">
          {tab === 'all' && <h2 className="section-label">Events</h2>}
          <div className="card-grid">
            {results.events.slice(0, limit).map((e) => <EventCard key={e.id} event={e} now={new Date()} />)}
          </div>
          {tab === 'all' && results.events.length > limit && <button type="button" className="link-btn" onClick={() => set('tab', 'events')}>See all {results.events.length} events</button>}
        </section>
      )}
    </div>
  );
}
