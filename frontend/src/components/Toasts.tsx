import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { BellIcon, CheckIcon } from './Icons';
import { useT } from '../i18n';

export interface ToastInput { title: string; body: string; sig?: string }
interface ToastItem extends ToastInput { id: number }

const Ctx = createContext<{ toast: (t: ToastInput) => void }>({ toast: () => undefined });

export function useToast() { return useContext(Ctx).toast; }

export function ToastProvider({ children, onViewSignal }: { children: ReactNode; onViewSignal?: (id: string) => void }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const t = useT();
  const remove = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const toast = useCallback((t: ToastInput) => {
    const id = ++seq.current;
    setItems((list) => list.concat({ ...t, id }).slice(-4));
    setTimeout(() => remove(id), t.sig ? 9000 : 5000);
  }, [remove]);
  return (
    <Ctx.Provider value={{ toast }}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((it) => (
          <div className="toast" key={it.id}>
            <span className="ic">{it.sig ? <BellIcon /> : <CheckIcon />}</span>
            <div>
              <strong>{it.title}</strong><span>{it.body}</span>
              {it.sig && onViewSignal && (
                <button type="button" className="go" onClick={() => { remove(it.id); onViewSignal(it.sig as string); }}>{t.live.viewAlert}</button>
              )}
            </div>
            <button type="button" aria-label={t.common.dismiss} onClick={() => remove(it.id)}>&times;</button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
