import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { request } from '../api.js';
import { useAuth } from '../auth.jsx';
import EventCard from '../components/EventCard.jsx';
import { ClubLogo, StatusBadge, formatDate } from '../components/ClubBits.jsx';
import { BackIcon } from '../components/Icons.jsx';

export default function ClubDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [club, setClub] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setClub(null);
    request(`/api/clubs/${id}`).then((d) => setClub(d.club)).catch((err) => setError(err.message));
  }, [id]);

  if (error) return <p className="error">{error}</p>;
  if (!club) return <p className="empty">Loading…</p>;

  return (
    <>
      <Link to="/clubs" className="back"><BackIcon />All clubs</Link>

      <div className="club-hero">
        <ClubLogo club={club} large />
        <div>
          <h1>{club.name}{club.acronym && ` (${club.acronym})`}</h1>
          <div className="chips">
            <StatusBadge status={club.status} />
            {club.categories.map((c) => <span key={c} className="tag">{c}</span>)}
          </div>
        </div>
      </div>

      <div className="detail-layout">
        <div>
          {club.events.length > 0 && (
            <Section title="Upcoming events">
              <div className="card-grid">
                {club.events.map((e) => <EventCard key={e.id} event={{ ...e, categories: [] }} now={new Date()} />)}
              </div>
            </Section>
          )}
          {/* WUSA's tagline is usually a truncated copy of the description. */}
          {(club.description || club.tagline) && <Section title="About"><p className="prose">{club.description || club.tagline}</p></Section>}
          {club.membershipAndMeeting && <Section title="Membership & meetings"><p className="prose">{club.membershipAndMeeting}</p></Section>}
          {club.activities && <Section title="Activities"><p className="prose">{club.activities}</p></Section>}
          {club.other && <Section title="Other"><p className="prose">{club.other}</p></Section>}
          {club.gallery.length > 0 && (
            <Section title="Gallery">
              <div className="gallery">
                {club.gallery.map((url) => <img key={url} src={url} alt="" loading="lazy" />)}
              </div>
            </Section>
          )}
        </div>

        <aside>
          <Section title="Details">
            <dl className="facts">
              <dt>WUSA</dt><dd>{club.status === 'active' ? 'Active' : 'Not active'} for {club.currentTermName}</dd>
              {club.memberCount != null && <><dt>Members</dt><dd>{club.memberCount}</dd></>}
              {club.executiveCount > 0 && <><dt>Executives</dt><dd>{club.executiveCount}</dd></>}
              {club.yearStarted && <><dt>Founded</dt><dd>{club.yearStarted}</dd></>}
              {club.wusaLastUpdated && <><dt>Updated</dt><dd>{formatDate(club.wusaLastUpdated)}</dd></>}
            </dl>
          </Section>

          <Section title="Links">
            <ul className="links">
              {club.socials.map((s) => (
                <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.name}</a></li>
              ))}
              {club.email && <li><a href={`mailto:${club.email}`}>{club.email}</a></li>}
              <li><a href={club.wusaUrl} target="_blank" rel="noreferrer">WUSA club page</a></li>
            </ul>
          </Section>

          {user && <ExecPanel club={club} onVerified={() => setClub({ ...club, canPost: true })} />}

          {club.associatedClubs.length > 0 && (
            <Section title="Associated clubs">
              <ul className="links">
                {club.associatedClubs.map((c) => <li key={c.id}><Link to={`/clubs/${c.id}`}>{c.name}</Link></li>)}
              </ul>
            </Section>
          )}
        </aside>
      </div>
    </>
  );
}

// Execs prove it with a code sent to the club's WUSA email, then can post events as the club.
function ExecPanel({ club, onVerified }) {
  const [sentTo, setSentTo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function call(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="For club execs">
      {club.canPost ? (
        <>
          <p className="small-text">You can post events for this club. They show on the map's Clubs layer.</p>
          <Link to={`/events/new?club=${club.id}`} className="btn btn-primary btn-block">Post a club event</Link>
        </>
      ) : !club.verifyEmail ? (
        <p className="muted small-text">This club has no contact email on WUSA, so execs can't post events here yet.</p>
      ) : sentTo ? (
        <form className="form" onSubmit={(e) => { e.preventDefault(); const code = new FormData(e.currentTarget).get('code'); call(async () => { await request(`/api/clubs/${club.id}/poster-verify`, { code }); onVerified(); }); }}>
          <p className="small-text">We sent a code to the club's email, {sentTo}. Ask whoever reads it, then enter it here.</p>
          <label className="field"><span>Code</span>
            <input name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />
          </label>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>Confirm</button>
        </form>
      ) : (
        <>
          <p className="small-text">Run this club? Post events that show on the map under its name. We'll check with a code sent to the club's email, {club.verifyEmail}.</p>
          <button type="button" className="btn btn-secondary btn-block" disabled={busy} onClick={() => call(async () => setSentTo((await request(`/api/clubs/${club.id}/poster-code`, {})).sentTo))}>
            I'm an exec
          </button>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </Section>
  );
}

function Section({ title, children }) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
