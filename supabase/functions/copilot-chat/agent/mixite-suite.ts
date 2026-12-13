// supabase/functions/copilot-chat/agent/mixite-suite.ts
// =============================================================
// MIXITE-SUITE-1 (13/12/2026) — suite de MIXITE-LLS-1, même interrupteur COPILOT_URBA_MIXITE (ÉTEINT par défaut ; éteint,
// rien de ce module n'est appelé). Module PUR, partagé par les variantes (comparer_trois_programmes), le bilan du chat
// (mixite-bilan.ts) et la mission (M13) :
//   · seuil exprimé en m² de surface de plancher (« à partir de 800 m² de SDP ») comparé à la SDP du programme ; SDP
//     inconnue → « à vérifier », aucune part appliquée ni écartée en silence ;
//   · cas de la réhabilitation (Ascain UC 2 : « 1 logement social par tranche minimale de réhabilitation de 3 logements ou
//     200 m² de surface de plancher ») : lu et signalé ; appliqué SEULEMENT si l'utilisateur dit que son projet est une
//     réhabilitation (ou la transformation d'un bâtiment existant) ;
//   · référence d'une règle lue dans une synthèse d'un tour PRÉCÉDENT, dite comme telle.
// =============================================================

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const txt = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const fr = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Seuil en m² de SDP lu au règlement. */
export interface SeuilSdp { valeur_m2: number; comparaison: 'plus_de' | 'a_partir_de'; texte: string | null }
/** Cas de la réhabilitation lu au règlement (regles.ts, RehabilitationMixite). */
export interface TrancheRehabilitation { logements_sociaux: number; par_tranche_logements: number | null; par_tranche_sdp_m2: number | null; reference: string; texte: string }

/** Seuil en m² de SDP de la règle de mixité (objet `seuil` de la synthèse), ou null. Pure. */
export function seuilSdpDe(seuil: unknown): SeuilSdp | null {
  const s = obj(seuil);
  if (s.unite !== 'm2_sdp' || nb(s.valeur) === null || nb(s.valeur)! <= 0) return null;
  return { valeur_m2: nb(s.valeur)!, comparaison: s.comparaison === 'plus_de' ? 'plus_de' : 'a_partir_de', texte: txt(s.texte, 80) };
}

/** true : seuil atteint ; false : non atteint ; null : SDP inconnue (« à vérifier »). Pure. */
export function seuilSdpAtteint(s: SeuilSdp, sdpM2: number | null | undefined): boolean | null {
  if (sdpM2 === null || sdpM2 === undefined || !Number.isFinite(sdpM2) || sdpM2 <= 0) return null;
  return s.comparaison === 'plus_de' ? sdpM2 > s.valeur_m2 : sdpM2 >= s.valeur_m2;
}

/** « dès 800 m² de SDP » / « au-delà de 800 m² de SDP ». */
export const libelleSeuilSdp = (s: SeuilSdp) => `${s.comparaison === 'plus_de' ? 'au-delà de' : 'dès'} ${fr(s.valeur_m2)} m² de SDP`;

/** Phrase dite quand la SDP manque pour comparer au seuil. */
export const SEUIL_SDP_A_VERIFIER = (s: SeuilSdp) => `seuil de la règle exprimé en surface de plancher (${libelleSeuilSdp(s)}${s.texte ? `, « ${s.texte} »` : ''}) : SDP du projet non connue — à vérifier, aucune part appliquée`;

/** Cas de la réhabilitation de la règle de mixité de la synthèse (`mixite.rehabilitation`), ou null. Pure. */
export function trancheRehabilitationDe(mixite: unknown): TrancheRehabilitation | null {
  const r = obj(obj(mixite).rehabilitation);
  const n = nb(r.logements_sociaux);
  if (n === null || n <= 0 || (nb(r.par_tranche_logements) === null && nb(r.par_tranche_sdp_m2) === null)) return null;
  const c = obj(r.citation);
  const reference = [txt(c.article, 80), nb(c.page) !== null ? `p. ${nb(c.page)}` : null].filter(Boolean).join(', ') || 'référence non repérée';
  return { logements_sociaux: n, par_tranche_logements: nb(r.par_tranche_logements), par_tranche_sdp_m2: nb(r.par_tranche_sdp_m2), reference, texte: txt(r.texte, 200) ?? '' };
}

/**
 * Le projet est-il DIT « réhabilitation » par l'utilisateur (ses messages seulement) ? Une négation proche (« pas une
 * réhabilitation », « ni réhabilitation ») ne compte pas. Pure.
 */
export function projetDitRehabilitation(textes: readonly string[]): boolean {
  const re = /r[ée]habilit\w*|transform\w*\s+(?:d['’]\s*)?(?:un|le|l['’])\s*(?:b[âa]timent|immeuble)\s+existant|reconvers\w*\s+d['’]\s*un\s+(?:b[âa]timent|immeuble)/gi;
  let dit = false;
  for (const t of textes) {
    if (typeof t !== 'string' || t.includes('```mimmoza-')) continue;
    for (const m of t.slice(0, 20_000).matchAll(re)) {
      const avant = t.slice(Math.max(0, (m.index ?? 0) - 25), m.index ?? 0);
      dit = !/\b(?:pas|ni|sans|non|aucune?)\b[^.!?]{0,15}$/i.test(avant);
    }
  }
  return dit;
}

/**
 * Logements sociaux exigés par le cas de la réhabilitation : k par tranche COMPLÈTE de N logements ou de M m² de SDP.
 * « ou » : lecture prudente, le plus exigeant des deux ([H], dit). SDP inconnue : seulement le nombre de logements, dit.
 * Pure.
 */
export function logementsRehabilitation(r: TrancheRehabilitation, logements: number | null, sdpM2: number | null): { exiges: number | null; calcul: string } {
  const parL = r.par_tranche_logements && logements !== null ? Math.floor(logements / r.par_tranche_logements + 1e-9) * r.logements_sociaux : null;
  const parS = r.par_tranche_sdp_m2 && sdpM2 !== null && sdpM2 > 0 ? Math.floor(sdpM2 / r.par_tranche_sdp_m2 + 1e-9) * r.logements_sociaux : null;
  if (parL === null && parS === null) return { exiges: null, calcul: 'nombre de logements et SDP du projet non connus : à vérifier' };
  const exiges = Math.max(parL ?? 0, parS ?? 0);
  const morceaux = [
    parL !== null ? `${logements} logements ÷ ${r.par_tranche_logements} → ${parL}` : null,
    parS !== null ? `${fr(sdpM2!)} m² de SDP ÷ ${fr(r.par_tranche_sdp_m2!)} m² → ${parS}` : r.par_tranche_sdp_m2 ? 'SDP non connue (tranche en m² non vérifiée)' : null,
  ].filter(Boolean);
  return { exiges, calcul: `${morceaux.join(' ; ')}${parL !== null && parS !== null ? ' — [H] le plus exigeant des deux retenu (« ou » du règlement)' : ''}` };
}

/** Phrase de signalement du cas de la réhabilitation quand il n'est PAS appliqué. */
export const rehabilitationNonAppliquee = (r: TrancheRehabilitation) =>
  `cas de la réhabilitation lu (${r.reference} : « ${r.texte} ») — non appliqué, le projet n’est pas dit « réhabilitation » par l’utilisateur`;

/** Identification d'une synthèse d'urbanisme (parcelle, commune, zone) pour dire d'où vient une règle reprise. Pure. */
export function lieuDeLaSynthese(d: Json): string {
  const p = obj(d.parcelle); const z = obj(d.zone);
  return [txt(p.idu, 20) ? `parcelle ${txt(p.idu, 20)}` : null, txt(p.commune, 60), txt(z.code, 12) ? `zone ${txt(z.code, 12)}` : null].filter(Boolean).join(', ');
}
