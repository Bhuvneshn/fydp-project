// Progress through sign-up: account, then email (when verification is on), then interests.
export default function SignupSteps({ current, verify = true }) {
  const steps = verify ? ['Account', 'Verify email', 'Interests'] : ['Account', 'Interests'];
  const at = steps.indexOf(current);
  return (
    <ol className="signup-steps" aria-label={`Step ${at + 1} of ${steps.length}`}>
      {steps.map((s, i) => (
        <li key={s} className={i < at ? 'done' : i === at ? 'current' : ''} aria-current={i === at ? 'step' : undefined}>
          <span className="signup-step-bar" />
          <span className="signup-step-label">{s}</span>
        </li>
      ))}
    </ol>
  );
}
