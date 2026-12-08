// V7-C: zentrale Fähigkeitsprüfung je Befehl. HUD (Befehlsleiste, Pionier-/Bauleiste, #orders), Tastenkürzel, Gamepad-Befehlsring
// (liest die sichtbaren Knöpfe) und Befehlsausführung nutzen dieselbe Funktion: ein Befehl wird nur angeboten, wenn mindestens
// eine gewählte Einheit ihn ausführen kann (Vereinigungsmenge); ausgeführt wird er nur an den fähigen Einheiten (able()).
import { LOGI } from './logistics.js';
import { canCamo } from './camo.js'; // V7-T

const armed = (u) => !!u.weapons && u.weapons.length > 0;
const live = (u) => !!u && u.alive && !u.abandoned;
const mobile = (u) => live(u) && !u.type.structure && !u.type.kamikaze && !u.type.rail && u.speed > 0;
const grenadier = (u) => u.type.infantry && !!u.weapons && u.weapons.some((w) => w.def.kind === 'grenade' && w.stock >= 1 && w.ammo > 0);

// Befehlsname -> (g, u) => boolean
export const CAN = {
  stop: (g, u) => live(u) && !u.type.structure,
  hold: (g, u) => live(u) && !u.type.kamikaze && armed(u),            // Feuer halten (H)
  firemode: (g, u) => live(u) && !u.type.kamikaze && armed(u),        // Feuer frei / erwidern / halten
  amove: (g, u) => mobile(u) && armed(u),                              // Angriffsbewegung
  queue: (g, u) => mobile(u),                                          // Befehlskette
  movemode: (g, u) => mobile(u) && armed(u),                           // Bewegung frei / Stellung / Verfolgen
  retreat: (g, u) => mobile(u),
  pose: (g, u) => live(u) && u.type.infantry && !u.type.kamikaze && !u.garrison, // Kriechen / Aufstehen
  formation: (g, u) => mobile(u) && !u.garrison,                       // zusätzlich: mindestens 2 (siehe needCount)
  dig: (g, u) => live(u) && u.type.infantry && !u.type.kamikaze && !u.garrison,
  ambush: (g, u) => live(u) && !u.type.structure && !u.type.air && !u.type.kamikaze && armed(u),
  grenade: (g, u) => live(u) && grenadier(u),
  smoke: (g, u) => live(u) && u.smokeN > 0 && (u.type.vehicle || u.type.infantry),
  bailout: (g, u) => !!g.logi && g.logi.canLeave(u),                   // Besatzung raus
  garrison: (g, u) => live(u) && u.type.infantry && !u.type.kamikaze && !u.garrison,
  ungarrison: (g, u) => live(u) && !!u.garrison,
  face: (g, u) => live(u) && !u.type.structure && !u.type.air && !u.type.naval && !u.type.kamikaze && !u.type.rail && !u.train && !u.garrison && !u.towedBy && !u.cantMove, // V7-R: Blickrichtung (Infanterie, Fahrzeuge, Geschütze/Pak)
  binoculars: (g, u) => live(u) && !!u.bino,
  embark: (g, u) => !!g.trans && g.trans.canBoard(u),
  unload: (g, u) => !!g.trans && live(u) && g.trans.cargoCount(u) > 0,
  hitch: (g, u) => !!g.trans && g.trans.canTow(u) && !u.towingId,
  unhitch: (g, u) => live(u) && !!(u.towing || u.towedBy || u.towingId),
  cb: (g, u) => live(u) && armed(u) && u.weapons.some((w) => w.def.kind === 'artillery'),
  build: (g, u) => live(u) && !!u.type.engineer,
  clearmines: (g, u) => live(u) && !!u.type.engineer,
  demolish: (g, u) => live(u) && !!u.type.engineer,
  lay_at: (g, u) => live(u) && u.type.engineer && !u.garrison && (Math.floor(u.minesAT || 0) + Math.floor(u.mineStock || 0)) >= 1,
  lay_ap: (g, u) => live(u) && u.type.engineer && !u.garrison && (u.maxMinesAP > 0 || u.mineStock >= 1) && (Math.floor(u.minesAP || 0) + Math.floor(u.mineStock || 0)) >= 1,
  pickmines: (g, u) => live(u) && u.type.engineer && (u.mineStock || 0) < LOGI.mineCarry,
  blowbridge: (g, u) => live(u) && u.type.engineer,
  buildbridge: (g, u) => live(u) && u.type.engineer,
  repair: (g, u) => live(u) && !!u.type.repair,
  camo: (g, u) => canCamo(u), // V7-T: Tarnnetz – Fahrzeuge/Panzer/Geschütze (keine Infanterie/Luft/See/Bauten)
};
// Befehle, die erst bei mindestens n fähigen Einheiten sinnvoll sind
const NEED = { formation: 2 };

export const CMDS = Object.keys(CAN);
export function canDo(g, cmd, u) { const f = CAN[cmd]; return !!(f && u && f(g, u)); }
// fähige Einheiten der Auswahl (Befehl wirkt nur auf diese)
export function able(g, cmd, own) { const f = CAN[cmd]; return f ? own.filter((u) => f(g, u)) : []; }
// Befehl anbieten? (Vereinigungsmenge; Formation erst ab 2 beweglichen Einheiten)
export function anyCan(g, cmd, own) { const n = NEED[cmd] || 1; let c = 0; const f = CAN[cmd]; if (!f) return false; for (const u of own) if (f(g, u) && ++c >= n) return true; return false; }
// Kurzsignatur der Fähigkeiten einer Auswahl (HUD baut die Leiste nur bei Änderung neu)
export function capSig(g, own) { let s = ''; for (const c of CMDS) s += anyCan(g, c, own) ? '1' : '0'; return s; }
