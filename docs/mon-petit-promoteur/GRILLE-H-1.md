# GRILLE-H-1 — vendre M14 (images) et M15 (film à 149 € HT) par-dessus la grille réelle de production (15/12/2026)

Branche `grille-h-1`, partie de `3d29bf62` (PRODUCTION, MEP 43). Aucun push, aucun déploiement, aucune migration
appliquée, aucune écriture Supabase (lectures SELECT seulement, 15/12 vers 19 h).

## 0. Ce que la base dit (lecture seule, 15/12 soir)

| Constat | Valeur |
|---|---|
| Grille **active** | **`2026-12-e`**, empreinte `00769846` (et non 2026-12-d : voir journal) |
| Journal `billing_grille_journal` | 1) publication **2026-12-d** (M07 « bientôt » → « disponible ») 16 h 50 ; 2) **réactivation 2026-12-c** 16 h 51 ; 3) publication **2026-12-e** (même changement) 16 h 51 |
| Contenu de 2026-12-e | = 2026-12-c + M07 « disponible » (49 € HT = 490 jetons). M14 149 € la vue (palier 5 vues 590 €) et M15 149 € : **« bientôt »**. M08, M09, M12a, M12b : « bientôt ». Packs Dossier banque et Commercialisation : « bientôt ». Acte `film_60s` : « Film 60 s 4K », 149 € |
| Versions en base | a, b, c, d, e — **f, g, h absentes** |
| Fonctions qui lisent la grille | toutes déployées (verify_jwt réel lu par l'outil Supabase, § 5) ; `stripe-*` non déployées |
| Rendus | file `studio_jobs` (image 57 terminées, film 43 terminés), machine `pc-Mimmoza` « prêt », **vue le 14/12 à 12 h 56** (worker à relancer) ; bucket `maquettes` présent ; `rendu_commandes` : 2 lignes |
| Versions de l'Atelier (`agent_conception_versions`) | **0** ligne |

Conséquence directe : la publication d'administration suivante s'appellerait **2026-12-f**, numéro déjà porté dans le
code par la grille figée du film (`grille-film.ts`, comme 2026-12-g pour les images et 2026-12-h pour la grille unique).
Ce lot réserve ces trois numéros (§ 2).

## 1. Chemin choisi : (b) publication depuis Administration › Tarifs, **sans migration**

| Chemin | Ce qu'il apporte | Ce qu'il coûte | Verdict |
|---|---|---|---|
| (a) migration h régénérée sur 2026-12-e | structure de h : mention « à valider par un professionnel » sur tous les modules, packs Dossier complet P1–P3 et Dossier projet, Dossier banque sans M17 (359 €), Commercialisation sans M18 | code `GRILLE_2026_12_H_ACTIVE` + migration + 11 fonctions dans le **même créneau** (sinon `CATALOGUE_DESYNCHRONISE` : aucun devis possible entre la migration et le déploiement) ; 58 tests de structure à reprendre ; la migration actuelle refuse de s'appliquer (exige 2026-12-c active) | **non maintenant** : rien de ce qu'elle ajoute n'est vendable avant Stripe (tous les nouveaux packs restent « bientôt », D-OG-4) |
| **(b) publication d'administration** | M14 et M15 « disponibles » aux prix déjà en base (149 €/vue, 590 € les 5 ; film 149 € HT), M07 inchangé, libellé de l'acte film « Film 60 s Full HD 1080p » | un remplaçant de `GRILLE_2026_12_H_ACTIVE` dans le code (la grille **publiée** devient la grille unique du devis) + réservation des numéros f/g/h ; 2 fonctions à redéployer avant de publier | **retenu** : réversible en un clic (« Réactiver 2026-12-e »), aucune migration, rien de ce qu'Albé a publié n'est perdu (la publication part de 2026-12-e) |
| (c) combinaison | (b) maintenant, (a) plus tard (structure h régénérée sur la grille alors active, avec Stripe) | — | **c'est le plan** : (b) dans ce lot ; (a) = lot « GRILLE-H-STRUCTURE » quand Stripe arrive |

Pourquoi le code devait changer quand même : avec la constante h à `false`, les interrupteurs du film / des images
chiffrent le devis dans les grilles **figées** 2026-12-f / 2026-12-g, que la base refuse (`CATALOGUE_DESYNCHRONISE` :
seule la version active et son empreinte sont acceptées). Et sans le code, une grille publiée avec M14 / M15
« disponibles » les rendrait **cochables et chiffrés sans exécutant** (mesuré : test 6 de `grille-h-1.test.ts` échoue
avec `GRILLE_PUBLIEE_UNIQUE = false`). D'où l'ordre impératif : **déployer copilot-chat AVANT de publier**.

## 2. Code (AVANT / APRÈS)

### 2.1 `supabase/functions/_shared/billing/catalogue.ts` — remplaçant de `GRILLE_2026_12_H_ACTIVE`

AVANT :
```ts
export const GRILLE_2026_12_H_ACTIVE = false as boolean;
…
export function grilleUniqueActive(): GrilleMission | undefined {
  return GRILLE_2026_12_H_ACTIVE ? grilleActive() : undefined;
}
```
APRÈS :
```ts
export const GRILLE_2026_12_H_ACTIVE = false as boolean;          // inchangé : structure de h NON livrée
export const GRILLE_PUBLIEE_UNIQUE = true as boolean;              // GRILLE-H-1 (retour arrière : false)
let grillePublieeAppliquee = false;                                // posé par grilleDynamique.ts seulement
export function definirGrillePubliee(v: boolean): void { grillePublieeAppliquee = v; }
export function grillePublieeEnVigueur(): boolean { return grillePublieeAppliquee; }
…
export function grilleUniqueActive(): GrilleMission | undefined {
  return GRILLE_2026_12_H_ACTIVE || (GRILLE_PUBLIEE_UNIQUE && grillePublieeAppliquee) ? grilleActive() : undefined;
}
```
La grille unique = la grille **lue en base et appliquée** (2026-12-e aujourd'hui, 2026-12-i après publication). Sans
grille lue en base (tests Node, lecture impossible, grille incompatible) : calcul d'avant à l'identique — c'est ce qui
garde les 26 tests des grilles figées verts sans les toucher (§ 3).

### 2.2 `supabase/functions/_shared/billing/grilleDynamique.ts`

AVANT : `versionSuivante(['…-a',…,'…-e'])` → `2026-12-f`. APRÈS :
```ts
export const VERSIONS_RESERVEES: readonly string[] = [VERSION_GRILLE_FILM, VERSION_GRILLE_IMAGES, VERSION_GRILLE_H];
export function versionSuivante(existantes, maintenant) {           // saute f, g, h → 2026-12-i
  let v = versionSuivanteBrute(existantes, maintenant);
  const prises = [...existantes];
  while (VERSIONS_RESERVEES.includes(v)) { prises.push(v); v = versionSuivanteBrute(prises, maintenant); }
  return v;
}
```
et `appliquerGrilleServeur` pose `definirGrillePubliee(true)` en cas de succès (instantané / restauration compris :
un calcul d'administration ne laisse jamais l'état modifié).

### 2.3 `supabase/functions/copilot-chat/agent/mission-carte.ts`

AVANT : en grille unique, M07 / M14 / M15 sans exécutant étaient **toujours** ajoutés aux « impossibles ici ».
APRÈS : seulement s'ils sont **« disponibles »** dans la grille unique (un module « bientôt » garde son état « bientôt ») :
```ts
const vendableUnique = (code: string) => unique?.modules.find((m) => m.code === code)?.statutOffre === 'disponible';
const impossiblesUnique = [...impossiblesBase, ...[ …M07, M15, M14 sans exécutant… ].filter((i) => vendableUnique(i.code))];
```
Validation — AVANT : `const gv = reel.film && validation.versionGrille === VERSION_GRILLE_FILM ? grilleFilm() : …`
APRÈS : `const gv = unique && validation.versionGrille === unique.version ? unique : reel.film && … ` (défense : jamais
une grille figée de même numéro ; test qui échoue sans elle).

### 2.4 Site — 6 constantes allumées (un commit chacune, `git revert <sha>` pour revenir)

`MISSION_FILM_SITE_ACTIF`, `MISSION_IMAGES_SITE_ACTIF`, `IMAGES_BILAN_SITE_ACTIF`, `REPRISE_COMMANDE_IMAGE_SITE_ACTIF`,
`FILM_LIVRAISON_REELLE_SITE_ACTIF`, `FILM_DECLINAISONS_SITE_ACTIF` : `false` → `true` (affichage / lecture seule).
**`FILM_4K_SITE_ACTIF` reste `false`** (aucun lien 4K ; le libellé de l'acte passe à « Full HD 1080p » par la publication).

## 3. Les « 58 tests » : ce qui reste

Les 58 échecs mesurés par TOUT-EN-LIGNE-1 venaient de la **structure** de h (`GRILLE_2026_12_H_ACTIVE = true`). Ce lot
ne la livre pas : ils restent verts sans modification. Mesure du remplaçant (`GRILLE_PUBLIEE_UNIQUE = true` sans la
condition « grille lue en base ») : **26 échecs**, tous des tests des grilles **candidates figées** (2026-12-c-m07,
2026-12-f, 2026-12-g : `mission-m07` 3, `mission-film` 3, `mission-images` 3, `film-l5-1` 2, `film-pont-atelier-1` 1,
`pi5b` 3, `pi5-version-atelier-images` 1, `pi6` 3, `filmMissionEteint` 2, `imagesMissionEteint` 2,
`grille-2026-12-h` 1, `tout-en-ligne-1-bout-en-bout` 1) + **1 vraie régression** (`mission-carte-reel` : M07 / M14 / M15
« bientôt » requalifiés « impossibles ici ») **corrigée dans le code** (§ 2.3). Avec la condition « grille lue en base »,
les tests des grilles figées décrivent le calcul sans grille publiée et restent valables : **1 seul test modifié**, dans
un commit « À VALIDER PAR ALBÉ » (`tout-en-ligne-1-bout-en-bout.test.ts`, 1 assertion, justifiée ligne par ligne).

## 4. Exécution : PC d'Albé, jamais RunPod (lecture du code + tests)

- **Mission (M14 / M15)** : `_shared/mission-file/filmMission.ts` et `imagesMission.ts` déposent dans `studio_jobs` par
  `rendu/fileStudioServeur.ts` (worker Unreal du PC). Leur graphe d'imports ne contient **pas** `rendu/executeurs.ts`
  ni aucune trace de RunPod (test « code : … aucun exécutant RunPod dans leur graphe »).
- **Commande d'images** (outil `commander_image` du chat derrière `COPILOT_COMMANDE_IMAGES`, et panneau « Images & film
  pro » de la maquette) : appel de `commande-image-v1`, qui choisit l'exécutant par `choisirExecuteur(RENDU_EXECUTEUR)` :
  absent → PC ; `runpod` **et** clé + endpoint RunPod → RunPod ; `runpod` sans clé → PC (repli dit). Test de bout en
  bout : grille 2026-12-i publiée → vente ouverte (M14 « disponible »), devis 1 490 jetons, confirmation → **soumise au
  PC** avec `RENDU_EXECUTEUR` absent ET `runpod` sans clé, **0 appel réseau**. En production : vérifier que
  `RENDU_EXECUTEUR` et `RUNPOD_*` sont **absents** des secrets (étape 4).
- **Film depuis la maquette** : `creerTravail` (type `film`, file `studio_jobs`) → worker du PC.
- Limite constatée (lecture du code) : en **mission**, M14 / M15 restent « impossibles ici » tant que manquent la tâche
  de fond (`COPILOT_MISSION_ASYNC`, secret `COPILOT_MISSION_FOND_SECRET`, Vault, migration PA-1), M07 par le **service
  moteur** (`COPILOT_MISSION_M07` : `raisonFilmImpossible` / `raisonImagesImpossible` l'exigent, incompatible avec
  `COPILOT_M07_MAQUETTE`) et une **version de l'Atelier 3D** (0 en base). Ils sont alors affichés, avec la raison, jamais
  vendus. Les essais du soir se font donc par la **maquette 3D** (panneau « Images & film pro ») et par le chat.

## 5. Fonctions touchées (fermeture des imports, `verify_jwt` réel lu dans Supabase)

| Fonction | verify_jwt | À redéployer ? |
|---|---|---|
| **admin-tarifs-v1** | true | **OUI, avant de publier** (numéros réservés : sinon la publication s'appellerait 2026-12-f) |
| **copilot-chat** | false | **OUI, avant de publier** (grille publiée = grille unique ; M14 / M15 jamais vendus sans exécutant) |
| commande-image-v1 | true | non requis (comportement identique : lit déjà la grille publiée et ouvre la vente si M14 est « disponible ») |
| agent-proactif-v1 (false), commande-image-depot-v1 (false), export-report-v1, facade-ai-render, relire-plan-v1, rendu-travaux-v1, stream-estate-ingest-v1, studio-ai (true) | — | non requis (importent `catalogue.ts` / `grilleDynamique.ts` sans lire ce qui change) ; à la prochaine MEP |
| stripe-create-checkout, stripe-webhook | — | non déployées en production |

## 6. Plan de bascule (PowerShell, Albé) — rien de ce qui suit n'engage de dépense

Une seule fenêtre PowerShell, dans cet ordre. **Ne jamais appliquer** `20261210120000_offre_grille_2026_12_d.sql` ni
`20261211160000_grille_unique_2026_12_h.sql` (aucune migration dans ce lot).

### Étape 0 — paramètres et branche
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$ProjectRef = 'fwvrqngbafqdaekbdfnm'
$Bundle = "$HOME\Downloads\grille-h-1.bundle"
git status                                      # doit être propre
git fetch origin
git log --oneline -1 origin/main                # attendu : 3d29bf62 (MEP 43)
git fetch $Bundle grille-h-1:grille-h-1
git log --oneline -1 grille-h-1                 # attendu : SHA du compte rendu
git checkout main
git merge --ff-only grille-h-1
```
Retour : `git checkout main; git reset --hard origin/main` (rien n'est poussé).

### Étape 1 — admin-tarifs-v1 (verify_jwt = true)
```powershell
npx supabase functions deploy admin-tarifs-v1 --project-ref $ProjectRef --yes
```
Effet : aucun tant qu'on ne publie pas. Essai : `/admin/tarifs` s'affiche, « Historique des grilles » montre 2026-12-e active.
Retour : `git checkout 3d29bf62 -- supabase/functions` ; même commande ; `git checkout main -- supabase/functions`.

### Étape 2 — copilot-chat (verify_jwt = false, copie compacte)
```powershell
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref $ProjectRef --no-verify-jwt --yes }
```
Attendu : copie 3 793 339 octets (314 fichiers). Effet sur 2026-12-e : aucun visible (M07 vendu 49 € comme avant ;
M14 / M15 « bientôt »). Essai : « Fais-moi une faisabilité à Ascain » → configurateur identique, version 2026-12-e.
Retour : `git checkout 3d29bf62 -- supabase/functions` puis les trois commandes, puis `git checkout main -- supabase/functions`.

### Étape 3 — site (Vercel) : 6 constantes allumées
```powershell
git push origin main
git log --oneline -1                            # noter le SHA
```
Attendre « Ready » sur Vercel › Deployments pour CE SHA. Effet : affichage seulement (rapport de mission : sections
film / images, qui ne s'affichent que pour une mission qui en contient). Retour d'une constante :
`git revert --no-edit <sha du commit>` puis `git push origin main` ; retour complet : Vercel › Deployments ›
déploiement précédent › « Promote to Production ».

### Étape 4 — secrets de rendu (lecture ; un seul secret à poser s'il manque)
```powershell
npx supabase secrets list --project-ref $ProjectRef | Select-String 'RENDU_|RUNPOD_'
```
Attendu : **aucune** ligne `RENDU_EXECUTEUR` ni `RUNPOD_…` (sinon : `npx supabase secrets unset RENDU_EXECUTEUR --project-ref $ProjectRef`) ;
une ligne `RENDU_DEVIS_SECRET`. Si elle manque (commande d'images « pas encore ouverte ») :
```powershell
$s = [Convert]::ToBase64String((1..32 | ForEach-Object { [byte](Get-Random -Maximum 256) }))
npx supabase secrets set "RENDU_DEVIS_SECRET=$s" --project-ref $ProjectRef
```
Retour : `npx supabase secrets unset RENDU_DEVIS_SECRET --project-ref $ProjectRef` (seulement s'il vient d'être posé).

### Étape 5 — interrupteurs (même liste + 4 noms ; 52 → 56)
```powershell
$Actuels = 'COPILOT_CADASTRE_CACHE,COPILOT_CADASTRE_RELANCE,COPILOT_ETUDE_MARCHE_NEUF_CARREZ,COPILOT_ETUDE_MARCHE_NEUF_ECLN,COPILOT_ETUDE_MARCHE_PERIODE,COPILOT_ETUDE_MARCHE_SEGMENTS,COPILOT_FAISA_ASSIETTE,COPILOT_FAISA_GARDE_EMPRISE,COPILOT_FICHE_RELECTURE_DOCUMENT,COPILOT_GARDE_CHIFFRES,COPILOT_GARDE_CHIFFRES_LIBELLE,COPILOT_INSEE_ARRONDISSEMENT,COPILOT_LOGEMENTS_UNIQUE,COPILOT_MIMMO_BIM17,COPILOT_MISSION_CARTE,COPILOT_MISSION_REPLI_ECLN,COPILOT_REPONSE_BLOCS,COPILOT_SYNTHESE_URBANISME,COPILOT_URBA_CHIFFRES,COPILOT_URBA_FICHE_RELECTURE,COPILOT_URBA_LECTURE_ELARGIE,COPILOT_URBA_MIXITE,COPILOT_URBA_RNU,COPILOT_URBA_RUPTURES,COPILOT_USAGE_COUTS,COPILOT_VARIANTES_PRIX_NEUF_STRICT,COPILOT_VARIANTES_PROGRAMME,DVF_ARRONDISSEMENT_FOURNI,COPILOT_CHAT_FAISA_2,COPILOT_M01_COMMUNE_GARDEE,COPILOT_MISSION_FACE_UNIQUE,COPILOT_BILAN_DUREES,COPILOT_BILAN_HYPOTHESES_COUT,COPILOT_BILAN_MARCHAND,COPILOT_VARIANTES_PROGRAMME_OFFRE=chat,COPILOT_VARIANTES_CHOIX_SANS_BILAN,COPILOT_VARIANTES_MIXITE_ECARTEE_DITE,COPILOT_VARIANTE_MISSION,COPILOT_VARIANTE_RETENUE,COPILOT_SECOND_BILAN_PRIX_M13,COPILOT_LECTURE_REPONSES,COPILOT_FAISA_VARIANTES_2,COPILOT_CARTE_PRIX_FONCIER,COPILOT_MAQUETTE_3D,COPILOT_M07_MAQUETTE,COPILOT_MISSION_MULTI_PARCELLES,COPILOT_MISSION_M06_QUESTION,COPILOT_MISSION_PLAFOND_SAISI,COPILOT_MISSION_ARRET_DEPENDANTS,COPILOT_MIXITE_ENTRE_PAGES,COPILOT_MISSION_COHERENCE_1,COPILOT_CARTE_PROGRAMME'
($Actuels -split ',').Count                     # 52 (si la valeur a changé depuis, partir de la vraie)
$Liste = $Actuels + ',COPILOT_MISSION_FILM,COPILOT_MISSION_IMAGES,COPILOT_COMMANDE_IMAGES,COPILOT_FILM_QUALITE_EXIGEE'
($Liste -split ',').Count                       # 56
npx supabase secrets set "COPILOT_INTERRUPTEURS=$Liste" --project-ref $ProjectRef
```
Effet (≈ 1 min) : outil `commander_image` dans le chat (vente encore fermée tant que M14 est « bientôt ») ; film et
images de **mission** : « impossibles ici » avec la raison (tâche de fond absente) dès qu'ils seront ouverts — jamais vendus.
Retour : `npx supabase secrets set "COPILOT_INTERRUPTEURS=$Actuels" --project-ref $ProjectRef`.

### Étape 6 — publication (Administration › Tarifs, aucune migration)
1. `/admin/tarifs` → groupe **« Mission à la carte — modules »** → **M14 · Perspective photoréaliste** : Statut
   « Bientôt » → **« Ouvert »** ; **M15 · Film 60 s** : Statut « Bientôt » → **« Ouvert »**. Ne toucher à aucun prix
   (M14 149 €, palier 5 : 590 € ; M15 149 €). M07 reste « Ouvert » ; M08, M09, M12a, M12b restent « Bientôt ».
2. Groupe **« Studio 3D — à l'unité »** → ligne « Film 60 s 4K » : Libellé → **`Film 60 s Full HD 1080p`** (149 € inchangé).
3. **« Publier 3 changements »** → « Confirmer la publication ». Le récapitulatif doit annoncer **2026-12-i**.
4. Contrôle (éditeur SQL) :
```powershell
"select version_grille, empreinte, active from public.billing_catalogue_versions order by cree_le; select code, statut_offre, prix_ht_eur, libelle from public.billing_catalogue c join public.billing_catalogue_versions v using (version_grille) where v.active and code in ('M07','M08','M09','M12a','M12b','M14','M15','film_60s') order by code;" | Set-Clipboard
```
Attendu : **2026-12-i** active ; M07, M14, M15 `disponible` (49 / 149 / 149) ; M08, M09, M12a, M12b `bientot` ;
film_60s « Film 60 s Full HD 1080p », 149. Les fonctions relisent la grille en ≤ 60 s.
**Si la version publiée s'appelle 2026-12-f** (étape 1 oubliée) : « Historique des grilles » › 2026-12-e › **« Réactiver »**
tout de suite, faire l'étape 1, republier.
Retour : `/admin/tarifs` › « Historique des grilles » › ligne **2026-12-e** › **« Réactiver »** (M14 / M15 redeviennent
« bientôt », la vente d'images se referme, M07 reste ouvert).

### Étape 7 — PC d'Albé : worker de rendu
Lancer le worker du Studio sur le PC (RTX 5070 Ti), comme d'habitude, puis contrôler qu'il est vu :
```powershell
"select worker_id, etat, vu_le, version from public.studio_machines;" | Set-Clipboard
```
Attendu : `pc-Mimmoza`, `pret`, `vu_le` de moins d'une minute (au 15/12 : 14/12 12 h 56 — worker arrêté).

### Étape 8 — essais sur la maquette d'Ascain (exécutés sur le PC)
1. **Une commande d'image** : ouvrir la maquette 3D d'Ascain (`/maquette-3d/<id>?panneau=pro`, ou bouton « Ouvrir la
   maquette 3D » de la conversation) → « Images & film pro » → 1 vue extérieure (face), ambiance jour → l'estimation
   affiche **1 490 jetons (149 € HT)** → cocher l'accord → confirmer.
2. **Un film Full HD** : même panneau → « Film 60 s » → lancer (aujourd'hui sans débit sur ce chemin, voir décision 3).
3. Contrôle :
```powershell
"select id, statut, executeur, jetons_devis, jetons_factures, cree_le from public.rendu_commandes order by cree_le desc limit 3; select id, type, statut, worker_id, cree_le from public.studio_jobs order by cree_le desc limit 4;" | Set-Clipboard
```
Attendu : commande `executeur = pc_albe` (1 490 jetons au devis, facturés à la livraison seulement) ; deux travaux `image` et `film` pris par `pc-Mimmoza` puis `termine`. Le lien
« Télécharger en 4K » n'apparaît **pas** (FILM_4K éteint) ; la définition réelle affichée est Full HD.
4. Chat : « Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à Ascain » → configurateur version **2026-12-i** ;
   M14 et M15 affichés **« impossibles ici »** avec la raison (tâche de fond) — attendu, rien n'est vendu.
Retour : étape 6 (Réactiver 2026-12-e) ; étape 5 (liste d'avant).

## 7. Vérifications (machine 2 cœurs, vs 3d29bf62)

| Contrôle | 3d29bf62 | grille-h-1 |
|---|---|---|
| `npx tsc -b` | 0 | **0** |
| tsc index (`tsconfig.index.json`) | 0 | **0** |
| `vite build` (`--max-old-space-size=6144`) | OK | **OK** (1 min 38 s) |
| `npm test` | 2 535 / 2 519 / 0 | **2 535 / 2 519 / 0** (16 ignorés) |
| tests fonctions | 3 080 verts / 17 rouges connus | **3 091 verts** (+11, `grille-h-1.test.ts`) / **17 rouges, les mêmes** (16 Deno-only + `mep-28-interactions` daté), 10 todo, 9 ignorés |
| taille copilot-chat | — | **3 793 339 o** (314 fichiers ; plafond 4 000 000) |

## 8. Décisions pour Albé

1. **Chemin (b)** (publication d'administration, pas de migration) — **oui** (recommandé) / non, migration h complète.
2. **Libellé de l'acte film** « Film 60 s 4K » → « Film 60 s Full HD 1080p » dans la même publication — **oui** (recommandé :
   la 4K n'est pas livrée) / non (2 changements seulement).
3. **Film depuis la maquette** : aujourd'hui lancé **sans débit** (« aucun jeton débité aujourd'hui ») ; le prix de 149 €
   ne s'applique qu'à M15 en mission. Le rendre payant = lot à part — **plus tard** (recommandé pendant les essais) / maintenant.
4. **Mission M14 / M15** exécutables = tâche de fond (PA-1, secrets, `COPILOT_MISSION_ASYNC`) + M07 par le moteur +
   version de l'Atelier — **après l'essai réel du moteur** (recommandé, cohérent avec M08/M09/M12) / adapter M14 / M15 à la
   maquette proposée (lot de développement).
5. **Structure h** (mention « à valider par un professionnel » partout, packs P1–P3) — **avec Stripe** (recommandé) / avant.

## 9. Commits

| SHA | Objet |
|---|---|
| b3d5d6fa | GRILLE-H-1 : grille PUBLIÉE = grille unique du devis (GRILLE_PUBLIEE_UNIQUE, remplaçant de GRILLE_2026_12_H_ACTIVE pour la vente) — M14 / M15 vendables par une … |
| 908c9b7b | À VALIDER PAR ALBÉ : tout-en-ligne-1-bout-en-bout.test.ts — assertion « grille h inactive » rendue indépendante de la grille unique |
| bcd2a892 | GRILLE-H-1 : 10 tests — production reconstruite à l'empreinte près (2026-12-d 9437faad, 2026-12-e 00769846, lues en base), publication M14/M15 « disponibles » +… |
| c9527052 | GRILLE-H-1 : allumage du site — MISSION_FILM_SITE_ACTIF = true (film de la mission (M15) dans le rapport : vidéo Full HD signée, attente, remboursement ; affich… |
| 49adb75a | GRILLE-H-1 : allumage du site — MISSION_IMAGES_SITE_ACTIF = true (section « Images du projet » du rapport de mission (M14) ; affichage seul) ; retour arrière : … |
| 664e54bc | GRILLE-H-1 : allumage du site — IMAGES_BILAN_SITE_ACTIF = true (rapprochement vues commandées / livrées / remboursées ; lecture seule) ; retour arrière : git re… |
| 728b39c3 | GRILLE-H-1 : allumage du site — REPRISE_COMMANDE_IMAGE_SITE_ACTIF = true (commande d'images en cours retrouvée sur le compte (rendu_commandes) ; lecture seule) … |
| 73d6d521 | GRILLE-H-1 : allumage du site — FILM_LIVRAISON_REELLE_SITE_ACTIF = true (définition réelle du fichier livré (Full HD), aperçu signalé ; lecture seule) ; retour … |
| 0e5c9de0 | GRILLE-H-1 : allumage du site — FILM_DECLINAISONS_SITE_ACTIF = true (liens 9:16 / teaser si le worker les a livrés (sinon rien) ; lecture seule) ; retour arrièr… |
| fd245631 | GRILLE-H-1 : défense — à la validation, la grille publiée (unique) est relue d'abord quand elle est désignée, jamais une grille figée de même numéro (2026-12-f/… |
| (ce commit) | journal et plan de bascule `docs/mon-petit-promoteur/GRILLE-H-1.md` |
