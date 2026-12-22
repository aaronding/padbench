// Puts the saved mode and skin on <html> before the first paint, so the page never shows the
// wrong one for a moment, and again whenever another of padbench's pages changes them, so the
// app's two windows, and the website's tabs, always match (docs/plan.md, Mode and skins). Inside
// the app it marks <html> with data-app as well, so a page laid out as the app is, as Help's are,
// is laid out so from its first paint rather than the website's way until its scripts run; on
// Windows with data-windows, where padbench draws the scroll bars in its own look, while every
// other system keeps its own (docs/plan.md, Styling); and in a phone's browser with data-phone,
// which gives the tester the phone's layouts from its first paint, where a tablet and a computer,
// the app included, keep the screen's at every width (docs/plan.md, Layout). app.html loads it
// from <head>, as a file of its own, so the security policy needs no hash for it. It must stay in
// step with src/lib/styles/mode.ts, which saves the choices: with nothing saved, the mode is Auto,
// and the page follows the system, in the Default skin.
{
  const root = document.documentElement;
  // Tauri's own script runs before any of the page's, so the app is known here.
  if ('__TAURI_INTERNALS__' in window) root.dataset.app = '';
  if (navigator.platform.startsWith('Win')) root.dataset.windows = '';
  // An iPhone's browser names it, and an Android phone's says Mobile, which a tablet's leaves out;
  // an iPad's presents itself as a Mac's.
  if (/iPhone|iPod|Android.*Mobile/.test(navigator.userAgent)) root.dataset.phone = '';
  const show = () => {
    try {
      const mode = localStorage.getItem('padbench.mode');
      if (mode === 'light' || mode === 'dark') root.dataset.mode = mode;
      else delete root.dataset.mode;
      // High contrast has been removed; clear any previously saved choice so existing users return
      // to the default skin automatically.
      delete root.dataset.skin;
      localStorage.removeItem('padbench.skin');
    } catch {
      // Storage can be blocked; the page then follows the system.
    }
  };
  show();
  // Fired only by another page's change; a key of null is storage cleared.
  addEventListener('storage', (event) => {
    if (event.key === null || event.key === 'padbench.mode') {
      show();
    }
  });
}
