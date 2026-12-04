# IMAGES-3 — Compilateur de la maquette pour la machine louée, URL de dépôt renouvelées

Date : 03/12/2026. Branches : Studio `images-3` (commit **34c7f64**, parent `images-2` 48fcc36, créé par plomberie git :
index temporaire hors du montage, `hash-object` / `write-tree` / `commit-tree` / `update-ref`, aucun fichier du montage
extrait) ; site `images-3` (partie de `images-2` a85b79d8).

Contraintes tenues : aucune dépense, aucun compte, aucun appel réel à RunPod / BFL / Anthropic / Supabase ; pas de
push, pas de déploiement, aucune migration (aucune n'est nécessaire) ; aucun secret ; aucune dépendance nouvelle
(Node 22 officiel et `npm ci` du `package-lock.json` existant, dans l'image seulement) ; `copilot-chat/`,
`CopilotMessage.tsx`, `src/core/lecturePlan/**`, `src/core/importPlans/**` NON touchés ; aucun test existant modifié.

**Non fait / non vérifiable ici** : aucun rendu Blender réel (Blender n'est ni dans la VM ni dans le conteneur de
travail) ; image Docker NON construite ; vraie API RunPod et vrai stockage Supabase jamais appelés.

---

## 1. Le compilateur de la maquette (Studio, `cloud-render-worker/compilateur/`)

### 1.1 Chemin réel réutilisé (aucune logique de rendu réécrite)

Le rendu local qui marche aujourd'hui sur le PC d'Albé passe par deux chaînes du Studio, toutes deux réutilisées :

| Étape | Code existant appelé tel quel | D'où il vient |
|---|---|---|
| fiche du site → charge du Studio | `chargeDepuisFiche` (`worker/src/fiche.ts`) | worker du PC (`worker/src/travail.ts`) |
| charge → scène complète (« corps de publication » : architecture, archviz, affectations, caméras, verrous, rue) | `worker/etapes/scene.mts`, processus séparé lancé par vite-node, même commande que `worker/src/moteur.ts` | worker du PC |
| lieu réel du soleil | `corpsAvecLieuSoleil` (`src/core/soleil/soleilTravail.mjs`) | worker du PC (VIS-85) |
| mode ArchViz + qualité finale | commandes `set-mode archviz` et `set-quality final` (`applyArchVizCommands`) | panneau ArchViz du Studio |
| ambiance | `appliquerAmbiance` (`src/core/archviz/ambiances.ts`) | `rendreVue` de `server/blenderDelivery.mjs` (rendu Blender local) |
| cadrage | `diagnoseCommercialPresentation` + `planCommercialCameras` (`src/core/archviz/commercial.ts`) | présentation commerciale du Studio |
| script Blender | `enregistrerBibliothequeDeTextures` + `compileArchVizRender` (`src/server/archvizCompile.ts`) | `server/render.mjs`, `server/blenderDelivery.mjs` |

Fichiers : `compilationVue.ts` (logique, testable), `compiler-vue.mts` (stdin → stdout ; journaux sur stderr seulement),
`compiler-vue.sh` (se place à la racine du Studio et lance `compiler-vue.mts` par vite-node, comme le worker).

### 1.2 Ce qui est propre à la machine louée (et refus « photoréaliste ou rien »)

- **Vues** : `face` = vue frontale commerciale sur la **façade sur rue** (posée sur le bâtiment par l'étape scène, sinon
  descriptif de rue, sinon façade principale du Studio) ; `trois_quarts_gauche` / `trois_quarts_droite` = trois-quarts
  commercial entre la façade sur rue et une façade voisine ; **gauche/droite MESURÉS** sur les positions de caméra pour
  un observateur placé à la caméra de face (un premier essai qui déduisait le côté des lettres N/E/S/O donnait
  l'inverse : corrigé et testé). **Toutes les autres vues** (aérienne, angle de rue, intérieurs…) : **refus motivé**,
  vue non produite donc non débitée — aucun cadrage approché sous un nom exact.
- **Ambiances** : jour → jour ; crépuscule → « soir » du Studio (ciel de fin de crépuscule, pièces éclairées) ;
  **fin de journée → refus** (le moteur Blender du Studio n'a pas cette lumière ; jamais de repli silencieux).
- **Bibliothèques** : manifeste des textures (`assets/manifest.json`) ET manifeste des objets
  (`assets/archviz/manifest.json`) lisibles et non vides, **chaque fichier déclaré présent**, panorama du ciel présent,
  et **chaque fichier que le script produit irait chercher** (`os.path.join(PROJECT_DIR, "assets", …)`) présent. Sinon
  refus (Blender poserait du rose ou des volumes de repli sans le dire).
- **Projets refusés** : extension (photo de la maison), maison neuve sur photo, version de conception enregistrée,
  photomontage (`options.fond` = `photo_rue` / `photo_client`, refusé par `commande_rendu.py` pour TOUTES les vues).
- **Plusieurs bâtiments** : la scène entière est rendue (cadre élargi, aucun bâtiment retiré) ; un seul : le bâtiment
  cadré, comme la présentation commerciale.
- **Garde-fous du compilateur** : divergence de nœuds signalée par `compileArchVizRender` → refus ; script sans
  marqueurs `MIMMOZIA_RENDER_OK` / `MIMMOZIA_OK` → refus.
- **Déterminisme** : mêmes entrées → même script, vérifié octet pour octet même en recalculant la scène
  (`sha256` 66d481b8… identique, deux exécutions complètes). La scène est calculée une fois par commande
  (`MIMMOZIA_COMPILATION_CACHE`), puis réutilisée pour les vues suivantes.

Mesuré sur la fiche réelle `tests/worker/fixtures/fiche-AE0414-reelle.json` (2 barres R+2) : scène en ≈ 25–35 s,
compilation d'une vue ≈ 20 s (VM) ; « Compilé côté serveur : 5816 nœud(s), 130 menuiserie(s) … mode « archviz »,
finition « final » » ; script 2,26 Mo (jour) à 8,1 Mo (crépuscule, intérieurs éclairés ; plafond du worker 8 Mio).

### 1.3 Mise en image (Dockerfile, à valider — image NON construite)

- Nouvel étage `compilateur` : `node:22-bookworm-slim` (linux/amd64), `npm ci --ignore-scripts` du `package-lock.json`
  existant, sources `src/ worker/ server/ shared/`, données JSON importées par le Studio ; suppression défensive de tout
  `.env*`, `*.pem`, `*.key` ; `output/` → lien vers `/tmp/mimmozia/studio-output` (supprimé en fin de commande).
- Image finale : binaire `node` + `/opt/mimmozia/studio`, `MIMMOZIA_COMPILATEUR` et `MIMMOZIA_STUDIO_RACINE` posés ;
  **contrôle au build** : le compilateur doit répondre un refus motivé à une entrée vide.
- `ASSETS_MODE=bundled` : `assets/archviz` (objets .blend, ≈ 275 Mo sur le disque) ajouté ; `none` : manifeste
  d'objets vide → le compilateur refuse toujours (cohérent avec `assets_missing`).
- `.dockerignore` (les deux exemplaires, règles identiques) : `src/`, `server/`, `package.json`,
  `package-lock.json`, `tsconfig*.json`, `assets/archviz/`, `assets/architecture-catalog.json` ne sont plus exclus ;
  **règles de secrets étendues aux sous-dossiers** (`**/.env`, `**/.env.*`, `**/*.pem`, `**/*.key`) : sans elles,
  `worker\.env` (clé service_role du PC) serait entré dans l'image avec `COPY worker`.

### 1.4 `commande_rendu.py`

- Compilateur lancé avec un environnement FERMÉ (PATH, langue, `TMPDIR`, dossier de scène de la commande, et seulement
  `MIMMOZIA_ASSETS_ROOT`, `MIMMOZIA_VOISINAGE_AUTO`, `MIMMOZIA_STUDIO_RACINE`) ; jamais `RUNPOD_*` (testé).
- Dossier de scène et sortie du Studio supprimés en fin de commande (testé).
- Photomontage / conception : toutes les vues refusées, compilateur jamais appelé (testé).
- Renouvellement des URL de dépôt (§ 2).

### 1.5 Les 2 échecs pytest préexistants — NON corrigés (hors règle)

`TestAssetsAbsents::test_le_mode_script_previent_et_se_declare_degrade` et
`TestAssetsInatteignables::test_le_message_distingue_les_deux_causes` : leur faux Blender (`_blender_qui_reussit`,
`tests/test_render_job.py`) lit `--spec` dans la ligne de commande, alors que le mode « script » de `render_job.py` n'a
JAMAIS passé `--spec` (seul le mode « scene » le fait ; test et code ajoutés ensemble au commit eb0bc581). Le défaut est
dans le TEST. Les « corriger » côté worker reviendrait à ajouter un argument inutile en production pour satisfaire un
faux : refusé. Correction à valider par Albé : dans le faux Blender, lire `--spec` seulement s'il est présent.

---

## 2. URL de dépôt : renouvellement par vue (choix et justification)

Constat vérifié dans la documentation Supabase (`createSignedUploadUrl`) : « They are valid for 2 hours. », sans
option de durée. Une URL « plus longue » est donc impossible.

| Option | Verdict |
|---|---|
| Durée de l'URL liée au nombre de vues | impossible (2 h fixes côté Supabase) |
| Une commande RunPod par vue | ne règle pas l'attente en file (non bornée) ; N références à suivre, régler, annuler |
| **Renouvellement par vue demandé au serveur** | **retenu** : URL fraîche juste avant chaque dépôt ; la **capacité** qui l'autorise a une durée **liée au nombre de vues** |

Fonctionnement :
1. À la soumission, `ExecuteurRunPod` joint `renouvellement: { contrat: "mimmoza-rendu-depot-v1", url:
   "<SUPABASE_URL>/functions/v1/commande-image-depot-v1", jeton, expire_le }`. Le jeton est une **capacité HMAC**
   (secret `RENDU_DEVIS_SECRET`, **domaine distinct** de celui des devis) : `{ commande, compte, vues, expiration }`,
   durée **2 h + 1 h par vue, plafond 12 h** (`dureeCapaciteS`).
2. Avant CHAQUE dépôt, le worker POSTe `{ contrat, commande_id, vue, jeton }` à la nouvelle fonction
   `commande-image-depot-v1` (`verify_jwt = false` : la machine n'a pas de compte ; l'autorisation est la capacité).
3. La fonction vérifie signature, expiration, commande et vue couvertes, commande **`soumise`** (réglée ou annulée →
   409), même compte, exécutant `runpod` ; recalcule le chemin `<user>/<commande>/image-<vue>.jpg` ; renvoie une URL
   signée fraîche (2 h). Panne → 503 sans détail.
4. Le worker n'accepte que : `ok`, même chemin, https, hôte autorisé, chemin d'URL finissant par le chemin de la vue.
   Refus ou panne → l'URL initiale est essayée ; les deux mortes → vue non produite, **non débitée**. Ni la capacité ni
   les URL ne sont journalisées (testé).

---

## 3. Blocs AVANT → APRÈS (fichiers existants modifiés)

### Site — `supabase/functions/_shared/rendu/executeurs.ts`
AVANT
```ts
import type { NomExecuteur } from './commandeImage.ts';
...
  constructor(private readonly config: ConfigRunPod, private readonly fetchImpl: typeof fetch, private readonly preparerDepots?: PreparerDepots) {}
...
    const depots = this.preparerDepots ? await this.preparerDepots(t, vues) : [];
    const r = await this.appel('POST', 'run', {
      input: {
        contrat: CONTRAT_COMMANDE_RUNPOD, commande_id: t.commandeId, source_travail_id: t.sourceTravailId, user_id: t.userId,
        options: t.options, fiche: t.fiche, depots,
      },
    });
```
APRÈS
```ts
import type { NomExecuteur } from './commandeImage.ts';
import type { PreparerRenouvellement } from './renouvellementDepot.ts';
...
  constructor(
    private readonly config: ConfigRunPod,
    private readonly fetchImpl: typeof fetch,
    private readonly preparerDepots?: PreparerDepots,
    /** IMAGES-3 — capacité de renouvellement des URL de dépôt (2 h chez Supabase ; voir renouvellementDepot.ts). */
    private readonly preparerRenouvellement?: PreparerRenouvellement,
  ) {}
...
    const depots = this.preparerDepots ? await this.preparerDepots(t, vues) : [];
    const renouvellement = this.preparerRenouvellement ? await this.preparerRenouvellement(t, vues) : null;
    const r = await this.appel('POST', 'run', {
      input: {
        contrat: CONTRAT_COMMANDE_RUNPOD, commande_id: t.commandeId, source_travail_id: t.sourceTravailId, user_id: t.userId,
        options: t.options, fiche: t.fiche, depots, ...(renouvellement ? { renouvellement } : {}),
      },
    });
```

### Site — `supabase/functions/_shared/rendu/depotSupabase.ts`
AVANT
```ts
import { cheminImageCommande, type DepotVue, type LigneStudioJob, type PortFileStudio, type PreparerDepots } from './executeurs.ts';
```
(et le fichier se terminait par `preparerDepotsSupabase`)
APRÈS
```ts
import { cheminImageCommande, type DepotVue, type LigneStudioJob, type PortFileStudio, type PreparerDepots } from './executeurs.ts';
import type { CommandePourDepot, DependancesDepot } from './renouvellementDepot.ts';
```
+ en fin de fichier `portDepotSupabase(serveur, bucket = 'studio-rendus')` : `lireCommande(id)` (service_role,
colonnes `user_id, executeur, statut, vues`) et `creerUrl(chemin)` (`createSignedUploadUrl`).

### Site — `supabase/functions/commande-image-v1/index.ts`
AVANT
```ts
import { configRunPodDepuis, ExecuteurPcAlbe, ExecuteurRunPod } from '../_shared/rendu/executeurs.ts';
...
        runpod: new ExecuteurRunPod(configRunPodDepuis(env), fetch, preparerDepotsSupabase(serveur)),
```
APRÈS
```ts
import { configRunPodDepuis, ExecuteurPcAlbe, ExecuteurRunPod } from '../_shared/rendu/executeurs.ts';
import { preparerRenouvellement } from '../_shared/rendu/renouvellementDepot.ts';
...
        // IMAGES-3 : + capacité de renouvellement des URL de dépôt (2 h chez Supabase) auprès de commande-image-depot-v1.
        runpod: new ExecuteurRunPod(configRunPodDepuis(env), fetch, preparerDepotsSupabase(serveur),
          preparerRenouvellement(`${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/commande-image-depot-v1`, secret)),
```

### Site — `supabase/config.toml`
AVANT
```toml
[functions.commande-image-v1]
...
verify_jwt = true

[functions.contexte-commune-v1]
```
APRÈS
```toml
[functions.commande-image-v1]
...
verify_jwt = true

[functions.commande-image-depot-v1]
# IMAGES-3 : URL de dépôt renouvelées pour la machine de rendu louée (RunPod), qui n'a pas de compte : pas de JWT ;
# l'autorisation est une capacité signée par commande-image-v1 (RENDU_DEVIS_SECRET, domaine distinct), bornée à une
# commande, à ses vues et à une durée liée au nombre de vues.
verify_jwt = false

[functions.contexte-commune-v1]
```

Nouveaux fichiers du site (AVANT : absents) : `supabase/functions/_shared/rendu/renouvellementDepot.ts`,
`supabase/functions/_shared/rendu/tests/renouvellementDepot.test.ts`, `supabase/functions/commande-image-depot-v1/`
(`handler.ts`, `index.ts`, `tests/handler.test.ts`), ce journal.

### Studio — `cloud-render-worker/commande_rendu.py`
AVANT
```python
    try:
        fini = subprocess.run(
            shlex.split(commande), input=entree, capture_output=True, text=True, timeout=DELAI_COMPILATION_S,
            check=False, env={"PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"), "LC_ALL": "C.UTF-8"},
        )
```
APRÈS
```python
    # Environnement minimal : PATH, langue, dossier du corps de CETTE commande, et la liste fermée ENV_COMPILATEUR.
    env_enfant = {"PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"), "LC_ALL": "C.UTF-8",
                  "MIMMOZIA_COMPILATION_CACHE": str(dossier_compilation(c)), "TMPDIR": str(TMP_COMPILATION)}
    for cle in ENV_COMPILATEUR:
        if env.get(cle):
            env_enfant[cle] = env[cle]
    try:
        TMP_COMPILATION.mkdir(parents=True, exist_ok=True)
        fini = subprocess.run(
            shlex.split(commande), input=entree, capture_output=True, text=True, timeout=DELAI_COMPILATION_S,
            check=False, env=env_enfant,
        )
```
AVANT (fin de `traiter_commande`)
```python
            octets = incruster_legende(brute, jpeg, c.mention)
            televerser(c.depots[vue], jpeg, ouvrir)
```
APRÈS
```python
            octets = incruster_legende(brute, jpeg, c.mention)
            depot = c.depots[vue]
            fraiche = url_renouvelee(c, depot, env, ouvrir)
            if fraiche is not None:
                try:
                    televerser(Depot(vue=vue, chemin=depot.chemin, url=fraiche), jpeg, ouvrir)
                except VueNonProduite as refus_frais:
                    LOGGER.warning("Vue %s : dépôt sur l'URL renouvelée refusé (%s) ; essai de l'URL initiale.", vue, refus_frais)
                    televerser(depot, jpeg, ouvrir)
            else:
                televerser(depot, jpeg, ouvrir)
```
Et : `Commande` gagne `options` et `renouvellement` ; `valider_commande` lit `renouvellement` (https, hôte autorisé,
`/functions/v1/`, sans requête) ; nouvelles fonctions `refus_des_options`, `dossier_compilation`, `url_renouvelee` ;
la boucle des vues passe dans `_rendre_les_vues`, appelée sous un `try/finally` qui supprime le dossier de scène et
`/tmp/mimmozia/studio-output`.

### Studio — `cloud-render-worker/Dockerfile`
AVANT : premier `FROM` = `nvidia/cuda… AS base` ; commentaire « Ce compilateur N'EXISTE PAS ENCORE ».
APRÈS : étage `FROM --platform=linux/amd64 node:22-bookworm-slim AS compilateur` avant `base` (§ 1.3) ;
`COPY assets/archviz /opt/mimmozia/assets/archviz` (bundled) ; manifeste d'objets vide (none) ; dans l'image finale :
```dockerfile
COPY --from=compilateur /usr/local/bin/node /usr/local/bin/node
COPY --from=compilateur /opt/mimmozia/studio /opt/mimmozia/studio
ENV MIMMOZIA_COMPILATEUR=/opt/mimmozia/studio/cloud-render-worker/compilateur/compiler-vue.sh \
    MIMMOZIA_STUDIO_RACINE=/opt/mimmozia/studio
RUN node --version \
    && printf '%s' '{}' | /opt/mimmozia/studio/cloud-render-worker/compilateur/compiler-vue.sh | grep -q '"ok":false'
```

### Studio — `.dockerignore` et `cloud-render-worker/.dockerignore` (mêmes règles)
AVANT
```
.env
.env.*
!.env.example
*.pem
*.key
...
src/
server/
tests/
...
tsconfig*.json
package.json
package-lock.json
.oxlintrc.json
...
assets/references/
assets/thumbnails/
assets/archviz/
assets/architecture-catalog.json
```
APRÈS
```
.env
.env.*
!.env.example
*.pem
*.key
**/.env
**/.env.*
!**/.env.example
**/*.pem
**/*.key
...
tests/
...
.oxlintrc.json
...
assets/references/
assets/thumbnails/
```

### Studio — `tsconfig.app.json`
AVANT `"include": ["src", "tests", "scripts/lib", "worker/src"],`
APRÈS `"include": ["src", "tests", "scripts/lib", "worker/src", "cloud-render-worker/compilateur"],` (+ note `//compilateur`)

### Studio — `cloud-render-worker/README.md`
AVANT : « **Ce qui manque pour une vraie image** : le compilateur de la maquette… » et la limite « URL 2 h ».
APRÈS : renvoi vers la nouvelle section « IMAGES-3 — compilateur de la maquette et URL de dépôt renouvelées ».

Nouveaux fichiers du Studio : `cloud-render-worker/compilateur/{compilationVue.ts, compiler-vue.mts, compiler-vue.sh}`,
`cloud-render-worker/tests/test_images3.py`, `tests/cloudRenderCompilateur.test.ts`.

---

## 4. Tests exécutés (03/12/2026, VM Linux)

Site (racine du clone `images-3`) :

| Commande | Résultat |
|---|---|
| `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/renouvellementDepot.test.ts` | **7/7** |
| `… --test supabase/functions/commande-image-depot-v1/tests/handler.test.ts` | **2/2** |
| Non-régression (même lanceur) : `runpodCommande` 3/3, `depotSupabase` 1/1, `commande` 12/12, `commande-image-v1/tests/handler` 2/2 | verts |
| tsc serveur (configuration d'IMAGES-1 hors dépôt) : `commande-image-v1/index.ts`, `commande-image-depot-v1/index.ts`, leurs tests, `commande`, `depotSupabase`, `runpodCommande`, `renouvellementDepot` | **0 erreur** |

Couvert : durée liée aux vues ; signature, falsification, autre secret, expiration ; **un jeton de devis ne vaut pas
capacité** ; chemin recalculé par le serveur (chemin de la requête ignoré) ; refus : autre commande, vue hors capacité,
commande livrée / annulée (409), autre compte, autre exécutant, commande inconnue, contrat, vue invalide — aucune URL
créée sur un refus, capacité jamais renvoyée ; soumission RunPod avec / sans capacité ; ports Supabase (table, colonnes,
bucket, erreur) ; HTTP 405 / 400 / 503 sans détail interne.

Studio (copie `git archive images-2` hors du montage, puis fichiers du lot ; `pytest` posé dans un dossier temporaire de
la VM, supprimé à la fin ; `node_modules` = lien vers celui du dépôt Windows) :

| Commande (dans `cloud-render-worker/`) | Résultat |
|---|---|
| `python3 -m pytest -q tests -k "not Reel and not reel"` | **210 réussis**, 2 échecs PRÉEXISTANTS (§ 1.5) |
| `python3 -m pytest -q tests/test_images3.py -k deterministes` (VRAI compilateur, fiche réelle, 3 vues + recompilation) | **1/1** (134 s) |
| `… -k "refus_motive or incomplete"` | **3/3** (85 s) |
| `… -k "texture_referencee or crepuscule"` | **2/2** (100 s) |
| racine du Studio : `node node_modules/vitest/vitest.mjs run tests/cloudRenderCompilateur.test.ts tests/cloudRenderWorker.test.ts` | **90/90** |
| tsc ciblé (options de `tsconfig.app.json`, non composite) sur `compilationVue.ts`, `compiler-vue.mts`, `tests/cloudRenderCompilateur.test.ts` (et tout ce qu'ils importent) | **0 erreur** |
| Contrôle manuel : deux compilations COMPLÈTES (scène recalculée) de la vue `face` | sorties identiques octet pour octet |

Vérifié structurellement sur les scripts produits : Python valide (`ast.parse`), marqueurs `MIMMOZIA_RENDER_OK` et
`MIMMOZIA_OK`, 3840×2160, 1024 échantillons, nom de sortie, deux bâtiments présents, trois caméras distinctes du bon
côté, crépuscule = pièces éclairées et soleil bas. Bibliothèques : fichiers VIDES posés aux chemins déclarés (seule
leur présence est contrôlée) — **le rendu réel reste à faire** (§ 5).

Non testé : rendu Blender ; construction de l'image Docker (`npm ci` dans l'étage, contrôle au build) ; `tsc -b`
complet du Studio ; fonction déployée ; voisinage BD TOPO réel (coupé dans les tests : `MIMMOZIA_VOISINAGE_AUTO=off`).

Note : la VM ne pouvait pas lire `assets/materials` du disque d'Albé (« Input/output error » : 538 des 545 fichiers
déclarés illisibles depuis la VM). À vérifier sous Windows avant de construire l'image (§ 5, étape 2) : si ces
fichiers manquent vraiment, l'image bundled les manquera aussi et le compilateur refusera chaque vue.

---

## 5. Commandes PowerShell pour Albé

**1. Voir les branches** :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -2 images-3
git diff --stat 48fcc36 images-3
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -2 images-3
git diff --stat a85b79d8 images-3
```

**2. Essai du compilateur sur TON disque (sans dépense, avant toute image)** — dans un worktree du Studio :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git worktree add ..\mimmozia-studio-images3 images-3
cd ..\mimmozia-studio-images3
New-Item -ItemType Junction -Path node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
New-Item -ItemType Directory -Force -Path output\unreal | Out-Null
Set-Content -Path output\unreal\vite-node-vide.config.mjs -Value 'export default {};'
$fiche = Get-Content tests\worker\fixtures\fiche-AE0414-reelle.json -Raw | ConvertFrom-Json
$entree = @{ contrat = 'mimmoza-compilation-vue-v1'; fiche = $fiche; vue = 'face'; ambiance = 'jour'; largeur = 3840; hauteur = 2160; sortie = 'vue-face' } | ConvertTo-Json -Depth 100 -Compress
$env:MIMMOZIA_ASSETS_ROOT = 'C:\Users\maigr\Dev\mimmozia-studio\assets'
$env:MIMMOZIA_VOISINAGE_AUTO = 'off'
$entree | node node_modules\vite-node\vite-node.mjs -c output\unreal\vite-node-vide.config.mjs cloud-render-worker\compilateur\compiler-vue.mts > $env:TEMP\vue-face.json
Get-Content $env:TEMP\vue-face.json -Raw | ConvertFrom-Json | Select-Object ok, raison
```
`ok = True` : la chaîne marche avec tes vraies bibliothèques. `ok = False` : la raison dit ce qui manque
(« bibliothèques … incomplètes » = fichiers déclarés absents du disque).

**3. Premier rendu réel, en local, en basse résolution (Blender 4.2 du Studio)** — toujours dans
`..\mimmozia-studio-images3`, mêmes variables qu'à l'étape 2 :
```powershell
$entree = $entree -replace '"largeur":3840', '"largeur":960' -replace '"hauteur":2160', '"hauteur":540'
$entree | node node_modules\vite-node\vite-node.mjs -c output\unreal\vite-node-vide.config.mjs cloud-render-worker\compilateur\compiler-vue.mts > $env:TEMP\vue-face-bd.json
New-Item -ItemType Directory -Force -Path C:\Users\maigr\Dev\mimmozia-studio\output\essai-images3 | Out-Null
(Get-Content $env:TEMP\vue-face-bd.json -Raw | ConvertFrom-Json).script | Set-Content -Encoding utf8 C:\Users\maigr\Dev\mimmozia-studio\output\essai-images3\vue-face.py
cd C:\Users\maigr\Dev\mimmozia-studio
& "C:\Program Files\Blender Foundation\Blender 4.2\blender.exe" --background --python output\essai-images3\vue-face.py
```
Le script est rangé dans le dépôt PRINCIPAL : il y retrouve `assets\` (il remonte les dossiers jusqu'à le trouver),
donc tes vraies textures. Chemin de Blender à adapter. Image : `output\essai-images3\renders\vue-face-final.png`.
La qualité finale garde ses 1024 échantillons : même en 960×540, compter plusieurs minutes.

**4. Tests (site, Windows)** :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree add ..\mimmoza-front-v2-images3 images-3
cd ..\mimmoza-front-v2-images3
New-Item -ItemType Junction -Path node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/renouvellementDepot.test.ts supabase/functions/commande-image-depot-v1/tests/handler.test.ts supabase/functions/_shared/rendu/tests/runpodCommande.test.ts supabase/functions/_shared/rendu/tests/commande.test.ts
```
Studio (Windows) : `npx vitest run tests/cloudRenderCompilateur.test.ts tests/cloudRenderWorker.test.ts` dans
`..\mimmozia-studio-images3`. Les tests Python du worker utilisent un faux Blender POSIX : Linux / conteneur seulement.

---

## 6. Le jour du lancement RunPod (DÉPENSE — dans cet ordre)

1. Étape 2 et 3 ci-dessus réussies (compilateur `ok` avec tes bibliothèques, puis une image locale regardée à l'œil).
2. Pré-requis IMAGES-1 / IMAGES-2 : migrations appliquées, `RENDU_DEVIS_SECRET` posé, `commande-image-v1` déployée.
3. Déployer la fonction de renouvellement (aucun nouveau secret : elle lit `RENDU_DEVIS_SECRET`) puis redéployer
   `commande-image-v1` :
   ```powershell
   cd C:\Users\maigr\Dev\mimmoza-front-v2
   npx supabase functions deploy commande-image-depot-v1 --no-verify-jwt --project-ref fwvrqngbafqdaekbdfnm
   npx supabase functions deploy commande-image-v1 --project-ref fwvrqngbafqdaekbdfnm
   ```
4. Construire l'image depuis `C:\Users\maigr\Dev\mimmozia-studio` (branche `images-3` fusionnée), `ASSETS_MODE=bundled` :
   `.\cloud-render-worker\scripts\build-and-push.ps1` (puis `-Push`). Le build échoue si le compilateur ne répond pas.
   Vérifier que le contexte n'emporte aucun `.env` (récapitulatif du script) ; taille attendue en hausse (Node,
   `node_modules`, `assets/archviz`).
5. Endpoint RunPod : `MIMMOZIA_COMPILATEUR` est déjà posé par l'image ; laisser `MIMMOZIA_ALLOW_SCRIPT_MODE` à 0 ;
   `MIMMOZIA_DEPOT_HOTES` par défaut (`.supabase.co`) ; `MIMMOZIA_VOISINAGE_AUTO` non posé (voisinage BD TOPO actif,
   comme sur le PC) ou `off` si l'endpoint n'a pas d'accès sortant.
6. Secrets IMAGES-1 § 7.d (`RUNPOD_API_KEY`, `RUNPOD_ENDPOINT_ID`, `RENDU_EXECUTEUR=runpod`).
7. Première commande : UNE vue `face`, ambiance jour, sur un projet simple ; regarder l'image ; noter la durée réelle.

---

## 7. Ce qui reste

1. **Rendu réel jamais fait** (Blender absent ici) : à faire en local (§ 5.3) avant toute image Docker.
2. **L'image 4K n'est pas le même rendu que l'aperçu** : l'aperçu vient d'Unreal (PC d'Albé, caméras
   `image_photo.py`), la 4K RunPod de Blender (cadrage commercial du Studio). Même projet, même vue nommée, mais
   moteur, lumière et cadrage différents. À décider : le dire sur la carte de commande, ou réserver RunPod aux projets
   sans aperçu Unreal, ou faire les deux sur le même moteur.
3. **Le site propose des vues et une ambiance que la machine louée refuse** (aérienne, angle de rue, intérieurs…, fin
   de journée) : rien n'est débité, mais le client attend pour rien. À faire côté site : restreindre `vuesProposees` /
   ambiances quand l'exécutant est RunPod (`VUES_COMPILABLES` du Studio = face + deux trois-quarts).
4. `tsc -b` complet du Studio non relancé (contrôle ciblé seulement) ; image Docker non construite.
5. 2 échecs pytest préexistants : correction du TEST à valider (§ 1.5).
6. Hérité d'IMAGES-2 : défauts UX du document du Projet, retouche BFL, branchement dans le chat, durées 4K réelles.
7. Fichiers de la VM : `$HOME/tmp/pytest-of-…` créé par le premier lancement de pytest (dossier `$HOME/tmp` non
   touché par la suite, conformément à la consigne).

---

## Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (site React/Vite + Supabase Edge Functions Deno ; Studio = mimmozia-studio, worker Blender RunPod
en Python dans cloud-render-worker/). Lot IMAGES-3 du 03/12/2026. Branches : Studio `images-3` (34c7f64, parent
images-2 48fcc36) ; site `images-3` (parent images-2 a85b79d8). Rien de déployé, image non construite, aucune dépense.

1. COMPILATEUR DE LA MAQUETTE (Studio, cloud-render-worker/compilateur/) — contrat mimmoza-compilation-vue-v1 :
   stdin { contrat, fiche, vue, ambiance, largeur, hauteur, sortie } → stdout { ok:true, script } | { ok:false, raison }.
   compiler-vue.sh (cd racine Studio ; node node_modules/vite-node/vite-node.mjs … compiler-vue.mts).
   Chaîne RÉUTILISÉE : chargeDepuisFiche (worker/src/fiche.ts) → worker/etapes/scene.mts (processus séparé) →
   corpsAvecLieuSoleil → applyArchVizCommands([set-mode archviz, set-quality final]) → appliquerAmbiance →
   planCommercialCameras sur la façade sur rue → enregistrerBibliothequeDeTextures + compileArchVizRender.
   Vues : face, trois_quarts_gauche, trois_quarts_droite (gauche/droite mesurés sur les positions) ; autres → refus.
   Ambiances : jour→jour, crepuscule→soir, fin_de_journee→refus. Refus aussi : bibliothèques vides/incomplètes,
   fichier référencé par le script absent, panorama absent, extension, maison neuve, conception, photomontage.
   Scène calculée une fois par commande (MIMMOZIA_COMPILATION_CACHE). Déterministe (testé).
   commande_rendu.py : env fermé (ENV_COMPILATEUR), dossier de scène par commande supprimé à la fin, refus global
   photomontage/conception, URL de dépôt renouvelée avant chaque vue.
   Dockerfile : étage node:22-bookworm-slim « compilateur » (npm ci, src/worker/server/shared), node + Studio dans
   l'image finale, MIMMOZIA_COMPILATEUR posé, contrôle au build ; assets/archviz en bundled.
   .dockerignore x2 : sources admises ; **/.env, **/.env.*, **/*.pem, **/*.key exclus.
   tsconfig.app.json : include + cloud-render-worker/compilateur.

2. URL DE DÉPÔT (2 h fixes chez Supabase) — renouvellement par vue, contrat mimmoza-rendu-depot-v1 :
   site : _shared/rendu/renouvellementDepot.ts (capacité HMAC RENDU_DEVIS_SECRET, domaine distinct des devis,
   { commande, compte, vues, exp = 2 h + 1 h/vue, max 12 h } ; renouvelerDepot : commande 'soumise', même compte,
   exécutant runpod, vue commandée, chemin recalculé) ; nouvelle fonction commande-image-depot-v1 (verify_jwt=false,
   config.toml) ; depotSupabase.portDepotSupabase ; ExecuteurRunPod(config, fetch, preparerDepots,
   preparerRenouvellement) joint input.renouvellement { contrat, url, jeton, expire_le } ; commande-image-v1/index.ts.
   worker : url_renouvelee() avant chaque PUT ; URL vérifiée (https, hôte autorisé, chemin exact) ; repli sur l'URL
   initiale ; les deux mortes → vue non produite.

TESTS :
  site : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/renouvellementDepot.test.ts supabase/functions/commande-image-depot-v1/tests/handler.test.ts  → 7/7, 2/2 (+ non-régression 3/3, 1/1, 12/12, 2/2 ; tsc serveur 0 erreur)
  Studio : cd cloud-render-worker && python3 -m pytest tests/test_images3.py   → 26/26 (dont 6 avec le vrai compilateur, Node + node_modules requis)
           python3 -m pytest tests → 2 échecs préexistants (faux Blender de test_render_job.py qui exige --spec en mode script)
           npx vitest run tests/cloudRenderCompilateur.test.ts tests/cloudRenderWorker.test.ts → 90/90 ; tsc ciblé 0 erreur.
NON FAIT : rendu Blender réel, docker build, tsc -b complet, déploiement.
ACTIVER : deploy commande-image-depot-v1 (--no-verify-jwt) puis commande-image-v1 ; image RunPod bundled.
RESTE : rendu réel ; aperçu Unreal ≠ 4K Blender (à dire ou décider) ; restreindre vues/ambiances côté site pour
RunPod ; correction du test --spec ; UX, BFL, chat, durées 4K.
```
