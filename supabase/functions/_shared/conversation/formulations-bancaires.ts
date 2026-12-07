// supabase/functions/_shared/conversation/formulations-bancaires.ts
// =============================================================
// CHAT-QUALITE-1 — Formulations à proscrire dans un document destiné à une banque (constat de production du 04/12).
//
// Constat : un « dossier banque » rédigé dans le chat écrivait « soit des revenus complémentaires non déclarés
// (loyers, dividendes) ». Pour une banque, « revenus non déclarés » évoque des revenus dissimulés. La formulation
// neutre est « revenus non mentionnés ici » : des revenus que le dossier ne présente pas encore, à justifier.
//
// Module PUR, partagé par le serveur (message enregistré) et le site (document affiché ou exporté). Il ne touche
// qu'à la locution « non déclaré(e)(s) » rattachée à des revenus ou ressources ; tout autre emploi est laissé
// tel quel (« aucun logement social déclaré », « type non déclaré »…).
// =============================================================

/** Revenus, ressources, loyers, dividendes… suivis (dans la même phrase, à courte distance) de « non déclaré(e)(s) ». */
const RE_REVENUS_NON_DECLARES =
  /\b((?:revenus?|ressources?|loyers?|dividendes?|salaires?|rentes?|gains?|primes?|pensions?)\b[^.!?\n]{0,60}?)\bnon[\s -]+d[ée]clar[ée](e?s?)\b/gi;

/** Vrai si le texte contient une formulation « revenus non déclarés » (ou une variante proche). */
export function contientRevenusNonDeclares(texte: string): boolean {
  RE_REVENUS_NON_DECLARES.lastIndex = 0;
  const ok = RE_REVENUS_NON_DECLARES.test(texte);
  RE_REVENUS_NON_DECLARES.lastIndex = 0;
  return ok;
}

/**
 * Remplace « revenus … non déclarés » par « revenus … non mentionnés ici » (accord conservé). Rien d'autre n'est
 * modifié ; un texte sans cette locution est rendu à l'identique.
 */
export function neutraliserFormulationsBancaires(texte: string): string {
  if (!texte) return texte;
  return texte.replace(RE_REVENUS_NON_DECLARES, (_m, avant: string, accord: string) => {
    const e = /e/i.test(accord) ? 'e' : '';
    const s = /s/i.test(accord) ? 's' : '';
    return `${avant}non mentionné${e}${s} ici`;
  });
}
