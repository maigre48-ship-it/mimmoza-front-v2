// src/spaces/copilot/rendu/hypothesesBilanLisibles.ts
// =============================================================
// Décision n° 18, partie 2 (validée par Albé le 14/12) — les 7 textes de jargon de la liste « Hypothèses et périmètre
// du calcul » du bilan du chat EXISTANT (SOURCES-BILAN-1 § 5, lignes 1 à 5 et 7 ; la ligne 8, légende de « [H] »,
// devient sans objet avec la décision n° 17 : la marque est écrite « hypothèse » en toutes lettres).
//
// Reformulés À L'AFFICHAGE (carte et export de la réponse), pas à la source : programme.ts écrit ces textes et le
// dossier banque, la page Bilan et des tests les lisent tels quels. Fonction PURE : aucun chiffre changé, seulement
// les libellés (noms de fichiers, « cahier BILAN-2 », « moteur ») et l'espace des milliers.
// =============================================================
import { hypotheseEnToutesLettres } from '../utils/hypotheseLisible.ts';

/** Espace des milliers d'un entier de 4 chiffres et plus suivi d'une unité (m², €) : « 1200 m² » → « 1 200 m² ». */
const milliers = (t: string) => t.replace(/(?<![\d.,\-–])\d{4,}(?=\s?(?:m²|€))/g, (n) => n.replace(/\B(?=(\d{3})+(?!\d))/g, ' '));

/** Une ligne de la liste « Hypothèses et périmètre du calcul », lisible par le client. */
export function hypotheseBilanLisible(texte: string): string {
  let s = texte;
  // 1. Ratio SHAB / SDP : « 0,85 × » ; renvois internes (cahier, intégration, fichier, décision D1).
  s = s.replace(/ : (\d+,\d+) × — /, ' : $1 — ');
  s = s.replace(/ ; même valeur dans le front depuis l’intégration \d+ \([^)]*\)/, '');
  s = s.replace(/\(cahier BILAN-\d+, dire d’expert\)/, '(dire d’expert)');
  // 2. Surface moyenne : nom de fichier et constante.
  s = s.replace(/\[H\] src\/[\w/.-]+\.tsx? [A-Z][A-Z0-9_]+ \(arrondi à l’inférieur\)/, '[H] valeur par défaut du bilan Mimmoza (arrondie à l’entier inférieur)');
  // 3. Base du prix de vente : « (cahier BILAN-2) ».
  s = s.replace(/ \(cahier BILAN-\d+\)/g, '');
  // 4. Coût des travaux par défaut : fichier et consigne interne.
  s = s.replace(/\[H\] défaut du moteur \([\w/.-]+\.tsx?\) — demander le coût ou le barème/, '[H] valeur par défaut du bilan Mimmoza — à remplacer par votre coût de construction');
  // 7. Financement : « au taux du moteur ».
  s = s.replace(/au taux du moteur\b/, 'au taux par défaut du bilan Mimmoza');
  // 5. Espace des milliers (surfaces et montants).
  s = milliers(s);
  // Décision n° 17 : « [H] » → « hypothèse » en toutes lettres.
  return hypotheseEnToutesLettres(s);
}
