# INTEGRATION-5 — journal (02/12/2026)

Branche `mpp-integration-5` (site) partie de `mpp-integration-4` (1efe1265, qui contient `taille-1`) ; Studio `mpp-integration-5` partie de `mpp-integration-4` (c1a3ba7).
Fusions faites dans un clone de la VM (`$HOME/work/front`), puis la branche a été renvoyée dans `C:\Users\maigr\Dev\mimmoza-front-v2`.
Raison : la copie des fichiers sur le disque Windows depuis la VM se fait à environ 12 fichiers/s, et un `git worktree add` est coupé à 180 s.
Le worktree `mimmoza-front-v2-integ5` existe mais sa copie est incomplète : lancer `git reset --hard mpp-integration-5` sous Windows (plan n° 5, étape 0.1).
Rien n'a été poussé, déployé ni migré.

## 1. Fusions (site)
| Commit | Branche | Conflits | Résolution |
|---|---|---|---|
| fd6b7e3a | orch-3 | aucun | — |
| 7c49e556 | bilan-2 | goldens `corps-requete-{quick,advanced,report}.json` | version orch-3 gardée, puis régénération en fin d'intégration (§ 3) |
| 143a9d00 | marche-1 | `evals/copilot/bim17/banc-agent.ts` (5 zones) | les deux côtés : champs `metier`/`promptComplet` + `marche`, scénarios O3 + M, outils `outilsDuMessage(s, message)` + outil DVF simulé |
| d7dc9596 | urba-1 | `banc-agent.ts` (6 zones), `agent/reponse-blocs.ts` (3), `index.ts` (1) | ajouts côte à côte : `etudeMarcheDepuisDvf` + `contraintesDepuisSynthese` ; `OUTIL_CALCULER_CAPACITE_DEF` + `...outilsUrbanisme(...)` dans TOOLS ; banc : imports, `JeuUrbanisme`, scénarios U01–U03 |
| 37ce9a50 | dvf-import-1 (code seulement) | aucun | migration présente mais NON appliquée |
| 2002bef0 | décisions BILAN-2 + goldens | — | § 2, § 3 |
| 1b6cea74, 8ff622ad | corrections du banc | — | `outilsDesScenarios` (le test MARCHE-1 exige une seule mention de l'outil DVF) ; prompt système du banc cassé par la fusion AUTOMATIQUE de marche-1 (lignes doublées → erreur de syntaxe) : réparé |
`config.toml` et `.gitignore` : pas modifiés par les branches, donc aucun conflit.

## 2. Décisions d'Albé appliquées (AVANT → APRÈS)
- D1 SHAB/SDP : `src/spaces/promoteur/shared/surfaceCoefficients.ts` `SHAB_SDP_COLLECTIF = 0.82` → `0.85`. Ce fichier alimente massing, massingToBilan, plan2d et implantation2d. `services/generatePromoteurSynthese.ts` `sdp * 0.82` → `sdp * SHAB_SDP_COLLECTIF`. Le texte de la source dans `bilan/programme.ts` est mis à jour. Non modifiés : `terrain3d/massingScene.types.ts` (0,82 = emprise × niveaux → SDP, ce n'est pas un ratio SHAB) et `maisonNeuve/gabaritMaison.ts` (ratio habitable / emprise).
- D2 Commercialisation : `bilan/defauts.ts` `commercialisationPctCa` 2 → **5** ; `BilanPromoteurPage.tsx` `marketingPctCa: 2` → `5` ; `PromoteurSynthesePage.tsx` `?? 2` → `?? 5`.
- D3 Taxe d'aménagement 5 % + 2,5 % [H] : déjà dans `bilan-2` (`programme.ts`, `tauxTaCommunalPct` 5, `tauxTaDepartementalPct` 2,5). Rien à changer.
- Cas Ascain (350 m² SDP, 5 500 € TTC, foncier 500 100 €) avec les nouveaux défauts : commercialisation 27 271 → **68 177 €** (+40 906) ; intérêts 30 783,08 → 33 392,12 € (+2 609, valeur du moteur, non recalculée à la main) ; résultat −226 856 → **−270 371 €**.
- Tests : le cas de référence BILAN-2 (calcul à la main) garde 2 % de commercialisation de façon explicite (`taux.commercialisationPctCa: 2`). Un nouveau test « Ascain — défaut D2 » vérifie le passage à 5 %. `moteur.test.ts` : défaut page 0,02 → 0,05, sensibilité prix 0,98 → 0,95. `calculer_bilan_financier` (chat) : 1 590 398 / −226 856 → 1 633 913 / −270 371.

## 3. Goldens régénérés (`MAJ_GOLDEN=1`)
Fichiers : `corps-requete-*.json`, `urbanisme/outils-*.json`, `urbanisme/registre.json`.
Contrôle de `corps-requete-advanced.json` champ par champ : nouveau = changements d'orch-3 ∪ changements de bilan-2, aucun champ en plus ni en moins, aucune valeur différente.
`urbanisme-golden` contrôle lui-même : allumé = éteint + `synthese_urbanisme` seulement.

## 4. Tests (VM Linux, Node 22.23.5, adaptateur Deno ; une commande coupée n'est JAMAIS comptée)
| Suite | Résultat |
|---|---|
| Serveur : 195 fichiers `supabase/functions/**/*.test.ts`, un processus par fichier | 1 439 réussis. Avant D2 : 30 échecs = 7 du bilan (corrigés, § 2) + 3 registre-golden + 4 urbanisme-golden (régénérés, § 3) + 16 d'environnement (PGlite : `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04/10/14/18b/19-temoins-sql`, `conception-c9` n° 18 ; `unpdf` : `extractionPdf` ; imports sans extension, propres à Deno : `interior-architect-v1/tests/*` ×4, `agent-action-envoyer-v1`). Ces 16 fichiers n'ont pas changé depuis integ4. |
| Après corrections : `programme` / `moteur` / `registre-golden` / `urbanisme-golden` | 14/14 / 30/30 / 17/17 / 11/11 |
| Front : 199 fichiers par lots | 0 échec hors esbuild. Les échecs esbuild (paquet Windows dans `node_modules`) touchent les 4 fichiers d’export PDF/Word (`chiffrageBilanChat`, `rapportExport`, `responseExport`, `etudeMarche`) et les fichiers `studio3d` déjà signalés à l’intégration 4 : **à lancer sous Windows** (plan, 0.3) |
| evals : `notation`, `orch2/orch3/bilan2/marche1/integration3-banc` ; `node --test evals/copilot/` | 6/6, 4/4, 4/4, 3/3, 3/3, 2/2 ; 37/37 |
| Banc à blanc `banc-agent.ts --a-blanc` | 35 scénarios joués et notés (23 + 5 O3 + B01 + 3 M + 3 U) ; réussis (modèle factice) : E13, E16, M01–M03 |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | **0 erreur** |
| tsc front sur les 4 fichiers touchés (+ dépendances) | 0 erreur dans les fichiers touchés ; 6 erreurs dues seulement au contrôle (types `vite/client` retirés : `.png`, `import.meta.env`). tsc front complet : coupé à 170 s, NON compté |
| Taille `copilot-chat` | source 5 142 399 o → copie compacte **3 740 457 o (3,740 Mo)**, sous le plafond de 4 Mo |

## 5. Studio
`mpp-integration-5` = 498db3d (fusion plan-meubles-1) ← 6ea4844 (fusion urba-1) ← c1a3ba7.
Fichiers disjoints (3 et 9) : fusion faite avec un index temporaire, sans copie de travail. Contenu vérifié : integ4 + urba-1 + plan-meubles-1.
Tests vitest non lancés dans la VM (dépôt de 3,5 Go) : à lancer sous Windows (plan, 0.5).

## 6. Lu en production (lecture seule, 02/12)
Base 15 Go ; `cadastre_parcelles` 5 067 Mo ; `dvf_mutations` absente.
