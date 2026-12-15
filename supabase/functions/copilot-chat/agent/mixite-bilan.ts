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
import { MENTION_DECLAREE, nombresDeclares, prixBailleurDesTextes, syntheseDuTour, syntheseMixiteLue, type SourcesDuTour } from './variantes-sources.ts';
import type { ResultatOutil } from './types.ts';
import {
  libelleSeuilSdp, lieuDeLaSynthese, logementsRehabilitation, projetDitRehabilitation, rehabilitationNonAppliquee, SEUIL_SDP_A_VERIFIER,
  seuilSdpAtteint, seuilSdpDe, trancheRehabilitationDe, type SeuilSdp, type TrancheRehabilitation,
} from './mixite-suite.ts';
import { memesParcelles, MIXITE_PRECEDENTE_NON_REPRISE, parcellesDeLaSynthese } from './mixite-suite-2.ts';
import { questionMixite, referenceMixiteDuTour } from './chat-faisa-2.ts';
import { assietteDesTextes } from './variantes-conversation.ts';

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const txt = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const fr = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');
const proche = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.005, Math.abs(b) * 0.001);
const sans = (i: Json, ...cles: string[]): Json => { const o = { ...i }; for (const k of cles) delete o[k]; return o; };

export const SOURCE_MIXITE_BILAN = 'calculer_bilan_financier — mixité sociale contrôlée par le code (MIXITE-LLS-1)';
export const CONSIGNE_MIXITE_BILAN = 'Mixité sociale : cite « mixite_sociale.texte » tel quel ; une part non lue au règlement n’est jamais « confirmée » (ni par la mémoire du projet, ni par tes connaissances) ; n’écris aucun prix bailleur absent du résultat.';

/** MIXITE-SUITE-1 — règle lue enrichie : seuil en m² de SDP, cas de la réhabilitation, synthèse d'un tour précédent. */
export type MixiteLue = RegleMixite & {
  reference: string; seuil_texte: string | null;
  /** MIXITE-SUITE-1 : seuil en m² de SDP (null : seuil en logements ou sans seuil). */
  seuil_sdp?: SeuilSdp | null;
  /** MIXITE-SUITE-1 : cas de la réhabilitation lu au règlement (signalé), et s'il est DIT par l'utilisateur (appliqué). */
  rehabilitation?: TrancheRehabilitation | null; rehabilitation_dite?: boolean;
  /** MIXITE-SUITE-1 : lieu de la synthèse d'un tour PRÉCÉDENT d'où vient la règle (absent : synthèse du tour). */
  precedente?: string;
};

/**
 * Règle de mixité LUE (statut « extraite ») de la synthèse du tour, ou null. Pure.
 * MIXITE-SUITE-1 : seuil en m² de SDP admis (comparé à la SDP du bilan) ; cas de la réhabilitation lu (appliqué seulement
 * s'il est dit par l'utilisateur, alors même sans part générale lue) ; `precedente` = données d'une synthèse d'un tour
 * PRÉCÉDENT, utilisées seulement si le tour n'a pas sa propre synthèse.
 */
export function mixiteLueDuTour(s: SourcesDuTour, precedente?: Json | null): MixiteLue | null {
  const duTour = syntheseDuTour(s);
  const d = duTour ?? (precedente && Object.keys(obj(precedente.mixite)).length ? precedente : null);
  const m = obj(d?.mixite);
  if (m.cle !== 'mixite_sociale') return null;
  const sSdp = seuilSdpDe(m.seuil);
  const rehab = trancheRehabilitationDe(m);
  const dite = !!rehab && projetDitRehabilitation(s.textes_utilisateur);
  const lue = m.statut === 'extraite' && nb(m.part_pct) !== null && (obj(m.seuil).unite !== 'm2_sdp' || !!sSdp);
  if (!lue && !dite) return null;
  const c = obj(m.citation);
  const reference = [txt(c.article, 80), nb(c.page) !== null ? `p. ${nb(c.page)}` : null].filter(Boolean).join(', ') || (dite ? rehab!.reference : 'référence non repérée');
  const arr = m.arrondi === 'superieur' || m.arrondi === 'inferieur' || m.arrondi === 'plus_proche' ? m.arrondi : null;
  const base: MixiteLue = { part_lls_pct: lue ? nb(m.part_pct)! : 0, a_partir_de_logements: lue ? nb(obj(m.seuil).a_partir_de_logements) : null, article: txt(c.article, 80), page: nb(c.page), arrondi_regle: arr, reference, seuil_texte: txt(obj(m.seuil).texte, 80) };
  // Sans aucun apport de MIXITE-SUITE-1 : objet d'avant, clé pour clé.
  if (!sSdp && !rehab && duTour) return base;
  return { ...base, ...(sSdp ? { seuil_sdp: sSdp } : {}), ...(rehab ? { rehabilitation: rehab, rehabilitation_dite: dite } : {}), ...(!duTour ? { precedente: lieuDeLaSynthese(d!) } : {}) };
}

/**
 * Bilan programme avec la mixité contrôlée. `calculer` = calculateChatBilan (ou son équivalent du tour). Hors mode
 * programme : appel inchangé. Pure si `calculer` l'est (asynchrone : `calculer` peut être l'exécuteur de l'outil).
 */
export async function bilanAvecMixite(input: Json, s: SourcesDuTour, calculer: (i: Json) => ResultatOutil | Promise<ResultatOutil>, o: {
  /** MIXITE-SUITE-1 : données de la DERNIÈRE synthèse d'urbanisme d'un tour précédent (lue seulement si le tour n'en a pas). */
  readonly precedente?: () => Promise<Json | null>;
  /**
   * MIXITE-SUITE-2 : parcelle(s) du bilan (IDU ; unité foncière : ensemble d'IDU), null si non identifiée. Donnée (même
   * null) : la synthèse précédente n'est reprise que si elle porte sur le MÊME ensemble de parcelles, sinon c'est dit.
   * Absente (appelants de MIXITE-SUITE-1) : comportement d'avant.
   */
  readonly parcelles?: readonly string[] | null;
  /**
   * CHAT-FAISA-2 (interrupteur COPILOT_CHAT_FAISA_2, lu par l'appelant ; absent : comportement d'avant) : part non vérifiée →
   * UNE question courte et son bloc de choix « Oui, 60 % (art. UC 2) / Autre taux » (`bloc_choix`, ajouté par le serveur).
   */
  readonly chatFaisa2?: boolean;
} = {}): Promise<ResultatOutil> {
  if (input.sdp_m2 === undefined || input.sdp_m2 === null) return await calculer(input);
  let lue = mixiteLueDuTour(s);
  // CHAT-FAISA-2 : la synthèse du tour ne chiffre pas la mixité → règle LUE d'une synthèse antérieure de la même zone (dite).
  if (!lue && o.chatFaisa2) {
    const d0 = syntheseDuTour(s);
    const alt = d0 ? syntheseMixiteLue(s.sorties, d0) : null;
    if (alt && alt !== d0) lue = mixiteLueDuTour({ ...s, sorties: [] }, alt);
  }
  let nonReprise = false;
  if (!lue && o.precedente && (!syntheseDuTour(s) || o.chatFaisa2)) {
    let d: Json | null = null;
    try { d = await o.precedente(); } catch { d = null; }
    // CHAT-FAISA-2 : synthèse d'une parcelle de l'ASSIETTE désignée dans la conversation (ou du bilan) : même terrain.
    const assiette = o.chatFaisa2 ? assietteDesTextes(s.textes_utilisateur) : null;
    const dansAssiette = (l: readonly string[] | null) => !!l && l.length > 0 && l.every((x) => (assiette ?? []).includes(x.slice(-6)) || (o.parcelles ?? []).includes(x));
    // MIXITE-SUITE-2 : autre parcelle, ou parcelle du bilan inconnue → règle non reprise (dit).
    if (d && o.parcelles !== undefined && !memesParcelles(parcellesDeLaSynthese(d), o.parcelles) && !(o.chatFaisa2 && dansAssiette(parcellesDeLaSynthese(d)))) { nonReprise = !!mixiteLueDuTour(s, d); d = null; }
    // CHAT-FAISA-2 : seule une synthèse qui ne chiffre pas la mixité est au tour ; la précédente doit être de la même zone.
    if (d && o.chatFaisa2 && syntheseDuTour(s) && syntheseMixiteLue([{ name: 'synthese_urbanisme', output: { status: 'ok', data: d } }], syntheseDuTour(s)!) !== d) d = null;
    lue = d ? mixiteLueDuTour({ ...s, sorties: o.chatFaisa2 ? [] : s.sorties }, d) : null;
  }
  if (nonReprise) return avecNonReprise(await bilanAvecMixite(input, s, calculer, o.chatFaisa2 ? { chatFaisa2: true } : {}));
  const partModele = nb(input.part_lls_pct), nbModele = nb(input.logements_lls);
  const notes: string[] = [];
  let entree: Json = input;
  let origine: 'lue_reglement' | 'declaree_utilisateur' | 'aucune' = 'aucune';
  // MIXITE-SUITE-1 : réhabilitation dite (tranches) ; seuil en m² de SDP comparé à la SDP du bilan.
  const rehab = lue?.rehabilitation && lue.rehabilitation_dite ? lue.rehabilitation : null;
  let calculRehab: string | null = null;
  let seuilSdpAtteintBilan: boolean | null = null;
  if (lue && rehab) {
    origine = 'lue_reglement';
    if (partModele !== null || nbModele !== null) notes.push(`${partModele !== null ? `part passée par l’assistant (${fr(partModele)} %)` : `nombre passé par l’assistant (${nbModele})`} remplacé(e) par le cas de la réhabilitation lu au règlement`);
    entree = sans(input, 'part_lls_pct', 'logements_lls');
    const n = nb(input.nombre_logements);
    if (n !== null) {
      const rh = logementsRehabilitation(rehab, n, nb(input.sdp_m2));
      calculRehab = rh.calcul;
      if (rh.exiges) entree = { ...entree, logements_lls: rh.exiges };
    }
  } else if (lue && lue.seuil_sdp) {
    origine = 'lue_reglement';
    seuilSdpAtteintBilan = seuilSdpAtteint(lue.seuil_sdp, nb(input.sdp_m2));
    if (seuilSdpAtteintBilan === null) {
      return {
        status: 'partial', source: SOURCE_MIXITE_BILAN,
        message: 'BILAN NON CALCULÉ : seuil de mixité sociale en surface de plancher, SDP du projet non connue. Dis-le en une phrase, puis pose UNE question : question_unique. Aucun montant.',
        data: { missing: ['Surface de plancher du projet (seuil de mixité sociale en m² de SDP)'], question_unique: 'Quelle est la surface de plancher (SDP, en m²) de votre projet ? La règle de mixité sociale lue au règlement s’applique selon ce seuil.',
          mixite_sociale: { origine: 'a_verifier', texte: `Mixité sociale lue au règlement (${lue.reference}) : ${SEUIL_SDP_A_VERIFIER(lue.seuil_sdp)}.` }, chiffres_recus: input },
      };
    }
    if (partModele !== null && !proche(partModele, lue.part_lls_pct)) notes.push(`part passée par l’assistant (${fr(partModele)} %) remplacée par la part lue au règlement`);
    const n = nb(input.nombre_logements);
    entree = !seuilSdpAtteintBilan ? sans(input, 'part_lls_pct', 'logements_lls')
      : n !== null ? { ...sans(input, 'part_lls_pct'), logements_lls: logementsSociauxExiges(n, lue.part_lls_pct, lue.arrondi_regle ?? null) }
      : { ...sans(input, 'logements_lls'), part_lls_pct: lue.part_lls_pct };
  } else if (lue) {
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
    if (!declaree && o.chatFaisa2) {
      // CHAT-FAISA-2 : même garde (aucun bilan sur une part ni lue ni écrite), question unique et cliquable.
      const valeur = partModele !== null ? `${fr(partModele)} %` : `${nbModele} logement(s)`;
      const q = questionMixite(partModele, nbModele, referenceMixiteDuTour(s.sorties, partModele));
      return {
        status: 'partial', source: SOURCE_MIXITE_BILAN,
        message: 'BILAN NON CALCULÉ : part de logements sociaux à confirmer par l’utilisateur. Dis-le en une phrase (jamais « confirmée »), puis pose UNIQUEMENT question_unique ; ses réponses cliquables sont ajoutées par le serveur (n’écris aucun bloc de choix). Aucun montant.',
        data: { missing: ['Part de logements sociaux confirmée par l’utilisateur'], question_unique: q.question, bloc_choix: q.bloc,
          mixite_sociale: { origine: 'non_verifiee', texte: `Mixité sociale : ${valeur} proposé(s) par l’assistant, à confirmer par vous — non appliqué(s), aucun bilan calculé dessus.` }, chiffres_recus: input },
      };
    }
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
  if (lue && rehab && nb(input.nombre_logements) === null && nb(prog.logements) !== null) {
    const rh = logementsRehabilitation(rehab, nb(prog.logements)!, nb(input.sdp_m2));
    calculRehab = rh.calcul;
    if (rh.exiges) { entree = { ...entree, logements_lls: rh.exiges }; r = await calculer(entree); }
  } else if (lue && lue.seuil_sdp && !seuilSdpAtteintBilan) {
    // Seuil en m² de SDP non atteint : aucun logement social (entrée déjà sans part).
  } else if (lue && nb(input.nombre_logements) === null && nb(prog.logements) !== null) {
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
  // MIXITE-SUITE-1 : origine de la règle (synthèse du tour ou d'un tour précédent), cas de la réhabilitation, seuil en m².
  const dOu = lue?.precedente !== undefined ? `lue au règlement lors de la synthèse précédente, ${lue.reference}${lue.precedente ? ` (${lue.precedente})` : ''}` : `LUE au règlement (${lue?.reference ?? ''})`;
  if (lue && lue.rehabilitation && !rehab) notes.push(rehabilitationNonAppliquee(lue.rehabilitation));
  const texte = origine === 'lue_reglement' && rehab
    ? `Mixité sociale — cas de la réhabilitation ${lue!.precedente !== undefined ? `lu au règlement lors de la synthèse précédente, ${rehab.reference}${lue!.precedente ? ` (${lue!.precedente})` : ''}` : `LU au règlement (${rehab.reference})`} : « ${rehab.texte} », appliqué parce que vous dites que le projet est une réhabilitation${calculRehab ? ` (${calculRehab})` : ''} → ${nbLls ?? 0} logement(s) social(aux)${nbLls ? ', vendus au bailleur, jamais au prix du libre' : ''}`
    : origine === 'lue_reglement' && lue!.seuil_sdp
    ? `Mixité sociale ${dOu} : ${fr(lue!.part_lls_pct)} % ${libelleSeuilSdp(lue!.seuil_sdp)}${lue!.seuil_sdp.texte ? ` (« ${lue!.seuil_sdp.texte} »)` : ''} — SDP du bilan ${fr(nb(input.sdp_m2)!)} m² : seuil ${seuilSdpAtteintBilan ? 'atteint' : 'non atteint'} → ${nbLls ?? 0} logement(s) social(aux)${nbLls ? ', vendus au bailleur, jamais au prix du libre' : ''}`
    : origine === 'lue_reglement' && lue!.precedente !== undefined
    ? `Mixité sociale ${dOu} : ${fr(lue!.part_lls_pct)} %${lue!.a_partir_de_logements ? ` dès ${lue!.a_partir_de_logements} logements${lue!.seuil_texte ? ` (« ${lue!.seuil_texte} »)` : ''}` : ''}${lue!.arrondi_regle ? `, arrondi à l’entier ${lue!.arrondi_regle === 'superieur' ? 'supérieur' : lue!.arrondi_regle === 'inferieur' ? 'inférieur' : 'le plus proche'} (règlement)` : ', arrondi à l’entier supérieur ([H] règle d’arrondi non lue)'} → ${nbLls ?? 0} logement(s) social(aux)${nbLls ? ', vendus au bailleur, jamais au prix du libre' : ' (seuil non atteint)'}`
    : origine === 'lue_reglement'
    ? `Mixité sociale LUE au règlement (${lue!.reference}) : ${fr(lue!.part_lls_pct)} %${lue!.a_partir_de_logements ? ` dès ${lue!.a_partir_de_logements} logements${lue!.seuil_texte ? ` (« ${lue!.seuil_texte} »)` : ''}` : ''}${lue!.arrondi_regle ? `, arrondi à l’entier ${lue!.arrondi_regle === 'superieur' ? 'supérieur' : lue!.arrondi_regle === 'inferieur' ? 'inférieur' : 'le plus proche'} (règlement)` : ', arrondi à l’entier supérieur ([H] règle d’arrondi non lue)'} → ${nbLls ?? 0} logement(s) social(aux)${nbLls ? ', vendus au bailleur, jamais au prix du libre' : ' (seuil non atteint)'}`
    : `Mixité sociale ${MENTION_DECLAREE} : ${partModele !== null ? `${fr(partModele)} %` : `${nbModele} logement(s)`} → ${nbLls ?? 0} logement(s) social(aux)`;
  const data = { ...obj(r.data), mixite_sociale: { origine, texte: `${texte}${notes.length ? ` ; ${notes.join(' ; ')}` : ''}.` } };
  return { ...r, data, message: `${r.message ? `${r.message} ` : ''}${CONSIGNE_MIXITE_BILAN}` };
}

/**
 * MIXITE-SUITE-1 — données de la DERNIÈRE synthèse d'urbanisme réussie d'un tour PRÉCÉDENT de la conversation (même table
 * que le rappel « données déjà obtenues » : copilot_tool_calls, sortie conservée sans le texte du règlement). Lecture
 * seule, jamais bloquante : null en cas d'échec, sans conversation, ou si la synthèse ne porte pas de règle de mixité.
 */
export async function derniereSyntheseUrbanisme(db: { from(t: string): any }, conversationId: string | null): Promise<Json | null> { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!conversationId) return null;
  try {
    const { data, error } = await db.from('copilot_tool_calls').select('tool_output')
      .eq('conversation_id', conversationId).eq('tool_name', 'synthese_urbanisme').in('status', ['success', 'ok'])
      .order('created_at', { ascending: false }).limit(1);
    if (error || !Array.isArray(data) || !data.length) return null;
    const o = obj(obj(data[0]).tool_output);
    const d = obj(o.data);
    return o.status === 'ok' && obj(d.mixite).cle === 'mixite_sociale' ? d : null;
  } catch {
    return null;
  }
}

/** MIXITE-SUITE-2 — ajoute au résultat la phrase « synthèse précédente … : mixité non reprise » (texte cité tel quel). */
function avecNonReprise(r: ResultatOutil): ResultatOutil {
  const d = obj(r.data); const m = obj(d.mixite_sociale);
  const phrase = MIXITE_PRECEDENTE_NON_REPRISE;
  const texte = typeof m.texte === 'string' && m.texte ? `${m.texte.replace(/\.$/, '')} ; ${phrase}.` : `Mixité sociale : ${phrase}.`;
  const message = r.message && r.message.includes(CONSIGNE_MIXITE_BILAN) ? r.message : `${r.message ? `${r.message} ` : ''}${CONSIGNE_MIXITE_BILAN}`;
  return { ...r, data: { ...d, mixite_sociale: { ...m, origine: typeof m.origine === 'string' ? m.origine : 'aucune', texte } }, message };
}
