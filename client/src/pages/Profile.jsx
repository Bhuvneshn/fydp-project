import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { request, send } from '../api.js';
import { useAuth } from '../auth.jsx';
import { DateBlock } from '../components/EventCard.jsx';
import { formatCardWhen } from '../eventTime.js';
import { YEARS, yearLabel } from '../profile.js';

const GENDERS = [['woman', 'Woman'], ['man', 'Man'], ['nonbinary', 'Non-binary']];

export default function Profile() {
  const { user, setUser } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const [blocked, setBlocked] = useState([]);

  useEffect(() => {
    request('/api/profile').then(setData).catch((err) => setError(err.message));
    request('/api/blocks').then((d) => setBlocked(d.blocked)).catch((err) => setError(err.message));
  }, []);

  async function unblock(id) {
    try {
      await send(`/api/blocks/${id}`, 'DELETE');
      setBlocked((list) => list.filter((b) => b.id !== id));
    } catch (err) {
      setError(err.message);
    }
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const { user: updated } = await send('/api/profile', 'PUT', Object.fromEntries(new FormData(e.currentTarget)));
      setUser(updated);
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="profile">
      <div className="page-head">
        <div>
          <h1>{user.firstName ? `Hi, ${user.firstName}` : 'Your profile'}</h1>
          <p>{user.email}</p>
        </div>
      </div>

      <div className="host-layout">
        <form className="form host-form" onSubmit={save} onChange={() => setSaved(false)}>
          <label className="field"><span>First name</span>
            <input name="firstName" maxLength={40} defaultValue={user.firstName ?? ''} autoComplete="given-name" />
          </label>
          <div className="field-grid">
            <label className="field"><span>Year</span>
              <select name="year" defaultValue={user.year ?? ''}>
                <option value="">Prefer not to say</option>
                {YEARS.map(([y, label]) => <option key={y} value={y}>{label}</option>)}
              </select>
            </label>
            <label className="field"><span>Program <span className="optional">(optional)</span></span>
              <input name="program" maxLength={80} defaultValue={user.program ?? ''} placeholder="e.g. Software Engineering" />
            </label>
          </div>
          <p className="small-text">Your buddy group sees your first name and year. First-years are only grouped with other first-years.</p>
          <fieldset className="field private-pairing">
            <legend>Buddy pairing <span className="optional">(private, never shown to anyone)</span></legend>
            <label className="field"><span>Gender</span>
              <select name="gender" defaultValue={user.gender ?? ''}>
                <option value="">Prefer not to say</option>
                {GENDERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="check">
              <input type="checkbox" name="sameGenderOnly" defaultChecked={user.sameGenderOnly} />
              Only put me in buddy groups with students of the same gender
            </label>
            <p className="small-text muted">This can mean waiting longer for a group.</p>
          </fieldset>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            {saved && <span className="muted" role="status">Saved</span>}
          </div>
        </form>

        <aside className="host-aside">
          <h2 className="section-label">Interests</h2>
          <div className="chip-row wrap">
            {user.interests?.length ? (
              user.interests.map((i) => <span key={i} className="chip static">{i}</span>)
            ) : (
              <span className="muted small-text">None picked yet.</span>
            )}
            <Link to="/interests?edit" className="text-link">Edit</Link>
          </div>

          <h2 className="section-label">You're going to</h2>
          {!data ? (
            <p className="muted">Loading…</p>
          ) : data.going.length === 0 ? (
            <p className="panel tinted muted">Nothing yet. <Link to="/events">Find an event</Link>.</p>
          ) : (
            <ul className="profile-list">
              {data.going.map((e) => (
                <li key={e.id}>
                  <Link to={`/events/${encodeURIComponent(e.id)}`} className="profile-item">
                    <DateBlock date={e.startAt} size="sm" tone={e.layer} />
                    <span>
                      <strong>{e.title}</strong>
                      <span className="muted">{formatCardWhen(e)}{e.hosting ? " · You're hosting" : ''}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {data?.saved.length > 0 && (
            <>
              <h2 className="section-label">Saved for later</h2>
              <ul className="profile-list">
                {data.saved.map((e) => (
                  <li key={e.id}>
                    <Link to={`/events/${encodeURIComponent(e.id)}`} className="profile-item">
                      <DateBlock date={e.startAt} size="sm" tone={e.layer} />
                      <span>
                        <strong>{e.title}</strong>
                        <span className="muted">{formatCardWhen(e)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h2 className="section-label">Your buddies</h2>
          {!data ? null : data.buddies.length === 0 ? (
            <p className="panel tinted muted">When you're matched with a buddy group for an event, they'll show up here.</p>
          ) : (
            <ul className="profile-list">
              {data.buddies.map(({ event, buddies }) => (
                <li key={event.id} className="profile-item">
                  <DateBlock date={event.startAt} size="sm" tone={event.layer} />
                  <span>
                    <strong>{buddies.map((b) => `${b.name ?? b.handle ?? 'Student'}${b.year ? ` (${yearLabel(b.year)})` : ''}`).join(', ')}</strong>
                    <span className="muted">
                      <Link to={`/events/${encodeURIComponent(event.id)}`}>{event.title}</Link>
                      {buddies.filter((b) => b.email).map((b) => <span key={b.email}> · <a href={`mailto:${b.email}`}>{b.email}</a></span>)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {blocked.length > 0 && (
            <>
              <h2 className="section-label">Blocked</h2>
              <ul className="profile-list">
                {blocked.map((b) => (
                  <li key={b.id} className="profile-item">
                    <span><strong>{b.name ?? b.handle}</strong><span className="muted">Won't be paired with you</span></span>
                    <button type="button" className="link-btn" onClick={() => unblock(b.id)}>Unblock</button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
