// supabase/functions/copilot-chat/agent/financement-bancaire.ts
// =============================================================
// CHAT-QUALITE-1 — Dossier banque et financement rédigés dans le chat (constats de production du 04/12).
//
// 1. Formulation dangereuse : « revenus complémentaires non déclarés (loyers, dividendes) » dans un dossier pour une
//    banque. Aucune consigne ni aucun gabarit ne la contenait : le modèle l'a inventée. Correctifs : consigne du tour
//    (ci-dessous) + filet sur le message enregistré et sur le document (`_shared/conversation/formulations-bancaires.ts`).
// 2. Taux d'effort : mensualité et taux d'effort posés par le modèle, sans assurance emprunteur, alors que la norme
//    du Haut Conseil de stabilité financière (décision D-HCSF-2021-7, applicable au 1er janvier 2022) plafonne le taux
//    d'effort à 35 % — assurance emprunteur comprise — et la durée à 25 ans. Aucun code du dossier banque ne calcule
//    ces chiffres (le dossier banque établi dans le navigateur est celui d'une opération de promotion) : la consigne
//    impose donc d'afficher l'hypothèse d'assurance, ou de dire « hors assurance emprunteur ».
//
// La consigne n'est ajoutée qu'aux tours qui parlent de financement bancaire (partie variable du prompt) : le prompt
// système fixe, figé par les tests de référence, est inchangé.
// =============================================================

/** Plafond du taux d'effort fixé par le HCSF (assurance emprunteur comprise), en %. */
export const TAUX_EFFORT_MAX_HCSF_PCT = 35;
/** Durée maximale d'un crédit immobilier selon le HCSF (hors différé d'amortissement de 2 ans au plus), en années. */
export const DUREE_MAX_HCSF_ANS = 25;

const RE_FINANCEMENT =
  /dossier\s+(?:de\s+)?(?:banque|bancaire|de\s+financement|de\s+pr[êe]t)|\bbanqu(?:e|ier|i[èe]re)s?(?![a-z])|\bemprunt(?:er|eur|eurs|ée?s?)?(?![a-z])|\bpr[êe]ts?\s+(?:immobiliers?|bancaires?|relais|in\s?fine)|\bcr[ée]dits?\s+immobiliers?|taux\s+d['’](?:effort|endettement)|\bendettement|capacit[ée]\s+d['’]emprunt|\bmensualit[ée]s?|financement\s+bancaire|plan\s+de\s+financement|\bhcsf(?![a-z])/i;

/** Vrai si le message de l'utilisateur parle de financement bancaire (dossier banque, prêt, taux d'effort…). */
export function demandeFinancementBancaire(texte: string | null | undefined): boolean {
  return RE_FINANCEMENT.test(texte ?? '');
}

export const CONSIGNE_FINANCEMENT_BANCAIRE =
  'FINANCEMENT BANCAIRE (ce tour parle de banque, de prêt ou de dossier de financement) — Règles de rédaction :\n' +
  '- Un dossier ou une note destiné à une banque ne suggère JAMAIS de dissimuler, d’omettre ou de minorer quoi que ce ' +
  'soit. N’écris jamais « revenus non déclarés », « revenus non déclarés au fisc » ni rien d’équivalent : écris « revenus ' +
  'non mentionnés ici (loyers, dividendes…), à justifier auprès de la banque ». Les pistes de financement possibles sont ' +
  'l’apport, un ou des co-emprunteurs, des revenus complémentaires justifiés, une durée ou un montant différents.\n' +
  '- Mensualité et taux d’effort : dis toujours si l’assurance emprunteur est comprise. Soit tu écris explicitement ' +
  '« hors assurance emprunteur », soit tu l’inclus en affichant l’hypothèse retenue comme hypothèse (taux annuel en % ' +
  'du capital emprunté, à confirmer par l’offre d’assurance). La norme du Haut Conseil de stabilité financière (HCSF) ' +
  `plafonne le taux d’effort à ${TAUX_EFFORT_MAX_HCSF_PCT} % ASSURANCE COMPRISE et la durée à ${DUREE_MAX_HCSF_ANS} ans ` +
  '(27 ans au plus avec un différé d’amortissement de 2 ans) ; une comparaison à ce plafond avec un chiffre hors assurance doit le dire et ' +
  'préciser que le taux réel, assurance comprise, sera plus élevé.';
