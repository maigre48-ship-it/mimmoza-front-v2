# BANQUE-REPRISE-1 — reprise du module « Dossier banque » sur main (16/12/2026)

Branche `banque-reprise-1`, partie de **main 23357e14** (production). Rien n'a été poussé, déployé ni migré.
Sources reprises (patchs récupérés sur le PC d'Albé) : `banque-6-sur-mep22.patch` (57 fichiers),
`nuit-12-12.patch` (partie banque seulement), `banque-integration-6-pc.patch` (contrôle de manques seulement).

## 1. Ce qui est repris, par lot (commits dans l'ordre)

| Commit | Contenu |
|---|---|
| `8c0cd4f0` BANQUE-REPRISE-1 : banque-integration-6 | BANQUE-MOTEUR-1 (trésorerie du moteur, postes bancaires, appels de fonds VEFA R261-14), BANQUE-RISQUES-1 (banque-risques-v1 : appelant identifié, appel sans dossier, dossier lu par son propriétaire seulement ; pages Risques : `lng` au lieu de `lon`, JWT de session), BANQUE-CHAT-PREP-1 (`sansAffichage` : la partie `affichage` d'une sortie d'outil ne va jamais au modèle), BANQUE-FUSION-5 (+9 entrées au schéma de `calculer_bilan_financier`, `lireEntreesBanque` partagé front / moteur, fixture `moteurMain-sortie-reference.json`), BANQUE-RECETTE-1, BANQUE-GARANTIES-1 (porteur, annexe C Garanties, vigilance prix de revient, impact GFA, délais de recours loi 2025-1129). + interrupteur `COPILOT_BILAN_TRESORERIE` et réservation de la typographie au dossier banque (§ 3). |
| `92fa10f5` **À VALIDER** — goldens : ajouts de schéma banque | goldens du patch (non régénérés) ; `marche-etude-neuf/` (golden né après le patch) : entrée `calculer_bilan_financier` transplantée depuis `outils-*.json`. |
| `150fd5d3` **À VALIDER** — tests existants de main adaptés au dossier banque 6 | banqueFiche1, banqueIntegration1/3, banqueMoteurFront1, banquePieces1, banqueTableur1, banqueTresorerie1, outil-analyser-plan : modifications du patch (annexe C, VEFA transmis…), + appel de l'outil interrupteur allumé là où la trésorerie transmise est lue. |
| `601b642e` **À VALIDER** — consigne du chat « aucune fourchette habituelle » | prompt de TOUS les utilisateurs (règle 4sexvicies + une ligne de format) ; goldens de prompt. |
| `81585d86` nuit — BANQUE-DECISIONS-1 (forme) | signe moins du PDF, date SDES en français, sources sans adresse web en cellule, bouton « Dossier complet (.zip) », nom d'annexe sans répétition, classeur ; les 4 décisions présentes mais **éteintes**. |
| `24fbf31e` nuit — BANQUE-COHERENCE-1 | `LIB_VENTES_SUPPOSEES`, `comparaisonRythmeVentes` (seuil 10 points), `calendrierOperation` / dates déclarées, `typeProgrammeDuBilan`, `HYPOTHESE_BILAN_DU_MOTEUR`, `provenancesTexte`, prix d'équilibre avec sa base. |
| `a7b97ee6` nuit — BANQUE-GFA-CHAT-1 | moteur `garantie_financiere_achevement_eur`, pièces `gfaCoutPctCaHt` / `gfaCoutEur` / `creditCommissionPct` / `creditFraisBancairesEur` / `fraisStructureEur` / `fraisStructurePctCaHt`, `recalculBilanBanque.ts` (`messageRecalculBilan`, événement `mimmoza:preremplir-saisie` écouté par MimmozIAPage : message placé dans la saisie, jamais envoyé). |
| `7d9227b8` **À VALIDER** — goldens GFA en € et consigne fonds propres | goldens de la nuit + phrase « pour le dossier banque : … » insérée à la main dans la description de main (qui avait changé). |
| `87a9a940` nuit — BANQUE-INTEG-NUIT | repère ECLN lu pour le type du programme ; fiche comité sur UNE page. |
| `f68d7720` **À VALIDER** — tests existants de main adaptés à la nuit | banqueFiche1, banqueIntegration1/2/3, banqueMarcheRaccord1, banqueMoteurFront1, banquePj1, banqueTableur1, dossierBanque : assertions des décisions lues sur leur constante (vérifiées allumées ET éteintes). |
| `ce49795e` **À VALIDER** — décision constat TTC / HT | `DECISION_CONSTAT_BASE_PRIX = true` |
| `f4656c5e` **À VALIDER** — décision « délais de recours » | `DECISION_LIBELLE_RECOURS = true` |
| `520173e8` **À VALIDER** — décision ECLN par défaut | `DECISION_ECLN_PAR_DEFAUT = true` |
| `6d6326fe` **À VALIDER** — décision rapprochement du crédit (seuil 20 %) | `DECISION_RAPPROCHEMENT_CREDIT = true`, `SEUIL_ECART_CREDIT_SOLLICITE_PCT = 20` |

Les lots de la nuit ont été découpés **par blocs de modification** (étiquette du lot dans le commentaire, sinon
attribution à la main) : les commits intermédiaires de la nuit ne compilent pas forcément seuls ; l'état après
`f68d7720` (décisions éteintes) et la pointe de branche compilent et passent tous les tests.

Les 13 fichiers retirés de main le 16/12 (commit `0828d74e`) sont tous présents : 10 identiques, 3 avec la seule
adaptation de ce lot (`banqueDecisions1`, `banqueRecette1` : rendu « recette » réservé au dossier banque ;
`dossierBanque.test.ts` : décision ECLN lue sur sa constante).

`banque-integration-6-pc.patch` : les 30 fichiers absents du patch MEP 22 sont déjà dans main (identiques ou dépassés :
DocumentsProjet, couverture, ECLN, prixNeuf…) — aucun manque à combler.

## 2. Ce qui n'est PAS repris (nuit-12-12.patch, 49 fichiers)

- STRIPE-PORTAIL-1 / STRIPE-SERVICE-1 et migration des jetons annuels : 26 fichiers (src/lib/billing ×9, components/billing ×2,
  ApiKeysPage, JetonsPage, AbonnementPage, config.toml, _shared/billing ×2, stripe-billing-portal ×4, stripe-webhook ×3,
  migrations_a_decider ×2).
- ESCALIERS-RACCORD-1 : 8 fichiers (fixtures lecture-site-3 ×6, escaliersPlan.ts, escaliersLectureSite3.test.ts).
- VISITE-NUIT-1 et maquette3d : 15 fichiers (architecture, cadrageVue.test, depuisPlan, exterieur, exterieur3d, jardinAuto,
  modele, parcelle, placementParcelle, scene, sousSol.test, toitsNiveaux(+test), PanneauExterieur, VisiteMaquette3D).

## 3. Conflits résolus et garde de main

- `programme.ts` : imports (DEFAUTS, nombre de logements F-6 de main + trésorerie banque) ; `planning` de main gardé à côté des
  appels de fonds ; **un seul objet `financement`** (fonds propres, taux du crédit BILAN-DUREES de main, postes bancaires).
- `chatBilan.ts` : options de main (`durees`, `hypothesesCout`, `controleCout`, `sousSol`) + option d'écran
  `tresorerieMensuelle` (`OptionsBilan & OptionsSortieBilan`) ; entrées durées de main et entrées banque lues toutes les deux ;
  `tresorerieDepuisChiffresEntree` rejoue avec les interrupteurs de l'environnement.
- goldens `corps-requete-*` : texte du prompt reconstruit depuis `prompt-systeme-promoteur-*.txt` du patch, partie outils
  fusionnée par git ; description de `calculer_bilan_financier` (rejet de la nuit) : la phrase ajoutée insérée dans la description de main.
- `etudeMarcheDocument.ts` (rejets) : la vue « type du programme » passe AVANT `blocPourAffichage` de main (MARCHE-UI-1).
- `documentExportPdf.ts` (rejet) : signe moins remplacé dans la variante « recette » seulement.

**Sortie du bilan du chat inchangée sans donnée banque** — BANQUE-MOTEUR-1 joignait à tout bilan programme `tresorerie`,
`postes_a_chiffrer`, `appels_fonds_vefa` (constaté : `sourcesBilan.test.ts` de main rouge). Nouvel interrupteur
**`COPILOT_BILAN_TRESORERIE` (éteint)** : ces champs ne sortent que si une entrée banque est saisie, si l'écran demande le détail
mensuel, ou interrupteur allumé. Contrôle : 36 cas (12 entrées × 3 jeux d'options, sans donnée banque) — sortie identique à main
à l'octet. Le dossier banque lit les deux formes (sans trésorerie transmise, il rejoue le moteur).

**Rendu des autres documents inchangé** — la typographie BANQUE-RECETTE-1 (pluriels « (s) » accordés, apostrophes), la
pagination des tableaux, les encadrés et le signe moins du PDF sont réservés au dossier banque (`typographieRecette: true`) ;
brochure, fiche de relecture, dossier hors banque : rendu de main (contrôle PDF + Word, 7 documents, identiques ; témoin
« recette » différent).

Reste visible pour tous (À VALIDER, commits séparés) : +10 entrées facultatives du schéma de l'outil, descriptions
(`calculer_bilan_financier`, `fonds_propres_eur`), consigne « aucune fourchette habituelle ».

## 4. Commits « À VALIDER PAR ALBÉ » et retour arrière

`git revert --no-commit <sha>` vérifié sans conflit puis `git revert --abort` pour : `6d6326fe`, `520173e8`, `f4656c5e`,
`ce49795e`, `f68d7720`, `7d9227b8`, `601b642e`, `150fd5d3`. **`92fa10f5`** (goldens de schéma) : conflit seul, car `7d9227b8`
ajoute une entrée juste à côté ; `git revert 7d9227b8 92fa10f5` (dans cet ordre) passe sans conflit. Revenir sur un commit de
goldens sans revenir sur le code fait échouer `registre-golden.test.ts` (normal : goldens = ce que voit le modèle).

## 5. Tests (conteneur 2 cœurs, Node 22.23)

| Contrôle | main 23357e14 | banque-reprise-1 |
|---|---|---|
| `npx tsc -b` | 0 | **0** |
| `npx vite build` | — | **OK** (1 min 38 s) |
| `npm test` | ≈ 2 561 / 2 545 / 0 | **2 608 / 2 592 / 0 échec** (16 ignorés) |
| fonctions (`deno-node.mjs`, `--experimental-transform-types`, un processus par fichier) | 455 fichiers, 3 120 verts, 22 fichiers rouges | **460 fichiers, 3 164 verts, les 22 MÊMES fichiers rouges** (16 connus + 6 d'environnement de ce lanceur : carte-foncier-1, mep-28-interactions, mission-fond-projet, parcours-integration-8, tout-en-ligne-1(-bout-en-bout) : imports `src/` sans extension) |
| copie de déploiement copilot-chat | 3 830 516 o (fia1) | **3 849 791 o** (323 fichiers, < 4 000 000) |
| banque-risques-v1 | — | 24 980 o |

Décisions toutes éteintes (état `f68d7720`) : seuls les 5 tests des fichiers de décision échouent, attendu ; ils arrivent avec leur commit.

## 6. Fonctions à déployer (scan des imports : seules ces deux sont touchées)

1. **Site Vercel d'abord** (pages Risques : JWT de session ; sinon l'ancienne page enverrait la clé anon seule → 401).
2. `copilot-chat` — `node scripts/preparer-deploiement.mjs copilot-chat`, `node scripts/taille-fonction.mjs copilot-chat --max 4000000`,
   déploiement habituel **`--no-verify-jwt`**.
3. `banque-risques-v1` — config.toml `verify_jwt = true` (déployée aujourd'hui v124, verify_jwt true, 07/12) :
   `npx supabase functions deploy banque-risques-v1 --project-ref fwvrqngbafqdaekbdfnm` (sans `--no-verify-jwt`).
   SQL de contrôle lu le 16/12 (lecture seule) : `banque_dossiers.user_id` = uuid ; **2 dossiers, 0 avec propriétaire** →
   après déploiement, ces 2 dossiers (ancien espace /banque) ne sont plus lisibles par la fonction (404). Sans effet sur le
   dossier banque du chat.

Aucune migration. Interrupteur nouveau : `COPILOT_BILAN_TRESORERIE` (à laisser éteint ; l'allumer = le modèle reçoit la
trésorerie compacte à chaque bilan programme).

## 7. Espace /banque « Bientôt disponible »

Pas une constante : `src/App.tsx` route `/banque/*` vers `BientotDisponiblePage` **sans condition** (commit 46228d1f du
21/10) ; l'ancien espace Banque (108 fichiers : dossiers, comité, garanties…) a été **sorti du build** en juin
(`_drafts/banque`, « migration de types inachevée ») ; `ESPACES_VISIBLES.banque` (src/lib/espacesEnPreparation.ts) n'est lu
par aucune route. L'ouvrir demande : remettre `_drafts/banque` dans `src/spaces/banque`, finir la migration de types
(tsc -b doit passer), restaurer imports et routes de App.tsx et AppShell, puis brancher sur le flag. Le « Dossier banque »
repris ici est dans le chat (Documents du projet) et ne dépend PAS de /banque. Aucun commit d'ouverture préparé.

## 8. banque-committee-report-v1 (lecture seule)

Code dans le dépôt : `verify_jwt = false` (config.toml), `userId` lu dans le corps, client à clé de service. **En production :
la fonction n'existe plus** (absente des 152 fonctions déployées, 16/12) ; journaux des dernières 24 h : aucun appel
(function_edge_logs, edge_logs). Recommandation : la retirer aussi du dépôt (dossier `supabase/functions/banque-committee-report-v1`
et bloc de config.toml) dans un lot dédié, pour qu'un déploiement global ne la recrée pas ; ne jamais la redéployer telle quelle
(si l'ancien espace /banque revient : JWT obligatoire et `userId` tiré du jeton).

## 9. Décisions pour Albé

1. Les 4 décisions BANQUE-DECISIONS-1 (constat TTC / HT ; « délais de recours » ; ECLN par défaut ; rapprochement du crédit à 20 %).
2. Les goldens et textes vus par le modèle pour tous : schéma +10 entrées facultatives, descriptions, consigne « aucune fourchette habituelle ».
3. Les adaptations des tests existants de main (deux commits).
4. Garder `COPILOT_BILAN_TRESORERIE` éteint (recommandé) ou l'allumer.
5. Les 2 dossiers sans propriétaire de `banque_dossiers` (ancien espace) : les laisser devenir inaccessibles par banque-risques-v1.
6. Supprimer `banque-committee-report-v1` du dépôt.
7. /banque : lot de réouverture de l'ancien espace, ou le laisser fermé.
