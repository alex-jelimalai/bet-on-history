import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useMe } from '../api/queries';
import { useT } from '../i18n';

/* The simulator only renders for a signed-in user. Anyone else sees the
   fallback if there is one (the public front page at /), or is sent to sign
   in first, with a way back. While the session is still being checked, the
   fallback shows too: it carries its own "checking" state, and it is what
   the build prerenders into index.html, so the page does not jump when the
   app takes over. */
export function RequireAuth({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  const me = useMe();
  const t = useT();
  const { pathname } = useLocation();
  if (me.isPending) return fallback ? <>{fallback}</> : <div className="main"><p className="muted">{t.common.checkingSession}</p></div>;
  if (me.isError) {
    return <div className="main"><div className="notice"><span className="ic">!</span><div>{t.common.serverDown}</div></div></div>;
  }
  if (!me.data.user) return fallback ? <>{fallback}</> : <Navigate to={'/login?next=' + encodeURIComponent(pathname)} replace />;
  return <>{children}</>;
}
