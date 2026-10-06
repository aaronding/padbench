// Puts the saved mode and skin on <html> before the first paint, so the page never shows the
// wrong one for a moment, and again whenever another of padbench's pages changes them, so the
// app's two windows, and the website's tabs, always match (docs/plan.md, Mode and skins). Inside
// the app it marks <html> with data-app as well, so a page laid out as the app is, as Help's are,
// is laid out so from its first paint rather than the website's way until its scripts run; and on
// Windows with data-windows, where padbench draws the scroll bars in its own look, while every
// other system keeps its own (docs/plan.md, Styling). app.html loads it from <head>, as a file of
// its own, so the security policy needs no hash for it. It must stay in step with
// src/lib/styles/mode.ts, which saves the choices: with nothing saved, the mode is Auto, and the
// page follows the system, in the Default skin.
{
  const root = document.documentElement;
  // Tauri's own script runs before any of the page's, so the app is known here.
  if ('__TAURI_INTERNALS__' in window) root.dataset.app = '';
  if (navigator.platform.startsWith('Win')) root.dataset.windows = '';
  const show = () => {
    try {
      const mode = localStorage.getItem('padbench.mode');
      if (mode === 'light' || mode === 'dark') root.dataset.mode = mode;
      else delete root.dataset.mode;
      if (localStorage.getItem('padbench.skin') === 'contrast') root.dataset.skin = 'contrast';
      else delete root.dataset.skin;
    } catch {
      // Storage can be blocked; the page then follows the system.
    }
  };
  show();
  // Fired only by another page's change; a key of null is storage cleared.
  addEventListener('storage', (event) => {
    if (event.key === null || event.key === 'padbench.mode' || event.key === 'padbench.skin') {
      show();
    }
  });
}
