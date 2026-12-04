// supabase/functions/_shared/georisques/lecture.ts
// =============================================================
// RISQUES-3 (03/12/2026) — lecture DÉFENSIVE des réponses de l'API Géorisques v1. Module sans dépendance.
// Constat en production (03/12, 29 avenue Georges Mandel, 75016 Paris) : `risk-study-v1` journalisait
//   [ARGILES] Error: SyntaxError: Unexpected end of JSON input … at async fetchArgiles
// parce que GET /api/v1/rga?latlon=lon,lat renvoie un corps VIDE pour ce point, et que le code faisait `res.json()`.
// Constat du 03/12 par lecture directe de l'API : Ascain, Toulouse, Montreuil → {"codeExposition":"2|3","exposition":"…"} ;
// Paris 16e, 11e, 20e → corps vide (la carte d'exposition RGA ne contient que des zones Faible / Moyen / Fort).
// Règle : une réponse vide, non JSON, en erreur HTTP ou un réseau en échec = donnée NON DISPONIBLE, jamais « aucun risque ».
// =============================================================

export type MotifIndisponible = 'http' | 'vide' | 'non_json' | 'reseau';

export type LectureGeorisques =
  | { ok: true; status: number; json: unknown }
  | { ok: false; status: number | null; motif: MotifIndisponible; detail: string };

/** Lit une réponse déjà reçue : statut, corps vide (204 compris), corps non JSON (page HTML d'erreur…). Ne lève jamais. */
export async function lireReponseGeorisques(res: Response): Promise<LectureGeorisques> {
  let texte = '';
  try {
    texte = await res.text();
  } catch (e) {
    return { ok: false, status: res.status, motif: 'reseau', detail: `corps illisible (${(e as Error)?.message ?? e})` };
  }
  if (!res.ok) return { ok: false, status: res.status, motif: 'http', detail: `HTTP ${res.status}${texte.trim() ? ` : ${texte.trim().slice(0, 160)}` : ''}` };
  if (res.status === 204 || !texte.trim()) return { ok: false, status: res.status, motif: 'vide', detail: `réponse vide (HTTP ${res.status})` };
  try {
    return { ok: true, status: res.status, json: JSON.parse(texte) };
  } catch {
    return { ok: false, status: res.status, motif: 'non_json', detail: `réponse non JSON (HTTP ${res.status}) : ${texte.trim().slice(0, 120)}` };
  }
}

/** Appel + lecture défensive. Un échec réseau ou un dépassement de délai donne { ok:false, motif:'reseau' } (aucune exception). */
export async function lireGeorisques(
  url: string,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch; headers?: Record<string, string> } = {},
): Promise<LectureGeorisques> {
  const f = opts.fetchImpl ?? fetch;
  try {
    const res = await f(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000), headers: { Accept: 'application/json', ...(opts.headers ?? {}) } });
    return await lireReponseGeorisques(res);
  } catch (e) {
    return { ok: false, status: null, motif: 'reseau', detail: `réseau : ${(e as Error)?.message ?? String(e)}` };
  }
}

/** Phrase pour l'utilisateur : la donnée n'est PAS disponible (jamais « aucun », jamais « nul »). */
export function phraseNonDisponible(l: LectureGeorisques, sujet: string): string {
  if (l.ok) return '';
  const pourquoi = l.motif === 'vide' ? 'Géorisques n’a renvoyé aucune valeur pour ce point'
    : l.motif === 'http' ? `Géorisques a répondu en erreur (HTTP ${l.status})`
    : l.motif === 'non_json' ? 'Géorisques a renvoyé une réponse illisible'
    : 'Géorisques n’a pas répondu';
  return `${sujet} : non disponible (${pourquoi}) — à vérifier, ce n’est pas une absence de risque.`;
}

/**
 * Statut à enregistrer pour un scoring qui ne lit que « 2xx = donnée présente » (banque-risques-v1) :
 * un 2xx SANS corps JSON exploitable (vide, 204, non JSON) devient 0, c'est-à-dire « indisponible ».
 */
export function statutEffectif(l: LectureGeorisques): number {
  if (l.ok) return l.status;
  return l.status != null && (l.status < 200 || l.status >= 300) ? l.status : 0;
}
