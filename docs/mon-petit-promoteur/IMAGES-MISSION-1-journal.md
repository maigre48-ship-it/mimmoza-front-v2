# IMAGES-MISSION-1 — journal (11/12/2026)

Branche **`images-mission-1`**, créée depuis **`film-l5-1`** (`b43edaec`). C'est une PROPOSITION : pas de push, aucun
déploiement, aucune migration appliquée, aucune dépense, aucun appel à l'API Anthropic, au chat de production ni à la
base, aucun outil MCP Supabase, aucun prix changé, aucune donnée inventée (vues, chemins et raisons des tests = données
d'ESSAI nommées comme telles). Dossier principal du site laissé sur `main`. Travail fait dans un clone `--shared` sparse de
la VM (`/tmp/images-mission-1`, supprimé à la fin), branche renvoyée par `git fetch` dans le dépôt monté.

Fichiers interdits **non touchés** : `filmMission.ts`, le choix de la version de l'Atelier (FILM-PONT-ATELIER-1),
le filtrage des livrables M07 (M07-FILTRAGE-1), `dossierMoteur.ts`, `_shared/billing/catalogue.ts`, `_shared/urbanisme/**`.
Aucune assertion existante modifiée ; aucun golden créé ni régénéré (pas de commit « GOLDEN » : l'instantané « éteint »
réutilisé est `eteint-avant.json` de FILM-MISSION-1, inchangé).

| Commit | Contenu |
|---|---|
| `2c0fbd89` | code : M14 en mission derrière `COPILOT_MISSION_IMAGES` (serveur) + rapport derrière `MISSION_IMAGES_SITE_ACTIF` (site) ; migration À DÉCIDER |
| `02cada55` | tests (32 nouveaux) |
| (ce commit) | ce journal |

## 0. Ce que dit le catalogue (lu, rien changé) — débit par vue, pas au lot

`catalogue.ts` (grille active 2026-12-b) : **M14 « Perspective photoréaliste » = 149 € HT la vue (1 490 jetons), `unite:
'vue'`, palier `{ quantite: 5, prixHT: 590 }`**, statut « bientot », exécutant « worker », dépendance M07 obligatoire.
`prixModuleHT` applique le palier comme un PRIX DÉGRESSIF (7 vues = 590 + 2 × 149), jamais comme une obligation d'acheter
le lot : **le catalogue n'impose pas le lot complet → débit PAR VUE livrée**. Particularité lue : 4 vues (5 960 jetons)
coûtent PLUS que 5 vues (5 900). La règle de débit (§ 2.4) n'est donc pas « prix catalogue de k vues » seul (4 vues livrées
sur 5 coûteraient plus que le devis), mais `min(prix catalogue de k vues, forfait du devis × k / n)`.

## 1. Prix (aucun prix changé) — grille candidate 2026-12-g

M14 ne s'ouvre pas sans grille : comme MISSION-M07-1 et FILM-MISSION-1, **grille candidate `2026-12-g`**
(`_shared/billing/grille-images.ts`) = 2026-12-c (M07 ouvert) où **seul le statut de M14 change** (« disponible »). Un test
vérifie que TOUTES les lignes (euros ET jetons) sont identiques à la grille active ; seules M07 et M14 diffèrent, hors prix ;
unité et palier identiques. Packs : ceux de la grille active, même objet. Lettre « g » (« d » OFFRE-GRILLE-1, « f » film,
« e » laissé libre comme l'a laissé FILM-MISSION-1). Bloc SQL écrit dans AUCUNE migration (devis calculé côté serveur).

Le devis compte **M14 × nombre de vues choisies** (`quantite` du devis ; la base admet 1 à 20) : 1 vue 1 490, 3 vues 4 470,
5 vues 5 900, 6 vues 7 390 jetons.

## 2. AVANT → APRÈS

### 2.1 Dépôt serveur des vues — `_shared/rendu/fileStudioServeur.ts` (étendu) + NOUVEAU `_shared/rendu/optionsImagesServeur.ts`

AVANT
```ts
export interface PortStudioServeur { derniereVersion; deposerFilm; lire; annuler }
const existant = async (cle: string) => db.from('studio_jobs')….eq('type', 'film').eq('fiche->>cle_mission', cle)…
```
APRÈS (film inchangé : `existant(cle)` garde « film » par défaut, `deposerFilm` identique)
```ts
export interface DemandeImagesServeur { conception: ConceptionFilmee; options: unknown; cle: string; titre? }
export interface PortStudioServeur { …; deposerImages?(d: DemandeImagesServeur): Promise<{ deja; job }> }
const existant = async (cle: string, type: 'film' | 'image' = 'film') => …eq('type', type)…
async deposerImages(d) {  // même chaîne de contrôles que deposerFilm, type « image »
  validerOptionsImagesMission(d.options) → RefusStudio ; version de la conception RELUE chez le propriétaire ;
  idempotence fiche.cle_mission (type image) ; plafond 2 ; insert { type: 'image', statut: 'en_attente', progression: 0, fiche, options } ;
  23505 relu ; P0001 / « déjà 2 rendus » → message du plafond }
```
`validerOptionsImagesMission` — sous-ensemble STRICT de la branche `image` de `_studio_job_options_valides` et de
`validerOptions('image')` du site (concordance testée) : clés `vues`, `qualite`, `livraison` SEULEMENT (ni photo, ni fond,
ni pack, ni ambiance) ; `qualite` obligatoire = « finale » ; 1 à 6 vues du catalogue, « cochables » (disponibles ou sous
condition), sans doublon ; `livraison` = exactement `{ active: true, mention: 'Rendu du projet — non contractuel' }`
(copie de `LEGENDE_RENDU` de commande-image, concordance testée, pour ne pas embarquer la commande d'images).

### 2.2 Exécutant M14 — NOUVEAU `_shared/mission-file/imagesMission.ts` (modèle : filmMission.ts, non modifié)

- Interrupteur `COPILOT_MISSION_IMAGES` (seule la valeur exacte « actif ») ; saisie `images_vues = { vues, conception_id? }`.
- `prealableImages` : vues lisibles (1 à 6, catalogue) ET en nombre égal à la quantité du devis ; sinon panne motivée → remboursé, rien déposé.
- `enfiler` : maquette = `conceptionARendre` (**même règle que filmMission.ts** : conception du devis, sinon pont, dernière
  version enregistrée — raccord FILM-PONT-ATELIER-1 au § 6) ; options `optionsImagesMission(vues)` ; `deposerImages`.
- `lire` : vues relues dans les options DU TRAVAIL (la livraison n'est comparée qu'à elles) ; `majLe` pour les délais.
- `finaliser` : `vuesFinalesDuTravail` → une vue compte SEULEMENT si `resultat.qualite === 'finale'`, vue CHOISIE au devis
  ET au dépôt, JPEG dans `<user>/<job>/`, pas en double ; chaque vue choisie non livrée porte sa raison (celle du worker,
  `vues_non_produites`, sinon « vue non livrée par la machine de rendu ») ; 0 vue → panne motivée (remboursé en entier) ;
  sinon bloc `galerie_images` (nature `rendu_fidele`, légende « <vue> — Rendu du projet — non contractuel », origine
  `studio_job`) + bloc texte (vues non livrées remboursées, avertissements du worker) ; `donnees.images = { travail_id,
  qualite, vues_choisies, livrees[], non_livrees[], ignorees?, jetons_dus }`. `montrerPartiel` n'est jamais appelé.
- `DELAIS_IMAGES` : 7 jours au total, 24 h « en cours » sans nouvelles (comme le film).
- `reglementPartiel: reglementVues` (§ 2.4).

### 2.3 Délais et règlement à l'unité — `_shared/mission-file/tranche.ts`

AVANT
```ts
export interface ExecuteurLong { enfiler; lire; finaliser; delais?; abandonner? }
if (t.statut === 'termine') return await long.finaliser(t.resultat ?? {}, c);          // executeurDeFileAvecDelais
const commun = { devis: p.point.devis, executeurs, port: p.port, … };                 // avancerTranche
```
APRÈS (sans `reglementPartiel` : même port, même chemin, octet pour octet — vérifié par eteint-avant.json et tranche.test.ts)
```ts
export interface ReglementPartiel { jetons: number; raison: string }
export interface ExecuteurLong { …; reglementPartiel?(resultat: ResultatModule, ligne: LigneDevis): ReglementPartiel | null }
if (t.statut === 'termine') {
  const res = await long.finaliser(…);
  const r = long.reglementPartiel?.(res, c.ligne) ?? null;
  if (r && r.jetons < c.ligne.prix_jetons && !p.port.terminerPartiel) throw new PanneModule('livraison partielle … règlement à l’unité indisponible sur ce serveur : rien n’est montré, module remboursé');
  return res;
}
const unite = p.point.devis.lignes.some((l) => !!p.longs?.[l.code]?.reglementPartiel);
const commun = { …, port: unite ? portReglementPartiel(p.port, p) : p.port, … };
```
`portReglementPartiel` : au moment de rendre le résultat VISIBLE (après la sauvegarde du point, avant le débit), une
livraison partielle est réglée par `terminerPartiel` (visible + débit des seules vues livrées, en un geste) ; le
`terminer('livre')` suivant relit la ligne déjà réglée. Si ce règlement échoue (fonction SQL absente), RIEN n'a été rendu
visible : le moteur arrête le module en panne → remboursé (R3). Livraison complète : voie ordinaire, forfait du devis.

### 2.4 Port de facturation — `_shared/mission-carte/execution.ts`, `_shared/mission-carte/port-supabase.ts`

AVANT : `terminer(code, 'livre', …)` débite toujours le forfait entier de la ligne.
APRÈS : méthode FACULTATIVE `terminerPartiel(code, jetons, artefacts, raison)` :
- `PortFacturationMemoire` : visible si besoin, débit `min(jetons, forfait)`, statut « livre », raison ;
- `PortFacturationSupabase` : RPC `mission_module_terminer_vues` (migration À DÉCIDER § 2.8), puis relecture des lignes.
Débit (pur, `jetonsPourVuesLivrees(k, n, forfait)`) : k = n → forfait du devis ; 0 < k < n → `min(prix catalogue de k vues,
⌊forfait × k / n⌋)` ; k = 0 → rien, remboursé. Exemples testés : 3/4 → 4 470 ; 4/5 → 4 720 (et non 5 960) ; 5/6 → 5 900 ;
devis réduit par un pack → prorata. **Le reste du forfait n'est pas débité** : il revient au client avec le reste de la
réservation à la clôture (`agent_mission_regler`) ; la raison de la ligne dit chaque vue non livrée « remboursée : <raison> ».

### 2.5 Choix des vues au devis — `_shared/mission-carte/configurateur.ts`, `_shared/conversation/blocs.ts`

AVANT
```ts
grilleDuBloc(b) = grilleFilmDeVersion(…) ?? grilleDeVersion(…)
devisDeSelection(selection, { maintenant, impossibles?, grille? })   // chaque module en quantité 1
ValidationMission { …; scenarioFilm? } ; action : …scenario_film
```
APRÈS (absents : appels, blocs et actions d'avant, à l'identique)
```ts
grilleDuBloc(b) = grilleFilmDeVersion(…) ?? grilleImagesDeVersion(…, true) ?? grilleDeVersion(…)
devisDeSelection(selection, { …, quantites?: { M14: n } })
ValidationMission { …; vuesImages?: string[] } ; action : …vues_images: 'face,aerienne' (relu sans confiance : 1 à 6, identifiants bien formés, sans doublon ; sinon ignoré)
vuesImagesRequises(selection, bloc), vuesImagesParDefaut(bloc), vuesImagesNettes(v), quantitesDeValidation(v), VUES_IMAGES_DEVIS_MAX = 6
BlocConfigurateurMission { …; vuesImages?: { id, libelle, condition? }[]; vuesImagesDefaut?: string[] }  // validés par le contrat
```

### 2.6 Ouverture dans le chat — NOUVEAU `copilot-chat/agent/mission-images.ts` ; `mission-carte.ts`, `mission-fond.ts`, `index.ts`

- `avecMissionImages(deps, lire)` : éteint (ou sans mode réel) → **même objet**. Allumé → `reel.images = { raisonImpossible,
  vues (catalogue VIS-03/VIS-04 sauf « bientôt »), vuesDefaut: ['trois_quarts_gauche'] }` + préalable M14.
- `raisonImagesImpossible` — M14 « impossible ici », dans cet ordre : tâche de fond non ouverte ; reprise planifiée non
  configurée ; M07 pas encore ouvert (« maquette 3D (M07), que les images rendent, pas encore ouverte sur ce serveur ») ;
  M07 impossible ici (raison de M07). Aucun verrou « lot L5 » : le choix des vues est fait dans ce lot.
- `mission-carte.ts` AVANT
  ```ts
  const grilleDe = (sel) => (reel.film && M15 ? grilleFilm() : reel.m07 && M07 ? grilleM07() : undefined);
  const devis = devisDeSelection(validation.selection, { maintenant, ...options(gv) });
  ```
  APRÈS (`reel.images` absent : mêmes expressions, mêmes résultats)
  ```ts
  const grilleDe = (sel) => (reel.film && M15 ? grilleFilm() : reel.images && M14 ? grilleImages() : reel.m07 && M07 ? grilleM07() : undefined);
  const quantites = reel.images ? quantitesDeValidation(validation) : undefined;
  const devis = devisDeSelection(validation.selection, { maintenant, ...options(gv), ...(quantites ? { quantites } : {}) });
  if (reel.images && devis.lignes.some((l) => l.code === 'M14')) { choixVuesImages(reel.images.vues, validation) → refus AVANT réservation (nouveau configurateur) ; saisie images_vues }
  bloc = avecVuesImages(reel, await avecScenariosFilm(reel, blocConfigurateur(…)))   // vues seulement en 2026-12-g et M14 vendable
  ```
  + consigne au modèle « le CHOIX DES VUES … est OBLIGATOIRE … prix PAR VUE … N’invente aucune autre vue ».
- `mission-fond.ts` : route planifiée `prealables += prealablesImages(lire)`, `longs.M14 = executeurImages(…)` si
  allumé ; chat de fond : `longImages` (identité de la mission réservée, `delais`, `reglementPartiel`). Éteint : code d'avant.
- `index.ts` : `avecMissionImages(avecMissionFilm(avecMissionM07(avecMissionDeFond(…))…), lire)`.

### 2.7 Site — `ConfigurateurMission.tsx`, `RapportMission.tsx`, `PanneauMissions.tsx`, NOUVEAUX `src/lib/studio/imagesSite.ts`, `agent/images/*`

- Configurateur : quand `vuesImagesRequises` — fieldset « Vues des images (obligatoire, 6 au plus) » (cases ; condition des
  vues « sous condition » ; 3/4 gauche cochée par défaut ; 7e case inactive) ; devis recalculé avec `quantites: { M14: n }` ;
  0 vue → alerte et « Valider » inactif ; confirmation : vues choisies, légende, « seules les vues livrées sont débitées,
  chaque vue non livrée sous 7 jours vous est remboursée » ; `vuesImages` dans la validation. Bloc sans vues : HTML d'avant
  (vérifié par `configM07Front1`, `filmL51Front`).
- Rapport (interrupteur du site **`MISSION_IMAGES_SITE_ACTIF = false`**, essai local `VITE_IMAGES_SITE_ESSAI_LOCAL=1` en
  `npm run dev` seulement) : `RapportMission` AVANT `if (!modele) return film ? <section>…<CarteFilmMission/></section> : null;`
  APRÈS `return film || images ? <section>…{images && <CarteImagesMission/>}{film && <CarteFilmMission/>}</section> : null;`
  (+ même ajout sous `CarteConceptionPrete`) ; `PanneauMissions` : condition d'affichage `… || imagesMissionAffichable(…)`.
- `imagesMissionLogique.ts` (pur) : `livre` (vues finales + vues non livrées remboursées avec raison + jetons non débités) /
  `livre_sans_lien` (aperçu, chemin illisible) / `attente` (7 jours) / `rembourse` / `echec` / `absent` ;
  `imagesMissionApi.ts` : ligne M14 + seul `etat->mission_file->modules->M14` ; `CarteImagesMission.tsx` : URL signées 1 h
  par vue (`urlSigneeRendu`), relecture à chaque `maj_le` et toutes les 60 s en attente ; `VueImagesMission.tsx` : galerie légendée.

### 2.8 SQL À DÉCIDER (NON appliqué) — `supabase/migrations_a_decider/20261211120000_images_mission_reglement_par_vue.sql`

`mission_module_terminer_vues(p_module_id, p_jetons, p_artefact_ids, p_raison)` (service_role seulement) : idempotente
(`regle_le`), module démarré, mission réservée, débit `least(p_jetons, prix_jetons)` (perte absorbée comme MC-0), statut
« livre », artefacts, `verifie_le`, `resultat_visible_le`, `jetons_rembourses = 0` (contrainte
`debit_ou_remboursement` respectée), raison ≤ 2 000. Retour arrière : `drop function if exists
public.mission_module_terminer_vues(uuid, integer, uuid[], text);`. **Sans elle** : livraison complète = voie ordinaire
(fonctionne) ; livraison partielle = rien montré, M14 remboursé en entier (testé). L'index d'idempotence du film
(`20261210160000`) couvre aussi les images (clé `mission:<clé>:M14`).

## 3. Interrupteurs

| Interrupteur | Défaut | Effet allumé |
|---|---|---|
| `COPILOT_MISSION_IMAGES=actif` (serveur) | éteint | § 2.1 à 2.6 (avec ceux de M07 : `COPILOT_MISSION_M07`, `COPILOT_MISSION_ASYNC`, `COPILOT_MISSION_FOND_SECRET`, `COPILOT_MISSION_MOTEUR_DOSSIER`, `PROJET_CORE_ACCEPTER_V2=1`) |
| `MISSION_IMAGES_SITE_ACTIF` (site, constante) | false | section « Images du projet » du rapport |
| `VITE_IMAGES_SITE_ESSAI_LOCAL=1` (`.env.development.local`) | absent | allume la section en `npm run dev` SEULEMENT |

## 4. Tests

Serveur : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <f>` ;
site : `ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <f>`.

Nouveaux (32) :
- `_shared/billing/grille-images.test.ts` — 2/2 (seul le statut de M14 change ; prix, unité, palier identiques).
- `_shared/mission-file/imagesMission.test.ts` — **11/11** : devis 2026-12-g par vue ; **chaîne complète avec worker
  simulé** (dépôt image → en attente → en cours 40 % → 3 vues finales → galerie valide au contrat, débit unique = forfait) ;
  **débit par vue** (3/4 → 4 470, raison « 3/4 droite non livrée, remboursée : <raison du worker> », 1 490 rendus à la
  clôture ; 4/5 → 4 720) ; **vue en échec remboursée** (worker en échec → remboursé motivé ; toutes les vues refusées →
  remboursé avec chaque raison) ; **7 jours écoulés** (6 j 23 h on attend, 7 j + 1 min remboursé, travail annulé ; 24 h
  sans nouvelles) ; **aperçu non compté** ; **vues non choisies** (vue ajoutée par le worker et fichiers d'un autre travail
  jamais comptés ; vue « bientôt » / inconnue / aucune → refus avant dépôt) ; règlement à l'unité absent ou RPC absente →
  rien montré, remboursé (livraison complète : forfait) ; coupure avant le débit → un seul débit ; préalables ; copies testées.
- `_shared/mission-file/imagesMissionEteint.test.ts` — **3/3** : éteint (absent, « Actif », « 1 », « oui », « true »,
  vide) → **identique à l'octet près à `eteint-avant.json`** (film ET images éteints) ; allumé → différent (test non aveugle).
- `_shared/rendu/tests/fileStudioServeurImages.test.ts` — 4/4 (concordance site + chat ; options plus strictes ; dépôt ;
  refus avant insertion, plafond, identité).
- `copilot-chat/agent/mission-images.test.ts` — 7/7 (même objet éteint ; sortie identique sans M14 ; vues proposées ;
  validation 3 vues = 4 470 et saisie ; **vues non choisies / non proposées refusées** avant réservation ; total confirmé
  différent → refusé ; action `vues_images` ; « impossible ici » dans l'ordre ; route planifiée).
- `src/spaces/copilot/rendu/imagesMissionFront.test.ts` — 5/5 (configurateur réel avec vues ; rapport livré / partiel /
  attente / remboursé / échec / aperçu / absent ; interrupteur du site).

Existants, SANS modification (tous verts) : billing `catalogue-table` 10, `grille-2026-12-b` 7 (+4 sautés), `grille-film` 2,
`grille-m07` 3, `integration14-packs` 3, `mission` 21, `tarifsFonctionnalites` 4 ; conversation `blocs` 12,
`formulations-bancaires-formes` 5 ; mission-carte `configurateur` 7, `execution` 8, `parcelleCadastrale` 10, `port-supabase` 10 ;
mission-file `filmMission` 11, **`filmMissionEteint` 2**, `fond` 3, `identite` 3, `missionM07` 6, `parcoursIntegration` 5,
`parcoursIntegration2` 4, `tranche` 6 ; moteur `fileMoteur` 4, `fileMoteurServeur` 3 ; rendu `commande` 12, `depotSupabase` 1,
`fileStudioServeur` 7, `renouvellementDepot` 7, `runpodCommande` 3 ; agent `film-l5-1` 10, `mission-carte` 5, `-documents` 9
(+4 sautés), `-interrupteur` 3, `-reel` 8, `-tick` 2, `mission-fond` 6, `mission-m06-1` 11, `mission-m07` 5, `mission` 48,
`parcours-integration-1` 4, `-2` 6, `-3` 4, `parcours-mission-1` 14, `studio-mission` 2, `banque-declenchement-1` 14, `-phase2` 13,
`-phase3` 10, `branchements-chat-1-chaine` 12, `branchements-chat-2` 6, `film-titre-1` 9, `vis17-parcours` 5,
`vis46-films-chat` 9, `vis83-variantes-configurateur` 4 ; **goldens** `registre-golden` 17, `mission-carte-golden` 11,
`urbanisme-golden` 11 ; site `configM07Front1` 6 (+1), `filmL51Front` 7 (+1), `configurateur` 6, `configurateurPrix` 3,
`parcoursAffichage1` 7, `rendu` 19, `livrablesMission` 2, `reponseMission` 3, `agentLogique` 18, `journalMission` 2.
**`mission-film.test.ts` 4/6** : les 2 échecs sont les assertions l. 65 et 88 (décision en attente, FILM-L5-1 § 0), NON
modifiées. (Premier lancement de `catalogue-table` / `grille-2026-12-b` en échec = copie partielle : `supabase/scripts/mc0_devis`,
`mc3_devis`, `mc3_generer.ts` ajoutés au sparse-checkout, puis verts.)

`taille-deploiement` **5/5** : copie déployée de copilot-chat **3 596 155 → 3 622 588 octets** (+26 433 ; 254 → 258
fichiers), sous 4 000 000.

tsc `--strict --noEmit` : `copilot-chat/index.ts` entier (`tsconfig.index.json`) **0 erreur** ; les 5 fichiers de test
serveur (même configuration) **0 erreur** ; fichiers du site modifiés / créés + `imagesMissionFront.test.ts` (options de
`tsconfig.app.json`, alias) **0 erreur**.

ESLint (configuration du dépôt, paquets copiés hors du montage) sur les 26 fichiers touchés : **aucun problème nouveau**.
Déjà présents, inchangés : `PanneauMissions.tsx` 2 (`react-hooks/set-state-in-effect`), `configurateur.ts` 1
(`no-irregular-whitespace`, espace insécable de `prixSaisiNet`).

## 5. Limites

1. **Aucune image réelle** : worker SIMULÉ (forme du résultat recopiée de `worker/src/image.ts` l. 612-630 de
   `mpp-integration-16`, lu sans rien modifier). Premier essai réel à faire (PC allumé, Unreal fermé).
2. **Débit partiel = migration à appliquer** (§ 2.8). Sans elle, une livraison partielle est remboursée en entier et ses
   images ne sont pas montrées (le rendu est perdu pour le client, jamais facturé à tort).
3. **Une seule image par mission** : 6 vues au plus (limite du worker et de la base par travail). Au-delà : plusieurs
   travaux, non fait.
4. **M14 + M15 dans la même mission, les deux interrupteurs allumés** : la grille du film (2026-12-f, M14 « bientôt »)
   garde la priorité → M14 n'y est pas vendable. Il faut une grille commune (D-IM-3).
5. « Définition finale » = `resultat.qualite === 'finale'` du worker. Une vue finale livrée plus petite que 2 880 px (cadrage
   décentré, VIS-14) compte comme livrée ; l'avertissement du worker est montré.
6. Ligne M14 d'une livraison partielle : `jetons_rembourses = 0` (contrainte MC-0) ; la part non débitée est rendue à la
   clôture avec la réservation ; le rapport l'affiche comme « jetons non débités ».
7. Aucun avis « vos images sont prêtes » dans la conversation (le titre de publication de fin reste celui d'avant pour M14 ;
   le film a le sien, `titrePublication`).
8. Maquette rendue : dernière version enregistrée (règle du film d'avant FILM-PONT-ATELIER-1) — § 6.

## 6. Raccord FILM-PONT-ATELIER-1 (branche `film-pont-atelier-1`, cbd1031d — NON fusionnée)

Ses fonctions : `versionsAtelier.ts` (`listerVersionsAtelier`, `versionsAtelierDevis`, `choisirVersionAtelier`) et
`portStudioServeur(…).versionEnregistree(conceptionId, n)`. Raccord exact pour M14, à faire à l'intégration :
1. `_shared/mission-file/imagesMission.ts`, `lireChoixImages` : lire `version_n` (entier ≥ 1, exige `conception_id`), comme
   `lireChoixFilm` de cette branche ; `ChoixImages` gagne `versionN`.
2. même fichier, `conceptionARendre(a, conceptionDuDevis)` — SEUL appel à remplacer : si `versionN` est donné →
   `await a.port.versionEnregistree!(conceptionId, versionN)` (null → `PanneModule` motivée, jamais une autre version) ;
   sinon règle d'aujourd'hui (dernière version). Appelée une seule fois, dans `enfiler`.
3. `copilot-chat/agent/mission-carte.ts`, branche « valider » (bloc `if (reel.images && …M14)`) : après `choixVuesImages`,
   `choisirVersionAtelier(versions, validation.<clé de version>)` (refus si null, avant réservation) et ajouter
   `{ conception_id, version_n }` à `saisieDesVues(vues, conceptionId)` (ajouter le paramètre `versionN`).
4. **D-FPA-3, recommandation suivie : UNE version de l'Atelier pour M14 et M15 dans une même mission** → étendre
   `versionAtelierRequise` à `['M14', 'M15']` (une ligne, `configurateur.ts` de cette branche) et poser la MÊME
   `{ conception_id, version_n }` dans `images_vues` et `film_scenario`.
5. Conflits de fusion attendus (ajouts des deux côtés, garder les deux) : `blocs.ts`, `configurateur.ts`, `mission-carte.ts`,
   `ConfigurateurMission.tsx`, `fileStudioServeur.ts`, `index.ts`.

## 7. Décisions pour Albé

- **D-IM-1 — règle de débit partiel** : `min(prix catalogue de k vues, forfait × k / n)` (recommandée : jamais plus que le
  devis ni que le catalogue ; 4 vues sur 5 = 4 720 et non 5 960). Variante : celle de commande-image (`min(prix de k vues,
  réserve)`), qui facture 4 vues sur 5 au prix de 5.
- **D-IM-2 — migration `20261211120000`** (règlement par vue) : à appliquer AVANT d'allumer `COPILOT_MISSION_IMAGES`.
- **D-IM-3 — grille commune M14 + M15** : intégrer l'ouverture de M14 dans 2026-12-d (OFFRE-GRILLE-1) ou créer une grille
  « f + g » ; sans elle, une même mission ne peut vendre que l'un des deux quand les deux interrupteurs sont allumés.
- **D-IM-4 — vue par défaut** : 3/4 gauche seule (recommandé, prix par vue) ou pack plaquette (6 vues, 7 390 jetons).
- **D-IM-5 — plus de 6 vues** : plusieurs travaux par mission (non fait) ou plafond à 6 (aujourd'hui).
- **D-FPA-3** : une seule version de l'Atelier pour M14 et M15 (raccord § 6.4).

## 8. Vérification (PowerShell, sur le PC)

Dans un dossier séparé (le dossier principal reste sur `main`), avec une jonction vers `node_modules`, puis retrait :

```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 log --oneline -4 images-mission-1
git -C C:\Users\maigr\Dev\mimmoza-front-v2 diff --stat film-l5-1 images-mission-1
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add C:\Users\maigr\Dev\_wt-images-mission images-mission-1
cmd /c mklink /J C:\Users\maigr\Dev\_wt-images-mission\node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-images-mission
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @(
  "supabase/functions/_shared/billing/grille-images.test.ts",
  "supabase/functions/_shared/mission-file/imagesMission.test.ts",
  "supabase/functions/_shared/mission-file/imagesMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/_shared/mission-file/tranche.test.ts",
  "supabase/functions/_shared/rendu/tests/fileStudioServeurImages.test.ts",
  "supabase/functions/_shared/rendu/tests/fileStudioServeur.test.ts",
  "supabase/functions/_shared/mission-carte/execution.test.ts",
  "supabase/functions/_shared/billing/mission.test.ts",
  "supabase/functions/copilot-chat/agent/mission-images.test.ts",
  "supabase/functions/copilot-chat/agent/mission-film.test.ts",
  "supabase/functions/copilot-chat/agent/film-l5-1.test.ts",
  "supabase/functions/copilot-chat/agent/mission-fond.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts"
)
foreach ($t in $T) { Write-Host "== $t"; node --experimental-transform-types --no-warnings --import $S --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }
$F = @("src/spaces/copilot/rendu/imagesMissionFront.test.ts", "src/spaces/copilot/rendu/configM07Front1.test.ts", "src/spaces/copilot/rendu/filmL51Front.test.ts")
foreach ($t in $F) { Write-Host "== $t"; node --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
npx eslint src/spaces/copilot/agent/images src/lib/studio/imagesSite.ts src/spaces/copilot/rendu/composants/ConfigurateurMission.tsx supabase/functions/_shared/mission-file/imagesMission.ts supabase/functions/copilot-chat/agent/mission-images.ts
# Retrait : la jonction d'abord (rmdir ne supprime QUE le lien, pas le node_modules d'origine), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-images-mission\node_modules
git worktree remove C:\Users\maigr\Dev\_wt-images-mission
```
Attendu : tout vert sauf `mission-film.test.ts` 4/6 (l. 65 et 88, décision en attente). Mise en production (AUTRE
conversation, après D-IM-2 et D-IM-3) : appliquer la migration, puis `supabase secrets set COPILOT_MISSION_IMAGES=actif`
(avec les interrupteurs de M07), puis `MISSION_IMAGES_SITE_ACTIF = true`. Retour arrière : `supabase secrets unset
COPILOT_MISSION_IMAGES` (M14 redevient « bientôt » ; une mission lancée garde son devis ; un travail déposé reste dans la file).

## 9. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS immobilier, Supabase Edge Functions Deno/TypeScript + site React/Vite). Dépôt mimmoza-front-v2,
branche proposée « images-mission-1 » depuis « film-l5-1 » (b43edaec). Pas de push, pas de déploiement, aucune migration
appliquée, aucun prix changé. Modèle suivi : M15 film (FILM-MISSION-1, FILM-L5-1).

BUT : vendre le module M14 « Perspective photoréaliste » (149 € HT la vue = 1 490 jetons, palier 5 vues 590 €, prix
inchangés) dans la mission à la carte en tâche de fond : images rendues par le worker Unreal du PC (table studio_jobs,
type « image » → JPEG dans le seau studio-rendus), derrière COPILOT_MISSION_IMAGES=actif (éteint par défaut ; éteint =
mission identique à l'octet près, eteint-avant.json). Règles : vues choisies au devis (catalogue VIS-03/VIS-04, 1 à 6),
débit PAR VUE livrée en définition finale (aperçu jamais compté), 7 jours max + 24 h sans nouvelles, remboursement motivé
de chaque vue non livrée.

FAIT :
1. _shared/billing/grille-images.ts : grille candidate 2026-12-g = 2026-12-c + M14 « disponible » (seul changement).
2. _shared/rendu/optionsImagesServeur.ts + fileStudioServeur.ts (deposerImages) : dépôt service_role au nom de la mission,
   options validées dans le code (vues du catalogue, qualite « finale », livraison légendée « Rendu du projet — non
   contractuel »), maquette = version enregistrée relue chez le propriétaire, idempotence fiche.cle_mission, plafond 2.
3. _shared/mission-file/imagesMission.ts : ExecuteurLong M14 (prealableImages : saisie images_vues, nb vues = quantité du
   devis ; finaliser : vues finales choisies seulement → bloc galerie_images ; reglementVues ; DELAIS_IMAGES 7 j / 24 h).
4. tranche.ts : ExecuteurLong.reglementPartiel + port enveloppé (terminerPartiel au moment du « visible ») ; execution.ts /
   port-supabase.ts : PortFacturationMission.terminerPartiel facultatif (RPC mission_module_terminer_vues).
   Débit : k = n → forfait ; sinon min(prix catalogue de k vues, floor(forfait × k / n)) ; k = 0 → remboursé.
5. configurateur.ts / blocs.ts : devisDeSelection({ quantites }), ValidationMission.vuesImages (action vues_images),
   bloc vuesImages / vuesImagesDefaut ; copilot-chat/agent/mission-images.ts (avecMissionImages, raisonImagesImpossible,
   choixVuesImages) ; branché dans mission-carte.ts, mission-fond.ts, index.ts.
6. Site : ConfigurateurMission.tsx (choix des vues, prix par vue) ; rapport de mission (agent/images/*, imagesSite.ts,
   MISSION_IMAGES_SITE_ACTIF = false).
7. supabase/migrations_a_decider/20261211120000_images_mission_reglement_par_vue.sql (NON appliquée).
8. Tests : 32 nouveaux ; existants verts sauf mission-film.test.ts l. 65 et 88 (décision en attente, non modifiés) ;
   goldens 17/11/11 ; taille 3 622 588 octets ; tsc 0 erreur ; ESLint sans problème nouveau.

RESTE À FAIRE :
- Raccord FILM-PONT-ATELIER-1 (journal § 6) : version de l'Atelier choisie au devis (versionEnregistree dans
  conceptionARendre ; choisirVersionAtelier dans mission-carte.ts ; une seule version pour M14 et M15).
- Décisions Albé : D-IM-1 règle de débit partiel, D-IM-2 appliquer la migration, D-IM-3 grille commune M14 + M15,
  D-IM-4 vue par défaut, D-IM-5 plus de 6 vues.
- Essai réel (PC allumé) avant toute vente ; avis « vos images sont prêtes ».
```
