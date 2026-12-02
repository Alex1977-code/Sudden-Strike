// Ton anhalten, wenn das Spiel nicht mehr sichtbar ist (App geschlossen/minimiert, Tab gewechselt,
// Artifact-Fenster in der Claude-App zugeklappt, Handy gesperrt) – und wieder fortsetzen, wenn es zurückkommt.
// Musik und Geräusche hängen am selben AudioContext (audio.ctx), daher genügt suspend()/resume() auf ihm.
//
// Erkennung:
//  - visibilitychange / pagehide / freeze (Browser, Handy)
//  - IntersectionObserver: Seite liegt in einem iframe, das ausgeblendet wurde (display:none / nicht im Bild)
//  - Bildwiederhol-Wächter: Läuft requestAnimationFrame länger als ~3 s nicht, ist die Seite nicht mehr zu
//    sehen (z. B. ausgeblendetes iframe in einer App, die kein visibilitychange meldet).

export function installAudioLifecycle(audio, opts = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  const STALL_MS = opts.stallMs ?? 3000;
  let lastFrame = performance.now(), hiddenByUs = false, gone = false, offscreen = false;

  const ctx = () => audio && audio.ctx && !audio.manual ? audio.ctx : null;
  const isAway = () => gone || offscreen || document.hidden || (performance.now() - lastFrame > STALL_MS);

  function pause() {
    const c = ctx(); if (!c || c.state !== 'running') return;
    hiddenByUs = true;
    try { c.suspend(); } catch (e) { /* */ }
  }
  function maybeResume() {
    if (!hiddenByUs || isAway()) return;
    const c = ctx(); hiddenByUs = false;
    if (c && c.state === 'suspended') { try { c.resume(); } catch (e) { /* */ } }
  }
  function check() { if (isAway()) pause(); else maybeResume(); }

  const raf = () => { lastFrame = performance.now(); if (hiddenByUs) maybeResume(); requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
  const timer = setInterval(check, 500);

  let io = null;
  if (typeof IntersectionObserver === 'function' && window.top !== window) {
    io = new IntersectionObserver((ents) => {
      const e = ents[ents.length - 1]; offscreen = !e.isIntersecting;
      if (!offscreen) lastFrame = performance.now();
      check();
    });
    io.observe(document.documentElement);
  }

  const onVis = () => { if (document.hidden) pause(); else { lastFrame = performance.now(); maybeResume(); } };
  const onHide = () => { gone = true; pause(); };
  const onShow = () => { gone = false; lastFrame = performance.now(); maybeResume(); };
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('pagehide', onHide);
  window.addEventListener('pageshow', onShow);
  document.addEventListener('freeze', onHide);
  document.addEventListener('resume', onShow);

  // Ein Klick/Tipp darf den Ton nur wecken, wenn die Seite wirklich sichtbar ist (audio.init() ruft resume()).
  return () => {
    clearInterval(timer); if (io) io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('pagehide', onHide);
    window.removeEventListener('pageshow', onShow);
    document.removeEventListener('freeze', onHide);
    document.removeEventListener('resume', onShow);
  };
}
