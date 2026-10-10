import { useEffect, useRef } from 'react';
import { alertText, type Note } from '../features/live/useLive';
import { useReference } from './Reference';
import { ago } from '../lib/format';
import { XIcon } from './Icons';
import { useT } from '../i18n';

interface Props {
  notes: Note[];
  clock: number;
  onClose: () => void;
  onReadAll: () => void;
  onOpen: (n: Note) => void;
}

export function NotificationsPanel({ notes, clock, onClose, onReadAll, onOpen }: Props) {
  const ref = useRef<HTMLElement>(null);
  const t = useT();
  const { meta } = useReference();
  useEffect(() => {
    const close = (ev: MouseEvent) => {
      const t = ev.target as Element;
      if (ref.current && !ref.current.contains(t) && !(t.closest && t.closest('[data-bell]'))) onClose();
    };
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') onClose(); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', esc); };
  }, [onClose]);
  return (
    <aside className="notif-panel" aria-label={t.header.notifications} ref={ref}>
      <div className="np-head">
        <strong>{t.header.notifications}</strong>
        {notes.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={onReadAll}>{t.live.markAllRead}</button>}
        <button type="button" className="icon-sm" aria-label={t.live.closeNotifications} onClick={onClose}><XIcon /></button>
      </div>
      {notes.length ? notes.slice(0, 40).map((n) => {
        const a = alertText(meta, n.sig, n.missed, n.strat);
        return (
          <button key={n.id} type="button" className={'np-item' + (n.read ? '' : ' unread')} onClick={() => onOpen(n)}>
            <span className="dot"></span>
            <div><strong>{a.title}</strong><span>{a.body}</span><small>{a.sub + ', ' + ago(clock - n.ts)}</small></div>
          </button>
        );
      }) : <div className="empty-note">{t.live.noAlerts}</div>}
    </aside>
  );
}
