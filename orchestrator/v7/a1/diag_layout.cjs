// Diagnose (kein Playbook): Lage der Besatzung nach dem Beziehen der Deckung, Sichtweiten. Nur lesend, keine Befehle.
module.exports = {
  tick(g, S) {
    if (S.done || g.time < 20) return; S.done = 1;
    const k = (u) => u.type.key.replace('ww2_', '');
    S.log.push('SIGHT ' + [...new Map(g.units.filter((u) => u.alive && !u.type.structure).map((u) => [u.type.key, Math.round(g.sightOf(u))])).entries()].map((e) => e.join('=')).join(' '));
    for (const u of g.units) if (u.alive && u.side === 'RU') S.log.push('E ' + k(u) + ' ' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ' hp' + Math.round(u.hp) + ' ai=' + (u.ai?.mode || '-') + ' mm=' + (u.moveMode || '-') + ' amb=' + (u.ambush?.on ? 1 : 0) + ' gar=' + (u.garrison ? 1 : 0) + ' cover=' + (g.logi.coverOf(u) ? 1 : 0) + ' forest=' + (g.terrain.inForest(u.pos.x, u.pos.z) ? 1 : 0) + ' tags=' + [...u.tags].join('/'));
    for (const u of g.units) if (u.alive && u.side === 'UA' && u.tags.has('team')) S.log.push('O ' + u.id + ' ' + k(u) + ' ' + u.weapons.map((w) => w.def.name + ':' + w.def.range + ':' + w.stock).join('|'));
  },
};
