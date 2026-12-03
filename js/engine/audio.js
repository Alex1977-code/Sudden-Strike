// =====================================================================================
// Sudden Strike – prozedurales Sound-System (WebAudio, KEINE externen Dateien)
// -------------------------------------------------------------------------------------
// V6-D: Klangerzeugung neu („wuchtiger, realistischer“): Mündungsknall als Friedlander-Druckwelle +
// Überschall-N-Welle, Körper/Brust-Resonanz, Bodenreflexion, rollender Nachhall mit Echos (Kopien des
// eigenen Knalls), Feuerstöße als ganze Salve je Abfeuern (MG42 ~1200 Schuss/min ↔ Maxim/Browning ~500),
// Fern-Varianten (ohne Knack, dumpf, mehr Rollen), Artillerie-Pfeifen im Anflug, Erdfall nach Einschlag,
// Fahrzeug- und Gebäude-Explosionen, Querschläger / Treffer auf Panzerstahl, Kettenquietschen, Diesel-Klopfen,
// FPV-Surren, unverständliche Zurufe (Formant-Synthese, neutrale Kommandos), Windpfeifen.
// Alle Klänge werden als kleine Mono-Samples (32 kHz) vorberechnet – wenn möglich in einem Web Worker
// (Blob, Quelltext = synthKernel), sonst stückweise im Leerlauf – und über ein Mischpult mit Bussen,
// Faltungshall, Entfernungs-Tiefpass, Laufzeit-Verzögerung und Panorama abgespielt.
// Master: (Handy: Hochpass 70 Hz) -> Glue-Kompressor -> Limiter-Kompressor -> Soft-Clip (Decke -1 dBFS) -> Lautstärke.
//
// ÖFFENTLICHE API (alle Methoden sind fehlertolerant, unbekannte kinds -> sinnvoller Fallback)
//   init([ctx])                 beim ersten Nutzerklick aufrufen (optional fremder AudioContext, z. B. Offline-Test)
//   setVolume(v 0..1)           Gesamtlautstärke (nach dem Limiter)
//   listener = {x, z, zoom, yaw}  Hörer = Kameraziel; zoom = Kameradistanz; yaw (optional, rad) = Kamerarotation um Y
//   shot(kind, x, z)            Waffenschuss bzw. Feuerstoß. kinds: rifle ak k98 garand ww2_rifle sniper pistol smg ww2_smg
//                               ppsh mg pkm mg42 mg34 ww2_mg browning hmg dshk autocannon flak cannon tank75 tank88
//                               howitzer mortar rocket_salvo missile rpg bazooka atgm grenade (+ Aliase/Heuristik)
//                               Zuordnung Waffe -> kind: w.sfx || w.sound (js/eras/*/weapons.js, js/game/unitTypes.js)
//   explosion(x, z, size=1, type) Detonation; size ~0.3..4 (4 Klassen); type 'air' | 'vehicle' | 'building' | (Boden)
//   incoming(x, z, kind)        Anflug-Pfeifen (Granate/Mörser/Rakete); endet beim Einschlag-Knall. whistleLen(kind) = Dauer s
//   impact(x, z, kind)          'ricochet' (Querschläger, Geschoss an Panzerung) | 'metal' (Granate trifft Panzerstahl)
//   splash(x, z, size=1)        Wassereinschlag
//   engine(id, kind, x, z, speed)  Motor-/Antriebsschleife je Objekt-ID; jeden Frame (oder ~10x/s) aufrufen.
//                               kinds: tracked wheeled truck heli jet prop_plane fpv shahed boat jeep_ww2 tank_ww2
//                               nur die `maxEngines` (8, Handy 5) nächsten Quellen klingen. Nicht mehr aufgerufene IDs -> aus nach 0.6 s.
//   stopEngine(id) / stopAllEngines()
//   drone(x, z)                 kurzes FPV-Drohnen-Surren (Start)
//   siren()  boom()  jericho(x, z)  ui(kind)  radio(dur)  ambient()  setAmbience({...})  setWeather({rain, wind})  thunder()
//   stats()                     Diagnose (Stimmen je Kategorie, Cache, ms Sample-Erzeugung Haupt-Thread / Worker)
// =====================================================================================

export const SR = 32000;            // Samplerate der vorberechneten Puffer (wird vom Browser resampelt)

// -------------------------------------------------------------------------------------
// synthKernel: komplette Klangerzeugung, OHNE Bezug auf Modul-Variablen (wird als Quelltext in einen Worker kopiert).
// -------------------------------------------------------------------------------------
function synthKernel() {
  const SR = 32000, TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  // Zustandsvariablen-Filter (TPT, unbedingt stabil)
  class SVF {
    constructor() { this.i1 = 0; this.i2 = 0; this.lp = 0; this.bp = 0; this.hp = 0; this.set(1000, 0.7); }
    set(fc, q) { const g = Math.tan(Math.PI * Math.min(Math.max(fc, 10), SR * 0.45) / SR), k = 1 / q; this.k = k; this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
    run(x) {
      const v3 = x - this.i2, v1 = this.a1 * this.i1 + this.a2 * v3, v2 = this.i2 + this.a2 * this.i1 + this.a3 * v3;
      this.i1 = 2 * v1 - this.i1; this.i2 = 2 * v2 - this.i2; this.lp = v2; this.bp = this.k * v1; this.hp = x - this.k * v1 - v2; return v2;
    }
  }
  const fadeIn = (t, a) => 1 - Math.exp(-t / a);
  const S0 = (out, at) => { const s = Math.round(at * SR); return s < 0 ? 0 : s; };

  // ---------------------------------------------------------------- DSP-Bausteine
  // LP-gefilterter Rauschstoß mit exponentieller Hülle und Cutoff-Sweep f0 -> f1
  function blast(out, r, at, a, tau, f0, f1, o = {}) {
    const s0 = S0(out, at); if (s0 >= out.length || a <= 0) return;
    const len = Math.min(out.length - s0, ((o.len || tau * 6) * SR) | 0);
    const f = new SVF(), att = o.att || 0.0008, q = o.q || 0.7, sw = o.sweep || tau * 2.5, dk = Math.exp(-1 / (tau * SR)), ak = Math.exp(-1 / (att * SR));
    let comp = 1, env = a, ai = 1;
    for (let i = 0; i < len; i++) {
      if ((i & 15) === 0) { const fc = f0 * Math.pow(f1 / f0, Math.min(1, i / SR / sw)); f.set(fc, q); comp = Math.min(5, Math.sqrt(SR * 0.5 / Math.max(fc, 80))) * 0.5; if (env < a * 1e-4) break; }
      f.run(r() * 2 - 1); out[s0 + i] += (o.bp ? f.bp * 2 : f.lp * comp) * env * (1 - ai); env *= dk; ai *= ak;
    }
  }
  // hochpassgefilterter Kurzimpuls (Mechanik-Klick, Splitter)
  function crack(out, r, at, a, ms, hp) {
    const s0 = S0(out, at); if (s0 >= out.length) return;
    const L = ms * SR / 1000, len = Math.min(out.length - s0, (L * 6) | 0), f = new SVF(); f.set(hp, 0.7);
    for (let i = 0; i < len; i++) { f.run(r() * 2 - 1); out[s0 + i] += f.hp * a * Math.exp(-i / L); }
  }
  // Friedlander-Druckwelle p(t) = (1 - t/T)·e^(-b·t/T): steiler Anstieg, positive + negative Phase (der eigentliche „Bumm“)
  function fried(out, at, a, Tms, b, lpf) {
    const s0 = S0(out, at); if (s0 >= out.length || a <= 0) return;
    const T = Tms / 1000, len = Math.min(out.length - s0, (T * 9 * SR) | 0), f1 = new SVF(), f2 = new SVF(); f1.set(lpf, 0.6); f2.set(lpf * 1.3, 0.6);
    for (let i = 0; i < len; i++) { const u = i / SR / T; f1.run((1 - u) * Math.exp(-b * u)); out[s0 + i] += a * f2.run(f1.lp); }
  }
  // Überschall-N-Welle (Geschossknall): +a -> -a linear, dann zurück
  function nwave(out, at, a, ms) {
    const s0 = S0(out, at), L = Math.max(4, Math.round(ms * SR / 1000));
    for (let i = 0; i <= L && s0 + i < out.length; i++) out[s0 + i] += a * (1 - 2 * i / L);
    for (let i = 1; i < 6 && s0 + L + i < out.length; i++) out[s0 + L + i] += a * 0.35 * (i & 1 ? -1 : 1) * Math.exp(-i / 2);
  }
  function thump(out, at, a, f0, f1, tau) {
    const s0 = S0(out, at); if (s0 >= out.length) return; const len = Math.min(out.length - s0, (tau * 6 * SR) | 0);
    let ph = 0; const dk = Math.exp(-1 / (tau * SR)), fk = Math.exp(-1 / (tau * 0.5 * SR)); let e = a, fe = f0 - f1, ai = 1;
    for (let i = 0; i < len; i++) { ph += TAU * (f1 + fe) / SR; out[s0 + i] += Math.sin(ph) * e * (1 - ai); e *= dk; fe *= fk; ai *= 0.97; }
  }
  // Bandpass-Rauschen mit Hülle (Brust/Körper, Feuerball-Fauchen)
  function body(out, r, at, a, fc, q, tau, att = 0.002) {
    const s0 = S0(out, at); if (s0 >= out.length) return; const len = Math.min(out.length - s0, (tau * 6 * SR) | 0), f = new SVF(); f.set(fc, q);
    const dk = Math.exp(-1 / (tau * SR)), ak = Math.exp(-1 / (att * SR)); let e = a * Math.sqrt(q) * 1.4, ai = 1;
    for (let i = 0; i < len; i++) { f.run(r() * 2 - 1); out[s0 + i] += f.bp * e * (1 - ai); e *= dk; ai *= ak; }
  }
  function ring(out, at, a, f, tau) {
    const s0 = S0(out, at); if (s0 >= out.length) return; const len = Math.min(out.length - s0, (tau * 7 * SR) | 0);
    for (let i = 0; i < len; i++) { const t = i / SR; out[s0 + i] += a * Math.sin(TAU * f * t) * Math.exp(-t / tau); }
  }
  // inharmonische Eigenschwingungen (Metall): list = [[f, tau, amp], ...]
  function modes(out, r, at, a, list, att = 0.0006) {
    const s0 = S0(out, at); if (s0 >= out.length) return;
    for (const [f0, tau, am] of list) {
      const f = f0 * (0.97 + r() * 0.06), len = Math.min(out.length - s0, (tau * 6 * SR) | 0), w = TAU * f / SR, c = Math.cos(w), s = Math.sin(w), ph = r() * TAU;
      let sn = Math.sin(ph), cs = Math.cos(ph), e = a * am; const dk = Math.exp(-1 / (tau * SR)), ak = Math.exp(-1 / (att * SR)); let ai = 1;
      for (let i = 0; i < len; i++) { out[s0 + i] += sn * e * (1 - ai); const t = sn * c + cs * s; cs = cs * c - sn * s; sn = t; e *= dk; ai *= ak; }
    }
  }
  function whoosh(out, r, at, a, dur, f0, f1, q, rise) {
    const s0 = S0(out, at); if (s0 >= out.length) return; const len = Math.min(out.length - s0, (dur * SR) | 0), f = new SVF();
    for (let i = 0; i < len; i++) {
      const t = i / SR; if ((i & 7) === 0) f.set(f0 * Math.pow(f1 / f0, t / dur), q);
      f.run(r() * 2 - 1); out[s0 + i] += f.bp * a * fadeIn(t, rise) * Math.exp(-Math.max(0, t - dur * 0.55) / (dur * 0.18)) * 1.6;
    }
  }
  function chirp(out, at, a, f0, f1, dur, harm = 0.25) {
    const s0 = S0(out, at); if (s0 >= out.length) return; const len = Math.min(out.length - s0, (dur * SR) | 0); let ph = 0;
    for (let i = 0; i < len; i++) { const u = i / len, f = f0 * Math.pow(f1 / f0, u); ph += TAU * f / SR; const w = Math.sin(Math.PI * u); out[s0 + i] += a * w * w * (Math.sin(ph) + harm * Math.sin(2 * ph + 0.5)); }
  }
  function bell(out, at, f, a, tau) {
    const P = [[1, 1, 1], [2.76, 0.32, 0.45], [5.4, 0.12, 0.25]], s0 = S0(out, at); if (s0 >= out.length) return;
    const len = Math.min(out.length - s0, (tau * 6 * SR) | 0);
    for (let i = 0; i < len; i++) { const t = i / SR; let y = 0; for (const [m, pa, pt] of P) y += pa * Math.sin(TAU * f * m * t) * Math.exp(-t / (tau * pt)); out[s0 + i] += a * y * fadeIn(t, 0.0008); }
  }
  // langsame Zufalls-Modulation (Summe aus Sinus) -> „Rollen“ des Nachhalls
  function slowMod(r, depth, fmin, fmax) {
    const P = [0, 1, 2, 3].map((k) => [TAU * (fmin + r() * (fmax - fmin)) / SR, r() * TAU, [0.4, 0.28, 0.2, 0.12][k]]);
    return (i) => { let m = 0; for (const [w, p, g] of P) m += Math.sin(w * i + p) * g; return 1 + depth * 0.55 * m; };
  }
  // rollender Nachhall: gefiltertes Rauschen, angeregt von Hüllkurven-Impulsen (ev = [[t, amp], ...]), mit langsamer AM
  function roll(out, r, ev, a, tau, fc, rough, att) {
    if (a <= 0 || !ev.length) return; const n = out.length, imp = new Float32Array(n);
    for (const [t, am] of ev) { const s = Math.round(t * SR); if (s < n) imp[s] += am; }
    const f = new SVF(); f.set(fc, 0.6); const dk = Math.exp(-1 / (tau * SR)), ak = 1 - Math.exp(-1 / ((att || 0.03) * SR)), mod = slowMod(r, rough, 0.6, 5), comp = Math.min(4, Math.sqrt(SR * 0.5 / fc)) * 0.5;
    let e1 = 0, e2 = 0;
    for (let i = 0; i < n; i++) { e1 = e1 * dk + imp[i]; e2 += ak * (e1 - e2); f.run(r() * 2 - 1); if (e2 > 1e-5) out[i] += a * f.lp * comp * e2 * mod(i); }
  }
  // Bodenreflexion / Echos: verzögerte, tiefpassgefilterte Kopien einer Quelle (src) in out
  function echoes(out, src, list, fc) {
    let end = src.length, pk = 0; for (let i = 0; i < src.length; i++) { const v = Math.abs(src[i]); if (v > pk) pk = v; }
    while (end > 0 && Math.abs(src[end - 1]) < pk * 1e-4) end--; end = Math.min(src.length, end + 2000);   // nur der aktive Teil
    const f = new SVF(); f.set(fc, 0.6); const lp = new Float32Array(end);
    for (let i = 0; i < end; i++) lp[i] = f.run(src[i]);
    for (const [d, g, sm] of list) {
      const D = Math.round(d * SR), M = Math.max(1, Math.round((sm || 0) * SR));
      for (let i = 0; i + D < out.length && i < end; i++) out[i + D] += g * (M > 1 ? 0.5 * (lp[i] + (i >= M ? lp[i - M] : 0)) : lp[i]);
    }
  }
  // Körnchen (Erdfall, Trümmer, Mauerwerk): count Körner zwischen at und at+dur, Dichte nach pow
  function grains(out, r, at, dur, count, fLo, fHi, a, o = {}) {
    const f = new SVF();
    for (let k = 0; k < count; k++) {
      const u = Math.pow(r(), o.pw || 1.6), t = at + u * dur, s0 = S0(out, t); if (s0 >= out.length) continue;
      const fc = fLo * Math.pow(fHi / fLo, r()), L = ((o.ms || 8) * (0.5 + r()) * SR / 1000) | 0, amp = a * (0.25 + 0.75 * r()) * Math.exp(-u * (o.decay || 2.2));
      f.set(fc, o.q || 1.2); f.i1 = f.i2 = 0;
      for (let i = 0; i < L * 5 && s0 + i < out.length; i++) { f.run(r() * 2 - 1); out[s0 + i] += f.bp * amp * Math.exp(-i / L) * 2; }
    }
  }
  function lowpassAll(out, fc, q = 0.6) { const f = new SVF(), g = new SVF(); f.set(fc, q); g.set(fc, q); for (let i = 0; i < out.length; i++) out[i] = g.run(f.run(out[i])); }
  // DC entfernen, weich begrenzen (tanh, D = Sättigung), auf Pegel lv normieren (lv <= 0.88 = -1.1 dBFS), kurz ausblenden
  function finish(out, lv, D = 1.8, fade) {
    const a = Math.exp(-TAU * 28 / SR); let px = 0, py = 0, peak = 0;
    for (let i = 0; i < out.length; i++) { const x = out[i]; py = a * (py + x - px); px = x; out[i] = py; const v = Math.abs(py); if (v > peak) peak = v; }
    if (!(peak > 1e-9)) { out.fill(0); return out; }
    const k = 1 / peak, nrm = Math.min(lv, 0.88) / Math.tanh(D);
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(D * out[i] * k) * nrm;
    const fl = Math.min(out.length, fade !== undefined ? Math.max(1, (fade * SR) | 0) : Math.max((0.01 * SR) | 0, Math.min((0.4 * SR) | 0, (out.length * 0.2) | 0)));   // weiches Ausblenden (Nachhall läuft aus)
    for (let i = 0; i < fl; i++) { const u = i / fl; out[out.length - 1 - i] *= u * u * (3 - 2 * u); }
    return out;
  }

  // ---------------------------------------------------------------- Waffen
  // nw: Überschall-N-Welle · fr {a,T ms,b,lp}: Friedlander-Mündungsknall · bl {a,tau,f0,f1}: Turbulenz-Rauschen
  // th {a,f0,f1,tau}: tiefer Körper · mid {a,fc,q,tau}: Brust-Resonanz · gr {d ms,g,lp}: Bodenreflexion · ring: Metall
  // tail {a,tau,fc,rough}: rollender Nachhall · echo {n,from,to,a,fc}: Geländeechos (Kopien des Knalls)
  // auto {rpm,n:[min,max],jit}: Feuerstoß im Sample · rep {n,gap,jit,decay}: Salve (Raketen) · mech: Verschluss
  // tube {a,f0,f1,tau}: Mörserrohr-Resonanz · whoosh: Raketenmotor · far {lp,tail}: Fern-Variante · D: Sättigung
  // gap = Mindestabstand in ms je Kachel (Drosselung), lv = Pegel, nv = Varianten, inf = Infanteriewaffe (Zurufe)
  const R_ = (o) => Object.assign({ dur: 1, lv: 0.6, gap: 50, nv: 3, D: 1.8 }, o);
  const SHOT = {
    rifle: R_({ dur: 1.2, lv: 0.6, gap: 60, nv: 4, inf: 1, nw: 0.5, fr: { a: 1, T: 1.5, b: 1.5, lp: 9000 }, bl: { a: 0.6, tau: 0.02, f0: 5500, f1: 1300 }, th: { a: 0.3, f0: 200, f1: 105, tau: 0.03 }, mid: { a: 0.3, fc: 450, q: 1.3, tau: 0.04 }, gr: { d: 3.2, g: 0.5, lp: 3500 }, tail: { a: 0.2, tau: 0.32, fc: 1500, rough: 0.6 }, echo: { n: 3, from: 0.1, to: 0.6, a: 0.22, fc: 1700 }, auto: { rpm: 380, n: [1, 3], jit: 0.4 }, far: { lp: 2600 } }),
    ak: R_({ dur: 1.3, lv: 0.62, gap: 60, nv: 4, inf: 1, nw: 0.55, fr: { a: 1, T: 1.9, b: 1.45, lp: 8000 }, bl: { a: 0.65, tau: 0.024, f0: 4800, f1: 1100 }, th: { a: 0.36, f0: 175, f1: 90, tau: 0.035 }, mid: { a: 0.34, fc: 380, q: 1.3, tau: 0.045 }, gr: { d: 3.4, g: 0.5, lp: 3200 }, tail: { a: 0.22, tau: 0.35, fc: 1400, rough: 0.6 }, echo: { n: 3, from: 0.1, to: 0.6, a: 0.22, fc: 1500 }, auto: { rpm: 600, n: [2, 4], jit: 0.25 }, far: { lp: 2400 } }),
    ww2_rifle: R_({ dur: 1.4, lv: 0.64, gap: 70, nv: 4, inf: 1, nw: 0.55, fr: { a: 1, T: 2.4, b: 1.4, lp: 7000 }, bl: { a: 0.7, tau: 0.03, f0: 4200, f1: 900 }, th: { a: 0.42, f0: 160, f1: 78, tau: 0.05 }, mid: { a: 0.38, fc: 340, q: 1.2, tau: 0.055 }, gr: { d: 3.6, g: 0.55, lp: 3000 }, tail: { a: 0.24, tau: 0.42, fc: 1300, rough: 0.7 }, echo: { n: 4, from: 0.1, to: 0.75, a: 0.24, fc: 1400 }, mech: { at: 0.62, a: 0.1 }, far: { lp: 2200 } }),
    k98: R_({ dur: 1.4, lv: 0.66, gap: 70, nv: 4, inf: 1, nw: 0.6, fr: { a: 1, T: 2.2, b: 1.4, lp: 7600 }, bl: { a: 0.7, tau: 0.028, f0: 4600, f1: 1000 }, th: { a: 0.4, f0: 170, f1: 82, tau: 0.048 }, mid: { a: 0.36, fc: 360, q: 1.2, tau: 0.05 }, gr: { d: 3.4, g: 0.55, lp: 3200 }, ring: { a: 0.03, f: 2400, tau: 0.025 }, tail: { a: 0.24, tau: 0.42, fc: 1300, rough: 0.7 }, echo: { n: 4, from: 0.1, to: 0.75, a: 0.24, fc: 1400 }, mech: { at: 0.58, a: 0.11 }, far: { lp: 2200 } }),
    garand: R_({ dur: 1.4, lv: 0.64, gap: 70, nv: 4, inf: 1, nw: 0.55, fr: { a: 1, T: 2.3, b: 1.4, lp: 7200 }, bl: { a: 0.7, tau: 0.03, f0: 4300, f1: 950 }, th: { a: 0.4, f0: 165, f1: 80, tau: 0.05 }, mid: { a: 0.36, fc: 350, q: 1.2, tau: 0.05 }, gr: { d: 3.6, g: 0.55, lp: 3000 }, tail: { a: 0.24, tau: 0.42, fc: 1300, rough: 0.7 }, echo: { n: 4, from: 0.1, to: 0.75, a: 0.24, fc: 1400 }, auto: { rpm: 260, n: [1, 3], jit: 0.35 }, far: { lp: 2200 } }),
    sniper: R_({ dur: 2.2, lv: 0.78, gap: 300, nv: 3, inf: 1, nw: 0.8, fr: { a: 1, T: 3.2, b: 1.35, lp: 6000 }, bl: { a: 0.8, tau: 0.05, f0: 3600, f1: 600 }, th: { a: 0.6, f0: 125, f1: 55, tau: 0.09 }, mid: { a: 0.4, fc: 280, q: 1.1, tau: 0.07 }, gr: { d: 4, g: 0.55, lp: 2600 }, tail: { a: 0.32, tau: 0.75, fc: 1000, rough: 0.8 }, echo: { n: 6, from: 0.14, to: 1.3, a: 0.28, fc: 1000 }, mech: { at: 0.9, a: 0.08 }, far: { lp: 1800 }, D: 2.1 }),
    pistol: R_({ dur: 0.7, lv: 0.45, gap: 70, nv: 3, inf: 1, fr: { a: 1, T: 1.1, b: 1.6, lp: 8000 }, bl: { a: 0.7, tau: 0.018, f0: 5500, f1: 1500 }, th: { a: 0.3, f0: 240, f1: 130, tau: 0.025 }, mid: { a: 0.3, fc: 520, q: 1.4, tau: 0.03 }, gr: { d: 2.8, g: 0.5, lp: 3500 }, tail: { a: 0.14, tau: 0.22, fc: 1800, rough: 0.5 }, echo: { n: 2, from: 0.08, to: 0.4, a: 0.16, fc: 1700 }, far: { lp: 2600 } }),
    smg: R_({ dur: 1.1, lv: 0.5, gap: 120, nv: 3, inf: 1, fr: { a: 1, T: 1.3, b: 1.6, lp: 8000 }, bl: { a: 0.65, tau: 0.018, f0: 5000, f1: 1300 }, th: { a: 0.32, f0: 220, f1: 120, tau: 0.028 }, mid: { a: 0.3, fc: 480, q: 1.4, tau: 0.03 }, gr: { d: 3, g: 0.5, lp: 3400 }, tail: { a: 0.16, tau: 0.25, fc: 1600, rough: 0.5 }, echo: { n: 2, from: 0.08, to: 0.45, a: 0.16, fc: 1600 }, auto: { rpm: 800, n: [4, 7], jit: 0.08 }, far: { lp: 2400 } }),
    ww2_smg: R_({ dur: 1.2, lv: 0.52, gap: 140, nv: 3, inf: 1, fr: { a: 1, T: 1.5, b: 1.55, lp: 7000 }, bl: { a: 0.65, tau: 0.02, f0: 4500, f1: 1100 }, th: { a: 0.36, f0: 200, f1: 105, tau: 0.032 }, mid: { a: 0.34, fc: 430, q: 1.3, tau: 0.035 }, gr: { d: 3, g: 0.5, lp: 3200 }, tail: { a: 0.17, tau: 0.28, fc: 1500, rough: 0.5 }, echo: { n: 2, from: 0.08, to: 0.5, a: 0.16, fc: 1500 }, auto: { rpm: 520, n: [4, 7], jit: 0.1 }, far: { lp: 2300 } }),
    ppsh: R_({ dur: 1.2, lv: 0.52, gap: 140, nv: 3, inf: 1, fr: { a: 1, T: 1.4, b: 1.6, lp: 7500 }, bl: { a: 0.6, tau: 0.018, f0: 5000, f1: 1300 }, th: { a: 0.32, f0: 210, f1: 110, tau: 0.028 }, mid: { a: 0.3, fc: 460, q: 1.3, tau: 0.03 }, gr: { d: 3, g: 0.5, lp: 3300 }, tail: { a: 0.17, tau: 0.28, fc: 1500, rough: 0.5 }, echo: { n: 2, from: 0.08, to: 0.5, a: 0.16, fc: 1500 }, auto: { rpm: 1000, n: [6, 11], jit: 0.07 }, far: { lp: 2300 } }),
    mg: R_({ dur: 1.4, lv: 0.64, gap: 200, nv: 4, inf: 1, nw: 0.5, fr: { a: 1, T: 2, b: 1.45, lp: 7500 }, bl: { a: 0.6, tau: 0.022, f0: 4600, f1: 1000 }, th: { a: 0.38, f0: 165, f1: 85, tau: 0.035 }, mid: { a: 0.32, fc: 380, q: 1.3, tau: 0.035 }, gr: { d: 3.4, g: 0.5, lp: 3000 }, tail: { a: 0.2, tau: 0.35, fc: 1300, rough: 0.6 }, echo: { n: 3, from: 0.1, to: 0.65, a: 0.2, fc: 1400 }, auto: { rpm: 780, n: [5, 9], jit: 0.07 }, far: { lp: 2200 } }),
    pkm: R_({ dur: 1.4, lv: 0.65, gap: 200, nv: 4, inf: 1, nw: 0.55, fr: { a: 1, T: 2.3, b: 1.4, lp: 7000 }, bl: { a: 0.65, tau: 0.025, f0: 4200, f1: 900 }, th: { a: 0.42, f0: 150, f1: 76, tau: 0.04 }, mid: { a: 0.34, fc: 340, q: 1.2, tau: 0.04 }, gr: { d: 3.5, g: 0.5, lp: 2900 }, tail: { a: 0.22, tau: 0.38, fc: 1250, rough: 0.6 }, echo: { n: 3, from: 0.1, to: 0.7, a: 0.2, fc: 1300 }, auto: { rpm: 660, n: [5, 8], jit: 0.08 }, far: { lp: 2100 } }),
    mg42: R_({ dur: 1.5, lv: 0.66, gap: 220, nv: 4, inf: 1, nw: 0.5, fr: { a: 1, T: 2.1, b: 1.45, lp: 7200 }, bl: { a: 0.55, tau: 0.018, f0: 4600, f1: 1000 }, th: { a: 0.36, f0: 160, f1: 82, tau: 0.028 }, mid: { a: 0.32, fc: 360, q: 1.3, tau: 0.03 }, gr: { d: 3.4, g: 0.5, lp: 3000 }, tail: { a: 0.2, tau: 0.38, fc: 1250, rough: 0.6 }, echo: { n: 3, from: 0.1, to: 0.7, a: 0.2, fc: 1300 }, auto: { rpm: 1250, n: [7, 12], jit: 0.03 }, far: { lp: 2100 } }),
    mg34: R_({ dur: 1.4, lv: 0.65, gap: 220, nv: 3, inf: 1, nw: 0.5, fr: { a: 1, T: 2.1, b: 1.45, lp: 7200 }, bl: { a: 0.58, tau: 0.02, f0: 4600, f1: 1000 }, th: { a: 0.38, f0: 160, f1: 82, tau: 0.032 }, mid: { a: 0.32, fc: 360, q: 1.3, tau: 0.032 }, gr: { d: 3.4, g: 0.5, lp: 3000 }, tail: { a: 0.2, tau: 0.38, fc: 1250, rough: 0.6 }, echo: { n: 3, from: 0.1, to: 0.7, a: 0.2, fc: 1300 }, auto: { rpm: 880, n: [6, 10], jit: 0.05 }, far: { lp: 2100 } }),
    ww2_mg: R_({ dur: 1.4, lv: 0.64, gap: 220, nv: 4, inf: 1, nw: 0.5, fr: { a: 1, T: 2.3, b: 1.4, lp: 7000 }, bl: { a: 0.62, tau: 0.026, f0: 4300, f1: 950 }, th: { a: 0.42, f0: 150, f1: 78, tau: 0.042 }, mid: { a: 0.35, fc: 340, q: 1.2, tau: 0.045 }, gr: { d: 3.5, g: 0.5, lp: 2900 }, tail: { a: 0.22, tau: 0.4, fc: 1250, rough: 0.6 }, echo: { n: 3, from: 0.1, to: 0.7, a: 0.2, fc: 1300 }, auto: { rpm: 560, n: [3, 6], jit: 0.1 }, far: { lp: 2100 } }),
    browning: R_({ dur: 1.5, lv: 0.65, gap: 220, nv: 3, inf: 1, nw: 0.55, fr: { a: 1, T: 2.5, b: 1.4, lp: 6800 }, bl: { a: 0.65, tau: 0.028, f0: 4000, f1: 900 }, th: { a: 0.45, f0: 145, f1: 72, tau: 0.045 }, mid: { a: 0.36, fc: 320, q: 1.2, tau: 0.045 }, gr: { d: 3.6, g: 0.5, lp: 2800 }, ring: { a: 0.025, f: 1900, tau: 0.02 }, tail: { a: 0.23, tau: 0.42, fc: 1200, rough: 0.6 }, echo: { n: 3, from: 0.1, to: 0.7, a: 0.2, fc: 1250 }, auto: { rpm: 480, n: [4, 7], jit: 0.06 }, far: { lp: 2000 } }),
    hmg: R_({ dur: 1.9, lv: 0.74, gap: 250, nv: 3, nw: 0.8, fr: { a: 1, T: 3.6, b: 1.35, lp: 5200 }, bl: { a: 0.75, tau: 0.04, f0: 3500, f1: 600 }, th: { a: 0.7, f0: 105, f1: 52, tau: 0.07 }, mid: { a: 0.4, fc: 240, q: 1.1, tau: 0.06 }, gr: { d: 4.2, g: 0.55, lp: 2200 }, ring: { a: 0.03, f: 1500, tau: 0.03 }, tail: { a: 0.3, tau: 0.6, fc: 950, rough: 0.7 }, echo: { n: 4, from: 0.12, to: 1, a: 0.24, fc: 1000 }, auto: { rpm: 500, n: [3, 6], jit: 0.06 }, far: { lp: 1600 }, D: 2.1 }),
    dshk: R_({ dur: 1.9, lv: 0.74, gap: 250, nv: 3, nw: 0.8, fr: { a: 1, T: 3.8, b: 1.35, lp: 5000 }, bl: { a: 0.75, tau: 0.045, f0: 3300, f1: 580 }, th: { a: 0.72, f0: 100, f1: 50, tau: 0.075 }, mid: { a: 0.4, fc: 230, q: 1.1, tau: 0.065 }, gr: { d: 4.2, g: 0.55, lp: 2200 }, tail: { a: 0.3, tau: 0.6, fc: 950, rough: 0.7 }, echo: { n: 4, from: 0.12, to: 1, a: 0.24, fc: 1000 }, auto: { rpm: 560, n: [3, 6], jit: 0.07 }, far: { lp: 1600 }, D: 2.1 }),
    autocannon: R_({ dur: 2.2, lv: 0.78, gap: 260, nv: 3, nw: 0.7, fr: { a: 1, T: 5, b: 1.3, lp: 4200 }, bl: { a: 0.8, tau: 0.06, f0: 2600, f1: 420 }, th: { a: 0.85, f0: 88, f1: 45, tau: 0.1 }, mid: { a: 0.4, fc: 200, q: 1, tau: 0.08 }, gr: { d: 5, g: 0.55, lp: 1800 }, ring: { a: 0.04, f: 1300, tau: 0.04 }, tail: { a: 0.36, tau: 0.8, fc: 800, rough: 0.8 }, echo: { n: 4, from: 0.14, to: 1.2, a: 0.26, fc: 850 }, auto: { rpm: 300, n: [3, 5], jit: 0.08 }, far: { lp: 1300 }, D: 2.2 }),
    flak: R_({ dur: 2.2, lv: 0.78, gap: 260, nv: 3, nw: 0.6, fr: { a: 1, T: 5, b: 1.3, lp: 4200 }, bl: { a: 0.8, tau: 0.06, f0: 2600, f1: 400 }, th: { a: 0.8, f0: 85, f1: 45, tau: 0.1 }, mid: { a: 0.4, fc: 210, q: 1, tau: 0.08 }, gr: { d: 5, g: 0.55, lp: 1800 }, ring: { a: 0.05, f: 1100, tau: 0.05 }, tail: { a: 0.36, tau: 0.8, fc: 800, rough: 0.8 }, echo: { n: 4, from: 0.14, to: 1.2, a: 0.26, fc: 850 }, auto: { rpm: 170, n: [3, 5], jit: 0.06 }, far: { lp: 1300 }, D: 2.2 }),
    cannon: R_({ dur: 3.4, lv: 0.88, gap: 140, nv: 3, nw: 0.75, fr: { a: 1, T: 9, b: 1.2, lp: 4200 }, bl: { a: 1.2, tau: 0.2, f0: 3000, f1: 260 }, th: { a: 0.85, f0: 75, f1: 38, tau: 0.32 }, mid: { a: 0.8, fc: 210, q: 0.9, tau: 0.16 }, gr: { d: 6, g: 0.6, lp: 1400 }, ring: { a: 0.03, f: 1150, tau: 0.06 }, tail: { a: 0.5, tau: 1.3, fc: 620, rough: 0.9 }, echo: { n: 6, from: 0.18, to: 1.8, a: 0.32, fc: 750 }, far: { lp: 1000 }, D: 2.5 }),
    tank75: R_({ dur: 3.0, lv: 0.86, gap: 140, nv: 3, nw: 0.65, fr: { a: 1, T: 7, b: 1.25, lp: 4600 }, bl: { a: 1.2, tau: 0.17, f0: 3200, f1: 300 }, th: { a: 0.8, f0: 82, f1: 42, tau: 0.26 }, mid: { a: 0.8, fc: 240, q: 0.9, tau: 0.13 }, gr: { d: 5.5, g: 0.6, lp: 1500 }, ring: { a: 0.04, f: 1700, tau: 0.05 }, tail: { a: 0.46, tau: 1.1, fc: 700, rough: 0.9 }, echo: { n: 5, from: 0.16, to: 1.5, a: 0.3, fc: 800 }, far: { lp: 1100 }, D: 2.4 }),
    tank88: R_({ dur: 3.4, lv: 0.88, gap: 160, nv: 3, nw: 0.8, fr: { a: 1, T: 9.5, b: 1.2, lp: 4000 }, bl: { a: 1.2, tau: 0.24, f0: 2900, f1: 230 }, th: { a: 0.9, f0: 70, f1: 36, tau: 0.34 }, mid: { a: 0.8, fc: 200, q: 0.9, tau: 0.17 }, gr: { d: 6, g: 0.6, lp: 1300 }, ring: { a: 0.03, f: 1250, tau: 0.06 }, tail: { a: 0.52, tau: 1.35, fc: 600, rough: 0.9 }, echo: { n: 6, from: 0.18, to: 1.8, a: 0.32, fc: 720 }, far: { lp: 950 }, D: 2.5 }),
    howitzer: R_({ dur: 4.4, lv: 0.88, gap: 220, nv: 3, fr: { a: 1, T: 15, b: 1.1, lp: 2400 }, bl: { a: 1.2, tau: 0.4, f0: 1900, f1: 150 }, th: { a: 0.95, f0: 58, f1: 32, tau: 0.5 }, mid: { a: 0.8, fc: 160, q: 0.8, tau: 0.25 }, gr: { d: 7, g: 0.6, lp: 900 }, tail: { a: 0.6, tau: 2.0, fc: 480, rough: 1 }, echo: { n: 8, from: 0.25, to: 2.6, a: 0.34, fc: 520 }, far: { lp: 750 }, D: 2.5 }),
    mortar: R_({ dur: 1.9, lv: 0.62, gap: 160, nv: 3, fr: { a: 0.7, T: 4, b: 1.4, lp: 3200 }, bl: { a: 0.5, tau: 0.07, f0: 2200, f1: 400 }, th: { a: 0.9, f0: 140, f1: 68, tau: 0.13 }, tube: { a: 0.45, f0: 330, f1: 260, tau: 0.08 }, mid: { a: 0.4, fc: 420, q: 2, tau: 0.07 }, gr: { d: 4, g: 0.5, lp: 2000 }, tail: { a: 0.3, tau: 0.7, fc: 700, rough: 0.8 }, echo: { n: 3, from: 0.12, to: 0.9, a: 0.22, fc: 800 }, far: { lp: 1200 } }),
    rocket_salvo: R_({ dur: 4.2, lv: 0.8, gap: 400, nv: 2, rep: { n: 6, gap: 0.24, jit: 0.14, decay: 0.95 }, fr: { a: 0.7, T: 6, b: 1.3, lp: 3500 }, bl: { a: 0.7, tau: 0.15, f0: 2500, f1: 300 }, th: { a: 0.6, f0: 80, f1: 40, tau: 0.2 }, whoosh: { a: 0.6, at: 0.03, dur: 1.3, f0: 1500, f1: 4200, q: 0.5, rise: 0.08 }, tail: { a: 0.35, tau: 1.2, fc: 700, rough: 0.9 }, echo: { n: 3, from: 0.2, to: 1.5, a: 0.18, fc: 800 }, far: { lp: 1100 } }),
    missile: R_({ dur: 1.8, lv: 0.6, gap: 120, nv: 2, fr: { a: 0.5, T: 4, b: 1.3, lp: 4000 }, bl: { a: 0.5, tau: 0.1, f0: 2800, f1: 400 }, th: { a: 0.5, f0: 90, f1: 45, tau: 0.12 }, whoosh: { a: 0.9, at: 0.02, dur: 1.5, f0: 2000, f1: 5000, q: 0.5, rise: 0.12 }, tail: { a: 0.2, tau: 0.6, fc: 900, rough: 0.6 }, far: { lp: 1500 } }),
    rpg: R_({ dur: 2.0, lv: 0.75, gap: 200, nv: 2, inf: 1, fr: { a: 0.9, T: 5, b: 1.3, lp: 3800 }, bl: { a: 0.8, tau: 0.12, f0: 2200, f1: 280 }, th: { a: 0.7, f0: 80, f1: 40, tau: 0.15 }, whoosh: { a: 0.7, at: 0.04, dur: 1.4, f0: 1200, f1: 3800, q: 0.5, rise: 0.1 }, tail: { a: 0.3, tau: 0.8, fc: 800, rough: 0.8 }, echo: { n: 3, from: 0.15, to: 1, a: 0.2, fc: 800 }, far: { lp: 1400 } }),
    bazooka: R_({ dur: 2.0, lv: 0.72, gap: 200, nv: 2, inf: 1, fr: { a: 0.8, T: 5, b: 1.3, lp: 3600 }, bl: { a: 0.7, tau: 0.14, f0: 1800, f1: 260 }, th: { a: 0.75, f0: 70, f1: 36, tau: 0.18 }, whoosh: { a: 0.65, at: 0.05, dur: 1.5, f0: 1000, f1: 3000, q: 0.45, rise: 0.12 }, ring: { a: 0.05, f: 900, tau: 0.08 }, tail: { a: 0.3, tau: 0.8, fc: 750, rough: 0.8 }, echo: { n: 3, from: 0.15, to: 1, a: 0.2, fc: 700 }, far: { lp: 1300 } }),
    atgm: R_({ dur: 2.6, lv: 0.6, gap: 300, nv: 2, fr: { a: 0.4, T: 4, b: 1.3, lp: 4000 }, bl: { a: 0.35, tau: 0.06, f0: 2500, f1: 500 }, th: { a: 0.6, f0: 110, f1: 55, tau: 0.1 }, whoosh: { a: 0.8, at: 0.05, dur: 2.4, f0: 3500, f1: 2200, q: 0.6, rise: 0.25 }, far: { lp: 1600 } }),
    grenade: R_({ dur: 0.8, lv: 0.42, gap: 120, nv: 2, fr: { a: 0.5, T: 3, b: 1.4, lp: 2500 }, tube: { a: 0.6, f0: 420, f1: 300, tau: 0.05 }, th: { a: 0.6, f0: 160, f1: 90, tau: 0.06 }, ring: { a: 0.05, f: 2600, tau: 0.03 }, tail: { a: 0.1, tau: 0.3, fc: 900, rough: 0.4 }, far: { lp: 1400 } }),
  };

  function synthShot(kind, seed, far) {
    const p = SHOT[kind] || SHOT.rifle, r = rng(seed), J = (v, s = 0.12) => v * (1 + (r() * 2 - 1) * s);
    const dur = p.dur * (far ? 1.35 : 1) + (p.auto ? 0.6 : 0), out = new Float32Array((dur * SR) | 0), tr = new Float32Array(out.length);
    // Ereignisse (Einzelschuss, Feuerstoß, Salve)
    const ev = [];
    if (p.auto) {
      const n = p.auto.n[0] + ((r() * (p.auto.n[1] - p.auto.n[0] + 1)) | 0), per = 60 / p.auto.rpm; let t = 0;
      for (let k = 0; k < n; k++) { ev.push([t, J(1, 0.1) * (k === 0 ? 1.05 : 1)]); t += per * (1 + (r() * 2 - 1) * p.auto.jit); }
    } else if (p.rep) { for (let k = 0; k < p.rep.n; k++) ev.push([Math.max(0, k * p.rep.gap + (r() - 0.5) * p.rep.jit), Math.pow(p.rep.decay, k) * J(1, 0.15)]); }
    else ev.push([0, 1]);
    const lp = far ? (p.far && p.far.lp) || 1500 : 0;
    for (const [at, am] of ev) {
      if (p.nw && !far) nwave(tr, at, p.nw * am * J(1, 0.15), J(0.32, 0.2));
      if (p.fr) fried(tr, at + (p.nw && !far ? 0.0006 : 0), p.fr.a * am, J(p.fr.T, 0.12) * (far ? 1.6 : 1), p.fr.b, far ? Math.min(lp * 1.3, p.fr.lp) : J(p.fr.lp, 0.1));
      if (p.bl) blast(tr, r, at, p.bl.a * am, J(p.bl.tau, 0.15), far ? Math.min(lp, p.bl.f0) : J(p.bl.f0, 0.12), J(p.bl.f1, 0.15) * (far ? 0.8 : 1));
      if (p.th) thump(tr, at, p.th.a * am, J(p.th.f0, 0.08), J(p.th.f1, 0.08), J(p.th.tau, 0.12));
      if (p.mid) body(tr, r, at, p.mid.a * am, J(p.mid.fc, 0.1), p.mid.q, J(p.mid.tau, 0.12));
      if (p.tube) { thump(tr, at + 0.002, p.tube.a * am, J(p.tube.f0, 0.06), p.tube.f1, p.tube.tau); body(tr, r, at, p.tube.a * 0.5 * am, p.tube.f0 * 1.6, 3, p.tube.tau * 0.8); }
      if (p.ring && !far) ring(tr, at, p.ring.a * am, J(p.ring.f, 0.05), p.ring.tau);
      if (p.whoosh) { const w = p.whoosh; whoosh(tr, r, at + w.at, w.a * am, J(w.dur, 0.1), J(w.f0, 0.1), J(w.f1, 0.1), w.q, w.rise); }
      if (p.auto && !far && r() < 0.6) crack(tr, r, at + 0.012 + r() * 0.01, 0.05 * am, 1.2, 3500);           // Gurt-/Verschlussklappern
    }
    for (let i = 0; i < out.length; i++) out[i] = tr[i];
    if (p.gr) echoes(out, tr, [[J(p.gr.d, 0.2) / 1000, p.gr.g * (far ? 0.8 : 1)]], p.gr.lp);                // Bodenreflexion
    if (p.echo) {                                                                                               // Gelände-/Waldrand-Echos
      const L = [], E = p.echo, n = E.n + (far ? 2 : 0);
      for (let e = 0; e < n; e++) { const d = E.from + Math.pow(r(), 0.8) * (E.to - E.from) * (far ? 1.3 : 1); L.push([d, E.a * (0.5 + r() * 0.7) * Math.exp(-d / (E.to * 1.2)) * (far ? 1.4 : 1), 0.002 + r() * 0.004]); }
      echoes(out, tr, L, E.fc * (far ? 0.7 : 1));
    }
    if (p.tail) roll(out, r, ev.length > 1 ? ev.map(([t, am]) => [t, am / Math.sqrt(ev.length)]) : ev, p.tail.a * (far ? 1.8 : 1), p.tail.tau * (far ? 1.35 : 1), p.tail.fc * (far ? 0.7 : 1), p.tail.rough, 0.02 + (far ? 0.04 : 0));
    if (p.mech && !far) { const m = p.mech; crack(out, r, m.at, m.a, 1.4, 1800); ring(out, m.at + 0.02, m.a * 0.3, 2600, 0.015); crack(out, r, m.at + 0.11, m.a * 0.9, 1.3, 1600); ring(out, m.at + 0.12, m.a * 0.25, 3100, 0.012); }
    if (far) lowpassAll(out, lp);
    return finish(out, p.lv * (far ? 0.85 : 1), far ? 1.6 : p.D);
  }

  // ---------------------------------------------------------------- Explosionen / Wasser
  // T: Friedlander (ms) · tau/f0/f1: Turbulenz · sub: [a,f0,f1,tau] · roar: [a,fc,tau] Feuerball · roll: [a,tau,fc] · dirt: [n, dauer] Erdfall
  const EXPL = [
    { dur: 2.4, lv: 0.72, T: 6, lp: 5000, tau: 0.12, f0: 4500, f1: 320, sub: [0.7, 100, 48, 0.22], roar: [0.7, 560, 0.12], roll: [0.35, 0.7, 520], dirt: [40, 1.0], c: 0.5 },
    { dur: 3.4, lv: 0.82, T: 11, lp: 4000, tau: 0.22, f0: 3800, f1: 230, sub: [0.8, 84, 42, 0.36], roar: [0.85, 460, 0.2], roll: [0.45, 1.1, 460], dirt: [70, 1.6], c: 1 },
    { dur: 4.6, lv: 0.88, T: 17, lp: 3200, tau: 0.38, f0: 3000, f1: 170, sub: [0.9, 72, 36, 0.5], roar: [0.95, 400, 0.3], roll: [0.55, 1.6, 400], dirt: [110, 2.2], c: 2 },
    { dur: 6.0, lv: 0.88, T: 26, lp: 2500, tau: 0.6, f0: 2500, f1: 120, sub: [1.0, 62, 32, 0.7], roar: [1.0, 340, 0.45], roll: [0.65, 2.2, 340], dirt: [150, 2.8], c: 3.5 },
  ];
  const explClass = (size) => (size < 0.75 ? 0 : size < 1.5 ? 1 : size < 2.6 ? 2 : 3);
  // typ: 'g' Boden · 'a' Luft · 'v' Fahrzeug · 'b' Gebäude
  function synthExplosion(cls, seed, typ) {
    const P = EXPL[cls], r = rng(seed), J = (v, s = 0.12) => v * (1 + (r() * 2 - 1) * s), air = typ === 'a';
    const dur = P.dur + (typ === 'v' ? 1.6 : typ === 'b' ? 2.2 : 0), out = new Float32Array((dur * SR) | 0), tr = new Float32Array(out.length);
    fried(tr, 0, 1.2, J(P.T, 0.12) * (air ? 0.6 : 1), air ? 1.5 : 1.2, air ? P.lp * 1.6 : P.lp);
    blast(tr, r, 0.001, 0.8, J(P.tau, 0.15) * (air ? 0.6 : 1), air ? P.f0 * 1.4 : P.f0, J(P.f1, 0.2), { q: 0.7 });
    if (!air) { thump(tr, 0.003, P.sub[0], J(P.sub[1], 0.08), P.sub[2], J(P.sub[3], 0.1)); body(tr, r, 0.004, P.roar[0], J(P.roar[1], 0.15), 0.8, P.roar[2], 0.01); }
    else thump(tr, 0.003, P.sub[0] * 0.35, 110, 55, 0.2);
    for (let i = 0; i < out.length; i++) out[i] = tr[i];
    if (!air) echoes(out, tr, [[0.004 + r() * 0.004, 0.55]], 1200);                                        // Bodenreflexion
    const E = [];                                                                                               // Gelände-Echos
    for (let e = 0; e < 4 + cls * 2; e++) { const d = 0.2 + Math.pow(r(), 0.8) * (1 + cls * 0.5); E.push([d, (air ? 0.4 : 0.3) * (0.5 + r() * 0.7) * Math.exp(-d / 2.4), 0.003 + r() * 0.006]); }
    echoes(out, tr, E, 600);
    roll(out, r, [[0.02, 1]], P.roll[0] * (air ? 1.3 : 1), P.roll[1], P.roll[2], 1, 0.06);
    if (!air) {
      grains(out, r, 0.14, P.dirt[1], P.dirt[0], 900, 4800, 0.16, { ms: 6, decay: 2.4, pw: 1.4 });           // Erdfall (Erde/Steinchen)
      for (let i = 0; i < 4 + cls * 3; i++) { const t = 0.25 + Math.pow(r(), 1.3) * P.dirt[1] * 0.8; blast(out, r, t, 0.12 * Math.exp(-t / P.dirt[1]) * (0.5 + r()), 0.025 + r() * 0.03, 700 + r() * 500, 150, { att: 0.002 }); thump(out, t, 0.08 * (0.5 + r()) * Math.exp(-t / P.dirt[1]), 160 + r() * 80, 90, 0.03); }   // Erdklumpen
    } else {
      for (let i = 0; i < 18 + cls * 6; i++) { const t = 0.05 + r() * P.dur * 0.35; crack(out, r, t, 0.3 * Math.exp(-t / 0.5) * r(), 2, 2200 + r() * 2000); }   // Splitter-Prasseln
    }
    if (typ === 'v') {                                                                                          // Fahrzeug: Stahl, Luken, Munition
      modes(out, r, 0.002, 0.22, [[148, 0.9, 1], [313, 0.7, 0.8], [517, 0.5, 0.7], [788, 0.42, 0.55], [1123, 0.3, 0.45], [1611, 0.22, 0.35], [2290, 0.15, 0.25], [3170, 0.1, 0.2]]);
      for (let i = 0; i < 7; i++) { const t = 0.5 + Math.pow(r(), 1.2) * 2.4; modes(out, r, t, 0.08 * (0.4 + r()) * Math.exp(-t / 2), [[600 + r() * 900, 0.12, 1], [1700 + r() * 1600, 0.06, 0.6], [3500 + r() * 1500, 0.03, 0.4]]); crack(out, r, t, 0.08, 1.2, 2500); }
      const pops = 2 + ((r() * 4) | 0);
      for (let i = 0; i < pops; i++) { const t = 0.7 + r() * (dur - 1.6); fried(out, t, 0.22 * (0.5 + r()), 2 + r() * 2, 1.4, 4000); blast(out, r, t, 0.18, 0.04, 3000, 600); body(out, r, t, 0.1, 400, 1, 0.05); }   // Munitionsnachzündung
      grains(out, r, 0.4, dur - 0.6, 60, 1500, 5000, 0.05, { ms: 2, decay: 0.8, pw: 1 });                   // Feuerknistern
    } else if (typ === 'b') {                                                                                   // Gebäude: Einsturz
      const t0 = 0.25; roll(out, r, [[t0, 1]], 0.45, 1.2, 180, 1.2, 0.35);
      grains(out, r, t0 + 0.1, 3.2, 160, 500, 3200, 0.2, { ms: 10, decay: 3.2, pw: 1.2, q: 1.5 });              // Mauerwerk
      for (let i = 0; i < 6; i++) { const t = t0 + r() * 1.8; crack(out, r, t, 0.25 * (0.5 + r()), 2.5, 900); thump(out, t, 0.2 * r(), 120 + r() * 60, 60, 0.08); }   // Balken brechen, Brocken
      whoosh(out, r, t0, 0.22, 3.6, 300, 900, 0.5, 0.3);                                                         // Staubwolke
    }
    return finish(out, P.lv, typ === 'a' ? 1.8 : 2.3);
  }
  const SPLASH = [
    { dur: 0.9, lv: 0.5, tau: 0.16, f: [800, 3200], low: 350, bub: 5 },
    { dur: 1.5, lv: 0.62, tau: 0.28, f: [600, 2800], low: 280, bub: 9 },
    { dur: 2.4, lv: 0.75, tau: 0.45, f: [400, 2400], low: 220, bub: 14 },
  ];
  function synthSplash(cls, seed) {
    const P = SPLASH[cls], r = rng(seed), out = new Float32Array((P.dur * SR) | 0);
    fried(out, 0, 0.6, 6 + cls * 3, 1.3, 2500);
    blast(out, r, 0, 1, P.tau, P.f[0], P.f[1], { att: 0.012, sweep: 0.07, q: 0.9 });
    blast(out, r, 0.005, 0.8, P.tau * 1.3, P.low * 1.5, P.low * 0.6, { att: 0.01 });
    thump(out, 0.01, 0.55, 150, 62, P.tau * 0.8);
    grains(out, r, 0.3, P.dur * 0.6, 20 + cls * 20, 1500, 6000, 0.12, { ms: 4, decay: 2 });                       // herabfallendes Wasser
    for (let i = 0; i < P.bub; i++) { const t = 0.05 + Math.pow(r(), 1.3) * P.dur * 0.6, f = 300 + r() * 600; chirp(out, t, 0.13 * Math.exp(-t / (P.dur * 0.4)), f, f * (1.4 + r() * 0.6), 0.03 + r() * 0.06, 0); }
    return finish(out, P.lv);
  }

  // ---------------------------------------------------------------- Anflug-Pfeifen / Treffer / Rufe
  const WHISTLE = { s: 1.75, m: 1.15, r: 1.5 };
  function synthWhistle(k, seed) {
    const r = rng(seed), L = WHISTLE[k] || 1.6, n = (L * SR) | 0, out = new Float32Array(n), f = new SVF(), nf = new SVF();
    let ph = 0; const f0 = k === 'm' ? 1150 + r() * 200 : 1500 + r() * 400, f1 = k === 'm' ? 560 + r() * 80 : 520 + r() * 160, vib = 5 + r() * 3;
    for (let i = 0; i < n; i++) {
      const t = i / SR, u = t / L, fr = f0 * Math.pow(f1 / f0, Math.pow(u, 1.5)) * (1 + 0.006 * Math.sin(TAU * vib * t));
      ph += TAU * fr / SR; const env = (0.03 + 0.97 * Math.pow(u, 2.4)) * Math.min(1, (L - t) / 0.012);
      if ((i & 15) === 0) { f.set(fr, 9); nf.set(1200 + 2200 * u, 0.7); }
      f.run(r() * 2 - 1); nf.run(r() * 2 - 1);
      let y;
      if (k === 'r') y = (nf.lp * 0.9 + f.bp * 0.3) * (0.8 + 0.2 * Math.sin(TAU * 31 * t)) * (0.6 + 0.4 * r());
      else y = (Math.sin(ph) * 0.55 + 0.12 * Math.sin(2 * ph + 0.4) + f.bp * 0.9 + nf.lp * 0.12 * u) * (k === 'm' ? 0.75 + 0.25 * Math.sin(TAU * 19 * t) : 1);
      out[i] = y * env;
    }
    return finish(out, k === 'm' ? 0.4 : 0.5, 1.4, 0.012);   // kein langes Ausblenden: endet mit dem Einschlag
  }
  function synthImpact(k, seed) {
    const r = rng(seed);
    if (k === 'metal') {                                                                                         // Granate trifft Panzerstahl
      const out = new Float32Array((1.6 * SR) | 0);
      fried(out, 0, 0.9, 2.5, 1.5, 6000); blast(out, r, 0, 0.8, 0.03, 7000, 1200);
      modes(out, r, 0.0005, 0.5, [[171, 0.5, 0.9], [389, 0.42, 1], [673, 0.33, 0.85], [1042, 0.26, 0.7], [1498, 0.2, 0.55], [2120, 0.14, 0.45], [2890, 0.1, 0.35], [3910, 0.07, 0.25]]);
      thump(out, 0.001, 0.6, 110, 60, 0.08);
      echoes(out, out.slice(0, (0.05 * SR) | 0), [[0.12 + r() * 0.1, 0.18], [0.35 + r() * 0.2, 0.1]], 1500);
      return finish(out, 0.62, 1.6);
    }
    const out = new Float32Array((0.75 * SR) | 0);                                                                // Querschläger
    modes(out, r, 0, 0.5, [[2600 + r() * 1200, 0.03, 1], [4700 + r() * 1500, 0.02, 0.6], [6900 + r() * 1200, 0.012, 0.4]]);
    crack(out, r, 0, 0.6, 0.8, 3000);
    const f0 = 2400 + r() * 1800, f1 = f0 * (0.45 + r() * 0.15), L = 0.3 + r() * 0.25, s0 = (0.008 * SR) | 0, n = (L * SR) | 0, trem = 35 + r() * 45, nf = new SVF();
    let ph = 0; nf.set(f0, 6);
    for (let i = 0; i < n && s0 + i < out.length; i++) {
      const u = i / n, fr = f0 * Math.pow(f1 / f0, u); ph += TAU * fr / SR; if ((i & 15) === 0) nf.set(fr, 6); nf.run(r() * 2 - 1);
      out[s0 + i] += (Math.sin(ph) * 0.35 + nf.bp * 0.5) * Math.min(1, u * 30) * Math.pow(1 - u, 1.6) * (0.6 + 0.4 * Math.sin(TAU * trem * i / SR));
    }
    return finish(out, 0.42, 1.4);
  }
  // Zurufe: Formant-Synthese, unverständliche, neutrale Kommandos (Los! Hey! Deckung! Achtung! Weiter! Hier! Feuer! Sani!)
  const VOW = { a: [850, 1250, 2600], e: [520, 1850, 2550], i: [340, 2200, 2950], o: [520, 880, 2500], u: [360, 760, 2400], y: [600, 1400, 2500], U: [420, 980, 2400], N: [320, 1150, 2500], l: [380, 1100, 2600], r: [500, 1300, 2300] };
  const WORDS = [
    [['l', 0.05], ['o', 0.24], ['s', 0.13]], [['h', 0.06], ['e', 0.12], ['i', 0.16]], [['d', 0.02], ['e', 0.1], ['k', 0.04], ['U', 0.1], ['N', 0.12]],
    [['a', 0.1], ['x', 0.08], ['t', 0.03], ['U', 0.12], ['N', 0.12]], [['v', 0.05], ['a', 0.12], ['i', 0.1], ['t', 0.03], ['y', 0.16]], [['h', 0.06], ['i', 0.2], ['y', 0.14]],
    [['f', 0.07], ['o', 0.12], ['i', 0.1], ['y', 0.16]], [['z', 0.07], ['a', 0.14], ['n', 0.04], ['i', 0.16]],
  ].map((w) => w.concat([['_', 0.1]]));
  function synthShout(idx, seed) {
    const r = rng(seed), word = WORDS[idx % WORDS.length], fs = 0.93 + r() * 0.14, f0b = 190 + r() * 90, dur = word.reduce((s, p) => s + p[1], 0) + 0.25, out = new Float32Array((dur * SR) | 0);
    const F = [new SVF(), new SVF(), new SVF()], nz = new SVF(), cur = [600, 1400, 2500], AMP = [1, 0.55, 0.3];
    let t = 0.02, ph = 0, amp = 0, namp = 0, jit = 0, pg = 0; const total = dur - 0.35;
    for (const [ph0, d] of word) {
      const s0 = (t * SR) | 0, n = (d * SR) | 0, voiced = !!VOW[ph0] && ph0 !== 'x', tgt = VOW[ph0] || cur, fric = { s: [5500, 4, 0.18], z: [5000, 3, 0.15], x: [2200, 2, 0.3], f: [3500, 1, 0.2], h: [1600, 0.8, 0.35], v: [3000, 1.2, 0.12], t: [4000, 1.5, 0.4], k: [2500, 1.5, 0.4], d: [3000, 1.5, 0.25] }[ph0];
      const vAmp = ph0 === 'N' || ph0 === 'n' || ph0 === 'l' ? 0.45 : voiced ? 1 : ph0 === 'v' || ph0 === 'z' || ph0 === 'd' ? 0.35 : 0;
      for (let i = 0; i < n && s0 + i < out.length; i++) {
        const tt = (t + i / SR) / total, f0 = f0b * fs * (1 + 0.25 * Math.sin(Math.PI * Math.min(1, tt * 1.1)) - 0.15 * tt) * (1 + jit);
        if ((i & 31) === 0) { for (let k = 0; k < 3; k++) { cur[k] += (tgt[k] * fs - cur[k]) * 0.18; F[k].set(cur[k], cur[k] / (70 + k * 40)); } jit = (r() - 0.5) * 0.03; if (fric) nz.set(fric[0], fric[1]); }
        amp += (vAmp - amp) * 0.004; namp += ((fric ? fric[2] : ph0 === '_' ? 0 : 0.03) - namp) * (ph0 === 't' || ph0 === 'k' || ph0 === 'd' ? 0.05 : 0.004);
        ph += f0 / SR; if (ph >= 1) ph -= 1;
        const g = ph < 0.42 ? 0.5 * (1 - Math.cos(Math.PI * ph / 0.42)) : ph < 0.58 ? Math.cos(Math.PI * (ph - 0.42) / 0.32) : 0;   // Rosenberg-Puls
        const src = (g - pg) * 8 * amp + (r() * 2 - 1) * 0.08 * amp; pg = g;
        let y = 0; for (let k = 0; k < 3; k++) { F[k].run(src); y += F[k].bp * AMP[k]; }
        let nzv = 0; if (namp > 0.01) { nz.run(r() * 2 - 1); nzv = (fric && fric[0] < 2000 ? (F[0].bp + F[1].bp) * 0.3 : 0) + nz.bp * namp; }
        out[s0 + i] += y + nzv;
      }
      t += d;
    }
    return finish(out, 0.5, 1.5);
  }

  // ---------------------------------------------------------------- Motorschleifen (2 s, nahtlos)
  const ENG_N = SR * 2;
  function loopNoise(r, fc, passes = 2) {       // zirkulär gefiltertes Rauschen, auf RMS 1 normiert
    const n = ENG_N, a = 1 - Math.exp(-TAU * fc / SR); let x = new Float32Array(n), y = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = r() * 2 - 1;
    for (let p = 0; p < passes; p++) { let s = 0; for (let q = 0; q < 2; q++) for (let i = 0; i < n; i++) { s += a * (x[i] - s); if (q === 1) y[i] = s; } const t = x; x = y; y = t; }
    let e = 0; for (let i = 0; i < n; i++) e += x[i] * x[i]; const g = 1 / Math.sqrt(e / n + 1e-12); for (let i = 0; i < n; i++) x[i] *= g; return x;
  }
  function addNoise(out, nz, a, am) { for (let i = 0; i < out.length; i++) out[i] += nz[i] * a * (am ? am(i) : 1); }
  function addHarm(out, f, K, pw, a, shape) {   // f muss ein Vielfaches von 0.5 Hz sein (nahtlos)
    for (let k = 1; k <= K; k++) {
      let ak = a / Math.pow(k, pw); if (shape) ak *= shape(k * f); if (k * f > SR * 0.45) break;
      const w = TAU * k * f / SR, c = Math.cos(w), s = Math.sin(w); let sn = Math.sin(k * 1.7), cs = Math.cos(k * 1.7);
      for (let i = 0; i < out.length; i++) { out[i] += ak * sn; const t = sn * c + cs * s; cs = cs * c - sn * s; sn = t; }
    }
  }
  const lfo = (m, d, ph = 0) => (i) => 1 + d * Math.sin(TAU * m * i / ENG_N + ph);
  function grainWrap(out, r, pos, len, fc, a) {
    const n = out.length, k = 1 - Math.exp(-TAU * fc / SR), c = Math.min(4, Math.sqrt(SR * 0.5 / fc)) * 0.5; let y = 0, y2 = 0;
    for (let i = 0; i < len; i++) { y += k * ((r() * 2 - 1) - y); y2 += k * (y - y2); out[(pos + i) % n] += y2 * c * a * Math.exp(-i / (len * 0.3)); }
  }
  function clanks(out, r, count, fc, a, ring_f) {     // Kettenglieder / Karosserie
    for (let i = 0; i < count; i++) {
      const pos = ((i + 0.5 + (r() - 0.5) * 0.5) / count * ENG_N) | 0, amp = a * (0.45 + r() * 0.55);
      grainWrap(out, r, pos, (0.03 * SR) | 0, fc * (0.8 + r() * 0.5), amp);
      const f = ring_f * (0.9 + r() * 0.3), n = (0.025 * SR) | 0; for (let j = 0; j < n; j++) out[(pos + j) % ENG_N] += amp * 0.22 * Math.sin(TAU * f * j / SR) * Math.exp(-j / (0.008 * SR));
    }
  }
  function squealAt(out, r, pos, len, f0, amp, wrap) {  // ein tonales Quietschen (Laufrolle/Kette) mit Gleiten, Vibrato und Rauheit
    const gl = (r() * 2 - 1) * 0.09, vr = 4 + r() * 6, k = r() * 6, n = out.length; let ph = 0;
    for (let j = 0; j < len; j++) {
      const u = j / len, f = f0 * (1 + gl * u + 0.012 * Math.sin(TAU * vr * j / SR)); ph += TAU * f / SR;
      const env = Math.pow(Math.sin(Math.PI * u), 0.6) * (0.75 + 0.25 * Math.sin(TAU * 27 * j / SR + k)), idx = wrap ? (pos + j) % n : pos + j;
      if (idx < n) out[idx] += amp * env * (Math.sin(ph) + 0.4 * Math.sin(2 * ph + 1) + 0.15 * Math.sin(3 * ph + 2) + (r() - 0.5) * 0.3);
    }
  }
  function squeal(out, r, count, fLo, fHi, a) {
    for (let k = 0; k < count; k++) squealAt(out, r, (r() * ENG_N) | 0, ((0.12 + r() * 0.45) * SR) | 0, fLo * Math.pow(fHi / fLo, r()), a * (0.4 + 0.6 * r()), true);
  }
  function firing(out, r, perLoop, fc, a, irr, low) {   // Verbrennungsstöße (Diesel-Klopfen / Auspuff-Puffs)
    const f = new SVF(); f.set(fc, 1.5);
    for (let k = 0; k < perLoop; k++) {
      const pos = (((k + (r() - 0.5) * irr) / perLoop) * ENG_N + ENG_N) % ENG_N | 0, amp = a * (0.7 + 0.3 * r()), L = (0.004 * SR) | 0;
      f.i1 = f.i2 = 0; for (let j = 0; j < L * 5; j++) { f.run(r() * 2 - 1); out[(pos + j) % ENG_N] += f.bp * amp * Math.exp(-j / L) * 2; }
      if (low) { const n = (0.03 * SR) | 0; for (let j = 0; j < n; j++) out[(pos + j) % ENG_N] += amp * low * Math.sin(TAU * 70 * j / SR) * Math.exp(-j / (0.008 * SR)); }
    }
  }
  function rotors(out, r, freqs, H, pw, a) {           // FPV: Rotoren mit eigenem „Gas“-Schwanken (nahtlos: Modulation mit ganzzahligen Perioden)
    const W = [0]; for (let h = 1; h <= H; h++) W.push((h === 2 ? 1.3 : 1) / Math.pow(h, pw));
    for (const f0 of freqs) {
      const m1 = 0.5 * (1 + ((r() * 5) | 0)), m2 = 0.5 * (3 + ((r() * 8) | 0)), d1 = 0.02 + r() * 0.025, d2 = 0.01 + r() * 0.01, p1 = r() * TAU, p2 = r() * TAU; let ph = r() * TAU;
      for (let i = 0; i < out.length; i++) {
        const t = i / SR, f = f0 * (1 + d1 * Math.sin(TAU * m1 * t + p1) + d2 * Math.sin(TAU * m2 * t + p2)); ph += TAU * f / SR;
        const c2 = 2 * Math.cos(ph); let sp = 0, sc = Math.sin(ph), y = 0;   // sin(h·ph) per Rekursion
        for (let h = 1; h <= H; h++) { y += sc * W[h]; const nx = c2 * sc - sp; sp = sc; sc = nx; } out[i] += a * y;
      }
    }
  }
  function synthEngine(kind, seed) {
    const r = rng(seed), out = new Float32Array(ENG_N), nz = (fc, a, am) => addNoise(out, loopNoise(r, fc), a, am);
    const nasal = (c, w) => (f) => 1 + 2.5 * Math.exp(-(((f - c) / w) ** 2));
    switch (kind) {
      case 'tank_ww2':   // Benzin-V12 (bzw. V2-Diesel) + markantes Kettenquietschen + Kettenrasseln
        nz(85, 0.9, lfo(5, 0.3)); addHarm(out, 20, 18, 1.05, 0.6, nasal(240, 120)); firing(out, r, 80, 1400, 0.12, 0.15, 0.2);
        clanks(out, r, 26, 800, 0.85, 1150); squeal(out, r, 1, 1700, 3300, 0.06); nz(1800, 0.05, lfo(13, 0.5)); break;
      case 'wheeled':    // Diesel-Radpanzer: Motor + Reifenabrollen
        nz(150, 0.5); addHarm(out, 32, 18, 1.0, 0.6, null); firing(out, r, 96, 1800, 0.12, 0.1, 0.15); nz(900, 0.18, lfo(3, 0.2)); addHarm(out, 300, 1, 0, 0.03, null); break;
      case 'truck':      // Lkw-Diesel: Klopfen, Auspuff, Aufbau klappert
        nz(100, 0.6, lfo(11, 0.3)); addHarm(out, 22, 20, 0.95, 0.65, null); firing(out, r, 88, 2200, 0.22, 0.12, 0.3); clanks(out, r, 14, 1100, 0.14, 1700); addHarm(out, 410, 1, 0, 0.02, null); break;
      case 'jeep_ww2':   // Vierzylinder-Benziner
        addHarm(out, 42, 30, 0.8, 0.6, null); firing(out, r, 84, 1200, 0.1, 0.08, 0.15); nz(1800, 0.1, lfo(21, 0.4)); clanks(out, r, 22, 1400, 0.1, 2100); nz(300, 0.25); break;
      case 'heli': {     // Blattschlag (4 Blätter), Turbine, Heckrotor
        const am = lfo(22, 0.6, 0.5);
        for (let i = 0; i < 22; i++) { const pos = (i / 22 * ENG_N) | 0, a = 0.85 * (i % 2 ? 0.85 : 1); grainWrap(out, r, pos, (0.035 * SR) | 0, 650, a * 2.2); for (let j = 0; j < 1300; j++) out[(pos + j) % ENG_N] += a * 0.9 * Math.sin(TAU * 58 * j / SR) * Math.exp(-j / (0.011 * SR)); }
        addHarm(out, 48, 8, 1, 0.12, null); addHarm(out, 96, 10, 0.9, 0.06, null); addHarm(out, 1700, 1, 0, 0.05, lfo(5, 0.2)); addHarm(out, 2550, 1, 0, 0.03, null); nz(2500, 0.12, am); nz(180, 0.3); break;
      }
      case 'jet': { const rough = loopNoise(r, 14); nz(2500, 0.6, (i) => 1 + 0.2 * rough[i]); nz(400, 0.8, (i) => 1 + 0.2 * rough[i]); addHarm(out, 1800, 1, 0, 0.06, null); addHarm(out, 2700, 1, 0, 0.04, null); addHarm(out, 4200, 1, 0, 0.02, null); break; }
      case 'prop_plane': addHarm(out, 36, 24, 0.85, 0.6, null); addHarm(out, 36.5, 24, 0.9, 0.5, null); nz(700, 0.15); addHarm(out, 18, 4, 1, 0.3, lfo(3, 0.3)); break;
      case 'fpv':        // vier Rotoren, leicht verstimmt (Schwebung), Propeller-Rauschen
        rotors(out, r, [410, 427.5, 446, 463.5], 14, 0.95, 0.22); nz(4200, 0.06, lfo(11, 0.3)); nz(900, 0.06); break;
      case 'shahed':     // Zweitakt-Boxer („Moped“), nasal
        addHarm(out, 78, 40, 0.65, 0.6, nasal(950, 250)); firing(out, r, 156, 2500, 0.15, 0.2, 0); nz(1500, 0.15); { const am = lfo(30, 0.25); for (let i = 0; i < out.length; i++) out[i] *= am(i); } break;
      case 'boat': addHarm(out, 28, 12, 1.2, 0.6, null); { const am = lfo(16, 0.5); for (let i = 0; i < out.length; i++) out[i] *= am(i); } nz(250, 0.8, lfo(18, 0.4)); nz(4000, 0.1); break;
      case 'tracked': default:   // moderner Kettenpanzer: Diesel + Kettenrasseln + Quietschen
        nz(110, 0.9, lfo(7, 0.35)); addHarm(out, 24, 16, 1.15, 0.55, null); addHarm(out, 36, 6, 1.0, 0.15, null); firing(out, r, 96, 1600, 0.14, 0.1, 0.2);
        clanks(out, r, 24, 900, 0.6, 1100); addHarm(out, 2350, 1, 0, 0.015, lfo(3, 0.2));
    }
    let m = 0, pk = 0; for (let i = 0; i < out.length; i++) m += out[i]; m /= out.length;
    for (let i = 0; i < out.length; i++) { out[i] -= m; const v = Math.abs(out[i]); if (v > pk) pk = v; }
    const k = 1 / (pk + 1e-9); for (let i = 0; i < out.length; i++) out[i] = Math.tanh(1.2 * out[i] * k) * 0.8 / Math.tanh(1.2);
    return out;
  }
  function synthSqueal(seed) {                         // einzelnes Kettenquietschen (zufällig vom Motor-Management ausgelöst)
    const r = rng(seed), out = new Float32Array((0.95 * SR) | 0), m = 1 + ((r() * 2) | 0);
    for (let k = 0; k < m; k++) squealAt(out, r, ((0.01 + k * (0.2 + r() * 0.2)) * SR) | 0, ((0.18 + r() * 0.3) * SR) | 0, 1600 * Math.pow(2.1, r()), 0.6 + 0.4 * r(), false);
    return finish(out, 0.5, 1.4);
  }
  const ENG = {
    tracked: { vmax: 7, g: 0.55, r0: 0.8, r1: 1.3 }, tank_ww2: { vmax: 6, g: 0.6, r0: 0.8, r1: 1.25 },
    wheeled: { vmax: 14, g: 0.5, r0: 0.75, r1: 1.4 }, truck: { vmax: 12, g: 0.5, r0: 0.75, r1: 1.35 }, jeep_ww2: { vmax: 15, g: 0.45, r0: 0.8, r1: 1.35 },
    heli: { vmax: 30, g: 0.6, r0: 0.92, r1: 1.12, air: 1 }, jet: { vmax: 90, g: 0.6, r0: 0.85, r1: 1.3, air: 1 }, prop_plane: { vmax: 60, g: 0.5, r0: 0.85, r1: 1.25, air: 1 },
    fpv: { vmax: 35, g: 0.38, r0: 0.85, r1: 1.4, air: 1 }, shahed: { vmax: 35, g: 0.4, r0: 0.9, r1: 1.15, air: 1 }, boat: { vmax: 12, g: 0.5, r0: 0.8, r1: 1.4 },
  };

  // ---------------------------------------------------------------- UI / Funk / Sirene / Überschall
  const UI = {
    click: { dur: 0.12, lv: 0.35, gap: 25, make: (o, r) => { bell(o, 0, 2400, 0.8, 0.008); bell(o, 0, 3600, 0.3, 0.006); crack(o, r, 0, 0.12, 1, 3000); } },
    select: { dur: 0.12, lv: 0.3, gap: 25, make: (o, r) => { bell(o, 0, 1800, 0.8, 0.012); crack(o, r, 0, 0.08, 1, 2500); } },
    ack: { dur: 0.4, lv: 0.35, gap: 40, make: (o) => { bell(o, 0, 1568, 0.8, 0.06); bell(o, 0.065, 2093, 0.8, 0.07); } },
    done: { dur: 0.45, lv: 0.4, gap: 40, make: (o) => { bell(o, 0, 1318, 0.8, 0.07); bell(o, 0.07, 1760, 0.8, 0.08); bell(o, 0.14, 2217, 0.6, 0.09); } },
    obj: { dur: 1.9, lv: 0.5, gap: 200, make: (o) => { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { bell(o, [0, 0.11, 0.22, 0.36][i], f, 0.7, 0.45); bell(o, [0, 0.11, 0.22, 0.36][i], f * 0.5, 0.25, 0.5); }); [523.25, 659.25, 783.99].forEach((f) => bell(o, 0.42, f, 0.35, 0.7)); } },
    fail: { dur: 1.2, lv: 0.5, gap: 200, make: (o) => {
      const tone = (at, f, a, tau) => { const s0 = (at * SR) | 0, len = Math.min(o.length - s0, (tau * 6 * SR) | 0); let lp = 0; const k = 1 - Math.exp(-TAU * 900 / SR);
        for (let i = 0; i < len; i++) { const t = i / SR; let y = 0; for (let h = 1; h <= 6; h++) y += Math.sin(TAU * f * h * t) / h; lp += k * (y - lp); o[s0 + i] += a * lp * fadeIn(t, 0.015) * Math.exp(-t / tau); } };
      tone(0, 311.13, 0.8, 0.25); tone(0.2, 233.08, 0.8, 0.35); tone(0.2, 246.94, 0.35, 0.35); } },
    warn: { dur: 0.45, lv: 0.4, gap: 300, make: (o) => { ring(o, 0, 0.8, 880, 0.06); ring(o, 0.2, 0.8, 880, 0.06); } },
  };
  function synthUI(kind, seed) { const p = UI[kind] || UI.click, r = rng(seed), o = new Float32Array((p.dur * SR) | 0); p.make(o, r); return finish(o, p.lv); }
  function synthRadio(seed, dur = 0.5) {
    const r = rng(seed), n = Math.max(1, (dur * SR) | 0), o = new Float32Array(n), f = new SVF(); f.set(1700, 0.9);
    crack(o, r, 0, 0.9, 2, 800); blast(o, r, 0.002, 0.6, 0.02, 3000, 1200, { att: 0.002 });
    const s1 = (0.015 * SR) | 0, s2 = Math.max(s1 + 1, n - ((0.06 * SR) | 0)), flut = 0.5 + r() * 2;
    for (let i = s1; i < s2; i++) {
      const t = i / SR; const sp = r() < 0.0025 ? (r() * 2 - 1) * 3 : 0; f.run(r() * 2 - 1 + sp);
      o[i] += f.bp * 0.7 * (0.3 + 0.7 * Math.exp(-t / 0.12)) * (0.8 + 0.2 * Math.sin(TAU * flut * t)) * fadeIn(t, 0.01);
    }
    const e = Math.max(0, dur - 0.055); crack(o, r, e, 0.7, 2.5, 1000); blast(o, r, e + 0.003, 0.35, 0.035, 2600, 900, { att: 0.002 });
    return finish(o, 0.5);
  }
  function synthSiren(seed) {
    const r = rng(seed), n = (4.4 * SR) | 0, o = new Float32Array(n); let ph = 0, lag = 430, lp = 0; const k = 1 - Math.exp(-TAU * 1800 / SR);
    for (let i = 0; i < n; i++) {
      const t = i / SR, tgt = 430 + 330 * (0.5 - 0.5 * Math.cos(TAU * t / 2.2)); lag += (tgt - lag) * 0.0008; ph += TAU * lag / SR;
      let y = 0; for (let h = 1; h <= 7; h++) y += Math.sin(h * ph) / Math.pow(h, 1.2);
      lp += k * (y - lp); o[i] = (lp + (r() * 2 - 1) * 0.03) * (0.9 + 0.1 * Math.sin(TAU * 5.5 * t)) * Math.min(fadeIn(t, 0.4), 1) * Math.min(1, (4.4 - t) / 0.6);
    }
    return finish(o, 0.6);
  }
  function synthJericho(seed) {
    const r = rng(seed), n = (2.6 * SR) | 0, o = new Float32Array(n); let ph = 0, lp = 0; const k = 1 - Math.exp(-TAU * 3200 / SR);
    for (let i = 0; i < n; i++) {
      const t = i / SR, f = 520 + 560 * Math.pow(t / 2.6, 1.3) + 22 * Math.sin(TAU * 7 * t); ph += TAU * f / SR;
      let y = 0; for (let h = 1; h <= 6; h++) y += Math.sin(h * ph + 0.3 * h) / h;
      lp += k * (y - lp); o[i] = (lp + (r() * 2 - 1) * 0.05) * Math.min(1, t / 0.25) * Math.min(1, (2.6 - t) / 0.35) * (0.6 + 0.4 * t / 2.6);
    }
    return finish(o, 0.6);
  }
  function synthBoom(seed) {
    const r = rng(seed), o = new Float32Array((1.8 * SR) | 0);
    [[0, 1], [0.11, 0.8]].forEach(([at, a]) => { nwave(o, at, a * 0.8, 8); fried(o, at, a, 12, 1.1, 1500); thump(o, at, a * 0.9, 55, 30, 0.25); });
    roll(o, r, [[0.05, 1]], 0.4, 0.6, 300, 0.8, 0.05);
    return finish(o, 0.88, 2);
  }

  // ---------------------------------------------------------------- Natur
  function synthBird(idx, seed) {
    const r = rng(seed * 7 + idx * 131 + 1), o = new Float32Array((1.4 * SR) | 0); let t = 0.02, f;
    switch (idx % 6) {
      case 0: f = 3200 + r() * 1200; for (let k = 0, m = 6 + ((r() * 5) | 0); k < m; k++) { chirp(o, t, 0.6, f * (1 + k * 0.03), f * 1.25, 0.05); t += 0.075; } break;
      case 1: f = 3800 + r() * 800; chirp(o, t, 0.6, f, f * 0.6, 0.28); chirp(o, t + 0.35, 0.5, f * 0.9, f * 0.55, 0.3); break;
      case 2: for (let k = 0; k < 3; k++) { chirp(o, t, 0.6, 2800, 4200, 0.09); chirp(o, t + 0.11, 0.5, 4000, 3000, 0.08); t += 0.32; } break;
      case 3: for (let k = 0; k < 9; k++) { f = 2500 + r() * 3000; chirp(o, t, 0.5, f, f * (0.7 + r() * 0.7), 0.04 + r() * 0.06); t += 0.07 + r() * 0.05; } break;
      case 4: chirp(o, t, 0.7, 760, 620, 0.22, 0.15); chirp(o, t + 0.3, 0.7, 620, 500, 0.26, 0.15); break;
      default: for (let k = 0; k < 2; k++) { const s0 = ((t + k * 0.4) * SR) | 0, len = (0.3 * SR) | 0; let ph = 0; for (let i = 0; i < len && s0 + i < o.length; i++) { const u = i / len, ff = 520 - 130 * u; ph += TAU * ff / SR; let y = 0; for (let h = 1; h <= 8; h++) y += Math.sin(h * ph) / h; o[s0 + i] += y * Math.sin(Math.PI * u) * (0.7 + 0.3 * Math.sin(TAU * 70 * u * 0.3)); } }
    }
    return finish(o, 0.45);
  }
  function synthOwl(seed) {
    const o = new Float32Array((1.7 * SR) | 0);
    [[0.05, 400, 0.4], [0.6, 360, 0.5]].forEach(([at, f, d]) => chirp(o, at, 0.8, f * 1.03, f * 0.95, d, 0.3));
    return finish(o, 0.4);
  }
  function synthAmb(kind, seed) {
    const r = rng(seed + 11), o = new Float32Array(kind === 'cricket' ? SR * 4 : SR * 6);
    if (kind === 'wind') { const n = o.length, a = 1 - Math.exp(-TAU * 700 / SR), x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = r() * 2 - 1;
      for (let p = 0; p < 3; p++) { let s = 0; for (let q = 0; q < 2; q++) for (let i = 0; i < n; i++) { s += a * (x[i] - s); if (q === 1) o[i] = s; } for (let i = 0; i < n; i++) x[i] = o[i]; } return finish(o, 0.8); }
    if (kind === 'rain') { const n = o.length, a1 = 1 - Math.exp(-TAU * 900 / SR), a2 = 1 - Math.exp(-TAU * 9000 / SR); let s1 = 0, s2 = 0;
      for (let q = 0; q < 2; q++) for (let i = 0; i < n; i++) { const x = r() * 2 - 1 + (r() < 0.002 ? (r() * 2 - 1) * 4 : 0); s1 += a1 * (x - s1); s2 += a2 * (x - s2); if (q === 1) o[i] = s2 - s1; } return finish(o, 0.8); }
    const n = o.length;
    for (let c = 0; c < 5; c++) {
      const rate = 6 + c, f = 4200 + c * 170 + r() * 60, ph0 = r(), a = 0.5 - c * 0.05;
      for (let g = 0; g < rate * 4; g++) { const gt = ((g + ph0) / rate) % 4;
        for (let pl = 0; pl < 4; pl++) { const s0 = ((gt + pl * 0.022) * SR) | 0, L = (0.011 * SR) | 0; for (let i = 0; i < L; i++) o[(s0 + i) % n] += a * Math.sin(TAU * f * i / SR) * Math.pow(Math.sin(Math.PI * i / L), 2); } }
    }
    return finish(o, 0.5);
  }

  // ---------------------------------------------------------------- Impulsantworten (Faltungshall, Außenraum)
  function genIR(sr, longIR, seed, len) {
    const L = len || (longIR ? 2.8 : 0.5), n = (L * sr) | 0, tauD = longIR ? 0.5 : 0.09, pd = longIR ? 0.03 : 0.004, ch = [new Float32Array(n), new Float32Array(n)], r = rng(seed);
    for (let c = 0; c < 2; c++) {
      const o = ch[c]; let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr; if (t < pd) continue;
        const fc = longIR ? 5000 * Math.pow(0.1, t / L) : 7000 * Math.pow(0.25, t / L), a = 1 - Math.exp(-TAU * fc / sr);
        lp += a * ((r() * 2 - 1) - lp); o[i] = lp * Math.exp(-(t - pd) / tauD) * Math.min(1, (t - pd) / 0.015) * Math.min(1, (L - t) / (L * 0.15));
      }
      const taps = longIR ? [0.12, 0.21, 0.37, 0.55, 0.8] : [0.008, 0.013, 0.021, 0.034, 0.047, 0.06, 0.075];
      taps.forEach((tt, k) => { const s0 = ((tt * (1 + (r() - 0.5) * 0.2)) * sr) | 0, a = (longIR ? 0.5 : 1.2) * Math.exp(-k * 0.35) * (r() < 0.5 ? -1 : 1); for (let j = 0; j < 8 && s0 + j < n; j++) o[s0 + j] += a * Math.exp(-j / 3) * (longIR ? 0.4 : 0.6); });
    }
    return ch;
  }

  // ---------------------------------------------------------------- Auflösung von kind-Namen
  const ALIAS = { machinegun: 'mg', gun: 'rifle', tank: 'cannon', mp40: 'ww2_smg', thompson: 'ww2_smg', ak47: 'ak', ak74: 'ak', rocket: 'rocket_salvo', katyusha: 'rocket_salvo', pak: 'tank75', mg3: 'mg42', maxim: 'browning', m1919: 'browning', browning50: 'hmg', m2: 'hmg', kord: 'dshk', mosin: 'ww2_rifle', enfield: 'ww2_rifle', karabiner: 'k98' };
  const kindCache = new Map();
  function resolveShot(k) {
    if (SHOT[k]) return k; let v = kindCache.get('s' + k); if (v) return v; const s = String(k == null ? '' : k).toLowerCase();
    if (SHOT[s]) v = s; else if (ALIAS[s]) v = ALIAS[s];
    else if (/howitz|artill|arty|haubitz/.test(s)) v = 'howitzer'; else if (/mortar|moerser|granatw/.test(s)) v = 'mortar';
    else if (/rocket|katyusha|grad|salvo|werfer/.test(s)) v = 'rocket_salvo'; else if (/atgm|atgw|javelin|konkurs|milan|\btow\b/.test(s)) v = 'atgm';
    else if (/rpg|panzerfaust|panzerschreck/.test(s)) v = 'rpg'; else if (/bazooka/.test(s)) v = 'bazooka'; else if (/missile|sam|stinger|lenkwaffe/.test(s)) v = 'missile';
    else if (/88/.test(s)) v = 'tank88'; else if (/75|76/.test(s)) v = 'tank75'; else if (/tank|cannon|kanone|at_gun|panzer/.test(s)) v = 'cannon';
    else if (/flak|\baa\b/.test(s)) v = 'flak'; else if (/sniper|scharf/.test(s)) v = 'sniper'; else if (/dshk|hmg|heavy|\.50|12[,.]7/.test(s)) v = 'dshk';
    else if (/mg ?42|mg ?3\b/.test(s)) v = 'mg42'; else if (/smg|\bmp\d|pps|thompson/.test(s)) v = /ww2/.test(s) ? 'ww2_smg' : 'smg'; else if (/mg|machine/.test(s)) v = /ww2/.test(s) ? 'ww2_mg' : 'mg';
    else if (/pistol|handgun|revolver/.test(s)) v = 'pistol'; else if (/nade|grenade/.test(s)) v = 'grenade'; else v = 'rifle';
    kindCache.set('s' + k, v); return v;
  }
  function resolveEngine(k) {
    if (ENG[k]) return k; let v = kindCache.get('e' + k); if (v) return v; const s = String(k == null ? '' : k).toLowerCase();
    if (ENG[s]) v = s; else if (/heli|rotor|hubschr/.test(s)) v = 'heli'; else if (/jet|fighter|bomber|jager/.test(s)) v = 'jet'; else if (/prop|plane|flugz|aircraft/.test(s)) v = 'prop_plane';
    else if (/fpv|quad/.test(s)) v = 'fpv'; else if (/shahed|loiter|drone|kamikaze|uav/.test(s)) v = 'shahed'; else if (/boat|ship|schiff|boot/.test(s)) v = 'boat';
    else if (/jeep|kuebel|kubel/.test(s)) v = 'jeep_ww2'; else if (/ww2.*(tank|track)|(tank|track).*ww2|panzer/.test(s)) v = 'tank_ww2'; else if (/truck|lkw/.test(s)) v = 'truck';
    else if (/wheel|apc|btr|rad/.test(s)) v = 'wheeled'; else v = 'tracked';
    kindCache.set('e' + k, v); return v;
  }

  // Einheitlicher Einstieg (Haupt-Thread und Worker): Klangtyp + Schlüssel + Seed -> Float32Array (32 kHz, mono)
  function make(type, key, seed, arg) {
    switch (type) {
      case 'shot': return synthShot(key, seed, false);
      case 'shotf': return synthShot(key, seed, true);
      case 'expl': return synthExplosion(+key[0], seed, key[1] || 'g');
      case 'splash': return synthSplash(+key, seed);
      case 'eng': return synthEngine(key, seed);
      case 'squeal': return synthSqueal(seed);
      case 'whistle': return synthWhistle(key, seed);
      case 'impact': return synthImpact(key, seed);
      case 'shout': return synthShout(+key, seed);
      case 'ui': return synthUI(key, seed);
      case 'radio': return synthRadio(seed, arg || 0.5);
      case 'siren': return synthSiren(seed);
      case 'boom': return synthBoom(seed);
      case 'jericho': return synthJericho(seed);
      case 'bird': return synthBird(+key, seed);
      case 'owl': return synthOwl(seed);
      default: return synthAmb(key, seed);
    }
  }
  return { make, hashStr, genIR, resolveShot, resolveEngine, explClass, SHOT, EXPL, ENG, UI, WHISTLE, WORDS, synthShot, synthExplosion, synthSplash, synthEngine, synthUI, synthRadio, synthSiren, synthBoom, synthBird, synthOwl, synthAmb, synthWhistle, synthImpact, synthShout };
}

const K = synthKernel();
const { SHOT, EXPL, ENG, UI, WHISTLE, resolveShot, resolveEngine, explClass, hashStr } = K;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const SHOT_KINDS = Object.keys(SHOT);
export const ENGINE_KINDS = Object.keys(ENG);

// Für Offline-Tests/Tools: reine Sample-Erzeugung ohne WebAudio
export const synth = {
  shot: (kind, seed = 1, far = false) => K.synthShot(resolveShot(kind), seed, far), explosion: (cls, seed = 1, air = false) => K.synthExplosion(cls, seed, air === true ? 'a' : air || 'g'),
  splash: (cls, seed = 1) => K.synthSplash(cls, seed), engine: (kind, seed = 1) => K.synthEngine(resolveEngine(kind), seed), ui: (kind, seed = 1) => K.synthUI(kind, seed),
  radio: (seed = 1, dur = 0.5) => K.synthRadio(seed, dur), siren: (seed = 1) => K.synthSiren(seed), boom: (seed = 1) => K.synthBoom(seed), bird: (i, seed = 1) => K.synthBird(i, seed),
  owl: (seed = 1) => K.synthOwl(seed), amb: (k, seed = 1) => K.synthAmb(k, seed), whistle: (k = 's', seed = 1) => K.synthWhistle(k, seed), impact: (k = 'ricochet', seed = 1) => K.synthImpact(k, seed),
  shout: (i = 0, seed = 1) => K.synthShout(i, seed),
};

// Fernkampf je Epoche: k = Waffe (oder '_expl'), n = Anzahl (Schüsse bzw. Feuerstöße), gap = Abstand s, w = Gewicht
const ERA_FAR = {
  ww1: [{ k: 'howitzer', n: [1, 3], gap: [0.6, 2.5], w: 0.6 }, { k: 'browning', n: [1, 2], gap: [0.8, 1.5], w: 0.2 }, { k: '_expl', n: [1, 2], gap: [0.3, 1], w: 0.2 }],
  ww2: [{ k: 'howitzer', n: [1, 3], gap: [0.6, 2.5], w: 0.3 }, { k: 'mg42', n: [1, 3], gap: [0.7, 1.4], w: 0.2 }, { k: 'ww2_mg', n: [1, 2], gap: [0.8, 1.5], w: 0.1 }, { k: 'k98', n: [2, 6], gap: [0.3, 1.2], w: 0.15 }, { k: 'tank75', n: [1, 2], gap: [1, 3], w: 0.1 }, { k: '_expl', n: [1, 2], gap: [0.3, 1], w: 0.15 }],
  afghan: [{ k: 'ak', n: [1, 3], gap: [0.4, 1], w: 0.35 }, { k: 'pkm', n: [1, 2], gap: [0.8, 1.4], w: 0.2 }, { k: 'dshk', n: [1, 2], gap: [0.9, 1.5], w: 0.1 }, { k: 'rpg', n: [1, 1], gap: [1, 1], w: 0.1 }, { k: 'mortar', n: [1, 3], gap: [0.8, 2], w: 0.1 }, { k: '_expl', n: [1, 2], gap: [0.3, 1], w: 0.15 }],
  modern: [{ k: 'autocannon', n: [1, 2], gap: [0.8, 1.6], w: 0.2 }, { k: 'mg', n: [1, 3], gap: [0.7, 1.3], w: 0.3 }, { k: 'rifle', n: [2, 5], gap: [0.3, 0.9], w: 0.2 }, { k: 'howitzer', n: [1, 3], gap: [0.6, 2.5], w: 0.15 }, { k: 'mortar', n: [1, 3], gap: [0.8, 2], w: 0.05 }, { k: '_expl', n: [1, 2], gap: [0.3, 1], w: 0.1 }],
};

// =====================================================================================
export class Audio {
  constructor() {
    this.ctx = null;
    this.volume = 0.7;
    this.listener = { x: 0, z: 0, zoom: 60, yaw: 0 };
    this.lastPlay = {};
    this.bank = new Map();
    this.engines = new Map();
    this.amb = { night: false, season: 'summer', era: 'modern', intensity: 0.5, rain: 0 };
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    this.mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent || '');
    this.maxEngines = this.mobile ? 5 : 8;
    const m = this.mobile;
    // Stimmen je Kategorie: w Waffen · x Explosionen · i Treffer/Pfeifen · h Rufe · u UI · r Funk · a Alarm · v Einzel-Fahrzeug · f Ferne/Natur
    this.cats = { w: this._cat(m ? 10 : 16), x: this._cat(m ? 5 : 8), i: this._cat(m ? 3 : 6), h: this._cat(m ? 1 : 2), u: this._cat(6), r: this._cat(2), a: this._cat(m ? 4 : 6), v: this._cat(4), f: this._cat(m ? 8 : 16) };
    this.maxVoices = m ? 26 : 48;                    // V6-D: Gesamtgrenze (Handy-CPU)
    this.genMs = 0; this.workerMs = 0; this.drops = 0; this.debug = false; this.manual = false; this._base = 0; this._lastMaint = 0; this._next = { bird: 0, owl: 0, far: 0 };
    this._seq = new Map(); this._pend = new Map(); this._queue = []; this._worker = null; this._wcb = new Map(); this._wid = 0;
  }
  _cat(max) { return { n: 0, max, list: [] }; }
  _now() { return this.ctx.currentTime + this._base; }  // _base nur für Offline-Tests
  _ok() { const c = this.ctx; return !!c && (this.manual || c.state === 'running'); }
  _err(e) { if (this.debug) throw e; if (!this._warned) { this._warned = true; console.warn('[audio]', e); } }

  // ------------------------------------------------------------------ Aufbau
  init(extCtx) {
    if (this.ctx) { if (this.ctx.resume && this.ctx.state === 'suspended' && !this.manual) this.ctx.resume(); return; }
    let c = extCtx;
    if (!c) { const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); if (!AC) return; try { c = new AC(); } catch (e) { return; } }
    this.ctx = c; this.manual = !!extCtx;
    try { this._build(); } catch (e) { console.warn('[audio] init fehlgeschlagen', e); this.ctx = null; return; }
    if (!this.manual) {
      this._timer = setInterval(() => this._tick(), 400);
      this._startWorker();
      for (const w of this._warmList()) this._request(w[0], w[1], true);
      this._idleT = setTimeout(() => this._idle(), 600);
    }
    this.ambient();
  }
  _build() {
    const c = this.ctx, g = (v) => { const n = c.createGain(); n.gain.value = v; return n; };
    this.out = g(this.volume); this.master = this.out; this.out.connect(c.destination);
    const lim = c.createWaveShaper(), curve = new Float32Array(2049), Kc = 1.3, ceil = 0.89;      // Soft-Clip: nie über -1 dBFS
    for (let i = 0; i < curve.length; i++) { const x = i / 1024 - 1; curve[i] = ceil * Math.tanh(Kc * x) / Math.tanh(Kc); }
    lim.curve = curve; if (!this.mobile) lim.oversample = '2x'; lim.connect(this.out);
    const brick = c.createDynamicsCompressor();                                                     // V6-D: Limiter (schnell, hohe Ratio)
    brick.threshold.value = -5; brick.knee.value = 2; brick.ratio.value = 20; brick.attack.value = 0.001; brick.release.value = 0.12; brick.connect(lim);
    const comp = c.createDynamicsCompressor();                                                      // Glue-Kompressor (Gefechts-„Dichte“)
    comp.threshold.value = -18; comp.knee.value = 8; comp.ratio.value = 3.5; comp.attack.value = 0.006; comp.release.value = 0.22; comp.connect(brick);
    this.comp = comp; this.brick = brick;
    let head = comp;
    if (this.mobile) { const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 70; hp.Q.value = 0.6; hp.connect(comp); head = hp; }   // Handy-Lautsprecher: Tiefbass spart Headroom
    this.pre = g(0.85); this.pre.connect(head);
    const bus = {}; this.bus = bus;
    for (const [k, v] of [['weap', 1], ['expl', 1], ['veh', 0.8], ['amb', 0.7], ['ui', 0.6], ['vox', 0.8]]) { bus[k] = g(v); bus[k].connect(this.pre); }
    this.ambLevel = 0.7;
    // Funkbus: Telefon-Bandpass + leichte Verzerrung
    const rin = g(0.7), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), ws = c.createWaveShaper(), rc = new Float32Array(257);
    hp.type = 'highpass'; hp.frequency.value = 320; lp.type = 'lowpass'; lp.frequency.value = 3400;
    for (let i = 0; i < 257; i++) { const x = i / 128 - 1; rc[i] = Math.tanh(2.2 * x) / Math.tanh(2.2); } ws.curve = rc;
    rin.connect(hp); hp.connect(lp); lp.connect(ws); ws.connect(this.pre); bus.radio = rin;
    // Faltungshall: kurze Außen-Reflexion + lange Ferne (Handy: kürzere lange IR)
    this.revIn = g(1); const revOut = g(0.7); revOut.connect(this.pre);
    const mkIR = (isLong, seed, len) => { const d = K.genIR(c.sampleRate, isLong, seed, len), b = c.createBuffer(2, d[0].length, c.sampleRate); b.getChannelData(0).set(d[0]); b.getChannelData(1).set(d[1]); return b; };
    const cs = c.createConvolver(); cs.buffer = mkIR(false, 5); const ss = g(0.5); this.revIn.connect(ss); ss.connect(cs); cs.connect(revOut);
    const cl = c.createConvolver(); cl.buffer = mkIR(true, 9, this.mobile ? 2.0 : 2.8); const sl = g(0.8); this.revIn.connect(sl); sl.connect(cl); cl.connect(revOut);
    this.hasPan = typeof c.createStereoPanner === 'function';
  }
  setVolume(v) { this.volume = v; if (this.out) this.out.gain.value = v; }

  // ------------------------------------------------------------------ Sample-Bank (Worker bzw. Leerlauf)
  _startWorker() {
    try {
      if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return;
      const src = 'const K=(' + synthKernel.toString() + ')();\nonmessage=(e)=>{const m=e.data,t0=performance.now();let d=null;try{d=K.make(m.type,m.key,m.seed,m.arg);}catch(err){}' +
        'if(d)postMessage({id:m.id,d,ms:performance.now()-t0},[d.buffer]);else postMessage({id:m.id,d:null,ms:0});};';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), w = new Worker(url);
      this._worker = w; this._wOk = false;
      w.onmessage = (e) => { this._wOk = true; const m = e.data, cb = this._wcb.get(m.id); this._wcb.delete(m.id); this.workerMs += m.ms || 0; if (cb) cb(m.d); };
      w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); this._workerFail(); };
      // Worker antwortet nicht (z. B. CSP) -> Leerlauf-Erzeugung. Mehrfach prüfen: ein beschäftigter Haupt-Thread (Missionsstart)
      // stellt Antworten verspätet zu – erst nach 12 Prüfungen im Abstand von je >= 0,4 s ohne Antwort aufgeben.
      let tries = 0, last = performance.now();
      const chk = () => { if (this._worker !== w || this._wOk) return; const n = performance.now(); if (n - last >= 400) tries++; last = n;
        if (tries >= 12 && this._wcb.size) this._workerFail(); else setTimeout(chk, 500); };
      setTimeout(chk, 4000);
    } catch (e) { this._worker = null; }
  }
  _workerFail() {
    const w = this._worker; this._worker = null; try { if (w) w.terminate(); } catch (e) { /* */ }
    const cbs = [...this._wcb.values()]; this._wcb.clear(); for (const cb of cbs) cb(null);
  }
  _seed(type, key) { const id = type + ':' + key, n = this._seq.get(id) || 0; this._seq.set(id, n + 1); return hashStr(type + key) + n * 7919 + 1; }
  _buf(d) { const b = this.ctx.createBuffer(1, d.length, SR); if (b.copyToChannel) b.copyToChannel(d, 0); else b.getChannelData(0).set(d); return b; }
  _make(type, key, arg) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const b = this._buf(K.make(type, key, this._seed(type, key), arg));
    this.genMs += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0; return b;
  }
  _add(type, key, b) { const id = type + ':' + key; let arr = this.bank.get(id); if (!arr) { arr = []; this.bank.set(id, arr); } arr.push(b); }
  // asynchron eine weitere Variante erzeugen (Worker, sonst Leerlauf-Warteschlange)
  _request(type, key, force, cb, urgent) {
    const id = type + ':' + key; if (!this.ctx || this.manual || (!force && (this._pend.get(id) || this._queue.some((q) => q[0] === type && q[1] === key)))) { if (cb) cb(); return; }
    const unpend = () => { const n = (this._pend.get(id) || 1) - 1; if (n > 0) this._pend.set(id, n); else this._pend.delete(id); };
    if (this._worker) {
      this._pend.set(id, (this._pend.get(id) || 0) + 1);
      const mid = ++this._wid; this._wcb.set(mid, (d) => { unpend(); if (d && this.ctx) { try { this._add(type, key, this._buf(d)); } catch (e) { this._err(e); } } else if (!d) this._queue.push([type, key]); if (cb) cb(); });
      try { this._worker.postMessage({ id: mid, type, key, seed: this._seed(type, key) }); return; } catch (e) { this._wcb.delete(mid); unpend(); }
    }
    if (urgent) this._queue.unshift([type, key]); else this._queue.push([type, key]); if (cb) cb();
  }
  _idle() {   // Leerlauf-Erzeugung (nur ohne Worker): je Schritt ein Sample, im Gefecht seltener
    this._idleT = null; if (!this.ctx) return;
    const q = this._queue;
    while (q.length) {
      const [type, key] = q.shift(), arr = this.bank.get(type + ':' + key);
      if (arr && arr.length >= 4) continue;
      try { this._add(type, key, this._make(type, key)); } catch (e) { this._err(e); }
      break;
    }
    const busy = this.ctx && this._now() - (this._act || -9) < 2, ms = !q.length ? 400 : busy ? 350 : 60;
    const go = () => { this._idleT = 1; if (typeof requestIdleCallback === 'function') requestIdleCallback(() => this._idle(), { timeout: 1500 }); else this._idle(); };
    this._idleT = setTimeout(go, ms);
  }
  // Puffer holen. Spiel: fehlt ein Klang, wird er asynchron (Worker/Leerlauf) erzeugt und diesmal übersprungen –
  // nie Synthese mitten im Gefecht (Ausnahme: UI/Funk/Umgebung). Offline-Test (manual): synchron.
  _get(type, key, nv = 3, lazy = false) {
    if (this.mobile && nv > 2) nv = 2;
    const id = type + ':' + key, arr = this.bank.get(id), n = arr ? arr.length : 0;
    if (this.manual) {
      if (!n) { this._add(type, key, this._make(type, key)); while (this.bank.get(id).length < nv) this._add(type, key, this._make(type, key)); return this.bank.get(id)[(Math.random() * nv) | 0]; }
      return arr[(Math.random() * n) | 0];
    }
    if (n < nv && (n === 0 || Math.random() < 0.3)) this._request(type, key, false, null, n === 0);
    if (!n) {
      if (lazy || (type !== 'ui' && type !== 'radio' && type !== 'amb')) return null;
      const b = this._make(type, key); this._add(type, key, b); return b;
    }
    return arr[(Math.random() * n) | 0];
  }
  _warmList() {   // Vorberechnung (Worker bzw. Leerlauf), häufige Klänge zuerst; Rest bei Bedarf
    const L = [], mob = this.mobile, add = (type, key, nv) => { for (let i = 0; i < Math.min(nv, mob ? 2 : nv); i++) L.push([type, key]); };   // Handy: max. 2 Varianten (Speicher)
    ['click', 'ack'].forEach((k) => add('ui', k, 1));
    ['rifle', 'mg', 'ak', 'k98', 'mg42', 'ww2_mg', 'ww2_rifle'].forEach((k) => add('shot', k, 3)); add('expl', '0g', 2); add('expl', '1g', 3); add('expl', '2g', 2);
    ['cannon', 'tank75', 'pkm', 'tank88', 'howitzer', 'mortar', 'autocannon', 'ww2_smg'].forEach((k) => add('shot', k, 2));
    add('impact', 'ricochet', 2); add('impact', 'metal', 2); add('whistle', 's', 2); add('whistle', 'm', 1); add('expl', '1v', mob ? 1 : 2); add('expl', '2v', mob ? 1 : 2); add('expl', '2b', 1);
    (mob ? ['mg', 'mg42', 'tank75'] : ['rifle', 'mg', 'k98', 'mg42', 'cannon', 'tank75', 'howitzer', 'ww2_mg', 'ak', 'pkm', 'mortar']).forEach((k) => add('shotf', k, mob ? 1 : 2));
    for (let i = 0; i < 6; i++) add('bird', '' + i, 1); add('owl', 'o', 1);
    for (let i = 0; i < (mob ? 4 : 8); i++) add('shout', '' + i, 1);
    ['tracked', 'tank_ww2', 'truck', 'wheeled', 'jeep_ww2', 'heli', 'fpv', 'shahed', 'prop_plane', 'jet', 'boat'].forEach((k) => add('eng', k, 1)); add('squeal', 'q', mob ? 2 : 4);
    ['radio', 'siren', 'boom'].forEach((k) => add(k, k, 1)); ['obj', 'fail', 'warn', 'select', 'done'].forEach((k) => add('ui', k, 1));
    if (!mob) {
      ['flak', 'browning', 'mg34', 'ppsh', 'garand'].forEach((k) => add('shot', k, 2)); add('whistle', 'r', 1);
      ['pistol', 'smg', 'sniper', 'missile', 'dshk', 'hmg', 'rocket_salvo', 'rpg', 'bazooka', 'atgm', 'grenade'].forEach((k) => add('shot', k, 1));
      add('expl', '3g', 1); add('expl', '0a', 1); add('expl', '1a', 1); add('expl', '3v', 1); add('expl', '1b', 1); add('splash', '0', 1); add('splash', '1', 1);
    }
    return L;
  }

  // ------------------------------------------------------------------ Raum / Wiedergabe
  _sp(x, z) {
    if (x === undefined || x === null || !isFinite(x) || !isFinite(z)) return { g: 1, cut: 18000, pan: 0, wet: 0.1, delay: 0, dn: 0, d: 0 };
    const L = this.listener, dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz), R = 40 + L.zoom * 1.2, dn = d / R;
    if (dn > 2.6) return null;
    const zf = Math.min(1.25, 60 / Math.max(40, L.zoom * 0.8 + 20)), g = zf * Math.pow(1 - dn / 2.6, 1.5), yaw = L.yaw || 0;
    const rx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    return { g, d, dn, pan: clamp(rx / (R * 0.8), -0.9, 0.9), cut: Math.max(700, 18000 / (1 + dn * dn * 2.5 + dn * 1.5)), wet: Math.min(0.85, 0.1 + 0.5 * dn), delay: d > 25 ? Math.min(1.2, (d - 25) / 220) : 0 };
  }
  _throttle(key, ms) {
    const now = this._now() * 1000; if (this.lastPlay[key] !== undefined && now - this.lastPlay[key] < ms) return false;
    this.lastPlay[key] = now; return true;
  }
  _nodes(o) {   // Stimmenkette: gain -> lowpass -> pan -> Bus (+ Hall-Send)
    const c = this.ctx, vg = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(o.cut || 18000, c.sampleRate * 0.45); lp.Q.value = 0.5;
    vg.connect(lp); let tail = lp, pan = null;
    if (this.hasPan) { pan = c.createStereoPanner(); pan.pan.value = o.pan || 0; lp.connect(pan); tail = pan; }
    tail.connect(this.bus[o.bus]);
    let sg = null; if (o.wet > 0.01) { sg = c.createGain(); sg.gain.value = o.wet; lp.connect(sg); sg.connect(this.revIn); }
    return { vg, lp, pan, sg };
  }
  _kill(cat, v) { const i = cat.list.indexOf(v); if (i >= 0) { cat.list.splice(i, 1); cat.n = cat.list.length; } v.end = 0; try { const t = this._now(); v.vg.gain.cancelScheduledValues(t); v.vg.gain.setTargetAtTime(0, t, 0.01); v.src.stop(t + 0.06); } catch (e) { /* schon beendet */ } }
  _voices() { let n = 0; for (const k in this.cats) n += this.cats[k].n; return n + this.engines.size; }
  _play(buf, o) {
    if (!buf) return null;
    const c = this.ctx, cat = this.cats[o.cat || 'w']; let g = o.g; if (!(g > 0.012)) return null;
    const tn = this._now(); if (cat.n) { cat.list = cat.list.filter((v) => v.end > tn); cat.n = cat.list.length; }   // abgelaufene Stimmen austragen
    if (cat.n >= cat.max || (o.cat !== 'u' && o.cat !== 'r' && this._voices() >= this.maxVoices)) {   // Stimmenlimit: nur wenn lauter als die leiseste, diese ersetzen
      let mv = null; for (const v of cat.list) if (!mv || v.g < mv.g) mv = v;
      if (!mv || !(g > mv.g * 1.5)) { this.drops++; return null; }
      this._kill(cat, mv);
    }
    g *= 1 / Math.sqrt(1 + cat.n * 0.12);
    const t = this._now() + (o.delay || 0), src = c.createBufferSource(), nd = this._nodes(o); src.buffer = buf;
    if (o.rate) src.playbackRate.value = o.rate;
    if (o.rateTo) { src.playbackRate.setValueAtTime(o.rate || 1, t); src.playbackRate.linearRampToValueAtTime(o.rateTo, t + (o.dur || buf.duration)); }
    src.connect(nd.vg);
    if (o.env) { const dur = o.dur, a = o.env[0], rl = o.env[1]; nd.vg.gain.setValueAtTime(0, t); nd.vg.gain.linearRampToValueAtTime(g, t + a); nd.vg.gain.setValueAtTime(g, t + Math.max(a, dur - rl)); nd.vg.gain.linearRampToValueAtTime(0, t + dur); } else nd.vg.gain.value = g;
    const rt = o.dur ? o.dur : buf.duration / (o.rate || 1), v = { g, src, vg: nd.vg, end: t + rt + 0.05 }; cat.list.push(v); cat.n++;
    src.onended = () => { const i = cat.list.indexOf(v); if (i >= 0) { cat.list.splice(i, 1); cat.n = cat.list.length; } try { src.disconnect(); nd.vg.disconnect(); nd.lp.disconnect(); if (nd.pan) nd.pan.disconnect(); if (nd.sg) nd.sg.disconnect(); } catch (e) { /* egal */ } };
    if (o.dur) src.start(t, o.offset || 0, o.dur + 0.02); else src.start(t, o.offset || 0);
    return v;
  }
  _duck(a, hold) {
    if (!this.bus) return; const g = this.bus.amb.gain, t = this._now(); g.cancelScheduledValues(t); g.setTargetAtTime(this.ambLevel * a, t, 0.03); g.setTargetAtTime(this.ambLevel, t + hold, 0.4);
  }

  // ------------------------------------------------------------------ Waffen / Explosionen
  _shotPlay(k, sp, boost, cat, bus, extraDelay = 0, forceFar = false) {
    const P = SHOT[k], far = forceFar || sp.dn > 1.05;
    const buf = (far && this._get('shotf', k, 2, true)) || this._get('shot', k, P.nv || 3);
    const jit = 0.88 + Math.random() * 0.24;                                       // Variation je Schuss: Pegel, Tonhöhe, Filter
    return this._play(buf, { cat, bus, g: sp.g * boost * jit, cut: sp.cut * (0.88 + Math.random() * 0.24), pan: sp.pan, wet: sp.wet * (far ? 0.6 : 0.7), delay: sp.delay + extraDelay, rate: P.auto ? 0.97 + Math.random() * 0.06 : 0.94 + Math.random() * 0.12 });
  }
  shot(kind, x, z) {
    if (!this._ok()) return;
    try {
      const sp = this._sp(x, z); if (!sp || sp.g < 0.03) return;
      const k = resolveShot(kind), P = SHOT[k], gk = x === undefined ? '' : ((x / 30) | 0) + ',' + ((z / 30) | 0);
      if (!this._throttle('s' + k + gk, P.gap)) return;
      this._act = this._now(); this._shotPlay(k, sp, 1, 'w', 'weap');
      if (P.inf && sp.dn < 0.9 && Math.random() < 0.05 && this._throttle('shout', 2600)) this._shout(sp);   // V6-D: Zurufe in der Nähe
    } catch (e) { this._err(e); }
  }
  _shout(sp) {
    const i = (Math.random() * 8) | 0, buf = this._get('shout', '' + i, 1, true); if (!buf) return;
    this._play(buf, { cat: 'h', bus: 'vox', g: sp.g * (0.35 + Math.random() * 0.2), cut: Math.min(sp.cut, 6000), pan: clamp(sp.pan + (Math.random() - 0.5) * 0.3, -0.9, 0.9), wet: Math.min(0.9, sp.wet + 0.2), delay: sp.delay + 0.15 + Math.random() * 0.5, rate: 0.94 + Math.random() * 0.12 });
  }
  explosion(x, z, size = 1, type) {
    if (!this._ok()) return;
    try {
      const sp = this._sp(x, z); if (!sp || sp.g < 0.02) return;
      size = +size || 1; const cls = explClass(size), t = type === 'air' ? 'a' : type === 'vehicle' ? 'v' : type === 'building' ? 'b' : 'g';
      if (!this._throttle('x' + cls + t + (x === undefined ? '' : ((x / 40) | 0) + ',' + ((z / 40) | 0)), 60)) return;
      const buf = (t === 'g' ? null : this._get('expl', cls + t, 2, true)) || this._get('expl', cls + (t === 'a' ? 'a' : 'g'), 3);
      this._play(buf, { cat: 'x', bus: 'expl', g: sp.g * Math.min(1.2, 0.8 + 0.2 * size / EXPL[cls].c) * (0.9 + Math.random() * 0.2), cut: sp.cut, pan: sp.pan, wet: Math.min(0.9, sp.wet * 0.8 + 0.1), delay: sp.delay, rate: clamp(Math.pow(EXPL[cls].c / size, 0.12), 0.85, 1.15) * (0.96 + Math.random() * 0.08) });
      if ((cls >= 2 || t === 'v' || t === 'b') && sp.dn < 1.2) this._duck(0.45, 0.5 + cls * 0.3);
    } catch (e) { this._err(e); }
  }
  whistleLen(kind) { const k = this._wk(kind); return WHISTLE[k]; }
  _wk(kind) { const s = String(kind || ''); return /mortar|granatw|moerser/.test(s) ? 'm' : /rocket|salvo|grad|katy|werfer|tos/.test(s) ? 'r' : 's'; }
  incoming(x, z, kind) {   // V6-D: Anflug-Pfeifen; endet (inkl. Schall-Laufzeit) beim Einschlag
    if (!this._ok()) return;
    try {
      const sp = this._sp(x, z); if (!sp || sp.dn > 2) return;
      const k = this._wk(kind); if (!this._throttle('w' + k + ((x / 40) | 0) + ',' + ((z / 40) | 0), 350)) return;
      const buf = this._get('whistle', k, 2, true); if (!buf) return;
      this._play(buf, { cat: 'i', bus: 'expl', g: (0.3 + 0.7 * sp.g) * 0.45 * (0.85 + Math.random() * 0.3), cut: Math.max(sp.cut, 3500), pan: sp.pan * 0.6, wet: 0.25, delay: sp.delay });   // Tonhöhe fest: Länge = Flugzeit-Rest
    } catch (e) { this._err(e); }
  }
  impact(x, z, kind = 'ricochet') {   // V6-D: Querschläger / Treffer auf Panzerstahl
    if (!this._ok()) return;
    try {
      const sp = this._sp(x, z); if (!sp || sp.g < 0.05) return;
      const k = kind === 'metal' ? 'metal' : 'ricochet';
      if (!this._throttle('i' + k + ((x / 20) | 0) + ',' + ((z / 20) | 0), k === 'metal' ? 120 : 160)) return;
      this._play(this._get('impact', k, 3, true), { cat: 'i', bus: 'weap', g: sp.g * (k === 'metal' ? 0.9 : 0.45) * (0.8 + Math.random() * 0.4), cut: sp.cut, pan: sp.pan, wet: sp.wet, delay: sp.delay, rate: 0.9 + Math.random() * 0.2 });
    } catch (e) { this._err(e); }
  }
  splash(x, z, size = 1) {
    if (!this._ok()) return;
    try {
      const sp = this._sp(x, z); if (!sp || sp.g < 0.02) return; size = +size || 1; const cls = size < 0.8 ? 0 : size < 1.8 ? 1 : 2;
      if (!this._throttle('sp' + cls + (x === undefined ? '' : ((x / 30) | 0) + ',' + ((z / 30) | 0)), 80)) return;
      this._play(this._get('splash', '' + cls, 3), { cat: 'x', bus: 'expl', g: sp.g, cut: sp.cut, pan: sp.pan, wet: sp.wet, delay: sp.delay, rate: 0.95 + Math.random() * 0.1 });
    } catch (e) { this._err(e); }
  }
  drone(x, z) {   // FPV-Start: Surren mit steigender Drehzahl
    if (!this._ok()) return;
    try {
      const sp = this._sp(x, z); if (!sp || sp.g < 0.05 || !this._throttle('drone', 200)) return;
      this._play(this._get('eng', 'fpv', 1), { cat: 'v', bus: 'veh', g: sp.g * 0.45, cut: sp.cut, pan: sp.pan, wet: sp.wet * 0.7, delay: sp.delay, rate: 0.75 + Math.random() * 0.1, rateTo: 1.25 + Math.random() * 0.2, offset: Math.random() * 0.5, dur: 1.4, env: [0.12, 0.6] });
    } catch (e) { this._err(e); }
  }
  siren() {
    if (!this._ok() || !this._throttle('siren', 3000)) return;
    try { this._play(this._get('siren', 'wail', 1), { cat: 'a', bus: 'amb', g: 0.55, cut: 9000, wet: 0.5 }); } catch (e) { this._err(e); }
  }
  jericho(x, z) {   // Sirenenheulen eines Sturzkampfbombers (V3-A)
    if (!this._ok() || !this._throttle('jericho', 1500)) return;
    try {
      const sp = this._sp(x, z); if (!sp || sp.g < 0.03) return;
      this._play(this._get('jericho', 's', 1), { cat: 'v', bus: 'veh', g: sp.g * 0.9, cut: sp.cut, pan: sp.pan, wet: sp.wet, delay: sp.delay });
    } catch (e) { this._err(e); }
  }
  boom() {   // Überschallknall
    if (!this._ok() || !this._throttle('boom', 200)) return;
    try { this._play(this._get('boom', 'b', 2), { cat: 'x', bus: 'expl', g: 0.9, cut: 12000, wet: 0.4 }); this._duck(0.5, 0.6); } catch (e) { this._err(e); }
  }

  // ------------------------------------------------------------------ UI / Funk
  ui(kind = 'click') {
    if (!this._ok()) return;
    try {
      const k = UI[kind] ? kind : kind === 'radio' ? 'radio' : 'click';
      if (k === 'radio') { if (!this._throttle('radio', 120)) return; this._play(this._get('radio', 'radio', 3), { cat: 'r', bus: 'radio', g: 0.8, wet: 0 }); return; }
      if (!this._throttle('ui' + k, UI[k].gap)) return;
      this._play(this._get('ui', k, 1), { cat: 'u', bus: 'ui', g: 0.9, rate: 0.98 + Math.random() * 0.04, wet: k === 'obj' ? 0.35 : k === 'fail' ? 0.25 : k === 'click' || k === 'select' ? 0 : 0.1 });
    } catch (e) { this._err(e); }
  }
  radio(dur = 1.2) {   // Funkspruch-Hintergrund (Rauschen + Klick am Anfang/Ende), dur in s
    if (!this._ok()) return;
    try {
      dur = clamp(+dur || 1.2, 0.2, 8);
      const play = (d) => { if (d && this.ctx) this._play(this._buf(d), { cat: 'r', bus: 'radio', g: 0.7, wet: 0 }); };
      if (this._worker && this._wOk && !this.manual) {   // V6-D: lange Funk-Samples im Worker (kein Ruckeln)
        const mid = ++this._wid; this._wcb.set(mid, play);
        this._worker.postMessage({ id: mid, type: 'radio', key: 'r', seed: (Math.random() * 1e9) | 0, arg: dur }); return;
      }
      play(K.synthRadio((Math.random() * 1e9) | 0, dur));
    } catch (e) { this._err(e); }
  }

  // ------------------------------------------------------------------ Motoren
  engine(id, kind, x, z, speed) {
    if (!this._ok()) return;
    try {
      const now = this._now(); let e = this.engines.get(id);
      if (!e) { e = { id, kind: resolveEngine(kind), v: null, pd: -1, pt: now, dop: 1 }; this.engines.set(id, e); } else if (kind !== e.k0) e.kind = resolveEngine(kind);
      e.k0 = kind; e.x = x; e.z = z; e.speed = speed === undefined ? 0.5 * ENG[e.kind].vmax : +speed || 0; e.seen = now;
      if (now - this._lastMaint > 0.1) this._engMaint();
    } catch (err) { this._err(err); }
  }
  _engDrop(e) {
    const v = e.v; e.v = null; if (!v) return;
    try { const t = this._now(); v.vg.gain.cancelScheduledValues(t); v.vg.gain.setTargetAtTime(0, t, 0.08); v.src.stop(t + 0.5); } catch (err) { /* egal */ }
  }
  stopEngine(id) { const e = this.engines.get(id); if (e) { this._engDrop(e); this.engines.delete(id); } }
  stopAllEngines() { for (const e of this.engines.values()) this._engDrop(e); this.engines.clear(); }
  _engMaint() {
    const now = this._now(), t = this._now(), list = []; this._lastMaint = now;
    for (const [id, e] of this.engines) {
      if (now - e.seen > 0.6) { this._engDrop(e); this.engines.delete(id); continue; }
      e.sp = this._sp(e.x, e.z); e.score = e.sp ? e.sp.g : 0; list.push(e);
    }
    list.sort((a, b) => b.score - a.score);
    for (let i = 0; i < list.length; i++) {
      const e = list[i], sp = e.sp;
      if (i >= this.maxEngines || e.score < 0.02) { if (e.v) this._engDrop(e); e.pd = -1; continue; }
      const E = ENG[e.kind], s = clamp(e.speed / E.vmax, 0, 1.4), sc = Math.min(s, 1);
      let dop = 1; if (e.pd >= 0 && now > e.pt + 0.05) { const vr = (sp.d - e.pd) / (now - e.pt); dop = clamp(1 - vr / 1000, 0.93, 1.07); } e.pd = sp.d; e.pt = now;
      const rate = (E.r0 + (E.r1 - E.r0) * Math.pow(sc, 0.8)) * dop, gain = E.g * (E.air ? 0.7 + 0.3 * sc : 0.35 + 0.65 * sc) * sp.g;
      if (!e.v) {
        const buf = this._get('eng', e.kind, 1, true); if (!buf) continue;
        const c = this.ctx, src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.playbackRate.value = rate;
        const nd = this._nodes({ bus: 'veh', cut: sp.cut, pan: sp.pan, wet: sp.wet * 0.8 }); nd.vg.gain.value = 0; src.connect(nd.vg); src.start(t, Math.random() * 2);
        const v = { src, vg: nd.vg, lp: nd.lp, pan: nd.pan, sg: nd.sg, nd };
        src.onended = () => { try { src.disconnect(); nd.vg.disconnect(); nd.lp.disconnect(); if (nd.pan) nd.pan.disconnect(); if (nd.sg) nd.sg.disconnect(); } catch (err) { /* egal */ } };
        e.v = v;
      }
      const v = e.v;
      if ((e.kind === 'tank_ww2' || e.kind === 'tracked') && sc > 0.15 && sp.dn < 1.1 && Math.random() < (e.kind === 'tank_ww2' ? 0.07 : 0.035) * sc) {   // V6-D: Kettenquietschen, unregelmäßig
        const q = this._get('squeal', 'q', 4, true);
        if (q) this._play(q, { cat: 'v', bus: 'veh', g: gain * (0.5 + Math.random() * 0.5), cut: sp.cut, pan: sp.pan, wet: sp.wet * 0.8, delay: sp.delay, rate: 0.85 + Math.random() * 0.3 });
      }
      v.src.playbackRate.setTargetAtTime(rate, t, 0.1); v.vg.gain.setTargetAtTime(gain, t, 0.12); v.lp.frequency.setTargetAtTime(Math.min(sp.cut, this.ctx.sampleRate * 0.45), t, 0.1);
      if (v.pan) v.pan.pan.setTargetAtTime(sp.pan, t, 0.1); if (v.sg) v.sg.gain.setTargetAtTime(sp.wet * 0.8, t, 0.1);
    }
  }

  // ------------------------------------------------------------------ Umgebung
  ambient() {
    if (!this.ctx || this._ambOn) return; this._ambOn = true;
    if (this._worker && !this.manual) {   // V6-D: Umgebungsschleifen im Worker erzeugen (kein Ruckeln beim ersten Klick)
      let left = 3; const done = () => { if (--left === 0) this._ambBuild(); };
      for (const k of ['wind', 'cricket', 'rain']) this._request('amb', k, true, done);
    } else this._ambBuild();
  }
  _ambBuild() {
    try {
      const c = this.ctx, mkLoop = (key, gain) => { const src = c.createBufferSource(); src.buffer = this._get('amb', key, 1); src.loop = true; const g = c.createGain(); g.gain.value = gain; src.connect(g); return { src, g }; };
      const w = mkLoop('wind', 0.0001), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
      const o1 = c.createOscillator(), o1g = c.createGain(); o1.frequency.value = 0.07; o1g.gain.value = 160; o1.connect(o1g); o1g.connect(lp.frequency);
      const o2 = c.createOscillator(), o2g = c.createGain(); o2.frequency.value = 0.13; o2g.gain.value = 0.35; o2.connect(o2g);
      const gust = c.createGain(); gust.gain.value = 0.65; o2g.connect(gust.gain); w.g.connect(lp); lp.connect(gust); gust.connect(this.bus.amb);
      // V6-D: Windpfeifen (schmaler Bandpass, wandernde Mitte) – nur bei Wind/Winter hörbar
      const wh = c.createBiquadFilter(); wh.type = 'bandpass'; wh.frequency.value = 720; wh.Q.value = 9; const whg = c.createGain(); whg.gain.value = 0.0001;
      const o3 = c.createOscillator(), o3g = c.createGain(); o3.frequency.value = 0.045; o3g.gain.value = 260; o3.connect(o3g); o3g.connect(wh.frequency);
      w.g.connect(wh); wh.connect(whg); whg.connect(gust);
      const cr = mkLoop('cricket', 0.0001); cr.g.connect(this.bus.amb); const rn = mkLoop('rain', 0.0001); rn.g.connect(this.bus.amb);
      o1.start(); o2.start(); o3.start(); w.src.start(0, Math.random() * 5); cr.src.start(0, Math.random() * 3); rn.src.start(0, Math.random() * 5);
      this._amb = { w, cr, rn, lp, whg }; this._applyAmb(true);
    } catch (e) { this._err(e); }
  }
  setAmbience(o = {}) {
    const A = this.amb;
    if (o.night !== undefined) A.night = !!o.night;
    if (o.season) A.season = String(o.season); if (o.era) A.era = String(o.era);
    if (o.intensity !== undefined) A.intensity = clamp(+o.intensity || 0, 0, 1); if (o.rain !== undefined) A.rain = clamp(+o.rain || 0, 0, 1);
    this._applyAmb();
  }
  // V3-W: Wetter-Ton (rain/wind 0..1) und Donner (dist in m, bestimmt Verzögerung/Dumpfheit)
  setWeather(o = {}) {
    const A = this.amb;
    if (o.rain !== undefined) A.wxRain = clamp(+o.rain || 0, 0, 1);
    if (o.wind !== undefined) A.wxWind = clamp(+o.wind || 0, 0, 1);
    this._applyAmb();
  }
  thunder(dist = 600, power = 1) {
    try {
      if (!this.ctx) return;
      const d = clamp(dist, 80, 2500), delay = d / 343 * 0.35, far = clamp(d / 1500, 0, 1);
      this._play(this._get('expl', '1g', 3), { cat: 'f', bus: 'amb', g: (0.9 - 0.4 * far) * power, cut: 520 - 260 * far, pan: Math.random() * 1.2 - 0.6, wet: 0.9, delay, rate: 0.55 + 0.1 * Math.random() });
    } catch (e) { this._err(e); }
  }
  _applyAmb(now) {
    if (!this._amb || !this.ctx) return;
    const A = this.amb, t = this._now(), tc = now ? 0.01 : 1.5, winter = A.season === 'winter', B = this._amb;
    const rainW = Math.max(A.rain, A.wxRain || 0); // V3-W: Wetter-Regen additiv zur Missions-Ambience
    B.w.g.gain.setTargetAtTime(0.05 + 0.03 * A.intensity + (winter ? 0.04 : 0) + rainW * 0.03 + (A.wxWind || 0) * 0.09, t, tc);
    B.lp.frequency.setTargetAtTime(winter ? 520 : 380, t, tc);
    if (B.whg) B.whg.gain.setTargetAtTime(0.0001 + (winter ? 0.5 : 0.15) + (A.wxWind || 0) * 1.2, t, tc);
    B.cr.g.gain.setTargetAtTime((A.night && !winter ? 0.11 : !A.night && A.season === 'summer' ? 0.02 : 0) * (1 - 0.6 * A.intensity), t, tc);
    B.rn.g.gain.setTargetAtTime(rainW * 0.12, t, tc);
  }
  _tick() {
    const c = this.ctx; if (!c || c.state !== 'running' || (typeof document !== 'undefined' && document.hidden)) return;
    try {
      this._engMaint();
      const A = this.amb, t = this._now(), N = this._next, winter = A.season === 'winter';
      if (!A.night && !winter && t > N.bird) {
        N.bird = t + (2.5 + Math.random() * 5) * (1 + 3 * A.intensity);
        this._play(this._get('bird', '' + ((Math.random() * 6) | 0), 1, true), { cat: 'f', bus: 'amb', g: 0.1 + Math.random() * 0.1, cut: 9000 + Math.random() * 5000, pan: Math.random() * 1.6 - 0.8, wet: 0.3, rate: 0.9 + Math.random() * 0.25 });
      }
      if (A.night && !winter && t > N.owl) { N.owl = t + 20 + Math.random() * 30; this._play(this._get('owl', 'o', 1, true), { cat: 'f', bus: 'amb', g: 0.15, cut: 3000, pan: Math.random() * 1.6 - 0.8, wet: 0.5, delay: 0.1 }); }
      if (A.intensity > 0.05 && t > N.far) { N.far = t + (6 + Math.random() * 14) / (0.3 + A.intensity * 1.7); this._distant(); }
    } catch (e) { this._err(e); }
  }
  _distant() {   // ferne Gefechte: Artillerie/MG aus zufälliger Richtung, Fern-Varianten, stark tiefpassgefiltert und verhallt
    const set = ERA_FAR[this.amb.era] || ERA_FAR.modern; let w = Math.random() * set.reduce((s, e) => s + e.w, 0), ev = set[0];
    for (const e of set) { w -= e.w; if (w <= 0) { ev = e; break; } }
    const L = this.listener, R = 40 + L.zoom * 1.2, ang = Math.random() * TAU, dn = 1.7 + Math.random() * 0.8, x = L.x + Math.cos(ang) * R * dn, z = L.z + Math.sin(ang) * R * dn, sp = this._sp(x, z); if (!sp) return;
    sp.cut = Math.min(sp.cut, 1400); sp.wet = Math.max(sp.wet, 0.7);
    const n = ev.n[0] + ((Math.random() * (ev.n[1] - ev.n[0] + 1)) | 0); let at = 0;
    for (let i = 0; i < n; i++) {
      if (ev.k === '_expl') this._play(this._get('expl', '1g', 3), { cat: 'f', bus: 'amb', g: sp.g * 2.5, cut: sp.cut, pan: sp.pan, wet: sp.wet, delay: sp.delay + at, rate: 0.9 });
      else this._shotPlay(ev.k, sp, 3, 'f', 'amb', at, true);
      at += ev.gap[0] + Math.random() * (ev.gap[1] - ev.gap[0]);
    }
  }

  stats() {
    const cats = {}; for (const k in this.cats) cats[k] = this.cats[k].n;
    let samples = 0, bytes = 0; for (const a of this.bank.values()) { samples += a.length; for (const b of a) bytes += b.length * 4; }
    return { cats, drops: this.drops, samples, mb: +(bytes / 1048576).toFixed(1), genMs: Math.round(this.genMs), workerMs: Math.round(this.workerMs), worker: !!this._worker, pending: this._pend.size + this._queue.length, engines: this.engines.size, enginesActive: [...this.engines.values()].filter((e) => e.v).length };
  }
}
