// V7-L2: gemeinsame Bausteine für die anspruchsvolleren Afghanistan-Missionen (ISAF + Sowjetkrieg).
// Dünne Hüllen um js/game/missionkit.js (Skalierung je Schwierigkeit, Tags) plus Brückenstelle mit Notbrücke.
import { minefield, ambush, holdHeight, defendZone, counterattack, reinforceOnObjective, bridgeDestroyed, blowBridgeOnRetreat, artilleryOnCluster, byDiff } from '../../game/missionkit.js';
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

/**
 * Zerstörte Brücke als Missionsphase: Brücke bei (x, z) zu Beginn sprengen (Gegner hat sie gesprengt). Pioniere (Befehl
 * „Brücke bauen“, Notbrücke ~40 s) stellen sie wieder her. Damit die Mission auch ohne Pionierbefehl lösbar bleibt, schlägt
 * der Pionierzug des Trosses die Notbrücke nach `wait` s selbst, sobald ≥ 2 eigene Einheiten ≤ 30 m an der Brücke stehen und
 * kein Gegner ≤ 70 m ist. Rückgabe: Steuerobjekt { ok() → Brücke befahrbar (oder nicht vorhanden), step(dt) }.
 */
export function brokenBridge(g, x, z, { r = 40, wait = 70, side = 'UA', speaker = 'Pioniere', msg } = {}) {
  const b = bridgeDestroyed(g, { x, z, r });
  const st = { b, t: 0, built: false, said: false };
  if (b) g.on('bridgeBuilt', (bb) => { if (bb === b) { st.built = true; g.say(speaker, msg || 'Notbrücke steht – befahrbar!', 4); } });
  return Object.assign(st, {
    ok() { return !st.b || st.b.state !== 'destroyed'; },
    step(dt) {
      const bb = st.b;
      if (!bb || bb.state !== 'destroyed') return;
      const own = g.units.filter((u) => u.alive && u.side === side && !u.type.structure && !u.type.air && Math.hypot(u.pos.x - bb.cx, u.pos.z - bb.cz) < 30);
      const foe = g.units.some((u) => u.alive && u.side !== side && u.side !== 'N' && !u.type.structure && Math.hypot(u.pos.x - bb.cx, u.pos.z - bb.cz) < 70);
      const eng = own.some((u) => u.type.engineer);
      st.t = own.length >= 2 && !foe ? st.t + dt : Math.max(0, st.t - dt * 0.5);
      if (own.length >= 2 && !st.said) { st.said = true; g.say(speaker, 'Brücke gesprengt. Pioniere: „Brücke bauen“ befehlen – sonst setzt der Trosspionierzug nach gut einer Minute eine Notbrücke, solange hier Ruhe herrscht.', 6); }
      if (st.t >= (eng ? Math.min(wait, 25) : wait)) { st.t = 0; g.mapobj.buildBridge(bb); }
    },
  });
}
