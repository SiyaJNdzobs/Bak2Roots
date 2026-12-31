import React, { createContext, useContext, useEffect, useState } from 'react';
import { Routes, Route, NavLink as RNavLink, Link, Navigate, useNavigate, useLocation } from 'react-router-dom';

function NavLink({ to, ...p }) {
  const loc = useLocation();
  const on = to.includes('?') ? loc.pathname + loc.search === to : loc.pathname === to && !loc.search.includes('t=');
  return <RNavLink to={to} {...p} className={() => (on ? 'active' : '')} />;
}
import { api } from './api';
import { Home, PackagePage, Catalog, Tour, Reviews, OperatorPage, GuidePage, Terms } from './pages/Public.jsx';
import { Login, Signup, ChangePassword, Pending } from './pages/Auth.jsx';
import { Plan, Checkout, PaySim, PaymentCallback, Bookings, BookingDetail, Sos, Offline } from './pages/Tourist.jsx';
import { CrewHome, RouteSnapshot } from './pages/Crew.jsx';
import { OperatorHome } from './pages/Operator.jsx';
import { Admin } from './pages/Admin.jsx';
import { Notifications, Profile } from './pages/Common.jsx';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);
export const homeFor = (u) => !u ? '/' : u.must_change_password ? '/change-password' : u.role === 'ADMIN' ? '/admin' :
  u.role === 'TOURIST' ? '/bookings' : u.status !== 'ACTIVE' ? '/pending' : u.role === 'OPERATOR' ? '/operator' : '/crew';

const NAV = {
  GUEST: [['/', 'Home'], ['/catalog', 'Catalog'], ['/plan', 'Plan a trip'], ['/tour', 'Virtual tour'], ['/login', 'Log in']],
  TOURIST: [['/plan', 'Plan'], ['/bookings', 'My trips'], ['/sos', 'SOS'], ['/notifications', 'Alerts'], ['/profile', 'Profile']],
  GUIDE: [['/crew', 'My gig'], ['/crew?t=board', 'Gig board'], ['/notifications', 'Alerts'], ['/pending', 'Documents'], ['/profile', 'Profile']],
  OPERATOR: [['/operator', 'Bookings'], ['/operator?t=listings', 'Listings'], ['/notifications', 'Alerts'], ['/pending', 'Documents'], ['/profile', 'Profile']],
  ADMIN: [['/admin', 'Overview'], ['/catalog', 'Catalog'], ['/notifications', 'Alerts'], ['/profile', 'Profile']],
};

function Shell({ children }) {
  const { user, unread, logout } = useAuth();
  const loc = useLocation();
  const isCheckoutHost = loc.pathname.startsWith('/pay/');
  if (isCheckoutHost) return <>{children}</>;
  const items = NAV[user ? (user.role === 'SECURITY' ? 'GUIDE' : user.role) : 'GUEST'];
  return (
    <>
      <header className="top"><div className="wrap">
        <Link to="/" className="brand" data-testid="brand-link"><span className="brand-dot" aria-hidden="true" />Bak<span>2</span>Roots</Link>
        <nav className="nav desk">
          {items.map(([to, l]) => <NavLink key={to} to={to} end data-testid={`nav-${l.toLowerCase().replace(/ /g, '-')}`}>{l}{l === 'Alerts' && unread ? ` (${unread})` : ''}</NavLink>)}
          {user && <button className="btn small ghost" onClick={logout} data-testid="logout-btn">Log out</button>}
          {!user && <Link className="btn small" to="/signup" data-testid="nav-signup">Sign up</Link>}
        </nav>
      </div></header>
      <main>{children}</main>
      <footer className="footer"><div className="wrap grid3">
        <div><b>Bak2Roots</b><br />Community travel in South Africa. One booking, one payment, one crew.</div>
        <div>Emergency: Police 10111. Ambulance 10177.<br /><Link to="/offline">Offline emergency page</Link></div>
        <div><Link to="/terms/tourist">Terms</Link> &nbsp; <Link to="/privacy">POPIA notice</Link> &nbsp; <Link to="/reviews">Reviews</Link></div>
      </div></footer>
      <nav className="bottombar">{items.map(([to, l]) => <NavLink key={to} to={to} end>{l}{l === 'Alerts' && unread ? ` (${unread})` : ''}</NavLink>)}</nav>
    </>
  );
}

function Guard({ roles, children }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <div className="wrap"><p>Loading</p></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (user.must_change_password && loc.pathname !== '/change-password') return <Navigate to="/change-password" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  return children;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [unread, setUnread] = useState(0);
  const [ready, setReady] = useState(false);
  const nav = useNavigate();
  const refresh = () => api('/auth/me').then((d) => { setUser(d.user); setUnread(d.unread); }).catch(() => setUser(null)).finally(() => setReady(true));
  useEffect(() => { refresh(); }, []);
  const logout = async () => { await api('/auth/logout', { method: 'POST' }); setUser(null); nav('/'); };
  const T = ['TOURIST'], C = ['GUIDE', 'SECURITY'];
  return (
    <Ctx.Provider value={{ user, setUser, unread, ready, refresh, logout }}>
      <Shell>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/packages/:slug" element={<PackagePage />} />
          <Route path="/catalog" element={<Catalog />} />
          <Route path="/tour" element={<Tour />} />
          <Route path="/route/:ref" element={<RouteSnapshot />} />
          <Route path="/reviews" element={<Reviews />} />
          <Route path="/operators/:id" element={<OperatorPage />} />
          <Route path="/guides/:id" element={<GuidePage />} />
          <Route path="/terms/:role" element={<Terms />} />
          <Route path="/privacy" element={<Terms popia />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/signup/:role" element={<Signup />} />
          <Route path="/offline" element={<Offline />} />
          <Route path="/plan" element={<Plan />} />
          <Route path="/change-password" element={<Guard><ChangePassword /></Guard>} />
          <Route path="/pending" element={<Guard roles={['GUIDE', 'SECURITY', 'OPERATOR']}><Pending /></Guard>} />
          <Route path="/checkout" element={<Guard roles={T}><Checkout /></Guard>} />
          <Route path="/pay/:ref" element={<Guard roles={T}><PaySim /></Guard>} />
          <Route path="/payment/callback" element={<Guard roles={T}><PaymentCallback /></Guard>} />
          <Route path="/bookings" element={<Guard roles={T}><Bookings /></Guard>} />
          <Route path="/bookings/:ref" element={<Guard roles={T}><BookingDetail /></Guard>} />
          <Route path="/sos" element={<Guard roles={T}><Sos /></Guard>} />
          <Route path="/crew" element={<Guard roles={C}><CrewHome /></Guard>} />
          <Route path="/crew/sos/:id" element={<Guard roles={C}><CrewHome /></Guard>} />
          <Route path="/operator" element={<Guard roles={['OPERATOR']}><OperatorHome /></Guard>} />
          <Route path="/admin/*" element={<Guard roles={['ADMIN']}><Admin /></Guard>} />
          <Route path="/notifications" element={<Guard><Notifications /></Guard>} />
          <Route path="/profile" element={<Guard><Profile /></Guard>} />
          <Route path="*" element={<div className="wrap"><section><h2>Page not found</h2><Link to="/">Go home</Link></section></div>} />
        </Routes>
      </Shell>
    </Ctx.Provider>
  );
}
