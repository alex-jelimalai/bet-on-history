import { useSyncExternalStore } from 'react';
import { de } from './de';
import { en, type Messages } from './en';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';
import { pt } from './pt';
import { ro } from './ro';
import { ru } from './ru';

export type { Messages } from './en';

/* English is the default whatever the browser asks for; a choice made in the
   picker is kept per browser, like the theme. `tag` is the BCP 47 tag sent as
   Accept-Language and set on <html lang>. */
export const LANGS = [
  { id: 'en', tag: 'en-AU', messages: en },
  { id: 'ro', tag: 'ro-RO', messages: ro },
  { id: 'ru', tag: 'ru-RU', messages: ru },
  { id: 'fr', tag: 'fr-FR', messages: fr },
  { id: 'it', tag: 'it-IT', messages: it },
  { id: 'es', tag: 'es-ES', messages: es },
  { id: 'pt', tag: 'pt-PT', messages: pt },
  { id: 'de', tag: 'de-DE', messages: de }
] as const satisfies readonly { id: string; tag: string; messages: Messages }[];

export type Lang = (typeof LANGS)[number]['id'];

const KEY = 'boh-sim-lang';
const find = (id: string | null) => LANGS.find((l) => l.id === id);

function saved(): Lang {
  try { return find(localStorage.getItem(KEY))?.id ?? 'en'; } catch { return 'en'; }
}

let current: Lang = saved();
const listeners = new Set<() => void>();

export const lang = (): Lang => current;
export const langTag = (): string => find(current)?.tag ?? 'en-AU';
/* For code outside React (formatters, sentence builders, the API client).
   Components read through useT() so they re-render on a change. */
export const msgs = (): Messages => find(current)?.messages ?? en;

function apply(): void {
  if (typeof document !== 'undefined') document.documentElement.lang = langTag();
}
apply();

export function setLang(l: Lang): void {
  if (l === current) return;
  current = l;
  try { localStorage.setItem(KEY, l); } catch { /* storage may be blocked */ }
  apply();
  listeners.forEach((f) => f());
}

function subscribe(f: () => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, lang, lang);
}

export function useT(): Messages {
  useLang();
  return msgs();
}
