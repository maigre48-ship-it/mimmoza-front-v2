// src/spaces/copilot/studio3d/etapeSuivante.ts
// =============================================================================
// UX-IMAGES-1 (03/12/2026) — défaut n° 5 : après une validation, aucune « étape suivante » n'était visible (il fallait
// la chercher dans la liste des 8 étapes). Principe : l'étape suivante est TOUJOURS visible — en tête de la carte
// « Votre parcours » du chat (avec son bouton), dans le récapitulatif de l'Espace 3D (texte seul : le panneau montre,
// il ne commande pas), et la validation qui vient d'aboutir est confirmée en clair.
// Module PUR (testé par node --test : etapeSuivante.test.ts).
// =============================================================================
import type { CleEtape, EtapeParcours, Parcours, StatutEtape } from '../../../lib/studio/parcours.ts';

export interface EtapeSuivante { cle: CleEtape; numero: number; titre: string; texte: string; etape: EtapeParcours }

/** Étape à faire ensuite (la courante du parcours), ou null quand tout est fait. */
export function etapeSuivante(p: Parcours): EtapeSuivante | null {
  const e = p.courante ? p.etapes.find((x) => x.cle === p.courante) ?? null : null;
  if (!e) return null;
  return { cle: e.cle, numero: e.numero, titre: e.titre, etape: e, texte: `Étape suivante : ${String(e.numero)}. ${e.titre}` };
}

/** Statuts par étape (mémorisés d'un rendu à l'autre pour repérer ce qui vient d'être validé). */
export type StatutsEtapes = Readonly<Partial<Record<CleEtape, StatutEtape>>>;
export function statutsDe(p: Parcours): StatutsEtapes {
  return Object.fromEntries(p.etapes.map((e) => [e.cle, e.statut]));
}

/** Étapes passées à « fait » depuis `avant` (null : premier affichage → rien d'annoncé). */
export function etapesToutJusteFaites(avant: StatutsEtapes | null, p: Parcours): EtapeParcours[] {
  if (!avant) return [];
  return p.etapes.filter((e) => e.statut === 'fait' && avant[e.cle] !== undefined && avant[e.cle] !== 'fait');
}

/** Phrase de confirmation d'une validation, suivie de l'étape suivante. */
export function phraseValidation(faites: readonly EtapeParcours[], p: Parcours): string | null {
  if (!faites.length) return null;
  const d = faites[faites.length - 1]!;
  const suite = etapeSuivante(p);
  return `Étape ${String(d.numero)} « ${d.titre} » validée.${suite ? ` ${suite.texte}.` : ' Toutes les étapes sont faites.'}`;
}
