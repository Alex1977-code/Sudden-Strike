// A5 – Carentan (Juni 1944): Häuserkampf in der Stadt und Bocage. Fallschirmjäger nehmen die Stadt und halten gegen den
// Gegenangriff mit Sturmgeschützen, bis die Panzerunterstützung eintrifft.
import { placeMission, PLACE_BY_ID } from '../../maps/places/index.js';
import { us, setText, mmss, alive, fort } from './_h.js';
import { defendZone, ambush, minefield, wire, reserve, counterattack, artilleryOnCluster, byDiff } from '../../game/missionkit.js'; // V7-L3

const PLACE = PLACE_BY_ID.carentan;
const ZONES = [                                       // Stadtziele
  { id: 'markt', name: 'Marktplatz', x: 70, z: 30, r: 34 },
  { id: 'bahnhof', name: 'Bahnhof', x: 85, z: 107, r: 30 },
  { id: 'hafen', name: 'Hafenviertel', x: 118, z: -14, r: 30 },
];
const RELIEF = 330;                                   // s nach Einnahme: Panzerunterstützung trifft ein
const LIMIT = 1380;                                   // s Zeitlimit insgesamt

const mission = placeMission(PLACE, {
  id: 'a5', title: 'Carentan – Häuserkampf im Bocage', place: 'Carentan, Normandie · angelehnt an Carentan', date: '12./13. Juni 1944',
  era: 'ww2', difficulty: 3, structures: false, markers: false,
  summary: 'Fallschirmjäger erobern Carentan Haus um Haus und halten die Stadt gegen den Gegenangriff mit Sturmgeschützen, bis Panzerunterstützung eintrifft.',
  map: { ...PLACE.map, terrainStyle: 'bocage' },
  briefing: [
    { s: 'Lieutenant Colonel Ewell', t: 'Carentan verbindet die beiden Brückenköpfe. Wir sind über die Dammstraße vorgedrungen, jetzt müssen wir die Stadt nehmen. Die Verteidiger sind Fallschirmjäger der Wehrmacht – zäh, und sie kennen jedes Haus. Die Hecken am Stadtrand sind Festungen für sich: eingegrabene MGs, Pak aus der Flanke und Minen auf den Feldwegen.' },
    { s: 'Lieutenant Colonel Ewell', t: 'Marktplatz, Bahnhof und Hafenviertel. Räumt die Häuser mit Granaten und MPs, setzt Bazookas gegen Fahrzeuge ein. Ein Scharfschütze sitzt im Kirchturm, Mörser sind eingeschossen – und die Reserve schlägt schon zu, wenn wir den Marktplatz haben, nicht erst am Ende. Wenn wir die Stadt haben, kommt der große Gegenangriff aus den Hecken im Südwesten – mit Sturmgeschützen.' },
    { s: 'Sergeant Doyle', t: 'Die Panzer sind unterwegs, aber nicht vor Ablauf einiger Minuten da. Bis dahin: Bazooka in die Obergeschosse, MGs in die Fenster, und niemand verlässt den Platz.' },
  ],
  objectivesPreview: ['Marktplatz, Bahnhof und Hafenviertel einnehmen', 'Stadt halten, bis die Panzerunterstützung eintrifft und den Gegenangriff bricht', 'Optional: Mindestens 2 Sturmgeschütze zerstören', 'Optional: Bahnhof bis zum Ende halten', 'Zeitlimit: 23 Minuten'],
  forces: ['16× Fallschirmjäger', '8× Rifleman', '4× Thompson-Schütze', '4× BAR-Schütze', '3× Bazooka-Team', '2× Pionier', '1× Offizier', '1× Sanitäter', '1× Mörsertrupp', 'Verstärkung: 4× Sherman, 1× M10', 'Fähigkeiten: Artillerie, Nebel, Jabo-Angriff'],
  weather: { type: 'overcast', intensity: 0.3 }, time: { start: '07:00', speed: 3 },
  camera: { x: -20, z: -30, dist: 120 },
  abilities: [{ id: 'ww2_artillery', charges: 5 }, { id: 'smoke', charges: 3 }, { id: 'ww2_airstrike_us', charges: 2 }],

  setup(g) {
    this.t0 = g.time; this.captured = new Set(); this.capT = {}; this.tCap = null; this.relief = false; this.stugs = 0; this.fell = 0;
    for (const z of ZONES) this.capT[z.id] = 0;
    // Eigene Truppen am Ende des Damms
    g.spawnGroup([[us.para, 16], [us.smg, 4], [us.lmg, 2]], 'UA', -40, -36, { spacing: 3.3, cols: 5, heading: -2.2 });
    g.spawnGroup([[us.rifle, 8], [us.lmg, 2], [us.at, 3]], 'UA', -22, -22, { spacing: 3.3, cols: 5, heading: -2.2 });
    g.spawnGroup([[us.engineer, 2], [us.officer, 1], [us.medic, 1], [us.mortar, 1]], 'UA', -52, -46, { spacing: 3.6, cols: 3, heading: -2.2 });
    // Verteidiger in den Häusern und Gassen (Fallschirmjäger der Wehrmacht)
    const E = g.diff?.id === 'easy'; // R2-L3: Leicht – schwächere Besatzungen und früh eintreffende Shermans (Einsteiger)
    g.spawnGroup([['ww2_de_fj', E ? 1 : 2], ['ww2_de_rifle', 2], ['ww2_de_mg42', 1]], 'RU', 70, 26, { spacing: 3.4, cols: 3, ai: { mode: 'guard', radius: 22 }, tags: ['town', 'markt'] });
    g.spawnGroup([['ww2_de_fj', E ? 1 : 2], ['ww2_de_rifle', 1], ['ww2_de_mp40', 1]], 'RU', 56, 6, { spacing: 3.4, cols: 4, ai: { mode: 'guard', radius: 24 }, tags: ['town', 'markt'] });
    g.spawnGroup([['ww2_de_fj', 2], ['ww2_de_rifle', 1], ['ww2_de_mg42', 1]], 'RU', 85, 100, { spacing: 3.4, cols: 4, ai: { mode: 'guard', radius: 24 }, tags: ['town', 'bahnhof'] });
    g.spawnGroup([['ww2_de_fj', 2], ['ww2_de_rifle', 1], ['ww2_de_mp40', 1]], 'RU', 118, -16, { spacing: 3.4, cols: 3, ai: { mode: 'guard', radius: 24 }, tags: ['town', 'hafen'] });
    fort(g, 'ww2_mgnest', 'RU', 40, 4, { heading: -2.4, tags: ['town', 'markt'] });
    fort(g, 'ww2_foxhole', 'RU', 30, -8, {}); fort(g, 'ww2_foxhole', 'RU', 28, -2, {});
    // V7-L3 (Normal nachgeschärft): Hecken-Stellungen, Hinterhalt-Pak, Minen auf den Feldwegen, Scharfschütze, Mörser, Reserve mit frühem Gegenstoß
    // R2-L3: Leicht ohne die Schützen-Hinterhalte in den Hecken (nur die Pak lauert) – Einsteiger sollen die Stadt erreichen können
    ambush(g, { x: 14, z: 40, units: byDiff(g, { easy: [['ww2_pak40', 1]], normal: [['ww2_pak40', 1], ['ww2_de_mg42', 1]], hard: [['ww2_pak40', 1], ['ww2_de_mg42', 1]] }), range: 52, face: [-20, -10], tag: 'hedge' });
    if (g.diff?.id !== 'easy' && g.diff?.id !== 'normal') ambush(g, { x: 46, z: -34, units: [['ww2_de_mg42', 1], ['ww2_de_rifle', 2]], range: 40, face: [10, -20], tag: 'hedge' }); // E2a: Normal ohne den zweiten Hecken-Hinterhalt
    minefield(g, { x: -2, z: -4, w: 30, h: 26, density: byDiff(g, { easy: 0.12, normal: 0.55, hard: 0.8 }), kind: 'mixed' });
    minefield(g, { x: 30, z: 66, w: 34, h: 16, density: byDiff(g, { easy: 0, normal: 0.45, hard: 0.7 }), kind: 'ap' });
    wire(g, [[22, -14], [34, -2], [40, 20]]);
    defendZone(g, { x: 66, z: 40, r: 26, units: [['ww2_de_sniper', 1], ['ww2_de_fj', byDiff(g, { easy: 0, normal: 3, hard: 4 })], ['ww2_de_mg42', 1]].filter((q) => q[1] > 0), garrison: 1, hold: true, tag: 'town' });
    if (g.diff?.id !== 'easy') defendZone(g, { x: 100, z: 100, r: 24, units: [['ww2_de_fj', byDiff(g, { easy: 0, normal: 2, hard: 3 })], ['ww2_de_mp40', 1]], garrison: 0.9, tag: 'town' });
    artilleryOnCluster(g, { interval: byDiff(g, { easy: 100, normal: 56, hard: 44 }), shells: byDiff(g, { easy: 3, normal: 5, hard: 6 }), weapon: 'mortar', min: 4, first: 60 });
    reserve(g, { x: -30, z: 200, units: [['ww2_stug3', 1], ['ww2_de_rifle', 5], ['ww2_de_mg42', 1]], tag: 'resv' });
    if (g.diff?.id !== 'easy') counterattack(g, { trigger: () => this.captured.size >= 1 && this.tCap === null, at: [70, 30], units: 'tag:resv', delay: byDiff(g, { easy: 90, normal: 55, hard: 40 }), artyPrep: { shells: 5, weapon: 'mortar' }, msg: '⚠ Gegenstoß der Reserve auf den Marktplatz – die Stadt ist noch nicht unser!' });
    if (E || g.diff?.id === 'normal') g.later(E ? 35 : 90, () => { // R2-L3: Leicht – zwei Shermans und eine Schützengruppe stoßen früh über den Damm nach (E2a: Normal ebenso, nach 90 s)
      g.spawnGroup([['ww2_sherman', 2], [us.rifle, 6], [us.at, 1]], 'UA', -70, -52, { spacing: 7, cols: 3, heading: -2.2, ai: { mode: 'attackMove', points: [[10, -10]], after: 'hold' } });
      g.say('Doyle', 'Zwei Shermans und eine Schützengruppe stoßen über den Damm nach – Panzer vor, Infanterie dahinter!', 5);
    });
    g.addObjective('town', 'Carentan einnehmen: Marktplatz, Bahnhof, Hafenviertel (0/3)');
    g.addObjective('hold', 'Stadt halten, bis die Panzerunterstützung eintrifft');
    g.addObjective('stugs', 'Mindestens 2 Sturmgeschütze zerstören (0/2)', { optional: true });
    g.addObjective('station', 'Bahnhof bis zum Ende halten', { optional: true });
    g.later(2, () => g.say('Ewell', 'Vorwärts in die Stadt! Marktplatz zuerst – dort sitzt ihr Kern.', 5));
    g.later(14, () => g.say('Doyle', 'Häuser sind Festungen: Granaten durch die Fenster, dann rein. Bazookas gegen alles, was Ketten hat.', 6));
  },
  startCounter(g) {
    this.tCap = g.time;
    g.say('Ewell', 'Wir haben die Stadt! Jetzt kommt der Gegenangriff aus dem Südwesten – Stellungen beziehen!', 6);
    g.setObjective('town', 'done');
    // Pak und Bazooka-Teams werden herangeführt, Artillerie ist wieder bereit
    g.later(8, () => {
      g.spawn('ww2_us_57mm', 'UA', 58, 50, { heading: -2.2 }); g.spawn('ww2_us_57mm', 'UA', 84, 52, { heading: -2.4 });
      g.spawnGroup([[us.at, 3], [us.rifle, 3]], 'UA', 70, 46, { spacing: 3.4, cols: 3, heading: -2.2 });
      g.addAbilityCharges('ww2_artillery', 1); g.say('Doyle', 'Zwei 57-mm-Pak und weitere Bazooka-Teams sind eingetroffen. Stellt sie am Platz auf!', 5);
    });
    const go = (delay, list, from, pts, msg) => g.later(delay, () => {
      if (g.ended) return; g.alert(msg, 4);
      g.spawnGroup(list, 'RU', from[0], from[1], { spacing: 6, cols: 5, ai: { mode: 'attackMove', points: pts, aggressive: true, aggroRadius: 50, after: 'guard' }, tags: ['counter'] });
    });
    go(90, [['ww2_stug3', 1], ['ww2_de_rifle', 4], ['ww2_de_mg42', 1]], [-60, 250], [[-20, 190], [20, 100], [62, 40]], '⚠ Gegenangriff aus dem Südwesten!');
    go(190, [['ww2_stug3', 1], ['ww2_de_rifle', 5], ['ww2_de_mp40', 1]], [-10, 262], [[30, 200], [70, 120], [78, 50]], '⚠ Zweite Welle mit Sturmgeschützen!');
    go(RELIEF - 20, [['ww2_stug3', 1], ['ww2_de_rifle', 6], ['ww2_de_mg42', 1]], [150, 150], [[120, 120], [100, 60], [75, 34]], '⚠ Angriff von Osten über die Bahnlinie!');
    g.later(RELIEF, () => {
      this.relief = true;
      g.say('Doyle', 'Panzer! Die Shermans rollen von Westen in die Stadt ein!', 5); g.alert('Panzerunterstützung ist eingetroffen', 4);
      g.spawnGroup([['ww2_sherman', 4], ['ww2_m10', 1]], 'UA', -255, 62, { spacing: 9, cols: 3, heading: Math.PI / 2, ai: { mode: 'attackMove', points: [[-100, 50], [30, 36]], after: 'guard' }, tags: ['relief'] });
    });
  },
  onKill(g, u) {
    if (u.side === 'RU' && u.type.key === 'ww2_stug3') { this.stugs++; setText(g, 'stugs', `Mindestens 2 Sturmgeschütze zerstören (${Math.min(this.stugs, 2)}/2)`); if (this.stugs >= 2) g.setObjective('stugs', 'done'); }
  },
  update(g, dt) {
    if (g.ended) return;
    const t = g.time - this.t0;
    // Zonen einnehmen / verlieren
    let held = 0;
    for (const z of ZONES) {
      const foes = g.unitsInArea(z.x, z.z, z.r, 'RU').filter((u) => !u.type.structure && !u.type.air).length;
      const ours = g.unitsInArea(z.x, z.z, z.r, 'UA').filter((u) => !u.type.structure && !u.type.air).length;
      if (!this.captured.has(z.id)) {
        if (ours >= 2 && foes === 0) { this.capT[z.id] += dt; if (this.capT[z.id] > 4) { this.captured.add(z.id); g.say('Ewell', `${z.name} ist in unserer Hand!`, 4); } } else this.capT[z.id] = 0;
      } else if (this.tCap !== null && foes >= 3 && ours === 0) {
        this.capT[z.id] += dt; if (this.capT[z.id] > 10) { this.captured.delete(z.id); this.capT[z.id] = 0; g.alert(`${z.name} verloren!`, 3); }
      } else this.capT[z.id] = 0;
      if (this.captured.has(z.id)) held++;
    }
    if (this.tCap === null) {
      setText(g, 'town', `Carentan einnehmen: Marktplatz, Bahnhof, Hafenviertel (${held}/3) – ${mmss(LIMIT - t)}`);
      if (held >= 3) this.startCounter(g);
    } else {
      const left = RELIEF - (g.time - this.tCap);
      setText(g, 'hold', left > 0 ? `Stadt halten – Panzerunterstützung in ${mmss(left)}` : 'Stadt halten, bis der Gegenangriff gebrochen ist');
      if (held < 2 && (g.time - this.tCap) > 20) { this.lostT = (this.lostT || 0) + dt; if (this.lostT > 12) { g.setObjective('hold', 'failed'); g.lose('Carentan ist wieder verloren – der Gegenangriff hat die Stadt zurückerobert.'); return; } } else this.lostT = 0;
      if (this.relief && g.time - this.tCap > RELIEF + 45) {
        // Gegenangriff gebrochen: kaum noch Angreifer im Umkreis der Stadtmitte (Reste, die sich zurückziehen/halten, zählen nicht)
        const remaining = alive(g, 'RU', (u) => u.tags.has('counter') && Math.hypot(u.pos.x - 70, u.pos.z - 40) < 70).length;
        if (remaining <= 2 && held >= 2) {
          g.setObjective('hold', 'done');
          if (g.objState('station') === 'open') g.setObjective('station', this.captured.has('bahnhof') ? 'done' : 'failed');
          g.say('Ewell', 'Der Gegenangriff ist gebrochen. Carentan gehört uns – die beiden Brückenköpfe sind verbunden.', 6);
          g.win('Carentan ist gehalten. Die Brückenköpfe Utah und Omaha sind nun verbunden.'); return;
        }
      }
    }
    if (t > LIMIT) { g.setObjective(this.tCap === null ? 'town' : 'hold', 'failed'); g.lose('Die Zeit ist abgelaufen – Carentan blieb nicht in unserer Hand.'); }
  },
  victory: 'Mit dem Fall von Carentan waren die beiden Landungsabschnitte verbunden. Der Brückenkopf in der Normandie stand auf einer durchgehenden Linie.',
});
mission.markers = ZONES.map((z) => ({ x: z.x, z: z.z, r: z.r, label: z.name, color: '#5db8ff' }));
export default mission;
