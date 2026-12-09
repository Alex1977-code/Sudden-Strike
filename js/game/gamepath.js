// Wegfindung des Spiels: erweitert den Engine-Pathfinder um Panzersperren (MP-T4b).
// Rasterwert gBlocked = 4 („Panzersperre“) sperrt Fahrzeuge, Infanterie passiert. Alle anderen Werte (1 Gebäude/Hang,
// 2 Wasser-Sperre, 3 Wrack) bleiben für alle gesperrt. Das Abstandsfeld (Fahrzeugbreite) gilt nur für Fahrzeuge und
// zählt Panzersperren daher als hartes Hindernis.
// V3-M1: gBlocked = 5 („Draht“: Stacheldraht/NATO-Draht) sperrt Infanterie, Fahrzeuge fahren darüber (und walzen ihn nieder).
// V3-M2: Walzbare Hindernisse (terrain.gCrush: Heckenzellen) sind für schwere Fahrzeuge (type.crush) passierbar mit Kosten:
//   find(…, vehicle = 'heavy') plant über einen eigenen Pathfinder (eigenes Abstandsfeld, Hecken kein hartes Hindernis,
//   Hecke +4, Baum/Wald +0,6). Der Grundflächentest (unit.js footPen) nutzt hardBlockHeavy().
// V7-P1: Verdeckte Minenfelder sperren das gemeinsame Raster nicht mehr (sonst verrät der Umweg der eigenen Einheiten unentdeckte
//   gegnerische Minen). Stattdessen je Team ein Zusatzraster (MineNav unten, terrain.gMine[team]); find(…, team) blendet es ein.
import { Pathfinder } from '../engine/pathfinding.js';

export const BLOCK_TRAP = 4;
export const BLOCK_WIRE = 5;

export class GamePathfinder extends Pathfinder {
  constructor(terrain, heavy = false) {
    super(terrain); this._veh = true; this.heavyMode = heavy; this._mz = null; this._ov = null;
    // Walzbare Zellen: harte Zellen der Hecken (vor dem Eintragen der Häuser, nur in Heckennähe)
    if (!terrain.gCrush) {
      const C = terrain.gCrush = new Uint8Array(terrain.gHard.length);
      for (const h of terrain.objects?.hedges || []) {
        const [ci, cj] = terrain.cellOf(h.x, h.z);
        for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
          if (i < 0 || j < 0 || i >= terrain.gw || j >= terrain.gw) continue;
          const k = j * terrain.gw + i;
          if (terrain.gHard[k] && !terrain.gBlocked[k]) C[k] = 1;
        }
      }
    }
  }
  // Schwere Fahrzeuge: Heckenzellen sind kein hartes Hindernis
  hardBlockHeavy(k) { const t = this.t; return t.gCrush[k] && t.gBlocked[k] === 0 ? false : this.hardBlock(k); }
  cost(k, mode, vehicle) {
    const c = super.cost(k, mode, vehicle);
    if (!this.heavyMode) return c;
    const t = this.t;
    return c + (t.gCrush[k] ? 4 : 0) + (t.gForest[k] ? 0.6 : 0);
  }
  // veh: Fahrzeug-Regeln (Standard). find() setzt den Modus für die Dauer der Suche.
  passable(k, mode, veh = this._veh) {
    const t = this.t;
    if (mode === 'water') return t.gDeepWater[k] === 1 && t.gBlocked[k] !== 2;
    const b = t.gBlocked[k];
    if (t.gWater[k] !== 0 || !(b === 0 || (b === BLOCK_TRAP && !veh) || (b === BLOCK_WIRE && veh))) return false;
    const mz = this._mz; // V7-P1: bekannte Minenfelder des suchenden Teams (nur während find)
    if (!mz) return true;
    const ov = this._ov; // K2: Ersatzstufen (Zielfeld eines Räumauftrags ausgenommen, MineNav.without)
    return (ov !== null && ov.has(k) ? ov.get(k) : mz[k]) < (veh ? 1 : 2);
  }
  hardBlock(k) {
    if (this.heavyMode && this.t.gCrush[k] && this.t.gBlocked[k] === 0) return false;
    return this.t.gBlocked[k] === BLOCK_TRAP || super.hardBlock(k);
  }
  // team (V7-P1, optional): Minenfelder meiden, die dieses Team kennt (ohne team: Minen spielen keine Rolle)
  // ov (K2, optional): Map Zelle → Stufe, ersetzt das Minenraster des Teams in diesen Zellen (MineNav.without: Zielfeld eines Räumauftrags)
  find(sx, sz, ex, ez, mode = 'ground', vehicle = false, radius, team, ov = null) {
    if (vehicle === 'heavy' && mode === 'ground' && !this.heavyMode) {
      if (!this.heavy) this.heavy = new GamePathfinder(this.t, true);
      return this.heavy.find(sx, sz, ex, ez, mode, true, radius, team, ov);
    }
    const prev = this._veh, prevM = this._mz, prevO = this._ov;
    this._veh = !!vehicle;
    this._mz = mode === 'ground' && team ? this.t.gMine?.[team] || null : null;
    this._ov = this._mz && ov ? ov : null;
    try { return super.find(sx, sz, ex, ez, mode, vehicle, radius); } finally { this._veh = prev; this._mz = prevM; this._ov = prevO; }
  }
}

// V7-P1: Minenfelder in der Wegfindung je Team.
// Betrifft Minen-Bauwerke (type.build.mines), die eine Mission ohne noBlock setzt (missionkit.minefield, fort('ww2_mines_at') …);
// früher sperrten sie per blockCircle das gemeinsame Raster für alle – auch für den Gegner, der sie noch gar nicht kannte.
// Gelegte/gebaute Minen der Spieler (noBlock) bleiben wie bisher ohne Wirkung auf die Wegfindung.
// Je Team ein Uint8-Raster terrain.gMine[team] (erst angelegt, wenn es solche Minen gibt; kein Abstandsfeld, keine Kopie des Rasters):
//   0 frei · 1 für Fahrzeuge gesperrt (Zellmitte näher als Auslöseradius + 3,5 m bei Panzerminen: geglättete Wegstücke schneiden
//   Zellen bis 1,4 m neben der Mitte, dazu Lenkabweichung und Gedränge – früher hielten Sperre + Abstandsfeld Fahrzeuge ähnlich weit
//   weg; bei Schützenminen, die Fahrzeugen nur ein Viertel schaden, + 1 m) · 2 für alle gesperrt (Panzerminen: Zellmitte ≤ max(2,
//   0,8·Radius) wie die frühere Sperre; Schützenminen und Felder ohne Art: Auslöseradius + MINE_INF_PAD, K1).
//   Ein Team kennt ein Minenfeld, wenn es seins ist oder seenBy[team] gilt (Aufklärung durch Pioniere/Aufklärer in logistics.detectMines,
//   Auslösung in logistics.mineTick, Missionsskript). Unentdeckte gegnerische Minen werden also durchfahren und lösen aus;
//   danach meidet das Opfer-Team das Feld (Einheiten mit Weg hindurch planen neu, game.markRepath mit team).
// sync() läuft in jedem Simulationsschritt (game.stepSim, deterministisch aus dem Spielzustand); geändert wird nur bei Wechseln.
// K2 (W3): Neu bekannte Felder eines Schritts werden je Team gesammelt und in EINEM Aufruf gemeldet (game.markRepath merkt die
//   betroffenen Einheiten nur vor, game.flushRepaths plant jede höchstens einmal je Schritt neu).
// K2 (W2): Pioniere mit Räumauftrag planen mit dem Raster ihres Teams; nur ihr Zielfeld ist ausgenommen (without()).
const MINE_TEAMS = ['UA', 'RU'];
const CELL = 2; // Rasterweite (terrain.js CELL)
// K1: Auslöseradius 0,9·Radius (logistics.mineTick). Felder, die Infanterie auslösen (Schützenminen, Minenfelder ohne Art), sperren
//   Infanterie bis Auslöseradius + MINE_INF_PAD (vorher 0,8·Radius = 4 m < 4,5 m Auslöseradius: bekannte Felder wurden gestreift).
//   Der Rand deckt wie bei Fahrzeugen das Schneiden geglätteter Wegstücke (bis 1,4 m neben der Zellmitte) und Ausweichen im Trupp ab.
//   Panzerminen lösen bei Infanterie nicht aus: dort bleibt die alte Sperre max(2, 0,8·Radius).
export const MINE_INF_PAD = 2;
const mineRadii = (m) => {
  const mk = m.type.build?.mineKind || m.type.mineKind, trig = m.radius * 0.9;
  const ri = mk === 'at' ? Math.max(2, m.radius * 0.8) : Math.max(2, trig + MINE_INF_PAD);
  return [ri, Math.max(ri, trig + (mk === 'ap' ? 1 : 3.5))];
};
export class MineNav {
  constructor(g) { this.g = g; this.list = []; this.pend = {}; }
  add(m) { m._mnav = 0; this.list.push(m); this._set(m, this.known(m)); }
  remove(m) {
    const i = this.list.indexOf(m);
    if (i < 0) return;
    this.list.splice(i, 1);
    this._set(m, 0);
  }
  known(m) {
    if (!m.alive) return 0;
    let b = 0;
    for (let q = 0; q < MINE_TEAMS.length; q++) if (m.side === MINE_TEAMS[q] || m.seenBy?.[MINE_TEAMS[q]]) b |= 1 << q;
    return b;
  }
  sync() {
    const L = this.list;
    for (let i = 0; i < L.length; i++) { const m = L[i], b = this.known(m); if (b !== m._mnav) this._set(m, b); }
    for (let q = 0; q < MINE_TEAMS.length; q++) {
      const P = this.pend[MINE_TEAMS[q]];
      if (!P?.length) continue;
      this.pend[MINE_TEAMS[q]] = null;
      this.g.markRepath?.(P, false, MINE_TEAMS[q]);
    }
  }
  _set(m, b) {
    const old = m._mnav | 0;
    if (old === b) return;
    m._mnav = b;
    for (let q = 0; q < MINE_TEAMS.length; q++) {
      const bit = 1 << q;
      if ((old & bit) === (b & bit)) continue;
      this._paint(MINE_TEAMS[q], bit, m);
      if (b & bit) (this.pend[MINE_TEAMS[q]] ||= []).push(m.pos.x, m.pos.z, mineRadii(m)[1]); // gemeldet am Ende von sync()
    }
  }
  // Zellen im Einflusskreis von m für ein Team neu bestimmen (Maximum über alle bekannten Minenfelder dieses Teams)
  _paint(team, bit, m) {
    const T = this.g.terrain, gw = T.gw, G = T.gMine || (T.gMine = {});
    const A = G[team] || (G[team] = new Uint8Array(gw * gw));
    this._levels(bit, m, null, 0, (k, lv) => { A[k] = lv; });
  }
  // Stufe je Zelle im Einflusskreis von m (Maximum über die bekannten Felder des Teams, ohne skip). Im Arbeitskreis reach um m
  // zählen fremde Felder nur mit ihrem Auslösekreis für Infanterie (Schützenminen/ohne Art), nicht mit dem Sicherheitsrand.
  _levels(bit, m, skip, reach, put) {
    const T = this.g.terrain, gw = T.gw;
    const R = mineRadii(m)[1], near = [];
    for (const o of this.list) {
      if (o === skip || !(o._mnav & bit)) continue;
      const [ri, rv] = mineRadii(o), mk = o.type.build?.mineKind || o.type.mineKind;
      if (Math.hypot(o.pos.x - m.pos.x, o.pos.z - m.pos.z) < R + rv) near.push(o.pos.x, o.pos.z, ri, rv, mk === 'at' ? 0 : o.radius * 0.9);
    }
    const [ci, cj] = T.cellOf(m.pos.x, m.pos.z), cr = Math.ceil(R / CELL) + 1;
    for (let j = cj - cr; j <= cj + cr; j++) for (let i = ci - cr; i <= ci + cr; i++) {
      if (i < 0 || j < 0 || i >= gw || j >= gw) continue;
      const [cx, cz] = T.cellCenter(i, j), dm = Math.hypot(cx - m.pos.x, cz - m.pos.z);
      if (dm >= R) continue; // nur hier wirkt m
      let lv = 0;
      for (let q = 0; q < near.length; q += 5) {
        const d = Math.hypot(cx - near[q], cz - near[q + 1]);
        if (d <= near[q + 2]) { lv = 2; break; }
        if (d < near[q + 3]) lv = 1;
      }
      if (lv === 2 && reach > 0 && dm <= reach) {
        lv = 1;
        for (let q = 0; q < near.length; q += 5) if (Math.hypot(cx - near[q], cz - near[q + 1]) < near[q + 4]) { lv = 2; break; }
      }
      put(j * gw + i, lv);
    }
  }
  // K2 (W2): Ersatzstufen für einen Pionier des Teams, der m räumt: m selbst gesperrt nicht, alle anderen bekannten Felder schon.
  // reach: Arbeitsabstand des Räumauftrags. null, wenn das Team m nicht kennt (dann sperrt m ohnehin nicht).
  without(team, m, reach = 0) {
    const q = MINE_TEAMS.indexOf(team);
    if (q < 0 || !m || !((m._mnav | 0) & (1 << q))) return null;
    const ov = new Map();
    this._levels(1 << q, m, m, reach, (k, lv) => { ov.set(k, lv); });
    return ov;
  }
}
