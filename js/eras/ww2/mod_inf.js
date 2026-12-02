// WK2: Infanterie mit Epochen-Helmen und Uniformfarben (M1, Brodie, SSh-40, Stahlhelm M35 ohne Abzeichen)
// V4-INF: Figuren aus dem gemeinsamen Soldaten-Baukasten (js/game/models/infantry.js) – realistische Proportionen,
// weiche Formen, fraktionstypische Waffen-Silhouetten; Schnittstelle (root, body, legs, muzzle, hull/sway für Fallschirm) unverändert.
import { THREE, add, box, sphG, X } from './kit.js';
import { buildSoldier } from '../../game/models/infantry.js';
const PI = Math.PI;

// Waffe je Fraktion und Gattung
const WEAPON = {
  rifle: { US: 'garand', UK: 'enfield', SU: 'mosin', DE: 'k98' },
  smg: { US: 'thompson', UK: 'sten', SU: 'ppsh', DE: 'mp40' },
  lmg: { US: 'bar', UK: 'bren', SU: 'dp28', DE: 'mg42' },
  at: { US: 'bazooka', UK: 'piat', SU: 'ptrd', DE: 'panzerschreck' },
};
function weaponFor(fac, kind) {
  if (WEAPON[kind]) return WEAPON[kind][fac] || WEAPON[kind].US;
  if (kind === 'sniper') return 'scoped_bolt';
  if (kind === 'faust') return 'faust';
  if (kind === 'ptrd') return 'ptrd';
  if (kind === 'mortar') return 'mortar';
  if (kind === 'binoc' || kind === 'pistol') return 'pistol';
  if (kind === 'none') return 'none';
  return WEAPON.rifle[fac];
}

// o: { weapon, extra: 'engineer'|'medic'|'officer'|'mortar', para, look (z. B. 'PRIS') }
export function infModel(fac, o) {
  return (side, type, ctx) => {
    const role = {};
    let helmet;
    if (o.extra === 'engineer') role.engineer = true;
    else if (o.extra === 'medic') role.medic = true;
    else if (o.extra === 'officer') { role.officer = true; role.binoc = true; helmet = 'peaked'; }
    else if (o.extra === 'mortar') role.mortar = true;
    if (o.para && (fac === 'UK' || fac === 'DE')) helmet = 'para';
    if (o.weapon === 'smg' && fac === 'SU') helmet = 'pilotka';
    if (ctx && ctx.season === 'winter' && fac === 'SU' && helmet === 'pilotka') helmet = 'ushanka';
    const lookOver = o.para ? (fac === 'UK' ? { pat: 'denison' } : fac === 'DE' ? { pat: 'splinter' } : null) : null;
    const r = buildSoldier({
      look: o.look || fac, weapon: weaponFor(fac, o.weapon), helmet, role, quality: ctx && ctx.quality, scale: 1.4,
      lookOver: lookOver || undefined, capCol: fac === 'SU' ? 0x4f5a3c : fac === 'DE' ? 0x5a6052 : fac === 'UK' ? 0x7a6d4b : 0x6b6a47,
      skirt: o.para && fac !== 'US' ? true : undefined,
    });
    let chute = null;
    if (o.para) { // Fallschirm (sichtbar beim Absprung; sway/hull wie bisher)
      const x = X();
      chute = new THREE.Group(); chute.visible = false; r.inner.add(chute);
      const cp = add(chute, sphG(1.6, 12, 6), x.canvasLight, 0, 3.4, 0); cp.scale.set(1, 0.5, 1);
      for (const a of [0, PI / 2, PI, -PI / 2]) box(chute, 0.02, 2.4, 0.02, x.white, Math.sin(a) * 0.9, 2.2, Math.cos(a) * 0.9, Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35);
      chute.traverse((m) => { if (m.isMesh) m.userData.noWreck = true; }); // nicht in Kontaktschatten/Zusammenführung
    }
    return { root: r.root, turret: null, barrel: null, muzzle: r.muzzle, height: 2.8, body: r.body, legs: r.legs, arm: null, hull: o.para ? r.inner : undefined, sway: chute || undefined, inner: r.inner };
  };
}

// Katalog: key -> { fac, weapon, extra, para }
export const INF_SPEC = {};
const add2 = (fac, tag, list) => { for (const [k, w, extra, para] of list) INF_SPEC[`ww2_${tag}_${k}`] = { fac, weapon: w, extra, para }; };
add2('US', 'us', [['rifle', 'rifle'], ['bar', 'lmg'], ['thompson', 'smg'], ['bazooka', 'at'], ['sniper', 'sniper'], ['engineer', 'rifle', 'engineer'], ['officer', 'pistol', 'officer'], ['medic', 'pistol', 'medic'], ['mortar', 'mortar', 'mortar'], ['para', 'smg', null, true]]);
add2('UK', 'uk', [['rifle', 'rifle'], ['bren', 'lmg'], ['sten', 'smg'], ['piat', 'at'], ['sniper', 'sniper'], ['engineer', 'rifle', 'engineer'], ['officer', 'pistol', 'officer'], ['medic', 'pistol', 'medic'], ['mortar', 'mortar', 'mortar'], ['para', 'smg', null, true]]);
add2('SU', 'su', [['rifle', 'rifle'], ['dp28', 'lmg'], ['ppsh', 'smg'], ['ptrd', 'ptrd'], ['sniper', 'sniper'], ['engineer', 'rifle', 'engineer'], ['officer', 'pistol', 'officer'], ['medic', 'pistol', 'medic'], ['mortar', 'mortar', 'mortar']]);
add2('DE', 'de', [['rifle', 'rifle'], ['mg42', 'lmg'], ['mp40', 'smg'], ['panzer', 'at'], ['sniper', 'sniper'], ['engineer', 'rifle', 'engineer'], ['officer', 'pistol', 'officer'], ['medic', 'pistol', 'medic'], ['mortar', 'mortar', 'mortar'], ['fj', 'smg', null, true]]);

export const INF_MODELS = {};
for (const [k, s] of Object.entries(INF_SPEC)) INF_MODELS[k] = infModel(s.fac, s);
