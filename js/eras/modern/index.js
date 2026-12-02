// Epochen-Modul „modern 2024–2026“ – wird von js/eras/index.js geladen.
// Neue Waffensysteme beider Seiten (Präfix m_): Waffen, Einheiten, Modelle, Fähigkeiten, Rosters.
// (ewImmune, droneResist, unmanned wertet seit V3-M1 der Kern aus – die früheren Laufzeit-Hooks entfallen.)
import './weapons.js';
import './units.js';
import './models.js';
import './vehicles.js'; // V4-VEH-A: Fahrzeuge mit dem Fahrzeug-Baukasten (überschreibt die Registrierungen aus models.js)
import './abilities.js';
export { ROSTERS_MODERN, ABIL_MODERN, REQUIRES_MODERN } from './rosters.js';
