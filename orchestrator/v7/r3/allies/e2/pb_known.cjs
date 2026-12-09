// Kontrollversuch: Original-Playbook, aber alle Minen der Achse für die Briten von Anfang an bekannt (wie vor P1 für die Wegsuche)
const pb = require('/home/user/Sudden-Strike/orchestrator/v7/e2/allies/pb_alamein.cjs');
module.exports = {
  post(g) { for (const m of g.units) if (m.alive && m.type.build?.mines > 0 && m.side === 'RU') m.seenBy.UA = true; },
  tick: pb.tick,
  fin: pb.fin,
};
