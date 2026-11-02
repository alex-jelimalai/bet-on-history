import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { UNAUTHORISED_EVENT } from './api/client';
import { api } from './api/endpoints';
import { LoginPage } from './auth/LoginPage';
import { RequireAuth } from './auth/RequireAuth';
import { LegalPage } from './features/legal/LegalPage';
import { FindingPage } from './features/findings/FindingPage';
import { FindingsPage } from './features/findings/FindingsPage';
import { PlansPage } from './features/plans/PlansPage';
import { SimulatorPage } from './features/SimulatorPage';
import { applyRouteMeta } from './lib/seo';

/* Signed out, `/` is the front page; every other simulator address asks for
   a sign-in first and comes back to it. */
function SimRoute() {
  const { pathname } = useLocation();
  return <RequireAuth fallback={pathname === '/' ? <LoginPage home /> : undefined}><SimulatorPage /></RequireAuth>;
}

export function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();

  /* Make sure the CSRF cookie exists before the first form is submitted. */
  useEffect(() => { api.csrf().catch(() => undefined); }, []);

  useEffect(() => { applyRouteMeta(location.pathname); }, [location.pathname]);

  /* A session that expires while the page is open sends the user back to
     sign in rather than leaving a signed-out page usable. */
  useEffect(() => {
    const onUnauthorised = () => {
      qc.setQueryData(['me'], (old: { demoEnabled?: boolean } | undefined) => ({ user: null, demoEnabled: old?.demoEnabled ?? false }));
      if (location.pathname !== '/login') navigate('/login?next=' + encodeURIComponent(location.pathname), { replace: true });
    };
    window.addEventListener(UNAUTHORISED_EVENT, onUnauthorised);
    return () => window.removeEventListener(UNAUTHORISED_EVENT, onUnauthorised);
  }, [location.pathname, navigate, qc]);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/reset" element={<LoginPage />} />
      <Route path="/terms" element={<LegalPage kind="terms" />} />
      <Route path="/privacy" element={<LegalPage kind="privacy" />} />
      <Route path="/findings" element={<FindingsPage />} />
      <Route path="/findings/:slug" element={<FindingPage />} />
      {/* One layout route keeps the simulator mounted while the mode in the
          address changes, so switching tabs loses no results. */}
      <Route element={<SimRoute />}>
        <Route path="/" element={null} />
        <Route path="/manual" element={null} />
        <Route path="/auto" element={null} />
        <Route path="/live" element={null} />
        <Route path="/s/:token" element={null} />
      </Route>
      <Route path="/plans" element={<RequireAuth><PlansPage /></RequireAuth>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
