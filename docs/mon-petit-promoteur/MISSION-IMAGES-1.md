# MISSION-IMAGES-1 — M14 (images) et M15 (film) exécutables EN MISSION depuis la maquette proposée par M07 (15/12/2026)

Branche `mission-images-1`, partie de `edf501cb` (PRODUCTION, MEP 44). Aucun push, aucun déploiement, aucune migration
(ni créée ni appliquée), aucune écriture Supabase (SELECT seulement, 15/12 vers 22 h). Interrupteur serveur
`COPILOT_MISSION_RENDUS_MAQUETTE` **éteint** ; option `COPILOT_FILM_MAQUETTE_PAYANT` **éteinte** (non allumée par ce lot).

Note : les documents `MAQUETTE-*` du Projet (dossier `claude/`) ne sont pas dans le dépôt et n'étaient pas lisibles
depuis cet agent ; le lot s'appuie sur le code (`/maquette-3d`, `PanneauImagesFilmPro`, `commande-image-v1`) et sur
GRILLE-H-1, TOUT-EN-LIGNE-1, CONVERGENCE-3D-1, LIVRABLES-UX-1, MENAGE-2.

## 0. Ce que la base dit (lecture seule, 15/12 soir)

| Constat | Valeur |
|---|---|
| Grille active | **2026-12-i** — M07 49 €, M14 149 €/vue, M15 149 € : `disponible` |
| `rendu_commandes` | 2 lignes ; contrainte `vues` = tableau de 1 à 6 chaînes (accepte `['film_60s']`) ; RPC `rendu_commande_reserver` (11 arguments) inchangée |
| `_studio_job_options_valides` | film `{duree_s, ambiance, format, interieurs, musique, qualite}` → **true** ; toute clé inconnue (`livrable`, `bon_mission`) → **false** (d'où le nettoyage, § 2.3) |
| Bucket `maquettes` | présent ; `maquettes_3d` : 3 lignes |
| Machine | `pc-Mimmoza` « prêt », **vue le 14/12 à 12 h 56** (worker à relancer avant tout essai) |

## 1. Le problème, et pourquoi la tâche de fond n'est PAS indispensable

En mission, M14 / M15 sont « impossibles ici » parce que `raisonImagesImpossible` / `raisonFilmImpossible` exigent la
tâche de fond (`COPILOT_MISSION_ASYNC` + secret + migration PA-1), M07 par le **service moteur** (`COPILOT_MISSION_M07`)
et une version de l'Atelier (0 en base). Or M07 en production est la **maquette proposée** (`COPILOT_M07_MAQUETTE`) :
le serveur ne livre qu'une *proposition* ; c'est le **navigateur** qui dessine le plan (`planPropose.ts`), le meuble,
exporte le `.glb` et le dépose dans le bucket `maquettes`. Le serveur de la mission n'a donc **aucun fichier à rendre**,
et une mission synchrone (95 s) ne peut pas attendre un rendu de plusieurs minutes.

## 2. Voie choisie : (b) « bon de rendu » — M14 / M15 à lancer depuis la maquette, réglés à la livraison

| Voie | Pour | Contre | Verdict |
|---|---|---|---|
| (a) la mission attend que le navigateur dépose le `.glb`, puis crée les travaux | une seule ligne de mission | il faut une mission **non close** pendant des heures (réservation tenue, reprise, délais) = tâche de fond PA-1 (migration + secret + Vault + cron), plus un pont navigateur → mission | **non** : exactement ce qui bloque aujourd'hui |
| **(b) bon signé + commande existante** | rien de nouveau en base ; réutilise `commande-image-v1` / `rendu_commandes` (réservation, PC d'Albé, règlement au livrable, remboursement) qui marche déjà depuis la maquette | M14 / M15 apparaissent « rendus » dans la mission (non débités) puis débités par la commande | **retenu** |
| (b') bon « déjà payé » (la mission débite, la commande est gratuite) | un seul débit visible dans la mission | débit AVANT livraison (contraire à la règle d'Albé), remboursement impossible à relier proprement | non |
| (c) rendu serveur du `.glb` | aucun clic | Three.js + export GLB côté Deno, copilot-chat à 3,8 Mo du plafond de 4 Mo | non |

### 2.1 Ce que voit le client
1. **Configurateur** : M14 (vues à choisir, comme avant) et M15 (ni scénario ni version de l'Atelier : c'est le film de la
   maquette) sont **cochables** au prix de 2026-12-i (1 490 jetons la vue, 5 900 les 5 ; film 1 490).
2. **Exécution** : M01 → … → M07 livré (débité 490) ; pour M14 / M15, un bloc « **à lancer depuis la maquette 3D** » :
   *« Rien n'est débité dans la mission pour ce module : les jetons sont réservés quand vous lancez le rendu, et débités
   seulement à la livraison ; rien de livré sous 7 jours : tout vous est rendu. Bon valable 30 jours. »* Le récapitulatif
   montre M14 / M15 « remboursé » avec la raison « Réglé hors de la mission, à la livraison des rendus lancés depuis la
   maquette 3D (aucun débit dans la mission) » ; le modèle reçoit la consigne de ne pas dire qu'ils ont échoué.
3. **Carte « Ouvrir la maquette 3D »** (celle de M07) : ligne « 1 image de la mission et Film 60 s de la mission : déjà
   commandés dans la mission — à lancer dans « Images & film pro » ; débités seulement à la livraison ». Le clic ouvre la
   maquette **directement sur « Images & film pro »**.
4. **Panneau** : encadré « **Commandé dans votre mission** » (vues de la mission, « 1 490 jetons au plus »), bouton
   « **Lancer les rendus de la mission** » → export `.glb`, dépôt, devis du serveur au prix de la mission → accord
   (« J'accepte que 2 980 jetons soient réservés ») → suivi des images et du film (lien « Télécharger le film (MP4) » à la
   livraison). Le choix libre d'avant reste en dessous, inchangé.

### 2.2 Facturation (règles tenues et testées)
- **Un seul débit, au livrable** : la mission ne débite jamais M14 / M15 (ligne terminée sans résultat « visible » →
  `rembourse`, rendue à la clôture ; `mission_module_terminer` d'origine). La commande réserve au lancement, débite à la
  livraison : images → vues livrées (même prorata que M14 en mission : forfait si tout est livré, sinon
  min(catalogue de k vues, forfait × k / n)) ; film → forfait si le **MP4 final** est livré (aperçu jamais ; qualité non
  déclarée refusée quand `COPILOT_FILM_QUALITE_EXIGEE` est allumé — il l'est).
- **Jamais de double débit** : clé d'idempotence de la commande = (compte, mission, module) — une 2e confirmation (même
  avec un nouveau devis) retrouve la 1re commande ; le bon n'est accepté que pour son compte, signature HMAC vérifiée.
- **Jamais plus que le devis de la mission** : prix = min(forfait figé au devis, catalogue en vigueur).
- **Remboursement** : rien de livré → tout rendu (RPC `rendu_commande_regler` existante) ; **7 jours** sans livraison
  (PC éteint) → travail annulé et tout rendu, constaté au suivi (nouveau, seulement pour les commandes issues d'un bon et
  les films ; les commandes d'images d'avant sont inchangées).
- **Bon non utilisé** : rien n'a été débité ; il expire à 30 jours.
- Limite connue : le délai de 7 jours est appliqué quand quelqu'un relit la commande (panneau ouvert, ou suivi) ; une
  réservation peut donc rester tenue plus longtemps si le client ne revient jamais — même situation que les commandes
  d'images d'aujourd'hui. Correctif possible plus tard : balayage planifié (comme `20261203130000_images2_balayage…`).

### 2.3 Code (AVANT / APRÈS)

**`_shared/rendu/bonMission.ts` (nouveau)** — bon `bon1.<corps>.<sig>` (HMAC-SHA256, secret `RENDU_DEVIS_SECRET`,
domaine `rendu-bon-mission-v1:`) : `{ v, u (compte), m (mission), k: 'M14'|'M15', vues, amb, j (forfait), conv, emis, exp (+30 j) }` ;
`signerBon`, `lireBon`, `cleBon`, `prixDuBon`, `jetonsBonVuesLivrees` ; interrupteurs `rendusMaquetteActifs`,
`filmMaquettePayant`.

**`_shared/rendu/commandeFilm.ts` (nouveau)** — film commandé : prix M15, options du travail film, `filmLivreDuTravail`
(mêmes règles que `filmFinalDuTravail` de la mission), règlement, message de livraison.

**`_shared/mission-carte/execution.ts`** — AVANT : un exécutant livre (débit) ou tombe en panne (remboursé).
APRÈS (seulement si un exécutant la lève) :
```ts
if (err instanceof ReglementALaLivraison) {
  const e = await p.port.terminer(code, 'annule', [], err.message); // jamais marqué visible → jamais débité
  emissions.push({ code, blocs: err.blocs, partiel: false });      // le bouton est montré
  aLaLivraison[code] = err.donnees;                                 // rapport.aLaLivraison (absent sinon)
}
```

**`copilot-chat/agent/mission-rendus-maquette.ts` (nouveau)** — `rendusMaquetteMission(lire)` = interrupteur **et**
M07 maquette proposée ; `raisonRendusMaquetteImpossible` (secret absent) ; exécutant M14 / M15 : exige M07 livré (sinon
panne → remboursé), signe le bon (forfait = prix de la ligne au devis), lève `ReglementALaLivraison`.

**`mission-images.ts` / `mission-film.ts`** — AVANT : `raisonImpossible: raisonImagesImpossible(lire, …)` (tâche de fond).
APRÈS, seulement `rendusMaquetteMission(lire)` :
```ts
images: { raisonImpossible: raisonRendusMaquetteImpossible(lire), vues, vuesDefaut, depuisMaquette: true }  // + exécutant « bon »
film:   { raisonImpossible: raisonRendusMaquetteImpossible(lire), depuisMaquette: true }                    // ni scénario ni version
```
**`mission-carte.ts`** — AVANT : `if (reel.film && devis.lignes.some(M15)) { choixScenarioFilm … }` ;
APRÈS : `if (reel.film && !reel.film.depuisMaquette && …)`. Sortie : `maquette_3d` = carte de M07 **+ `panneau: 'pro'`
+ `rendus` (bons)** quand des bons ont été remis (sinon carte d'avant, même objet) ; phrase `noteRendusMaquette` ajoutée
au message de l'outil.
**`mission-fond.ts`** — avec l'interrupteur, M14 / M15 n'ont plus d'exécutant long (bons dans la route planifiée aussi) ;
sans lui : code d'avant (construction extraite telle quelle).

**`commande-image-v1`** (`handler.ts`, `index.ts`, `_shared/rendu/commande.ts`, `commandeImage.ts`, `executeurs.ts`) :
- `devis` + `bon_mission` → `etablirDevisBon` (vues **du bon**, jamais celles du corps ; M15 → devis de film) ; refusé
  `bons_fermes` si l'interrupteur est éteint ; `devis_film` (sans bon) refusé `film_payant_ferme` si
  `COPILOT_FILM_MAQUETTE_PAYANT` est éteint ;
- verrou de vente des images : AVANT, tout `devis` / `confirmer` refusé si M14 n'est pas « disponible » ; APRÈS, idem
  sauf un devis signé de bon ou de film (vente déjà faite dans la mission / interrupteur propre) ;
- `lireDevis` : AVANT `d.jetons !== jetonsPourVues(n)` ; APRÈS `d.jetons !== jetonsAttendus(d)` (identique pour un devis
  d'images d'avant) ; `cleCommande` : bon → `cleBon` ;
- `ExecuteurPcAlbe.soumettre` : commande de film → travail `type: 'film'` ; `livrable` et `bon_mission` **retirés** des
  options envoyées à `studio_jobs` (la base refuse les clés inconnues, vérifié en lecture § 0) ; commandes d'avant :
  options intactes ;
- suivi : règlement film / prorata bon / délai 7 jours.

**Site** : `src/lib/studio/bonsRenduMission.ts` (lecture sans confiance, garde par maquette, `RENDUS_MISSION_SITE_ACTIF`),
`carteMaquette3D.ts` / `CarteMaquette3D.tsx` (bons portés et annoncés), `convergence.ts` (`DemandeOuvertureMaquette.bons`),
`MimmozIAPage.tsx` → `maquetteProposee.ouvrirPropositionMission(…, bons)` (gardés pour le plan ouvert),
`PanneauImagesFilmPro.tsx` (encadré mission, `preparerMission`, film commandé et son suivi ; export/dépôt factorisé dans
`deposerMaquette`, parcours d'avant inchangé), `commandeImageLogique.ts` (`devisBon`, `film` livré).

## 3. Film lancé depuis la maquette HORS mission : l'option payante (documentée, ÉTEINTE)

Aujourd'hui : « Film 60 s : lancé avec la commande, aucun jeton débité aujourd'hui » (`creerTravail`). Ce lot prépare le
film payant par le même circuit (`devis_film` → `rendu_commandes`, 1 490 jetons, débit au MP4 final, remboursement sinon)
derrière **`COPILOT_FILM_MAQUETTE_PAYANT`** (éteint). Pour l'ouvrir il faudra, en plus de l'interrupteur, brancher le
panneau sur `devis_film` au lieu de `lancerFilm` (le panneau ne le fait aujourd'hui que pour un bon de mission) : lot à part,
décision D-MI1-3.

## 4. Vérifications (machine 2 cœurs, vs edf501cb)

| Contrôle | edf501cb | mission-images-1 |
|---|---|---|
| `npx tsc -b` | 0 | **0** |
| tsc index copilot-chat | 0 | **0** (+ commande-image-v1 vérifié par une configuration temporaire non commitée : 0) |
| `vite build` (`--max-old-space-size=6144`) | OK | **OK** (1 min 27 s) |
| `npm test` | 2 539 / 2 523 / 0 | **2 545 / 2 529 / 0** (16 ignorés ; +6 `bonsRenduMission.test.ts`) |
| tests fonctions | 3 099 verts / 16 rouges connus | **3 113 verts** (+14 : `mission-images-1.test.ts` 12, `reglementALaLivraison.test.ts` 2) / **16 rouges, les mêmes** (Deno-only / PGlite : extractionPdf, agent-action-envoyer, C9, contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-sql, interior-architect ×4), 10 todo, 9 ignorés |
| taille copilot-chat | — | **3 807 184 o** (317 fichiers ; plafond 4 000 000) |

Aucun test ni golden existant modifié.

## 5. Fonctions touchées et plan de bascule (PowerShell, Albé)

| Fonction | verify_jwt | Pourquoi |
|---|---|---|
| **copilot-chat** | false | bons en mission (inerte interrupteur éteint) |
| **commande-image-v1** | true | devis de bon, film commandé, délai 7 j (bons refusés interrupteur éteint ; images d'avant identiques) |
| commande-image-depot-v1 | false | importe `executeurs.ts` / `commandeImage.ts` (fermeture des imports) sans lire ce qui change (renouvellement des dépôts RunPod) : **non requis**, à la prochaine MEP |

Fermeture des imports (`fermeture2.mjs`) : seules ces trois fonctions importent un fichier modifié.

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$ProjectRef = 'fwvrqngbafqdaekbdfnm'
git fetch "$HOME\Downloads\mission-images-1.bundle" mission-images-1:mission-images-1
git checkout main; git merge --ff-only mission-images-1
# 1. commande-image-v1 (verify_jwt = true)
npx supabase functions deploy commande-image-v1 --project-ref $ProjectRef --yes
# 2. copilot-chat (verify_jwt = false)
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref $ProjectRef --no-verify-jwt --yes }
# 3. site (Vercel)
git push origin main
# 4. secret de signature : doit exister (sinon M14 / M15 restent « impossibles ici », raison dite)
npx supabase secrets list --project-ref $ProjectRef | Select-String 'RENDU_DEVIS_SECRET|RENDU_EXECUTEUR|RUNPOD_'
# 5. interrupteur (liste actuelle + 1 nom ; partir de la VRAIE valeur en production)
$Liste = $Actuels + ',COPILOT_MISSION_RENDUS_MAQUETTE'
npx supabase secrets set "COPILOT_INTERRUPTEURS=$Liste" --project-ref $ProjectRef
```
Retour : `npx supabase secrets set "COPILOT_INTERRUPTEURS=$Actuels" --project-ref $ProjectRef` (les bons déjà émis sont
alors refusés par commande-image-v1 : rien n'est débité). Code : `git checkout edf501cb -- supabase/functions` puis
redéployer les deux fonctions ; site : `git revert <sha de l'allumage>`.

Essai (PC d'Albé allumé, worker lancé) : « Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à Ascain » → cocher
M07, M14 (1 vue), M15 → valider → M14 / M15 « à lancer depuis la maquette » (0 débité) → « Ouvrir la maquette 3D » →
« Lancer les rendus de la mission » → contrôle :
```powershell
"select id, statut, vues, jetons_devis, jetons_factures, jetons_rembourses, options->'bon_mission' bon, cree_le from public.rendu_commandes order by cree_le desc limit 3; select id, type, statut, worker_id from public.studio_jobs order by cree_le desc limit 3;" | Set-Clipboard
```

## 6. Migrations, secrets, interrupteurs

- **Migration : aucune** (ni créée ni appliquée) ; la tâche de fond PA-1 n'est **pas** nécessaire à cette voie.
- **Secrets** : aucun nouveau ; `RENDU_DEVIS_SECRET` (déjà requis par commande-image-v1) est aussi lu par copilot-chat.
- **Interrupteurs** : `COPILOT_MISSION_RENDUS_MAQUETTE` (nouveau, éteint ; inerte sans `COPILOT_M07_MAQUETTE` +
  `COPILOT_MAQUETTE_3D`, et utile seulement avec `COPILOT_MISSION_IMAGES` / `COPILOT_MISSION_FILM`, déjà allumés) ;
  `COPILOT_FILM_MAQUETTE_PAYANT` (nouveau, éteint, non allumé). Site : `RENDUS_MISSION_SITE_ACTIF = true` dans un commit
  d'allumage séparé (sans bon venu du serveur : aucun effet).
- Avec `COPILOT_MISSION_ASYNC` un jour allumé : les bons sont aussi remis (aucun débit), mais l'affichage du bouton dans le
  rapport de fond n'est pas raccordé (à faire avec PA-1).

## 7. Décisions pour Albé

1. **D-MI1-1** Voie (b) « bon de rendu » (M14 / M15 non débités dans la mission, débités à la livraison par la commande
   lancée depuis la maquette) — oui (recommandé) / non, attendre la tâche de fond PA-1.
2. **D-MI1-2** Délai de livraison des rendus de mission : 7 jours puis remboursement (comme M15 en mission) ; validité
   du bon 30 jours — oui / autres durées.
3. **D-MI1-3** Film hors mission payant (`COPILOT_FILM_MAQUETTE_PAYANT`, 149 €) — plus tard (recommandé pendant les
   essais) / maintenant (lot site à part, § 3).
4. **D-MI1-4** Libellé du récapitulatif : la ligne M14 / M15 dit « remboursé » (statut MC-0) avec la raison « réglé hors
   mission, à la livraison » — garder (aucune migration) / créer un statut dédié (migration).
