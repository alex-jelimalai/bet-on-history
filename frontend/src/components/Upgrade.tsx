import { useNavigate } from 'react-router-dom';
import { useT } from '../i18n';
import { useConfirm } from './Confirm';
import { useReference } from './Reference';

/* What a locked competition or strategy does when pressed: say which plan
   covers it, and offer the plans page. */
export function useUpgradePrompt() {
  const ask = useConfirm();
  const navigate = useNavigate();
  const { allowed, compName } = useReference();
  const P = useT().plans;
  return async (code: string) => {
    const free = (allowed ?? []).map(compName).join(', ');
    const ok = await ask({ title: P.lockedTitle, body: P.lockedBody(compName(code), free), action: P.seePlans, tone: 'primary' });
    if (ok) navigate('/plans');
  };
}
