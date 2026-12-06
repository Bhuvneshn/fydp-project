import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { request, send } from '../api.js';
import { useAuth } from '../auth.jsx';
import CampusMap from '../components/CampusMap.jsx';
import ReportForm from '../components/ReportForm.jsx';
import CheckIn from '../components/CheckIn.jsx';
import { DateBlock, LayerTag } from '../components/EventCard.jsx';
import { BackIcon, BookmarkIcon, CheckIcon, ExternalIcon, ShareIcon, UsersIcon } from '../components/Icons.jsx';
import { dateKey, eventStatus, formatCardWhen, formatEventWhen, formatLongDate, formatTime, formatTimeRange, formatUpdated } from '../eventTime.js';
import { yearLabel } from '../profile.js';

export default function EventDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [event, setEvent] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setEvent(null);
    request(`/api/events/${encodeURIComponent(id)}`)
      .then((d) => setEvent(d.event))
      .catch((err) => setError(err.message));
  }, [id]);

  if (error) return <p className="error">{error}</p>;
  if (!event) return <p className="empty">Loading…</p>;

  const status = eventStatus(event);
  const b = event.building;
  const source = `${event.sourceLabel}${event.feed && event.feed !== 'University' ? ` · ${event.feed}` : ''}`;
  const lastDay = event.endAt ? new Date(new Date(event.endAt).getTime() - (event.allDay ? 60_000 : 0)) : null;
  const multiDay = lastDay && dateKey(event.startAt) !== dateKey(lastDay);

  return (
    <article className="event-detail">
      <div className="detail-toolbar">
        <Link to="/events" className="back"><BackIcon />Events</Link>
        <span className="toolbar-actions">
          {user ? <SaveButton event={event} onChange={setEvent} /> : (
            <Link to="/login" state={{ from: pathname }} className="btn btn-secondary btn-pill">
              <BookmarkIcon size={16} /><span>Save</span>
            </Link>
          )}
          <ShareButton title={event.title} />
        </span>
      </div>

      <header className="detail-title">
        <div className="tag-row">
          <LayerTag layer={event.layer} />
          {status === 'live' && <span className="tag now">Now</span>}
          {status === 'today' && <span className="tag">Today</span>}
          <span className="tag">From {source}</span>
          {event.categories.map((c) => <span key={c} className="tag">{c}</span>)}
          {event.extra.course && <span className="tag">{event.extra.course}</span>}
          {event.firstYearsOnly && <span className="tag student">First-years only</span>}
          {event.beginnerFriendly && <span className="tag">Beginner friendly</span>}
        </div>
        <h1>{event.title}</h1>
        {(event.host || event.organizer || event.club) && (
          <p className="hosted">
            Hosted by <strong>{event.club ? <Link to={`/clubs/${event.club.id}`}>{event.club.name}</Link> : event.host ?? event.organizer}</strong>
          </p>
        )}
      </header>

      <div className="detail-columns">
        <aside className="detail-aside">
          <section className="panel when-card">
            <div className="when-row">
              <DateBlock date={event.startAt} going={event.going} tone={event.layer} />
              <span>
                <strong>{multiDay ? formatEventWhen(event) : formatLongDate(event.startAt)}</strong>
                {!multiDay && <span className="muted">{formatTimeRange(event)}</span>}
              </span>
            </div>
            <div className="when-facts">
              <span className="strong">{event.cost ?? 'Price not listed'}</span>
              <span className="muted">
                {event.capacity != null
                  ? `${Math.max(event.capacity - event.goingCount, 0)} of ${event.capacity} spots left`
                  : 'No capacity limit'}
              </span>
            </div>
            {user ? <Rsvp event={event} onChange={setEvent} /> : <LogInToJoin event={event} from={pathname} />}
            {event.updatedAt && <p className="muted small">Checked against {event.sourceLabel} {formatUpdated(event.updatedAt)}</p>}
            <div className="source-links">
              {event.url && (
                <a className="text-link" href={event.url} target="_blank" rel="noreferrer">
                  Original listing on {event.sourceLabel}<ExternalIcon size={14} />
                </a>
              )}
              {event.extra.tickets && <a className="text-link" href={event.extra.tickets} target="_blank" rel="noreferrer">Tickets<ExternalIcon size={14} /></a>}
              {event.extra.video && <a className="text-link" href={event.extra.video} target="_blank" rel="noreferrer">Watch live<ExternalIcon size={14} /></a>}
              {event.extra.virtualUrl && <a className="text-link" href={event.extra.virtualUrl} target="_blank" rel="noreferrer">Join online<ExternalIcon size={14} /></a>}
            </div>
          </section>
          {event.checkin?.due && (
            <section className="panel">
              <CheckIn
                eventId={event.id}
                title={event.title}
                hadGroup={event.checkin.hadGroup}
                onDone={() => setEvent((e) => ({ ...e, checkin: { ...e.checkin, due: false, answered: true } }))}
              />
            </section>
          )}
          {event.checkin?.answered && <p className="panel tinted muted small-text">Thanks for letting us know.</p>}
          <BuddyCard event={event} onChange={setEvent} />
        </aside>

        <div className="detail-main">
          {event.imageUrl && <img className="event-cover" src={event.imageUrl} alt="" />}

          {event.description && (
            <section className="detail-section">
              <h2>About</h2>
              <p className="prose">{event.description}</p>
            </section>
          )}

          <section className="detail-section">
            <h2>Location</h2>
            <div className="location-card">
              {b && (
                <div className="location-map">
                  <CampusMap
                    markers={[{ id: b.code, lng: b.lng, lat: b.lat, text: b.code, going: event.going, tone: event.layer, label: b.name }]}
                    center={[b.lng, b.lat]}
                    zoom={16.3}
                    pitch={45}
                    interactive={false}
                  />
                </div>
              )}
              <div className="location-row">
                <span>
                  <strong>{event.location ?? 'Location TBA'}</strong>
                  <span className="muted">{b ? `${b.code} · ${b.name}` : 'Not on the campus map'}</span>
                </span>
                {b && (
                  <a className="text-link" href={`https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}`} target="_blank" rel="noreferrer">
                    Directions
                  </a>
                )}
              </div>
            </div>
          </section>

          <section className="detail-section">
            <h2>Who's going</h2>
            <div className="guests">
              {event.attendees.length > 0 && <Avatars handles={event.attendees} />}
              <span>
                <strong>
                  {event.goingCount} going
                  {event.firstYearCount > 0 && ` · ${plural(event.firstYearCount, 'first-year')}`}
                </strong>
                <span className="muted">
                  {event.goingCount === 0 ? 'Be the first to join.' : event.going && event.goingCount === 1 ? "You're the first. Share it with friends." : ''}
                </span>
              </span>
            </div>
          </section>
          {user && event.source === 'student' && !event.isHost && <ReportEvent eventId={event.id} />}
        </div>
      </div>
    </article>
  );
}

// In place of Join for guests: same spot, but it takes them to log in and back here.
function LogInToJoin({ event, from }) {
  const ended = new Date(event.endAt ?? event.startAt) < new Date();
  if (ended) return <p className="muted center">This event has ended.</p>;
  return (
    <>
      <Link to="/login" state={{ from }} className="btn btn-primary btn-lg btn-block">Log in to join</Link>
      <p className="muted center small">New here? <Link to="/register">Sign up</Link> with your UWaterloo email.</p>
    </>
  );
}

function ReportEvent({ eventId }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="detail-section">
      {open ? (
        <ReportForm kind="event" eventId={eventId} onClose={() => setOpen(false)} />
      ) : (
        <button type="button" className="link-btn danger" onClick={() => setOpen(true)}>Report this event</button>
      )}
    </section>
  );
}

function SaveButton({ event, onChange }) {
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      const { saved } = await send(`/api/events/${encodeURIComponent(event.id)}/save`, event.saved ? 'DELETE' : 'POST');
      onChange((e) => ({ ...e, saved }));
    } catch {
      // Leave the button as it was; the next try will show any real problem.
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className="btn btn-secondary btn-pill" aria-pressed={event.saved} disabled={busy} onClick={toggle}>
      <BookmarkIcon size={16} filled={event.saved} />
      <span>{event.saved ? 'Saved' : 'Save'}</span>
    </button>
  );
}

function ShareButton({ title }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Share sheet closed, or the clipboard isn't available.
    }
  }

  return (
    <button type="button" className="btn btn-secondary btn-pill" onClick={share}>
      <ShareIcon size={16} />
      <span aria-live="polite">{copied ? 'Link copied' : 'Share'}</span>
    </button>
  );
}

export function Avatars({ handles, max = 8 }) {
  return (
    <span className="avatars">
      {handles.slice(0, max).map((h, i) => (
        <span key={i} className="avatar" title={h}>{h.slice(0, 1).toUpperCase()}</span>
      ))}
      {handles.length > max && <span className="avatar more">+{handles.length - max}</span>}
    </span>
  );
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const nameOf = (buddy) => buddy.name ?? buddy.handle ?? 'Student';

const CHAT_POLL_MS = 10_000;

// A simple chat for the buddy group, so they can plan where to meet without sharing contact
// details. It checks for new messages every few seconds while the page is open.
function GroupChat({ eventId, groupKey }) {
  const [messages, setMessages] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);
  const url = `/api/events/${encodeURIComponent(eventId)}/buddy/messages`;

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      if (document.hidden) return;
      request(url).then((d) => !cancelled && setMessages(d.messages)).catch(() => {});
    };
    load();
    const timer = setInterval(load, CHAT_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [url, groupKey]);

  // Keep the newest message in view.
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages?.length]);

  async function submit(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    setError('');
    try {
      setMessages((await request(url, { body: text })).messages);
      setText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="group-chat">
      <p className="section-label">Group chat</p>
      <div className="chat-log" ref={listRef} aria-live="polite">
        {messages?.length === 0 && <p className="small-text muted">No messages yet. Say hi and plan where to meet.</p>}
        {messages?.map((m) => (
          <p key={m.id} className={`chat-msg${m.mine ? ' mine' : ''}`}>
            <span className="chat-meta">{m.mine ? 'You' : m.name} · {formatTime(m.createdAt)}</span>
            <span className="chat-body">{m.body}</span>
          </p>
        ))}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <label className="sr-only" htmlFor="chat-input">Message your group</label>
        <input id="chat-input" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Message your group" autoComplete="off" />
        <button type="submit" className="btn btn-secondary" disabled={sending || !text.trim()}>Send</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

// In the 2 days before the event, buddies confirm they're still going. Emails are shared between
// members who've both confirmed.
function ConfirmGoing({ pairing, busy, onConfirm }) {
  if (pairing.confirmed) {
    const waiting = pairing.group.filter((b) => !b.confirmed).length;
    return (
      <p className="small-text">
        <CheckIcon size={12} /> You confirmed you're going.
        {waiting > 0 && ` You'll see ${waiting === 1 ? 'the other email' : 'other emails'} once they confirm too.`}
      </p>
    );
  }
  if (new Date() < new Date(pairing.confirmOpensAt)) {
    return (
      <p className="small-text muted">
        From {formatLongDate(pairing.confirmOpensAt)}, confirm you're still going. You'll see each other's emails once you've both confirmed.
      </p>
    );
  }
  return (
    <div className="confirm-going">
      <p className="small-text">Still going? Confirm to see the emails of everyone who has.</p>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={onConfirm}>I'm still going</button>
    </div>
  );
}

// "Pair me with someone": for students going alone. Shown to everyone, but only
// switchable once you've joined the event.
function BuddyCard({ event, onChange }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reporting, setReporting] = useState(null);
  const { pairing } = event;
  const ended = new Date(event.endAt ?? event.startAt) < new Date();
  const full = event.capacity != null && event.goingCount >= event.capacity;
  if (event.isHost || ended || (full && !event.going)) return null;

  const meetAt = pairing.meetAt ? formatTime(pairing.meetAt) : null;
  const place = event.building?.name ?? event.location;
  const locked = !event.going;
  const lockedHint = user ? 'Join the event first to get paired with someone.' : 'Log in and join the event to get paired with someone.';

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      await send(`/api/events/${encodeURIComponent(event.id)}/buddy`, pairing.optedIn ? 'DELETE' : 'POST');
      onChange((await request(`/api/events/${encodeURIComponent(event.id)}`)).event);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmGoing() {
    setBusy(true);
    setError('');
    try {
      await request(`/api/events/${encodeURIComponent(event.id)}/buddy/confirm`, {});
      onChange((await request(`/api/events/${encodeURIComponent(event.id)}`)).event);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function swap() {
    if (!confirm("Find you a different group? You won't be put with these people again for this event.")) return;
    setBusy(true);
    setError('');
    try {
      await request(`/api/events/${encodeURIComponent(event.id)}/buddy/swap`, {});
      onChange((await request(`/api/events/${encodeURIComponent(event.id)}`)).event);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function block(buddy) {
    const name = nameOf(buddy);
    if (!confirm(`Block ${name}? You won't be grouped with them again, and we'll find you another group.`)) return;
    setBusy(true);
    setError('');
    try {
      await request('/api/blocks', { eventId: event.id, userId: buddy.id });
      onChange((await request(`/api/events/${encodeURIComponent(event.id)}`)).event);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`panel buddy-card${pairing.optedIn ? ' on' : ''}${locked ? ' locked' : ''}`} aria-labelledby="buddy-title">
      <div className="buddy-head">
        <span className="buddy-icon"><UsersIcon size={20} /></span>
        <span>
          <h2 id="buddy-title">Pair me with someone</h2>
          <p className="small-text">
            Going alone? We'll put you with other students going alone, in a group of 2 to 4, so you know someone there.
          </p>
        </span>
        {/* Disabled buttons don't get hover events, so the tooltip sits on a wrapper. */}
        <span className="switch-wrap" title={locked ? lockedHint : undefined}>
          <button
            type="button"
            role="switch"
            className="switch"
            aria-checked={pairing.optedIn}
            aria-labelledby="buddy-title"
            aria-describedby={locked ? 'buddy-locked' : undefined}
            disabled={busy || locked}
            onClick={toggle}
          >
            <span className="switch-thumb" />
          </button>
        </span>
      </div>

      {pairing.group ? (
        <div className="buddy-status" role="status">
          <p>
            <CheckIcon size={14} /> {pairing.group.length === 1 ? "You're paired with" : "You're in a group with"}{' '}
            {pairing.group.map((b, i) => (
              <span key={b.id}>
                {i > 0 && (i === pairing.group.length - 1 ? ' and ' : ', ')}
                <strong>{nameOf(b)}</strong>{b.year && ` (${yearLabel(b.year)})`}
              </span>
            ))}
          </p>
          <p className="small-text">
            {meetAt ? `Meet outside ${place ?? 'the venue'} at ${meetAt}. ` : ''}Say hi before the event so you can find each other.
          </p>
          <ConfirmGoing pairing={pairing} busy={busy} onConfirm={confirmGoing} />
          <ul className="buddy-list">
            {pairing.group.map((b) => (
              <li key={b.id}>
                <span>
                  <strong>{nameOf(b)}</strong>
                  {b.email ? (
                    <a className="small-text" href={`mailto:${b.email}`}>{b.email}</a>
                  ) : (
                    <span className="small-text muted">{b.confirmed ? 'Still going' : "Hasn't confirmed yet"}</span>
                  )}
                </span>
                <span className="buddy-actions">
                  <button type="button" className="link-btn" onClick={() => setReporting(b)}>Report</button>
                  <button type="button" className="link-btn danger" disabled={busy} onClick={() => block(b)}>Block</button>
                </span>
              </li>
            ))}
          </ul>
          <GroupChat eventId={event.id} groupKey={pairing.group.map((b) => b.id).join()} />
          <button type="button" className="link-btn swap-btn" disabled={busy} onClick={swap}>Find me a different group</button>
          {reporting != null && (
            <ReportForm
              key={reporting.id}
              kind="buddy"
              eventId={event.id}
              userId={reporting.id}
              name={nameOf(reporting)}
              onClose={() => setReporting(null)}
            />
          )}
        </div>
      ) : pairing.optedIn ? (
        <div className="buddy-status" role="status">
          <p>Looking for a buddy</p>
          <p className="small-text">
            We'll pair you as soon as {user.year === 1 ? 'another first-year' : 'someone else'} going alone turns this on.
          </p>
          {pairing.elsewhere?.length > 0 && (
            <div className="buddy-elsewhere">
              <p className="small-text">Students are already looking for a buddy at these events:</p>
              <ul>
                {pairing.elsewhere.map((e) => (
                  <li key={e.id}>
                    <Link to={`/events/${encodeURIComponent(e.id)}`}>{e.title}</Link>
                    <span className="small-text muted">
                      {formatCardWhen(e)} · {e.waiting > 0 ? `${e.waiting} looking for a buddy` : 'a group has room'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        pairing.waitingCount > 0 && (
          <p className="small-text">{plural(pairing.waitingCount, 'student is', 'students are')} looking for a buddy.</p>
        )
      )}
      {locked && <p id="buddy-locked" className="muted small">{lockedHint}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

// Join / leave / cancel, inside the date card.
function Rsvp({ event, onChange }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ended = new Date(event.endAt ?? event.startAt) < new Date();
  const full = event.capacity != null && event.goingCount >= event.capacity;

  async function act(method) {
    setBusy(true);
    setError('');
    try {
      await send(`/api/events/${encodeURIComponent(event.id)}/rsvp`, method);
      // Reload for the updated guest list.
      onChange((await request(`/api/events/${encodeURIComponent(event.id)}`)).event);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelEvent() {
    if (!confirm('Cancel this event? It will be removed from the map for everyone.')) return;
    setBusy(true);
    try {
      await send(`/api/events/${encodeURIComponent(event.id)}`, 'DELETE');
      navigate('/events', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <>
      {event.isHost ? (
        <>
          <span className="btn btn-going btn-lg btn-block" role="status"><CheckIcon size={18} />You're hosting</span>
          <button type="button" className="btn btn-danger btn-block" disabled={busy} onClick={cancelEvent}>Cancel event</button>
        </>
      ) : event.going ? (
        <button
          type="button"
          className="btn btn-going btn-lg btn-block"
          disabled={busy || ended}
          onClick={() => act('DELETE')}
          aria-label={ended ? "You went" : "You're going. Select to leave"}
        >
          <CheckIcon size={18} />{ended ? 'You went' : "You're going"}
        </button>
      ) : ended ? (
        <p className="muted center">This event has ended.</p>
      ) : full ? (
        <button type="button" className="btn btn-secondary btn-lg btn-block" disabled>Full</button>
      ) : event.firstYearsOnly && user.year !== 1 ? (
        <p className="muted center small">
          This one's for first-years only. If you're a first-year, <Link to="/profile">add your year</Link> to join.
        </p>
      ) : (
        <button type="button" className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={() => act('POST')}>Join</button>
      )}
      {event.going && !event.isHost && !ended && <p className="muted center small">Select again if you can't make it.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
