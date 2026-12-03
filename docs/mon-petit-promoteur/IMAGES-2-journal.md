# IMAGES-2 — Commander une image 4K depuis le site (interface), remboursement planifié, machine louée au contrat

Date : 03/12/2026. Branches : site `images-2` (partie de `images-1`, 9173a3de) ; Studio `images-2` (partie de
`mpp-integration-6`, 04c7de1, commit 48fcc36 créé par plomberie git, aucun fichier du montage extrait).

Contraintes tenues : aucune dépense, aucun compte, aucun appel réel à RunPod / BFL / Anthropic / Supabase ; pas de
push, pas de déploiement ; migration ÉCRITE, NON APPLIQUÉE (avec retour arrière) ; aucun secret ; aucun paquet
installé dans un dépôt (pytest posé dans un dossier temporaire de la VM, supprimé à la fin) ;
`src/spaces/copilot/components/CopilotMessage.tsx` et `supabase/functions/copilot-chat/` NON modifiés ;
`src/core/lecturePlan/**`, `src/core/importPlans/**` (Studio) non touchés ; aucun test existant modifié.

Non lu : les documents du Projet claude.ai (`DEFAUTS-UX-parcours-images-2026-12-02.md`, etc.) ne sont pas accessibles
depuis cette session ; les défauts UX qu'ils listent ne sont donc PAS traités ici.

---

## 1. Ce qui a été livré

| # | Lot | Où | État |
|---|---|---|---|
| 1 | Interface « Commander en 4K » | site : `CarteCommandeImage.tsx`, `commandeImageParcours.ts`, `HistoriqueRendus.tsx`, `FilmVisitePanel.tsx` | fait, testé (rendu serveur React) |
| 2 | Remboursement planifié des commandes jamais transmises | site : migration `20261203130000_images2_balayage_commandes_orphelines.sql` (+ rollback) | écrit, testé sur PostgreSQL 16 jetable, NON appliqué |
| 3 | Machine louée au contrat de l'exécutant | Studio : `cloud-render-worker/commande_rendu.py` ; site : `ExecuteurRunPod` + `preparerDepotsSupabase` | fait, testé avec Blender / compilateur / stockage SIMULÉS ; **le compilateur de la maquette n'existe pas encore** (voir § 6) |

### 1.1 Parcours de l'utilisateur (Espace 3D → écran des rendus)

1. « Déjà réalisés » : sur un **aperçu d'image terminé** (au moins une image réellement produite, pas d'extension sans
   photo), bouton **« Commander en 4K »** ; le même bouton est dans la visionneuse quand on regarde l'aperçu.
2. Carte « Version 4K pour la commercialisation » : vues = celles que l'aperçu a **réellement produites** et que la
   machine sait rendre (cochées) ; ambiance = celle de l'aperçu si elle se commande (jour, fin de journée,
   crépuscule), sinon « jour » et une phrase le dit.
3. « Voir le devis » : devis du SERVEUR (rien réservé) : jetons + € HT, **solde et solde après réservation** (ou « il
   manque N jetons », bouton bloqué), règles (seules les vues livrées sont débitées ; rien livré = tout rendu),
   légende « Rendu du projet — non contractuel », date de validité. Changer les vues ou l'ambiance périme le devis.
4. **Accord explicite** : case « J'accepte que N jetons soient réservés… » puis « Confirmer et réserver N jetons ».
5. Suivi toutes les 10 s (avancement, %, jetons réservés et solde restant) ; la commande est mémorisée par aperçu
   (stockage du navigateur) et **retrouvée à la réouverture** ; annulation en deux temps.
6. Fin : images livrées avec **légende sous chaque image** et dans le texte alternatif, phrase de nature (synthèse /
   photomontage), « N jetons débités pour N images livrées », « N jetons vous ont été rendus (vues non produites) » ;
   échec ou annulation : « Vos N jetons vous ont été rendus » ; bouton « Nouvelle commande ».

Aucun prix n'est calculé dans le navigateur ; aucune image n'est montrée hors de la livraison du serveur.
Le solde est lu par `lireSoldeJetons()` (null si illisible : rien n'est affirmé ni bloqué) — pas `fetchBalance()`,
qui renvoie 0 en cas d'erreur et ferait croire à un solde insuffisant.

### 1.2 Remboursement planifié

`public.rendu_commandes_balayer_orphelines(p_delai interval default '10 minutes', p_max int default 200)` : commandes
`reservee`, sans référence d'exécutant, non réglées, plus vieilles que le délai (plancher 5 min) → `rendu_commande_regler
(id, 'echec', 0, …, 'Commande jamais transmise à la machine de rendu.')` → `copilot_refund_credits`. Lignes prises
`for update skip locked` (une confirmation en cours n'est jamais touchée). Tâche pg_cron `rendu-commandes-orphelines`
toutes les 5 min (si pg_cron est installé ; sinon un avis le dit). Réservée au service_role. Les commandes « soumises »
ne sont pas touchées (leur sort dépend de l'exécutant, relu par la fonction Edge).

Course corrigée côté serveur : une soumission qui arrive APRÈS un remboursement trouvait `rendu_commande_soumise` →
`false`, ignoré par `marquerSoumise` → le rendu serait parti gratuitement. Désormais `marquerSoumise` lève, et
`confirmerCommande` (inchangé) arrête le travail et répond « vos jetons vous ont été rendus ».

### 1.3 Machine louée (RunPod) — contrat `mimmoza-rendu-commande-v1`

Entrée envoyée par `ExecuteurRunPod.soumettre` : `{ contrat, commande_id, source_travail_id, user_id, options, fiche,
depots: [{ vue, chemin: "<user>/<commande>/image-<vue>.jpg", url: <URL signée de TÉLÉVERSEMENT> }] }`. Les URL sont
créées par `preparerDepotsSupabase(serveur)` (`storage.from('studio-rendus').createSignedUploadUrl`) : la machine
louée n'a **aucun secret Supabase**, seulement le droit de déposer ces fichiers-là. Aucun code n'est envoyé.

Worker (`commande_rendu.py`, aiguillé en tête de `handler.py`) par vue : compilation de la maquette DANS l'image
(`MIMMOZIA_COMPILATEUR`, stdin/stdout JSON) → Blender `premium_4k` 3840×2160 → **refus** si textures inaccessibles,
rendu dégradé, interrompu ou en erreur → légende incrustée (Pillow, bandeau bas, police DejaVu) → JPEG 95 → `PUT`
sur l'URL signée (hôte limité à `MIMMOZIA_DEPOT_HOTES`, défaut `.supabase.co` ; URL jamais journalisée) → /tmp vidé.
Réponse `{ ok, images: [{ vue, chemin, octets }], vues_non_produites: [vue], raisons, duree_s }`, que
`ExecuteurRunPod.etat` relit sans changement (chemins acceptés seulement sous `<user_id>/`).

---

## 2. Blocs AVANT → APRÈS (fichiers existants modifiés)

### Site — `src/lib/studio/commandeImageLogique.ts`
AVANT
```ts
  nature: string | null;
}
...
    nature: typeof l?.['nature'] === 'string' ? l['nature'] as string : null,
  };
...
export function clientCommandeImage(invoke: Invoquer) {
```
APRÈS
```ts
  nature: string | null;
  /** IMAGES-2 — jetons réservés (réponse de confirmation seulement). */
  jetonsReserves?: number | null;
  /** IMAGES-2 — solde après réservation (réponse de confirmation seulement ; null : inconnu). */
  soldeRestant?: number | null;
}
...
    nature: typeof l?.['nature'] === 'string' ? l['nature'] as string : null,
    jetonsReserves: typeof c['jetons_reserves'] === 'number' ? c['jetons_reserves'] : null,
    soldeRestant: typeof c['solde_restant'] === 'number' ? c['solde_restant'] : null,
  };
...
export type ClientCommandeImage = ReturnType<typeof clientCommandeImage>;

export function clientCommandeImage(invoke: Invoquer) {
```

### Site — `src/lib/studio/commandeImage.ts`
AVANT : se terminait par `export const commandeImage = clientCommandeImage(async (corps) => { … });`
APRÈS : même chose, puis
```ts
export async function lireSoldeJetons(): Promise<number | null> {
  // credit_accounts.current_credits du compte connecté ; null si pas de session, erreur ou pas de compte.
}
```

### Site — `src/spaces/copilot/studio3d/HistoriqueRendus.tsx`
AVANT
```tsx
import { rendusDuType } from './renduParcours.ts';
...
  onScenario?: (action: 'lancer' | 'modifier', s: ScenarioFilm) => void;
}
...
        && <button type="button" onClick={() => a.onValiderApercu?.(t.id)}>Valider l’aperçu</button>}
```
APRÈS
```tsx
import { rendusDuType } from './renduParcours.ts';
// IMAGES-2 — seul un aperçu d'image terminé, avec des vues réellement produites, se commande en 4K.
import { peutCommanderImage } from '../../../lib/studio/commandeImageParcours.ts';
...
  onScenario?: (action: 'lancer' | 'modifier', s: ScenarioFilm) => void;
  /** IMAGES-2 — aperçu d'image terminé : « Commander en 4K » (carte de commande en jetons, CarteCommandeImage). */
  onCommanderImage?: (t: TravailStudio) => void;
}
...
        && <button type="button" onClick={() => a.onValiderApercu?.(t.id)}>Valider l’aperçu</button>}
      {a.onCommanderImage && peutCommanderImage(t)
        && <button type="button" className="mzia-rendu__commander" onClick={() => a.onCommanderImage?.(t)}>Commander en 4K</button>}
```

### Site — `src/spaces/copilot/studio3d/FilmVisitePanel.tsx`
AVANT (en-tête) `// Facturation : aucune — le film et la visite ne débitent pas de jetons ; l'image non plus (02/11/2026).`
APRÈS : même ligne, plus
```ts
// IMAGES-2 (03/12/2026) : exception — la VERSION 4K d'un aperçu d'image se commande en jetons (« Commander en 4K »,
// CarteCommandeImage : devis, accord, réservation, débit des seules vues livrées). Les rendus lancés ici restent gratuits.
```
AVANT (imports) `import { LIBELLE_BOUTON_REVUE, mediasDuPanneau, type MediaAffichePanneau } from '@/lib/revue/mediasPanneau';`
APRÈS : même ligne, plus
```ts
import { CarteCommandeImage } from './CarteCommandeImage';
import { commandeImage, lireSoldeJetons } from '@/lib/studio/commandeImage';
import { peutCommanderImage } from '@/lib/studio/commandeImageParcours';
```
AVANT `const [copie, setCopie] = useState<string | null>(null);`
APRÈS : même ligne, plus `const [commandeSource, setCommandeSource] = useState<TravailStudio | null>(null);`

AVANT (visionneuse)
```tsx
          <button type="button" onClick={() => setVisionneuse(null)}>Fermer</button>
```
APRÈS
```tsx
          {(() => { const t = travaux.find(x => x.id === visionneuse.id); return t && peutCommanderImage(t)
            ? <button type="button" className="is-primaire" onClick={() => { setCommandeSource(t); setVisionneuse(null); }}>Commander en 4K</button> : null; })()}
          <button type="button" onClick={() => setVisionneuse(null)}>Fermer</button>
```
AVANT
```tsx
      <HistoriqueRendus travaux={historique} … onRelancer={indispo ? undefined : relancer} relance={relance}
```
APRÈS
```tsx
      {commandeSource && <CarteCommandeImage key={commandeSource.id} source={commandeSource} client={commandeImage}
        lireSolde={lireSoldeJetons} conversationId={conversationId} onFermer={() => setCommandeSource(null)}
        stockage={typeof window !== 'undefined' ? window.localStorage : null} />}
      <HistoriqueRendus travaux={historique} … onRelancer={indispo ? undefined : relancer} relance={relance} onCommanderImage={indispo ? undefined : setCommandeSource}
```

### Site — `src/spaces/copilot/studio3d/FilmVisitePanel.css`
AVANT : se terminait par la règle `.mzia-rendu__remplace small`. APRÈS : + bloc `/* IMAGES-2 — carte « Version 4K… » */`
(classes `.mzia-commande*`, mêmes couleurs que l'écran des rendus).

### Serveur — `supabase/functions/_shared/rendu/depotSupabase.ts`
AVANT
```ts
      const { error } = await serveur.rpc('rendu_commande_soumise', { p_id: commandeId, p_ref: ref });
      if (error) throw new Error(`soumission : ${error.message}`);
```
APRÈS
```ts
      const { data, error } = await serveur.rpc('rendu_commande_soumise', { p_id: commandeId, p_ref: ref });
      if (error) throw new Error(`soumission : ${error.message}`);
      if (data === false) throw new Error('soumission : commande déjà réglée (remboursée entre-temps)');
```
+ nouvelle fonction exportée `preparerDepotsSupabase(serveur, bucket = 'studio-rendus')` (fin de fichier).

### Serveur — `supabase/functions/_shared/rendu/executeurs.ts`
AVANT
```ts
  constructor(private readonly config: ConfigRunPod, private readonly fetchImpl: typeof fetch) {}
...
    const r = await this.appel('POST', 'run', {
      input: { commande_id: t.commandeId, source_travail_id: t.sourceTravailId, user_id: t.userId, options: t.options },
    });
```
APRÈS
```ts
  constructor(private readonly config: ConfigRunPod, private readonly fetchImpl: typeof fetch, private readonly preparerDepots?: PreparerDepots) {}
...
    const d = this.disponibilite();
    if (!d.ok) throw new Error(d.raison);
    const vues = chaines(t.options['vues']);
    const depots = this.preparerDepots ? await this.preparerDepots(t, vues) : [];
    const r = await this.appel('POST', 'run', {
      input: {
        contrat: CONTRAT_COMMANDE_RUNPOD, commande_id: t.commandeId, source_travail_id: t.sourceTravailId, user_id: t.userId,
        options: t.options, fiche: t.fiche, depots,
      },
    });
```
+ exports `CONTRAT_COMMANDE_RUNPOD`, `DepotVue`, `PreparerDepots`, `cheminImageCommande`.

### Serveur — `supabase/functions/commande-image-v1/index.ts`
AVANT
```ts
import { portCommandesSupabase, portFileStudioSupabase } from '../_shared/rendu/depotSupabase.ts';
...
        runpod: new ExecuteurRunPod(configRunPodDepuis(env), fetch),
```
APRÈS
```ts
import { portCommandesSupabase, portFileStudioSupabase, preparerDepotsSupabase } from '../_shared/rendu/depotSupabase.ts';
...
        runpod: new ExecuteurRunPod(configRunPodDepuis(env), fetch, preparerDepotsSupabase(serveur)),
```

### Studio — `cloud-render-worker/handler.py`
AVANT
```python
from render_job import redact, run_job
...
    raw_job_id = payload.get("jobId") if isinstance(payload, Mapping) else None
```
APRÈS
```python
from commande_rendu import CONTRAT as CONTRAT_COMMANDE, traiter_commande
from render_job import redact, run_job
...
    if isinstance(payload, Mapping) and payload.get("contrat") == CONTRAT_COMMANDE:
        return traiter_commande(payload)

    raw_job_id = payload.get("jobId") if isinstance(payload, Mapping) else None
```

### Studio — `cloud-render-worker/Dockerfile`, `requirements.txt`, `README.md`
- Dockerfile : `fonts-dejavu-core` ajouté aux paquets système ; `cloud-render-worker/commande_rendu.py` ajouté au `COPY`
  du worker ; commentaire `MIMMOZIA_COMPILATEUR` / `MIMMOZIA_DEPOT_HOTES`. (Image NON construite.)
- requirements.txt : `Pillow==11.3.0` (incrustation de la légende).
- README.md : section « Commandes d'images du site (IMAGES-2) » en fin de fichier.

Nouveaux fichiers (AVANT : absents) : site `src/lib/studio/commandeImageParcours.ts` (+ test),
`src/spaces/copilot/studio3d/CarteCommandeImage.tsx`, `src/spaces/copilot/studio3d/images2CommandeImage.test.ts`,
`supabase/functions/_shared/rendu/tests/{depotSupabase,runpodCommande}.test.ts`, migration + rollback,
`supabase/tests/rendu_commandes_balayage{.test.sql,_suite.test.sql,_lancer.sh}` ; Studio
`cloud-render-worker/commande_rendu.py`, `cloud-render-worker/tests/test_commande_rendu.py`.

---

## 3. Tests exécutés (03/12/2026)

Site (VM Linux, racine du clone `images-2`) :

| Commande | Résultat |
|---|---|
| `ESBUILD_MODULE=$HOME/work/vc/node_modules/esbuild/lib/main.js node --import ./scripts/crochets-tests.mjs --test src/lib/studio/commandeImageParcours.test.ts` | **5/5** |
| `… --test src/spaces/copilot/studio3d/images2CommandeImage.test.ts` | **4/4** |
| Non-régression (même lanceur) : `vis28EcranParcours` 6/6, `histoEchecsRemplaces` 4/4, `modeleTravail` 5/5, `briefProjet` 8/8, `livraisonCommerciale` 6/6, `vis57HabillageProjet` 9/9, `commandeImageLogique` 2/2, `vis85Revue` 7/7 | tous verts |
| `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/runpodCommande.test.ts` | **3/3** |
| `… --test supabase/functions/_shared/rendu/tests/depotSupabase.test.ts` | **1/1** |
| `… --test supabase/functions/_shared/rendu/tests/commande.test.ts` (IMAGES-1, non modifié) | **12/12** |
| `… --test supabase/functions/commande-image-v1/tests/handler.test.ts` (IMAGES-1, non modifié) | **2/2** |
| tsc front : `tsconfig.app.json` étendu (types `vite/client` + `node`), fichiers `FilmVisitePanel.tsx`, `CarteCommandeImage.tsx`, `HistoriqueRendus.tsx`, `commandeImageParcours.ts`, `commandeImage.ts` + les 3 tests | **0 erreur** |
| tsc serveur (configuration d'IMAGES-1 hors dépôt) : `commande-image-v1/index.ts`, tests `handler`, `commande`, `depotSupabase`, `runpodCommande` | **0 erreur** |

SQL (conteneur de travail, PostgreSQL 16 JETABLE, bouchon MC-0b ; jamais Supabase) :

| Commande | Résultat |
|---|---|
| `PSQL="sudo -u postgres psql" bash supabase/tests/rendu_commandes_lancer.sh` (IMAGES-1, contrôle du socle) | « IMAGES1 SQL : OK », retour arrière ×2 OK |
| `PSQL="sudo -u postgres psql" bash supabase/tests/rendu_commandes_balayage_lancer.sh` | IMAGES-2 refusée sans IMAGES-1 ; migration ×2 ; « sans pg_cron : avis affiché » ; « IMAGES2 SQL (suite) : OK » ; A4 libérée remboursée ; retour arrière ×2 ; « IMAGES2 : OK » |
| `AVEC_PG_CRON=1 PSQL=… bash supabase/tests/rendu_commandes_balayage_lancer.sh` (FAUSSE extension `pg_cron` posée dans le conteneur : schéma `cron`, `job`, `schedule`, `unschedule`) | « tâche planifiée : une seule, toutes les 5 min » ; … ; « tâche planifiée retirée » ; « IMAGES2 : OK » |
| Contrôle de sensibilité : `for update skip locked` remplacé par `for update` | ÉCHEC attendu (« une commande remboursée (obtenu 2) ») ; fichier rétabli |

Couvert : seule l'orpheline > 10 min est remboursée (récente, soumise et verrouillée intactes) ; raison écrite ; solde
rendu ; réservation close ; rejeu = 0 ; soumission tardive refusée ; délai plancher 5 min ; droits (anon /
authenticated refusés, service_role autorisé) ; verrou d'une confirmation concurrente (« skip locked ») ; rollback
sans pg_cron (un premier essai échouait — `cron.job` lu sans pg_cron — corrigé par deux `if` imbriqués).

Studio (VM, `pytest` posé dans un dossier temporaire, `git archive images-2` décompressé hors du montage) :

| Commande | Résultat |
|---|---|
| `python3 -m pytest -q tests/test_commande_rendu.py` | **12/12** |
| `python3 -m pytest -q tests` | 190 réussis, **2 échecs DÉJÀ présents sur 04c7de1** (`TestAssetsAbsents::test_le_mode_script_previent_et_se_declare_degrade`, `TestAssetsInatteignables::test_le_message_distingue_les_deux_causes` : `ValueError: '--spec' is not in list`, constatés avant toute modification : 178 réussis / 2 échecs) |

Couvert (worker) : validation (contrat, UUID, vues, ambiance, fiche, chemins hors dossier / `..` / extension,
http, hôte étranger, hôte « supabase.co.attaquant.example », dépôt manquant, mention ≤ 120) ; deux vues rendues,
légendées, déposées en `PUT image/jpeg` ; entrée du compilateur (4K, ambiance) ; bandeau de légende présent et haut
de l'image intact ; vue refusée par le compilateur, rendu en erreur, rendu dégradé → non produites, non déposées ;
sans compilateur → aucune image ; sans textures → refus ; dépôt refusé (HTTP 400) → non produite, jeton jamais
dans la réponse ; vrai `PUT` urllib sur serveur HTTP local ; aiguillage du handler, autres formes inchangées ;
aucun espace /tmp résiduel.

Non testé : rendu dans un vrai navigateur (pas de DOM dans la VM : le composant est rendu côté serveur à chaque
étape, les clics ne sont pas simulés) ; vrai Blender ; vrai stockage Supabase ; vraie API RunPod.

---

## 4. Branchement dans le chat (NON fait : `CopilotMessage.tsx` et `copilot-chat/` appartiennent à un autre agent)

- Carte d'aperçu terminé dans le chat (là où `CopilotMessage.tsx` affiche une image « aperçu ») : ajouter un bouton
  « Commander en 4K » qui rend
  `<CarteCommandeImage source={travail} client={commandeImage} lireSolde={lireSoldeJetons} conversationId={conversationId} onFermer={…} stockage={window.localStorage} />`
  (`travail` = la ligne `studio_jobs` de l'aperçu, type `TravailStudio` ; condition : `peutCommanderImage(travail)`).
- Texte du chat : `copilot-chat/agent/studio.ts` dit encore « Aucun jeton débité pour ce rendu » — exact pour les
  aperçus ; pour la version 4K, renvoyer vers la carte (ou appeler `etablirDevis`, voir IMAGES-1 § 8.2).

---

## 5. Le jour du lancement (PowerShell, depuis `C:\Users\maigr\Dev\mimmoza-front-v2`)

Pré-requis : étapes a à c d'IMAGES-1 (migration `20261203120000`, secret `RENDU_DEVIS_SECRET`, déploiement de
`commande-image-v1`).

**a. Remboursement planifié** (après IMAGES-1, préproduction d'abord) :
```powershell
Get-Content -Raw supabase\migrations\20261203130000_images2_balayage_commandes_orphelines.sql | Set-Clipboard
```
Coller dans l'éditeur SQL de Supabase, Run. Vérifier : `select jobname, schedule from cron.job where jobname = 'rendu-commandes-orphelines';`
(si pg_cron n'est pas activé : Database → Extensions → pg_cron, puis rejouer la migration). Retour arrière :
```powershell
Get-Content -Raw supabase\migrations\20261203130000_images2_balayage_commandes_orphelines_rollback.sql | Set-Clipboard
```

**b. Site** : redéployer le front et `commande-image-v1` (contient `preparerDepotsSupabase`) :
```powershell
npx supabase functions deploy commande-image-v1 --project-ref fwvrqngbafqdaekbdfnm
```

**c. Machine louée (DÉPENSE, plus tard)** — dans l'ordre : (1) écrire le compilateur de la maquette (§ 6) ;
(2) construire l'image depuis `C:\Users\maigr\Dev\mimmozia-studio` (branche `images-2` fusionnée) avec
`cloud-render-worker\scripts\build-and-push.ps1` ; (3) endpoint RunPod avec `MIMMOZIA_COMPILATEUR=<commande>` (et
NON `MIMMOZIA_ALLOW_SCRIPT_MODE=1`, inutile pour ce contrat) ; (4) secrets IMAGES-1 § 7.d (`RUNPOD_API_KEY`,
`RUNPOD_ENDPOINT_ID`, `RENDU_EXECUTEUR=runpod`).

Tests (Windows) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -5 images-2
git worktree add ..\mimmoza-front-v2-images2 images-2
cd ..\mimmoza-front-v2-images2
New-Item -ItemType Junction -Path node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/lib/studio/commandeImageParcours.test.ts src/spaces/copilot/studio3d/images2CommandeImage.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/runpodCommande.test.ts supabase/functions/_shared/rendu/tests/depotSupabase.test.ts supabase/functions/_shared/rendu/tests/commande.test.ts
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 images-2
```
(Les tests Python du worker utilisent un faux Blender POSIX : ils tournent sous Linux / dans le conteneur, pas sous Windows.)

---

## 6. Ce qui reste

1. **Compilateur de la maquette pour la machine louée** (bloquant pour une vraie image RunPod) : commande
   `MIMMOZIA_COMPILATEUR` lisant `{ contrat: "mimmoza-compilation-vue-v1", fiche, vue, ambiance, largeur, hauteur,
   sortie }` et écrivant `{ ok: true, script }` (script Blender qui imprime `MIMMOZIA_RENDER_OK <chemin>` et
   `MIMMOZIA_OK …`) ou `{ ok: false, raison }`. À dériver de `src/server/archvizCompile.ts` (fiche
   `mimmoza-projet-v2` → projet + spécification ArchViz → Python), empaqueté en Node dans l'image. Sans lui : chaque
   commande RunPod finit « aucune image » et est remboursée (jamais d'image de substitution).
2. URL signées de téléversement valables **2 h** (Supabase) : une commande de 5–6 vues 4K à ~30 min/vue dépasserait ;
   les dernières vues seraient refusées au dépôt (non débitées). Options : une commande RunPod par vue, ou des URL
   demandées au fil de l'eau.
3. Défauts UX du document du Projet (non lu ici) ; retouche BFL encadrée ; mesure des durées 4K réelles.
4. Branchement dans le chat (§ 4).
5. Tâche planifiée : elle ne traite que les commandes jamais transmises ; une commande « soumise » que personne ne
   suit reste à régler au prochain suivi (le règlement dépend de l'état de l'exécutant, lu par la fonction Edge).

---

## Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (site React/Vite + Supabase Edge Functions Deno ; Studio = mimmozia-studio, worker Blender
RunPod en Python dans cloud-render-worker/). Lot IMAGES-2 du 03/12/2026. Branches : site `images-2` (partie de
`images-1` 9173a3de), Studio `images-2` (partie de `mpp-integration-6` 04c7de1). Rien de déployé, migration non
appliquée, aucune dépense.

1. INTERFACE « Commander en 4K » (site) :
   - src/lib/studio/commandeImageParcours.ts (pur) : peutCommanderImage (aperçu d'image terminé avec images),
     vuesProposees (vues réellement produites ∩ VUES_DISPONIBLES), ambianceDeDepart, phraseSolde, devisPerime,
     bilanCommande (débité / rendu), mémoire de la commande par aperçu (localStorage injecté).
   - src/spaces/copilot/studio3d/CarteCommandeImage.tsx : choix des vues + ambiance → devis serveur (jetons, € HT,
     solde, solde après réservation, règles, légende, expiration) → case d'accord + « Confirmer et réserver N
     jetons » → suivi 10 s + annulation en 2 temps → images légendées « Rendu du projet — non contractuel »,
     nature, jetons débités / rendus. Client et solde injectés.
   - HistoriqueRendus.tsx : prop optionnelle onCommanderImage → bouton « Commander en 4K ».
   - FilmVisitePanel.tsx : état commandeSource, carte branchée (commandeImage, lireSoldeJetons), bouton aussi dans
     la visionneuse. FilmVisitePanel.css : classes .mzia-commande*.
   - src/lib/studio/commandeImage.ts : lireSoldeJetons() (credit_accounts.current_credits ; null si illisible).
   - commandeImageLogique.ts : EtatCommande.jetonsReserves / soldeRestant ; type ClientCommandeImage.
   NON MODIFIÉS : CopilotMessage.tsx, supabase/functions/copilot-chat/ (branchement décrit au journal § 4).

2. REMBOURSEMENT PLANIFIÉ :
   - supabase/migrations/20261203130000_images2_balayage_commandes_orphelines.sql (+ _rollback.sql) :
     public.rendu_commandes_balayer_orphelines(interval default 10 min, int default 200) — reservee + sans ref +
     non réglée + plus vieille que le délai (plancher 5 min) → rendu_commande_regler(...,'echec',0,...) ; skip locked ;
     service_role seulement ; pg_cron 'rendu-commandes-orphelines' '*/5 * * * *' si l'extension existe.
   - depotSupabase.marquerSoumise lève si rendu_commande_soumise renvoie false (commande remboursée entre-temps)
     → confirmerCommande arrête le travail.
   - Tests SQL : supabase/tests/rendu_commandes_balayage_lancer.sh (PostgreSQL jetable ; AVEC_PG_CRON=1 si pg_cron).

3. MACHINE LOUÉE, contrat mimmoza-rendu-commande-v1 :
   - Site : ExecuteurRunPod(config, fetch, preparerDepots?) envoie { contrat, commande_id, source_travail_id,
     user_id, options, fiche, depots:[{vue, chemin:"<user>/<commande>/image-<vue>.jpg", url signée de
     téléversement}] } ; preparerDepotsSupabase(serveur) = storage.from('studio-rendus').createSignedUploadUrl.
     Branché dans commande-image-v1/index.ts.
   - Studio : cloud-render-worker/commande_rendu.py (aiguillé dans handler.py) : par vue, compilateur
     MIMMOZIA_COMPILATEUR (stdin/stdout JSON) → Blender premium_4k → refus si textures absentes / dégradé /
     erreur → légende Pillow → JPEG → PUT sur l'URL signée (hôtes MIMMOZIA_DEPOT_HOTES) → réponse { ok, images:
     [{vue, chemin, octets}], vues_non_produites, raisons, duree_s }. Dockerfile (+fonts-dejavu-core, COPY),
     requirements (Pillow==11.3.0), README.
   - MANQUE : le compilateur de la maquette (fiche → script Blender ArchViz, à dériver de
     src/server/archvizCompile.ts). Sans lui : aucune image, remboursement.

TESTS :
  node --import ./scripts/crochets-tests.mjs --test src/lib/studio/commandeImageParcours.test.ts src/spaces/copilot/studio3d/images2CommandeImage.test.ts
  node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/runpodCommande.test.ts supabase/functions/_shared/rendu/tests/depotSupabase.test.ts
  bash supabase/tests/rendu_commandes_balayage_lancer.sh        (PostgreSQL local jetable)
  cd cloud-render-worker && python3 -m pytest tests/test_commande_rendu.py   (Studio, Linux)
Résultats du 03/12 : 5/5, 4/4, 3/3, 1/1, SQL OK (avec et sans pg_cron), pytest 12/12 ; tsc 0 erreur.

ACTIVER : migration 20261203130000 après celle d'IMAGES-1 (éditeur SQL), redéployer commande-image-v1 et le front.
RunPod : seulement après le compilateur, l'image construite et l'endpoint (MIMMOZIA_COMPILATEUR posé).
RESTE : compilateur ; URL de dépôt 2 h vs commandes longues ; défauts UX ; retouche BFL ; durées 4K ; branchement chat.
```
