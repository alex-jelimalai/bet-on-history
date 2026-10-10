import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useMe } from '../api/queries';
import { useT } from '../i18n';

/* The simulator only renders for a signed-in user; anyone else is sent to
   sign in first, with a way back. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const me = useMe();
  const t = useT();
  if (me.isPending) return <div className="main"><p className="muted">{t.common.checkingSession}</p></div>;
  if (me.isError) {
    return <div className="main"><div className="notice"><span className="ic">!</span><div>{t.common.serverDown}</div></div></div>;
  }
  if (!me.data.user) return <Navigate to="/login?next=/" replace />;
  return <>{children}</>;
}
