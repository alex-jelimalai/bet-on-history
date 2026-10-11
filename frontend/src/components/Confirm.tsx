import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { XIcon } from './Icons';
import { useT } from '../i18n';

/* `tone` is 'danger' (the default) for removing something, 'primary' for
   going somewhere, such as the plans page. */
export interface ConfirmInput { title: string; body: string; action: string; tone?: 'danger' | 'primary' }
type Ask = (c: ConfirmInput) => Promise<boolean>;

const Ctx = createContext<Ask>(async () => true);

/* Resolves true only when the person presses the action button. Escape, the
   backdrop, the close button and Cancel all resolve false. */
export function useConfirm() { return useContext(Ctx); }

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<ConfirmInput | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const ask = useCallback<Ask>((c) => new Promise((resolve) => {
    resolver.current?.(false);
    resolver.current = resolve;
    setOpen(c);
  }), []);
  const settle = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpen(null);
  }, []);
  return (
    <Ctx.Provider value={ask}>
      {children}
      {open && <ConfirmDialog c={open} onSettle={settle} />}
    </Ctx.Provider>
  );
}

function ConfirmDialog({ c, onSettle }: { c: ConfirmInput; onSettle: (ok: boolean) => void }) {
  const t = useT();
  useEffect(() => {
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') onSettle(false); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onSettle]);
  return (
    <div className="modal-root" onClick={(e) => { if (e.target === e.currentTarget) onSettle(false); }}>
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body" style={{ width: 'min(440px, 100%)' }}>
        <div className="modal-head">
          <div>
            <h2 id="confirm-title">{c.title}</h2>
            <p id="confirm-body">{c.body}</p>
          </div>
          <button type="button" className="icon-sm" aria-label={t.common.close} onClick={() => onSettle(false)}><XIcon /></button>
        </div>
        <div className="modal-foot">
          {/* Focus starts on Cancel so a stray Enter keeps the item. */}
          <button type="button" className="btn" onClick={() => onSettle(false)} autoFocus>{t.common.cancel}</button>
          <button type="button" className={'btn ' + (c.tone === 'primary' ? 'btn-primary' : 'btn-danger')} onClick={() => onSettle(true)}>{c.action}</button>
        </div>
      </div>
    </div>
  );
}
