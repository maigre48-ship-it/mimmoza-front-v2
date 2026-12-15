// supabase/functions/copilot-chat/agent/mission-images.ts
// =============================================================================
// IMAGES-MISSION-1 — ouverture de M14 « Perspective photoréaliste » dans la mission à la carte (modèle : mission-film.ts,
// non modifié).
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_IMAGES=actif (ÉTEINT par défaut). Éteint, `avecMissionImages` rend les dépendances TELLES
// QUELLES (même objet) : M14 reste « bientôt », catalogue, devis, goldens et missions identiques (eteint-avant.json).
//
// Allumé :
//   · une sélection qui contient M14 (sans M15 film ouvert) est chiffrée dans la grille candidate 2026-12-g
//     (_shared/billing/grille-images.ts : M07 et M14 disponibles, PRIX INCHANGÉS : 149 € HT la vue, 590 € les 5) ;
//   · VUES CHOISIES AU DEVIS parmi le catalogue des vues (VIS-03/VIS-04 : vues disponibles et « sous condition ») ; le
//     choix (1 à 6 vues) est OBLIGATOIRE et fixe la quantité de M14 ; une vue non proposée est refusée AVANT toute
//     réservation ;
//   · M14 n'est vendu que si le serveur peut le faire : sinon « impossible ici » AVEC la raison (jamais vendu pour rien)
//     — tâche de fond + secret de la route, M07 ouvert et exécutable (l'image est le rendu de la maquette) ;
//   · préalable de M14 : vues du devis lisibles et en nombre égal à la quantité facturée (`prealableImages`) ;
//   · exécution : `_shared/mission-file/imagesMission.ts` (dépôt serveur dans studio_jobs, 7 jours au plus, débit PAR VUE
//     livrée en définition finale, l'aperçu ne compte jamais, remboursement motivé de chaque vue non livrée).
// =============================================================================

import { CODE_M14 } from '../../_shared/billing/grille-images.ts';
import { missionM07Active } from '../../_shared/config/interrupteurs-figes.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { VueImageDevis } from '../../_shared/conversation/blocs.ts';
import type { ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import type { Prealable } from '../../_shared/mission-carte/execution.ts';
import type { VersionAtelier } from '../../_shared/mission-file/versionsAtelier.ts';
import { VERSION_N_M07 } from '../../_shared/mission-file/versionM07.ts';
import { missionAsyncActive } from '../../_shared/mission-file/fond.ts';
import { VUES_MISSION_MAX, missionImagesActive, prealableImages, saisieDesVues, vuesChoisiesNettes } from '../../_shared/mission-file/imagesMission.ts';
import { catalogueVues, vueCochable } from '../../../../src/lib/studio/catalogueVues.ts';
import { raisonM07Impossible } from './mission-m07.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';
// MISSION-IMAGES-1 : M14 depuis la maquette proposée par M07 (interrupteur COPILOT_MISSION_RENDUS_MAQUETTE, éteint).
import { avecExecuteurRendu, raisonRendusMaquetteImpossible, rendusMaquetteMission } from './mission-rendus-maquette.ts';

export { INTERRUPTEUR_MISSION_IMAGES, missionImagesActive } from '../../_shared/mission-file/imagesMission.ts';

const SECRET_FOND = 'COPILOT_MISSION_FOND_SECRET';
const SECRET_FOND_MIN = 32;

/** Vues proposées au devis : le catalogue des vues, sauf celles « bientôt » (jamais produites aujourd'hui). Pur. */
export function vuesProposeesImages(): VueImageDevis[] {
  return catalogueVues().filter(vueCochable).map((v) => ({ id: v.id, libelle: v.libelle, ...(v.condition ? { condition: v.condition } : {}) }));
}
/**
 * Vue cochée par défaut : la 3/4 gauche SEULE (la vue par défaut d'une image du Studio). Une seule : le prix est par vue.
 * DÉCISION ALBÉ 11/12 (D-IM-4) : 3/4 gauche nommée explicitement (plus de dépendance à l'ordre du catalogue) ; si elle
 * n'est pas proposée, la première vue proposée.
 */
export const VUE_IMAGES_PAR_DEFAUT = 'trois_quarts_gauche';
export function vuesDefautImages(proposees: readonly VueImageDevis[] = vuesProposeesImages()): string[] {
  if (proposees.some((v) => v.id === VUE_IMAGES_PAR_DEFAUT)) return [VUE_IMAGES_PAR_DEFAUT];
  return proposees.length ? [proposees[0].id] : [];
}

/** Raison pour laquelle M14 ne peut PAS être vendu ici (null : il le peut). Texte destiné à l'utilisateur (aucun secret nommé). */
export function raisonImagesImpossible(lire: (k: string) => string | undefined, o: { readonly fond?: boolean } = {}): string | null {
  if (!missionAsyncActive(lire) || o.fond === false) return 'exécution en tâche de fond non ouverte sur ce serveur';
  if ((lire(SECRET_FOND) ?? '').trim().length < SECRET_FOND_MIN) return 'reprise planifiée des missions non configurée sur ce serveur';
  if (!missionM07Active(lire)) return 'maquette 3D (M07), que les images rendent, pas encore ouverte sur ce serveur';
  const m07 = raisonM07Impossible(lire, o.fond === undefined ? {} : { fond: o.fond });
  if (m07) return `maquette 3D (M07) impossible ici : ${m07}`;
  return null;
}

/** Préalables ajoutés par l'interrupteur (route planifiée et chat) ; {} éteint. */
export function prealablesImages(lire: (k: string) => string | undefined): Partial<Record<CodeModule, Prealable>> {
  return missionImagesActive(lire) ? { [CODE_M14]: prealableImages } : {};
}

/**
 * Vues choisies dans la validation, relues parmi celles que le serveur propose (jamais prises du navigateur sans contrôle) :
 * 1 à 6, sans doublon, toutes proposées. Rend la saisie `images_vues` de la mission.
 */
export function choixVuesImages(
  proposees: readonly VueImageDevis[], v: Pick<ValidationMission, 'vuesImages'>,
  // DÉCISION ALBÉ 11/12 (D-FPA-3) : version de l'Atelier choisie au devis (la même que celle du film), posée dans la saisie.
  version?: { readonly conceptionId: string; readonly n: number } | typeof VERSION_N_M07 | null,
): { ok: true; vues: string[]; saisie: Record<string, unknown> } | { ok: false; raison: string } {
  if (!v.vuesImages?.length) return { ok: false, raison: 'Les images (M14) demandent de choisir leurs vues dans le configurateur avant de valider.' };
  if (v.vuesImages.length > VUES_MISSION_MAX) return { ok: false, raison: `${VUES_MISSION_MAX} vues au plus par mission.` };
  const ids = proposees.map((p) => p.id);
  const refusees = v.vuesImages.filter((x) => !ids.includes(x));
  if (refusees.length) return { ok: false, raison: `Vue non proposée : ${refusees.join(', ')}. Choisissez parmi les vues du catalogue affichées dans le configurateur.` };
  const n = vuesChoisiesNettes(v.vuesImages);
  if (!n.ok) return { ok: false, raison: `Vues refusées : ${n.raison}.` };
  // PARCOURS-INTEGRATION-6 : « Maquette produite par M07 (à venir) » → `version_n: 'm07'` (même choix que le film).
  if (version === VERSION_N_M07) return { ok: true, vues: n.vues, saisie: saisieDesVues(n.vues, null, VERSION_N_M07) };
  return { ok: true, vues: n.vues, saisie: version ? saisieDesVues(n.vues, version.conceptionId, version.n) : saisieDesVues(n.vues) };
}

/**
 * Ajoute l'ouverture de M14 aux dépendances réelles de l'outil `mission_carte` (après `avecMissionFilm`). Éteint, ou sans
 * mode réel : MÊME objet rendu.
 */
export function avecMissionImages(
  deps: DependancesMissionCarte, lire: (k: string) => string | undefined,
  o: { readonly versions?: () => Promise<readonly VersionAtelier[]> } = {},
): DependancesMissionCarte {
  const reel = deps.reel;
  if (!reel || !missionImagesActive(lire)) return deps;
  const prealables = reel.prealables;
  const vues = vuesProposeesImages();
  // MISSION-IMAGES-1 (COPILOT_MISSION_RENDUS_MAQUETTE + M07 maquette proposée ; éteint : ligne sans effet) : M14 rendu depuis
  // la maquette de M07 — ni tâche de fond, ni moteur, ni version de l'Atelier ; vues choisies au devis comme avant.
  if (rendusMaquetteMission(lire)) {
    return {
      ...deps,
      reel: {
        ...avecExecuteurRendu(reel, 'M14', lire),
        images: { raisonImpossible: raisonRendusMaquetteImpossible(lire), vues, vuesDefaut: vuesDefautImages(vues), depuisMaquette: true },
        prealables: (v) => ({ ...(prealables ? prealables(v) : {}), [CODE_M14]: prealableImages }),
      },
    };
  }
  return {
    ...deps,
    reel: {
      ...reel,
      images: {
        raisonImpossible: raisonImagesImpossible(lire, { fond: !!reel.fond }), vues, vuesDefaut: vuesDefautImages(vues),
        // PARCOURS-INTEGRATION-5B (D-PI5-2, D-FPA-3) : versions de l'Atelier 3D branchées AUSSI par les images (derrière
        // COPILOT_MISSION_IMAGES), pour que M14 seul (film éteint) propose le choix de version. Sans source : bloc d'avant.
        ...(o.versions ? { versions: o.versions } : {}),
      },
      prealables: (v) => ({ ...(prealables ? prealables(v) : {}), [CODE_M14]: prealableImages }),
    },
  };
}
