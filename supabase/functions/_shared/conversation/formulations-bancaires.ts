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

/**
 * Revenus, ressources, loyers, dividendes… suivis (dans la même phrase, à courte distance) de « non déclaré(e)(s) ».
 * FIABILITE-CORR-1 (défaut 6, cas FIA-D08) : AVANT, le `\b` final suivait « é » sans le drapeau `u` ; « é » n'étant pas
 * un caractère de mot pour `\b`, « un revenu locatif non déclaré au fisc » (masculin singulier, suivi d'une espace ou
 * de la fin) n'était ni détecté ni neutralisé. Les bornes sont désormais des lookarounds Unicode (`\p{L}`), drapeau `u` :
 * genre, nombre, majuscules (« NON DÉCLARÉS »), sans accent (« non declares »), trait d'union ou trait d'union insécable,
 * espaces insécables, apostrophes droites ou typographiques (« revenus d’activité non déclarés »).
 */
const HORS_MOT = '(?<![\\p{L}\\p{N}_])';
const FIN_MOT = '(?![\\p{L}\\p{N}_])';
const NOMS_REVENUS = '(?:revenus?|ressources?|loyers?|dividendes?|salaires?|rentes?|gains?|primes?|pensions?|recettes?'
  + '|b[ée]n[ée]fices?|allocations?|indemnit[ée]s?|honoraires?|plus[-\\u2010\\u2011\\s]values?)';
const RE_REVENUS_NON_DECLARES = new RegExp(
  `${HORS_MOT}(${NOMS_REVENUS}${FIN_MOT}[^.!?\\n]{0,60}?)${HORS_MOT}(non)[\\s\\u00a0\\u202f\\-\\u2010\\u2011]+d[ée]clar[ée](e?s?)${FIN_MOT}`,
  'giu',
);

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
  return texte.replace(RE_REVENUS_NON_DECLARES, (_m, avant: string, non: string, accord: string) => {
    const e = /e/i.test(accord) ? 'e' : '';
    const s = /s/i.test(accord) ? 's' : '';
    const neutre = `non mentionné${e}${s} ici`;
    // Casse du « non » d'origine conservée : « NON DÉCLARÉS » → « NON MENTIONNÉS ICI », « Non déclaré » → « Non mentionné ici ».
    if (non === non.toUpperCase() && /^[A-Z]{3}$/.test(non) && accord === accord.toUpperCase()) return `${avant}${neutre.toUpperCase()}`;
    return `${avant}${non[0] === 'N' ? `N${neutre.slice(1)}` : neutre}`;
  });
}
