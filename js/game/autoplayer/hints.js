// Optionale, deklarative Ziel-Hinweise je Missions-ID – nur dort, wo Zieltext und Marker nicht maschinell reichen.
// Format:
//   'missions-id': {
//     passive: ['tag', …],          // eigene Einheiten mit diesem Kennzeichen führt die Mission selbst (Kolonne, Verwundete …)
//     order: ['zielId', …],         // Reihenfolge der Ziele, falls sie von der Anzeige-Reihenfolge abweicht
//     objectives: {
//       zielId: { kind: 'hold'|'capture'|'destroy'|'reach'|'escort'|'eng'|'ignore',   // Zielart
//                 marker: 'Regex auf Marker-Beschriftung' | at: [x, z, r] | at: [[x, z, r], …],   // Ort(e)
//                 flags: { hold: true, … }, force: true (optionales Ziel trotzdem verfolgen) },
//       zielId: [ { text: 'Regex auf den Zieltext', … }, … ]   // Varianten, wenn dasselbe Ziel seine Bedeutung wechselt (Phasen)
//     },
//   }
// Hinweise beschreiben nur, WAS ein Ziel ist und WO es liegt (das steht für den Spieler im Briefing) – nicht, wie man es löst.
export const HINTS = {
  // Termez: dasselbe Ziel heißt erst „Brückenkopf halten“, nach dem letzten Lkw „Nachhut über die Brücke“ –
  // gemeint ist dann das Nordufer (Marker „Termez“), nicht der Brückenkopf, den der Wortvergleich träfe.
  af_sov5: {
    objectives: {
      rear: [{ text: 'über die Brücke', kind: 'reach', marker: '^Termez' }],
    },
  },
};
