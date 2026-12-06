import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { request, send } from '../api.js';
import { useAuth } from '../auth.jsx';
import SignupSteps from '../components/SignupSteps.jsx';

// Picked after signing up (and changeable later from the profile): at least 3 interests, so Home
// can put the right events and clubs first.
export default function Interests() {
  const { user, setUser, verificationRequired } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editing = params.has('edit');
  const [options, setOptions] = useState(null);
  const [picked, setPicked] = useState(() => new Set(user.interests ?? []));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    request('/api/profile/interest-options').then(setOptions).catch((err) => setError(err.message));
  }, []);

  function toggle(name) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  async function save(interests) {
    setBusy(true);
    setError('');
    try {
      const { user: updated } = await send('/api/profile/interests', 'PUT', { interests });
      setUser(updated);
      navigate(editing ? '/profile' : '/dashboard', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (!options) return error ? <p className="error">{error}</p> : <p className="empty">Loading…</p>;
  const left = Math.max(options.min - picked.size, 0);

  return (
    <div className="auth-form interests">
      {!editing && <SignupSteps current="Interests" verify={verificationRequired} />}
      <div className="auth-head">
        <h1>What are you into?</h1>
        <p className="lede">Pick at least {options.min}. We'll put events and clubs you'll like first.</p>
      </div>
      {options.groups.map((g) => (
        <fieldset key={g.name} className="field-group">
          <legend>{g.name}</legend>
          <div className="chip-row wrap">
            {g.interests.map(({ name }) => (
              <button key={name} type="button" className="chip" aria-pressed={picked.has(name)} onClick={() => toggle(name)}>{name}</button>
            ))}
          </div>
        </fieldset>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="interests-actions">
        <button type="button" className="btn btn-primary btn-lg btn-block" disabled={left > 0 || busy} onClick={() => save([...picked])}>
          {left > 0 ? `Pick ${left} more` : editing ? 'Save' : 'Continue'}
        </button>
        <div className="interests-secondary">
          <button type="button" className="link-btn" onClick={() => navigate(-1)}>Back</button>
          {!editing && <button type="button" className="link-btn" disabled={busy} onClick={() => save([])}>Skip</button>}
        </div>
      </div>
    </div>
  );
}
