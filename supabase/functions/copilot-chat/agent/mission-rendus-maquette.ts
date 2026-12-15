// supabase/functions/copilot-chat/agent/mission-rendus-maquette.ts
// =============================================================================
// MISSION-IMAGES-1 (15/12/2026) — M14 (images) et M15 (film) EXÉCUTABLES EN MISSION à partir de la maquette 3D proposée par
// M07 (« Mimmoza dessine », COPILOT_M07_MAQUETTE), sans service moteur, sans Atelier 3D, sans tâche de fond.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_RENDUS_MAQUETTE=actif (ÉTEINT par défaut), INERTE sans M07 « maquette proposée »
// (COPILOT_M07_MAQUETTE + COPILOT_MAQUETTE_3D). Éteint : `avecMissionImages` / `avecMissionFilm` gardent leur chemin d'avant
// (tâche de fond + M07 par le moteur + version de l'Atelier : « impossibles ici »).
//
// Allumé (voie b, docs/mon-petit-promoteur/MISSION-IMAGES-1.md) :
//   · M14 / M15 vendables dès que le serveur sait SIGNER un bon (secret RENDU_DEVIS_SECRET ≥ 16 caractères) ; sinon
//     « impossibles ici » avec la raison ; M14 : vues choisies au devis (comme avant) ; M15 : ni scénario ni version de
//     l'Atelier (le film est celui de la maquette, même options que « Images & film pro ») ;
//   · exécution : M07 LIVRÉ (maquette proposée) exigé — sinon panne motivée, rien de montré → remboursé ; l'exécutant remet
//     un BON signé (_shared/rendu/bonMission.ts : compte, mission, module, vues, forfait figé au devis) et lève
//     `ReglementALaLivraison` : la mission ne débite RIEN pour ce module (ligne rendue à la clôture) ;
//   · la carte « Ouvrir la maquette 3D » de M07 porte les bons (`rendus`) : le site ouvre la maquette sur « Images & film
//     pro » avec la commande PRÉ-REMPLIE ; commande-image-v1 en fait UNE commande (rendu_commandes, PC d'Albé) au prix
//     min(forfait, catalogue), débitée À LA LIVRAISON, remboursée si rien n'est livré (7 jours au plus).
// =============================================================================

import { CODE_M14 } from '../../_shared/billing/grille-images.ts';
import { CODE_M15 } from '../../_shared/billing/grille-film.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { Bloc } from '../../_shared/conversation/blocs.ts';
import { PanneModule, ReglementALaLivraison, type ContexteExecution, type Executeur, type Executeurs } from '../../_shared/mission-carte/execution.ts';
import {
  INTERRUPTEUR_MISSION_RENDUS_MAQUETTE, SECRET_BON, SECRET_BON_MIN, contenuBon, nouveauBon, rendusMaquetteActifs, signerBon, type ModuleBon,
} from '../../_shared/rendu/bonMission.ts';
import { carteMaquetteDuRapport, m07MaquetteActive, type CarteMaquette3DMission } from './mission-m07-maquette.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';

export { INTERRUPTEUR_MISSION_RENDUS_MAQUETTE };

const lireEnv = (k: string): string | undefined => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined);

/** Allumé seulement avec M07 « maquette proposée » (sinon aucune maquette à rendre : chemin d'avant). */
export function rendusMaquetteMission(lire: (k: string) => string | undefined = lireEnv): boolean {
  return rendusMaquetteActifs(lire) && m07MaquetteActive(lire);
}

/** Raison pour laquelle M14 / M15 « depuis la maquette » ne peuvent PAS être vendus ici (null : ils le peuvent). */
export function raisonRendusMaquetteImpossible(lire: (k: string) => string | undefined = lireEnv): string | null {
  return (lire(SECRET_BON) ?? '').length < SECRET_BON_MIN ? 'commande des rendus depuis la maquette 3D non configurée sur ce serveur' : null;
}

/** Bon montré sur la carte de la maquette (site : carteMaquette3D.ts). */
export interface BonRenduCarte {
  readonly module: ModuleBon;
  readonly bon: string;
  readonly libelle: string;
  readonly vues: readonly string[];
  readonly jetons: number;
  readonly expire_le: string;
}

export const RAISON_REGLE_A_LA_LIVRAISON = 'Réglé hors de la mission, à la livraison des rendus lancés depuis la maquette 3D (aucun débit dans la mission)';

/** Libellé du bon (pur). */
export function libelleBon(module: ModuleBon, nVues: number): string {
  return module === 'M14' ? `${nVues} image${nVues > 1 ? 's' : ''} de la mission` : 'Film 60 s de la mission';
}

/**
 * Exécutant de M14 / M15 « depuis la maquette ». `maintenant` et `secret` injectés (tests). Lève TOUJOURS :
 * PanneModule (M07 non livré, vues illisibles, secret absent) ou ReglementALaLivraison (bon remis).
 */
export function executeurRenduMaquette(module: ModuleBon, a: {
  readonly userId: string | null; readonly missionId: string; readonly conversationId?: string | null;
  readonly secret: string | undefined; readonly maintenant?: () => number;
}): Executeur {
  return async (c: ContexteExecution) => {
    const carte = carteMaquetteDuRapport({ M07: c.livres.get('M07')?.donnees ?? {} });
    if (!carte) throw new PanneModule('maquette 3D (M07) non livrée : rien à rendre');
    if (!a.userId) throw new PanneModule('compte non vérifié : bon de rendu non émis');
    if (!a.secret || a.secret.length < SECRET_BON_MIN) throw new PanneModule('commande des rendus depuis la maquette 3D non configurée sur ce serveur');
    let vues: string[] = [];
    if (module === 'M14') {
      const im = c.prealable?.images as { vues?: unknown } | undefined;
      vues = Array.isArray(im?.vues) ? im.vues.filter((v): v is string => typeof v === 'string') : [];
      if (!vues.length || vues.length !== c.ligne.quantite) throw new PanneModule('vues du devis illisibles : bon de rendu non émis');
    }
    const bon = nouveauBon({ userId: a.userId, missionId: a.missionId, module, vues, jetons: c.ligne.prix_jetons, conversationId: a.conversationId ?? null, maintenant: (a.maintenant ?? Date.now)() });
    const jeton = await signerBon(bon, a.secret);
    const libelle = libelleBon(module, vues.length);
    const markdown = [
      `### ${module === 'M14' ? 'Images du projet' : 'Film du projet'} — à lancer depuis la maquette 3D`,
      `Commandé dans cette mission : **${libelle}**, au prix figé du devis (${c.ligne.prix_jetons} jetons au plus).`,
      `Cliquez sur **« Ouvrir la maquette 3D »** puis **« Images & film pro »** : la commande est déjà remplie ; la maquette est envoyée à la machine de rendu de Mimmoza.`,
      '**Rien n’est débité dans la mission** pour ce module : les jetons sont réservés quand vous lancez le rendu, et débités seulement à la livraison '
        + (module === 'M14' ? '(vues livrées en 4K)' : '(film final)') + ' ; rien de livré sous 7 jours : tout vous est rendu. Bon valable 30 jours.',
    ].join('\n');
    const blocs: Bloc[] = [{ type: 'texte', markdown, resume: `${libelle} : à lancer depuis la maquette 3D, débité à la livraison seulement.`.slice(0, 280) }];
    const donnees: BonRenduCarte = { module, bon: jeton, libelle, vues, jetons: c.ligne.prix_jetons, expire_le: new Date(bon.exp).toISOString() };
    throw new ReglementALaLivraison({ raison: RAISON_REGLE_A_LA_LIVRAISON, blocs, donnees: { rendu_maquette: donnees } });
  };
}

/** Exécutants M14 / M15 d'une mission (missionId du configurateur). */
export function executeursRendusMaquette(codes: { images: boolean; film: boolean }, a: Omit<Parameters<typeof executeurRenduMaquette>[1], 'missionId'> & { readonly missionId: string }): Executeurs {
  return {
    ...(codes.images ? { [CODE_M14]: executeurRenduMaquette('M14', a) } : {}),
    ...(codes.film ? { [CODE_M15]: executeurRenduMaquette('M15', a) } : {}),
  };
}

/** Bons du rapport (lecture sans confiance). */
export function bonsDuRapport(aLaLivraison: Readonly<Partial<Record<CodeModule, Readonly<Record<string, unknown>>>>> | undefined): BonRenduCarte[] {
  const out: BonRenduCarte[] = [];
  for (const code of [CODE_M14, CODE_M15] as const) {
    const r = aLaLivraison?.[code]?.['rendu_maquette'] as Partial<BonRenduCarte> | undefined;
    if (!r || r.module !== code || typeof r.bon !== 'string' || !contenuBon(r.bon)) continue;
    out.push(r as BonRenduCarte);
  }
  return out;
}

/** Carte de M07 avec ses bons (null : pas de carte ; aucun bon : carte d'avant, même objet). */
export function carteAvecBons(carte: CarteMaquette3DMission | null, bons: readonly BonRenduCarte[]): (CarteMaquette3DMission & { rendus?: readonly BonRenduCarte[]; panneau?: 'pro' }) | null {
  if (!carte || !bons.length) return carte;
  return { ...carte, panneau: 'pro', rendus: bons };
}

/**
 * Branche l'exécutant « bon » de M14 ou de M15 sur le mode réel (exécution, et reprise d'une mission en attente). Utilisé
 * par `avecMissionImages` / `avecMissionFilm` SEULEMENT quand `rendusMaquetteMission(lire)` ; sinon jamais appelé.
 */
export function avecExecuteurRendu(reel: NonNullable<DependancesMissionCarte['reel']>, module: ModuleBon, lire: (k: string) => string | undefined): NonNullable<DependancesMissionCarte['reel']> {
  const codes = { images: module === 'M14', film: module === 'M15' };
  const base = { userId: reel.userId, secret: lire(SECRET_BON) };
  const executeurs = reel.executeurs;
  const rattacher = reel.rattacher;
  return {
    ...reel,
    executeurs: (v) => ({ ...executeurs(v), ...executeursRendusMaquette(codes, { ...base, missionId: v.missionId }) }),
    ...(rattacher ? {
      rattacher: async (filtre?: { champ?: string; cle?: string }) => {
        const r = await rattacher(filtre);
        const cle = r && typeof r.reprise['cle_mission'] === 'string' ? r.reprise['cle_mission'] as string : null;
        return r && cle ? { ...r, executeurs: { ...r.executeurs, ...executeursRendusMaquette(codes, { ...base, missionId: cle }) } } : r;
      },
    } : {}),
  };
}

/** Phrase ajoutée au message de l'outil quand des bons ont été remis ('' sinon : message d'avant, à l'identique). */
export function noteRendusMaquette(aLaLivraison: Parameters<typeof bonsDuRapport>[0]): string {
  const bons = bonsDuRapport(aLaLivraison);
  if (!bons.length) return '';
  return ` ${bons.map((b) => `${b.module} (${b.libelle})`).join(' et ')} : NON débité(s) dans la mission (ligne rendue) — à lancer par l’utilisateur depuis la maquette 3D ` +
    '(bouton « Ouvrir la maquette 3D », panneau « Images & film pro », commande déjà remplie), débité(s) seulement à la livraison des rendus. ' +
    'Ne dis pas que ces modules ont échoué ; n’invente aucune image ni aucun film.';
}
