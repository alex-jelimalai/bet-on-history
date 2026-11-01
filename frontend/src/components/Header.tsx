import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { User } from '../api/types';
import { dateLocal, personInitials } from '../lib/format';
import { toggleTheme } from '../lib/theme';
import { useT } from '../i18n';
import { LanguagePicker } from './LanguagePicker';
import { BellIcon, BrandMark, MoonIcon } from './Icons';

export function SyntheticBadge() {
  const t = useT();
  return (
    <span className="badge" title={t.common.syntheticTitle}>
      <span className="badge-dot" aria-hidden="true"></span>{t.common.synthetic}
    </span>
  );
}

export function Brand() {
  const t = useT();
  return (
    <div className="brand">
      <BrandMark />
      <div><strong>{t.common.brand}</strong><span>{t.common.brandSub}</span></div>
    </div>
  );
}

interface HeaderProps {
  synthetic: boolean;
  user: User | null;
  unread: number;
  pulse: number;
  bellOpen: boolean;
  onBell: () => void;
  onSignOut: () => void;
  onPlans: () => void;
  compName: (code: string) => string;
  teamName: (code: string) => string;
  children?: ReactNode;
}

export function Header(props: HeaderProps) {
  const { user } = props;
  const t = useT();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const hero = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (ev: MouseEvent) => { if (menu.current && !menu.current.contains(ev.target as Node)) setOpen(false); };
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setOpen(false); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  /* The header sticks to the top, so the columns that stick beside the page
     need its height. It changes with the width, the language and the badge. */
  useEffect(() => {
    const el = hero.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty('--hero-h', el.offsetHeight + 'px'));
    ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty('--hero-h'); };
  }, []);

  /* Restart the pulse animation whenever a fresh alert arrives. */
  useEffect(() => {
    const el = count.current;
    if (!el || !props.pulse) return;
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
  }, [props.pulse]);

  const name = user ? user.name : t.header.guest;
  const words = name.trim().split(/\s+/);
  const fav = user && (user.favTeam || user.favCompetition)
    ? t.header.opensOn((user.favTeam ? props.teamName(user.favTeam) : props.compName(user.favCompetition as string)) +
      (user.favTeam && user.favCompetition ? ', ' + props.compName(user.favCompetition) : ''))
    : '';

  return (
    <header className="hero" ref={hero}>
      <div className="hero-row">
        <Brand />
        {props.synthetic && <SyntheticBadge />}
        <div className="hero-actions">
          <button className="icon-btn" type="button" aria-label={t.header.notifications} aria-haspopup="true" aria-expanded={props.bellOpen}
            onClick={(e) => { e.stopPropagation(); props.onBell(); }} data-bell>
            <BellIcon size={20} />
            <span className="bell-count" ref={count} hidden={!props.unread}>{props.unread > 9 ? '9+' : String(props.unread)}</span>
          </button>
          <div className="user-menu" ref={menu}>
            <button className="user-btn" type="button" aria-haspopup="true" aria-expanded={open} aria-label={t.header.account}
              onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
              <span className="user-avatar" aria-hidden="true">{personInitials(name)}</span><span className="user-name">{user ? words[0] : t.header.guest}</span>
            </button>
            <div className="user-panel" hidden={!open}>
              {user && (
                <>
                  <div className="who"><strong>{user.name}</strong><span>{user.email}</span></div>
                  {fav && <div className="fav">{fav}</div>}
                  {user.demo && <p className="note">{t.header.demoNote}</p>}
                  <PlanRow user={user} onPlans={() => { setOpen(false); props.onPlans(); }} />
                  <button type="button" className="btn btn-block" onClick={props.onSignOut}>{t.common.signOut}</button>
                </>
              )}
            </div>
          </div>
          <LanguagePicker />
          <button className="icon-btn" type="button" aria-label={t.common.toggleDark} onClick={toggleTheme}><MoonIcon /></button>
        </div>
      </div>
      {props.children}
    </header>
  );
}

/* The plan, when it renews or ends, and the way to the plans page. */
function PlanRow({ user, onPlans }: { user: User; onPlans: () => void }) {
  const t = useT();
  const plan = user.plan;
  if (!plan) return null;
  const label = plan.id === 'YEARLY' ? t.header.planYearly : plan.id === 'MONTHLY' ? t.header.planMonthly : t.header.planFree;
  const when = plan.status === 'cancelled' && plan.endsAt ? t.header.ends(dateLocal(plan.endsAt))
    : plan.renewsAt ? t.header.renews(dateLocal(plan.renewsAt)) : '';
  return (
    <div className="plan-row">
      <div><strong>{label}</strong>{when && <span>{when}</span>}</div>
      {plan.id === 'FREE' && !user.demo && plan.competitions !== null
        ? <button type="button" className="btn btn-sm btn-primary" onClick={onPlans}>{t.header.upgrade}</button>
        : <button type="button" className="btn btn-sm" onClick={onPlans}>{t.header.plans}</button>}
    </div>
  );
}
