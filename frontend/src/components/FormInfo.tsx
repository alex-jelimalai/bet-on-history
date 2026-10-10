import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { FormGame } from '../api/types';
import { useT } from '../i18n';
import { CompTag, useReference } from './Reference';
import { InfoIcon } from './Icons';

export interface SidesForm { home: FormGame[]; away: FormGame[] }

export function FormPills({ games }: { games: FormGame[] }) {
  const { compName } = useReference();
  const t = useT();
  const R = t.form.result;
  const pills = [];
  for (let i = 0; i < 5; i++) {
    const o = games[i];
    pills.push(o
      ? <span key={i} className={'fp ' + o.result} title={R[o.result] + ' ' + o.goalsFor + '-' + o.goalsAgainst + ' ' + t.form.vs(o.opponent) + ', ' + compName(o.competition)}>{R[o.result]}</span>
      : <span key={i} className="fp none" title={t.form.noEarlier}></span>);
  }
  return <span className="pills" aria-label={t.form.lastFive}>{pills}</span>;
}

/* Both sides' last five behind an info icon. It opens on hover and on
   keyboard focus, and on tap where there is no hover. The form is fetched
   only when first opened, since a ledger can run to hundreds of rows. The
   panel is portalled and fixed so a scrolling table cannot clip it. */
export function FormInfo({ home, away, queryKey, load, date }: {
  home: string; away: string; queryKey: readonly unknown[]; load: () => Promise<SidesForm>; date: (t: string) => string;
}) {
  const t = useT();
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const q = useQuery({ queryKey, queryFn: load, enabled: open, staleTime: Infinity, retry: 0, placeholderData: keepPreviousData });

  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const place = () => {
      const b = btn.current?.getBoundingClientRect(), el = tip.current;
      if (!b || !el) return;
      const gap = 6, edge = 8, w = el.offsetWidth, h = el.offsetHeight;
      const left = Math.max(edge, Math.min(b.left + b.width / 2 - w / 2, window.innerWidth - w - edge));
      const above = b.top - gap - h;
      const top = b.bottom + gap + h > window.innerHeight - edge && above >= edge ? above : b.bottom + gap;
      setPos({ top, left });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, q.data, q.isError]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const away = (e: Event) => { if (!btn.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', away);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', away);
    };
  }, [open]);

  const hover = (on: boolean) => (e: PointerEvent) => { if (e.pointerType === 'mouse') setOpen(on); };
  const label = t.form.info(home, away);

  return (
    <>
      <button type="button" ref={btn} className="form-info" aria-label={label} aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onPointerEnter={hover(true)} onPointerLeave={hover(false)}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen(true)}>
        <InfoIcon />
      </button>
      {open && createPortal(
        <div ref={tip} id={id} role="tooltip" className="form-tip"
          style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: 'hidden' }}>
          {q.isError ? <p className="muted">{t.form.failed}</p>
            : !q.data ? <p className="muted">{t.form.loading}</p>
            : <>
              <Side name={home} games={q.data.home} date={date} />
              <Side name={away} games={q.data.away} date={date} />
              <div className="form-tip-note">{t.form.lastFive}</div>
            </>}
        </div>,
        document.body
      )}
    </>
  );
}

function Side({ name, games, date }: { name: string; games: FormGame[]; date: (t: string) => string }) {
  const t = useT();
  const R = t.form.result;
  return (
    <div className="form-tip-side">
      <div className="form-head"><strong>{name}</strong><span className="spacer"></span><FormPills games={games} /></div>
      {games.length ? (
        <div className="form-list">
          {games.map((o) => (
            <div className="fl dated" key={o.fixtureId}>
              <span className="dt">{date(o.kickoff)}</span>
              <span className={'fp ' + o.result}>{R[o.result]}</span>
              <span className="ha">{o.neutral ? t.form.neutral : o.home ? t.form.home : t.form.away}</span>
              <CompTag code={o.competition} />
              <span className="opp">{t.form.vs(o.opponent)}</span>
              <span className="sc">{o.goalsFor + '-' + o.goalsAgainst}</span>
            </div>
          ))}
        </div>
      ) : <div className="muted" style={{ fontSize: 12.5 }}>{t.form.noGames}</div>}
    </div>
  );
}
