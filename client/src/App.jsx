import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import AuthLayout from './components/AuthLayout.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Verify from './pages/Verify.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Clubs from './pages/Clubs.jsx';
import ClubDetail from './pages/ClubDetail.jsx';
// Map pages pull in MapLibre (~1 MB), so load them on demand.
const Events = lazy(() => import('./pages/Events.jsx'));
const EventDetail = lazy(() => import('./pages/EventDetail.jsx'));
const HostEvent = lazy(() => import('./pages/HostEvent.jsx'));
import Intramurals from './pages/Intramurals.jsx';
import Profile from './pages/Profile.jsx';
import Reports from './pages/Reports.jsx';
import Stats from './pages/Stats.jsx';
import Interests from './pages/Interests.jsx';
import Search from './pages/Search.jsx';

const HOME = '/events';

// Redirects based on login + verification state. `need` is what the route requires:
// 'browse' pages are open to guests too.
function Guard({ need, children }) {
  const { loading, user, needsVerification } = useAuth();
  const location = useLocation();
  if (loading) return null;

  // After logging in, go back to the page that asked for it.
  if (need === 'guest') return user ? <Navigate to={location.state?.from ?? HOME} replace /> : children;
  if (!user) return need === 'browse' ? children : <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (need === 'unverified') return needsVerification ? children : <Navigate to={HOME} replace />;
  if (needsVerification) return <Navigate to="/verify" replace />;
  // New students pick interests (or skip) before anything else.
  if ((need === 'user' || need === 'browse') && user.interests == null) return <Navigate to="/interests" replace />;
  return children;
}

const centered = (page) => <AuthLayout>{page}</AuthLayout>;

// Shown instead of any page when the server can't confirm who you are, rather than a page
// that half-loads with errors.
function ServerUnavailable() {
  const { retry } = useAuth();
  return centered(
    <div className="auth-form">
      <div className="auth-head">
        <h1>Can't reach the server</h1>
        <p className="lede">The app couldn't check your login. If you're running it locally, check the terminal running npm run dev for errors.</p>
      </div>
      <button type="button" className="btn btn-primary btn-lg btn-block" onClick={retry}>Try again</button>
    </div>
  );
}

export default function App() {
  const { unavailable } = useAuth();
  if (unavailable) return <ServerUnavailable />;
  return (
    <Routes>
      <Route path="/login" element={<Guard need="guest">{centered(<Login />)}</Guard>} />
      <Route path="/register" element={<Guard need="guest">{centered(<Register />)}</Guard>} />
      <Route path="/verify" element={<Guard need="unverified">{centered(<Verify />)}</Guard>} />
      <Route path="/interests" element={<Guard need="interests">{centered(<Interests />)}</Guard>} />
      {/* Anyone can browse events and clubs; the rest needs an account. */}
      <Route element={<Guard need="browse"><Layout /></Guard>}>
        <Route path="/clubs" element={<Clubs />} />
        <Route path="/clubs/:id" element={<ClubDetail />} />
        <Route path="/events" element={<Suspense fallback={null}><Events /></Suspense>} />
        <Route path="/events/:id" element={<Suspense fallback={null}><EventDetail /></Suspense>} />
      </Route>
      <Route element={<Guard need="user"><Layout /></Guard>}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/events/new" element={<Suspense fallback={null}><HostEvent /></Suspense>} />
        <Route path="/intramurals" element={<Intramurals />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/stats" element={<Stats />} />
        <Route path="/search" element={<Search />} />
        {/* Varsity games now live on the events map's Athletics layer. */}
        <Route path="/athletics/*" element={<Navigate to="/intramurals" replace />} />
      </Route>
      <Route path="*" element={<Navigate to={HOME} replace />} />
    </Routes>
  );
}
