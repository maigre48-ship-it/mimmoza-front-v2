// supabase/functions/_shared/billing/grille-2026-12-b.ts
// =============================================================================
// MISSION-CARTE-3 — GRILLE CANDIDATE 2026-12-b (PROPOSÉE, NON ACTIVE, À DÉCIDER PAR ALBÉ).
// INTÉGRATION 14 : OUVERTE sur décision d'Albé du 07/12/2026 (M17 / M18 inclus, 0 €) — catalogue.ts porte désormais
// VERSION_GRILLE = '2026-12-b' ; la migration reste à appliquer par l'éditeur SQL (plan de mise en production 14).
// -----------------------------------------------------------------------------
// Ouvre M17 (dossier banque) et M18 (brochure) dans la mission à la carte. Rien n'est actif tant que :
//   1. la migration supabase/migrations_a_decider/20261207120000_mc3_grille_2026_12_b.sql n'est pas appliquée ;
//   2. catalogue.ts n'est pas modifié selon le correctif docs/mon-petit-promoteur/MISSION-CARTE-3-ouverture.patch
//      (VERSION_GRILLE → '2026-12-b', lignes M17 et M18 ci-dessous).
// Ce fichier ne fait que DÉCRIRE la grille candidate (procédure MC-0 : une grille publiée ne se modifie pas, une
// nouvelle grille = une nouvelle version dans une nouvelle migration). Il n'est importé par AUCUN code exécuté en
// production : seulement par les tests et par le générateur du bloc SQL.
//
// Changements par rapport à la grille active 2026-12-a (et RIEN d'autre : un test le vérifie) :
//   · M17 Dossier banque : « bientot » → « disponible » ; dépendances : M13b Trésorerie (bientôt) remplacé par
//     M13 Bilan promoteur (disponible), M13b devient « conseillé » ; prix : voir PRIX_PROPOSES ;
//   · M18 Brochure : « bientot » → « disponible » ; dépendances : M14 Perspective (vente fermée, IMAGES-4) n'est plus
//     exigée mais conseillée ; M06 Programme exigé (la brochure décrit le programme) ; prix : voir PRIX_PROPOSES ;
//   · M17 et M18 : exécutant « edge » (assemblage dans copilot-chat, agent/mission-carte-documents.ts ; M18 était
//     déclaré « moteur ») ;
//   · M14 reste « bientot » (verrou de vente des images IMAGES-4 inchangé) ; packs inchangés (Dossier banque et
//     Commercialisation restent « bientot » : ils contiennent des modules encore fermés).
// =============================================================================

import { ACTES_2026_12_C, MODULES_MISSION_2026_12_C, PACKS_MISSION_2026_12_C, type ActeEuros, type CodeModule, type DependanceModule, type GrilleMission, type ModuleMission, type PackMission } from './catalogue.ts';

export const VERSION_GRILLE_B = '2026-12-b';

// Grille 2026-12-c (11/12/2026) : le film et les packs qui le contiennent ont changé de prix dans catalogue.ts.
// La grille 2026-12-b, PUBLIÉE, ne bouge pas : ses anciens prix sont figés ici (même empreinte, même bloc SQL).
const PRIX_FIGES_B_ACTES: Readonly<Record<string, number>> = { film_60s: 1490, film_sup: 990, pack_lancement: 3290 };
const PRIX_FIGES_B_MODULES: Readonly<Record<string, number>> = { M15: 1490 };
const PRIX_FIGES_B_PACKS: Readonly<Record<string, number>> = { commercialisation: 3390 };
const figer = <T extends { code: string; prixHT: number }>(l: readonly T[], p: Readonly<Record<string, number>>): T[] =>
  l.map((x) => (p[x.code] != null ? { ...x, prixHT: p[x.code] } : x));
/**
 * Actes, modules et packs tels que publiés dans 2026-12-b (avant les changements de prix de 2026-12-c).
 * PARCOURS-INTEGRATION-7 : construits sur les COPIES FIGÉES du code de 2026-12-c (catalogue.ts) et non plus sur le
 * catalogue en mémoire, que l'administration modifie en place et qui devient 2026-12-h quand elle est activée. Contenu et
 * empreinte inchangés (grille-2026-12-b.test.ts).
 */
export const ACTES_B: readonly ActeEuros[] = figer(ACTES_2026_12_C, PRIX_FIGES_B_ACTES);
export const MODULES_BASE_B: readonly ModuleMission[] = figer(MODULES_MISSION_2026_12_C, PRIX_FIGES_B_MODULES);
export const PACKS_B: readonly PackMission[] = figer(PACKS_MISSION_2026_12_C, PRIX_FIGES_B_PACKS);

/**
 * Prix PROPOSÉS (HT, euros). Recommandation MISSION-CARTE-3 : « inclus » (0 €), parce que
 *   · le coût réel mesuré d'un module est nul en jetons de modèle (aucun appel au modèle, aucun outil externe : il
 *     assemble les résultats déjà livrés et payés par la mission) et de quelques millisecondes de calcul ;
 *   · le MÊME document est déjà téléchargeable gratuitement par les boutons « Dossier banque » et « Brochure » sous la
 *     réponse (aucun jeton débité, INTEGRATION-7) : le faire payer dans la mission serait faire payer deux fois.
 * Variantes documentées dans le journal (à décider) : 49 € / 29 € ; ou les prix de la grille 2026-12-a (99 € / 149 €)
 * si les boutons gratuits sont retirés. Changer un prix ici = régénérer le bloc SQL de la migration (commande au journal).
 */
export const PRIX_PROPOSES: Readonly<Record<'M17' | 'M18', number>> = { M17: 0, M18: 0 };

const ob = (code: CodeModule): DependanceModule => ({ code, sorte: 'obligatoire' });
const co = (code: CodeModule): DependanceModule => ({ code, sorte: 'conseillee' });

/** Nouvelles dépendances (« Exige : … ») de M17 et M18 : seulement des modules déjà disponibles. */
export const DEPENDANCES_PROPOSEES: Readonly<Record<'M17' | 'M18', readonly DependanceModule[]>> = {
  M17: [ob('M13'), ob('M05'), ob('M03'), ob('M04'), co('M13b')],
  M18: [ob('M06'), co('M05'), co('M14'), co('M08')],
};

/** Applique les changements de la grille 2026-12-b à une liste de modules (idempotent). */
export function modulesGrilleB(base: readonly ModuleMission[] = MODULES_BASE_B): ModuleMission[] {
  return base.map((m) => (m.code === 'M17' || m.code === 'M18')
    ? { ...m, prixHT: PRIX_PROPOSES[m.code], statutOffre: 'disponible' as const, dependances: DEPENDANCES_PROPOSEES[m.code], executant: 'edge' as const }
    : m);
}

/** La grille candidate complète (version, modules, packs). */
export function grilleB(): GrilleMission {
  // TARIFS-ADMIN : 2026-12-b a été publiée sans abonnements ni paramètres.
  return { version: VERSION_GRILLE_B, modules: modulesGrilleB(), packs: PACKS_B, actes: ACTES_B, abonnements: [], parametres: [] };
}
