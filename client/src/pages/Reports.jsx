import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { request, send } from '../api.js';
import { formatLongDate } from '../eventTime.js';

// For the UWClubs team: reports of student-run events and buddies.
export default function Reports() {
  const [reports, setReports] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    request('/api/reports').then((d) => setReports(d.reports)).catch((err) => setError(err.message));
  }, []);

  async function setStatus(id, status) {
    try {
      await send(`/api/reports/${id}`, 'PATCH', { status });
      setReports((list) => list.map((r) => (r.id === id ? { ...r, status } : r)));
    } catch (err) {
      setError(err.message);
    }
  }

  const open = reports?.filter((r) => r.status === 'open').length ?? 0;

  return (
    <div className="profile">
      <div className="page-head">
        <div>
          <h1>Reports</h1>
          <p>{reports ? `${open} open` : 'Loading…'}</p>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {reports?.length === 0 && <p className="empty">No reports yet.</p>}
      <ul className="profile-list">
        {reports?.map((r) => (
          <li key={r.id} className={`report-row${r.status === 'reviewed' ? ' done' : ''}`}>
            <span className="report-main">
              <strong>{r.reason}</strong>
              <span className="muted">
                {r.kind === 'buddy' ? `Buddy ${r.reportedEmail ?? '(account deleted)'} at ` : 'Event: '}
                {r.eventId ? <Link to={`/events/${encodeURIComponent(r.eventId)}`}>{r.eventTitle}</Link> : r.eventTitle}
              </span>
              {r.details && <span className="report-details">{r.details}</span>}
              <span className="muted small">Reported by {r.reporterEmail ?? '(account deleted)'} · {formatLongDate(r.createdAt)}</span>
            </span>
            {r.status === 'open' ? (
              <button type="button" className="btn btn-secondary" onClick={() => setStatus(r.id, 'reviewed')}>Mark reviewed</button>
            ) : (
              <button type="button" className="link-btn" onClick={() => setStatus(r.id, 'open')}>Reopen</button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
