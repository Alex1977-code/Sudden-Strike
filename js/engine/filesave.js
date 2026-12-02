// Datei an den Spieler übergeben (Karten-Export im Editor, Wiederholungen).
// Normaler Browser: klassischer Download über einen temporären Link.
// Claude-Artifact (window.__ARTIFACT): Downloads sind dort nur über die Plattform-Fähigkeit „downloads“ erlaubt
// (claude.use('downloads').save) – erlaubte Endungen u. a. json/txt/zip; andere Endungen werden auf .json umgestellt.
const ARTIFACT_EXT = /\.(json|txt|md|csv|zip|png|jpg|jpeg|webp|gif|svg|pdf|html)$/i;

let _dl; // Promise auf den Namespace (oder null)
function artifactDownloads() {
  if (typeof window === 'undefined' || !window.__ARTIFACT || !window.claude || typeof window.claude.use !== 'function') return Promise.resolve(null);
  if (!_dl) _dl = window.claude.use('downloads').catch(() => null);
  return _dl;
}

/** true, wenn in dieser Umgebung grundsätzlich gespeichert werden kann (Artifact: nur mit gewährter Fähigkeit). */
export async function canSaveFiles() {
  if (typeof window !== 'undefined' && window.__ARTIFACT) return !!(await artifactDownloads());
  return true;
}

/**
 * Datei speichern. data: string | Blob. Liefert { ok, status?, code?, filename }.
 * Im Artifact wird name ggf. auf eine erlaubte Endung umgestellt (z. B. x.ssreplay → x.ssreplay.json).
 */
export async function saveFile(name, data) {
  if (typeof window !== 'undefined' && window.__ARTIFACT) {
    const dl = await artifactDownloads();
    if (!dl) return { ok: false, code: 'unavailable', filename: name };
    const filename = ARTIFACT_EXT.test(name) ? name : name + '.json';
    try {
      const r = await dl.save({ filename, data });
      return { ok: true, status: r && r.status, filename };
    } catch (e) {
      return { ok: false, code: (e && e.code) || 'unavailable', filename };
    }
  }
  try {
    const blob = data instanceof Blob ? data : new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { ok: true, filename: name };
  } catch (e) { return { ok: false, code: 'unavailable', filename: name }; }
}

/** Meldungstext zu einem fehlgeschlagenen Speichern (deutsch). */
export function saveErrorText(code) {
  switch (code) {
    case 'declined': return 'Speichern abgebrochen.';
    case 'rate_limited': return 'Bitte kurz warten und erneut versuchen.';
    case 'host_unavailable': return 'Diese App kann keine Dateien speichern – bitte im Browser oder am Computer öffnen.';
    default: return 'Speichern ist hier nicht möglich – bitte „Kopieren“ nutzen.';
  }
}
