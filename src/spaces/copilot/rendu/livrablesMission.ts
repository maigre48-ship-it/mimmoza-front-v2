// src/spaces/copilot/rendu/livrablesMission.ts
// BANQUE-DECLENCHEMENT-1 (phase 2) — essai réel du 09/12 : un clic sur la carte « Identification foncière et cadastre »
// d'une mission à la carte affichait « … ne peut pas être ouvert ici : l'espace de travail n'est pas disponible sur
// cette page ». Cause : les livrables d'une mission à la carte (identifiant `<mission>-<module>`, ou
// `document-navigateur:<type>:<mission>` pour M17 / M18) ne sont pas des fichiers ni des livrables de projet : leur
// résultat est DÉJÀ affiché dans la réponse (blocs de la mission), et les documents se génèrent dans le navigateur par
// les boutons sous la réponse. Sur /mimmozia, aucun espace de travail n'écoute l'événement, et sans projet l'action
// « ouvrir_livrable » n'est pas envoyable : la grille tombait sur la phrase d'erreur. Module pur.

/** Préfixe des documents du navigateur (= PREFIXE_DOCUMENT_NAVIGATEUR_MISSION de _shared/mission-carte/recapitulatif.ts). */
export const PREFIXE_DOCUMENT_NAVIGATEUR = 'document-navigateur:';
// LIVRABLES-UX-2 : même forme que sectionsMission.ts (préfixe « mc- » OU UUID nu de agent_missions).
const RE_MODULE_MISSION = /^(?:mc-[0-9a-z-]+|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})-M\d{2}[ab]?$/i;

/** Livrable d'une mission à la carte (résultat déjà affiché, ou document généré dans le navigateur). */
export function estLivrableMission(id: string): boolean {
  return id.startsWith(PREFIXE_DOCUMENT_NAVIGATEUR) || RE_MODULE_MISSION.test(id);
}

/** Phrase affichée au clic quand l'espace de travail ne prend pas la carte (au lieu de « ne peut pas être ouvert ici »). */
export function noteLivrableMission(l: { id: string; titre: string }): string | null {
  if (l.id.startsWith(PREFIXE_DOCUMENT_NAVIGATEUR)) {
    return `« ${l.titre} » se télécharge en PDF ou en Word avec les boutons « Dossier banque » et « Brochure » sous la dernière réponse.`;
  }
  if (RE_MODULE_MISSION.test(l.id)) return `« ${l.titre} » est affiché plus haut dans cette réponse, avec les autres résultats de la mission.`;
  return null;
}
