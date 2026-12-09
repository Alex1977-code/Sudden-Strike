// V7-L1: gemeinsame Bausteine für die anspruchsvolleren Ukraine-Missionen (m1–m12): dünne Hüllen um js/game/missionkit.js,
// die Menge/Dichte nach Schwierigkeit staffeln. Leicht bleibt einsteigerfreundlich (kaum verdeckte Gegner, dünne Minen),
// Normal fordert (Minen/Draht an den Durchmarschwegen, getarnte Panzerabwehr in den Flanken), Schwer hart.
// Der Gegner darf Minen legen; die Ukraine setzt auf eigener Seite keine Schützenminen (Ottawa) – hier nur Gegnerseite.
import { ambush, minefield, wire, defendZone, byDiff } from '../../game/missionkit.js';

export const rank = (g) => ({ easy: 0, normal: 1, hard: 2, veteran: 3 })[g.diff?.id || 'normal'] ?? 1;

/** Verborgenes Minenfeld, Dichte je Schwierigkeit (o.easy/o.normal/o.hard, 0 = auf diesem Grad kein Feld). kind 'at'|'ap'|'mixed'. */
export function mines(g, x, z, o = {}) {
  const density = byDiff(g, { easy: o.easy ?? 0, normal: o.normal ?? 0.45, hard: o.hard ?? 0.7 });
  if (!(density > 0)) return [];
  const { easy, normal, hard, ...rest } = o;
  return minefield(g, { x, z, kind: 'mixed', r: 14, ...rest, density });
}

/** Stacheldraht entlang einer Linie – nur ab Normal (o.easy = true: auch auf Leicht). */
export function fence(g, pts, o = {}) {
  if (rank(g) === 0 && !o.easy) return [];
  return wire(g, pts, o);
}

// Auswahl je Schwierigkeit ohne Rückfall: fehlendes easy = keine Einheiten (byDiff würde auf normal zurückfallen)
const pick = (g, o) => { const r = rank(g); return r === 0 ? o.easy : r === 1 ? o.normal : (o.hard || o.normal); };

/** Getarnte Panzerabwehr/MG-Stellung (Hinterhalt): units je Schwierigkeit { easy, normal, hard } (fehlend/leer = keine). */
export function hide(g, o) {
  const units = pick(g, o);
  if (!units || !units.length) return [];
  const { easy, normal, hard, ...rest } = o;
  return ambush(g, { range: 40, ...rest, units });
}

/** Stellung mit Besatzung (Häuser/Gräben) – units je Schwierigkeit wie hide(); hold=true, Rückzug über line. */
export function hold(g, o) {
  const units = pick(g, { ...o, easy: o.easy ?? o.normal });
  if (!units || !units.length) return null;
  const { easy, normal, hard, ...rest } = o;
  return defendZone(g, { ...rest, units });
}

/** Anzahl je Schwierigkeit (n(g, leicht, normal, schwer)). */
export const n = (g, e, nr, h) => byDiff(g, { easy: e, normal: nr, hard: h ?? nr });
