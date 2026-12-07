import { useEffect, useState } from 'react';
import { request } from '../api.js';

// Report a student-run event (kind 'event') or someone in your buddy group for it (kind 'buddy',
// with their userId and name).
export default function ReportForm({ kind, eventId, userId, name, onClose }) {
  const [reasons, setReasons] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    request('/api/reports/reasons').then((d) => setReasons(d.reasons)).catch((err) => setError(err.message));
  }, []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await request('/api/reports', { kind, eventId, userId, ...Object.fromEntries(new FormData(e.currentTarget)) });
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="report-form" role="status">
        <p><strong>Thanks for telling us.</strong></p>
        <p className="small-text">The UWClubs team reviews every report. If you're in danger right now, call 911.</p>
        <button type="button" className="link-btn" onClick={onClose}>Close</button>
      </div>
    );
  }

  return (
    <form className="report-form form" onSubmit={submit}>
      <label className="field"><span>{kind === 'buddy' ? `What happened with ${name}?` : "What's wrong with this event?"}</span>
        <select name="reason" required defaultValue="">
          <option value="" disabled>Choose a reason</option>
          {reasons.map((r) => <option key={r}>{r}</option>)}
        </select>
      </label>
      <label className="field"><span>Details <span className="optional">(optional)</span></span>
        <textarea name="details" rows={3} maxLength={1000} placeholder="Anything that helps us understand" />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="report-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send report'}</button>
        <button type="button" className="link-btn" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
