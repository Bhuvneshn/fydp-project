import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { request } from '../api.js';

const pct = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : '–');

// One row per step, with a bar for its share of the first step and the drop from the step before.
function Funnel({ title, steps }) {
  const top = steps[0]?.count ?? 0;
  return (
    <section className="detail-section">
      <h2>{title}</h2>
      <ol className="funnel">
        {steps.map((s, i) => (
          <li key={s.key}>
            <span className="funnel-label">{s.label}</span>
            <span className="funnel-bar" aria-hidden="true"><span style={{ width: top ? `${(s.count / top) * 100}%` : 0 }} /></span>
            <strong className="funnel-count">{s.count}</strong>
            <span className="muted small-text funnel-rate">{i === 0 ? '' : `${pct(s.count, steps[i - 1].count)} of previous`}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// For the UWClubs team: whether students get from finding an event to going and meeting a buddy.
export default function Stats() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    request('/api/stats').then(setData).catch((err) => setError(err.message));
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="empty">Loading…</p>;
  const t = data.totals;

  return (
    <div className="profile stats">
      <div className="page-head">
        <div>
          <h1>Stats</h1>
          <p>Students, all time. "Opened an event page" only counts logged-in visits since this page was added, so early on it can be lower than the steps after it.</p>
        </div>
      </div>
      <Funnel title="From finding an event to going" steps={data.funnel} />
      <Funnel title="Buddy pairing" steps={data.pairing} />

      <section className="detail-section">
        <h2>Check-ins after events</h2>
        <ul className="stat-tiles">
          <li><strong>{t.checkins}</strong><span>answers, from {t.rsvps} joins</span></li>
          <li><strong>{pct(t.checkinsAttended, t.checkins)}</strong><span>said they went</span></li>
          <li><strong>{pct(t.groupMet, t.groupCheckins)}</strong><span>of those with a group met them</span></li>
          <li><strong>{t.groups}</strong><span>buddy groups formed</span></li>
          <li><strong>{t.hosted}</strong><span>student-run events stored</span></li>
        </ul>
      </section>

      <section className="detail-section">
        <h2>Recent events</h2>
        {data.recent.length === 0 ? (
          <p className="muted">No check-ins yet. Students are asked after events they joined.</p>
        ) : (
          <table className="stats-table">
            <thead><tr><th>Event</th><th>Answers</th><th>Went</th><th>With a group</th><th>Met group</th></tr></thead>
            <tbody>
              {data.recent.map((r) => (
                <tr key={r.eventId}>
                  <td><Link to={`/events/${encodeURIComponent(r.eventId)}`}>{r.title}</Link></td>
                  <td>{r.answers}</td><td>{r.went}</td><td>{r.withGroup}</td><td>{r.met}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
