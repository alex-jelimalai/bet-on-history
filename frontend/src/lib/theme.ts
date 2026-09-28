const KEY = 'boh-sim-theme';

export function toggleTheme(): void {
  const root = document.documentElement;
  const cur = root.getAttribute('data-theme');
  const dark = cur ? cur === 'dark' : !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  root.setAttribute('data-theme', dark ? 'light' : 'dark');
  try { localStorage.setItem(KEY, dark ? 'light' : 'dark'); } catch { /* storage may be blocked */ }
  window.dispatchEvent(new CustomEvent('boh:theme'));
}
