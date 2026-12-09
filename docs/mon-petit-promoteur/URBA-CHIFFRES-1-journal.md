# URBA-CHIFFRES-1 — journal (09/12/2026)

Branche `urba-chiffres-1`, créée depuis `mpp-integration-18` (4c572b59). C'est une PROPOSITION : pas de push, pas de
déploiement, aucune branche existante modifiée. Périmètre : `supabase/functions/_shared/urbanisme/**` et des tests
nouveaux. Aucune assertion de test existante modifiée ; aucun golden modifié (donc pas de commit « GOLDEN À VALIDER »).

## 1. Problème de départ

Rapports PARCOURS-COMPLET-1, PARCOURS-MOTEUR-1 (Studio) et PARCOURS-BANC-2 (site) :

- (a) Ascain AP0350 : la sortie M03 ne transmet pas de hauteur chiffrée ; « 6 m » n'apparaît que dans le TEXTE de
  `limites` ; le Studio dessine un R+1 de 7,44 m et le dépassement n'est pas signalé par l'urbanisme.
- (b) Lyon 3e EM0156 : la hauteur du PLU-H n'est pas lue, M06 s'arrête.
- (c) Bayonne BC0009 : zone UBe, règlement non lu.

## 2. AVANT → APRÈS

| | AVANT | APRÈS |
|---|---|---|
| Valeurs chiffrées | réparties entre `regles[]` (valeur + statut), `enveloppe` (plafonds CALCULÉS) et des phrases (`limitantes`) | champ facultatif `synthese.chiffres` : un champ par grandeur, chacun avec document, article, page, extrait mot pour mot et lien `#page=N` |
| Référence de la hauteur | texte libre (`mesure`) | `reference` : `egout`, `acrotere`, `egout_ou_acrotere`, `faitage`, `absolue`, `non_precisee` |
| Prospect « (H - 3) mini 3 m », « L = H/2 minimum 3 m » | formule en texte | `recul_limites_m` : `type: 'prospect'`, `formule`, `prospect: { diviseur, soustrait_m }`, minimum en `valeur` |
| « R+2+attique » | 3 niveaux, attique perdu | `niveaux_max` 3, `notation: 'R+2+attique'`, `attique: true` |
| « H ≤ 9 m », « Hmax = 9 m » | non lus | lus (`origine: 'lecture_complementaire'`), mêmes exclusions qu'URBA-1 |
| COS | jamais cherché | lu s'il est fixé ; « Sans objet » reconnu (Ascain UC 14) ; réserve loi ALUR |
| Valeur non lue | absente, raison dispersée dans `non_resolues` | `non_chiffres[]` : champ, raison, article, page, extrait, valeurs citées non retenues |
| Contrôle d'un gabarit | aucun (le Studio compare seul, quand il a la valeur) | `controlerGabarit(chiffres, gabarit)` : alertes « dépassement à vérifier », « non contrôlé », « information » ; jamais de validation |

Rien d'autre ne change : `regles`, `enveloppe`, `non_resolues`, statut global, bloc `contraintes_reglementaires`,
document Markdown et `enveloppe_studio` sont identiques (tests existants passés sans modification).

## 3. Fichiers

- `supabase/functions/_shared/urbanisme/chiffres.ts` (nouveau, pur) : `chiffresUrbanisme`, `chiffresDepuisSynthese`,
  `controlerGabarit`, `hauteurGabarit`, `referenceHauteur`, `lireProspect`, `lireNotationNiveaux`.
- `supabase/functions/_shared/urbanisme/synthese.ts` : import, champ facultatif `chiffres?: ChiffresUrbanisme`, calcul
  à la fin de `construireSynthese` (11 lignes ajoutées, aucune modifiée).
- `supabase/functions/_shared/urbanisme/chiffres.test.ts` (nouveau, 9 tests).

## 4. Règles appliquées (règles d'Albé)

- Une valeur n'est chiffrée que si elle est LUE : règle de `regles.ts` au statut `extraite` (valeur unique, pas de
  renvoi dans sa phrase), ou lecture complémentaire avec une seule valeur hors exceptions et hors sous-secteurs.
- NON chiffré (avec raison et valeurs citées) : plusieurs valeurs (`ambigue`), valeurs d'autres secteurs seulement,
  exception seule, renvoi au document graphique / OAP / autre article, bande de constructibilité, non réglementé,
  non trouvé, règlement non lu (RNU, carte communale, PDF absent, chapitre trop long, scanné).
- Les valeurs d'autres secteurs (« En secteur UCa : 9 m »), les exceptions et la hauteur relative à l'alignement
  opposé sont des `reserves` du chiffre, jamais la valeur.
- Contrôle : le code calcule (hauteur = mesurée, sinon somme des étages, sinon niveaux × hauteur d'étage ; prospect
  = max(minimum, H / d ou H − n)) ; les messages disent « dépassement à vérifier par un professionnel » ou « non
  contrôlé : à demander à l'utilisateur ou à lire dans le règlement ». Le mot « conforme » n'apparaît jamais (testé).

## 5. Mesures sur les règlements réels (rejeu hors ligne, aucune requête)

Rejeu `entreeDepuisDossier` → `construireSynthese` sur `C:\Users\maigr\Dev\_urba-reel\<idu>` (collecte du
02/12/2026, pages PDF en cache `.pages.json`) ; Ascain AI0002 et Bayonne BC0009 depuis les fixtures de
`parcours-banc-2` (`tests/parcours/fixtures/urbanisme/*.json`, `chiffresDepuisSynthese`, sans les pages).
Pages = pages du PDF publié.

### Ascain 64065000AP0350 — PLU 64065_PLU_20230204, zone UC (règlement lu, 13 pages)

| Champ | Résultat | Source |
|---|---|---|
| hauteur_max_m | **7 m**, `egout_ou_acrotere` | Article UC 10, p. 28 : « - 7 mètres à l’égout du toit ou à l’acrotère au droit du point considéré. » ; réserves : secteur UCa 9 m (non applicable), hauteur relative à l'alignement opposé non calculée, hauteurs supérieures admises (UC 10-2-2) |
| emprise_max_pct | **40 %** | Article UC 9, p. 28 |
| recul_limites_m | **prospect « (H - 3) », minimum 3 m** | Article UC 7, p. 27 : « R2 ≥ (H - 3) mini 3 m » ; réserves : implantation sur limite admise sous conditions (3 m de haut) |
| pleine_terre_pct | **35 %** | Article UC 13, p. 32 |
| recul_voie_m | non chiffré : 20 m (axe RD 918), 5 m, 10 m selon la voie | Article UC 6, p. 26 |
| niveaux_max | non chiffré : aucun R+n dans les pages lues | — |
| cos | non chiffré : « Sans objet » | Article UC 14, p. 32 |

**Le « 6 m » n'est PAS une valeur du règlement** : c'est le plafond CALCULÉ par l'enveloppe d'URBA-3 avec le prospect
« (H - 3) » au retrait minimal de 3 m (3 + 3 = 6 m). La hauteur LUE est 7 m (UC 10). Le contrôle retrouve les deux :

Gabarit PARCOURS-MOTEUR-1 (R+1, 7,44 m mesurés, 42,5 × 14 = 595 m², terrain 1 487 m², retrait 3 m) :
- hauteur : 7,44 m > 7 m à l'égout ou à l'acrotère (UC 10, p. 28) → **dépassement à vérifier** (avec la nuance :
  hauteur du gabarit au point le plus haut, règle à l'égout : l'écart réel peut être moindre) ;
- prospect : à H = 7,44 m, il faut 4,44 m des limites ; le gabarit est à 3 m → **dépassement à vérifier** ; message :
  « au retrait minimal de 3 m, ce prospect limite la hauteur à 6 m » ;
- emprise : 595 m² = 40,01 % > 40 % (594,8 m²) → **dépassement à vérifier** (0,2 m² : l'enveloppe M03 ARRONDIT
  594,8 à 595 m², voir constats) ;
- recul sur voie : **non contrôlé** (trois valeurs selon la voie).

### Ascain 64065000AI0002 — même PLU, zone UC (fixture parcours-banc-2)

Mêmes chiffres que AP0350 (7 m UC 10 ; 40 % ; prospect (H - 3) mini 3 m ; 35 % ; recul sur voie non chiffré ;
COS non recherché : fixture sans les pages). Gabarit R+1 7,44 m à 3 m des limites : 2 dépassements à vérifier
(hauteur, prospect), 1 non contrôlé.

### Lyon 3e 69383000EM0156 — PLU-H de la Métropole de Lyon, zone UPr1 (45 pages lues)

| Champ | Résultat | Source / raison |
|---|---|---|
| hauteur_max_m | **non chiffré** | § 2.5, p. 411 : « La hauteur maximale des constructions est indiquée au document graphique. » (plan des hauteurs non lu) |
| niveaux_max | non chiffré | aucun R+n ; la règle des niveaux fixe des MINIMUMS (niveau courant ≥ 2,75 m, rez-de-chaussée ≥ 3,50 m, p. 412) |
| emprise_max_pct | **non chiffré** | § 2.4, p. 410 : « En l’absence d’indication graphique, l’emprise au sol n’est pas réglementée. » → raison : non réglementée SAUF indication du document graphique |
| recul_voie_m | **0 m** (à l'alignement, « limite de référence ») | § 2.1, p. 405 |
| recul_limites_m | **implantation sur limite** (ordre continu d'une limite latérale à l'autre, bande principale 30 m) | § 2.2, p. 407 ; exceptions chiffrées 4 m en réserve |
| pleine_terre_pct | non chiffré : article lu, aucun pourcentage | Chapitre 3, p. 414 |
| cos | non chiffré | aucun COS cité |

Conclusion : la hauteur de Lyon n'est pas dans le texte ; elle ne peut venir que du plan des hauteurs (document
graphique) ou de l'utilisateur. Rien n'est inventé ; le contrôle renvoie « non contrôlé : à demander à l'utilisateur
ou à lire dans le règlement ».

### Bayonne 64102000BC0009 — PLU 64102, zone UBe

Règlement « 64102_reglement_20250927.pdf » non collecté (collecte web PARTIELLE de parcours-banc-2 ; le texte n'est
ni dans `_urba-reel` ni dans les fixtures). Les 7 champs sont non chiffrés avec la raison « règlement écrit non lu » ;
le contrôle produit UNE alerte « Gabarit non contrôlé ». Mesure à refaire après collecte du PDF (`collecter-reel.mjs`
sur le PC).

### Bilan des mesures

| Parcelle | Chiffrés | Non chiffrés | Hauteur |
|---|---|---|---|
| Ascain AP0350 (UC) | 4 (hauteur, emprise, prospect, pleine terre) | 3 (voie : 3 valeurs ; niveaux : absents ; COS : sans objet) | 7 m égout/acrotère, lue |
| Ascain AI0002 (UC) | 4 | 3 | 7 m, lue |
| Lyon EM0156 (UPr1) | 2 (voie 0 m, sur limite) | 5 | au document graphique |
| Bayonne BC0009 (UBe) | 0 | 7 | règlement non collecté |

## 6. Tests

Lancés dans la copie (`node --experimental-transform-types --no-warnings --import
./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <fichier>`), un fichier par appel :

- nouveau : `_shared/urbanisme/chiffres.test.ts` — 9/9.
- `_shared/urbanisme` sans modification : synthese 4, rejeu 4, regles 8, regles-urba3 3, enveloppe 3,
  enveloppe-urba2 6, enveloppe-urba3 4, gabarit 4, document 4, graphiques 4, oap 4, procedures 4, risques 6,
  risques-portee-point 3, voirie 4 — tous passés.
- chat et contrat (lisent `synthese_urbanisme` / `contraintes_reglementaires`) : agent/urbanisme 5,
  urbanisme-golden 11, mission-carte-golden 11, agent/mission-carte-reel 8, agent/mission-carte-documents 9,
  agent/banque-declenchement-1-phase2 13, phase3 10, agent/faisabilite-variantes-1 12, _shared/conversation/blocs 12,
  `src/spaces/copilot/results/apiResultModel.urbanisme.test.ts` 2 (`scripts/crochets-tests.mjs`) — tous passés.
- `tsc --noEmit --strict` sur chiffres.ts, synthese.ts, bloc.ts : aucune erreur.

## 7. Limites

- Pages d'Ascain dans les tests : la reconstitution `_data/ascain-uc-articles.json` est décalée d'une page
  (UC 10 : p. 29) sur le PDF publié (p. 28). Les mesures du § 5 utilisent le PDF ; les tests, la reconstitution.
  Elle ne contient pas l'article UC 14 (COS) : testé sur l'extrait réel de la p. 32.
- La lecture complémentaire (« H ≤ 9 m », COS) est faite dans `chiffres.ts`, pas dans `regles.ts` : `regles` et
  l'enveloppe ne la voient pas encore (choix pour ne rien changer aux sorties existantes).
- Prospect contrôlé avec la hauteur TOTALE du gabarit (la règle se calcule point par point, sur la différence
  d'altitude) : majorant, signalé dans le message.
- Hauteur du gabarit prise au point le plus haut par défaut ; la règle d'Ascain est à l'égout / acrotère : le
  dépassement est « à vérifier », l'écart réel peut être moindre (nuance écrite dans l'alerte).
- Tolérance de comparaison 0,005 : 595 m² contre 594,8 m² est signalé.
- Pas de lecture du document graphique (plan des hauteurs de Lyon, polygones d'implantation).
- Minimums de hauteur d'étage (Lyon : 2,75 m / 3,50 m) observés mais non chiffrés (hors du périmètre demandé).

## 8. Constats (hors périmètre, non corrigés)

- `enveloppe.ts` arrondit l'emprise plafond au m² le plus PROCHE (594,8 → 595 m² à Ascain) : un plafond devrait être
  arrondi vers le bas. Le Studio dessine alors 595 m², 0,2 m² au-dessus des 40 %.
- M03 (`limites`) présente « hauteur plafonnée à 6 m » comme première limite ; c'est un plafond calculé par le
  prospect au retrait minimal, pas la valeur du règlement (7 m, UC 10). Les deux sont désormais séparés : valeur lue
  dans `chiffres.hauteur_max_m`, calcul dans le contrôle.

## 9. À raccorder (autres conversations / autres fichiers)

1. **M03 (mission, `_shared/mission-carte/**`)** : ajouter à la sortie `donnees.M03` le champ `chiffres`
   (`synthese.chiffres`, ou `chiffresDepuisSynthese(synthese)` pour une synthèse déjà stockée) — notamment
   `hauteur_max_m.valeur`, `.reference`, `.source` et `recul_limites_m.formule/prospect` — à côté de `enveloppe`.
2. **Studio / pont (PARCOURS-MOTEUR-1, PARCOURS-PONT-1)** : après calcul du gabarit, appeler
   `controlerGabarit(chiffres, { niveaux, hauteurs_niveaux_m | hauteur_totale_m, emprise_m2, surface_terrain_m2,
   recul_limites_m, recul_voie_m })` et afficher `alertes` (aucune correction silencieuse).
3. **Chat (`copilot-chat/**`)** : `executerSyntheseUrbanisme` renvoie déjà toute la synthèse (`data: { ...s }`) : le
   modèle reçoit `chiffres` sans changement de code ; ajouter aux consignes : « cite `chiffres` (article, page) ;
   un champ absent → pose la question à l'utilisateur ». Lot D-2 de PARCOURS-COMPLET-1 (hauteur saisie) : la
   question naît de `non_chiffres` (Lyon : hauteur au document graphique).
4. **Bloc `contraintes_reglementaires`** : le validateur (`_shared/conversation/blocs.ts`) refuse les clés
   inconnues ; afficher les alertes du contrôle demande d'étendre le contrat (hors périmètre).
5. **regles.ts** : intégrer « H ≤ 9 m » / « Hmax » pour que l'enveloppe en profite (golden à revalider alors).
6. **enveloppe.ts** : arrondi du plafond d'emprise vers le bas (constat § 8).
7. **Bayonne** : collecter le règlement 64102_reglement_20250927.pdf puis relancer la mesure.

## 10. Décisions prises

- `chiffres` est un champ FACULTATIF de la synthèse, calculé en plus : aucune sortie existante ne change.
- Une valeur au statut `a_verifier` (renvoi dans sa phrase) n'est PAS chiffrée : elle est listée dans
  `valeurs_citees` avec la raison (règle d'Albé : en cas de condition, on questionne).
- Prospect sans minimum : `recul_limites_m.valeur = null`, formule conservée ; le contrôle calcule la distance.
- Les valeurs de l'enveloppe (calculées) ne sont pas recopiées dans `chiffres` (lues seulement).
- Règlement non lu : une seule alerte au contrôle.

## 11. Commandes (PowerShell)

```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 log --oneline -3 urba-chiffres-1
git -C C:\Users\maigr\Dev\mimmoza-front-v2 diff --stat mpp-integration-18 urba-chiffres-1
# Tests, dans un dossier séparé (le dossier principal reste sur main) :
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add C:\Users\maigr\Dev\mimmoza-front-v2-uc1 urba-chiffres-1
cd C:\Users\maigr\Dev\mimmoza-front-v2-uc1
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/urbanisme/chiffres.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/urbanisme/synthese.test.ts
```

## 12. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS immobilier, Supabase Edge Functions en Deno/TypeScript). Dépôt mimmoza-front-v2,
branche proposée « urba-chiffres-1 » (depuis mpp-integration-18, 4c572b59), un commit de code + ce journal.

CE QUI A ÉTÉ FAIT :
- Nouveau module pur supabase/functions/_shared/urbanisme/chiffres.ts :
  · chiffresUrbanisme({ regles, non_resolues, pages?, document?, reglement_non_lu? }) → ChiffresUrbanisme :
    hauteur_max_m { valeur, reference: egout|acrotere|egout_ou_acrotere|faitage|absolue|non_precisee, source },
    niveaux_max { valeur, notation « R+2+attique », attique, combles }, emprise_max_pct, recul_voie_m { mesure },
    recul_limites_m { valeur (minimum) | null, type fixe|prospect|implantation_sur_limite, formule, prospect
    { diviseur, soustrait_m } }, cos, pleine_terre_pct ; chaque champ : source { document, article, page,
    extrait, lien }, origine regle_extraite|lecture_complementaire, reserves[]. Champ null si non lu ;
    non_chiffres[] { champ, raison, article, page, extrait, valeurs_citees }.
  · chiffresDepuisSynthese(synthese) pour une synthèse déjà stockée (sans pages).
  · controlerGabarit(chiffres, gabarit) → { alertes[{ champ, nature: depassement_a_verifier|non_controle|
    information, message, valeur_projet, valeur_reglement, source }], depassements, non_controles,
    hauteur_gabarit_m, message, mention }. Ne dit jamais « conforme ».
- synthese.ts : champ facultatif `chiffres` ajouté à SyntheseUrbanisme, calculé en fin de construireSynthese.
  Aucune autre sortie modifiée.
- Tests : chiffres.test.ts (9). Tous les tests existants de _shared/urbanisme, du chat (urbanisme, goldens,
  mission-carte, banque) et du contrat des blocs passent sans modification.

MESURES (règlements réels) : Ascain UC → hauteur 7 m égout/acrotère (UC 10 p. 28), emprise 40 %, prospect
(H - 3) mini 3 m (UC 7 p. 27), pleine terre 35 % ; recul voie non chiffré (20/5/10 m) ; le R+1 de 7,44 m du
Studio déclenche « dépassement à vérifier » (hauteur) et, à 3 m des limites, le prospect exige 4,44 m.
Le « 6 m » de M03 est un plafond CALCULÉ (prospect au retrait minimal), pas une valeur lue.
Lyon UPr1 → hauteur au document graphique (§ 2.5 p. 411) : non chiffrée. Bayonne UBe → règlement non collecté.

À FAIRE AILLEURS : M03 doit transmettre synthese.chiffres ; le Studio / pont doit appeler controlerGabarit et
afficher les alertes ; consignes du chat : citer chiffres, questionner l'utilisateur sur non_chiffres ; étendre le
contrat du bloc contraintes_reglementaires pour afficher les alertes ; arrondi vers le bas du plafond d'emprise
dans enveloppe.ts ; intégrer « H ≤ 9 m » dans regles.ts ; collecter le règlement de Bayonne.

RÈGLES : aucune valeur inventée (lue avec article et page, sinon absente et question à l'utilisateur) ;
urbanisme toujours « à vérifier par un professionnel » ; pas de push, pas de déploiement, aucune dépense.
```
