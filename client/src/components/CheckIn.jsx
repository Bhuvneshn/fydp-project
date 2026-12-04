import { useState } from 'react';
import { request } from '../api.js';

// After an event: "Did you go?", then, if you went with a buddy group, "Did you meet them?".
export default function CheckIn({ eventId, title, hadGroup, onDone }) {
  const [attended, setAttended] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(body) {
    setBusy(true);
    setError('');
    try {
      await request(`/api/events/${encodeURIComponent(eventId)}/checkin`, body);
      onDone(body);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  function answerWent(went) {
    if (went && hadGroup) setAttended(true);
    else save({ attended: went });
  }

  return (
    <div className="checkin" role="group" aria-label={`How was ${title}?`}>
      {attended === null ? (
        <>
          <p><strong>Did you go to {title}?</strong></p>
          <div className="checkin-actions">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => answerWent(true)}>I went</button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => answerWent(false)}>I didn't go</button>
          </div>
        </>
      ) : (
        <>
          <p><strong>Did you meet your buddy group?</strong></p>
          <div className="checkin-actions">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => save({ attended: true, metBuddy: true })}>Yes, we met</button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => save({ attended: true, metBuddy: false })}>No</button>
          </div>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
