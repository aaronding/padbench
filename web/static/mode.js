// Puts the saved mode and skin on <html> before the first paint, so the page never shows the
// wrong one for a moment (docs/plan.md, Mode and skins). app.html loads it from <head>, as a file
// of its own, so the security policy needs no hash for it. It must stay in step with
// src/lib/styles/mode.ts, which saves the choices: with nothing saved, the mode is Auto, and the
// page follows the system, in the Default skin.
try {
  const mode = localStorage.getItem('padbench.mode');
  if (mode === 'light' || mode === 'dark') document.documentElement.dataset.mode = mode;
  if (localStorage.getItem('padbench.skin') === 'contrast') {
    document.documentElement.dataset.skin = 'contrast';
  }
} catch {
  // Storage can be blocked; the page then follows the system.
}
