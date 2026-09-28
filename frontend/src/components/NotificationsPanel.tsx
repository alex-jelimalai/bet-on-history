import { useEffect, useRef } from 'react';
import type { Note } from '../features/live/useLive';
import { ago } from '../lib/format';
import { XIcon } from './Icons';

interface Props {
  notes: Note[];
  clock: number;
  onClose: () => void;
  onReadAll: () => void;
  onOpen: (n: Note) => void;
}

export function NotificationsPanel({ notes, clock, onClose, onReadAll, onOpen }: Props) {
  const ref = useRef<HTMLElement>(null);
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
    <aside className="notif-panel" aria-label="Notifications" ref={ref}>
      <div className="np-head">
        <strong>Notifications</strong>
        {notes.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={onReadAll}>Mark all read</button>}
        <button type="button" className="icon-sm" aria-label="Close notifications" onClick={onClose}><XIcon /></button>
      </div>
      {notes.length ? notes.slice(0, 40).map((n) => (
        <button key={n.id} type="button" className={'np-item' + (n.read ? '' : ' unread')} onClick={() => onOpen(n)}>
          <span className="dot"></span>
          <div><strong>{n.title}</strong><span>{n.body}</span><small>{n.sub + ', ' + ago(clock - n.ts)}</small></div>
        </button>
      )) : <div className="empty-note">No alerts yet. Take a strategy live and they will show up here.</div>}
    </aside>
  );
}
