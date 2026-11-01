import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/endpoints';
import { useCatalogue, useMe } from '../../api/queries';
import type { PlanId, PlanOffer } from '../../api/types';
import { Brand, SyntheticBadge } from '../../components/Header';
import { CheckIcon } from '../../components/Icons';
import { LanguagePicker } from '../../components/LanguagePicker';
import { dateLocal, money0 } from '../../lib/format';
import { useDocumentTitle } from '../../lib/title';
import { useT } from '../../i18n';

/* Checkout returns here with ?checkout=done. The provider's webhook can land
   a few seconds after the buyer does, so the page asks the server to sync,
   then rereads the account for a while before saying it is slow. */
const POLL_MS = 2500;
const POLL_TRIES = 16;

type Phase = 'idle' | 'waiting' | 'confirmed' | 'slow';

export function PlansPage() {
  const t = useT();
  const P = t.plans;
  useDocumentTitle(P.title);
  const qc = useQueryClient();
  const me = useMe();
  const catalogue = useCatalogue();
  const plans = useQuery({ queryKey: ['plans'], queryFn: api.plans });
  const [params] = useSearchParams();
  const returning = params.get('checkout') === 'done';
  const [phase, setPhase] = useState<Phase>(returning ? 'waiting' : 'idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ title: string; body: string } | null>(null);

  const user = me.data?.user ?? null;
  const plan = user?.plan;
  const paid = !!plan && plan.id !== 'FREE';

  useEffect(() => {
    if (!returning && !paid) return;
    let stopped = false;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      if (tries === 0) { try { await api.syncBilling(); } catch { /* the webhook may still bring it */ } }
      const fresh = await qc.fetchQuery({ queryKey: ['me'], queryFn: api.me, staleTime: 0 }).catch(() => null);
      if (stopped) return;
      if (!returning) return;
      if (fresh?.user?.plan && fresh.user.plan.id !== 'FREE') {
        setPhase('confirmed');
        qc.invalidateQueries({ queryKey: ['strategies'] });
        qc.invalidateQueries({ queryKey: ['live-strategies'] });
        return;
      }
      if (++tries >= POLL_TRIES) { setPhase('slow'); return; }
      timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, 0);
    return () => { stopped = true; clearTimeout(timer); };
    /* Once per visit: `paid` turning true as a result must not start it again. */
  }, [returning, qc]);

  async function go(open: () => Promise<{ url: string }>, failed: string) {
    setBusy(true); setError(null);
    try {
      const { url } = await open();
      window.location.assign(url);
    } catch (e) {
      setError({ title: failed, body: (e as Error).message });
      setBusy(false);
    }
  }

  const compName = (code: string) => catalogue.data?.competitions.find((c) => c.code === code)?.name ?? code;
  const offers = plans.data?.plans ?? [];
  const monthly = offers.find((o) => o.id === 'MONTHLY');
  const saving = (o: PlanOffer) => o.interval === 'year' && monthly && monthly.price > 0
    ? Math.round((1 - o.price / (12 * monthly.price)) * 100) : 0;
  const canBuy = !!plans.data?.available && !!user && !user.demo;
  /* With nothing to pay for, the free card is the only one. */
  const freeAll = plans.data?.freeCompetitions === null;
  const free = (plans.data?.freeCompetitions ?? []).map(compName).join(', ');

  function action(id: PlanId) {
    if (plan?.id === id) return <button type="button" className="btn btn-block plan-action" disabled><CheckIcon />{P.current}</button>;
    if (id === 'FREE' || !canBuy) return null;
    if (paid) {
      return <button type="button" className="btn btn-block plan-action" disabled={busy} onClick={() => go(api.portal, P.portalFailed)}>{P.manage}</button>;
    }
    return (
      <button type="button" className="btn btn-primary btn-block plan-action" disabled={busy}
        onClick={() => go(() => api.checkout(id as PlanOffer['id']), P.checkoutFailed)}>{P.choose}</button>
    );
  }

  return (
    <>
      <header className="hero">
        <div className="hero-row">
          <Brand />
          {catalogue.data?.dataset?.synthetic && <SyntheticBadge />}
          <div className="hero-actions">
            <LanguagePicker />
          </div>
        </div>
      </header>
      <main className="main plans-page">
        <div><Link to="/" className="btn btn-sm">{P.back}</Link></div>
        <div className="plans-intro">
          <h1>{P.title}</h1>
          <p>{freeAll ? P.allFree : P.intro}</p>
        </div>

        {phase === 'waiting' && <Note info>{P.waiting}</Note>}
        {phase === 'confirmed' && <Note info>{P.confirmed}</Note>}
        {phase === 'slow' && <Note>{P.slow}</Note>}
        {plan?.status === 'past_due' && <Note>{P.pastDue}</Note>}
        {plan?.status === 'cancelled' && plan.endsAt && <Note info>{P.cancelled(dateLocal(plan.endsAt))}</Note>}
        {paid && plan?.status !== 'cancelled' && plan?.renewsAt && phase !== 'waiting' && <Note info>{P.renewsOn(dateLocal(plan.renewsAt))}</Note>}
        {user?.demo && !freeAll && <Note>{P.demo}</Note>}
        {plans.data && !plans.data.available && !freeAll && <Note>{P.unavailable}</Note>}
        {error && <Note><strong>{error.title}.</strong> {error.body}</Note>}

        {plans.isPending ? <p className="muted">{P.loading}</p> : plans.isError ? <Note>{t.common.genericError}</Note> : (
          <div className="plans">
            <section className={'card plan-card' + (plan?.id === 'FREE' ? ' current' : '')}>
              <h2>{P.free}</h2>
              <div className="plan-price">{money0(0)}</div>
              <ul><li>{freeAll ? P.everyCompetition : P.covers(free)}</li><li>{P.allModes}</li></ul>
              {action('FREE')}
            </section>
            {!freeAll && offers.map((o) => (
              <section key={o.id} className={'card plan-card' + (plan?.id === o.id ? ' current' : '')}>
                <h2>{o.id === 'YEARLY' ? P.yearly : P.monthly}</h2>
                <div className="plan-price">{money0(o.price)}<small>{o.interval === 'year' ? P.perYear : P.perMonth}</small></div>
                {saving(o) > 0 && <div className="plan-save">{P.saving(saving(o))}</div>}
                <ul><li>{P.everyCompetition}</li><li>{P.allModes}</li></ul>
                {action(o.id)}
              </section>
            ))}
          </div>
        )}

        {!freeAll && (
          <div className="plans-foot">
            <p>{P.honest}</p>
            <p>{P.taxNote}</p>
          </div>
        )}
      </main>
    </>
  );
}

function Note({ info, children }: { info?: boolean; children: ReactNode }) {
  return <div className={'notice' + (info ? ' info' : '')}><span className="ic">{info ? 'i' : '!'}</span><div>{children}</div></div>;
}
