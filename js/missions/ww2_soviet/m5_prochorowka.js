// Kampagne „WK2 – Rote Armee“, Mission 5 – Prochorowka (Juli 1943): Panzerschlacht, Bahndamm und Sowchos, Pak-Front.
import { PLACE_BY_ID, placeMission } from '../../maps/places/index.js';
import { S, E, wave, capture, foes, ours, lv, barrier } from './_common.js';
import { defendZone, ambush, holdHeight, counterattack, artilleryOnCluster, minefield, wire, reinforceOnObjective } from '../../game/missionkit.js'; // V7-L4

const HILL = [40, 50];       // Höhe 252,2
const SOV = [-48, -62];      // Sowchos Oktjabrski
const VILLAGE = [220, 160];  // Prochorowka (Rückraum)
const LIMIT = 1500;

export default placeMission(PLACE_BY_ID.prochorowka, {
  structures: false, markers: false,
  id: 'sw5', era: 'ww2', difficulty: 2,
  title: 'Prochorowka',
  place: 'Gebiet Kursk · Prochorowka (angelehnt an Prochorowka)',
  date: 'Juli 1943',
  summary: 'Die größte Panzerschlacht der Kursker Front: Eine Pak-Front am Bahndamm fängt den Stoß ab, dann geht es mit den T-34 zum Sowchos und auf die Höhe.',
  briefing: [
    { s: 'Generalmajor Orlow', t: 'Die deutschen Panzerkeile laufen sich an unseren Linien fest, aber sie haben Tiger und Panther, und sie kommen entlang des Bahndamms. Hier hält die Pak-Front: ZiS-3-Kanonen, Panzerbüchsen, ein paar Gräben. Die Panzer greifen erst an, wenn der erste Stoß gebrochen ist. Und rechnet mit Nebelwerfern: Wo sich viele Männer zusammendrängen, schlagen sie ein.' },
    { s: 'Hauptmann Gawrilow (Panzerkompanie)', t: 'Unsere T-34 haben gegen die Tiger auf mehr als 500 Meter keine Chance. Wir müssen nah ran: Flanke, Gelände, Bahndamm als Deckung. Rauch und Artillerie – und Geduld.' },
    { s: 'Generalmajor Orlow', t: 'Wenn der Stoß abgewehrt ist, nehmt den Sowchos im Norden und die Höhe 252,2. Aufklärung meldet Panzergräben und Minen vor dem Sowchos, die Pak steht getarnt in den Flanken – Pioniere voraus! Und die Höhe halten wir danach gegen den Gegenstoß. Es werden Panzer brennen, auf beiden Seiten. Die Besatzungen sind jung. Haltet sie am Leben, wo es geht.' },
  ],
  objectivesPreview: ['Den deutschen Panzerangriff am Bahndamm abwehren', 'Den Sowchos Oktjabrski einnehmen (Panzergraben, Minen, getarnte Pak)', 'Höhe 252,2 besetzen und gegen den Gegenstoß halten', 'Optional: Mindestens 2 Pak-Geschütze behalten'],
  forces: ['8× T-34/76', '2× KW-1', '2× SU-76', '4× ZiS-3 (Pak, in Stellung)', '12× Schützen', '4× PPSch', '2× DP-28', '3× Panzerbüchse', '2× Pioniere', '2× Granatwerfer', '1× Offizier', '1× Sanitäter', '1× BM-13', '1× Nachschub-Lkw (Munition)', 'Verstärkung: 4× T-34 und Schützen, sobald der Panzerstoß gebrochen ist', 'Fähigkeiten: Katjuscha, Artillerie, Schlachtflieger (Il-2)'],
  weather: { type: 'clear', changes: [{ at: 300, type: 'overcast', intensity: 0.7, fade: 90 }, { at: 760, type: 'rain', intensity: 0.5, fade: 90 }] },
  time: { start: '08:10', speed: 3 },
  camera: { x: 130, z: 60, dist: 160 },
  abilities: ['ww2_katyusha', { id: 'ww2_artillery', charges: 3 }, { id: 'ww2_airstrike_su', charges: 2 }],

  setup(g) {
    this.t = 0; this.spawned = false; this.falling = 0; this.paks0 = 0; this.hillHeld = false; this.hillT = 0; this.hillCA = null;
    this.markers = [
      { x: 20, z: 60, r: 70, label: 'Pak-Front am Bahndamm', color: '#e9c34a' },
      { x: SOV[0], z: SOV[1], r: 40, label: 'Sowchos Oktjabrski', color: '#ff6b6b' },
      { x: HILL[0], z: HILL[1], r: 36, label: 'Höhe 252,2', color: '#5db8ff' },
    ];
    // Pak-Front (nordöstlich des Bahndamms, Blick nach Südwesten)
    const SW = -3 * Math.PI / 4;
    for (const [x, z] of [[-30, 82], [20, 46], [70, 14], [-72, 104]]) g.spawn(S.zis3, 'UA', x, z, { heading: SW, tags: ['pak'] });
    g.spawnGroup([[S.rifle, 12], [S.smg, 4], [S.dp, 2], [S.at, 3]], 'UA', 30, 62, { spacing: 4, cols: 8, heading: SW });
    g.spawnGroup([[S.off, 1], [S.med, 1], [S.mortar, 2], [S.eng, 2]], 'UA', 70, 60, { spacing: 4, cols: 4, heading: SW });
    g.spawn(S.truck, 'UA', 92, 66, { heading: SW }); // V7-L4: Munitionsnachschub hinter der Pak-Front
    g.spawnGroup([[S.t34, 8], [S.kv1, 2], [S.su76, 2]], 'UA', 150, 70, { spacing: 12, cols: 4, heading: SW, tags: ['tank'] });
    g.spawn('ww2_t34t', 'UA', 184, 96, { heading: SW }); // V6-B: Bergeschlepper der Panzerbrigade
    g.later(30, () => g.say('Funk', 'Bergepanzer bereit: Bergepanzer wählen und ein beschädigtes Fahrzeug rechtsklicken (Touch: antippen) – er setzt Ketten und Schäden instand.', 6));
    g.spawn(S.bm13, 'UA', 190, 100, { heading: SW });
    // V7-L4 Sowchos: Stützpunkt am Nordhang – Häuser besetzt, getarnte Pak in den Flanken, Panzergraben mit Kampflücke, Minen und Draht davor
    g.spawn(E.pak, 'RU', SOV[0] - 20, SOV[1] + 26, { heading: Math.PI / 2, tags: ['sov'], ai: { mode: 'hold' } });
    g.spawn(E.mgnest, 'RU', SOV[0] + 24, SOV[1] + 10, { heading: Math.PI / 2, tags: ['sov'] });
    if (lv(g, 0, 1, 1)) defendZone(g, { x: SOV[0], z: SOV[1], r: 30, units: [[E.rifle, lv(g, 6, 8, 10)], [E.mg, 2], [E.at, 2]], garrison: 0.6, tag: 'sov', line: [[-96, -112]] });
    else g.spawnGroup([[E.rifle, 8], [E.mg, 2], [E.at, 2]], 'RU', SOV[0], SOV[1], { spacing: 5, cols: 6, ai: { mode: 'guard', radius: 30 }, tags: ['sov'] }); // Leicht wie bisher
    g.spawn(E.stug, 'RU', SOV[0] - 6, SOV[1] - 36, { ai: { mode: 'guard', radius: 30 }, tags: ['sov'] });
    if (lv(g, 0, 1, 1)) ambush(g, { x: -14, z: -42, units: [[E.pak, 1]], range: 44, face: [40, 50], tag: 'sov' });           // Flanke zur Höhe hin
    if (lv(g, 0, 1, 1)) ambush(g, { x: -84, z: -14, units: [[E.pak, 1]], range: 46, face: [-10, 40], tag: 'sov' }); // Westflanke am Feldweg
    if (lv(g, 0, 1, 1)) barrier(g, E.ditch, [[-44, 16], [-26, 2], [24, -38], [44, -52]], { step: 8, gaps: [[-8, -14, 11]] });   // Panzergraben, Lücke = Kampfzone
    if (lv(g, 0, 1, 1)) { minefield(g, { x: -8, z: -14, w: 36, h: 26, density: lv(g, 0, 0.7, 0.95), kind: 'mixed' }); wire(g, [[-60, 22], [-44, 16]]); wire(g, [[44, -52], [66, -66]]); }
    // V7-L4 Schlüsselhöhe: der Gegner wirft nach dem Stoß Kräfte auf die Höhe (siehe update) – bis dahin Nebelwerfer-Feuer auf die Pak-Front
    if (lv(g, 0, 1, 1)) artilleryOnCluster(g, { interval: lv(g, 90, 60, 45), shells: 5, weapon: 'rocket', min: 4, first: 80, until: (gg) => gg.objState('wave') === 'done' });
    g.addObjective('wave', 'Den Panzerangriff am Bahndamm abwehren');
    g.addObjective('sov', 'Den Sowchos Oktjabrski einnehmen');
    g.addObjective('hill', 'Höhe 252,2 besetzen');
    g.addObjective('pak', 'Mindestens 2 Pak-Geschütze behalten', { optional: true });
    g.later(2, () => g.say('Orlow', 'Aufklärung meldet Panzerspitzen im Südwesten – Pak in Deckung, Feuer auf kurze Distanz!', 6));
    const w = (t, fn) => g.later(t, () => { if (!g.ended) fn(); });
    w(30, () => wave(g, 'RU', [[E.pz4, 4], [E.stug, 2], [E.rifle, 8]], -250, 230, [[-120, 150], [-30, 88], [30, 54]], { tags: ['w'], aggro: 60, spacing: 12 }));
    w(95, () => g.say('Gawrilow', 'Tiger und Panther dahinter! Nicht in die Hauptstraße fahren – Flanke über den Hang!', 6));
    w(150, () => { g.alert('Zweite Welle: Panther und Tiger!', 4); wave(g, 'RU', [[E.panther, 3], [E.tiger, 1], [E.pz4, 2], [E.rifle, 8], [E.at, 2]], -260, 190, [[-120, 130], [-20, 76], [40, 40]], { tags: ['w'], aggro: 60, spacing: 12 }); });
    if (lv(g, 0, 1, 1)) w(215, () => wave(g, 'RU', [[E.htr, 2], [E.rifle, lv(g, 4, 6, 8)], [E.mg, 1]], -230, 210, [[-110, 140], [-10, 80], [44, 44]], { tags: ['w'], aggro: 60, spacing: 10 })); // V7-L4: Panzergrenadiere im Schützenpanzer
    // V7-L4: Verstärkung als Belohnung – erst wenn der Panzerstoß gebrochen ist
    if (lv(g, 1, 0, 0)) w(240, () => { // Leicht: Reserve kommt weiterhin pünktlich (Einsteiger)
      g.spawnGroup([[S.t34, 4], [S.rifle, 6], [S.at, 1]], 'UA', 230, 90, { spacing: 10, cols: 4, heading: -3 * Math.PI / 4, tags: ['tank'] });
      g.markerTo?.('UA', 230, 90, 0x5db8ff, 8, 14); g.say('Orlow', 'Frische Panzer aus der Reserve – am Ostrand sammeln!', 5);
    });
    else reinforceOnObjective(g, { trigger: { objective: 'wave' }, units: [[S.t34, 4], [S.rifle, 6], [S.at, 1]], at: [236, 92], to: [150, 60], heading: -3 * Math.PI / 4, speaker: 'Orlow', msg: 'Frische Panzer aus der Reserve – am Ostrand sammeln!' });
    w(330, () => { wave(g, 'RU', [[E.tiger, lv(g, 1, 1, 2)], [E.panther, lv(g, 1, 2, 2)], [E.rifle, 5], [E.mg, 1]], -240, 250, [[-100, 150], [-10, 80], [50, 36]], { tags: ['w'], aggro: 60, spacing: 12 }); g.alert('Dritter Stoß: schwere Panzer!', 4); this.spawned = true; this.spawnT = this.t; });
  },

  update(g, dt) {
    this.t += dt;
    if (g.ended) return;
    // V7-R2: Stoß gilt auch als gebrochen, wenn nur versprengte Reste (<= 3, alle > 120 m von der Pak-Front) übrig sind und der dritte Stoß >= 150 s zurückliegt
    const wRest = this.spawned ? g.units.filter((u) => u.alive && !u.abandoned && u.tags?.has('w')) : [1];
    const wBroken = this.spawned && (wRest.length === 0 || (this.t - this.spawnT > 150 && wRest.length <= 3 && wRest.every((u) => Math.hypot(u.pos.x - HILL[0], u.pos.z - HILL[1]) > 120)));
    if (g.objState('wave') === 'open' && wBroken) { g.setObjective('wave', 'done'); g.say('Orlow', 'Der Stoß ist gebrochen. Brennende Wracks auf dem ganzen Feld. Jetzt vor – Sowchos und Höhe!', 6); }
    if (g.objState('sov') === 'open' && capture(this, g, dt, 'sov', { x: SOV[0], z: SOV[1], r: 38, need: 3, secs: 4, allow: 0, enemyR: 46 })) g.setObjective('sov', 'done');
    // V7-L4: Höhe 252,2 ist Schlüsselhöhe – nach der Besetzung folgt der Gegenstoß (Feuerschlag, Panzer, Grenadiere); halten, bis er gebrochen ist
    if (g.objState('hill') === 'open' && g.objState('wave') === 'done') {
      if (!this.hillHeld) {
        if (capture(this, g, dt, 'hill', { x: HILL[0], z: HILL[1], r: 36, need: 3, secs: 4, allow: 0, enemyR: 44 })) {
          this.hillHeld = true; this.hillT = 0;
          const list = [[E.pz4, 2], [E.rifle, lv(g, 5, 7, 9)], [E.at, 2]];
          if (lv(g, 0, 1, 1)) list.unshift([E.panther, lv(g, 0, 1, 2)]);
          this.hillCA = counterattack(g, { trigger: () => true, at: HILL, units: list, from: [-150, -96], delay: 12, artyPrep: { shells: lv(g, 4, 6, 8), weapon: 'rocket', spread: 18 }, msg: '⚠ Gegenstoß auf Höhe 252,2 – Nebelwerfer! Auseinanderziehen, Pak nach vorn!' });
          g.say('Orlow', 'Die Höhe ist unser – aber sie holen sie sich zurück. Stellung beziehen, nicht räumen!', 6);
        }
      } else {
        this.hillT += dt;
        const caDone = this.hillCA && (this.hillCA.state === 'done' || this.hillCA.state === 'off') && g.countTag('counter') === 0;
        if (this.hillT > 30 && (caDone || this.hillT > 200)) {
          if (ours(g, HILL[0], HILL[1], 42).length >= 2) { g.setObjective('hill', 'done'); g.say('Orlow', 'Der Gegenstoß ist abgewiesen. Die Höhe bleibt in unserer Hand.', 5); } else { this.hillHeld = false; this._cap.hill = { t: 0, done: false }; g.say('Orlow', 'Die Höhe ist wieder frei – zurück hinauf!', 4); }
        }
      }
    }
    // Pak-Verluste (Bonus)
    if (g.objState('pak') === 'open' && g.countTag('pak') < 2) g.setObjective('pak', 'failed');
    // Verlust: Prochorowka überrannt
    if (foes(g, VILLAGE[0], VILLAGE[1], 45).length >= 4 && ours(g, VILLAGE[0], VILLAGE[1], 50).length === 0) { this.falling += dt; if (this.falling > 10) g.lose('Prochorowka ist gefallen. Die Front ist durchbrochen.'); } else this.falling = 0;
    if (['wave', 'sov', 'hill'].every((id) => g.objState(id) === 'done')) {
      if (g.objState('pak') === 'open') g.setObjective('pak', 'done');
      g.win('Der deutsche Vorstoß ist abgewehrt. Auf dem Schlachtfeld brennen Hunderte Panzer, und die Besatzungen liegen daneben. Die Kursker Schlacht ist entschieden – ohne Jubel, mit Trauer um die Gefallenen beider Seiten.');
    }
    if (this.t > LIMIT) g.lose('Der Gegenangriff kam zu langsam. Die Front weicht zurück.');
  },
  victory: 'Die Panzerschlacht bei Prochorowka bricht den letzten deutschen Großangriff im Osten. Danach gibt es für die Wehrmacht dort keine Offensive mehr.',
});
