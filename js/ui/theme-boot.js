/* Runs in <head> before the first paint (a classic script, because the page's CSP allows no inline script):
   applies the owner's light/dark choice from Settings (localStorage cf-theme) so the page never flashes the wrong theme.
   "system" (or nothing saved) leaves it to prefers-color-scheme in tokens.css. */
(function () {
  var d = document.documentElement, t = null;
  try { t = localStorage.getItem('cf-theme'); } catch (e) { /* private mode */ }
  if (t === 'light' || t === 'dark') d.setAttribute('data-theme', t);
  d.classList.add('js');
})();
