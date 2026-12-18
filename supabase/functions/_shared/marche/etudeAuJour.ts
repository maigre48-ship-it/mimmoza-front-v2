// supabase/functions/_shared/marche/etudeAuJour.ts
// =============================================================================
// MISSION-ECARTS-1 (point 4) — date de référence d'une étude de marché DVF ramenée au JOUR. Module LÉGER (aucun import
// non typé : copilot-chat l'importe sans tirer le moteur etudeMarche.ts, cf. marche1-chat.test.ts). `moisEntre` et
// `dateFr` sont ceux d'etudeMarche.ts (copies, égalité testée dans mission-ecarts-1.test.ts).
// =============================================================================
import type { EtudeMarcheDvf } from './etudeMarche.ts';

/** = moisEntre d'etudeMarche.ts. */
export function moisEntreJour(du: string, au: string): number {
  const [a1, m1, j1] = du.split('-').map(Number), [a2, m2, j2] = au.split('-').map(Number);
  const brut = (a2 - a1) * 12 + (m2 - m1) + (j2 - j1) / 31;
  return Math.max(0, Math.ceil(brut - 1e-9));
}
const dateFr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * MISSION-ECARTS-1 (point 4) — date de référence de l'étude ramenée au JOUR. dvf-comparables-v1 garde l'étude 7 jours en
 * cache (api_cache) : relue le 18/12, une étude calculée le 15/12 écrivait « environ 12 mois avant le 15/12/2026 ». Seuls
 * le décalage (`decalage.aujourdhui`, `decalage.mois`), sa phrase d'avertissement et sa mention dans la synthèse sont
 * recalculés ; ventes, médianes et période (qui se termine à la fin des données) ne changent pas. Même jour, date
 * illisible ou étude sans décalage : MÊME objet, rendu tel quel. Pure.
 */
export function etudeAuJour<E extends Pick<EtudeMarcheDvf, 'decalage' | 'avertissements' | 'synthese'>>(etude: E, aujourdhui: string): E {
  const d = etude?.decalage;
  if (!d || typeof d.finDonnees !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(aujourdhui) || d.aujourdhui === aujourdhui) return etude;
  const fin = d.finDonnees;
  const mois = fin < aujourdhui ? moisEntreJour(fin, aujourdhui) : 0;
  const avant = `Décalage de publication : les DVF s’arrêtent au ${dateFr(fin)} (environ ${d.mois} mois avant le ${dateFr(d.aujourdhui)}). La période analysée se termine à cette date, pas aujourd’hui.`;
  const apres = `Décalage de publication : les DVF s’arrêtent au ${dateFr(fin)} (environ ${mois} mois avant le ${dateFr(aujourdhui)}). La période analysée se termine à cette date, pas aujourd’hui.`;
  const avertissements = (etude.avertissements ?? []).filter((a) => a !== avant);
  const iDec = (etude.avertissements ?? []).indexOf(avant);
  if (mois >= 1) avertissements.splice(iDec >= 0 ? iDec : avertissements.length, 0, apres);
  const mentionAvant = `Données DVF jusqu’au ${dateFr(fin)}${d.mois >= 1 ? ` (publication décalée d’environ ${d.mois} mois)` : ''}.`;
  const mentionApres = `Données DVF jusqu’au ${dateFr(fin)}${mois >= 1 ? ` (publication décalée d’environ ${mois} mois)` : ''}.`;
  const synthese = typeof etude.synthese === 'string' ? etude.synthese.replace(mentionAvant, mentionApres) : etude.synthese;
  return { ...etude, decalage: { ...d, aujourdhui, mois }, avertissements, synthese };
}

/** MISSION-ECARTS-1 (point 4) — réponse de dvf-comparables-v1 dont l'étude est ramenée au jour ; sans étude : MÊME objet. Pure. */
export function etudeDvfAuJour<R>(reponse: R, aujourdhui: string): R {
  const r = reponse as unknown as { etude?: unknown } | null;
  if (!r || typeof r !== 'object' || !r.etude || typeof r.etude !== 'object') return reponse;
  const e = etudeAuJour(r.etude as EtudeMarcheDvf, aujourdhui);
  return e === r.etude ? reponse : ({ ...r, etude: e } as unknown as R);
}
