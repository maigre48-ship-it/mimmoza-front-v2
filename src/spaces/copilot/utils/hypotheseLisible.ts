// src/spaces/copilot/utils/hypotheseLisible.ts
// =============================================================
// Décision n° 17 (validée par Albé le 14/12) — « hypothèse » en toutes lettres au lieu de « [H] » dans les textes du
// chat montrés au client (fil, blocs de mission, annexe, PDF de réponse et de conversation).
//
// « [H] » reste le MARQUEUR INTERNE des sorties du serveur : le moteur de bilan, les sources des hypothèses
// (_shared/finance/bilan/programme.ts, _shared/texte/client.ts : MARQUE_H, sourceClient…), le pont de mission et de
// nombreux tests le lisent ou le cherchent. Il n'est donc PAS retiré à la source ; il est réécrit ici, au moment de
// l'affichage, par une fonction PURE (aucun chiffre, aucune règle changés : seulement la marque).
// =============================================================

/** Marque interne d'une hypothèse par défaut de Mimmoza (identique à MARQUE_H de _shared/texte/client.ts). */
const H = String.raw`\\?\[H\\?\]`;

/** Réécrit les marques « [H] » d'un texte Markdown en « hypothèse » en toutes lettres. Sans « [H] » : texte inchangé. */
export function hypotheseEnToutesLettres(texte: string): string {
  if (!texte || !/\[H\\?\]/.test(texte)) return texte;
  let s = texte;
  // Légende du moteur : « [H] = hypothèse par défaut de Mimmoza (…) » → « Hypothèse = valeur par défaut de Mimmoza (…) ».
  s = s.replace(new RegExp(`${H}\\s*=\\s*hypothèse par défaut`, 'g'), 'Hypothèse = valeur par défaut');
  s = s.replace(new RegExp(`«\\s*${H}\\s*»`, 'g'), '« hypothèse »');
  // « Les hypothèses marquées [H] sont… » → « Les hypothèses par défaut sont… ».
  s = s.replace(new RegExp(`(hypoth[eè]ses?) marqu[ée]es? ${H}`, 'gi'), '$1 par défaut');
  // « (hypothèse [H]) », « hypothèses par défaut [H] », « comme hypothèse [H] » : le mot y est déjà.
  s = s.replace(new RegExp(`(hypoth[eè]ses?(?: par défaut)?)\\s*${H}`, 'gi'), '$1');
  // FONCIER-RENVOIS-1 : réponses enregistrées avant le 14/12 — « défaut de la page Bilan » → « défaut du moteur de bilan ».
  s = s.replace(/défaut de la page Bilan(?: promoteur)?/g, 'défaut du moteur de bilan');
  s = s.replace(/modifiable dans la page Bilan promoteur/g, 'donnez votre marge cible dans le chat pour la changer');
  // « ([H]) » → « (hypothèse) » ; « ([H] défaut du moteur de bilan) » → « (hypothèse : défaut du moteur de bilan) ».
  s = s.replace(new RegExp(`\\(\\s*${H}\\s*\\)`, 'g'), '(hypothèse)');
  s = s.replace(new RegExp(`\\(\\s*${H}\\s+`, 'g'), '(hypothèse : ');
  // En tête de ligne ou d'élément de liste, devant un intitulé court suivi de « : » :
  // « [H] Financement : aucun apport saisi… » → « Financement (hypothèse) : aucun apport saisi… ».
  s = s.replace(new RegExp(`(^|\\n|[-*•]\\s+)${H}\\s+([^:\\n|\\d]{2,40}?) : `, 'g'), '$1$2 (hypothèse) : ');
  // En tête de ligne, d'élément de liste ou de cellule : « [H] valeur par défaut… » → « Hypothèse : valeur par défaut… ».
  s = s.replace(new RegExp(`(^|\\n|\\|\\s*|[-*•]\\s+|>\\s*)${H}\\s+(?=[^\\s(|])`, 'g'), '$1Hypothèse : ');
  // Après « ; », « : », « — » : « hypothèse : … » en minuscule.
  s = s.replace(new RegExp(`([;:—–]\\s+)${H}\\s+(?=[^\\s(|])`, 'g'), '$1hypothèse : ');
  // Ailleurs (après une valeur) : « 4 % par an [H] » → « 4 % par an (hypothèse) ».
  s = s.replace(new RegExp(`\\s*${H}`, 'g'), ' (hypothèse)');
  return s;
}
