/* Number and date formatting, ported from the mockup so every figure reads
   the same. Money signs always ride in the text; colour is never the only cue. */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function num(x: number, dp: number): string {
  return x.toLocaleString('en-AU', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}
export const money = (x: number) => (x < 0 ? '-$' : '$') + num(Math.abs(x), 2);
export const money0 = (x: number) => (x < 0 ? '-$' : '$') + num(Math.abs(Math.round(x)), 0);
export const signed = (x: number) => (x > 0 ? '+' : x < 0 ? '-' : '') + '$' + num(Math.abs(x), 2);
export const pct = (x: number) => (x > 0 ? '+' : x < 0 ? '-' : '') + num(Math.abs(x * 100), 1) + '%';
export const pct0 = (x: number) => num(x * 100, 0) + '%';
export const odds = (x: number) => x.toFixed(2);
export const pad2 = (n: number) => (n < 10 ? '0' : '') + n;
export const plClass = (x: number) => (x > 0 ? 'gain' : x < 0 ? 'loss' : '');
export const plural = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many);

const ts = (t: string | number) => (typeof t === 'number' ? t : Date.parse(t));

/* Historical fixtures read as the match date in UTC, as the mockup did; live
   games read in the viewer's own time. */
export function dateUTC(t: string | number): string {
  const d = new Date(ts(t));
  return pad2(d.getUTCDate()) + '/' + pad2(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
}
export const dayUTC = (t: string | number) => WEEKDAYS[new Date(ts(t)).getUTCDay()] + ' ' + dateUTC(t);
export function dateLocal(t: string | number): string {
  const d = new Date(ts(t));
  return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
}
export const dayLocal = (t: string | number) => WEEKDAYS[new Date(ts(t)).getDay()] + ' ' + dateLocal(t);
export function shortDay(t: string | number): string {
  const d = new Date(ts(t));
  return WEEKDAYS[d.getDay()] + ' ' + pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1);
}
export function timeLocal(t: string | number): string {
  const d = new Date(ts(t));
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

export function countdown(ms: number): string {
  if (ms <= 0) return 'now';
  const m = Math.round(ms / 60000);
  if (m < 60) return 'in ' + m + 'm';
  const h = Math.floor(m / 60);
  if (h < 24) return 'in ' + h + 'h ' + pad2(m % 60) + 'm';
  return 'in ' + Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
}
export function ago(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h ago';
  return Math.floor(h / 24) + 'd ago';
}

export function initials(team: string): string {
  const words = team.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase();
}
export function personInitials(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
}
export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
