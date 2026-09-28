/* Applies a saved theme before first paint so dark mode never flashes light.
   A separate file rather than inline, so a strict Content-Security-Policy
   (script-src 'self') still allows it. */
try {
  var t = localStorage.getItem('boh-sim-theme');
  if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);
} catch (e) { /* storage may be blocked */ }
