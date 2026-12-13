// supabase/functions/copilot-chat/agent/mixite-bilan.ts
// =============================================================
// MIXITE-LLS-1 (13/12/2026) — mixité sociale dans `calculer_bilan_financier` (mode programme, `sdp_m2`).
//
// Constat des essais réels du 13/12 (Ascain AP0350) : la synthèse d'urbanisme ne lisait aucune règle de mixité, le modèle a
// dit « 60 % LLS confirmée » depuis la mémoire du projet, et le bilan comptait tous les logements au prix du libre.
// Interrupteur COPILOT_URBA_MIXITE (ÉTEINT par défaut ; éteint, ce module n'est jamais appelé). Module PUR : le calcul est
// celui de chatBilan (passé en argument), ce module ne fait que régler ses entrées LLS selon leur provenance :
//   · règle LUE par la synthèse d'urbanisme du tour (statut « extraite ») : part, seuil et arrondi du règlement appliqués
//     (une autre part passée par le modèle est remplacée) ; seuil non atteint : aucun logement social ;
//   · sinon, une part ou un nombre de logements sociaux passé par le modèle n'est retenu que s'il est ÉCRIT par
//     l'utilisateur (« déclarée, non vérifiée ») ; à défaut : AUCUN bilan, une question (jamais « confirmée ») ;
//   · prix payé par le bailleur : celui du modèle, sinon celui que l'utilisateur a ÉCRIT (€ HT/m² SHAB ou € HT par
//     logement, converti par la SHAB moyenne des logements sociaux du programme) ; jamais estimé. Sans prix : le moteur
//     bloque le bilan et donne le prix d'équilibre quand il le peut (prix du terrain connu).
// =============================================================
import { logementsSociauxExiges, type RegleMixite } from './capacite.ts';
import { MENTION_DECLAREE, nombresDeclares, prixBailleurDesTextes, syntheseDuTour, type SourcesDuTour } from './variantes-sources.ts';
import type { ResultatOutil } from './types.ts';

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const txt = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const fr = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');
const proche = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.005, Math.abs(b) * 0.001);
const sans = (i: Json, ...cles: string[]): Json => { const o = { ...i }; for (const k of cles) delete o[k]; return o; };

export const SOURCE_MIXITE_BILAN = 'calculer_bilan_financier — mixité sociale contrôlée par le code (MIXITE-LLS-1)';
export const CONSIGNE_MIXITE_BILAN = 'Mixité sociale : cite « mixite_sociale.texte » tel quel ; une part non lue au règlement n’est jamais « confirmée » (ni par la mémoire du projet, ni par tes connaissances) ; n’écris aucun prix bailleur absent du résultat.';

/** Règle de mixité LUE (statut « extraite », seuil en logements ou sans seuil) de la synthèse du tour, ou null. Pure. */
export function mixiteLueDuTour(s: SourcesDuTour): (RegleMixite & { reference: string; seuil_texte: string | null }) | null {
  const d = syntheseDuTour(s); const m = obj(d?.mixite);
  if (m.cle !== 'mixite_sociale' || m.statut !== 'extraite' || nb(m.part_pct) === null || obj(m.seuil).unite === 'm2_sdp') return null;
  const c = obj(m.citation);
  const reference = [txt(c.article, 80), nb(c.page) !== null ? `p. ${nb(c.page)}` : null].filter(Boolean).join(', ') || 'référence non repérée';
  const arr = m.arrondi === 'superieur' || m.arrondi === 'inferieur' || m.arrondi === 'plus_proche' ? m.arrondi : null;
  return { part_lls_pct: nb(m.part_pct)!, a_partir_de_logements: nb(obj(m.seuil).a_partir_de_logements), article: txt(c.article, 80), page: nb(c.page), arrondi_regle: arr, reference, seuil_texte: txt(obj(m.seuil).texte, 80) };
}

/**
 * Bilan programme avec la mixité contrôlée. `calculer` = calculateChatBilan (ou son équivalent du tour). Hors mode
 * programme : appel inchangé. Pure si `calculer` l'est (asynchrone : `calculer` peut être l'exécuteur de l'outil).
 */
export async function bilanAvecMixite(input: Json, s: SourcesDuTour, calculer: (i: Json) => ResultatOutil | Promise<ResultatOutil>): Promise<ResultatOutil> {
  if (input.sdp_m2 === undefined || input.sdp_m2 === null) return await calculer(input);
  const lue = mixiteLueDuTour(s);
  const partModele = nb(input.part_lls_pct), nbModele = nb(input.logements_lls);
  const notes: string[] = [];
  let entree: Json = input;
  let origine: 'lue_reglement' | 'declaree_utilisateur' | 'aucune' = 'aucune';
  if (lue) {
    origine = 'lue_reglement';
    if (partModele !== null && !proche(partModele, lue.part_lls_pct)) notes.push(`part passée par l’assistant (${fr(partModele)} %) remplacée par la part lue au règlement`);
    entree = { ...sans(input, 'logements_lls'), part_lls_pct: lue.part_lls_pct };
    const n = nb(input.nombre_logements);
    if (n !== null) {
      if (lue.a_partir_de_logements !== null && lue.a_partir_de_logements !== undefined && n < lue.a_partir_de_logements) entree = sans(input, 'part_lls_pct', 'logements_lls');
      else entree = { ...sans(input, 'part_lls_pct'), logements_lls: logementsSociauxExiges(n, lue.part_lls_pct, lue.arrondi_regle ?? null) };
    }
  } else if (partModele !== null || nbModele !== null) {
    const pctUser = nombresDeclares(s.textes_utilisateur, 'pct'), logUser = nombresDeclares(s.textes_utilisateur, 'logements');
    const declaree = (partModele !== null && pctUser.some((x) => proche(x, partModele))) || (partModele === null && nbModele !== null && logUser.some((x) => proche(x, nbModele)));
    if (!declaree) {
      const valeur = partModele !== null ? `${fr(partModele)} %` : `${nbModele} logement(s)`;
      const question = `La part de logements sociaux (${valeur}) n’a été ni lue au règlement par la synthèse d’urbanisme de ce tour, ni écrite par vous : quelle part (ou quel nombre) de logements sociaux, avec son seuil et l’article du règlement, et quel prix de vente HT le bailleur vous paiera-t-il (€ HT par m² habitable ou par logement) ?`;
      return {
        status: 'partial', source: SOURCE_MIXITE_BILAN,
        message: 'BILAN NON CALCULÉ : part de logements sociaux non vérifiée. Dis-le en une phrase (jamais « confirmée »), puis pose UNE question : question_unique. Aucun montant.',
        data: { missing: ['Part de logements sociaux lue au règlement ou écrite par l’utilisateur'], question_unique: question,
          mixite_sociale: { origine: 'non_verifiee', texte: `Mixité sociale : ${valeur} proposé(s) par l’assistant, ni lu(s) au règlement ni écrit(s) par l’utilisateur — non appliqué(s), aucun bilan calculé dessus.` }, chiffres_recus: input },
      };
    }
    origine = 'declaree_utilisateur';
  }
  // Prix payé par le bailleur : celui du modèle, sinon celui écrit par l'utilisateur (jamais estimé).
  const pb = nb(input.prix_lls_m2_ht_eur) === null && origine !== 'aucune' ? prixBailleurDesTextes(s.textes_utilisateur) : null;
  if (pb?.unite === 'm2') { entree = { ...entree, prix_lls_m2_ht_eur: pb.valeur }; notes.push(`prix bailleur ${fr(pb.valeur)} € HT/m² SHAB ${MENTION_DECLAREE}`); }
  let r = await calculer(entree);
  const prog = obj(obj(r.data).programme);
  // Nombre de logements calculé par le moteur : seuil et arrondi du règlement appliqués à ce nombre.
  if (lue && nb(input.nombre_logements) === null && nb(prog.logements) !== null) {
    const L = nb(prog.logements)!;
    if (lue.a_partir_de_logements !== null && lue.a_partir_de_logements !== undefined && L < lue.a_partir_de_logements) { entree = sans(entree, 'part_lls_pct', 'logements_lls'); r = await calculer(entree); }
    else if (lue.arrondi_regle && lue.arrondi_regle !== 'superieur') { entree = { ...sans(entree, 'part_lls_pct'), logements_lls: logementsSociauxExiges(L, lue.part_lls_pct, lue.arrondi_regle) }; r = await calculer(entree); }
  }
  // Prix PAR LOGEMENT écrit : converti en € HT/m² SHAB des logements sociaux du programme calculé.
  const p2 = obj(obj(r.data).programme);
  if (pb?.unite === 'logement' && nb(p2.logements_lls) && nb(p2.shab_lls_m2)) {
    const m2 = Math.round(pb.valeur * nb(p2.logements_lls)! / nb(p2.shab_lls_m2)! * 100) / 100;
    entree = { ...entree, prix_lls_m2_ht_eur: m2 };
    notes.push(`prix bailleur ${fr(pb.valeur)} € HT par logement ${MENTION_DECLAREE}, soit ${fr(m2)} € HT/m² SHAB (${nb(p2.logements_lls)} logements sociaux, ${fr(nb(p2.shab_lls_m2)!)} m² SHAB)`);
    r = await calculer(entree);
  }
  if (origine === 'aucune') return r;
  const p3 = obj(obj(r.data).programme);
  const nbLls = nb(p3.logements_lls) ?? nb(entree.logements_lls);
  const texte = origine === 'lue_reglement'
    ? `Mixité sociale LUE au règlement (${lue!.reference}) : ${fr(lue!.part_lls_pct)} %${lue!.a_partir_de_logements ? ` dès ${lue!.a_partir_de_logements} logements${lue!.seuil_texte ? ` (« ${lue!.seuil_texte} »)` : ''}` : ''}${lue!.arrondi_regle ? `, arrondi à l’entier ${lue!.arrondi_regle === 'superieur' ? 'supérieur' : lue!.arrondi_regle === 'inferieur' ? 'inférieur' : 'le plus proche'} (règlement)` : ', arrondi à l’entier supérieur ([H] règle d’arrondi non lue)'} → ${nbLls ?? 0} logement(s) social(aux)${nbLls ? ', vendus au bailleur, jamais au prix du libre' : ' (seuil non atteint)'}`
    : `Mixité sociale ${MENTION_DECLAREE} : ${partModele !== null ? `${fr(partModele)} %` : `${nbModele} logement(s)`} → ${nbLls ?? 0} logement(s) social(aux)`;
  const data = { ...obj(r.data), mixite_sociale: { origine, texte: `${texte}${notes.length ? ` ; ${notes.join(' ; ')}` : ''}.` } };
  return { ...r, data, message: `${r.message ? `${r.message} ` : ''}${CONSIGNE_MIXITE_BILAN}` };
}
