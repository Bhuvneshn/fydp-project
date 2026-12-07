import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth.jsx';
import { useTheme } from '../theme.jsx';
import { BallIcon, CalendarIcon, HomeIcon, MoonIcon, PlusIcon, ShieldIcon, SunIcon, UserIcon } from './Icons.jsx';

// Sections with their own colour show it on the active link.
const LINKS = [
  { to: '/dashboard', label: 'Home' },
  { to: '/events', label: 'Events' },
  { to: '/intramurals', label: 'Intramurals', tone: 'athletics' },
  { to: '/clubs', label: 'Clubs', tone: 'clubs' },
];

// On phones these replace the header links, as a bar along the bottom of the screen.
const TABS = [
  { to: '/dashboard', label: 'Home', Icon: HomeIcon },
  { to: '/events', label: 'Events', Icon: CalendarIcon, end: true },
  { to: '/intramurals', label: 'Intramurals', Icon: BallIcon },
  { to: '/clubs', label: 'Clubs', Icon: ShieldIcon },
  { to: '/profile', label: 'Me', Icon: UserIcon },
];

// Event pages and the hosting form have their own actions at the bottom, so the tab bar steps aside.
const FULL_SCREEN = /^\/events\/.+/;

export const DISCLAIMER = 'UWClubs is a student project. It is not affiliated with or endorsed by the University of Waterloo or WUSA.';

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === 'dark';
  return (
    <button type="button" className="btn-icon" onClick={toggle} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}>
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

const FEEDBACK_EMAIL = 'geoffrey31415@gmail.com';

function FeedbackButton() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !ref.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  function send(e) {
    e.preventDefault();
    const text = message.trim();
    if (!text) return;
    const body = encodeURIComponent(`${text}\n\n— ${user.email}`);
    window.location.href = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('UWClubs feedback')}&body=${body}`;
    setOpen(false);
    setMessage('');
  }

  return (
    <div className="account" ref={ref}>
      <button
        type="button"
        className="btn btn-secondary btn-pill feedback-btn"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
      >
        Feedback
      </button>
      {open && (
        <form className="account-menu feedback-menu" onSubmit={send}>
          <p className="section-label">Send feedback</p>
          <label className="field">
            <span className="sr-only">Your feedback</span>
            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="What's working, what's not…"
            />
          </label>
          <button type="submit" className="btn btn-primary btn-block">Send</button>
        </form>
      )}
    </div>
  );
}

function AccountMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !ref.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div className="account" ref={ref}>
      <button
        type="button"
        className="avatar-btn"
        aria-label="Your account"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
      >
        {(user.firstName ?? user.email).slice(0, 1).toUpperCase()}
      </button>
      {open && (
        <div className="account-menu">
          <p className="account-email">{user.email}</p>
          <Link to="/profile" className="btn btn-secondary btn-block" onClick={() => setOpen(false)}>Your profile</Link>
          {user.isAdmin && <Link to="/reports" className="btn btn-secondary btn-block" onClick={() => setOpen(false)}>Reports</Link>}
          {user.isAdmin && <Link to="/stats" className="btn btn-secondary btn-block" onClick={() => setOpen(false)}>Stats</Link>}
          <button type="button" className="btn btn-secondary btn-block" onClick={logout}>Log out</button>
        </div>
      )}
    </div>
  );
}

// Guests browsing events and clubs get log in and sign up instead of the account actions.
function GuestActions() {
  const { pathname } = useLocation();
  return (
    <>
      <Link to="/login" state={{ from: pathname }} className="btn btn-secondary btn-pill">Log in</Link>
      <Link to="/register" className="btn btn-primary btn-pill">Sign up</Link>
    </>
  );
}

export default function Layout() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  return (
    <>
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="wordmark">UWClubs</Link>
          <nav aria-label="Main" className="site-nav">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} className={`nav-link${l.tone ? ` ${l.tone}` : ''}`}>{l.label}</NavLink>
            ))}
          </nav>
          <div className="header-actions">
            <ThemeToggle />
            {user ? (
              <>
                <FeedbackButton />
                <Link to="/events/new" className="btn btn-primary btn-pill host-btn">
                  <PlusIcon size={16} />
                  <span>Host event</span>
                </Link>
                <AccountMenu />
              </>
            ) : (
              <GuestActions />
            )}
          </div>
        </div>
      </header>
      <main id="main" className="page">
        <Outlet />
        {!FULL_SCREEN.test(pathname) && <p className="site-disclaimer">{DISCLAIMER}</p>}
      </main>
      {!FULL_SCREEN.test(pathname) && (
        <nav className="tab-bar" aria-label="Main">
          {TABS.map(({ to, label, Icon, end }) => (
            <NavLink key={to} to={to} end={end} className="tab">
              <Icon size={22} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      )}
    </>
  );
}
