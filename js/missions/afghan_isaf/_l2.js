// V7-L2: gemeinsame Bausteine für die anspruchsvolleren Afghanistan-Missionen (ISAF + Sowjetkrieg).
// Dünne Hüllen um js/game/missionkit.js (Skalierung je Schwierigkeit, Tags) plus Brückenstelle mit Notbrücke.
import { minefield, ambush, holdHeight, defendZone, counterattack, reinforceOnObjective, blowBridgeOnRetreat, artilleryOnCluster, byDiff, brokenBridge } from '../../game/missionkit.js'; // V7-E: brokenBridge aus missionkit
export { ambush, holdHeight, defendZone, counterattack, reinforceOnObjective, blowBridgeOnRetreat, artilleryOnCluster };

/** Wert je Schwierigkeit: sc(g, leicht, normal, schwer) */
export const sc = (g, easy, normal, hard) => byDiff(g, { easy, normal, hard });

/** Verborgene Sprengfallen (als Minen dargestellt), Dichte je Schwierigkeit skaliert; tag markiert sie für Räumzähler.
 *  o = { x, z, r | w, h, density, kind='ap', tag } */
export function mines(g, o) {
  const us = minefield(g, { kind: 'ap', ...o, density: (o.density ?? 0.5) * sc(g, 0.5, 1, 1.35) });
  if (o.tag) for (const u of us) u.tags.add(o.tag);
  return us;
}
/** Hinterhalt nur, wenn die Liste nicht leer ist (Leicht darf Gruppen weglassen) */
export const lurk = (g, o) => (o.units && o.units.length ? ambush(g, o) : []);
/** Hangstellung nur, wenn die Liste nicht leer ist */
export const slope = (g, o) => (o.units && o.units.length ? holdHeight(g, o) : null);

// V7-E: brokenBridge liegt jetzt als Baustein in js/game/missionkit.js (gleiche Signatur, Aufrufe hier unverändert gültig).
export { brokenBridge };
