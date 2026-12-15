// src/spaces/copilot/rendu/sectionsMission.ts
// =============================================================================
// LIVRABLES-UX-1 (15/12/2026) — constat d'Albé en production (mission à la carte Ascain AI0001 + AI0002) : « quand je
// clique ça ne s'ouvre pas. J'ai plusieurs boutons mais ils sont inutiles ». Les 7 cartes « Livrables » d'une mission
// à la carte affichaient seulement « … est affiché plus haut dans cette réponse » ; « Détail » de l'avancement ne
// dépliait que « Livrable livré et vérifié. ».
// Désormais : chaque bloc du rapport porte un repère de section (titre du bloc) ; la carte d'un livrable (et « Voir le
// résultat » d'une étape terminée) fait défiler jusqu'à SA section dans la même réponse et la signale un instant ;
// la carte « Maquette 3D et volumétrie » ouvre la maquette (même geste que le bouton « Ouvrir la maquette 3D »).
// Module pur (sauf `allerALaSection`, qui touche au DOM et ne lève jamais).
// =============================================================================

import type { CarteMaquette3D } from '../studio3d/carteMaquette3D';

/** Attribut posé sur l'enveloppe de chaque bloc du rendu riche (titre du bloc, texte brut). */
export const ATTRIBUT_SECTION = 'data-mzr-section';
/** Classe ajoutée un instant à la section atteinte (repère visuel). */
export const CLASSE_SECTION_ATTEINTE = 'mzr-section--atteinte';

// LIVRABLES-UX-2 : l'identifiant de mission des blocs (`o.missionId` de _shared/mission-carte/recapitulatif.ts) vaut
// « mc-<uuid> » en production (relu en SELECT le 15/12 : mc-115bed65-…, mc-0bd8790c-…, mc-51775e2b-…), mais rien au
// contrat ne l'impose : un UUID nu (agent_missions.id) est accepté aussi, pour que les boutons ne dépendent plus d'un préfixe.
const RE_MODULE_MISSION = /^(?:mc-[0-9a-z-]+|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})-(M\d{2}[ab]?)$/i;

/** Code du module d'un livrable / d'une étape de mission à la carte (`mc-<uuid>-M07` ou `<uuid>-M07` → « M07 »), sinon null. */
export function codeModuleMission(id: string): string | null {
  const m = RE_MODULE_MISSION.exec(id);
  return m ? m[1].toUpperCase() : null;
}

/**
 * LIVRABLES-UX-2 — le livrable / l'étape a-t-il un résultat à montrer DANS la réponse ? Oui si son identifiant est celui
 * d'un module de mission, OU si une section de la même réponse porte son titre (repères lus au rendu : le geste ne
 * dépend plus de la forme de l'identifiant). `sections` absent : identifiant seul (comportement de LIVRABLES-UX-1).
 */
export function resultatDansLaReponse(id: string, titre: string, sections?: readonly string[]): boolean {
  if (codeModuleMission(id) !== null) return true;
  return !!sections?.length && indexSection(sections, titre) >= 0;
}

/** Module M07 (« Maquette 3D et volumétrie »), par l'identifiant ou par le titre. */
export function estModuleMaquette(id: string, titre: string): boolean {
  const code = codeModuleMission(id);
  return code ? code === 'M07' : cleLivrable(titre) === cleLivrable('Maquette 3D et volumétrie');
}

/** Titres des sections (repères) de tous les messages de blocs d'une réponse, dans l'ordre. */
export function titresSections(rendus: readonly { readonly blocs: readonly unknown[] }[]): string[] {
  return rendus.flatMap((m) => m.blocs.map(titreDeBloc)).filter(Boolean);
}

/** Normalisation de comparaison : minuscules, sans accents ni ponctuation, espaces simples. */
export function normaliser(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Titre d'un bloc pour le repère de section : `titre` du bloc, sinon premier intertitre Markdown d'un bloc texte
 * (« ### Identification foncière — 2 parcelles »), sinon chaîne vide (pas de repère).
 */
export function titreDeBloc(bloc: unknown): string {
  if (!bloc || typeof bloc !== 'object') return '';
  const b = bloc as Record<string, unknown>;
  if (typeof b.titre === 'string' && b.titre.trim()) return b.titre.trim().slice(0, 160);
  if (b.type === 'etude_marche') return 'Étude de marché';
  if (typeof b.markdown === 'string') {
    const m = /^\s*#{1,4}\s+(.+)$/m.exec(b.markdown);
    if (m) return m[1].replace(/[*_`]/g, '').trim().slice(0, 160);
  }
  return '';
}

/** Clé d'un titre de livrable : la partie avant « et … » (« Urbanisme et PLU » → « urbanisme »). */
export function cleLivrable(titre: string): string {
  const n = normaliser(titre.replace(/\(FICTIF\)/i, ''));
  const i = n.indexOf(' et ');
  return (i > 0 ? n.slice(0, i) : n).trim();
}

/** La section de titre `titreSection` est-elle celle du livrable `titreLivrable` ? (début du titre, sans accents) */
export function sectionDuLivrable(titreSection: string, titreLivrable: string): boolean {
  const cle = cleLivrable(titreLivrable);
  if (!cle) return false;
  const s = normaliser(titreSection);
  return s === cle || s.startsWith(`${cle} `);
}

/** Bloc « Maquette 3D et volumétrie » de M07 (le bouton d'ouverture se place juste dessous). */
export function estBlocMaquetteMission(bloc: unknown): boolean {
  return sectionDuLivrable(titreDeBloc(bloc), 'Maquette 3D et volumétrie');
}

/**
 * La carte de la maquette PROPOSÉE (M07) se place sous le bloc « Maquette 3D et volumétrie » quand la réponse le porte ;
 * null sinon (la carte reste alors sous la réponse, comme avant).
 */
export function carteMaquetteEnLigne(rendus: readonly { readonly blocs: readonly unknown[] }[], maquettes: readonly CarteMaquette3D[] | undefined): CarteMaquette3D | null {
  const carte = maquettes?.find((c) => !!c.proposition) ?? null;
  return carte && rendus.some((m) => m.blocs.some(estBlocMaquetteMission)) ? carte : null;
}

/** Index de la première section du livrable dans une liste de titres (dans l'ordre de la réponse), sinon -1. */
export function indexSection(titres: readonly string[], titreLivrable: string): number {
  return titres.findIndex((t) => sectionDuLivrable(t, titreLivrable));
}

interface ElementMinimal {
  closest?: (s: string) => ElementMinimal | null;
  querySelectorAll?: (s: string) => ArrayLike<ElementMinimal>;
  getAttribute?: (n: string) => string | null;
  scrollIntoView?: (o?: ScrollIntoViewOptions) => void;
  classList?: { add: (c: string) => void; remove: (c: string) => void };
  focus?: (o?: FocusOptions) => void;
}

/**
 * Fait défiler jusqu'à la section du livrable dans la MÊME réponse que l'élément cliqué (sinon dans la page) et la
 * signale 1,6 s. Rend true si la section a été trouvée. Ne lève jamais.
 */
export function allerALaSection(depuis: ElementMinimal | null, titreLivrable: string, racine: ElementMinimal | null = typeof document !== 'undefined' ? document as unknown as ElementMinimal : null): boolean {
  try {
    const message = depuis?.closest?.('.copilot-message') ?? depuis?.closest?.('.mzr') ?? null;
    const portee = message ?? racine;
    const sections = Array.from(portee?.querySelectorAll?.(`[${ATTRIBUT_SECTION}]`) ?? []);
    const i = indexSection(sections.map((s) => s.getAttribute?.(ATTRIBUT_SECTION) ?? ''), titreLivrable);
    if (i < 0) return false;
    const cible = sections[i];
    cible.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    cible.classList?.add(CLASSE_SECTION_ATTEINTE);
    cible.focus?.({ preventScroll: true });
    setTimeout(() => cible.classList?.remove(CLASSE_SECTION_ATTEINTE), 1600);
    return true;
  } catch {
    return false;
  }
}
