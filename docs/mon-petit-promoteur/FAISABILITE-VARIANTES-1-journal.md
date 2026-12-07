# FAISABILITE-VARIANTES-1 — trois programmes chiffrés, comparés et recommandés par le code — journal (07/12/2026)

Branche site **`faisabilite-variantes-1`** depuis `mpp-integration-11` (b521f83f). Commits : **3c453b7d** (module, câblage,
métadonnées, 12 tests), **a15fe01e** (test interrupteur allumé, 10 tests), puis ce journal. Rien n'a été poussé, déployé,
migré ; aucun secret posé ; aucun appel réel (Anthropic, Supabase, DVF…) ; aucune dépense. `main` et les branches
existantes sont inchangés. Le Studio n'est pas touché. Goldens **non régénérés** et **inchangés** (l'outil est derrière un
interrupteur éteint qui ne l'ajoute pas au registre).

Journaux lus : INTEGRATION-11, INTEGRATION-5 (décisions D1 SHAB/SDP 0,85, D2 commercialisation 5 %), BILAN-2 (via
`bilan/programme.ts` et ses tests), URBA-3 (Ascain), MARCHE-2, ORCH-3 (`agent/capacite.ts`), MISSION-CARTE-2
(`agent/mission-carte-reels.ts` : M06 / M13, règle « prix du neuf, jamais l'ancien »).

## 1. Audit — le scénario d'acceptation déroulé HORS LIGNE sur `mpp-integration-11`

Message : « Je souhaite construire une résidence de logements sur cette parcelle. Analyse le marché, étudie les
contraintes d'urbanisme, propose trois programmes et sélectionne celui présentant le meilleur compromis entre
rentabilité et qualité architecturale. » Exécuté dans la VM (script jetable, non commité) : routeur
`selectToolNames`, détecteurs d'intention, `calculerCapacite` et `bilanProgramme` sur Ascain AI0001 + AI0002 (2 349 m²).
Le banc `evals/copilot` (questions.json, golden-cases.json) ne contient **aucun cas** de ce scénario (recherché :
« programmes », « compromis », « variantes ») ; son passage réel consomme des jetons → non lancé.

| Étape attendue | Existe (outil / module) | Constat hors ligne | Calculé par le code ? |
|---|---|---|---|
| Comprendre la demande | `selectToolNames`, `demandeQueConstruire`, `demandeVariantes`, `agentPertinent` | routeur : `ambiguous`, confiance 0, **tous les outils gardés** (repli) ; `demandeQueConstruire` = **faux**, `demandeVariantes` = **faux** (« trois programmes » non reconnu) → la consigne ORCH-3 n'est PAS ajoutée ; seule la règle 4sexdecies-bis s'applique (« propose deux ou trois scénarios », sans marge) ; `agentPertinent` = vrai (outils BIM-17 + `calculer_capacite` si `COPILOT_MIMMO_BIM17=actif`) | — |
| Identifier la parcelle | contexte de page, `get_parcelle_depuis_adresse`, `get_parcel_summary`, assiette groupée (VIS-15) | existe ; réseau (non joué hors ligne) | oui (code) |
| Récupérer les données | `get_parcel_plu`, `synthese_urbanisme` (interrupteur éteint), `get_risks_georisques`, `get_ppr_detail`, `get_couts_construction` | existe ; réseau | lecture |
| Étude de marché | `get_etude_marche`, `get_dvf_comparables` (MARCHE-1/2) | existe ; réseau ; Ascain : neuf DVF **inexploitable** (13 VEFA sans surface, MARCHE-2) | oui (médianes du code) |
| Contraintes réglementaires | `calculer_capacite` (ORCH-3), `synthese_urbanisme` (URBA-1/2/3) | Ascain 2 349 m² : R+1 (7 m ÷ 3 m), emprise 940 m², pleine terre 822 m², SDP brute 1 880 m² — **mesuré** | oui |
| Générer TROIS variantes (programmes) | **aucun** : `calculer_capacite` VÉRIFIE au plus 3 programmes donnés par le modèle ; `generer-variantes` du Studio = variantes géométriques, sans bilan, Studio ouvert requis | **MANQUE** : les 3 programmes sont choisis/rédigés par le modèle | **non (modèle)** |
| Implantations / volumétries | Studio (`studio_preparer_3d`, `generer-variantes`), enveloppe URBA | existe côté Studio (autre agent) ; non relié à des programmes chiffrés | Studio |
| Surfaces (SDP, SHAB, typologies) | `entreesDepuisProgramme` (SDP → SHAB 0,85 → logements de 62 m²) | une SDP à la fois, **choisie par le modèle** ; aucune typologie | partiel |
| Coûts / recettes / bilans | `calculer_bilan_financier`, `bilanProgramme` (moteur unique) | 1 bilan par appel ; ex. SDP 1 128 m², 5 500 €/m², 500 100 € → résultat 434 306 €, marge 9,9 % (mesuré) | oui, mais 3 appels avec 3 SDP du modèle |
| Comparer les variantes | aucun | **MANQUE** : comparaison écrite par le modèle | **non (modèle)** |
| Recommandation argumentée | aucun (`analyse_variantes.meilleure` du Studio porte sur la géométrie) | **MANQUE** | **non (modèle)** |
| Demande de validation | aucune question normalisée | **MANQUE** | non |
| Garde « variantes rédigées » | `variantesRedigees` (titres « Variante / Scénario / Option n ») | ne voit pas « Programme A / 1 » | — |

**Plus gros manque** : le calcul déterministe de trois programmes, de leurs trois bilans, de leur comparaison et de la
recommandation. C'est ce qui est implémenté (§ 2). Volumétrie/implantation : § 5 (Studio, non modifié).

## 2. Conception

Module PUR `supabase/functions/copilot-chat/agent/variantes-programme.ts` (outil `comparer_trois_programmes`), qui
n'appelle que des moteurs EXISTANTS déjà dans le graphe de `copilot-chat` :
1. **Plafond** = `calculerCapacite` (ORCH-3 : emprise retenue × niveaux, reculs non appliqués), plafonné par
   `enveloppe_sdp_brute_m2` (synthèse d'urbanisme, reculs appliqués) si elle est fournie et plus petite.
2. **Trois programmes** (ordre de densité croissante), hypothèses [H] affichées :
   A « Densité prudente, grands logements » 60 % du plafond, T3 40 % / T4 40 % / T5 20 % ;
   B « Densité médiane, typologies équilibrées » 80 %, T2 30 % / T3 40 % / T4 30 % ;
   C « Densité maximale autorisée, logements compacts » 100 %, T1 10 % / T2 40 % / T3 40 % / T4 10 %.
   Surfaces par typologie = `DEFAULT_SURFACES` du site (`promoteurProgramme.store.ts` : 35 / 50 / 68 / 85 / 105 m²).
   SHAB théorique = SDP × 0,85 (**D1**) ; logements = ⌊SHAB ÷ moyenne pondérée⌋, répartis au plus fort reste, puis
   réduits tant que Σ surfaces > SHAB ; **SHAB vendue = Σ des logements** (passée au bilan : cohérence surfaces ↔ bilan).
   Emprise = SDP ÷ niveaux ; espaces libres = terrain − emprise.
3. **Logements sociaux exigés et stationnement** : `calculerCapacite` (programmes), même code que `calculer_capacite`.
   Risque MAJEUR si places × 25 m² [H] > terrain − emprise − pleine terre minimale (parking non logeable en surface ;
   coût d'un parking enterré NON compté).
4. **Bilan** de chaque programme par `bilanProgramme` (moteur unique ; commercialisation 5 % = **D2**, défaut du moteur) :
   CA, coûts, résultat, marge, scénario « ventes −5 % et travaux +10 % », TRI projet (`calculerBilanUnique`), charge
   foncière admissible (`chargeFonciereMaximale`, marge cible 18 % par défaut de la page Bilan ou donnée).
   Données manquantes, jamais inventées : prix du **neuf** absent → bilans « non disponible » (l'ancien n'est jamais
   converti, même règle que M13) ; foncier absent → résultat/marge « non disponible » (le moteur compterait 0 €), charge
   foncière admissible donnée à la place ; LLS sans prix bailleur → bilan bloqué + prix d'équilibre ; hauteur (ou
   niveaux) non lue → les trois variantes « non disponible ».
5. **Recommandation** par règle ÉCRITE (`REGLE_RECOMMANDATION`), jamais par le modèle : (1) écarter non disponibles, sans
   bilan, déficitaires, risque majeur ; (2) la MOINS DENSE qui atteint la marge cible (comparée sur les montants à
   l'euro) et reste positive dans le scénario dégradé → « ferme » ; (3) sinon la plus forte marge des restantes →
   « sous réserve » (dit en toutes lettres, avec la charge foncière admissible) ; (4) sinon aucune. Le texte cite les
   chiffres du code et dit pourquoi chaque autre variante est écartée. **Qualité architecturale** : non mesurée ; le code
   donne des approximations (espaces libres, taille moyenne, part de T4+), et le dit.
6. **Question de validation** normalisée (« Validez-vous la variante X comme programme de travail… »), reconnue au tour
   suivant (`suiteTroisProgrammes`) pour garder l'outil disponible.
7. **Sortie** : `tableau_markdown`, `recommandation`, `question_validation`, `regles_citees`, `hypotheses`,
   `contraintes_non_verifiees`, `manquants`, `a_citer`, `programme_studio` par variante, `consigne` (recopier tel quel,
   aucun calcul, jamais « conforme »). Le mot « conforme » n'apparaît dans aucun texte produit (testé sur 72 cas).

**Interrupteur** `COPILOT_VARIANTES_PROGRAMME=actif` (ÉTEINT par défaut, valeur exacte « actif ») : éteint, l'outil n'est
ni dans `TOOLS`, ni proposé, ni exécuté, et aucune consigne n'est ajoutée → goldens et `registre.json` inchangés.
Allumé : outil dans `TOOLS` (3 modes, vertical promoteur seulement), proposé au tour qui demande « trois programmes / compare
des programmes / meilleur compromis … rentabilité » ou qui suit sa question de validation ; consigne ajoutée à ce tour
seulement, APRÈS celle d'ORCH-3, qu'elle prime pour les programmes chiffrés.

**Jetons** : outil **gratuit** (`sansDebit`, comme `calculer_capacite`) : calcul pur. Les lignes M06 (49 € HT) et M13
(39 € HT) de la grille existent mais appartiennent à la mission à la carte, avec devis et validation ; les appliquer ici
débiterait sans devis → non fait. **À DÉCIDER (Albé)** : facturer ce parcours via la mission à la carte, ou le laisser
gratuit dans le chat.

**Taille** : copie compacte `copilot-chat` 3 851 944 o (216 fichiers) contre 3 815 355 o (215) au plan n° 11 :
+36 589 o, sous 4 000 000.

## 3. Blocs AVANT → APRÈS

`supabase/functions/copilot-chat/index.ts` — imports. AVANT
```ts
import { executerSyntheseUrbanisme, OUTIL_URBANISME, outilsUrbanisme, type SourcesUrbanisme, urbanismeActif, urbanismePertinent } from './agent/urbanisme.ts';
import { chercherContourParcelle } from './agent/conception.ts';
```
APRÈS
```ts
import { executerSyntheseUrbanisme, OUTIL_URBANISME, outilsUrbanisme, type SourcesUrbanisme, urbanismeActif, urbanismePertinent } from './agent/urbanisme.ts';
// FAISABILITE-VARIANTES-1 : trois programmes chiffrés par le code, derrière COPILOT_VARIANTES_PROGRAMME=actif (éteint : TOOLS, golden et registre inchangés).
import {
  consigneTroisProgrammes, demandeTroisProgrammes, executerComparerProgrammes, OUTIL_VARIANTES_PROGRAMME, OUTILS_TROIS_PROGRAMMES, outilsVariantesProgramme,
  suiteTroisProgrammes, variantesProgrammeActif,
} from './agent/variantes-programme.ts';
import { chercherContourParcelle } from './agent/conception.ts';
```
`TOOLS` — AVANT
```ts
  ...outilsUrbanisme((k) => Deno.env.get(k)),
  // CONFIG-1 : mission à la carte — …
```
APRÈS
```ts
  ...outilsUrbanisme((k) => Deno.env.get(k)),
  // FAISABILITE-VARIANTES-1 : trois programmes comparés — AUCUN outil ajouté quand COPILOT_VARIANTES_PROGRAMME n'est pas « actif ».
  ...outilsVariantesProgramme((k) => Deno.env.get(k)),
  // CONFIG-1 : mission à la carte — …
```
`executeToolBrut` — AVANT
```ts
  if (name === OUTIL_URBANISME && urbanismeActif((k) => Deno.env.get(k))) return await executerSyntheseUrbanisme(…) as ToolResult;
  switch (name) {
```
APRÈS
```ts
  if (name === OUTIL_URBANISME && urbanismeActif((k) => Deno.env.get(k))) return await executerSyntheseUrbanisme(…) as ToolResult;
  // FAISABILITE-VARIANTES-1 (interrupteur COPILOT_VARIANTES_PROGRAMME) : calcul pur, aucun débit, aucune lecture.
  if (name === OUTIL_VARIANTES_PROGRAMME && variantesProgrammeActif((k) => Deno.env.get(k))) return executerComparerProgrammes(input) as ToolResult;
  switch (name) {
```
`availableTools` — AVANT
```ts
    .filter((tool) => (mimmoBim17Actif() && agentDisponible(ctx.vertical)) || tool.name !== OUTIL_CALCULER_CAPACITE)
    .filter((tool) => !outilHorsChat(tool.name, ctx.route));
```
APRÈS
```ts
    .filter((tool) => (mimmoBim17Actif() && agentDisponible(ctx.vertical)) || tool.name !== OUTIL_CALCULER_CAPACITE)
    // FAISABILITE-VARIANTES-1 : trois programmes, réservés au vertical promoteur (et à l'interrupteur, via TOOLS).
    .filter((tool) => agentDisponible(ctx.vertical) || tool.name !== OUTIL_VARIANTES_PROGRAMME)
    .filter((tool) => !outilHorsChat(tool.name, ctx.route));
```
Intention, sélection et consigne du tour — AVANT
```ts
  const variantesDemandees = demandeVariantes(userText);
  const construireAuTour = …;
…
    ...(construireAuTour ? [...NOMS_OUTILS_BIM17, ...OUTILS_CONSTRUIRE] : []),
  ]);
…
  if (construireAuTour) system = `${system}\n\n${consigneConstruire(variantesDemandees)}`;
```
APRÈS
```ts
  const variantesDemandees = demandeVariantes(userText);
  const programmesAuTour = variantesProgrammeActif((k) => Deno.env.get(k)) && agentDisponible(ctx.vertical) && !filmAuTour
    && (demandeTroisProgrammes(userText) || suiteTroisProgrammes(texteAssistantPrecedent));
  const construireAuTour = …;
…
    ...(construireAuTour ? [...NOMS_OUTILS_BIM17, ...OUTILS_CONSTRUIRE] : []),
    // FAISABILITE-VARIANTES-1 : « propose trois programmes » (ou suite de sa question de validation) → outil + lectures utiles.
    ...(programmesAuTour ? OUTILS_TROIS_PROGRAMMES : []),
  ]);
…
  if (construireAuTour) system = `${system}\n\n${consigneConstruire(variantesDemandees)}`;
  // FAISABILITE-VARIANTES-1 : ajoutée APRÈS la consigne ORCH-3, qu'elle prime pour les programmes chiffrés.
  if (programmesAuTour) system = `${system}\n\n${consigneTroisProgrammes()}`;
```
`supabase/functions/_shared/registre/meta-copilot.ts` (`META_INTERRUPTEURS`, hors `META_COPILOT` : registre éteint
inchangé, `VERSION_REGISTRE` non incrémentée — même patron que `synthese_urbanisme`). AVANT : l'objet se terminait sur
l'entrée `synthese_urbanisme`. APRÈS, ajout :
```ts
  // FAISABILITE-VARIANTES-1 — COPILOT_VARIANTES_PROGRAMME=actif : trois programmes chiffrés et comparés (calcul pur).
  comparer_trois_programmes: construire({
    famille: 'finance', gabarit: 'lecture', sansDebit: true, lit: ['plu', 'bilan', 'programme'],
    note: 'FAISABILITE-VARIANTES-1 : capacité du code (calculer_capacite) + moteur de bilan unique pour 3 programmes, recommandation par règle écrite ; aucune lecture ni écriture, aucun débit (grille M06/M13 réservée à la mission à la carte, avec devis)',
  }),
```
Nouveaux fichiers (complets dans le commit) : `agent/variantes-programme.ts` (462 lignes),
`agent/faisabilite-variantes-1.test.ts`, `faisabilite-variantes-allume.test.ts`.

## 4. Tests (exécutés dans la VM)

| Suite | Résultat |
|---|---|
| `agent/faisabilite-variantes-1.test.ts` (nouveau) | **12/12**. Sur l'ancien code (module retiré) : `ERR_MODULE_NOT_FOUND`, 0 réussi (mesuré) |
| `faisabilite-variantes-allume.test.ts` (nouveau, interrupteur allumé) | **10/10** : outils = golden éteint + l'outil seul (3 modes), prompt système inchangé (2 verticaux × 3 modes), registre = éteint + 1 entrée, version `…+comparer_trois_programmes`, lecture / risque faible / 0 jeton. Sur l'ancien code : l'outil n'existe pas → échec |
| Serveur : **226 fichiers** `supabase/functions/**/*.test.ts` (dont le premier nouveau), un processus par fichier | **1 636 réussis, 16 échecs** = exactement les 16 d'environnement connus (PGlite : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; unpdf : extractionPdf ; agent-action-envoyer-v1 ; interior-architect-v1/tests ×4) |
| Goldens SANS `MAJ_GOLDEN` | registre-golden 17/17, registre-integration 4/4, urbanisme-golden 11/11, mission-carte-golden 11/11, `_shared/registre/registre` 9/9 ; `git status` propre (aucun golden modifié) |
| Ciblés | securite-p0-bilan **7/7**, orch3-correctifs 9/9, orch3-dispositif 4/4, taille-deploiement 5/5 |
| Front : **235 fichiers** (`src/**/*.test.ts` hors vitest + middleware), lots de 6 ; conceptionLogique (12/12), chiffrageBilanChat (3/3), rapportExport (10/10), responseExport (9/9) lancés seuls | **0 échec** (code 0 pour chaque lot) |
| tsc `copilot-chat` (`__outils__/tsc/tsconfig.index.json`, inclut le nouveau module) | **0 erreur** |
| Copie compacte `copilot-chat` | **3 851 944 o** (216 fichiers) < 4 000 000 |
| Non exécutés | ESLint, `tsc -b` complet du site, passage réel du banc `evals/copilot`, essai dans le navigateur |

Contenu des 12 tests : (1) Ascain reproductible (deux calculs identiques ; SDP 1 128 / 1 504 / 1 880 ; 11 / 18 / 26
logements ; typologies ; résultats 129 987 / 430 871 / 853 208 €) ; (2) cohérence surfaces ↔ bilan (SHAB vendue = Σ
typologies ≤ SDP × 0,85 ; bilan = `bilanProgramme` sur ces surfaces, poste par poste ; CA HT = SHAB × prix ÷ 1,2 ;
commercialisation = 5 % du CA ; `programme_studio`) ; (3) sans règle de hauteur → 3 variantes « non disponible », aucun
montant, question sur la hauteur ; une enveloppe seule ne suffit pas ; un nombre de niveaux lu suffit ; (4) enveloppe
plus petite → plafond 1 190 m², « reculs non appliqués » retiré ; (5) mixité 60 % dès 4 → 7 / 11 / 16 LLS, bilans
bloqués, prix d'équilibre, aucune recommandation ; (6) prix du neuf ou foncier absents → « non disponible », charge
foncière admissible (0 / 0 / 101 010 €) et cohérence moteur à rebours ↔ à l'endroit ; (7) **la recommandation ne
contredit jamais les chiffres** : balayage 72 cas (3 prix × 4 fonciers × 3 coûts × avec/sans stationnement), les trois
issues (ferme, sous réserve, aucune) couvertes, « conforme » absent ; (8) Ascain : B et C écartées (stationnement), A
« sous réserve » ; foncier 100 000 € sans règle de stationnement → C « ferme » ; (9) répartition par typologie
déterministe et bornée ; (10) schéma et sortie de l'outil ; (11) intention (scénario reconnu ; ORCH-3 ne le
reconnaissait pas ; 4 faux positifs refusés) ; (12) interrupteur éteint et câblage d'`index.ts`.

## 5. Implantation et volumétrie des trois variantes — branchement Studio (NON modifié)

L'outil ne dessine rien : emprise, gabarit et hauteur indicative sont des ordres de grandeur. Chaque variante porte
`programme_studio` = `{ nb_logements, typologies, shab_cible_m2, sdp_cible_m2, gabarit, stationnement }`, exactement le
type `Programme` de `agent/conception.ts` (`normaliserProgramme`) attendu par l'action `enregistrer_programme` de la
mission de conception. Branchement proposé (à faire avec l'agent du Studio) :
1. après « je valide la B » : `proposer_mission` (type « conception », idu / assiette) puis `enregistrer_programme`
   avec `programme_studio` de la variante validée ;
2. `studio_preparer_3d`, puis `studio_commande generer-variantes` **en lui passant le programme** (aujourd'hui la
   commande génère ses propres variantes géométriques) : il faudrait au Studio un paramètre « programme imposé »
   (SDP cible, typologies) pour implanter les TROIS programmes, et un compte rendu par variante (emprise réelle après
   reculs, SDP dessinée) ;
3. au retour, relancer `comparer_trois_programmes` avec `enveloppe_sdp_brute_m2` = SDP réellement dessinée : les
   bilans suivent la géométrie, sans autre calcul.

## 6. Commandes PowerShell (Windows, après accord d'Albé)

Récupérer la branche (déjà renvoyée dans le dépôt par `git fetch`) et vérifier :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-faisa faisabilite-variantes-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-faisa\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-faisa
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/faisabilite-variantes-1.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/registre-golden.test.ts
```
Déploiement (SEULEMENT après fusion dans la branche de mise en production et accord d'Albé ; l'interrupteur reste
éteint : comportement visible inchangé) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-faisa
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```
(sans redirection de sortie ; `TransportError` → relancer la même commande.) Allumer, après essai et accord :
```powershell
npx supabase secrets set "COPILOT_VARIANTES_PROGRAMME=actif" --project-ref fwvrqngbafqdaekbdfnm --yes
```
Essai conseillé : le message du scénario sur la parcelle d'Ascain, vertical promoteur ; vérifier que le tableau et la
recommandation sont recopiés tels quels et que la question finale est celle de l'outil.

## 7. Retour arrière

- Interrupteur : `npx supabase secrets set "COPILOT_VARIANTES_PROGRAMME=inactif" --project-ref fwvrqngbafqdaekbdfnm --yes`
  (toute valeur autre que « actif » éteint l'outil au prochain démarrage de la fonction) — aucun redéploiement.
- Code : ne pas fusionner `faisabilite-variantes-1`, ou `git revert a15fe01e 3c453b7d` puis redéployer `copilot-chat`.
- Rien en base, aucune migration, aucun golden modifié.

## 8. Restes et décisions

- **À DÉCIDER** : facturation (gratuit dans le chat, ou M06 + M13 via la mission à la carte) ; taux d'utilisation
  60 / 80 / 100 % et mix de typologies (conventions [H] de cet outil) ; seuil de 25 m² par place.
- Ajouter le scénario au banc `evals/copilot/questions.json` (non fait : hors `copilot-chat`).
- Étendre la garde `variantesRedigees` aux titres « Programme A / 1 » (non fait : changerait le comportement éteint).
- Studio : paramètre « programme imposé » pour `generer-variantes` (§ 5).
- Le stationnement « + 1 place par 60 m² » d'Ascain (URBA-3) n'est pas modélisé par `calculer_capacite` : seules les
  règles passées comptent.

## Annexe A — sortie réelle de l'outil (Ascain AI0001 + AI0002)

Entrée : 2 349 m² (contenance AI0001 66 m² + AI0002 2 283 m²) ; UC 10 7 m à l'égout (p. 28) ; UC 9 40 % (p. 28) ;
UC 13 35 % (p. 32) ; UC 12 2 places / logement, 1 / logement social, 1 visiteur pour 3 (p. 31) ; prix 5 500 €/m² et foncier
500 100 € (utilisateur, conversation du 02/12) ; coût 2 145 €/m² SDP (`get_couts_construction`). Ces règles sont celles
citées en production (ORCH-3) ; elles servent à montrer le calcul, pas à valider la règle.

Plafond :
```json
{
 "sdp_brute_m2": 1880,
 "limite_par": "capacité réglementaire (emprise retenue × niveaux, reculs non appliqués)",
 "niveaux": 2,
 "gabarit": "R+1",
 "emprise_retenue_m2": 940,
 "pleine_terre_min_m2": 822,
 "calcul": [
  "7 m à l’égout du toit ÷ 3 m par niveau = 2,33 → 2 niveaux entiers",
  "2 349 m² × 40 % = 940 m² d’emprise maximale",
  "2 349 m² × 35 % = 822 m² de pleine terre minimale"
 ]
}
```
Règles citées : `[{"regle":"Hauteur maximale","valeur":"7 m (à l’égout du toit)","source":"UC 10, p. 28"},{"regle":"Emprise au sol maximale","valeur":"40 %","source":"UC 9, p. 28"},{"regle":"Pleine terre minimale","valeur":"35 %","source":"UC 13, p. 32"},{"regle":"Stationnement","valeur":"2 place(s) par logement, 1 par logement social, 1 place visiteur pour 3 logements","source":"UC 12, p. 31"}]`

| | A — Densité prudente, grands logements | B — Densité médiane, typologies équilibrées | C — Densité maximale autorisée, logements compacts |
|---|---|---|---|
| Surface de plancher | 1 128 m² (60 % du plafond) | 1 504 m² (80 % du plafond) | 1 880 m² (100 % du plafond) |
| Gabarit / emprise | R+1, 564 m² | R+1, 752 m² | R+1, 940 m² |
| Espaces libres | 1 785 m² (76 %) | 1 597 m² (68 %) | 1 409 m² (60 %) |
| SHAB vendue | 890 m² | 1 201 m² | 1 540 m² |
| Logements | 11 (5 T3, 4 T4, 2 T5) | 18 (6 T2, 7 T3, 5 T4) | 26 (3 T1, 10 T2, 10 T3, 3 T4) |
| Stationnement | 26 places | 42 places | 61 places |
| CA HT | 4 079 167 € | 5 504 583 € | 7 058 333 € |
| Coût total HT | 3 949 180 € | 5 073 712 € | 6 205 125 € |
| Résultat | 129 987 € | 430 871 € | 853 208 € |
| Marge / CA HT | 3,2 % | 7,8 % | 12,1 % |
| Résultat ventes −5 % et travaux +10 % | -386 987 € | -258 662 € | -11 266 € |
| TRI du projet | 17,4 % | 40,3 % | 66,2 % |
| Charge foncière admissible (18 % de marge) | 0 € (marge cible inatteignable même avec un foncier gratuit) | 0 € (marge cible inatteignable même avec un foncier gratuit) | 101 010 € |
| Risques | Résultat négatif si les ventes baissent de 5 % et les travaux augmentent de 10 % (-386 987 €). Prix du terrain (500 100 €) au-dessus de la charge foncière admissible à 18 % de marge (0 €). | ⚠ Stationnement : 42 places × 25 m² = 1 050 m² à loger, pour 775 m² libres hors emprise et hors pleine terre — parking enterré ou sous le bâtiment nécessaire, coût NON compté au bilan. Résultat négatif si les ventes baissent de 5 % et les travaux augmentent de 10 % (-258 662 €). Prix du terrain (500 100 €) au-dessus de la charge foncière admissible à 18 % de marge (0 €). | ⚠ Stationnement : 61 places × 25 m² = 1 525 m² à loger, pour 587 m² libres hors emprise et hors pleine terre — parking enterré ou sous le bâtiment nécessaire, coût NON compté au bilan. Plafond théorique utilisé en entier : la moindre règle non appliquée (recul, prospect, stationnement) réduit le programme. Résultat négatif si les ventes baissent de 5 % et les travaux augmentent de 10 % (-11 266 €). Prix du terrain (500 100 €) au-dessus de la charge foncière admissible à 18 % de marge (101 010 €). |

Recommandation :
```json
{
 "variante": "A",
 "niveau": "sous_reserve",
 "regle": "Règle de choix (code, dans cet ordre) : (1) écarter les variantes non disponibles, sans bilan calculé, déficitaires ou avec un risque majeur ; (2) parmi les autres, retenir la MOINS DENSE dont la marge sur CA atteint la marge cible et dont le résultat reste positif dans le scénario « ventes −5 % et travaux +10 % » (qualité : plus d’espaces libres, logements plus grands, marge de manœuvre sous les règles) — recommandation « ferme » ; (3) à défaut, la plus forte marge sur CA parmi les variantes restantes — recommandation « sous réserve », l’opération ne tenant pas la marge cible en l’état ; (4) sinon, aucune recommandation.",
 "texte": "Variante A (Densité prudente, grands logements) retenue par défaut — SOUS RÉSERVE — aucune variante restante n’atteint 18 % de marge en résistant au scénario dégradé : seule variante restante ; l’opération ne tient pas la marge cible en l’état. 11 logements (5 T3, 4 T4, 2 T5), 1 128 m² de SDP, 76 % du terrain non bâti ; résultat 129 987 €, marge 3,2 % du CA HT (cible 18 %), -386 987 € si ventes −5 % et travaux +10 %. B écartée : Stationnement : 42 places × 25 m² = 1 050 m² à loger, pour 775 m² libres hors emprise et hors pleine terre — parking enterré ou sous le bâtiment nécessaire, coût NON compté au bilan ; C écartée : Stationnement : 61 places × 25 m² = 1 525 m² à loger, pour 587 m² libres hors emprise et hors pleine terre — parking enterré ou sous le bâtiment nécessaire, coût NON compté au bilan. Même avec un terrain gratuit, cette variante n’atteint pas 18 % de marge : revoir le programme, le prix de vente ou le coût de construction. Recommandation sous les hypothèses affichées, à confirmer par l’implantation 3D et un professionnel.",
 "critere": "SOUS RÉSERVE — aucune variante restante n’atteint 18 % de marge en résistant au scénario dégradé : seule variante restante ; l’opération ne tient pas la marge cible en l’état"
}
```
Question de validation : « Validez-vous la variante A comme programme de travail (11 logements, 1 128 m² de SDP), en sachant qu’elle n’atteint pas la marge cible en l’état ? Vous pouvez aussi retenir une autre variante ou corriger une hypothèse (prix du terrain, prix de vente, coût de construction) ; l’implantation et la volumétrie 3D seront ensuite préparées sur le programme validé. »

Hypothèses :
- Hauteur d’étage 3 m par niveau (convention du moteur de volume du Dossier 3D) ; arrondi à l’entier inférieur.
- Toiture à pentes : des combles éventuels au-dessus de l’égout ne sont pas comptés comme un niveau plein.
- Reculs (voies, limites séparatives) NON appliqués : la géométrie de la parcelle n’est pas lue ici. L’emprise réelle sera plus faible ; seule la 3D (studio_preparer_3d) les applique.
- Surface de plancher BRUTE = emprise retenue × niveaux : sans reculs, murs, circulations ni gaines ; ce n’est ni une SDP de projet ni une surface vendable.
- Places visiteurs arrondies à l’entier SUPÉRIEUR (prudent).
- [H] taux d’utilisation du plafond de surface de plancher retenus pour encadrer le champ des possibles (60 %, 80 %, 100 %) — convention de cet outil, à ajuster.
- [H] surfaces habitables par typologie du programme du site (promoteurProgramme.store.ts, DEFAULT_SURFACES : T1 35, T2 50, T3 68, T4 85, T5 105 m²).
- [H] ordre de grandeur courant : place de 2,5 × 5 m plus sa part de voie de desserte ≈ 25 m² — à remplacer par le plan de masse.
- Ratio SHAB/SDP 0,85 (décision D1) ; commercialisation 5 % du CA (décision D2) ; marge cible 18 % du CA ([H] défaut de la page Bilan).
- Emprise d’une variante = SDP ÷ niveaux (même gabarit pour les trois) ; hauteur indicative = niveaux × hauteur d’étage.

Contraintes non vérifiées :
- Reculs (voies, limites séparatives) et prospects non appliqués : aucune enveloppe constructible fournie — les surfaces sont des plafonds théoriques, l’implantation 3D les réduira.
- Mixité sociale : aucune règle passée (non lue ou absente) — à vérifier dans le règlement et le PLH.
- Risques, servitudes, ABF, OAP : non vérifiés par cet outil — les reprendre des outils de risques et d’urbanisme.
- Qualité architecturale (orientation, vues, façades, insertion) : non mesurée par le code ; les indicateurs donnés (espaces libres, taille des logements) en sont des approximations, à apprécier sur l’implantation 3D.

`programme_studio` des trois variantes : `[{"nb_logements":11,"typologies":{"T3":5,"T4":4,"T5":2},"shab_cible_m2":890,"sdp_cible_m2":1128,"gabarit":"R+1","stationnement":26},{"nb_logements":18,"typologies":{"T2":6,"T3":7,"T4":5},"shab_cible_m2":1201,"sdp_cible_m2":1504,"gabarit":"R+1","stationnement":42},{"nb_logements":26,"typologies":{"T1":3,"T2":10,"T3":10,"T4":3},"shab_cible_m2":1540,"sdp_cible_m2":1880,"gabarit":"R+1","stationnement":61}]`

Même entrée + mixité UC 2 (60 % dès 4 logements, p. 24), sans prix bailleur :
```
Aucune recommandation : bilans non calculés (Prix de vente HT au m² des logements sociaux (vente en bloc au bailleur)). Question : Quel prix HT au m² le bailleur social paiera-t-il pour les 7 logements sociaux (566,36 m² SHAB) ?
Quel prix HT au m² le bailleur social paiera-t-il pour les 7 logements sociaux (566,36 m² SHAB) ?
[["A",7,4300],["B",11,3930],["C",16,3604]]
```
(dernière ligne : variante, LLS exigés, prix HT/m² d'équilibre des LLS par le moteur.)

## Récapitulatif pour Codex

```
MISSION FAISABILITE-VARIANTES-1 (07/12/2026) — dépôt site mimmoza-front-v2, branche faisabilite-variantes-1
(depuis mpp-integration-11 b521f83f). Commits : 3c453b7d, a15fe01e, + journal. Rien poussé/déployé/migré.

BUT : « propose trois programmes et sélectionne le meilleur compromis rentabilité / qualité » → chiffres par le CODE.
AJOUTÉ : supabase/functions/copilot-chat/agent/variantes-programme.ts — outil comparer_trois_programmes (pur) :
  plafond SDP = calculerCapacite (agent/capacite.ts) ∧ enveloppe synthese_urbanisme si fournie ;
  A 60 % / B 80 % / C 100 % du plafond, typologies [H] (surfaces DEFAULT_SURFACES 35/50/68/85/105 m²) ;
  SHAB = Σ logements ≤ SDP × 0,85 (D1) ; LLS et stationnement par calculerCapacite ; risque majeur si
  places × 25 m² > terrain − emprise − pleine terre ;
  bilans par bilanProgramme (moteur unique, commercialisation 5 % D2), TRI, chargeFonciereMaximale ;
  recommandation par règle écrite (moins dense atteignant la marge cible 18 % et positive à ventes −5 %/travaux +10 %
  = « ferme » ; sinon plus forte marge = « sous réserve » ; sinon aucune) ; question « Validez-vous la variante X… ».
  Données absentes = « non disponible » (prix du neuf, foncier, hauteur, prix bailleur LLS) — jamais estimées.
INTERRUPTEUR : COPILOT_VARIANTES_PROGRAMME=actif (éteint par défaut ; éteint = TOOLS, goldens, registre inchangés).
CÂBLAGE index.ts : import, ...outilsVariantesProgramme(env) dans TOOLS, garde dans executeToolBrut, filtre vertical
  promoteur, programmesAuTour (demandeTroisProgrammes | suiteTroisProgrammes), OUTILS_TROIS_PROGRAMMES, consigne après ORCH-3.
REGISTRE : _shared/registre/meta-copilot.ts, META_INTERRUPTEURS.comparer_trois_programmes (lecture, sansDebit, 0 jeton).
TESTS : agent/faisabilite-variantes-1.test.ts 12/12 ; faisabilite-variantes-allume.test.ts 10/10 ; serveur 226 fichiers
  1 636 OK / 16 échecs d'environnement connus ; goldens inchangés sans MAJ_GOLDEN ; securite-p0-bilan 7/7 ;
  front 235 fichiers 0 échec ; tsc copilot-chat 0 ; copie compacte 3 851 944 o.
STUDIO : non modifié ; programme_studio = type Programme (enregistrer_programme) ; il manque un paramètre « programme
  imposé » à generer-variantes pour implanter les 3 programmes.
À DÉCIDER : facturation (gratuit vs M06+M13 mission à la carte), conventions 60/80/100 %, mix, 25 m²/place.
```
