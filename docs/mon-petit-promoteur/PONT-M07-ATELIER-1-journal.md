# PONT-M07-ATELIER-1 — journal site (11/12/2026)

Agent PONT-M07-ATELIER-1. Site `mimmoza-front-v2`, branche **`pont-m07-atelier-1`** créée depuis
**`second-bilan-recalc-1` (469b0df1)** (code M07 le plus récent de `dossierMoteur.ts`). Branche jumelle côté Studio :
`pont-m07-atelier-studio-1` (mimmozia-studio, son propre journal). PROPOSITION : pas de push, aucun déploiement, aucune
dépense, **aucune migration** (tables, colonnes, contrainte `origine` et seau existent déjà), aucune branche existante
modifiée, dossier principal du site laissé sur `main`. Aucun fichier de grille de facturation (GRILLE-UNIQUE-1) ni de
l'intégration en cours (PARCOURS-INTEGRATION-5) modifié.

| Commit | Contenu |
|---|---|
| `de5347d2` | code (`pontAtelier.ts` NOUVEAU, `dossierMoteur.ts`, `pontProjet.ts`) + tests `pontM07Atelier.test.ts` + fixture réelle du moteur |
| (ce commit) | ce journal |

Aucun golden modifié (registre 17, mission-carte 11, urbanisme 11) : pas de commit « GOLDEN À VALIDER PAR ALBÉ ».

## 1. Ce qui manquait

Le film (M15) et les images (M14) ne rendent qu'une **version enregistrée de l'Atelier** (`agent_conception_versions` +
fichier `.mstudio.json` du seau `agent-conception`). La maquette de M07 était une version Project Core v2 : aucune version
de l'Atelier n'existait. Décision **D-FPA-4** (Albé, 11/12) : le moteur produit le projet Studio, le site écrit la version à
la finalisation de M07, `origine = 'generation'`, sans migration (§ 6 du journal FILM-PONT-ATELIER-1).

## 2. Écriture retenue : la MÊME que l'Atelier

Fonction de l'Atelier (lue, non modifiée) : `src/spaces/copilot/agent/conception/conceptionApi.ts`,
`enregistrerVersion` — dépôt `<uid>/<conception>/modele-v<n>-<8 hex>.mstudio.json` dans `agent-conception`
(`upsert: false`), puis insertion `agent_conception_versions { conception_id, user_id, n, origine, resume (1 000 car.),
metriques, conformite, bilan, modele_ref }`, `n = version_courante + 1` relue, `23505` → relire et réessayer (3 fois).
Reprise à l'identique côté serveur (`pontAtelier.ts`), au nom de l'IdentiteMission (client service_role : le trigger
`_agent_conception_versions_proteger` admet le serveur, fixe `user_id` au propriétaire et exige `n = dernier + 1`).
Différences voulues : suffixe = **8 premiers hex de l'empreinte SHA-256 du projet** (déterministe, admis par
`modele_ref_check`) au lieu d'un suffixe aléatoire — c'est ce qui garantit l'écriture UNIQUE ; `bilan: null`.

## 3. AVANT → APRÈS

### 3.1 NOUVEAU `supabase/functions/_shared/mission-file/pontAtelier.ts`

AVANT : (fichier absent)

APRÈS (extraits)
```ts
export const INTERRUPTEUR_M07_VERSION_ATELIER = 'COPILOT_M07_VERSION_ATELIER';
export const m07VersionAtelierActive = (lire) => lire(INTERRUPTEUR_M07_VERSION_ATELIER) === 'actif';
export const BUCKET_CONCEPTION = 'agent-conception';
export const cheminModeleAtelier = (uid, conceptionId, n, suffixe) => `${uid}/${conceptionId}/modele-v${n}-${suffixe}.mstudio.json`;
export const ORIGINE_VERSION_M07 = 'generation' as const;
/** Résultat dossier-projet v2 lu SANS confiance : version ≥ 2, format, texte, taille ≤ 25 Mo, SHA-256 revérifié,
 *  racine app = mimmozia-studio, lireMetriques / lireControles (contrat de conception). Sinon { absent: raison }. */
export async function projetStudioDuResultat(resultat): Promise<{ projet } | { absent: string }>
/** Une fois par mission : pont.versionAtelier (même sha256) → reprise ; conception fille (assurerConceptionFille) ;
 *  version de la conception déjà rattachée à ce projet (suffixe = sha256[0..8]) → reprise ; sinon dépôt + insertion
 *  (23505 → réessai, dépôt « already exists » = même fichier gardé) ; pont noté. Ne lève jamais. */
export async function enregistrerVersionM07({ db, identite, sorties, projet }): Promise<{ ok: true; version } | { ok: false; raison }>
/** Appel de la finalisation : {} sans projet Studio (contrat v1) ; { version_atelier } ; ou { version_atelier_refus }. */
export async function versionAtelierDeM07({ db, identite, sorties, resultat }): Promise<Record<string, unknown>>
```

### 3.2 `supabase/functions/_shared/mission-file/dossierMoteur.ts` (finaliser)

AVANT
```ts
      const donneesCg = cg ? { controle_gabarit: { … } } : {};
      if (!b.applique) {
        return {
          blocs: [ … ],
          artefacts, donnees: { dossier_projet: dossier, second_bilan: null, second_bilan_refus: b.raisons, ...donneesCg },
        } satisfies ResultatModule;
      }
      …
        donnees: {
          dossier_projet: dossier,
          second_bilan: { … },
          ...donneesCg,
        },
```
APRÈS
```ts
      const donneesCg = cg ? { controle_gabarit: { … } } : {};
      // PONT-M07-ATELIER-1 : maquette du moteur → version de l'Atelier 3D (origine « generation »), une fois par mission.
      // Éteint, ou résultat sans projet Studio (contrat v1) : {} — résultat de M07 identique.
      const donneesAtelier = m07VersionAtelierActive(a.lire) ? await versionAtelierDeM07({ db: a.db as ClientAtelier, identite: a.identite, sorties, resultat }) : {};
      if (!b.applique) {
        return {
          blocs: [ … ],
          artefacts, donnees: { dossier_projet: dossier, second_bilan: null, second_bilan_refus: b.raisons, ...donneesCg, ...donneesAtelier },
        } satisfies ResultatModule;
      }
      …
        donnees: {
          dossier_projet: dossier,
          second_bilan: { … },
          ...donneesCg,
          ...donneesAtelier,
        },
```
+ import `m07VersionAtelierActive, versionAtelierDeM07, type ClientAtelier` de `./pontAtelier.ts`.

### 3.3 `supabase/functions/_shared/mission-file/pontProjet.ts` (`EtatPont`, champs facultatifs)

AVANT
```ts
  enteteM03?: { type: 'contraintes_reglementaires'; document: string; dateConsultation: string; zone: string | null } | null;
}
```
APRÈS
```ts
  enteteM03?: { … } | null;
  /** PONT-M07-ATELIER-1 (interrupteur COPILOT_M07_VERSION_ATELIER) : version de l'Atelier 3D écrite à la finalisation de M07 … */
  versionAtelier?: { conceptionId: string; n: number; modeleRef: string; sha256: string } | null;
  versionAtelierRefus?: string | null;
}
```

## 4. Interrupteur

| Variable | Défaut | Lue par | Effet allumé |
|---|---|---|---|
| `COPILOT_M07_VERSION_ATELIER=actif` | éteint | exécutant M07 (`dossierMoteur.ts`, finalisation) | résultat moteur v2 → version de l'Atelier écrite une fois ; `donnees.version_atelier` (ou `version_atelier_refus`) ; `etat.mission_pont.versionAtelier` |

Éteint (ou toute autre valeur que « actif ») : rien n'est lu ni écrit, M07 identique à l'octet près (testé contre le
résultat v1, et `filmMissionEteint` / `eteint-avant.json` inchangés et verts). Allumé mais moteur en version 1 : rien ne
change non plus. Prérequis : ceux de M07 (MISSION-M07-1 § 3) et le moteur `pont-m07-atelier-studio-1`.

## 5. Raccord avec `listerVersionsAtelier` (branche `film-pont-atelier-1`, cbd1031d — absente de cette base)

`listerVersionsAtelier(db, userId, conversationId)` lit les missions de la conversation → conceptions dont `mission_id`
OU `mission_origine_id` est l'une d'elles (non archivées) → versions avec `modele_ref` du propriétaire. La version écrite
ici est dans la **conception fille** (`mission_id` = mission « conception » fille créée avec `conversation_id` de la mission,
`mission_origine_id` = mission à la carte) : elle est trouvée par les deux chemins.
- **Test d'intégration commité** (`pontM07Atelier.test.ts`, test 1) : mêmes requêtes que `listerVersionsAtelier`
  (l. 62–92) rejouées sur la base en mémoire → la version 1 est proposée ; chemin accepté par `modeleDuProprietaire`
  (worker du film).
- **Contrôle croisé (non commité)** : branche jetable dans le clone `/tmp` = cette branche + fusion de
  `film-pont-atelier-1` (fusion sans conflit) ; la VRAIE `listerVersionsAtelier` trouve la version (`n` 1, `modele_ref`
  identique, libellé « Version 1 · parcelle 64065000AP0350 (Ascain) · Maquette produite par le moteur (M07) — … ») ;
  interrupteur éteint : liste vide. Sur l'arbre fusionné : `pontM07Atelier` 5/5, `film-pont-atelier-1` 8/8, `missionM07`
  6/6, `taille-deploiement` 5/5 (copie 3 632 612 octets). Branche jetable supprimée.
- **Reste à raccorder dans `film-pont-atelier-1`** (pour une mission NEUVE qui commande M07 + M15 : au devis, la version
  n'existe pas encore) : entrée « Maquette produite par M07 (à venir) » quand M07 est coché (`version_source: 'm07'`), et
  `filmMission.enfiler` (puis M14) lit `etat.mission_pont.versionAtelier` `{ conceptionId, n, modeleRef }`, écrit ici
  (M15 dépend de M07 : la version existe quand M15 démarre) ; null → panne motivée, jamais une autre version.

## 6. Tests

**Nouveaux** (`supabase/functions/_shared/mission-file/pontM07Atelier.test.ts`) : **5/5**
1. Allumé, chaîne Ascain en tâche de fond : UNE version (n 1, origine `generation`, `bilan` null, métriques et conformité
   du Studio, résumé), fichier = texte exact dans `agent-conception/<uid>/<conception>/modele-v1-<sha8>.mstudio.json`,
   `version_courante` 1, pont et données de M07 ; une tranche de plus : toujours une ; lecture façon `listerVersionsAtelier`.
2. Reprise : finalisation rejouée 3 fois, et coupure SIMULÉE entre l'insertion et l'écriture du pont → une seule version,
   un seul fichier ; la finalisation suivante reprend la version.
3. Pas d'écriture : moteur en ÉCHEC ; résultat v1 (allumé = éteint, à l'octet près, aucune lecture des versions ni du
   stockage) ; empreinte fausse (refus dit dans les données et le pont, M07 livré).
4. Éteint : projet présent ignoré, M07 / émissions / opérations identiques au résultat v1 ; « oui », « 1 », « Actif », « »
   n'allument pas.
5. Lecture pure du projet : v1, racine, taille, métriques illisibles.

Données : sorties réelles figées (PARCOURS-COMPLET-1) ; moteur SIMULÉ = sortie réelle figée de PARCOURS-MOTEUR-1 +
champ `studio` RÉEL du moteur (`__fixtures__/pont-m07-atelier-1/studio-ascain-sans-texte.json` : métriques, conformité,
règles, résumé) avec un petit texte `.mstudio.json` SIMULÉ (le vrai pèse 2,16 Mo) ; stockage et trigger en mémoire.

**Existants, SANS modification, tous verts** : mission-file `secondBilanRecalc` 6, `bilanSecondPrix` 6,
`filmMissionEteint` 2 (**`eteint-avant.json` à l'octet près**), `filmMission` 11, `missionM07` 6, `parcoursIntegration` 5,
`parcoursIntegration2` 4, `tranche` 6, `fond` 3, `identite` 3 ; projet `pontMission` 8 ; moteur `fileMoteur` 4,
`fileMoteurServeur` 3 ; rendu `tests/fileStudioServeur` 7 ; agent `mission-m06-1` 11 (**`eteint-avant.json`**),
`mission-m07` 5, `mission-fond` 6, `mission` 48, `parcours-mission-1` 14, `parcours-integration-1` 4, `-2` 6, `-3` 4,
`mission-film` 6, `banque-declenchement-1` 14, `branchements-chat-2` 6 ; **goldens** `registre-golden` 17,
`mission-carte-golden` 11, `urbanisme-golden` 11.

**`taille-deploiement` 5/5** : copie de copilot-chat **3 594 911 → 3 613 938 octets** (+19 027 ; 253 → 255 fichiers :
`pontAtelier.ts` et le contrat de conception `src/spaces/promoteur/shared/echangeStudio/conception.ts`, autonome), sous
4 000 000.

**tsc `--strict --noEmit`** : ciblé (configuration temporaire non commitée, options de `tsconfig.index.json`) sur
`pontAtelier.ts`, `dossierMoteur.ts`, `pontProjet.ts`, `pontM07Atelier.test.ts` et leurs imports : **0 erreur** ;
`tsconfig.index.json` (copilot-chat/index.ts entier) : **0 erreur**.

## 7. Limites

- Rien n'a touché une vraie base ni un vrai stockage : trigger, contrainte `modele_ref_check` et dépôt sont REJOUÉS en
  mémoire. Le dépôt dans `agent-conception` au nom du serveur (service_role, sans politique RLS) est à vérifier au premier
  essai réel.
- Le projet Studio arrive EN LIGNE dans `moteur_jobs.resultat` (+2,16 Mo pour Ascain R+1, plafond 10 Mo côté moteur) :
  voir D-PMA-2 du journal Studio.
- Une écriture ratée (réseau) ne met PAS M07 en panne (raison dans `version_atelier_refus` et `pont.versionAtelierRefus`) ;
  elle n'est retentée qu'à une finalisation rejouée. Pas de reprise planifiée dédiée.
- `bilan` de la version : null (l'Atelier le calcule depuis le rapport de prospection ; ici le bilan de la mission reste
  celui de M13 / du second bilan).
- Conformité : celle du moteur (règles transmises : niveaux, hauteur, reculs) ; la conception fille a `regles_plu: []`, la
  réouverture dans l'Atelier recalcule avec ses règles. `pleine_terre_m2` vaut 0 sans parcelle implantée (calcul du Studio).
- Raccord du devis de M15 / M14 (« à venir ») et de `filmMission.enfiler` : non fait ici (§ 5).

## 8. Décisions

- **D-PMA-5** — Écriture unique par l'empreinte : suffixe du fichier = `sha256[0..8]` du projet ; une version de la
  conception portant ce suffixe est reprise, jamais doublée. Aucune colonne ni migration.
- **D-PMA-6** — Non bloquant : un échec d'écriture laisse M07 livré (le client a payé le dossier, pas la version) ; raison
  dite.
- **D-PMA-7** — Conception porteuse : la conception FILLE de la mission (`assurerConceptionFille`, déjà créée par le pont ;
  sinon créée ici, même fonction, idempotente).
- **D-PMA-8** — `origine = 'generation'` (admise par la contrainte SQL) ; pas de nouvelle valeur `moteur_m07` (qui aurait
  exigé une migration, `migrations_a_decider/` non nécessaire).

## 9. Commandes PowerShell (worktree `C:\Users\maigr\Dev\_wt-pont-m07` ; le dossier principal reste sur `main`)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 pont-m07-atelier-1
git diff --stat second-bilan-recalc-1 pont-m07-atelier-1
git -c core.autocrlf=false worktree add --detach C:\Users\maigr\Dev\_wt-pont-m07 pont-m07-atelier-1
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\_wt-pont-m07\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-pont-m07
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
# 1) Tests (attendu : # fail 0 partout ; pontM07Atelier 5/5, filmMissionEteint 2/2, goldens 17/11/11, taille 5/5)
$L = @(
  "supabase/functions/_shared/mission-file/pontM07Atelier.test.ts",
  "supabase/functions/_shared/mission-file/secondBilanRecalc.test.ts",
  "supabase/functions/_shared/mission-file/bilanSecondPrix.test.ts",
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/_shared/mission-file/missionM07.test.ts",
  "supabase/functions/_shared/mission-file/parcoursIntegration.test.ts",
  "supabase/functions/_shared/mission-file/parcoursIntegration2.test.ts",
  "supabase/functions/_shared/mission-file/tranche.test.ts",
  "supabase/functions/_shared/mission-file/fond.test.ts",
  "supabase/functions/_shared/projet/pontMission.test.ts",
  "supabase/functions/_shared/rendu/tests/fileStudioServeur.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m06-1.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m07.test.ts",
  "supabase/functions/copilot-chat/agent/mission-fond.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/agent/mission-film.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts"
)
foreach ($t in $L) { Write-Host "== $t"; node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }
# 2) tsc --strict (attendu : aucune ligne d'erreur)
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
# 3) Retrait : la jonction d'abord (rmdir ne supprime QUE le lien), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-pont-m07\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-pont-m07
```

## 10. Récapitulatif pour Codex

```text
PONT-M07-ATELIER-1 (site mimmoza-front-v2, branche pont-m07-atelier-1 depuis second-bilan-recalc-1 469b0df1 ; jumelle
Studio pont-m07-atelier-studio-1 depuis parcours-moteur-1 081dee1).
But (décision D-FPA-4 d'Albé, 11/12) : la maquette produite par le moteur pour M07 devient une VERSION ENREGISTRÉE de
l'Atelier 3D (agent_conception_versions + fichier .mstudio.json du seau agent-conception), origine 'generation', sans
migration, pour que M15 (film) et M14 (images) puissent la rendre.
Moteur (Studio) : la tâche dossier-projet rend donnees.dossierProjet.version = 2 et donnees.dossierProjet.studio =
{ format 'mimmozia-studio', extension '.mstudio.json', texte (buildPersistablePayload), octets, sha256, metriques
(MetriquesModele), conformite (ControleRegle[]), regles, resume, origine 'generation' } ; entrée toujours version 1.
Site (interrupteur COPILOT_M07_VERSION_ATELIER=actif, éteint par défaut ; éteint = M07 identique à l'octet près) :
1) NOUVEAU supabase/functions/_shared/mission-file/pontAtelier.ts : projetStudioDuResultat (lu sans confiance : v2,
   format, SHA-256, taille ≤ 25 Mo, racine app, lireMetriques / lireControles de
   src/spaces/promoteur/shared/echangeStudio/conception.ts) ; enregistrerVersionM07 = même écriture que
   conceptionApi.enregistrerVersion (dépôt <uid>/<conception>/modele-v<n>-<sha256[0..8]>.mstudio.json upsert:false,
   insert n = version_courante + 1, 23505 → réessai ×3, bilan null) dans la conception FILLE (assurerConceptionFille) ;
   une seule version par mission (pont.versionAtelier ou version au même suffixe → reprise) ; ne lève jamais.
2) dossierMoteur.ts finaliser : ...donneesAtelier (version_atelier {conception_id, n, modele_ref, origine, sha256} ou
   version_atelier_refus) dans les deux branches (second bilan calculé ou refusé).
3) pontProjet.ts : EtatPont.versionAtelier {conceptionId, n, modeleRef, sha256} / versionAtelierRefus (facultatifs).
Tests : pontM07Atelier.test.ts 5/5 (une écriture même en reprise / coupure ; rien si moteur en échec, résultat v1 ou
empreinte fausse ; éteint identique ; lecture façon listerVersionsAtelier) ; existants verts sans modification
(eteint-avant.json, goldens 17/11/11) ; taille-deploiement 3 613 938 octets ; tsc --strict 0 erreur.
Contrôle croisé non commité avec la vraie listerVersionsAtelier (film-pont-atelier-1, fusion sans conflit) : version trouvée.
À faire dans film-pont-atelier-1 : au devis, entrée « Maquette produite par M07 (à venir) » quand M07 est coché ;
filmMission.enfiler (et M14) lit etat.mission_pont.versionAtelier. Aucune migration nécessaire.
Interdits respectés : pas de push, de déploiement, de migration, de dépense, d'appel au modèle ni à la base.
```
