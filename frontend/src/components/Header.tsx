import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { User } from '../api/types';
import { personInitials } from '../lib/format';
import { toggleTheme } from '../lib/theme';
import { BellIcon, BrandMark, MoonIcon } from './Icons';

export function SyntheticBadge() {
  return (
    <span className="badge" title="Every fixture, score and price here is generated from a fixed seed. Club names are real only so the screens read naturally.">
      <span className="badge-dot" aria-hidden="true"></span>Synthetic data
    </span>
  );
}

export function Brand() {
  return (
    <div className="brand">
      <BrandMark />
      <div><strong>Bet on History</strong><span>Simulator</span></div>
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
  compName: (code: string) => string;
  teamName: (code: string) => string;
  children?: ReactNode;
}

export function Header(props: HeaderProps) {
  const { user } = props;
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (ev: MouseEvent) => { if (menu.current && !menu.current.contains(ev.target as Node)) setOpen(false); };
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setOpen(false); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  /* Restart the pulse animation whenever a fresh alert arrives. */
  useEffect(() => {
    const el = count.current;
    if (!el || !props.pulse) return;
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
  }, [props.pulse]);

  const name = user ? user.name : 'Guest';
  const words = name.trim().split(/\s+/);
  const fav = user && (user.favTeam || user.favCompetition)
    ? 'Opens on ' + (user.favTeam ? props.teamName(user.favTeam) : props.compName(user.favCompetition as string)) +
      (user.favTeam && user.favCompetition ? ', ' + props.compName(user.favCompetition) : '')
    : '';

  return (
    <header className="hero">
      <div className="hero-row">
        <Brand />
        {props.synthetic && <SyntheticBadge />}
        <div className="hero-actions">
          <button className="icon-btn" type="button" aria-label="Notifications" aria-haspopup="true" aria-expanded={props.bellOpen}
            onClick={(e) => { e.stopPropagation(); props.onBell(); }} data-bell>
            <BellIcon size={20} />
            <span className="bell-count" ref={count} hidden={!props.unread}>{props.unread > 9 ? '9+' : String(props.unread)}</span>
          </button>
          <div className="user-menu" ref={menu}>
            <button className="user-btn" type="button" aria-haspopup="true" aria-expanded={open} aria-label="Account"
              onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
              <span className="user-avatar" aria-hidden="true">{personInitials(name)}</span><span className="user-name">{user ? words[0] : 'Guest'}</span>
            </button>
            <div className="user-panel" hidden={!open}>
              {user && (
                <>
                  <div className="who"><strong>{user.name}</strong><span>{user.email}</span></div>
                  {fav && <div className="fav">{fav}</div>}
                  {user.demo && <p className="note">You are using the shared demo account. Create your own to set a favourite club.</p>}
                  <button type="button" className="btn btn-block" onClick={props.onSignOut}>Sign out</button>
                </>
              )}
            </div>
          </div>
          <button className="icon-btn" type="button" aria-label="Toggle dark mode" onClick={toggleTheme}><MoonIcon /></button>
        </div>
      </div>
      {props.children}
    </header>
  );
}
