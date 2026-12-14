# FONCIER-RENVOIS-1 — plus aucun renvoi vers les anciennes pages dans le chat (14-15/12/2026)

Branche `foncier-renvois-1`, partie de `mep-32-essai` (5ae4a761). Rien n'a été poussé, déployé ni écrit en base.
Souhait d'Albé : « tout doit être géré par le chat » — aucun texte montré au client ni aucune consigne envoyée au modèle ne
renvoie plus vers les pages Foncier, Marché, Bilan ou Synthèse.

- **Commit (i)** `e16c20b9` — changements qui ne modifient AUCUNE assertion existante ni golden.
- **Commit (ii)** « À VALIDER PAR ALBÉ » — changements qui obligent à modifier des assertions existantes, des empreintes figées
  (mep-27 / mep-28) et des goldens (descriptions d'outils). Tête : voir `git log` (rapport de l'agent).

## 1. Inventaire (`git grep -n -i` sur la branche, `supabase/functions/**` et `src/**`)

Motif : « page Foncier / Marché / Bilan / Synthèse », « onglet … », « ouvrez la page », « rendez-vous dans / sur la page »,
« espace Promoteur », « depuis la page », « Foncier / PLU ». Zones exclues par la mission : dvf-comparables-v1, market-study-*,
smartscore-*, zonage-abc-v1, src/spaces/apporteur, banque / maquette3d / visite / Studio.

### (a) Texte affiché au client — corrigé
| Fichier | Texte | Commit |
|---|---|---|
| `copilot-chat/agent/cartes-plu.ts` (`note_repli`, carte « Règles du PLU », zonage seul) | « Aucun règlement de PLU n'a été importé sur la page Foncier … ou l'importer sur la page Foncier de Mimmoza. » | (ii) |
| `copilot-chat/index.ts` (`get_parcel_plu`, cas sans donnée : message affiché en résumé de carte via `texteVisible`) | « le règlement n'a pas été importé sur la page Foncier de Mimmoza » | (i) |
| `copilot-chat/agent/mission-carte-reels.ts` (avertissement M13, charge foncière) | « (hypothèse par défaut [H], modifiable dans la page Bilan promoteur) » | (ii) |
| `copilot-chat/agent/variantes-programme.ts` (hypothèses des variantes) | « marge cible … ([H] défaut de la page Bilan) » | (ii) |
| `copilot-chat/agent/variantes-sources.ts` (motif d'une valeur écartée) | « marge cible par défaut de la page Bilan » | (ii) |
| `src/spaces/copilot/agent/rapport/bilanExcelMoteurUnique.ts` (classeur Excel exporté du chat) | « postes de la page Bilan promoteur » (2 cellules) ; en-tête « Rapport (onglet Bilan) » | (i) |
| `src/spaces/copilot/results/texteVisible.ts` (anciennes réponses enregistrées) | les deux tournures « page Foncier » ci-dessus, encore stockées dans les conversations passées | (ii) |
| `src/spaces/copilot/utils/hypotheseLisible.ts` (anciennes réponses enregistrées) | « défaut de la page Bilan », « modifiable dans la page Bilan promoteur » | (ii) |

### (b) Consigne envoyée au modèle — corrigée
| Fichier | Texte | Commit |
|---|---|---|
| `copilot-chat/index.ts`, description `get_parcel_plu` | « Source primaire : le parser PLU de Mimmoza, le règlement étant importé manuellement sur la page Foncier. » | (ii) golden |
| idem | « dis à l'utilisateur qu'il peut joindre le PDF du règlement au chat ou l'importer sur la page Foncier pour les obtenir » | (ii) golden |
| `copilot-chat/index.ts`, description `get_zonage_plu` | « utilise get_parcel_plu (règlement importé sur la page Foncier) » | (ii) golden |
| `copilot-chat/index.ts`, description `calculer_bilan_financier` | « Utilise le moteur financier partagé avec la page Bilan. » | (ii) golden |
| `copilot-chat/index.ts`, `get_parcel_plu` sans donnée | « Invite l'utilisateur à uploader le PDF du PLU. » (complété) | (i) |
| `copilot-chat/index.ts`, `get_bilan_promoteur` sans bilan | « La page Bilan reste accessible pour la saisie détaillée. » | (i) |
| `copilot-chat/index.ts`, contexte d'implantation (règles par défaut) | « inviter l'utilisateur à importer le règlement PLU sur la page Foncier » | (i) |
| `copilot-chat/agent/cartes-plu.ts` (`consignes`) | « … ou l'importer sur la page Foncier de Mimmoza. » | (ii) |

### Laissés en l'état (avec la raison)
| Fichier | Texte | Raison |
|---|---|---|
| `src/spaces/promoteur/implantation/implantationCheck.ts` (l. 57-59, 64), `useControleImplantation.ts` (l. 178, 192), `ControleImplantationPanel.tsx` (« Ouvrir Foncier / PLU ») | « ouvrez la page Foncier / PLU », « rechargez-le depuis la page Foncier / PLU » | Page `/promoteur/implantation-2d` (hors chat). Le contrôle lit le règlement enregistré par la page Foncier / PLU (`userStorage`, `lireRulesetPlu`) ; **aucun outil du chat ne l'alimente** : écrire « demandez à Mimmo » promettrait une capacité qui n'existe pas. **Point ouvert pour Albé** (brancher la lecture du chat sur ce ruleset, ou retirer la page). |
| `copilot-chat/index.ts`, description `action_ouvrir_page` | exemple « ouvre l'onglet PLU » | Outil réservé aux anciennes pages : sur la page MimmozIA, les routes Foncier / Implantation / Programmation sont refusées et `action_creer_operation` / `action_lancer_etape` retirés (`rester-dans-le-chat.ts`, VIS-20). |
| `copilot-chat/agent/rester-dans-le-chat.ts` | « jamais sur la page Programmation » | Interdiction (consigne de ne PAS renvoyer). |
| Anciennes pages elles-mêmes : `promoteur/pages/Bilan.tsx` (« rendez-vous sur la page Programmation »), `PromoteurSynthesePage.tsx`, `investisseur/pages/AnalysePage.tsx` (« onglet Marché/Risques »), `deal-center/tabs/FinancialEngineTab.tsx` (« page Rentabilité ») | — | Textes des anciennes pages, hors chat. |
| `pages/aide/contenuFaq.tsx`, `pages/legal/CGVPage.tsx` | pages Tarifs, Mon compte, Sécurité | Navigation du site (compte, tarifs), pas une étude. |
| Studio / maquette : fixture film « page « Style & tendances » », `pontCommandesStudio.ts` / `catalogueCommandesStudio.json` (« Aménager les extérieurs »), `BoutonVoirEn3D.tsx` (« page de la maquette 3D ») | — | Zones réservées (Studio, maquette3d). |
| « page MimmozIA » (`CarteDevisMission.tsx`, `CopilotChat.tsx`, `BoutonProjet3D.tsx`, `CarteCommandeStudio.tsx`) ; « page Quartier » (`quartier-vente.ts`) | — | C'est la page du chat elle-même / l'Espace 3D du chat. |
| `_shared/finance/bilan/*` (« page Bilan promoteur » : `ombre.ts` titre interne, `outils/rapportEcarts.ts`), `onglet « Bilan »` des classeurs Excel | — | Comparaisons internes (non affichées) ; onglets d'un fichier Excel. |
| Commentaires (`index.ts` l. 262, 890 ; `gpu-parcelle-v1`, `rester-dans-le-chat.ts` l. 15, `defauts.ts`, …) | — | (c) commentaires de code. |

Rappel : `etude-parcelle-v1` (« page Foncier ») a déjà été traité par CHAT-COHERENCE-1 (inclus dans mep-32-essai).

## 2. Changements AVANT / APRÈS

### Commit (i)

`supabase/functions/copilot-chat/index.ts` — `get_parcel_plu`, ni règlement importé ni zonage GPU
AVANT
```ts
"Aucune donnée PLU disponible : le règlement n'a pas été importé sur la page Foncier de Mimmoza, " +
...
"Invite l'utilisateur à uploader le PDF du PLU. N'invente aucune règle d'urbanisme ni aucune OAP, " +
```
APRÈS
```ts
"Aucune donnée PLU disponible : aucun règlement de PLU n'est disponible dans Mimmoza pour cette parcelle, " +
...
"Invite l'utilisateur à joindre le PDF du règlement du PLU au chat (lecture ciblée de la zone) ; ne le renvoie vers aucune autre page. N'invente aucune règle d'urbanisme ni aucune OAP, " +
```

`index.ts` — `get_bilan_promoteur`, opération sans bilan
AVANT `'La page Bilan reste accessible pour la saisie détaillée.',`
APRÈS `'L’utilisateur peut aussi donner ses montants poste par poste dans le chat ; ne le renvoie vers aucune autre page.',`

`index.ts` — contexte d'implantation, règles « placeholder »
AVANT `"… et inviter l'utilisateur à importer le règlement PLU sur la page Foncier."`
APRÈS `"… et proposer à l'utilisateur de lire le règlement écrit de la zone dans le chat (get_parcel_plu) ou d'y joindre le PDF du règlement ; ne le renvoie vers aucune autre page."`

`src/spaces/copilot/agent/rapport/bilanExcelMoteurUnique.ts`
AVANT `'Étapes : (1) même règle que l’onglet « Bilan » ; (2) postes de la page Bilan promoteur comptés par défaut (BET, …'`
APRÈS `'Étapes : (1) même règle que l’onglet « Bilan » ; (2) postes par défaut du bilan promoteur comptés (BET, …'`
AVANT `['Indicateur', 'Rapport (onglet Bilan)', …]` → APRÈS `['Indicateur', 'Rapport (onglet « Bilan »)', …]`
AVANT `NOTE_VALEURS_UNIQUE = '… (intérêts sur l’encours mensuel, postes de la page Bilan promoteur). '`
APRÈS `NOTE_VALEURS_UNIQUE = '… (intérêts sur l’encours mensuel, postes par défaut du bilan promoteur). '`

Nouveau test `supabase/functions/copilot-chat/agent/foncier-renvois-1.test.ts` (3 tests) : lecture des sources nettoyées
(lignes de commentaire ignorées) avec le motif `RENVOI_ANCIENNE_PAGE` ; les 4 descriptions d'outils réservées au commit (ii)
y sont listées dans `EN_ATTENTE_DE_VALIDATION`.

### Commit (ii) — À VALIDER PAR ALBÉ

`agent/cartes-plu.ts` (`textesRepliZonageSeul`)
AVANT
```ts
note_repli: "Aucun règlement de PLU n'a été importé sur la page Foncier" + (tentée ? " et le règlement écrit n'a pas pu être lu automatiquement au Géoportail de l'urbanisme" : '') + " : ces éléments … Pour les obtenir : joindre le PDF du règlement au chat (lecture ciblée de la zone, jusqu'à 50 Mo) ou l'importer sur la page Foncier de Mimmoza.",
consignes: "… il peut joindre le PDF du règlement au chat (lecture ciblée de sa zone, jusqu'à 50 Mo) ou l'importer sur la page Foncier de Mimmoza." + …
```
APRÈS
```ts
note_repli: "Aucun règlement de PLU n'est disponible dans Mimmoza pour cette parcelle" + (tentée ? " et le règlement écrit n'a pas pu être lu automatiquement au Géoportail de l'urbanisme" : '') + " : ces éléments … Pour les obtenir : joindre le PDF du règlement au chat (lecture ciblée de la zone, jusqu'à 50 Mo).",
consignes: "… il peut joindre le PDF du règlement au chat (lecture ciblée de sa zone, jusqu'à 50 Mo) ; ne le renvoie vers aucune autre page de Mimmoza : tout se fait dans le chat." + …
```
(Pas de « demandez au chat de relire au Géoportail » : quand la lecture automatique n'est pas tentée, la note ne doit pas citer le Géoportail — assertion existante conservée.)

`index.ts` — descriptions d'outils (goldens)
| Outil | AVANT | APRÈS |
|---|---|---|
| get_parcel_plu | « Source primaire : le parser PLU de Mimmoza, le règlement étant importé manuellement sur la page Foncier. » | « Source primaire : le règlement déjà importé dans Mimmoza pour la parcelle, s'il existe. » |
| get_parcel_plu | « … joindre le PDF du règlement au chat ou l'importer sur la page Foncier pour les obtenir. » | « … joindre le PDF du règlement au chat pour les obtenir (ne le renvoie vers aucune autre page). » |
| get_zonage_plu | « utilise get_parcel_plu (règlement importé sur la page Foncier) » | « utilise get_parcel_plu (lecture du règlement écrit de la zone) » |
| calculer_bilan_financier | « Utilise le moteur financier partagé avec la page Bilan. » | « Utilise le moteur financier unique de Mimmoza. » |

`agent/mission-carte-reels.ts` (M13)
AVANT `' (hypothèse par défaut [H], modifiable dans la page Bilan promoteur)'`
APRÈS `' (hypothèse par défaut [H] ; donnez votre marge cible dans le chat pour la changer)'` — la marge cible donnée dans le chat existe déjà (`projet-contexte.ts`, `marge_cible_pct` source « utilisateur »).

`agent/variantes-programme.ts` : AVANT `' ([H] défaut de la page Bilan)'` → APRÈS `' ([H] défaut du moteur de bilan)'`
`agent/variantes-sources.ts` : AVANT `'non écrite par l’utilisateur : marge cible par défaut de la page Bilan'` → APRÈS `'… : marge cible par défaut du moteur de bilan'`

`src/spaces/copilot/results/texteVisible.ts` — nouvelle fonction `sansRenvoiPageFoncier` appliquée en tête de `texteVisible` (réponses déjà enregistrées) :
AVANT `const brut = valeur.replace(/\s+/g, ' ').trim();`
APRÈS `const brut = sansRenvoiPageFoncier(valeur.replace(/\s+/g, ' ').trim());` — « Aucun règlement de PLU n'a été importé sur la page Foncier » → « … n'est disponible dans Mimmoza pour cette parcelle » ; « le règlement n'a pas été importé sur la page Foncier de Mimmoza » → « aucun règlement de PLU n'est disponible dans Mimmoza pour cette parcelle » ; « ou l'importer sur la page Foncier (de Mimmoza) » retiré. Seules ces tournures connues sont touchées.

`src/spaces/copilot/utils/hypotheseLisible.ts` (`hypotheseEnToutesLettres`, réponses déjà enregistrées) :
AVANT (rien) → APRÈS `s = s.replace(/défaut de la page Bilan(?: promoteur)?/g, 'défaut du moteur de bilan'); s = s.replace(/modifiable dans la page Bilan promoteur/g, 'donnez votre marge cible dans le chat pour la changer');`

Nouveaux tests (même fichier `foncier-renvois-1.test.ts`, +3) : note et consigne « zonage seul » sans page Foncier ; anciennes
réponses enregistrées reformulées par `texteVisible` / `hypotheseEnToutesLettres` ; descriptions de `TOOLS` (index.ts) sans
page Foncier / Bilan. `EN_ATTENTE_DE_VALIDATION` vidé, 4 fichiers serveur ajoutés à la lecture des sources.

## 3. Assertions, empreintes et goldens modifiés dans (ii)

`supabase/functions/copilot-chat/agent/cartes-plu.test.ts`
```diff
-  na.match(note_repli, /Aucun règlement de PLU n'a été importé sur la page Foncier/);
+  na.match(note_repli, /Aucun règlement de PLU n'est disponible dans Mimmoza pour cette parcelle/);
-  na.match(note_repli, /joindre le PDF du règlement au chat .*jusqu'à 50 Mo.* ou l'importer sur la page Foncier de Mimmoza\.$/);
+  na.match(note_repli, /joindre le PDF du règlement au chat \(lecture ciblée de la zone, jusqu'à 50 Mo\)\.$/);
```
`src/spaces/copilot/results/texteVisible.test.ts` (texte attendu à l'écran pour d'anciennes réponses enregistrées)
```diff
@@ l. 22 (test « défaut du 10/11 … »)
-    "Aucun règlement de PLU n'a été importé sur la page Foncier et le règlement écrit n'a pas pu être lu automatiquement au Géoportail de l'urbanisme" +
+    "Aucun règlement de PLU n'est disponible dans Mimmoza pour cette parcelle et le règlement écrit n'a pas pu être lu automatiquement au Géoportail de l'urbanisme" +
@@ l. 43 (test « messages d'outil du serveur … », valeur attendue)
-     "Aucune donnée PLU disponible : le règlement n'a pas été importé sur la page Foncier de Mimmoza, " +
+     "Aucune donnée PLU disponible : aucun règlement de PLU n'est disponible dans Mimmoza pour cette parcelle, " +
```
`src/spaces/copilot/utils/hypotheseLisible.test.ts`
```diff
-    ['marge cible de 10 % du CA HT ([H] défaut de la page Bilan).', 'marge cible de 10 % du CA HT (hypothèse : défaut de la page Bilan).'],
+    ['marge cible de 10 % du CA HT ([H] défaut de la page Bilan).', 'marge cible de 10 % du CA HT (hypothèse : défaut du moteur de bilan).'],
```
`src/spaces/copilot/results/apiResultModel.cartesPlu.test.ts` : **inchangé** (ses assertions restent vraies).

Empreintes figées (sorties « tous interrupteurs éteints », refigées comme pour la décision n° 51 ; diff des sorties JSON
vérifié : seuls les libellés ci-dessus changent ; empreintes de la base 5ae4a761 = fichiers d'origine) :
- `agent/__fixtures__/mep-27-interactions/eteint-mep26.json` — 6 sorties : `variantes_essai_ascain`, `variantes_synthese_avec_mixite`,
  `variantes_prix_bailleur_ecrit` (ddfefa06…/26462 → 7078d1e4…/26470), `variantes_essais_reels_allumes` (ba33ffea…/26507 →
  ce5a14cb…/26515), `m13_m03_avec_mixite`, `m13_m03_sans_mixite` (0d74a7f5…/20691 → 5492f93f…/20706) ; « origine » complétée.
- `agent/__fixtures__/mep-28-interactions/eteint-mep27.json` — 2 sorties : `mission_reprise_m03_mixite_livree` (76e2401a…/26601 →
  c843e7b3…/26616), `variantes_ascain_mixite_lue` (ddfefa06…/26462 → 7078d1e4…/26470) ; « origine » complétée.

Goldens régénérés avec `MAJ_GOLDEN=1` (registre-golden, puis urbanisme-, mission-carte-, marche-etude-neuf-golden), 15 fichiers,
3 lignes chacun (les 3 descriptions get_parcel_plu, calculer_bilan_financier, get_zonage_plu ; aucun prompt système changé) :
`__golden__/outils-{quick,advanced,report}.json`, `__golden__/corps-requete-{quick,advanced,report}.json`,
`__golden__/urbanisme/outils-{quick,advanced,report}.json`, `__golden__/mission-carte/outils-{quick,advanced,report}.json`,
`__golden__/marche-etude-neuf/outils-{quick,advanced,report}.json`.

## 4. Tests (VM Linux)

| Lot | Base 5ae4a761 | Après (i) | Après (ii) |
|---|---|---|---|
| copilot-chat : 100 fichiers de test qui importent index.ts, cartes-plu, mission-carte-reels ou variantes-* (dont les 4 goldens, mep-27/28) | 692 tests, 0 échec, 10 todo | 695 (+3 nouveaux), 0 échec | 698 (+6 nouveaux), 0 échec, 10 todo |
| src : `copilot/results`, `copilot/utils`, `copilot/dossier`, `copilot/agent/rapport`, `promoteur/implantation` | 186/186 | 186/186 | 186/186 |
| `_shared/**` importeurs (14 fichiers) | — | — | 76/77 ; l'échec (`interior-architect-v1/tests/copilot-resume.test.ts`, import de dossier non pris en charge par Node) existe à l'identique sur la base |
| `copilot/rendu` (integration2, parcoursAffichage1, rendu, choixUniteFront) + `bilanBascule*` | — | — | mêmes échecs que la base, tous esbuild (binaire Windows de node_modules dans la VM Linux) |
| tsc copilot-chat (`tsconfig.index.json`) | — | 0 erreur | 0 erreur (+ nouveau test et cartes-plu.test : 0 erreur) |
| tsc src (options tsconfig.app.json) : bilanExcelMoteurUnique, texteVisible, hypotheseLisible | — | 0 erreur | 0 erreur |
| Taille copilot-chat (`preparer-deploiement.mjs`) | — | 3 642 791 o | 3 642 787 o (< 4 000 000) |

## 5. Déploiement

- **Edge Function `copilot-chat`** à redéployer (commits (i) et (ii)) : messages d'outils, contexte, descriptions d'outils, carte
  « Règles du PLU », textes M13 et variantes.
- **Front (site)** : (i) classeur Excel ; (ii) `texteVisible` / `hypotheseLisible` reformulent les anciennes réponses enregistrées.
- Aucune migration, aucune autre fonction.
