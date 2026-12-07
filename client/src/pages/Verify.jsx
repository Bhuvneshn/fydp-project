import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import SignupSteps from '../components/SignupSteps.jsx';

const LENGTH = 6;
// Matches the server's one-minute limit on new codes.
const RESEND_AFTER_S = 60;

export default function Verify() {
  const { user, verify, codeError } = useAuth();
  const [digits, setDigits] = useState(() => Array(LENGTH).fill(''));
  const [error, setError] = useState(codeError ?? '');
  const [unsent, setUnsent] = useState(Boolean(codeError));
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  // If the first code never went out, resending is allowed straight away.
  const [wait, setWait] = useState(codeError ? 0 : RESEND_AFTER_S);
  const boxes = useRef([]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function submit(code) {
    setPending(true);
    setError('');
    try {
      await verify(code);
    } catch (err) {
      setError(err.message);
      setDigits(Array(LENGTH).fill(''));
      boxes.current[0]?.focus();
    } finally {
      setPending(false);
    }
  }

  // Fills from the given box onwards, so typing and pasting a whole code both work.
  function fill(index, text) {
    const incoming = text.replace(/\D/g, '').slice(0, LENGTH - index).split('');
    if (incoming.length === 0) return;
    const next = [...digits];
    incoming.forEach((d, i) => (next[index + i] = d));
    setDigits(next);
    boxes.current[Math.min(index + incoming.length, LENGTH - 1)]?.focus();
    if (next.every(Boolean)) submit(next.join(''));
  }

  function onKeyDown(index, e) {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      const next = [...digits];
      next[index - 1] = '';
      setDigits(next);
      boxes.current[index - 1]?.focus();
      e.preventDefault();
    }
  }

  async function resend() {
    setError('');
    setNote('');
    try {
      await api('/resend-code', {});
      setNote('A new code is on its way.');
      setUnsent(false);
      setWait(RESEND_AFTER_S);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="auth-form">
      <SignupSteps current="Verify email" />
      <div className="auth-head">
        <h1>Check your email</h1>
        <p className="lede">
          {unsent
            ? <>We couldn't email a code to <strong>{user.email}</strong>. Resend it below.</>
            : <>We sent a 6-digit code to <strong>{user.email}</strong>.</>}
        </p>
      </div>
      <form className="form" onSubmit={(e) => { e.preventDefault(); if (digits.every(Boolean)) submit(digits.join('')); }}>
        <fieldset className="code-boxes" disabled={pending}>
          <legend className="sr-only">Verification code</legend>
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => (boxes.current[i] = el)}
              value={d}
              onChange={(e) => (e.target.value ? fill(i, e.target.value) : setDigits(digits.map((v, j) => (j === i ? '' : v))))}
              onKeyDown={(e) => onKeyDown(i, e)}
              onPaste={(e) => { e.preventDefault(); fill(i, e.clipboardData.getData('text')); }}
              inputMode="numeric"
              autoComplete={i === 0 ? 'one-time-code' : 'off'}
              maxLength={LENGTH}
              aria-label={`Digit ${i + 1}`}
              autoFocus={i === 0}
            />
          ))}
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        {note && <p className="muted" role="status">{note}</p>}
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={pending || !digits.every(Boolean)}>{pending ? 'Checking…' : 'Verify'}</button>
        <button type="button" className="btn btn-secondary btn-lg btn-block" disabled={wait > 0} onClick={resend}>
          {wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
        </button>
      </form>
      <p className="auth-alt">Didn't get it? Check your spam folder, or resend the code.</p>
    </div>
  );
}
