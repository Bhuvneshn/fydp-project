import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ALLOWED_DOMAIN, request } from '../api.js';
import { useAuth } from '../auth.jsx';
import SignupSteps from '../components/SignupSteps.jsx';
import { useSubmit } from '../useSubmit.js';

// Students type only the part before @uwaterloo.ca; pasting the whole address works too.
const handleOf = (value) => value.trim().toLowerCase().replace(new RegExp(`@${ALLOWED_DOMAIN}$`), '');

export default function Register() {
  const { register } = useAuth();
  const [verify, setVerify] = useState(true);
  const { onSubmit, error, pending } = useSubmit(async ({ handle, password, confirm }) => {
    const name = handleOf(handle);
    if (!/^[a-z0-9._-]+$/.test(name)) throw new Error(`Enter the part of your email before @${ALLOWED_DOMAIN}.`);
    if (password !== confirm) throw new Error('Passwords do not match.');
    await register(`${name}@${ALLOWED_DOMAIN}`, password);
  });

  useEffect(() => {
    request('/api/auth/options').then((d) => setVerify(d.verificationRequired)).catch(() => {});
  }, []);

  return (
    <div className="auth-form">
      <SignupSteps current="Account" verify={verify} />
      <div className="auth-head">
        <h1>Create your account</h1>
        <p className="lede">Only UWaterloo students can join.</p>
      </div>
      <form className="form" onSubmit={onSubmit}>
        <label className="field"><span>UWaterloo email</span>
          <span className="email-field">
            <input name="handle" placeholder="jsmith" required autoComplete="username" autoCapitalize="none" spellCheck={false} aria-describedby="email-domain" />
            <span id="email-domain" className="email-domain">@{ALLOWED_DOMAIN}</span>
          </span>
        </label>
        <label className="field"><span>Password</span>
          <input name="password" type="password" minLength={8} required autoComplete="new-password" aria-describedby="password-hint" />
          <small id="password-hint" className="hint">At least 8 characters.</small>
        </label>
        <label className="field"><span>Confirm password</span>
          <input name="confirm" type="password" minLength={8} required autoComplete="new-password" />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={pending}>{pending ? 'Creating account…' : 'Create account'}</button>
      </form>
      <p className="auth-alt">Already have an account? <Link to="/login">Log in</Link></p>
    </div>
  );
}
