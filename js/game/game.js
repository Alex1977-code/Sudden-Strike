// Spielzustand, Hauptschleife, Missions-API
/**
 * Spieler/Teams/Kommandos – Vertrag (MP-T1)
 *
 * Spieler: game.players = [{ id, name, team: 'UA'|'RU', color: '#rrggbb', ai, local, remote, defeated,
 *   abilities: [{ id, def, cd, charges, cooldown, owner }], stats: { kills, lost, shots, intercepts } }]
 *   game.localPlayerId (Setter wechselt Perspektive: Nebel, Sichtbarkeit, Auswahl, HUD), game.localPlayer, game.localSide.
 *   game.setupPlayers(list): legt Spieler an (Einträge wie oben, nur team Pflicht; optional abilities: [...] wie setAbilities).
 *     Vor load() aufgerufen gilt die Liste für die nächste Mission; danach sofort (bestehende Einheiten werden auf
 *     den ersten Spieler ihres Teams umgeschlüsselt, falls ihr owner nicht mehr existiert). load(m, { players }) und
 *     mission.players gehen ebenfalls. Ohne Aufruf (Kampagne): Spieler 0 = lokal/'UA', Spieler 1 = KI/'RU'.
 *   game.playerById(id), game.playersOfTeam(team), game.isOwn(u), game.isAlly(u), game.teamMode (true nach setupPlayers).
 * Einheiten: u.id (eindeutig, opts.id möglich), u.owner (Spieler-id; 'N' → null), u.side = Team ('UA'|'RU'|'N').
 *   game.spawn(type, side, x, z, { owner, ... }) – ohne owner: erster Spieler des Teams. game.unitById(id).
 * Sicht: u.seenBy = { UA, RU }, u.visibleTo(team). Sicht wird im Team geteilt; game.fows[team] je Team,
 *   game.fow = Nebel des lokalen Teams (Textur/Shader), game.fowFor(team). Feindliche Strukturen gelten als
 *   bekannt (Zielerfassung), werden aber erst nach Erkundung dargestellt. addReveal(x, z, r, t, team = localSide).
 * Kommandos (serialisierbar): {t:'move', ids, x, z, attackMove} · {t:'attack', ids, target} · {t:'stop', ids}
 *   · {t:'hold', ids, value} · {t:'ability', ability, x, z}.
 *   Kampfmechaniken (V3-M1, js/game/tactics.js – game.tac): {t:'smoke', ids, x, z} (Nebelgranate werfen bzw. Nebelwurfanlage
 *   der Fahrzeuge) · {t:'grenade', ids, x, z, target?} (Handgranate/Werfer auf Punkt/Ziel) · {t:'ambush', ids, value, range}
 *   (Hinterhalt: nicht schießen, unentdeckt bleiben bis Feind < range m; ids auch Häuser) · {t:'dig', ids} (Schützenloch).
 *   Logistik/Pioniere (logistics.js): build (Bauarten je Epoche/Fraktion: buildKindsFor), clearmines (auch Draht), demolish,
 *   bailout, crew. Einheiten in Panik (u.panicT > 0) nehmen keine Befehle an.
 * Kampfzustände je Einheit (Snapshots): u.supp (Niederhalten 0..100), u.panicT, u.vet/u.xp (Veteranenstufe 0..3),
 *   u.mods {eng,tur,gun,crw} + u.immobilized (Fahrzeugmodule), u.smokeN, u.ambush {on,range}, u.burnT; game.tac.smokes (Rauch).
 *   game.command(playerId, cmd) → bool: validiert (nur eigene lebende Einheiten, sichtbares feindl./neutrales Ziel,
 *   eigene Fähigkeit) und führt aus; emit('command', playerId, cmd).
 *   game.issueCommand(cmd): Einstieg für Input/HUD – Client → game.net.sendCommand(cmd), sonst command(localPlayerId, cmd).
 * Befehle & Welt (V3-M2): jedes Einheiten-Kommando mit queue:true hängt an die Befehlskette (u.queue, orders.js);
 *   {t:'stance', ids, fire:'free'|'return'|'hold', move:'free'|'hold'|'pursue', pose:'stand'|'prone', cb:bool} ·
 *   {t:'retreat', ids} · {t:'formation', value:'block'|'line'|'wedge'|'column'} (move darf formation tragen) ·
 *   {t:'embark', ids, target} · {t:'unload', ids, x?, z?} · {t:'hitch', ids, target} · {t:'unhitch', ids} (transport.js) ·
 *   {t:'pickmines', ids, x, z} (Minen aufnehmen, logistics.js) · {t:'blowbridge'|'buildbridge', ids, target: Brücken-id}.
 *   Missions-API: game.addRailway(points, o), game.addStation(x, z, o), game.spawnTrain({side, kind, cars, route, …}) (rail.js),
 *   game.addBridge(pts, {width, kind, hp}), game.bridges (mapobjects.js), spawn(…, {cargo:[[typ, n]]}); Ereignisse
 *   'bridgeDestroyed', 'bridgeBuilt', 'embark', 'disembark', 'hitched', 'unhitched', 'trainArrived', 'trainDelivered',
 *   'counterBattery', 'crushed'. Fähigkeit 'airdrop' (Luftlandung, support.js).
 * Fähigkeiten: player.abilities; game.abilities = Fähigkeiten des lokalen Spielers. useAbility(playerId, abilityId, x, z);
 *   abilityAvailable(a) prüft requires gegen Einheiten von a.owner. setAbilities(list, playerId = lokal),
 *   addAbilityCharges(id, n, playerId = lokal). ABILITIES[id].exec(game, x, z, player).
 * Statistik: player.stats; game.stats.kills/lost/shots/intercepts spiegeln den lokalen Spieler (+ game.stats.start).
 * Niederlage: Kampagne – lokaler Spieler ohne Einheiten → lose(). teamMode – Spieler ohne Einheiten → defeated
 *   (emit 'playerDefeated'); ganzes lokales Team besiegt → lose(), ganzes Gegnerteam → win().
 * Rückmeldungen (MP-T5): sayTo/alertTo/uiTo/markerTo(to, …) mit to = Spieler-id | Team 'UA'|'RU' | null (alle).
 *   Lokal angezeigt, wenn der lokale Spieler gemeint ist; der Host leitet sie über game.net.feedback() an entfernte Spieler weiter.
 * Online (MP-T5, js/net/session.js): game.net = { isHost, isClient, sendCommand, feedback, attacked }.
 *   Host: volle Simulation, Snapshots/Events an Clients. Client (game.net.isClient): keine autoritative Simulation –
 *   stepClient() bewegt nur Effekte/Flugkörper-Optik/Einheiten (u.remote → Interpolation aus Snapshots), Nebel aus
 *   eigenen/verbündeten Einheiten (updateVisionClient). Einheiten-ids werden je load() ab 1 vergeben (Häuser/Punkte
 *   damit auf Host und Clients gleich).
 */
import * as THREE from 'three';
import { Terrain, CELL } from '../engine/terrain.js';
import { FogOfWar, fowUniforms } from '../engine/fow.js';
import { GamePathfinder, MineNav } from './gamepath.js';
import { Logistics } from './logistics.js';
import { Vision, VIS } from './vision.js';
import { Garrison, GAR } from './garrison.js';
import { Effects } from '../engine/effects.js';
import { Weather } from '../engine/weather.js';
import { Tracks } from '../engine/tracks.js'; // V5-TRACK: Fahrspuren (rein optisch)
import { Unit, resetUnitIds } from './unit.js';
import { Combat, Missile } from './combat.js';
import { Tactics } from './tactics.js';
import { Camo, CAMO, camoActive } from './camo.js'; // V7-T
import { Orders, ORD } from './orders.js';
import { Transport } from './transport.js';
import { MapObjects } from './mapobjects.js';
import { Rail } from './rail.js';
import { Support } from './support.js';
import { ABILITIES } from './abilities.js';
import { UNIT_TYPES } from './unitTypes.js';
import { bridgeDecor, setBuildingDamage, buildingFxPoint, buildingClass } from './models.js';
import { vrand as rand, vrandom, clamp, srand, srandom } from '../engine/util.js'; // V3-R1: rand/vrandom = Optik (nativ), srand/srandom = Spielzustand (Sim-Strom)
import { batchHouses } from './housebatch.js'; // V3-R2: Gebäude je Viertel zusammenführen
import { UnitLod } from './unitlod.js'; // V3-R2: Fernform-Umschaltung Fahrzeuge (Niedrig/Mittel)
import { setTextureQuality } from '../engine/textures.js'; // V4-BLD: Auflösung/Normalenkarten der Gebäudetexturen je Qualitätsstufe
import { TelegraphLines } from './poles.js'; // V5-OBJ
import { setFortTerrain, setFortWeather } from './fortworks.js'; // V5-T7b

// K1: Typangabe für Splash-Verursacher ohne Einheit (Verlustprotokolle zeigten „?“): Artillerie/Mörser (kind 'artillery' oder
// Missions-Granaten KIT_SHELLS ohne kind) als „Artillerie“, sonst Waffenart/-name. Je Waffe einmal erzeugt, nie verändert.
const BLAST_T = new WeakMap(), BOOM_T = { key: 'blast', name: 'Explosion', source: true };
const REPATH_STEP = 8; // K2 (W3): höchstens so viele vorgemerkte Neuplanungen je Simulationsschritt (Rest im nächsten)
function blastSrcType(w) {
  if (!w) return BOOM_T;
  let t = BLAST_T.get(w);
  if (!t) {
    const art = w.kind === 'artillery' || (!w.kind && w.splash);
    t = art ? { key: 'artillery', name: 'Artillerie', weapon: w.name || null, source: true } : { key: w.kind || 'blast', name: w.name || 'Explosion', source: true };
    BLAST_T.set(w, t);
  }
  return t;
}
export const TEAMS = ['UA', 'RU'];
export const otherTeam = (t) => (t === 'UA' ? 'RU' : t === 'RU' ? 'UA' : null);
const DEFAULT_PLAYERS = [
  { id: 0, name: 'Spieler', team: 'UA', color: '#5dff8a', local: true },
  { id: 1, name: 'KI', team: 'RU', color: '#ff4d4d', ai: true },
];

export class Game {
  constructor(gr, audio, settings) {
    this.gr = gr;
    this.scene = gr.scene;
    this.audio = audio;
    this.settings = settings;
    this.units = [];
    this.missiles = [];
    this.timers = [];
    this.animations = [];
    this.selected = [];
    this.active = false;
    this.paused = false;
    // V5-T9: Auswahl im Sudden-Strike-Stil – vier dünne Eckklammern eng um die Einheit (statt dicker, heller Ringe),
    // gedämpfte Farben: eigene blasses Khaki-Grün, Verbündete graublau, Feind gedecktes Rot (1 Draw Call je Auswahl wie bisher)
    this.ringGeo = selBracketGeometry();
    this.ringMatOwn = new THREE.MeshBasicMaterial({ color: 0xaed88a, transparent: true, opacity: 0.9, depthWrite: false });
    this.ringMatAlly = new THREE.MeshBasicMaterial({ color: 0x92b8de, transparent: true, opacity: 0.9, depthWrite: false });
    this.ringMatEnemy = new THREE.MeshBasicMaterial({ color: 0xe0705a, transparent: true, opacity: 0.9, depthWrite: false });
    this.listeners = {};
    this.rng = srandom; // V3-R1: Sim-Zufall für Missionsskripte (g.rng()) – Seed-Strom beim Speichern/Laden, sonst nativ
    this.logistics = false; this.ammoOn = false; this.ammoOnly = false; this.logi = null; this.charges = [];
    this.net = null; // wird von der Netzwerkschicht gesetzt ({ isClient, isHost, sendCommand(cmd) })
    this.unitMap = new Map();
    this._applyPlayers(DEFAULT_PLAYERS);
  }
  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  off(ev, fn) { const l = this.listeners[ev]; if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } }
  emit(ev, ...a) { const l = this.listeners[ev]; if (l) for (const f of [...l]) f(...a); } // Kopie: Listener dürfen sich beim Aufruf abmelden

  // ================== Spieler & Teams ==================
  setupPlayers(list) {
    this._playerSpec = list;
    this._playersPreset = true;
    this._applyPlayers(list);
    // Bereits vorhandene Einheiten (setupPlayers nach load) auf gültige Besitzer abbilden
    for (const u of this.units) if (u.side !== 'N' && !this.playerById(u.owner)) u.owner = this.playersOfTeam(u.side)[0]?.id ?? null;
    if (this.active) { this.select([]); this._bindFow(); this.visionT = 0; this.emit('abilities'); this.emit('players'); }
  }
  _applyPlayers(list) {
    this.teamMode = list !== DEFAULT_PLAYERS;
    this.players = list.map((p, i) => {
      const pl = {
        id: p.id ?? i, name: p.name || `Spieler ${i + 1}`, team: p.team === 'RU' ? 'RU' : 'UA',
        color: p.color || (p.team === 'RU' ? '#ff4d4d' : '#5dff8a'),
        ai: !!p.ai, local: false, remote: !!p.remote, defeated: false, abilities: [],
        stats: { kills: 0, lost: 0, shots: 0, intercepts: 0 },
      };
      if (p.abilities) pl.abilities = this._buildAbilities(p.abilities, pl.id);
      return pl;
    });
    const loc = list.findIndex((p) => p.local);
    this._localPlayerId = this.players[loc >= 0 ? loc : 0]?.id;
    for (const p of this.players) p.local = p.id === this._localPlayerId;
  }
  get localPlayerId() { return this._localPlayerId; }
  set localPlayerId(id) {
    const p = this.playerById(id);
    if (!p) return;
    this._localPlayerId = p.id;
    for (const q of this.players) q.local = q === p;
    if (this.active) { this.select([]); this._bindFow(); this.updateVision(0, true); this.fow.upload(1); }
    this.emit('abilities');
    this.emit('localPlayer', p);
  }
  get localPlayer() { return this.playerById(this._localPlayerId); }
  get localSide() { return this.localPlayer?.team ?? 'UA'; }
  playerById(id) {
    if (id === null || id === undefined) return null;
    return this.players.find((p) => p.id === id) || this.players.find((p) => String(p.id) === String(id)) || null;
  }
  playersOfTeam(team) { return this.players.filter((p) => p.team === team); }
  ownerPlayer(u) { return (u && (this.playerById(u.owner) || this.playersOfTeam(u.side)[0])) || null; }
  isOwn(u) { return !!u && u.owner === this._localPlayerId && u.side !== 'N'; }
  isAlly(u) { return !!u && u.side === this.localSide && u.owner !== this._localPlayerId; }
  isAIOwned(u) { return !!u.ai || !!this.playerById(u.owner)?.ai; }
  // Nebel je Team; game.fow = Nebel des lokalen Teams
  get fow() { return this.fows?.[this.localSide]; }
  fowFor(team) { return this.fows?.[team] || this.fow; }
  _bindFow() { if (this.fow) fowUniforms.uFowTex.value = this.fow.tex; }

  // ================== Laden ==================
  load(mission, { demo = false, players = null } = {}) {
    this.emit('beginLoad', mission, demo); // V3-X: Aufzeichnung (savegame.js) beenden, falls nicht über runLoad geladen
    this.dispose();
    this.mission = mission;
    this.demo = demo;
    // Logistik (Munition, Treibstoff, Bergung, Pioniere, Besatzungen) nur auf Wunsch der Mission (Gefecht); Kampagne unverändert
    this.logistics = mission.logistics === true;
    // V7-M: Kampagnen-Standard „nur Munition“: begrenzter Munitionsvorrat + Nachschub über Versorgungs-Lkw, aber KEIN Treibstoff (maxFuel 0),
    // keine Bau-/Räumbefehle. Voller Logistikmodus (mission.logistics === true, Gefecht, c3/c5/c6, Tutorial t2/t3) bleibt unverändert.
    // Aus: mission.ammo === false (z. B. Tutorial t1: Einsteiger lernen erst Bewegen/Schießen, ohne Vorrat). Eigene Karten/Editor: unverändert.
    this.ammoOn = this.logistics || (mission.ammo !== false && !!mission.campaignId && mission.campaignId !== 'tutorial' && !mission.custom);
    this.ammoOnly = this.ammoOn && !this.logistics;
    this.charges = [];
    const q = this.settings.quality;
    setTextureQuality(q); // V4-BLD
    const map = mission.map;
    this.terrain = new Terrain(map, q);
    // Spieler: explizit übergeben > Mission > zuvor per setupPlayers gesetzt > Kampagnen-Standard
    const spec = players || mission.players || (this._playersPreset ? this._playerSpec : null) || DEFAULT_PLAYERS;
    this._applyPlayers(spec);
    this._playersPreset = false;
    this.fows = {};
    for (const t of TEAMS) { this.fows[t] = new FogOfWar(this.terrain.size); this.fows[t].enabled = !demo && !map.noFog; }
    this._bindFow();
    fowUniforms.uFowSize.value = this.terrain.size;
    fowUniforms.uFowEnabled.value = this.fow.enabled ? 1 : 0;
    this.pathfinder = new GamePathfinder(this.terrain);
    this.mineNav = new MineNav(this); // V7-P1: Minenfelder je Team in der Wegfindung
    this.repathQ = []; // K2 (W3): vorgemerkte Neuplanungen (markRepath → flushRepaths)
    this.world = new THREE.Group();
    this.world.add(this.terrain.buildMesh());
    setFortTerrain(this.terrain); // V5-T7b: Erdanschüttung der Betonwerke in Geländefarbe auslaufen lassen (nur Optik)
    this.scene.add(this.world);
    this.gr.setEnvironment({ ...(mission.env || {}), palette: this.terrain.palette || null }); // V5-T9: Palette für den Farb-Look (Wüste)
    this.effects = new Effects(this.scene, this.terrain, q, this.audio);
    this.weather = new Weather(this); // V3-W: Wetter & Tageszeit (mission.weather / mission.time)
    this.effects.weather = this.weather; // Effekte lesen nightF (Gischt nachts abdunkeln)
    setFortWeather(this.weather.wxU); // V5-T7b: Erdanschüttung reagiert auf Nässe/Schneefall wie das Gelände
    this.tracks = new Tracks(this); // V5-TRACK
    this.combat = new Combat(this);
    this.logi = new Logistics(this);
    this.tac = new Tactics(this);
    this.camo = new Camo(this); // V7-T: Tarnnetz für Fahrzeuge/Geschütze
    this.vision = new Vision(this);
    this.gar = new Garrison(this);
    // V3-M2: Befehle & Welt
    this.orders = new Orders(this);
    this.trans = new Transport(this);
    this.mapobj = new MapObjects(this);
    this.rail = new Rail(this);
    this.support = new Support(this);
    this.visionStats = { n: 0, sum: 0, max: 0, last: 0 };
    this.time = 0;
    this.units = []; this.missiles = []; this.timers = []; this.animations = []; this.selected = [];
    this.unitMap = new Map();
    this.reveals = []; this.jamZones = []; this.objectives = []; this.groups = {};
    // Kampagnen-Statistik: spiegelt den lokalen Spieler
    const self = this;
    const st = (k) => ({ get() { return self.localPlayer?.stats[k] ?? 0; }, set(v) { if (self.localPlayer) self.localPlayer.stats[k] = v; }, enumerable: true });
    this.stats = Object.defineProperties({ start: 0 }, { kills: st('kills'), lost: st('lost'), shots: st('shots'), intercepts: st('intercepts') });
    this.flags = {};
    this.onIntercept = null; // MP-T6: Missions-Hook (M3) nicht in spätere Missionen/Gefechte mitnehmen
    this.ended = false;
    this.countdown = null;
    this.radarCache = {};
    this._fireHouses = []; // V3-R1: brennende Häuser je Mission (vorher seitenweit – Häuser früherer Missionen blockierten die Obergrenze)
    this.trackedMissile = null;
    this.visionT = 0;
    this.netRenderT = 0;
    // Einheiten-ids je Mission ab 1: Häuser/Eroberungspunkte erhalten auf Host und Clients dieselben ids
    resetUnitIds();
    // Häuser als zerstörbare Gebäude
    for (const h of this.terrain.objects.houses) {
      h.lit = !!mission.env?.night;
      const u = this.spawn('house', 'N', h.x, h.z, { house: h });
      u.maxHp = u.hp = Math.round(500 + h.w * h.d * 6 * h.floors);
      this.vision.addHouse(u);
    }
    // V3-M2: Brücken als Bauwerke über allen causeway-Features (Kulissen-Deck map.bridge entfällt, wenn ein gestaltetes
    // causeway-Bauwerk dieselbe Achse belegt – Remagen, Kertsch)
    this.mapobj.bridgesFromCauseways();
    // Brücke
    if (map.bridge && !(map.features || []).some((f) => f.type === 'causeway' && f.style && Math.abs(f.pts[0][1] - map.bridge.z) < 16 && this.bridges.some((q) => q.name === f.name))) {
      const b = map.bridge;
      this.world.add(bridgeDecor(b.x0, b.x1, b.z, b.deckY, this.terrain.seaLevel, b.gaps || [], b.gapLen || 28));
    }
    if (this.minimapReady) this.minimapReady(this.terrain.minimapImage(180));
    if (map.bridges) for (const b of map.bridges) this.addBridge(b.pts, b); // V3-M2: Brücken aus der Kartendefinition
    if (map.railways) for (const r of map.railways) this.addRailway(r.pts || r, r.pts ? r : {});
    if (demo) { mission.demo ? mission.demo(this) : null; }
    else {
      this.emit('preSetup', mission); // V3-X: Seed-RNG neu setzen (savegame.js), Schwierigkeitsgrad (difficulty.js)
      mission.setup(this);
      this.logi.ensureTruck(); // V7-M: Kampagne „nur Munition“: mindestens ein Versorgungs-Lkw beim Spieler
      if (mission.abilities) this.setAbilities(mission.abilities);
    }
    this.houseBatch = batchHouses(this); // V3-R2: intakte Häuser je Viertel/Material zu einem Mesh (Auslösen bei Schaden)
    this.terrain.weatherHouses?.(this.houseBatch); // V5-LAND: Hausfarben verwittert/an Szene angleichen (Vertexfarben der Kacheln)
    try { this.poles?.dispose?.(); this.poles = new TelegraphLines(this); this.poles.build(); } catch (err) { console.warn('[poles]', err); this.poles = null; } // V5-OBJ: Telegrafenmasten (Optik)
    this.unitLod = new UnitLod(this); // V3-R2: Fahrzeug-Fernformen (root.userData.lod) ab LOD_UNIT m
    const cam = mission.camera || { x: 0, z: 0 };
    this.camera.reset(cam.x, cam.z, cam.dist ?? 80, cam.yaw ?? 0);
    this.active = true;
    this.paused = false;
    this.updateVision(1, true);
    this.fow.upload(1);
    this.mapobj.applyAmbience();
    this.emit('loaded');
    this.emit('postLoad'); // V3-X: nach allen 'loaded'-Listenern (Seed-RNG für die Simulation, Medaillen-Basiswerte)
  }
  // ---- V3-M2: Missions-API Welt (Gleise, Züge, Brücken) ----
  addRailway(points, o = {}) { return this.rail.addRailway(points, o); }
  addStation(x, z, o = {}) { return this.rail.addStation(x, z, o); }
  spawnTrain(o = {}) { return this.rail.spawnTrain(o); }
  addBridge(pts, o = {}) { return this.mapobj.addBridge(pts, o); }
  get bridges() { return this.mapobj?.bridges || []; }
  dispose() {
    this.weather?.dispose();
    this.tracks?.dispose(); this.tracks = null; // V5-TRACK
    if (this.world) {
      this.gr.clearScene([this.gr.hemi, this.gr.sun, this.gr.sun.target, this.gr.sky]);
      // Effekt-Lichter wurden entfernt; neue werden in Effects erzeugt
    }
    for (const u of this.units) if (u._cone) { this.scene.remove(u._cone); u._cone.material.dispose(); }
    this.units = []; this.missiles = []; this.selected = [];
    this.unitMap = new Map();
    this.active = false;
  }

  // ================== Einheiten ==================
  spawn(typeKey, side, x, z, opts = {}) {
    let owner = side === 'N' ? null : (opts.owner !== undefined && this.playerById(opts.owner) ? this.playerById(opts.owner).id : this.playersOfTeam(side)[0]?.id ?? null);
    if (this.coop && side !== 'N' && opts.owner === undefined) owner = this.coop.ownerFor?.(typeKey, side, opts) ?? owner; // V3-RS: Koop – Einheiten auf beide Spieler verteilen (js/net/coop.js)
    const u = new Unit(this, typeKey, side, x, z, { ...opts, owner });
    this.units.push(u);
    this.unitMap.set(u.id, u);
    const t = u.type;
    if (t.structure) {
      if (typeKey === 'house') this.terrain.blockRect(x, z, opts.house.w, opts.house.d, opts.house.rot);
      else if (t.build?.mines && !opts.noBlock) this.mineNav?.add(u); // V7-P1: Minen sperren nur für Teams, die sie kennen (gamepath.js MineNav)
      else if (!t.bridge && !opts.noBlock) u._navStamp = this.terrain.stampStruct(x, z, Math.max(2, u.radius * 0.8)); // V7-P1: beim Entfernen freigegeben
      if (opts.y !== undefined) { u.pos.y = opts.y; u.root.position.y = opts.y; u.root.updateMatrix(); }
      if (opts.rot !== undefined) { u.heading = opts.rot; u.root.rotation.y = opts.rot; u.root.updateMatrix(); }
    }
    if (t.build && u.build?.progress >= 1 && (t.build.blocks || t.build.blocksInfantry) && this.logi) this.logi.rebuildTraps();
    if (opts.order) u.moveTo(opts.order[0], opts.order[1]);
    this.mission?.onSpawn?.(this, u, opts); // MP-T7: missionsspezifische Einheitenwerte (Gefecht: Fraktionsausgleich)
    if (opts.cargo && this.trans) this.trans.loadNew(u, opts.cargo); // V3-M2: Insassen
    return u;
  }
  // Gruppe in Formation spawnen
  spawnGroup(list, side, x, z, opts = {}) {
    const out = [];
    let i = 0;
    const cols = opts.cols || 4, sp = opts.spacing || 5;
    const heading = opts.heading ?? (side === 'UA' ? Math.PI : 0);
    for (const [type, count] of list) {
      for (let k = 0; k < count; k++) {
        const r = Math.floor(i / cols), c = i % cols;
        const ox = (c - (cols - 1) / 2) * sp, oz = r * sp;
        const cx = Math.cos(heading), sx = Math.sin(heading);
        let px = x + ox * cx + oz * sx * -1, pz = z + ox * -sx + oz * cx * -1;
        const lim = this.terrain?.half ? this.terrain.half - 6 : Infinity; // V7-R2: Spawns außerhalb der Karte an den Rand holen (Einheiten blieben sonst stecken)
        if (Math.abs(px) > lim || Math.abs(pz) > lim) {
          if (!this._oobWarned) { this._oobWarned = true; console.warn('[spawnGroup] Spawn außerhalb der Karte an den Rand geholt:', type, Math.round(px), Math.round(pz)); }
          px = Math.max(-lim, Math.min(lim, px)); pz = Math.max(-lim, Math.min(lim, pz));
        }
        const u = this.spawn(type, side, px, pz, { ...opts, heading, ai: opts.ai ? JSON.parse(JSON.stringify(opts.ai)) : null });
        if (opts.ai?.onArrive) u.ai.onArrive = opts.ai.onArrive;
        out.push(u);
        i++;
      }
    }
    return out;
  }
  unitById(id) { return this.unitMap.get(id) || (typeof id === 'string' ? this.unitMap.get(Number(id)) : undefined) || null; }
  removeUnit(u) {
    const i = this.units.indexOf(u);
    if (i >= 0) this.units.splice(i, 1);
    if (this.unitMap.get(u.id) === u) this.unitMap.delete(u.id);
    const s = this.selected.indexOf(u);
    if (s >= 0) { this.selected.splice(s, 1); this.emit('selection'); }
    if (u.ring) { this.scene.remove(u.ring); u.ring = null; }
    if (u.detonated) this.scene.remove(u.root);
    // V7-P1: Rasterzellen des Bauwerks freigeben (nur Zellen ohne andere Sperre) bzw. Minenfeld aus der Wegfindung nehmen
    if (u._navStamp) { const s = u._navStamp; u._navStamp = null; if (this.terrain.releaseStruct(s) && !(u.type.build?.blocks || u.type.build?.blocksInfantry)) this.logi?.rebuildTraps(); }
    if (u._mnav !== undefined) this.mineNav?.remove(u);
    if (u.type.build) this.logi?.onBuildingGone(u);
    if (u.garrison || u.occupants) this.gar?.onRemove(u);
    if (u.cargo?.length || u.towing || u.towedBy) this.trans?.onRemove(u);
    if (this.mission?.onRemove) this.mission.onRemove(this, u);
  }
  killUnit(u, killer, silent = false) {
    if (!u.alive) return;
    this._inDie = true; // Online-Host: Effekte des Todes spielen Clients selbst ab (Event 'die')
    try { u.die(killer, silent); } finally { this._inDie = false; }
    this.trans?.onDeath(u, killer); // V3-M2: Insassen (anteilig tot, Rest verwundet), Zugverbindung lösen
    this.removeUnit(u);
    if (u.train) this.rail?.onDeath(u);
    // Statistik je Spieler (game.stats spiegelt den lokalen Spieler)
    if (u.side !== 'N' && !u.type.build) {
      const victim = this.ownerPlayer(u);
      if (victim && !u.type.kamikaze) victim.stats.lost++;
      // Ohne Verursacher (Störsender, Lebensdauer …) zählt der Abschuss für den ersten Spieler des Gegnerteams
      const credit = killer ? (killer.side !== u.side && killer.side !== 'N' ? this.ownerPlayer(killer) : null) : this.playersOfTeam(otherTeam(u.side))[0];
      if (credit) credit.stats.kills++;
    }
    if (killer) killer.kills = (killer.kills || 0) + 1;
    this.tac?.onKill(u, killer);
    if (this.mission?.onKill) this.mission.onKill(this, u, killer);
    this.emit('kill', u, killer, silent);
  }
  applyDamage(target, dmg, w, src, opts = {}) {
    if (!target.alive || target.invulnerable) return;
    const tt = target.type;
    if (w.ew && tt.ewImmune) return; // EloKa-Waffen gegen Glasfaser-Drohnen wirkungslos
    if (tt.droneResist && w.kind === 'kamikaze') dmg *= 1 - tt.droneResist; // Dachkäfig gegen FPV/Lancet
    if (tt.iedResist && w.mine) dmg *= 1 - tt.iedResist; // minengeschützte Fahrzeuge (MRAP)
    let mul = w.vs ? (w.vs[target.armor] ?? 0) : 1;
    if (target.armor === 'heavy' && !opts.topAttack && !opts.noFront && src && src.pos) {
      // Frontpanzerung
      const ang = Math.atan2(src.pos.x - target.pos.x, src.pos.z - target.pos.z);
      let d = Math.abs(((ang - target.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      mul *= d < 0.7 ? 0.65 : d > 2.4 ? 1.5 : 1.0;
    }
    if (opts.topAttack && target.armor === 'heavy') mul *= 1.25;
    const gren = !!opts.grenade; // Handgranate landet in der Stellung: Wald/Haus/Graben schützen kaum
    if (target.type.infantry && this.terrain.inForest(target.pos.x, target.pos.z)) mul *= gren ? 0.9 : 0.7;
    if (target.garrison) mul *= GAR.hitMul; // Insassen: starke Deckung
    else if (target.type.infantry && !gren && this.nearHouse(target.pos.x, target.pos.z)) mul *= 0.6;
    if (target.type.infantry && this.logi && !gren) mul *= this.logi.coverMul(target); // Sandsäcke / Graben
    if (this.mission?.damageMul && target.side !== 'N' && !this.ownerPlayer(target)?.ai) mul *= this.mission.damageMul;
    const amount = dmg * mul * srand(0.85, 1.15);
    if (target.occupants?.length) this.gar.onHouseHit(target, dmg, w, src);
    if (amount <= 0) return;
    this.tac?.onHit(target, amount, w, src, opts); // Niederhalten, Erfahrung, Fahrzeugmodule, Hinterhalt auslösen
    if (!target.alive) return;
    target.hp -= amount;
    target.lastHit = this.time;
    if ((target.camo || target.camoWork > 0) && amount >= 1) this.camo.set(target, false); // V7-E: Treffer reißt das Tarnnetz herunter (enttarnt, neu tarnen nötig)
    if (target.type.key === 'house' && target.hp > 0) this._houseDamageFx(target, w);
    if (target.hp > 0 && target.type.vehicle && !target.type.structure) this.logi.onVehicleHit(target, amount, src); // V6-A: Aussteigen bei schwerem Treffer in allen Modi
    if (amount > 5 && !target.type.structure) { if (this.isOwn(target)) this.emit('underAttack', target); else if (this.net?.isHost) this.net.attacked?.(target); }
    // KI reagiert auf Beschuss (teamneutral)
    if (target.ai && src && src.alive && src.side !== target.side && !target.order && target.ai.mode !== 'convoy' && !target.type.structure && target.moveMode !== 'hold') {
      if (target.ai.mode === 'hold' && target.ai.reactive !== false) { /* bleibt stehen */ }
      else if (src.visibleTo?.(target.side) || srandom() < 0.3) target.attack(src);
    }
    if (target.hp <= 0) this.killUnit(target, src && src.side ? src : null);
  }
  // ---- Gebäudeschaden: Stufen 0-3 (Optik in models.js) + Rauch/Feuer ----
  _houseDamageFx(u, w) {
    const r = Math.max(0, u.hp) / u.maxHp;
    let st = r <= 0.15 ? 3 : r <= 0.4 ? 2 : r <= 0.7 ? 1 : 0;
    const inc = !!(w && w.incendiary);
    if (inc) st = Math.max(st, 2);
    if (st > (u.damageStage || 0)) this.setHouseDamage(u, st, inc);
    else if (inc && !(u.fireUntil > this.time)) this._houseFire(u, 45, 0.7);
  }
  // Auch für Netzwerk-Clients nutzbar: setHouseDamage(u, stage) stellt dieselbe Optik her
  setHouseDamage(u, st, ignite = false) {
    if (!u.root || !u.root.userData.setDamage) return;
    u.damageStage = st;
    setBuildingDamage(u.root, st);
    const flam = { wood: 0.9, brick: 0.5, concrete: 0.25, mud: 0.15 }[buildingClass(u.root)] ?? 0.4;
    u.smokeUntil = this.time + (st === 1 ? 25 : st === 2 ? 60 : 120);
    if (st >= 2 && (ignite || srandom() < flam * (st === 3 ? 1.2 : 0.7))) this._houseFire(u, st === 3 ? 70 : 30, st === 3 ? 1.0 : 0.6);
    if (u._fxLoop) return;
    u._fxLoop = true;
    const tick = () => {
      if (!u.alive || !u.root.parent) { u._fxLoop = false; return; }
      if (this.time < u.smokeUntil && this.effects.smoke) {
        const s2 = u.damageStage || 1, m = this.effects.mul ?? 1;
        for (let i = 0; i < s2; i++) {
          if (vrandom() > 0.7 * m) continue;
          const p = buildingFxPoint(u.root, s2 >= 2 && vrandom() < 0.5 ? 'roof' : 'win'), g = s2 >= 2 ? 0.1 : 0.32;
          this.effects.smoke.emit(p.x + rand(-0.3, 0.3), p.y, p.z + rand(-0.3, 0.3), rand(-0.2, 0.2), rand(1.6, 3), rand(-0.2, 0.2), rand(1.2, 2.0) * (0.6 + 0.3 * s2), rand(3.5, 6), g, g, g, s2 >= 2 ? 0.7 : 0.5, { grow: 1.4, drag: 0.4, fadeIn: 0.1 });
        }
      }
      this.later(0.2, tick);
    };
    this.later(0.2, tick);
  }
  _houseFire(u, dur, intensity) {
    const list = this._fireHouses || (this._fireHouses = []);
    for (let i = list.length - 1; i >= 0; i--) if (!list[i].alive || list[i].fireUntil <= this.time) list.splice(i, 1);
    if (list.length >= (this.settings.quality === 'low' ? 3 : 6) && !list.includes(u)) return; // Feuer begrenzen, Rest nur Rauch
    if (!list.includes(u)) list.push(u);
    u.fireUntil = this.time + dur;
    this.effects.addEmitter(buildingFxPoint(u.root, (u.damageStage || 0) >= 2 ? 'roof' : 'win'), 0, dur, intensity);
  }
  // srcType (K1): Typangabe des Verursachers für Verlustprotokolle (sonst aus der Waffe: Artillerie/Granate …)
  splashDamage(x, z, r, dmg, w, side, exclude, hitAll = false, owner = null, srcType = null) {
    this.tac?.onBlast(x, z, r, dmg, side, hitAll);
    this.mapobj?.onBlast(x, z, r, dmg, w); // V3-M2: Brücken unter Beschuss
    let src = null;
    for (const u of [...this.units]) {
      if (!u.alive || u === exclude) continue;
      if (u.garrison) continue; // V3-R: Insassen nur über das Haus (Garrison.onHouseHit), nicht alle auf einem Punkt
      if (u.side === side && !hitAll) continue;
      if (u.type.air && u.curAlt > 4) continue;
      const d = Math.hypot(u.pos.x - x, u.pos.z - z) - u.radius * 0.7;
      if (d > r) continue;
      const k = 1 - Math.max(0, d) / r;
      let mul = 1;
      if (u.side === side) mul = 0.5; // Eigenbeschuss (Artillerie) abgeschwächt
      src ||= { pos: new THREE.Vector3(x, 0, z), alive: false, side, owner, type: srcType || blastSrcType(w) };
      this.applyDamage(u, dmg * k * mul, w, src, { topAttack: true });
    }
  }
  // Neues Hindernis (Wrack): Einheiten, deren Weg hindurchführt, planen neu
  // team (V7-P1): nur Einheiten dieses Teams (Minenfeld wurde diesem Team bekannt)
  onObstacleAdded(x, z, r, vehOnly = false, team = null) { this.markRepath([x, z, r], vehOnly, team); }
  // K2 (W3): Einheiten, deren Weg einen der Kreise C = [x, z, r, x, z, r, …] schneidet, nur vormerken (höchstens einmal).
  //   Vorher plante jede betroffene Einheit sofort und je Hindernis neu: 60 auf einmal bekannte Minenfelder → 770 Wegsuchen in einem
  //   Schritt. flushRepaths (Ende von stepSim) plant die Vorgemerkten in fester Reihenfolge, höchstens REPATH_STEP je Schritt.
  markRepath(C, vehOnly = false, team = null) {
    if (this.net?.isClient) return; // Online-Client: keine Simulation (stepClient), Wege kommen vom Host
    const Q = this.repathQ || (this.repathQ = []);
    for (const u of this.units) {
      if (u._repath || !u.alive || u.type.air || u.type.naval || u.type.structure || !u.path || !u.path.length) continue;
      if (vehOnly && !u.type.vehicle) continue; // Panzersperren sperren nur Fahrzeuge
      if (team && u.side !== team) continue;
      let hit = false, px = u.pos.x, pz = u.pos.z;
      for (const [wx, wz] of u.path) {
        const dx = wx - px, dz = wz - pz, l2 = dx * dx + dz * dz || 1;
        for (let q = 0; q < C.length; q += 3) {
          // Abstand Hindernis zur Wegstrecke
          const x = C[q], z = C[q + 1];
          const t = Math.max(0, Math.min(1, ((x - px) * dx + (z - pz) * dz) / l2));
          if (Math.hypot(px + dx * t - x, pz + dz * t - z) < C[q + 2] + u.radius) { hit = true; break; }
        }
        if (hit) break;
        px = wx; pz = wz;
      }
      if (!hit) continue;
      u._repath = true; Q.push(u);
    }
  }
  flushRepaths() {
    const Q = this.repathQ;
    if (!Q?.length) return;
    let n = 0, i = 0;
    for (; i < Q.length && n < REPATH_STEP; i++) {
      const u = Q[i];
      if (!u._repath) continue; // inzwischen selbst neu geplant (computePath)
      u._repath = false;
      if (!u.alive || !u.path || !u.path.length) continue;
      const end = u.path[u.path.length - 1];
      u.computePath(end[0], end[1]); // wie jede andere Planung: Fahrzeugbreite, schwere Fahrzeuge, Räumauftrag
      n++;
    }
    Q.splice(0, i);
  }
  nearHouse(x, z) {
    const k = this.terrain.cellIndex(x, z);
    if (k < 0) return false;
    const gw = this.terrain.gw, b = this.terrain.gBlocked;
    const hb = (v) => v && v !== 4 && v !== 5; // 4 Panzersperre, 5 Draht: keine Hausdeckung
    return hb(b[k - 1]) || hb(b[k + 1]) || hb(b[k - gw]) || hb(b[k + gw]);
  }
  hasRadar(side, key) {
    const c = this.radarCache[key + side];
    if (c && c.t === this.time) return c.v; // V3-R1: je Simulationszeit statt je Bild (game.frame zählt auch Bilder ohne Schritt)
    const v = this.units.some((u) => u.alive && u.side === side && u.type.key === key);
    this.radarCache[key + side] = { t: this.time, v };
    return v;
  }
  unitAt(x, z, side, r = 6) {
    let best = null, bd = r;
    for (const u of this.units) {
      if (side && u.side !== side) continue;
      const d = Math.hypot(u.pos.x - x, u.pos.z - z) - u.radius;
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }
  // V6-A: verlassenes Gerät (Besatzung ausgestiegen) zählt für Missionsziele nicht mehr als „lebend“
  byTag(tag, alive = true) { return this.units.filter((u) => u.tags.has(tag) && (!alive || (u.alive && !u.abandoned))); }
  countTag(tag) { return this.units.reduce((n, u) => n + (u.alive && !u.abandoned && u.tags.has(tag) ? 1 : 0), 0); }
  // Eigene (lokaler Spieler) bzw. feindliche (aus Sicht des lokalen Teams) Einheiten
  playerUnits() { return this.units.filter((u) => u.owner === this._localPlayerId && u.side !== 'N' && u.alive && !u.type.structure); }
  enemyUnits() { return this.units.filter((u) => u.side !== this.localSide && u.side !== 'N' && u.alive); }
  unitsOf(playerId) { const p = this.playerById(playerId); return p ? this.units.filter((u) => u.alive && u.owner === p.id) : []; }
  unitsInArea(x, z, r, side) { return this.units.filter((u) => u.alive && (!side || u.side === side) && Math.hypot(u.pos.x - x, u.pos.z - z) < r); }

  // ================== Kommandos ==================
  // Einstieg für Input/HUD: Client schickt an den Host, sonst direkt ausführen
  issueCommand(cmd) {
    if (this.replayDriver || this.spectator) return false; // V3-RS: Wiederholung bzw. Zuschauer – keine Befehle
    if (this.net?.isClient) return this.net.sendCommand(cmd);
    const R = this.recorder?.on ? this.recorder : null; // V3-X: Spielerkommandos für Speichern/Laden protokollieren
    if (!R) return this.command(this._localPlayerId, cmd);
    R.onCommand(cmd);
    return R.sim(() => this.command(this._localPlayerId, cmd));
  }
  // Validiert und führt ein serialisierbares Kommando eines Spielers aus
  command(playerId, cmd) {
    const p = this.playerById(playerId);
    if (!p || p.defeated || !cmd || typeof cmd !== 'object' || !this.active) return false;
    const ids = Array.isArray(cmd.ids) ? cmd.ids : [];
    // Einheiten in Panik sind kurz nicht steuerbar
    const units = ids.map((id) => this.unitById(id)).filter((u) => u && u.alive && u.owner === p.id && u.side === p.team && !(u.panicT > 0));
    const fin = (v) => typeof v === 'number' && Number.isFinite(v);
    let ok = false;
    // V3-M2: Befehlskette (Shift) – anhängen statt ersetzen; ein neuer Befehl ohne queue löscht die Kette
    if (cmd.queue && ORD.queueable.has(cmd.t) && units.length) {
      ok = this.orders.enqueue(p, cmd, units);
      if (ok) this.emit('command', p.id, cmd);
      return !!ok;
    }
    if (!cmd.fromQueue && units.length && (ORD.queueable.has(cmd.t) || cmd.t === 'stop' || cmd.t === 'retreat')) for (const u of units) { u.queue = null; if (cmd.t !== 'unload') u.retreat = null; }
    if (units.length && ORD.queueable.has(cmd.t) && cmd.t !== 'move') for (const u of units) u.facing = null; // V7-R: neuer Auftrag hebt die gesetzte Blickrichtung auf
    switch (cmd.t) {
      case 'move': {
        if (!units.length || !fin(cmd.x) || !fin(cmd.z)) return false;
        const rail = units.filter((u) => u.train);
        if (rail.length) ok = this.rail.orderMove(rail, cmd.x, cmd.z);
        const rest = units.filter((u) => !u.train);
        for (const u of rest) u.facing = fin(cmd.dir) ? cmd.dir : null; // V7-R: Bewegen mit Ausrichtung – am Ziel in Zugrichtung schauen
        if (rest.length) ok = this.issueOrder(rest, cmd.x, cmd.z, null, { attackMove: !!cmd.attackMove, playerId: p.id, formation: cmd.formation, dir: fin(cmd.dir) ? cmd.dir : null }) || ok; // V6-B: dir = Ausrichtung
        break;
      }
      case 'attack': {
        const t = this.unitById(cmd.target);
        if (!units.length || !t || !t.alive || t.side === p.team || t.invulnerable) return false;
        // Ziel muss für das Team aufgeklärt sein (Strukturen: erkundet)
        if (t.side !== 'N' && !(t.type.structure ? this.fowFor(p.team).isExplored(t.pos.x, t.pos.z) : t.visibleTo(p.team))) return false;
        for (const u of units) if (u.ambush?.on) u.ambush.on = false; // Angriffsbefehl gibt das Feuer frei
        ok = this.issueOrder(units, t.pos.x, t.pos.z, t, { playerId: p.id });
        break;
      }
      case 'stop':
        if (!units.length) return false;
        units.forEach((u) => { u.stop(); u.throwOrder = null; u.embarkGoal = null; u.unloadAt = null; u.hitchGoal = null; u.bridgeJob = null; u.retreat = null; });
        this.rail.stop(units);
        ok = true;
        break;
      case 'hold': {
        if (!units.length) return false;
        const v = cmd.value === undefined ? !units.every((u) => u.holdFire) : !!cmd.value;
        units.forEach((u) => { u.holdFire = v; u.fireMode = v ? 'hold' : 'free'; }); // V3-M2: einheitlich mit stance.fire
        ok = true;
        break;
      }
      case 'build': case 'clearmines': case 'demolish':
        if (!this.logistics || !units.length) return false;
        ok = this.logi.command(p, cmd, units);
        break;
      case 'bailout': case 'crew': // V6-A: Aussteigen/Besetzen von Gerät in allen Spielmodi
        if (!units.length) return false;
        ok = this.logi.command(p, cmd, units);
        break;
      case 'garrison': case 'ungarrison':
        ok = this.gar.command(p, cmd, units);
        break;
      case 'binoculars': {
        const ob = units.filter((u) => u.bino);
        if (!ob.length || !fin(cmd.x) || !fin(cmd.z)) return false;
        for (const u of ob) { u.bino.yaw = Math.atan2(cmd.x - u.pos.x, cmd.z - u.pos.z); if (!u.moving) u.heading = u.bino.yaw; }
        ok = true;
        break;
      }
      case 'smoke': case 'grenade': case 'ambush': case 'dig':
        ok = this.tac.command(p, cmd, units);
        break;
      case 'ability':
        if (!fin(cmd.x) || !fin(cmd.z)) return false;
        ok = this.useAbility(p.id, cmd.ability, cmd.x, cmd.z);
        break;
      case 'camo': // V7-T: Tarnnetz (Fahrzeuge/Geschütze)
        ok = this.camo.command(p, cmd, units);
        break;
      case 'pickmines': case 'laymines': case 'repair': // V6-B: Minen legen / Bergepanzer-Reparatur in allen Spielmodi
        ok = this.logi.command(p, cmd, units);
        break;
      default: {
        // V3-M2: Haltung/Rückzug/Formation, Transport, Brücken
        const r = this.orders.command(p, cmd, units) ?? this.trans.command(p, cmd, units) ?? this.mapobj.command(p, cmd, units);
        if (r === undefined) return false;
        ok = r;
      }
    }
    if (ok) {
      if (p.id === this._localPlayerId && /^(stop|hold|ambush|dig|smoke|grenade|stance|retreat|face|formation|embark|unload|hitch|unhitch|pickmines|laymines|repair|blowbridge|buildbridge|bailout|crew|camo)$/.test(cmd.t)) this.audio.ui('ack');
      this.emit('command', p.id, cmd);
    }
    return !!ok;
  }
  // Interne Befehlslogik (Formation); Validierung erfolgt in command()
  issueOrder(units, x, z, target, { attackMove = false, playerId = this._localPlayerId, formation = null, dir = null } = {}) {
    // Züge (V3-M2): Angriff ja (Turm), Bewegung nur über rail.orderMove
    if (target && target.side !== units[0]?.side) for (const u of units) if (u.train && u.alive) u.attack(target);
    units = units.filter((u) => u.alive && !u.type.structure && u.speed > 0 && !u.towedBy);
    if (!units.length) return false;
    for (const u of units) { if (u.garrison) this.gar.leave(u); u.garrisonGoal = null; u.throwOrder = null; }
    const fb = playerId === this._localPlayerId; // Rückmeldung nur für den lokalen Spieler
    if (fb) this.audio.ui('ack');
    if (target && target.side !== units[0].side) {
      for (const u of units) { u.attack(target); if (u.order) u.order.explicit = true; }
      if (fb) this.effects.marker(target.pos.x, target.pos.z, 0xff4040, 0.8, Math.max(2, target.radius + 1));
      return true;
    }
    // Formation um den Zielpunkt (V3-M2: Block/Reihe/Keil/Kolonne je Spieler bzw. Kommando, Abstände nach Einheitengröße)
    const kind = formation || this.orders.formationOf(playerId, units);
    this.orders.moveGroup(units, x, z, kind, { attackMove, dir }); // V6-B: Linie/Keil/Kolonne marschieren geschlossen (orders.js)
    if (fb) this.effects.marker(x, z, attackMove ? 0xe0a050 : 0xc8dc96, 0.8, 2); // V5-T9: gedämpfte Befehlsmarker
    return true;
  }
  ringMatFor(u) { return this.isOwn(u) ? this.ringMatOwn : u.side === this.localSide ? this.ringMatAlly : this.ringMatEnemy; }
  select(list, add = false) {
    if (!add) this.selected.forEach((u) => { if (u.ring) u.ring.visible = false; });
    const set = add ? new Set(this.selected) : new Set();
    for (const u of list) if (u.alive) set.add(u);
    this.selected = [...set];
    for (const u of this.selected) {
      if (!u.ring) {
        u.ring = new THREE.Mesh(this.ringGeo, this.ringMatFor(u));
        u.ring.renderOrder = 4;
        this.scene.add(u.ring);
      }
      u.ring.material = this.ringMatFor(u);
      u.ring.visible = true;
      const s = u.radius * 0.95 + 0.3; // V5-T9: eng an der Einheit
      u.ring.userData.s = s;
      u.ring.scale.set(s, 1, s);
    }
    this.emit('selection');
  }

  // ================== Fähigkeiten ==================
  _buildAbilities(list, owner) {
    return list.map((a) => {
      const id = typeof a === 'string' ? a : a.id;
      const def = ABILITIES[id];
      if (!def) throw new Error('Unbekannte Fähigkeit ' + id);
      return { id, def, owner, cd: 0, charges: (typeof a === 'object' && a.charges !== undefined) ? a.charges : def.charges ?? Infinity, cooldown: (typeof a === 'object' && a.cooldown) || def.cooldown };
    });
  }
  // Fähigkeiten des lokalen Spielers (HUD)
  get abilities() { return this.localPlayer?.abilities || []; }
  setAbilities(list, playerId = this._localPlayerId) {
    const p = this.playerById(playerId);
    if (!p) return;
    p.abilities = this._buildAbilities(list, p.id);
    this.emit('abilities');
  }
  abilityAvailable(a) {
    if (!a || a.cd > 0 || a.charges <= 0) return false;
    if (a.def.requires && !this.units.some((u) => u.alive && (u.owner === a.owner || (this.coop && u.side === this.coop.team)) && u.type.key === a.def.requires)) return false; // V3-RS: Koop – gemeinsame Fähigkeiten
    return true;
  }
  useAbility(playerId, abilityId, x, z) {
    const p = this.playerById(playerId);
    if (!p || p.defeated) return false;
    const a = p.abilities.find((a) => a === abilityId || a.id === abilityId);
    if (!a || !this.abilityAvailable(a)) return false;
    const wx = this.weather && !this.weather.idle ? this.weather.abilityGate(a.def) : null; // V3-W: Flugwetter
    if (wx?.abort) { this.sayTo(playerId, 'Flugleitung', wx.msg, 4); a.cd = Math.max(a.cd, (a.baseCd ?? a.cooldown) * 0.35); this.emit('abilities'); return false; }
    const r = a.def.exec(this, x, z, p);
    if (r === false) return false;
    if (wx && wx.cdMul > 1.001) { a.baseCd = a.baseCd ?? a.cooldown; a.cooldown = a.baseCd * wx.cdMul; } else if (a.baseCd) a.cooldown = a.baseCd;
    a.cd = a.cooldown;
    if (a.charges !== Infinity) a.charges--;
    this.emit('abilities');
    return true;
  }
  addAbilityCharges(id, n, playerId = this._localPlayerId) { const a = this.playerById(playerId)?.abilities.find((a) => a.id === id); if (a) { a.charges += n; this.emit('abilities'); } }
  addReveal(x, z, r, t, team = this.localSide) { this.reveals.push({ x, z, r, t, team }); this.visionT = 0; }
  trackMissile(m) { this.trackedMissile = m; }

  // ================== Gegnerische Angriffe ==================
  launchKinzhal(x, z, opts = {}) {
    const warn = opts.warning ?? 7;
    this.audio.siren();
    this.alert(opts.text || '⚠ LUFTALARM: Kinschal-Hyperschallrakete im Anflug!', warn);
    const mk = this.effects.marker(x, z, 0xff2020, warn + 4, 16);
    mk.userData.persistent = true;
    this.warnings = this.warnings || [];
    const wobj = { x, z, t: warn + 3 };
    this.warnings.push(wobj);
    this.later(Math.max(0.5, warn - 4.5), () => {
      const ang = opts.angle ?? srand(0, Math.PI * 2);
      const from = new THREE.Vector3(x + Math.sin(ang) * 380, 330, z + Math.cos(ang) * 380);
      const to = new THREE.Vector3(x, this.terrain.surface(x, z), z);
      const m = new Missile(this, {
        from, to, mode: 'straight', speed: 115, side: 'RU', model: 'hypersonic', threat: 'hypersonic', trail: 'hypersonic', scale: 1.3,
        onHit: (mm) => {
          this.effects.removeMarker(mk);
          wobj.t = 0;
          this.audio.boom();
          this.effects.explosion(mm.pos.x, mm.pos.y, mm.pos.z, 4.5);
          for (let i = 0; i < 4; i++) this.later(0.1 * i, () => this.effects.explosion(x + rand(-6, 6), mm.pos.y, z + rand(-6, 6), 2));
          this.splashDamage(x, z, 16, opts.dmg || 2800, { vs: { soft: 1, light: 1, heavy: 1, air: 0, struct: 1 } }, 'RU', null);
          this.effects.shake = 2;
          if (opts.onImpact) opts.onImpact();
        },
        onIntercepted: () => {
          this.effects.removeMarker(mk);
          wobj.t = 0;
          this.say('Flugabwehr', 'Treffer! Kinschal abgefangen!', 3);
          this.audio.boom();
          if (opts.onIntercept) opts.onIntercept();
        },
      }).register();
      this.later(0.5, () => this.audio.boom());
    });
  }
  launchCruise(fx, fz, tx, tz, opts = {}) {
    const m = new Missile(this, {
      from: new THREE.Vector3(fx, this.terrain.surface(fx, fz) + 12, fz), to: new THREE.Vector3(tx, this.terrain.surface(tx, tz) + 2, tz),
      mode: 'cruise', cruiseAlt: 12, speed: opts.speed || 40, side: 'RU', model: 'cruise', threat: 'cruise', scale: 1.1,
      onHit: (mm) => { this.effects.explosion(mm.pos.x, mm.pos.y, mm.pos.z, 3); this.splashDamage(tx, tz, 10, opts.dmg || 1800, { vs: { soft: 1, light: 1, heavy: 0.8, air: 0, struct: 1 } }, 'RU', null); if (opts.onImpact) opts.onImpact(); },
    }).register();
    return m;
  }
  launchShahed(fx, fz, target, opts = {}) {
    const u = this.spawn('shahed', 'RU', fx, fz, { ai: { mode: 'hunt', targetTag: opts.targetTag }, ...opts });
    if (target && target.alive) u.attack(target);
    else if (target) u.moveTo(target[0], target[1]);
    return u;
  }
  artilleryBarrage(x, z, r, n, { delay = 3, dmg = 200 } = {}) {
    const w = { dmg, splash: 7, vs: { soft: 1, light: 0.8, heavy: 0.4, air: 0, struct: 0.5 } };
    for (let i = 0; i < n; i++) this.combat.incomingShell(x + srand(-r, r), z + srand(-r, r), w, 'RU', delay + i * srand(0.2, 0.6), null, 1.3);
  }

  // ================== Missions-Hilfen ==================
  later(t, fn) { this.timers.push({ t: this.time + t, fn }); }
  every(t, fn, first = t) { const tm = { t: this.time + first, fn: () => { if (fn() !== false && !this.ended) { tm.t = this.time + t; this.timers.push(tm); } } }; this.timers.push(tm); }
  say(speaker, text, dur = 5) { this.emit('say', speaker, text, dur); this.audio.ui('radio'); }
  alert(text, dur = 4, kind) { this.emit('alert', text, dur, kind); } // V7-E: kind 'ok'|'info' = neutrale/positive Meldung statt roter Alarm
  // ---- Gezielte Rückmeldungen (Funk, Warnung, Ton, Marker) an Spieler/Team/alle ----
  // to: Spieler-id bzw. Spieler-Objekt | Team 'UA'|'RU' | null (alle). Lokal anzeigen, wenn gemeint;
  // der Online-Host leitet an entfernte Spieler weiter (game.net.feedback).
  isLocalTarget(to) {
    if (to === null || to === undefined) return true;
    if (to === 'UA' || to === 'RU' || to === 'N') return to === this.localSide;
    const id = typeof to === 'object' ? to.id : to;
    return String(id) === String(this._localPlayerId);
  }
  notify(to, kind, ...a) {
    if (this.isLocalTarget(to)) {
      if (kind === 'say') this.say(...a);
      else if (kind === 'alert') this.alert(...a);
      else if (kind === 'ui') this.audio.ui(a[0]);
      else if (kind === 'marker') this.effects?.marker(...a);
    }
    if (this.net?.isHost) this.net.feedback?.(to && typeof to === 'object' ? to.id : to, kind, a);
  }
  sayTo(to, speaker, text, dur = 5) { this.notify(to, 'say', speaker, text, dur); }
  alertTo(to, text, dur = 4) { this.notify(to, 'alert', text, dur); }
  uiTo(to, sound) { this.notify(to, 'ui', sound); }
  markerTo(to, x, z, color, dur, r) { this.notify(to, 'marker', x, z, color, dur, r); }
  addObjective(id, text, { optional = false, hidden = false } = {}) { this.objectives.push({ id, text, state: 'open', optional, hidden }); this.emit('objectives'); }
  setObjective(id, state) {
    const o = this.objectives.find((o) => o.id === id);
    if (!o || o.state === state) return;
    o.state = state; o.hidden = false;
    this.audio.ui(state === 'done' ? 'obj' : 'fail');
    this.emit('objectives');
    if (state === 'done') this.alert('✔ Ziel erfüllt: ' + o.text, 3);
  }
  objState(id) { return this.objectives.find((o) => o.id === id)?.state; }
  setCountdown(sec, label, onEnd) { this.countdown = { t: sec, label, onEnd }; }
  win(text) { if (this.ended) return; this.ended = true; this.later(2.5, () => this.emit('end', true, text)); }
  lose(text) { if (this.ended) return; this.ended = true; this.later(2, () => this.emit('end', false, text)); }

  // ================== Sicht ==================
  // Effektive Sichtweite eines Beobachters (Gebäude-Besatzung: höhere Position)
  sightOf(o) {
    let s = o.type.sight * (o.sightMul || 1) * (o.vet ? 1 + 0.05 * o.vet : 1); // sightMul: Gefechts-Fraktionsausgleich (MP-T7); Veteranen +5 %/Stufe
    if (o.garrison) s *= Math.min(1.5, 1 + 0.1 * (o.garrison.houseDef?.floors || 1)) * (o.type.key.includes('sniper') ? 1.15 : 1);
    if (this.weather && !this.weather.idle) s *= this.weather.sightMul(o); // V3-W: Regen/Schnee/Nebel/Nacht
    return s;
  }
  // K1: Fernglasreichweite (Nacht mindert, Leuchtrakete am Beobachter bzw. am Ziel hebt auf; weather.binoMul)
  binoRange(o, tgt) { const r = o.type.observer.range; return this.weather && !this.weather.idle ? r * this.weather.binoMul(o, tgt?.pos.x, tgt?.pos.z) : r; }
  // Sektor-Sichtradien (Nebeltextur) je Beobachter, gecacht
  _observerSectors(o) {
    const N = 24, now = this.time;
    const sight = this.sightOf(o), bino = o.bino?.on ? this.binoRange(o) : 0;
    const key = (bino ? 1 : 0) + (o.garrison ? 2 : 0) + (bino ? Math.round(o.bino.yaw * 10) * 4 : 0);
    let c = o._sec;
    if (c && c.key === key && c.sight === sight && c.bino === bino && now - c.t < 1.5 + (o.id % 5) * 0.12 && Math.abs(c.x - o.pos.x) < 1.5 && Math.abs(c.z - o.pos.z) < 1.5) return c;
    if (!c) c = o._sec = { r: new Float32Array(N), n: N };
    c.key = key; c.sight = sight; c.bino = bino; c.t = now; c.x = o.pos.x; c.z = o.pos.z;
    c.rMax = Math.max(sight, bino);
    const cone = o.type.observer?.cone || 0, yaw = o.bino?.yaw || 0;
    const fn = bino ? (a) => { let d = Math.abs(((a - yaw) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI); return d < cone / 2 ? bino : sight; } : null;
    this.vision.sectors(o, c.rMax, c.r, N, fn ? fn : () => sight);
    return c;
  }
  updateVision(dt, force = false) {
    if (this.net?.isClient) return this.updateVisionClient(dt, force);
    this.visionT -= dt;
    if (this.visionT > 0 && !force) return;
    this.visionT = 0.2;
    const t0 = performance.now();
    const t = this.terrain, V = this.vision;
    const fogOn = this.fow.enabled;
    const ls = this.localSide;
    const byTeam = { UA: [], RU: [] };
    for (const u of this.units) if (u.alive && byTeam[u.side]) byTeam[u.side].push(u);
    const revealsOf = { UA: [], RU: [] };
    for (const r of this.reveals) (revealsOf[r.team] || revealsOf.UA).push(r);
    // Nebelraster je Team (Sicht wird im Team geteilt); das lokale Team mit Verdeckung (Sektoren), andere als Kreise
    for (const team of TEAMS) {
      const f = this.fows[team];
      f.beginFrame();
      for (const o of byTeam[team]) {
        if (fogOn && team === ls && !o.type.air && !o.type.structure) { const c = this._observerSectors(o); f.revealSectors(o.pos.x, o.pos.z, c.rMax, c.r, c.n); }
        else f.reveal(o.pos.x, o.pos.z, this.sightOf(o));
      }
      for (const r of revealsOf[team]) f.reveal(r.x, r.z, r.r);
      if (!fogOn) f.revealAll();
    }
    const vc = this.mission?.vehicleConceal; // MP-T7: Fahrzeugtarnung im Wald (nur Missionen, die sie setzen – Gefecht)
    // Hinterhalt (still, nicht feuernd): nur auf kurze Distanz zu entdecken; liegende Infanterie kleiner
    const concealOf = (u) => {
      let k = baseConceal(u);
      if (camoActive(u, this.time)) k = Math.min(k, (t.inForest(u.pos.x, u.pos.z) || this.nearHouse(u.pos.x, u.pos.z)) ? CAMO.seeCover : CAMO.see); // V7-T: getarnt + stehend + nicht gerade gefeuert
      if (u.ambush?.on && !u.moving && !(u.lastFired && this.time - u.lastFired < 6)) k = Math.min(k, 0.4);
      else if (u.type.infantry && (u.supp >= 50 || u.prone)) k *= u.prone ? ORD.prone.conceal : 0.85; // V3-M2: kriechend schwerer zu sehen
      return k;
    };
    const baseConceal = (u) => {
      let c = u.type.conceal || 0;
      if (vc && u.type.vehicle && !u.type.structure) {
        // nur stehend, im Wald und ohne kürzlich gefeuert zu haben (Abschuss/Mündungsfeuer verrät das Fahrzeug 6 s lang)
        if (u.moving || !t.inForest(u.pos.x, u.pos.z) || (u.lastFired && this.time - u.lastFired < 6)) return 1;
        c = vc[u.type.key] ?? vc.default ?? 0;
      }
      if (!c) return 1;
      const cover = t.inForest(u.pos.x, u.pos.z) || this.nearHouse(u.pos.x, u.pos.z) || !!this.logi.coverOf(u);
      let k = 1 - c * (cover ? 1 : 0.45) * (u.moving ? 0.6 : 1);
      if (u.lastFired && this.time - u.lastFired < 2.5) k = Math.max(k, 0.85);
      return Math.max(0.2, k);
    };
    const check = (u, observers, reveals, team) => {
      if (u.type.structure) return true; // Strukturen gelten als bekannt (Darstellung erst nach Erkundung)
      if (u.garrison) return false;     // Insassen: nur über das Haus
      const k = concealOf(u);
      const air = u.type.air;
      const uy = air ? u.pos.y : t.surface(u.pos.x, u.pos.z);
      const cached = u._visObs && u._visObs[team];
      const test = (o) => {
        const dx = u.pos.x - o.pos.x, dz = u.pos.z - o.pos.z;
        const d2 = dx * dx + dz * dz;
        let range = air ? (o.type.airSight || o.type.sight * 1.1) : this.sightOf(o);
        if (!air && !o.type.air) {
          // erhöhte Position (Hügel, Gebäude) sieht weiter
          const up = (o.garrison ? o.garrison.roofY : o.pos.y) - uy;
          if (up > 2) range *= 1 + Math.min(0.3, (up - 2) * 0.02);
        }
        const kk = k < 1 && u.camo ? Math.min(1, k * (o.type.air ? CAMO.air : o.bino?.on || o.type.observer ? CAMO.bino : 1)) : k;
        range *= kk; // V7-T: Aufklärer/Fernglas entdecken Getarntes etwas weiter
        if (o.bino?.on && !air) {
          let a = Math.abs(((Math.atan2(dx, dz) - o.bino.yaw) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
          if (a < o.type.observer.cone / 2) range = Math.max(range, this.binoRange(o, u) * kk); // K1: nachts gemindert
        }
        if (d2 >= range * range) return false;
        if (air || o.type.air) return true; // Luftaufklärung sieht von oben über alles
        return V.unitLos(o, u);
      };
      if (cached && cached.alive && test(cached)) return true;
      for (const o of observers) { if (o !== cached && test(o)) { (u._visObs ||= {})[team] = o; return true; } }
      for (const r of reveals) if (Math.hypot(u.pos.x - r.x, u.pos.z - r.z) < r.r) return true;
      return false;
    };
    for (const team of TEAMS) {
      for (const u of byTeam[team]) u.seenBy[team] = true;
      for (const u of byTeam[otherTeam(team)]) { if (u.type.build?.hidden) continue; u.seenBy[team] = !fogOn || check(u, byTeam[team], revealsOf[team], team) || (this.debugCamo && !this.net && team === ls && (u.camo || u.camoWork > 0 || !!u.ambush?.on)); } // V7-E: Test-Schalter ?revealcamo=1 deckt Getarnte/Hinterhalte auf (nur offline)
    }
    this.logi.detectMines(byTeam); // verdeckte Minenfelder: Aufklärung durch Pioniere/Drohnen
    this._applyLocalVisibility();
    const ms = performance.now() - t0, vs = this.visionStats;
    vs.n++; vs.sum += ms; vs.last = ms; if (ms > vs.max) vs.max = ms;
  }
  // Online-Client: Nebel nur aus eigenen/verbündeten Einheiten; der Host schickt nur Feinde, die das Team sieht
  updateVisionClient(dt, force = false) {
    this.visionT -= dt;
    if (this.visionT > 0 && !force) return;
    this.visionT = 0.2;
    const ls = this.localSide, f = this.fows[ls], fogOn = f.enabled;
    f.beginFrame();
    for (const o of this.units) {
      if (!o.alive || o.side !== ls) continue;
      if (fogOn && !o.type.air && !o.type.structure) { const c = this._observerSectors(o); f.revealSectors(o.pos.x, o.pos.z, c.rMax, c.r, c.n); }
      else f.reveal(o.pos.x, o.pos.z, this.sightOf(o));
    }
    for (const r of this.reveals) if (r.team === ls) f.reveal(r.x, r.z, r.r);
    if (!fogOn) f.revealAll();
    for (const u of this.units) if (u.side !== ls && u.side !== 'N' && u.alive) u.seenBy[ls] = true;
    this._applyLocalVisibility();
  }
  // Darstellung aus Sicht des lokalen Teams (root.visible, Ringe, Auswahl)
  _applyLocalVisibility() {
    const ls = this.localSide;
    const lf = this.fows[ls];
    for (const u of this.units) {
      if (!u.alive || u.side === 'N') continue;
      const vis = !u.garrison && (u.side === ls || (u.type.build?.hidden ? u.seenBy[ls] : u.type.structure ? lf.isExplored(u.pos.x, u.pos.z) : u.seenBy[ls]));
      u.root.visible = vis;
      if (u.ring) u.ring.visible = (vis || (u.garrison && u.side === ls)) && this.selected.includes(u);
    }
    // Nicht mehr sichtbare Feinde aus Auswahl entfernen
    const before = this.selected.length;
    this.selected = this.selected.filter((u) => u.side === ls || u.side === 'N' || u.seenBy[ls] || u.type.structure);
    if (before !== this.selected.length) this.emit('selection');
  }

  // ================== Hauptschleife ==================
  update(dt) {
    if (!this.active) return;
    if (this.replayDriver) return this.replayDriver.frame(dt); // V3-RS: Wiederholung – Simulation aus dem Protokoll (replay.js)
    this.frame = (this.frame || 0) + 1;
    // V3-X: bei aktiver Aufzeichnung (Speichern/Laden) dt quantisiert und Simulation im Seed-RNG (savegame.js)
    // V3-RS: auch der Online-Host zeichnet auf (Wiederholung mit den Kommandos aller Spieler)
    const R = this.recorder?.on && !this.recorder.replaying && (!this.net || this.net.isHost) ? this.recorder : null;
    let edt = Math.min(dt, 0.05);
    if (!this.paused) {
      if (R) edt = R.quantize(edt);
      const sdt = edt * (this.speedMul || 1);
      if (sdt > 0) {
        if (R) R.enter();
        try {
          this.time += sdt;
          this.weather?.update(sdt);
          this.stepSim(sdt);
        } finally { if (R) R.exit(); }
      }
    }
    fowUniforms.uTime.value = performance.now() / 1000;
    this.camera.update(dt);
    this.effects.setScale(this.gr.intH || 800);
    if (!this.paused && edt > 0) this.effects.update(edt);
    this.tracks?.update(this.paused ? 0 : edt * (this.speedMul || 1)); // V5-TRACK
    this.updateRings();
    this.updateCones();
    this.orders?.updateVisual(); // V3-M2: Wegpunktlinie der gewählten eigenen Einheiten
    if (!this.paused) this.mapobj?.updateSound(Math.min(dt, 0.1)); // Motor-/Umgebungsklang
  }
  stepSim(dt) {
    if (this.net?.isClient) return this.stepClient(dt);
    // Timer
    for (let i = this.timers.length - 1; i >= 0; i--) {
      if (this.timers[i].t <= this.time) { const tm = this.timers.splice(i, 1)[0]; tm.fn(); }
    }
    for (let i = this.animations.length - 1; i >= 0; i--) {
      const a = this.animations[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      a.fn(k, dt);
      if (k >= 1) this.animations.splice(i, 1);
    }
    for (const r of this.reveals) r.t -= dt;
    this.reveals = this.reveals.filter((r) => r.t > 0);
    for (const z of this.jamZones) {
      z.t -= dt;
      for (const u of this.units) if (u.side !== (z.team || 'UA') && u.side !== 'N' && u.alive && u.type.air && u.type.key !== 'ka52' && !u.jammed && Math.hypot(u.pos.x - z.x, u.pos.z - z.z) < z.r) u.jammed = srand(0.5, 2);
    }
    this.jamZones = this.jamZones.filter((z) => z.t > 0);
    if (this.warnings) this.warnings = this.warnings.filter((w) => (w.t -= dt) > 0);
    // Einheiten
    const list = [...this.units];
    for (const u of list) if (u.alive) u.update(dt);
    this.logi.update(dt);
    this.tac.update(dt);
    this.camo.update(dt); // V7-T
    this.gar.update(dt);
    // V3-M2: Transport/Schleppen, Züge, Walzen/Brücken, Befehlsketten, Fallschirme
    this.trans.update(dt);
    this.rail.update(dt);
    this.mapobj.update(dt);
    this.orders.update(dt);
    this.support.update(dt);
    this.separate();
    // Flugkörper
    for (const m of this.missiles) m.update(dt);
    this.missiles = this.missiles.filter((m) => !m.dead);
    if (this.trackedMissile?.dead) this.trackedMissile = null;
    this.updateVision(dt);
    this.mineNav?.sync(); // V7-P1: neu bekannte/geräumte Minenfelder in die Wegfindung je Team übernehmen
    this.flushRepaths(); // K2 (W3): vorgemerkte Neuplanungen (Minenfelder, Wracks, Sperren) gebündelt
    this.fow.upload(dt); // nur die Textur des lokalen Teams
    // Countdown
    if (this.countdown) {
      this.countdown.t -= dt;
      if (this.countdown.t <= 0) { const c = this.countdown; this.countdown = null; c.onEnd && c.onEnd(); }
    }
    // Fähigkeiten-Cooldowns
    for (const p of this.players) if (!p.coopShare) for (const a of p.abilities) if (a.cd > 0) a.cd = Math.max(0, a.cd - dt); // V3-RS: Koop-Partner teilt die Liste
    if (this.mission && !this.ended) {
      if (this.demo) { this.mission.demoUpdate && this.mission.demoUpdate(this, dt); }
      else if (this.mission.update) this.mission.update(this, dt);
      // Standard-Niederlage: alle eigenen Einheiten verloren
      if (!this.demo && !this.ended && this.time > 3 && !this.mission.noDefaultDefeat) this.checkDefeat();
    }
    // Audio-Hörer
    this.audio.listener.x = this.camera.target.x; this.audio.listener.z = this.camera.target.z; this.audio.listener.zoom = this.camera.dist;
  }
  // Online-Client: keine autoritative Simulation. Nur Optik (Timer für Todesanimationen, Animationen, Flugkörper ohne
  // Wirkung), Einheiten-Interpolation (Unit.updateRemote), eigener Nebel, Abklingzeiten zwischen den Snapshots.
  stepClient(dt) {
    for (let i = this.timers.length - 1; i >= 0; i--) {
      if (this.timers[i].t <= this.time) { const tm = this.timers.splice(i, 1)[0]; tm.fn(); }
    }
    for (let i = this.animations.length - 1; i >= 0; i--) {
      const a = this.animations[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      a.fn(k, dt);
      if (k >= 1) this.animations.splice(i, 1);
    }
    for (const r of this.reveals) r.t -= dt;
    this.reveals = this.reveals.filter((r) => r.t > 0);
    for (const u of [...this.units]) if (u.alive) u.update(dt);
    this.gar.update(dt);
    this.tac.updateClient(dt);
    this.camo.update(dt); // V7-T: nur Optik (Netz)
    this.support.update(dt); // Fallschirm-Optik
    for (const m of this.missiles) m.update(dt);
    this.missiles = this.missiles.filter((m) => !m.dead);
    if (this.trackedMissile?.dead) this.trackedMissile = null;
    this.updateVision(dt);
    this.fow.upload(dt);
    for (const p of this.players) if (!p.coopShare) for (const a of p.abilities) if (a.cd > 0) a.cd = Math.max(0, a.cd - dt); // V3-RS: Koop-Partner teilt die Liste
    if (this.mission?.netUpdate) this.mission.netUpdate(this, dt);
    this.audio.listener.x = this.camera.target.x; this.audio.listener.z = this.camera.target.z; this.audio.listener.zoom = this.camera.dist;
  }
  hasCombatUnits(p) { return this.units.some((u) => u.owner === p.id && u.alive && !u.type.structure && !u.type.kamikaze); }
  checkDefeat() {
    if (this.coop) { // V3-RS: Koop-Kampagne – verloren erst, wenn beide Spieler keine Einheiten mehr haben (kein automatischer Sieg)
      const hs = this.coop.humans.map((id) => this.playerById(id)).filter(Boolean);
      if (hs.length && hs.every((p) => !this.hasCombatUnits(p))) { for (const p of hs) p.defeated = true; this.lose('Alle Einheiten sind gefallen.'); }
      return;
    }
    if (!this.teamMode) {
      // Kampagne: nur der lokale Spieler
      const lp = this.localPlayer;
      if (lp && !this.hasCombatUnits(lp)) { lp.defeated = true; this.lose('Alle Einheiten sind gefallen.'); }
      return;
    }
    for (const p of this.players) {
      if (p.defeated || this.hasCombatUnits(p)) continue;
      p.defeated = true;
      this.emit('playerDefeated', p);
    }
    const ls = this.localSide;
    const teamDown = (t) => { const ps = this.playersOfTeam(t); return ps.length > 0 && ps.every((p) => p.defeated); };
    if (teamDown(ls)) this.lose('Euer Team wurde besiegt.');
    else if (teamDown(otherTeam(ls))) this.win('Alle gegnerischen Spieler wurden besiegt.');
  }
  // Abstoßung zwischen Bodeneinheiten; einfaches räumliches Raster (Zellen 10 m) statt O(n²) über alle Einheiten
  separate() {
    const CS = 10;
    const grid = this._sepGrid || (this._sepGrid = new Map());
    for (const arr of grid.values()) arr.length = 0;
    const list = this._sepList || (this._sepList = []);
    list.length = 0;
    for (const u of this.units) {
      if (!u.alive || u.type.structure || u.type.air || u.type.rail || u.towedBy || u.dropping) continue; // V3-M2: Züge/Geschütze am Haken
      const cx = Math.floor(u.pos.x / CS), cz = Math.floor(u.pos.z / CS);
      u._sepI = list.length; u._sepCx = cx; u._sepCz = cz;
      list.push(u);
      const key = (cx + 4096) * 8192 + (cz + 4096);
      let arr = grid.get(key);
      if (!arr) grid.set(key, (arr = []));
      arr.push(u);
    }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      const cell = grid.get((a._sepCx + ox + 4096) * 8192 + (a._sepCz + oz + 4096));
      if (!cell) continue;
      for (let j = 0; j < cell.length; j++) {
        const b = cell[j];
        if (b._sepI <= i || !a.alive) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const r = (a.radius + b.radius) * 0.8;
        if (Math.abs(dx) > r || Math.abs(dz) > r) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, nz = dz / d;
        // Massebasiertes Ausweichen: schwere und stehende Einheiten lassen sich kaum schieben,
        // die bewegte/leichtere Einheit weicht aus. Fahrzeug gegen Fahrzeug nur sanft auflösen.
        const ma = this._sepMass(a), mb = this._sepMass(b);
        let wa = mb / (ma + mb);
        // Fährt ein Fahrzeug an einem stehenden vorbei, weicht nur das fahrende aus (sofern es Platz hat)
        if (a.type.vehicle && b.type.vehicle && a.moving !== b.moving) {
          const moverA = a.moving;
          const sx = moverA ? a.pos.x - nx * (r - d) * 0.6 : b.pos.x + nx * (r - d) * 0.6;
          const sz = moverA ? a.pos.z - nz * (r - d) * 0.6 : b.pos.z + nz * (r - d) * 0.6;
          const mover = moverA ? a : b;
          // Nach ~1,5 s Dauerkontakt (festgefahren) wieder massebasiert drängeln, sonst blockieren Lücken dauerhaft
          if (!mover._sepT0 || this.time - (mover._sepLast || 0) > 0.6) mover._sepT0 = this.time;
          mover._sepLast = this.time;
          if (this.time - mover._sepT0 < 1.5 && this._canStand(mover, sx, sz)) wa = moverA ? 1 : 0;
        }
        const push = (r - d) * (a.type.vehicle && b.type.vehicle ? 0.3 : 0.5);
        const pa = this._canStand(a, a.pos.x - nx * push * wa * 2, a.pos.z - nz * push * wa * 2);
        const pb = this._canStand(b, b.pos.x + nx * push * (1 - wa) * 2, b.pos.z + nz * push * (1 - wa) * 2);
        if (pa) { a.pos.x -= nx * push * wa * 2 * 0.5; a.pos.z -= nz * push * wa * 2 * 0.5; }
        if (pb) { b.pos.x += nx * push * (1 - wa) * 2 * 0.5; b.pos.z += nz * push * (1 - wa) * 2 * 0.5; }
      }
      }
    }
  }
  _sepMass(u) {
    let m = u.type.vehicle || u.type.naval ? Math.max(8, (u.maxHp || 300) / 10) * (u.type.armor === 'heavy' ? 1.6 : 1) : 1;
    if (!u.moving) m *= u.type.vehicle ? 20 : 3; // stehende Einheiten sind „verankert"
    return m;
  }
  _canStand(u, x, z) {
    const k = this.terrain.cellIndex(x, z);
    if (k < 0 || !this.pathfinder.passable(k, u.type.naval ? 'water' : 'ground', !!u.type.vehicle)) return false;
    // Fahrzeuge: ganze Grundfläche prüfen (verhindert, dass das Auseinanderschieben sie in Häuser drückt)
    return !(u.type.vehicle && typeof u.fitsAt === 'function') || u.fitsAt(x, z);
  }
  // Fernglas-Kegel der eigenen Beobachter (dezent, Bodenfächer in Blickrichtung)
  // V4-FIX: Der Fächer war ein flaches, hart begrenztes 90°-Segment ohne Tiefentest (über Gelände und Häusern) und lag bei jedem
  // eigenen Beobachter ständig sichtbar – in Berlin/Vossenack (Offiziere mit Fernglas am Start) wirkte er wie eine helle, scharf
  // begrenzte Fläche in der Gelände-Farbkarte. Jetzt: nur für ausgewählte Beobachter bzw. bei aktivem Sichtlinien-Werkzeug, mit
  // weichem Verlauf (Vertex-Alpha: zur Spitze, zum Bogen und zu den Seitenkanten hin auslaufend).
  updateCones() {
    const ls = this.localSide;
    if (!this._coneGeo) {
      const segs = 24, rings = [0, 0.55, 0.85, 1], pos = [], col = [], idx = [];
      for (let r = 0; r < rings.length; r++) for (let i = 0; i <= segs; i++) {
        const t = i / segs, a = (t - 0.5) * (Math.PI / 2), R = rings[r];
        pos.push(Math.sin(a) * R, 0, Math.cos(a) * R);
        const side = Math.min(1, Math.min(t, 1 - t) / 0.18), radial = R < 0.55 ? 0.35 + 0.65 * (R / 0.55) : R < 0.86 ? 1 : 0;
        col.push(1, 1, 1, side * side * radial);
      }
      for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < segs; i++) { const a = r * (segs + 1) + i, b = a + segs + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); geo.setIndex(idx);
      geo.userData.shared = true;
      this._coneGeo = geo;
    }
    const losOn = !!this.losTool?.active, sel = this.selected;
    for (const u of this.units) {
      if (!u.bino) continue;
      const show = u.alive && u.side === ls && !u.garrison && (losOn || sel.includes(u));
      let m = u._cone;
      if (!show) { if (m) m.visible = false; continue; }
      if (!m) {
        m = u._cone = new THREE.Mesh(this._coneGeo, new THREE.MeshBasicMaterial({ color: 0xffe9a0, vertexColors: true, transparent: true, opacity: 0.06, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false }));
        m.renderOrder = 4; m.raycast = () => {}; m.frustumCulled = false;
        this.scene.add(m);
      }
      m.visible = true;
      const R = this.binoRange(u) * (u.bino.on ? 1 : 0.35 + 0.65 * Math.min(1, u.bino.t / u.type.observer.delay) * 0.5);
      m.scale.set(R, 1, R);
      m.position.set(u.pos.x, u.pos.y + 0.7, u.pos.z);
      m.rotation.y = u.bino.yaw;
      m.material.opacity = u.bino.on ? 0.13 : 0.045;
    }
  }
  updateRings() {
    // V5-T9: weit herausgezoomt Klammern etwas größer (bleiben auf dem Handy erkennbar), nah eng an der Einheit
    const zk = Math.min(1.7, Math.max(1, (this.camera?.dist || 60) / 48));
    for (const u of this.selected) {
      if (!u.ring) continue;
      const y = u.type.air ? this.terrain.surface(u.pos.x, u.pos.z) : u.type.naval ? this.terrain.seaLevel : u.pos.y;
      u.ring.position.set(u.pos.x, y + 0.25, u.pos.z);
      u.ring.rotation.y = u.heading || 0; // V5-T9: Klammern folgen der Ausrichtung
      const s = (u.ring.userData.s || 1) * zk; u.ring.scale.set(s, 1, s);
    }
  }

  // Bodenpunkt unter Bildschirmkoordinate (Heightfield-Raymarch)
  groundPick(ndcX, ndcY) {
    const cam = this.gr.camera;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), cam);
    const o = ray.ray.origin, d = ray.ray.direction;
    let t0 = 0, step = 2;
    const p = new THREE.Vector3();
    for (let t = 0; t < 2000; t += step) {
      p.copy(o).addScaledVector(d, t);
      if (p.y <= this.terrain.surface(p.x, p.z)) {
        let a = t0, b = t;
        for (let i = 0; i < 12; i++) { const m = (a + b) / 2; p.copy(o).addScaledVector(d, m); if (p.y <= this.terrain.surface(p.x, p.z)) b = m; else a = m; }
        p.copy(o).addScaledVector(d, b);
        return p;
      }
      t0 = t;
      step = Math.max(1, Math.min(6, (p.y - this.terrain.surface(p.x, p.z)) * 0.5));
    }
    return null;
  }
  // Einheit unter Bildschirmposition (Pixel)
  pickUnit(sx, sy, maxPx = 26) {
    const cam = this.gr.camera;
    const w = window.innerWidth, h = window.innerHeight;
    const v = new THREE.Vector3();
    let best = null, bd = Infinity;
    for (const u of this.units) {
      if (!u.alive || (u.side === 'N' && !u.abandoned) || u.type.build) continue;
      if (u.side !== this.localSide && !u.root.visible) continue;
      u.aimPoint(v); v.project(cam);
      if (v.z > 1) continue;
      const px = (v.x * 0.5 + 0.5) * w, py = (-v.y * 0.5 + 0.5) * h;
      const dist = Math.hypot(px - sx, py - sy);
      const rpx = Math.max(maxPx, (u.radius * 600) / Math.max(20, this.camera.dist));
      if (dist < rpx && dist < bd) { bd = dist; best = u; }
    }
    if (!best) {
      // Gebäude (Häuser) per Raycast
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((sx / w) * 2 - 1, -(sy / h) * 2 + 1), cam);
      const houses = this.units.filter((u) => u.side === 'N' && u.alive && !u.type.cp).map((u) => u.root);
      const hit = ray.intersectObjects(houses, true)[0];
      if (hit) { let o = hit.object; while (o && !o.userData.unit) o = o.parent; if (o) best = o.userData.unit; }
    }
    return best;
  }
}

// V5-T9: Eckklammern der Auswahl (Einheitsquadrat ±1, flach auf dem Boden): je Ecke zwei dünne Balken (Dicke 0,07, Arm 0,4)
function selBracketGeometry() {
  const t = 0.07, a = 0.4, pos = [], idx = [];
  const quad = (x0, z0, x1, z1) => { const b = pos.length / 3; pos.push(x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1); idx.push(b, b + 2, b + 1, b, b + 3, b + 2); };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    quad(Math.min(sx, sx * (1 - a)), Math.min(sz, sz * (1 - t)), Math.max(sx, sx * (1 - a)), Math.max(sz, sz * (1 - t)));
    quad(Math.min(sx, sx * (1 - t)), Math.min(sz * (1 - t), sz * (1 - a)), Math.max(sx, sx * (1 - t)), Math.max(sz * (1 - t), sz * (1 - a)));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  g.userData.shared = true;
  return g;
}
