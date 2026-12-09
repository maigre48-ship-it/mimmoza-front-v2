# MISSION-M07-1 — journal (09/12/2026)

Branche `mission-m07-1`, créée depuis `parcours-integration-2` (083e4b4f). C'est une PROPOSITION : pas de push, aucun
déploiement, aucune dépense, aucune branche existante modifiée, dossier principal du site laissé sur `main`. Aucun fichier
de PARCOURS-AFFICHAGE-1 (`src/spaces/copilot/rendu/**`, `ContraintesReglementaires.tsx`) ni de PARCOURS-BANC-4
(`scripts/parcours`, `tests/parcours`) modifié.

Tout le nouveau comportement est derrière l'interrupteur **`COPILOT_MISSION_M07=actif`** (ÉTEINT par défaut ; seule la
valeur exacte « actif » l'allume). Éteint : catalogue, devis, configurateur, goldens et sorties identiques (testé).

| Commit | Contenu |
|---|---|
| `f30f69ba` | code : grille 2026-12-c, configurateur, outil `mission_carte`, `agent/mission-m07.ts`, route de fond, index.ts (1 ligne), dossierMoteur / pontProjet |
| `bfc52852` | tests (14 nouveaux) + sortie réelle figée du moteur (fixture) |
| (ce commit) | ce journal + correctif de la COPIE LOCALE du banc (`MISSION-M07-1-banc-copie.patch`, documentation seulement) |

Aucun golden modifié (registre-golden 17/17, mission-carte-golden 11/11, urbanisme-golden 11/11 sans régénération) : pas
de commit « GOLDEN À VALIDER PAR ALBÉ ».

## 1. Prix (aucun prix changé)

- Grille candidate `grille-2026-12-b.ts` : ne parle QUE de M17 / M18 (aucun prix pour M07).
- Catalogue actif (`catalogue.ts`, VERSION_GRILLE `2026-12-b`) : **M07 = 49 € HT = 490 jetons**, prix « validés par Albé le
  01/12/2026 » (MISSION-A-LA-CARTE § 4.2), statut « bientot ».
- La grille ouverte par l'interrupteur, **2026-12-c** (`_shared/billing/grille-m07.ts`), reprend ce prix TEL QUEL. Un test
  vérifie que TOUTES les lignes du catalogue (euros et jetons) sont identiques à la grille active ; seule la ligne M07
  diffère, hors prix (statut, libellé, mention).
- Devis mesurés : M07 seul (prérequis ajoutés M01, M03, M06) = 90 + 190 + 490 + 490 = **1 260 jetons** ; pack Faisabilité
  + M07 = 1 190 + 490 = **1 680 jetons**.
- Le prix de 49 € a été validé pour « Maquette 3D et volumétrie » ; le travail `dossier-projet` livre aussi plans, IFC et
  DPGF (M08 149 €, M09 149 €, M12b 149 € dans la grille, encore « bientôt »). **Décision D-M07-1 ci-dessous.**

## 2. AVANT → APRÈS

### 2.1 Grille candidate 2026-12-c (NOUVEAU `_shared/billing/grille-m07.ts`)

AVANT (catalogue actif)
```ts
{ code: 'M07', libelle: 'Maquette 3D et volumétrie', groupe: 'conception', prixHT: 49, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: false, dependances: [ob('M06'), ob('M03')] },
```
APRÈS (grille 2026-12-c, lue SEULEMENT interrupteur allumé ; catalogue.ts inchangé)
```ts
{ ...m, libelle: 'Conception 3D, plans, IFC et DPGF par le moteur', statutOffre: 'disponible', mentionProfessionnel: true }
// prix 49 €, nature, exécutant « moteur », dépendances M06 + M03 obligatoires : INCHANGÉS ; packs : ceux de la grille active
```
Le bloc SQL de 2026-12-c n'est écrit dans aucune migration : le devis est calculé côté serveur depuis le code (la base ne
relit ni le statut ni l'empreinte). À ajouter à une migration seulement si Albé rend 2026-12-c ACTIVE.

### 2.2 Configurateur (`_shared/mission-carte/configurateur.ts`)

Toutes les fonctions prennent une grille en DERNIER paramètre FACULTATIF ; sans elle : appel d'avant, résultat identique
(tests du configurateur et du front inchangés et verts).

AVANT
```ts
export function devisDeSelection(selection, options: { maintenant: number; impossibles?: readonly ModuleImpossible[] }): DevisMission {
  …
  return calculerDevisMission(trier(…).map((code) => ({ code })), { maintenant: options.maintenant, etats });
}
```
APRÈS
```ts
export function devisDeSelection(selection, options: { maintenant: number; impossibles?: readonly ModuleImpossible[]; grille?: GrilleMission }): DevisMission {
  …
  const g = options.grille;
  return calculerDevisMission(trier(…).map((code) => ({ code })), {
    maintenant: options.maintenant, etats,
    ...(g ? { catalogue: { modules: g.modules, packs: g.packs, version: g.version } } : {}),
  });
}
```
Même principe pour `etatOffre`, `cochable`, `prixModuleJetons`, `prerequis`, `phrasePrerequis`, `basculerModule`,
`grilleAJour`, `blocConfigurateur` (`grille?` → version et empreinte de la grille dans le bloc), `modulesParGroupe`.
Nouveau : `grilleDuBloc(bloc)` → 2026-12-c si le bloc la désigne exactement (version + empreinte), sinon la grille active.

### 2.3 Outil `mission_carte`, mode réel (`copilot-chat/agent/mission-carte.ts`)

AVANT
```ts
const impossibles = reel.impossibles;
… blocConfigurateur({ …, selection, impossibles, soldeJetons: solde });
const devis = devisDeSelection(bloc.selection, { maintenant: o.maintenant, impossibles });
… (valider) const devis = devisDeSelection(validation.selection, { maintenant: o.maintenant, impossibles });
```
APRÈS
```ts
const grilleDe = (sel) => (reel.m07 && sel.includes('M07') ? grilleM07() : undefined);
const options = (g) => (g ? { grille: g, impossibles: impossiblesM07 } : { impossibles: impossiblesBase });
… blocConfigurateur({ …, selection, soldeJetons: solde, ...options(g) });
const devis = devisDeSelection(bloc.selection, { maintenant: o.maintenant, ...options(g) });
… (valider) const gv = reel.m07 && validation.versionGrille === VERSION_GRILLE_M07 ? grilleM07() : undefined;
const devis = devisDeSelection(validation.selection, { maintenant: o.maintenant, ...options(gv) });
```
Règle : la grille 2026-12-c n'est employée que si l'interrupteur est allumé ET que la sélection contient M07. Toute autre
mission (pack Faisabilité, documents…) reste chiffrée dans la grille active, à l'octet près, même interrupteur allumé
(test « allumé sans M07 = sortie identique »). Interrupteur éteint, une validation 2026-12-c est recalculée dans la grille
active → refus « La grille de prix a changé » avant toute réservation (R1).

### 2.4 Ouverture et préalables (NOUVEAU `copilot-chat/agent/mission-m07.ts`)

- `avecMissionM07(deps, lire)` : éteint (ou sans mode réel) → MÊME objet rendu. Allumé → `reel.m07 = { raisonImpossible }`
  et préalable M07 ajouté aux préalables existants (M06, M13 gardés).
- `raisonM07Impossible` — M07 « impossible ici » (jamais vendu pour rien), dans cet ordre :
  | Manque | Raison affichée |
  |---|---|
  | `COPILOT_MISSION_ASYNC=actif` (ou mode de fond absent) | exécution en tâche de fond non ouverte sur ce serveur |
  | `COPILOT_MISSION_FOND_SECRET` ≥ 32 caractères | reprise planifiée des missions non configurée sur ce serveur |
  | `COPILOT_MISSION_MOTEUR_DOSSIER=actif` | service moteur (maquette, plans, IFC, DPGF) non branché sur ce serveur |
  | `PROJET_CORE_ACCEPTER_V2=1` | enregistrement du projet (version sans bâtiment) pas encore ouvert sur ce serveur |
- `prealableM07` (avant tout démarrage, chat ET route planifiée) : parcelle identifiée (M01), programme livré (M06),
  demande `dossier-projet` constructible ; sinon panne MOTIVÉE (« préalable de M07 : … »), rien de montré → remboursé.
- `mission-fond.ts` (route planifiée) : `prealables: { ...prealablesReels(…), ...prealablesM07(d.lire) }` ({} éteint).
- `index.ts` : une ligne — `avecMissionM07(avecMissionDeFond(dependancesReelles({…}), {…}), (k) => Deno.env.get(k))`.

### 2.5 Exécutant M07 (`_shared/mission-file/dossierMoteur.ts`, `pontProjet.ts`) — défaut trouvé par la chaîne complète

Défaut : en tâche de fond, le point de reprise ne garde pas les blocs des modules livrés (`bornerPoint`). Quand le moteur
finit (tranche suivante), M07 ne retrouvait plus le bloc de contraintes de M03 : le bloc « Contrôle du gabarit »
(`contraintes_reglementaires` + `alertesGabarit`) DISPARAISSAIT (les alertes restaient dans le Markdown). Les tests de
PARCOURS-INTEGRATION-2 appelaient `finaliser` directement, avec les blocs : le défaut n'y apparaissait pas.

AVANT
```ts
const blocCg = cg ? blocControleGabarit((c.livres.get('M03')?.blocs ?? []).find((x) => x.type === 'contraintes_reglementaires'), cg.controle, cg.objet) : null;
```
APRÈS (interrupteur COPILOT_MISSION_M07 ; éteint : identique)
```ts
// enfiler : en-tête du bloc M03 (document, date de consultation, zone — AUCUNE règle) gardé dans le pont
if (missionM07Active(a.lire)) { const entete = enteteBlocM03(c.livres.get('M03')?.blocs); if (entete) … ecrirePont(…, { ...p, enteteM03: entete }); }
// finaliser
const blocM03 = (c.livres.get('M03')?.blocs ?? []).find((x) => x.type === 'contraintes_reglementaires')
  ?? (cg && missionM07Active(a.lire) ? (await lirePont(a.db, a.identite)).enteteM03 ?? undefined : undefined);
const blocCg = cg ? blocControleGabarit(blocM03, cg.controle, cg.objet) : null;
```
`EtatPont.enteteM03?` ajouté (facultatif).

## 3. Interrupteur

| Variable | Défaut | Lue par | Effet allumé |
|---|---|---|---|
| `COPILOT_MISSION_M07=actif` | éteint | copilot-chat (outil `mission_carte`, route planifiée, exécutant M07) | § 2.1 à 2.5 |

M07 ne s'exécute réellement qu'avec, en plus : `COPILOT_MISSION_ASYNC=actif`, `COPILOT_MISSION_FOND_SECRET` (≥ 32
caractères, + Vault `mission_fond_secret`), `COPILOT_MISSION_MOTEUR_DOSSIER=actif`, `PROJET_CORE_ACCEPTER_V2=1`
(PARCOURS-INTEGRATION-1) ; conseillé : `COPILOT_URBA_CHIFFRES=actif` (alertes de gabarit, PARCOURS-INTEGRATION-2). Sans
eux, M07 est affiché « impossible ici » avec la raison.

## 4. Dépendances (ce qu'il faut AVANT d'allumer)

1. **Interface (PARCOURS-AFFICHAGE-1, non fait ici)** : `ConfigurateurMission.tsx` appelle les fonctions partagées SANS
   grille : avec un bloc 2026-12-c, il affiche « La grille de prix a changé » et M07 « Bientôt ». Changement attendu :
   `const g = grilleDuBloc(bloc)` puis passer `g` en dernier argument à `etatOffre`, `basculerModule`, `devisDeSelection`
   (`{ …, grille: g }`), `prixModuleJetons`, `phrasePrerequis`, `modulesParGroupe`, `grilleAJour`. Les missions SANS M07
   n'en ont pas besoin (bloc de la grille active, inchangé).
2. **Serveur** : interrupteurs du § 3 (mise en production : AUTRE conversation).
3. **Service moteur** allumé sur le PC d'Albé (Studio `parcours-moteur-1`, 081dee1) ; sinon M07 attend 24 h puis est
   remboursé.
4. Grille : 2026-12-c n'est PAS la grille active ; la rendre active = décision D-M07-2.

## 5. Sécurité et facturation

- Prix jamais lu dans le navigateur ni le modèle : le serveur recalcule le devis ; la grille 2026-12-c n'est acceptée que
  si l'interrupteur est allumé ET que la validation la désigne (version + empreinte).
- Jamais vendu pour rien : M07 « impossible ici » tant que tâche de fond / moteur / cœur de projet ne sont pas branchés.
- Jamais d'échec silencieux (règle d'Albé : remboursé seulement si rien n'a été montré) — testé :
  | Cas | Résultat |
  |---|---|
  | moteur pas pris en charge | « en attente du moteur — … » (état visible, rien débité), à chaque tranche |
  | 24 h sans prise en charge | panne « n'a pas pris ce travail en 24 h » → M07 remboursé (490 jetons), reste dû |
  | moteur en échec | panne avec la raison du moteur → remboursé |
  | préalable manquant | « préalable de M07 : … » → remboursé, RIEN déposé dans la file |
  | coupure après le résultat, avant le débit | relivré sans nouveau calcul, débité UNE fois |
- Identité : exécutant long au nom de la mission (propriétaire), file moteur serveur (PARCOURS-INTEGRATION-1, inchangé).
- Contrôle du gabarit : jamais « conforme » (vérifié), jamais corrigé automatiquement.

## 6. Chaîne complète vérifiée (moteur SIMULÉ, sortie réelle figée)

`_shared/mission-file/missionM07.test.ts`, en tâche de fond (`avancerTranche`, port de facturation en mémoire = règles des
RPC MC-0). Modules edge : sorties RÉELLES figées de l'essai PARCOURS-COMPLET-1 (Ascain AP0350, repli ECLN) + `chiffres`
réels du rejeu d'Ascain (PARCOURS-INTEGRATION-2). M07 : VRAI exécutant + pont + file sur faux client. Moteur SIMULÉ :
`__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json` = valeurs ÉCRITES dans le journal PARCOURS-MOTEUR-1
(42,5 × 14 m R+1 collectif, SDP 1 190 m², SHAB 944,95 m², 7,44 m mesurés, 16 logements estimés / 15 dessinés, DPGF 18 lots
2 048 570 € HT + 102 429 € d'aléas, 5 %). **Le détail des 18 lots n'a pas été conservé par PARCOURS-MOTEUR-1 : il est
ABSENT (jamais reconstitué)** ; le site reprend alors la DPGF en un seul poste et le dit.

| Tranche | Résultat |
|---|---|
| 1 (chat) | réservation 1 680 jetons ; M01, M03, M04, M05, M06, M13 livrés et débités ; M07 : projet + version SANS bâtiment écrits, travail `dossier-projet` déposé (programme 1 190 m² / 16 logements, parcelle AP0350, hauteur LUE 7 m, retrait 3 m ; aucun gabarit côté site) |
| 2 (+1 min) | « en attente du moteur — … » ; rien débité ; aucun second dépôt |
| 3 (moteur fini) | M07 livré, 490 jetons débités une fois ; mission close : 1 680 débités, 0 remboursé |

Second bilan (Ascain, DPGF du moteur) :

| | Bilan de M13 (ratio) | DPGF, foncier constant | DPGF, à rebours |
|---|---|---|---|
| Base travaux | 2 201 500 € | 2 048 570 € | 2 048 570 € |
| Coût total | 3 320 485 € | 3 165 317 € | 3 320 485 € |
| Résultat | 728 887 € | 884 055 € | 728 887 € |
| Charge foncière admissible | 167 076 € | 167 076 € | **315 773 €** |

Le bilan de M13 n'est pas remplacé (bouton « Retenir ce bilan »). Alertes de gabarit (avec `COPILOT_URBA_CHIFFRES`) :
**3 dépassements à vérifier** — hauteur 7,44 m > 7 m (UC 10, p. 28) ; emprise 595 m² = 40,01 % > 40 % (UC 9, p. 28) ;
prospect (H − 3) : 4,44 m exigés, 3 m au gabarit (UC 7, p. 27) — et 1 non contrôlé (recul sur voie, UC 6, p. 26).
Avertissement dit : « VRD et aménagements extérieurs : sans le détail des lots … double compte possible ».

## 7. Banc (copie locale de `parcours-banc-3`, bd24ca80)

`scripts/parcours` et `tests/parcours` extraits dans `/tmp` (NON versionnés). Le banc ne savait pas rejouer M07 : il
chiffre la mission dans la grille active (M07 « hors mission »). Adaptation de MA COPIE seulement
(`MISSION-M07-1-banc-copie.patch`, `banc.ts` seulement ; vérifié : s'applique sur bd24ca80 et redonne la copie mesurée) : en mode « interrupteurs allumés », si la branche porte
`grille-m07.ts`, devis dans la grille 2026-12-c, préalable M07, et M07 rejoué par le VRAI exécutant + moteur SIMULÉ (sortie
figée ci-dessus) pour **Ascain AP0350 seulement** ; autres parcelles : « NON REJOUABLE » (aucune sortie du moteur figée).
`banc-grille.ts` (notation) NON modifié. `tests/parcours/banc.test.ts` sur la copie : **12 / 12** (planchers communs).

| Mesure | Production actuelle | Interrupteurs allumés |
|---|---|---|
| `parcours-integration-2` (083e4b4f), banc d'origine | 46 | 54 |
| `mission-m07-1`, banc d'origine (ne connaît pas l'interrupteur) | 46 | 54 |
| **`mission-m07-1`, copie adaptée** | **46** (interrupteur éteint) | **65,45** |

Blocs qui changent (allumés) : **B7 0 → 10** (M07 commandé dans la mission sur son programme) ; **B8 6 → 7,2** (atteints
1 / 5 : M07) ; **B12 6 → 6,25** (9 / 16 modules du parcours commandables). Inchangés : B9 = 1 (la grille ne crédite que
M12a → M13 ; la DPGF de M07 → second bilan n'est pas reconnue), B13 = 0 (M07 noté « PC d'Albé requis », exécutant
« moteur »). Note : la règle du banc note « PC d'Albé requis » un module moteur NON REJOUABLE (Ascain AI0002, Lyon) comme
un module livré sur le PC ; B7 / B8 sont acquis par AP0350, réellement rejoué.

## 8. Tests

Lancés dans la copie (`node --experimental-transform-types --no-warnings --import
./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <fichier>`), un fichier par appel.

Nouveaux (14) :
- `_shared/billing/grille-m07.test.ts` — 3/3 (interrupteur ; 2026-12-c = grille active sauf M07, aucun prix changé ;
  `grilleDeVersion`).
- `copilot-chat/agent/mission-m07.test.ts` — 5/5 (éteint = même objet ; allumé sans M07 = sortie identique ; M07 chiffré
  490 jetons + bloc lisible par le navigateur avec `grilleDuBloc` ; « impossible ici » × 4 raisons ; validation 2026-12-c
  éteint → grille active ; préalables).
- `_shared/mission-file/missionM07.test.ts` — 6/6 (devis ; chaîne complète ; coupure sans double débit ; moteur absent
  24 h ; échec du moteur + préalable manquant ; éteint → refus sans réservation).

Existants, SANS modification (tous passés) : billing `catalogue-table` 10, `grille-2026-12-b` 7 (+4 sautés),
`integration14-packs` 3, `mission` 21, `tarifsFonctionnalites` 4 ; mission-carte `configurateur` 7, `execution` 8,
`parcelleCadastrale` 10, `port-supabase` 10 ; mission-file `fond` 3, `identite` 3, `tranche` 6 ; parcours-integration-1/2
`parcoursIntegration` 5, `parcoursIntegration2` 4, `agent/parcours-integration-1` 4, `agent/parcours-integration-2` 6,
`parcours-mission-1` 14 ; agent `mission` 48, `mission-carte` 5, `-documents` 9 (+4 sautés), `-interrupteur` 3, `-reel` 8,
`-tick` 2, `mission-fond` 6, `vis17-parcours` 5 ; banque `banque-declenchement-1` 14, `-phase2` 13, `-phase3` 10 ;
`branchements-chat-1-chaine` 12, `-allume` 5, `-eteint` 2 ; `blocs` 12 ; moteur `fileMoteur` 4, `fileMoteurServeur` 3 ;
projet `pontMission` 8, `graphe` 7 ; front `rendu/configurateur` 6, `rendu/configurateurPrix` 3 ; goldens
`registre-golden` 17, `mission-carte-golden` 11, `urbanisme-golden` 11.
(Premiers lancements en échec = copie partielle : `supabase/migrations`, `migrations_rollback`, `src` ajoutés au
sparse-checkout, puis relancés verts.)

`taille-deploiement` 5/5 : copie déployée de copilot-chat **3 544 563 → 3 550 130 octets** (+5 567 ; 246 → 248 fichiers),
sous 4 000 000.

tsc ciblé (`--strict`, déclaration minimale de `Deno`) : les 8 fichiers modifiés / créés et leurs imports, puis les 3
fichiers de test (types Node) : **0 erreur**.

## 9. Décisions à prendre (Albé)

- **D-M07-1 — prix de M07.** Aujourd'hui 49 € HT (490 jetons), prix validé le 01/12 pour « Maquette 3D et volumétrie ».
  Le travail livre aussi plans, IFC et DPGF + second bilan. Options : (a) garder 49 € (grille 2026-12-c telle quelle,
  recommandé pour l'ouverture : aucun prix changé) ; (b) une nouvelle grille avec un prix « dossier projet » (par ex. la
  somme M07 + M08 + M09 + M12b = 49 + 149 + 149 + 149 = 496 €, ou un forfait) — à décider, rien n'est écrit ; dans ce cas
  M08, M09, M12b devraient être marqués « inclus dans M07 » pour ne pas faire payer deux fois.
- **D-M07-2 — rendre 2026-12-c active** (catalogue.ts + migration SQL `catalogueEnSql(grilleM07())`) ou garder l'ouverture
  derrière l'interrupteur. Recommandation : interrupteur d'abord, après le lot d'interface (§ 4.1).
- **D-M07-3 — libellé** « Conception 3D, plans, IFC et DPGF par le moteur » et mention « à valider par un professionnel »
  (passée à oui pour M07) : à confirmer.
- **D-M07-4 — banc** (pour PARCOURS-BANC) : reprendre l'adaptation de `MISSION-M07-1-banc-copie.patch` ; B9 pourrait
  créditer « DPGF de M07 → second bilan » (aujourd'hui seulement M12a → M13) ; noter « non rejouable » plutôt que « PC » un
  module moteur sans sortie figée.
- **D-M07-5 — détail par lot** : relancer une fois le moteur sur Ascain AP0350 et FIGER sa sortie complète (`parLot`) pour
  supprimer la note « double compte possible » des VRD / extérieurs dans les tests.

## 10. Commandes (PowerShell)

```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 log --oneline -4 mission-m07-1
git -C C:\Users\maigr\Dev\mimmoza-front-v2 diff --stat parcours-integration-2 mission-m07-1
# Tests, dans un dossier séparé (le dossier principal reste sur main) :
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add C:\Users\maigr\Dev\mimmoza-front-v2-m07 mission-m07-1
cd C:\Users\maigr\Dev\mimmoza-front-v2-m07
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/billing/grille-m07.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/mission-m07.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/mission-file/missionM07.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/mission-carte-golden.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts
# (taille-deploiement demande node_modules : lancer après « npm ci » dans ce dossier)
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/taille-deploiement.test.ts
# Banc adapté (copie locale) : extraire le banc de parcours-banc-3 puis appliquer le correctif documenté
git archive -o $env:TEMP\banc-3.tar bd24ca80 scripts/parcours tests/parcours
tar -xf $env:TEMP\banc-3.tar
git apply docs/mon-petit-promoteur/MISSION-M07-1-banc-copie.patch   # copie locale : NE PAS committer
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts --mode allumes
```
Mise en production (AUTRE conversation, après le lot d'interface) : `supabase secrets set COPILOT_MISSION_M07=actif` (avec
les interrupteurs du § 3). Retour arrière : `supabase secrets unset COPILOT_MISSION_M07` (M07 redevient « bientôt » ; une
mission déjà lancée avec M07 continue avec son devis enregistré).

## 11. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS immobilier, Supabase Edge Functions Deno/TypeScript). Dépôt mimmoza-front-v2, branche
proposée « mission-m07-1 » depuis « parcours-integration-2 » (083e4b4f). Pas de push, pas de déploiement.

BUT : ouvrir dans la mission à la carte le module M07 « Conception 3D, plans, IFC et DPGF par le moteur » (le travail
« dossier-projet » du service moteur, exécutant long existant _shared/mission-file/dossierMoteur.ts), derrière
l'interrupteur COPILOT_MISSION_M07=actif (éteint par défaut ; éteint = catalogue, devis, goldens identiques).

FAIT :
1. _shared/billing/grille-m07.ts (NOUVEAU) : grille candidate 2026-12-c = grille active sauf M07 (disponible, libellé
   ci-dessus, mention professionnel). PRIX INCHANGÉ : 49 € HT = 490 jetons (catalogue actif). missionM07Active, grilleM07,
   empreinteGrilleM07, grilleDeVersion.
2. _shared/mission-carte/configurateur.ts : paramètre facultatif `grille` (dernier) sur etatOffre, cochable,
   prixModuleJetons, prerequis, phrasePrerequis, basculerModule, devisDeSelection, grilleAJour, blocConfigurateur,
   modulesParGroupe ; grilleDuBloc(bloc). Sans grille : comportement d'avant.
3. copilot-chat/agent/mission-carte.ts : ModeReelMissionCarte.m07? ; grille 2026-12-c seulement si interrupteur allumé
   ET M07 dans la sélection ; validation 2026-12-c relue seulement interrupteur allumé.
4. copilot-chat/agent/mission-m07.ts (NOUVEAU) : avecMissionM07 (même objet si éteint), raisonM07Impossible (tâche de
   fond, secret de la route, moteur, PROJET_CORE_ACCEPTER_V2), prealableM07, prealablesM07 ; branché dans index.ts
   (une ligne) et dans la route planifiée (mission-fond.ts).
5. dossierMoteur.ts / pontProjet.ts : en-tête du bloc M03 gardé dans le pont (EtatPont.enteteM03) pour que le bloc
   « Contrôle du gabarit » survive en tâche de fond (défaut trouvé par la chaîne complète).
6. Tests : grille-m07 3, agent/mission-m07 5, mission-file/missionM07 6 (chaîne Ascain : moteur simulé = sortie figée
   PARCOURS-MOTEUR-1, détail par lot absent) ; tous les tests de mission, parcours-integration-1/2, goldens,
   taille-deploiement (3 550 130 octets) verts sans modification ; tsc ciblé 0 erreur.
7. Banc (copie locale adaptée, non versionnée) : production 46 / allumés 54 → 46 / 65,45 (B7 +10, B8 +1,2, B12 +0,25).

RESTE À FAIRE :
- Interface (ConfigurateurMission.tsx) : passer grilleDuBloc(bloc) aux fonctions partagées (sinon « grille changée »).
- Décisions Albé : D-M07-1 prix (49 € ou prix « dossier projet »), D-M07-2 rendre 2026-12-c active, D-M07-3 libellé,
  D-M07-4 banc (B9, notation non rejouable), D-M07-5 figer une sortie moteur complète (parLot).
- Production : COPILOT_MISSION_M07=actif + COPILOT_MISSION_ASYNC, COPILOT_MISSION_FOND_SECRET,
  COPILOT_MISSION_MOTEUR_DOSSIER, PROJET_CORE_ACCEPTER_V2=1 (+ COPILOT_URBA_CHIFFRES conseillé).
```
