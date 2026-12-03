# INTEGRATION-8 — journal (03/12/2026)

Branches préparées pendant la mise en production n° 7 (qui n'est PAS touchée : `mpp-integration-7` et `main` inchangées).

- **Site** `mpp-integration-8` = `mpp-integration-7` (73300112) + `images-3` (6c505390, contient `images-2` a85b79d8).
  Travail dans la VM (clone `$HOME/work/front-integ8`), branche renvoyée dans `C:\Users\maigr\Dev\mimmoza-front-v2`
  par `git fetch`.
- **Studio** `mpp-integration-8` = **8cf2e7e**, fusion à TROIS parents : `mpp-integration-6` (04c7de1) +
  `lecture-plans-5` (6333aa2) + `images-3` (34c7f64, contient `images-2` 48fcc36). Commit fait par plomberie git
  (index temporaire hors du montage, `read-tree -m` / `write-tree` / `commit-tree` / `update-ref`) : aucun checkout,
  aucun fichier du montage extrait ou modifié.

Rien n'a été poussé, déployé, migré ; aucun secret posé ; aucun appel réel (Supabase, RunPod, BFL, Anthropic) ; aucune
dépense. `supabase/functions/copilot-chat/` et `CopilotMessage.tsx` NON modifiés. Aucun test existant modifié.
Journaux lus en entier : IMAGES-2, IMAGES-3 (site), LECTURE-PLANS-5 (Studio), INTEGRATION-7, PLAN-MISE-EN-PRODUCTION-7.
Non lus : les documents du Projet claude.ai (pas d'accès depuis cette session).

## 1. Commits

Site (`mpp-integration-8`) :

| Commit | Contenu |
|---|---|
| 8db6e93d | fusion `images-3` (contient `images-2`) — aucun conflit ; `supabase/config.toml` fusionné automatiquement (`commande-image-depot-v1`, `verify_jwt = false`) |
| 9e15292b | retour arrière IMAGES-2 sorti de `supabase/migrations/` (§ 3) |
| e7437ed1 | correctif produit « Commander en 4K » : capacités de l'exécutant actif + phrase sur le cadrage (§ 4) |
| c171c6ef | copies Studio → site resynchronisées sur le Studio 8cf2e7e (paquet importPlans de LECTURE-PLANS-5) (§ 2) |
| ba10a683 | remarques ESLint d'INTEGRATION-7 : `@ts-ignore` → `@ts-expect-error` (§ 4 bis) |
| (ce commit) | ce journal + `PLAN-MISE-EN-PRODUCTION-8.md` |

Studio (`mpp-integration-8`) : **8cf2e7e** (parents 04c7de1, 6333aa2, 34c7f64).

## 2. Studio : fusion à trois parents, paquet importPlans

- Base commune de `lecture-plans-5` et `images-3` : 04c7de1. Fichiers modifiés DISJOINTS (LP-5 : `src/core/importPlans`,
  `src/core/lecturePlan`, `tests/importPlans`, `paquets/importPlans`, journal ; IMAGES-2/3 : `cloud-render-worker/**`,
  `.dockerignore`, `tests/cloudRenderCompilateur.test.ts`, `tsconfig.app.json`). `git ls-files -u` vide ; la liste des
  fichiers changés de l'arbre fusionné (c8082cc) est exactement l'union des deux listes (contrôlé par `diff`).
- **Paquet `paquets/importPlans/importPlans.mjs`** : régénéré depuis l'arbre FUSIONNÉ (copie `git archive` dans la VM,
  `node scripts/paquet-import-plans.mjs`) : 2 950 995 octets ; une fois les commentaires de chemin des `node_modules`
  ramenés à `../mimmozia-studio/node_modules/` (la copie de la VM n'est pas voisine du dépôt, même remarque que LP-5),
  **identique à l'octet** au paquet versionné de `lecture-plans-5` : sha256
  **`ea079d42a156270b049a19b43dda7e002fc39c243ef10b9e905468216d34fe95`**. `LICENCES-TIERS.txt` identique. La fusion ne
  change donc pas le paquet : aucun commit de régénération.
- Copies vers le site : `node scripts/synchroniser-copies-site.mjs <site>` lancé depuis la copie du Studio 8cf2e7e
  (dépôt git minimal pointant sur les objets du Studio, pour que `commitStudio` soit 8cf2e7e) : 1 fichier écrit
  (`supabase/functions/_shared/importPlans/importPlans.mjs`), `EMPREINTES.json` mis à jour ; puis `--verifier` :
  **41 fichiers suivis (20 entrées), 0 écart, code 0**.

`docs/copies-studio/EMPREINTES.json` — AVANT
```json
  "commitStudio": "04c7de1dc8593bfc0b85faf9c409f3a3220cf445",
      "sha256Source": "6d01ec9a88fc85c3e5177c70de7d4623048fac36de0337f4522acf0430d58009",
      "sha256Cible": "6d01ec9a88fc85c3e5177c70de7d4623048fac36de0337f4522acf0430d58009",
      "octets": 2947746
```
APRÈS
```json
  "commitStudio": "8cf2e7edadb4e8f5803f8012bd5bc2b8858d39f5",
      "sha256Source": "ea079d42a156270b049a19b43dda7e002fc39c243ef10b9e905468216d34fe95",
      "sha256Cible": "ea079d42a156270b049a19b43dda7e002fc39c243ef10b9e905468216d34fe95",
      "octets": 2950995
```

Effet côté site : le paquet est lu par `import-plans-v1` (Edge) ET par le Worker du navigateur
(`src/spaces/copilot/plans-navigateur/lecturePlan.worker.ts`). `copilot-chat` ne l'importe que dans un test
(`outil-analyser-plan.test.ts`, 6/6) : **copilot-chat n'est pas à redéployer**.

## 3. Correction de fusion : retour arrière IMAGES-2 hors de `supabase/migrations`

`images-2` rangeait `20261203130000_images2_balayage_commandes_orphelines_rollback.sql` dans `supabase/migrations/`, où
`supabase db push` l'aurait APPLIQUÉ juste après la migration (même défaut que celui corrigé par INTEGRATION-7 § 4 pour
IMAGES-1). Déplacé (`git mv`) dans `supabase/migrations_rollback/` ; chemin suivi dans le lanceur SQL.

`supabase/tests/rendu_commandes_balayage_lancer.sh` — AVANT
```bash
M2R="$R/migrations/20261203130000_images2_balayage_commandes_orphelines_rollback.sql"
```
APRÈS
```bash
M2R="$R/migrations_rollback/20261203130000_images2_balayage_commandes_orphelines_rollback.sql"
```
Le lanceur SQL n'a PAS été relancé (pas de `psql` dans la VM) : seulement `bash -n` (syntaxe) et la présence de chacun
des 9 fichiers qu'il lit, contrôlés.

## 4. Correctif produit : « Commander en 4K » ne propose que ce que l'exécutant actif sait produire

Constat (IMAGES-3 § 7.2-7.3) : l'exécutant n'est connu que du serveur (`RENDU_EXECUTEUR` + configuration RunPod,
`choisirExecuteur`). La carte proposait toutes les vues de l'aperçu et les trois ambiances ; la machine louée refuse
tout sauf face / trois-quarts gauche / trois-quarts droite et jour / crépuscule (vue non produite = non débitée, mais
attente pour rien).

Choix :
- **Serveur** (`commande-image-v1`) : il RENVOIE les capacités, il ne refuse rien de plus. Raison : refuser au devis une
  vue « aérienne » sur RunPod aurait cassé le test EXISTANT `commande.test.ts` (« RunPod SIMULÉ : … », devis
  `['face','aerienne']`), interdit de modification ; le worker refuse de toute façon (non débité).
  - nouvelle action `{ action: 'capacites' }` → `{ ok: true, etape: 'capacites', capacites: null | { vues, ambiances } }` ;
  - réponse du devis : clé `capacites` ajoutée **seulement** quand l'exécutant a des restrictions (RunPod) ; la réponse
    du PC d'Albé est **identique à avant** (testé) ;
  - le nom de l'exécutant n'est jamais renvoyé au navigateur (testé) ; RunPod demandé mais non configuré → repli PC →
    `capacites: null`.
- **Site** : la carte demande les capacités à l'ouverture (et les relit dans la réponse au devis) ; `null` (PC d'Albé,
  ancienne fonction qui répond `action_inconnue`, panne) = comportement d'avant. Avec des capacités : vues et ambiances
  filtrées, sélection ramenée (un devis devenu différent est périmé : « Mettre à jour le devis »), phrase qui dit ce qui
  est écarté, « Aucune vue de cet aperçu n'est produite en 4K aujourd'hui » si rien ne reste.
- **Phrase honnête** toujours affichée sous l'en-tête : « L’image 4K est un rendu de commercialisation du projet,
  calculé à nouveau : son cadrage et sa lumière peuvent différer de ceux de l’aperçu. »
- `copilot-chat` (outil `commander_image`, interrupteur éteint) NON modifié : il ne lit pas les capacités (§ 8).

Blocs AVANT → APRÈS :

`supabase/functions/_shared/rendu/executeurs.ts`
AVANT
```ts
import type { NomExecuteur } from './commandeImage.ts';
…
  return { executeur: executeurs.pc_albe, note: null };
}
```
APRÈS
```ts
import type { AmbianceImage, NomExecuteur } from './commandeImage.ts';
…
  return { executeur: executeurs.pc_albe, note: null };
}

export interface CapacitesExecuteur { vues: readonly string[]; ambiances: readonly AmbianceImage[] }
export const CAPACITES_RUNPOD: CapacitesExecuteur = {
  vues: ['face', 'trois_quarts_gauche', 'trois_quarts_droite'],
  ambiances: ['jour', 'crepuscule'],
};
export function capacitesExecuteur(nom: NomExecuteur): CapacitesExecuteur | null {
  return nom === 'runpod' ? CAPACITES_RUNPOD : null;
}
```
(miroir de `VUES_COMPILABLES` et `AMBIANCE_BLENDER` du compilateur Studio, `cloud-render-worker/compilateur/compilationVue.ts`.)

`supabase/functions/_shared/rendu/commande.ts`
AVANT
```ts
import { choisirExecuteur, type EtatExecution, type ExecuteurRendu } from './executeurs.ts';
…
      texte: texteDevis(devis), note,
    },
  };
}
```
APRÈS
```ts
import { capacitesExecuteur, choisirExecuteur, type EtatExecution, type ExecuteurRendu } from './executeurs.ts';
…
      texte: texteDevis(devis), note,
      // INTEGRATION-8 : ce que l'exécutant de ce devis sait produire (absent : aucune restriction, PC d'Albé).
      ...capacitesDuDevis(executeur.nom),
    },
  };
}

const capacitesDuDevis = (nom: ExecuteurRendu['nom']): Obj => {
  const c = capacitesExecuteur(nom);
  return c ? { capacites: { vues: [...c.vues], ambiances: [...c.ambiances] } } : {};
};

export function lireCapacites(d: DependancesCommande): Reponse {
  const { executeur } = choisirExecuteur(d.executeurSouhaite, d.executeurs);
  const c = capacitesDuDevis(executeur.nom);
  return { statutHttp: 200, corps: { ok: true, etape: 'capacites', capacites: c['capacites'] ?? null } };
}
```

`supabase/functions/commande-image-v1/handler.ts`
AVANT
```ts
import { annulerCommande, confirmerCommande, etablirDevis, suivreCommande, type DependancesCommande, type Reponse } from '../_shared/rendu/commande.ts';
…
    case 'annuler':
      return repondre(await annulerCommande(userId, corps['commande_id'], d));
```
APRÈS
```ts
import { annulerCommande, confirmerCommande, etablirDevis, lireCapacites, suivreCommande, type DependancesCommande, type Reponse } from '../_shared/rendu/commande.ts';
…
    case 'annuler':
      return repondre(await annulerCommande(userId, corps['commande_id'], d));
    case 'capacites':
      return repondre(lireCapacites(d));
```
(+ ligne d'en-tête documentant `POST { action: 'capacites' }`.)

`src/lib/studio/commandeImageLogique.ts`
AVANT
```ts
export interface DevisAffiche {
  …
  note: string | null;
}
…
        ambiance: d['ambiance'] as Ambiance, expireLe: String(d['expire_le']), texte: String(c['texte']), note: (c['note'] as string | null) ?? null,
      } };
    },
```
APRÈS
```ts
export interface CapacitesCommande { vues: string[]; ambiances: Ambiance[] }
export function lireCapacites(c: unknown): CapacitesCommande | null { … }   // forme inattendue → null
export interface DevisAffiche {
  …
  note: string | null;
  capacites?: CapacitesCommande | null;
}
…
        ambiance: …, note: (c['note'] as string | null) ?? null,
        ...(c['capacites'] !== undefined ? { capacites: lireCapacites(c['capacites']) } : {}),
      } };
    },
    async capacites(): Promise<CapacitesCommande | null> {
      const c = await appeler(invoke, { action: 'capacites' });
      return c['ok'] === true ? lireCapacites(c['capacites']) : null;
    },
```

`src/lib/studio/commandeImageParcours.ts`
AVANT
```ts
export function vuesProposees(t: TravailStudio): VueCatalogue[] { … filtre VUES_DISPONIBLES … }
export function ambianceDeDepart(t: TravailStudio): Ambiance { … sinon 'jour' }
```
APRÈS
```ts
function vuesDeLApercu(t: TravailStudio): VueCatalogue[] { … (ancien corps) … }
export function vuesProposees(t: TravailStudio, capacites: CapacitesCommande | null = null): VueCatalogue[]
export function ambiancesProposees(capacites: CapacitesCommande | null = null): Ambiance[]
export function ambianceDeDepart(t: TravailStudio, capacites: CapacitesCommande | null = null): Ambiance
export function noteCapacites(t: TravailStudio, capacites: CapacitesCommande | null): string | null
export const PHRASE_RENDU_COMMERCIALISATION = 'L’image 4K est un rendu de commercialisation du projet, calculé à nouveau : son cadrage et sa lumière peuvent différer de ceux de l’aperçu.';
```
(paramètres par défaut `null` : tous les appels d'avant gardent leur résultat ; `commandeImageParcours.test.ts` 5/5 inchangé.)

`src/spaces/copilot/studio3d/CarteCommandeImage.tsx`
AVANT
```tsx
  const proposees = vuesProposees(source);
  …
  const [ambiance, setAmbiance] = useState<Ambiance>(() => initial?.devis?.ambiance ?? ambianceDeDepart(source));
  …
    if (r.ok) setDevis(r.valeur);
    else { setDevis(null); setErreur(r.message); }
  …
    </div>

    {/* ── 1-3. Choix, devis, confirmation (avant toute commande) ── */}
  …
        <div>{AMBIANCES_COMMANDE.map((a) => …
  …
      {!vues.length && <small>Cochez au moins une vue.</small>}
```
APRÈS
```tsx
  const [capacites, setCapacites] = useState<CapacitesCommande | null>(initial?.capacites ?? initial?.devis?.capacites ?? null);
  const proposees = vuesProposees(source, capacites);
  …
  const [ambiance, setAmbiance] = useState<Ambiance>(() => initial?.devis?.ambiance ?? ambianceDeDepart(source, capacites));
  …
  const appliquerCapacites = useCallback((c) => { setCapacites(c); if (!c) return; setVues(filtre) ; setAmbiance(…) }, [source]);
  useEffect(() => { … void client.capacites().then(appliquerCapacites) … }, […]);   // à l'ouverture
  …
    if (r.ok) {
      setDevis(r.valeur);
      if (r.valeur.capacites !== undefined) appliquerCapacites(r.valeur.capacites ?? null);
    } else { setDevis(null); setErreur(r.message); }
  …
    </div>
    <p className="mzia-commande__note">{PHRASE_RENDU_COMMERCIALISATION}</p>
  …
        {!proposees.length && <small>Aucune vue de cet aperçu n’est produite en 4K aujourd’hui.</small>}
        {noteCapacites(source, capacites) && <small>{noteCapacites(source, capacites)}</small>}
  …
        <div>{ambiancesProposees(capacites).map((a) => …
  …
      {!vues.length && proposees.length > 0 && <small>Cochez au moins une vue.</small>}
```

Nouveaux tests (AVANT : absents) : `supabase/functions/commande-image-v1/tests/integration8-capacites.test.ts` (3),
`src/spaces/copilot/studio3d/integration8CapacitesCommande.test.ts` (5).

## 4 bis. Remarques ESLint d'INTEGRATION-7 (demande du coordinateur)

`src/spaces/copilot/plans-navigateur/lecturePlan.worker.ts` — AVANT
```ts
// @ts-ignore -- paquet ESM généré par le Studio, sans déclarations de types
…
// @ts-ignore -- module du moteur pdf.js (sans déclarations de types)
```
APRÈS
```ts
// @ts-expect-error -- paquet ESM généré par le Studio, sans déclarations de types
…
// @ts-expect-error -- module du moteur pdf.js (sans déclarations de types)
```
`src/spaces/copilot/pieces-jointes/televersement.ts` (ligne 85) — AVANT
```ts
      // @ts-ignore - import worker Vite (?worker), comme FoncierPluPage
```
APRÈS
```ts
      // Import worker Vite (?worker), typé par vite/client (aucune directive nécessaire), comme FoncierPluPage
```
Pourquoi pas `@ts-expect-error` ici : essayé, tsc répond « TS2578 Unused '@ts-expect-error' directive » — l'import
`…?worker` est déclaré par `vite/client`, il n'y a aucune erreur à attendre ; la directive est donc retirée. tsc (options
de `tsconfig.app.json` + types `node`) sur les deux fichiers : **0 erreur** ; tests `plans-navigateur` (capaciteAppareil
7/7, lecturePlanNavigateur 6/6) et `pieces-jointes` (8/8, 4/4) verts.

**NON fait : `_ok` inutilisé dans `supabase/functions/copilot-chat/agent/commande-image.ts:152`.** La modification (une
ligne, `const { ok: _ok, ...reste } = a.j;` → copie de `a.j` puis `delete reste['ok']`, même comportement) a été REFUSÉE
par le contrôle de permissions de la session (dossier `copilot-chat/` réservé à un autre agent). À faire par l'agent du
chat ou par Albé.

ESLint (VM, 139 s) sur les 8 fichiers touchés par cette intégration (`lecturePlan.worker.ts`, `televersement.ts`,
`CarteCommandeImage.tsx`, `commandeImageParcours.ts`, `commandeImageLogique.ts`, `rendu/commande.ts`,
`rendu/executeurs.ts`, `commande-image-v1/handler.ts`) : **1 erreur, préexistante d'IMAGES-2** —
`CarteCommandeImage.tsx:98 react-hooks/set-state-in-effect` (`setOccupe('suivre')` dans l'effet de réouverture,
code d'IMAGES-2 inchangé). Non corrigée (changement de comportement du composant à décider) ; signalée au plan n° 8.

## 5. Tests (VM Linux, Node 22 ; une commande coupée n'est JAMAIS comptée)

| Suite | Résultat |
|---|---|
| Serveur : **216 fichiers** `supabase/functions/**/*.test.ts`, un processus par fichier (`deno-node.mjs`) | **1 561 réussis, 16 échecs** = exactement les 16 d'environnement connus (PGlite : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; unpdf : extractionPdf ; interior-architect-v1/tests ×4 ; agent-action-envoyer-v1). **Aucun nouvel échec, aucun fichier coupé.** |
| goldens SANS régénération (`MAJ_GOLDEN` absent de l'environnement ; aucun fichier golden modifié après la suite) | registre-golden 17/17, urbanisme-golden 11/11, mission-carte-golden 11/11 |
| images / rendu | rendu/commande 12/12, runpodCommande 3/3, depotSupabase 1/1, renouvellementDepot 7/7, commande-image-v1/handler 2/2, commande-image-depot-v1/handler 2/2, **integration8-capacites 3/3 (nouveau)** ; chat : commande-image 7/7, commande-image-allume 1/1 |
| plans (nouveau paquet LP-5) | import-plans 3/3, import-plans-moteur 4/4, import-plans-corrections 3/3, **lecture-navigateur 7/7** (égalité serveur / navigateur avec le paquet ea079d42), integration7-corrections-navigateur 2/2, outil-analyser-plan 6/6 ; securite-p0-bilan 7/7 |
| Front : **211 fichiers** (`src/**/*.test.ts` hors vitest + `middleware.test.ts`, esbuild Linux par `ESBUILD_MODULE`) | **1 518 réussis, 0 échec**, 7 `skip` préexistants. `rapportExport` (10/10) et `chiffrageBilanChat` (3/3) coupés à 100 s dans les lots, relancés SEULS (54 s et 45 s) : verts. Dont securiteP0 7/7, copiesStudio 3/3, images2CommandeImage 4/4, commandeImageParcours 5/5, commandeImageLogique 2/2, **integration8CapacitesCommande 5/5 (nouveau)** |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | **0 erreur** |
| tsc serveur ciblé (même options, configuration temporaire hors dépôt) : `commande-image-v1/index.ts`, `commande-image-depot-v1/index.ts`, `integration8-capacites`, handler ×2, `commande`, `runpodCommande`, `depotSupabase`, `renouvellementDepot` | **0 erreur** |
| tsc front ciblé (`tsconfig.app.json` + types `node`, configuration temporaire non commitée) : `CarteCommandeImage.tsx`, `FilmVisitePanel.tsx`, `HistoriqueRendus.tsx`, `commandeImageParcours.ts`, `commandeImageLogique.ts`, `commandeImage.ts` + 4 tests | **0 erreur** |
| SQL IMAGES-1 / IMAGES-2 (`rendu_commandes*_lancer.sh`) | NON relancés (pas de `psql` dans la VM) ; syntaxe du lanceur et présence des fichiers contrôlées |
| ESLint | 8 fichiers touchés : 1 erreur préexistante d'IMAGES-2 (§ 4 bis) ; ESLint complet NON exécuté |
| tsc front complet | NON exécuté (au-delà du budget de la VM) : plan n° 8, étape 0 |

Studio (copie `git archive` de 8cf2e7e dans la VM, `node_modules` = lien vers celui du dépôt Windows ; vitest du dépôt) :

| Suite | Résultat |
|---|---|
| `tests/importPlans/` : lecturePlans5 9, lecturePlans4 7, importPlansLecteur 10, importPlansReconnaissance 5, relecturePlans2 8 | **39/39** |
| `tests/importPlans/` : lecturePlans2 14, lecturePlans3 7, importPlansAllerRetour 8 | **29/29** |
| `tests/lecturePlan/` : lecturePlanD7a 29 ; lecturePlanOcr | **29/29**, 1 fichier `skip` (OCR) |
| `cloudRenderCompilateur` 15, `cloudRenderWorker` 75, `cloudRenderPresets` 11 | **101/101** |
| `cloudRenderSecrets` | 2 échecs (« src/ n’importe jamais les fournisseurs de rendu du serveur » : `src/ui/store.ts` importe `../server/racinesModele` ; « imports serveur tolérés »). **Préexistants** : `src/ui/store.ts`, `src/server/` et le test sont IDENTIQUES dans 04c7de1 et 8cf2e7e (`git diff --stat` vide) ; non relancé sur 04c7de1 lui-même. Hors du périmètre de cette intégration. |
| pytest `cloud-render-worker/tests` (`-k "not Reel and not reel"`, pytest posé hors dépôt, `--basetemp` hors `$HOME/tmp`) | **210 réussis, 2 échecs préexistants** (`TestAssetsAbsents::test_le_mode_script_previent_et_se_declare_degrade`, `TestAssetsInatteignables::test_le_message_distingue_les_deux_causes` : `'--spec' is not in list`, IMAGES-3 § 1.5) |
| pytest `tests/test_images3.py` avec le VRAI compilateur (6 tests, en 3 appels) | **6/6** (refus motivés + bibliothèque incomplète 3/3 en 65 s ; texture absente + crépuscule 2/2 en 102 s ; déterminisme 1/1 en 121 s) |
| `paquet-import-plans.mjs` sur l'arbre fusionné | identique à l'octet (après normalisation des commentaires de chemin), sha256 ea079d42… (§ 2) |
| `synchroniser-copies-site.mjs <site> --verifier` | 0 écart, code 0 |

## 6. Tailles de déploiement (`node scripts/taille-fonction.mjs <nom>`)

| Fonction | Mesure | État |
|---|---|---|
| import-plans-v1 | 14 fichiers, **3 189 462 o (3,189 Mo)** (n° 7 : 3,186 Mo) | modifiée (paquet LP-5) : à redéployer |
| commande-image-v1 | 10 fichiers, **188 632 o (0,189 Mo)** (n° 7 : 0,174 Mo) | modifiée (IMAGES-2/3 + capacités) : à redéployer |
| commande-image-depot-v1 | 10 fichiers, **184 447 o (0,184 Mo)** | NOUVELLE (`verify_jwt = false`) |
| copilot-chat | non mesurée | aucun fichier qu'elle importe n'a changé (`git diff mpp-integration-7` vide sur `copilot-chat/` ; ni `_shared/rendu` ni le paquet importés hors tests) : pas de redéploiement |

## 7. Ordre de mise en service (détail : `PLAN-MISE-EN-PRODUCTION-8.md`)

Après le plan n° 7 (appliqué : site `main` = a80acb32) : migration IMAGES-2 (éditeur SQL, pg_cron vérifié) → `commande-image-depot-v1` →
`commande-image-v1` → `import-plans-v1` → site `main` → Studio `main` en avance rapide. RunPod NON allumé (décision
d'Albé en attente : 4K faites sur son PC au lancement) ; avec `RENDU_EXECUTEUR` absent, la carte se comporte comme avant
(toutes vues de l'aperçu, trois ambiances) plus la phrase sur le cadrage.

## 8. Reste

- Outil du chat `commander_image` (copilot-chat, éteint) : ne lit pas les capacités ; le jour où RunPod est allumé, il
  pourra encore proposer une vue aérienne (refusée par le worker, non débitée). À faire par l'agent du chat : lire
  `capacites` dans la réponse du devis (même forme que la carte).
- Refus serveur au devis des vues hors capacités : non fait (test existant `commande.test.ts` à faire évoluer d'abord,
  décision d'Albé).
- SQL des lanceurs IMAGES-1 / IMAGES-2 à relancer sur une machine avec PostgreSQL ; ESLint et tsc complet sous Windows.
- `cloudRenderSecrets` (2 échecs préexistants du Studio) et test `--spec` du worker (IMAGES-3 § 1.5) : corrections de
  TESTS à valider par Albé.
- Hérité d'IMAGES-3 : rendu Blender réel jamais fait, image Docker non construite, défauts UX du document du Projet,
  branchement de la carte dans le chat (`CopilotMessage.tsx`, autre agent).
- VM : clones `$HOME/work/front-integ8`, `$HOME/work/studio-integ8` et `$HOME/work/integ8` (scripts, résultats, pytest)
  supprimés à la fin de la mission.

## Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (site React/Vite + Edge Supabase Deno, dépôt mimmoza-front-v2 ; Studio mimmozia-studio). INTÉGRATION 8
(03/12/2026), préparée pendant la mise en production n° 7 ; rien de poussé, déployé ni migré.
SITE mpp-integration-8 = mpp-integration-7 (73300112) + images-3 (6c505390, contient images-2) [8db6e93d]
  + retour arrière IMAGES-2 déplacé dans supabase/migrations_rollback/ [9e15292b]
  + correctif « Commander en 4K » [e7437ed1] + copies Studio resynchronisées [c171c6ef]
  + ESLint d'intégration 7 (@ts-expect-error) [ba10a683] + journal / plan n° 8.
NON FAIT : `_ok` inutilisé dans copilot-chat/agent/commande-image.ts:152 (modification refusée par les permissions).
ESLint : CarteCommandeImage.tsx:98 react-hooks/set-state-in-effect, préexistant d'IMAGES-2.
STUDIO mpp-integration-8 = 8cf2e7e, fusion à 3 parents (04c7de1 + lecture-plans-5 6333aa2 + images-3 34c7f64), fichiers
  disjoints ; paquet importPlans régénéré = celui de LP-5 à l'octet, sha256 ea079d42a156270b049a19b43dda7e002fc39c243ef10b9e905468216d34fe95.
CORRECTIF : commande-image-v1 renvoie les capacités de l'exécutant actif (nouvelle action « capacites » ; clé capacites
  dans le devis seulement si restrictions) ; executeurs.ts : CAPACITES_RUNPOD = { vues: face, trois_quarts_gauche,
  trois_quarts_droite ; ambiances: jour, crepuscule }, capacitesExecuteur('pc_albe') = null (comportement d'avant).
  Site : commandeImageLogique (CapacitesCommande, lireCapacites, client.capacites()), commandeImageParcours
  (vuesProposees/ambianceDeDepart avec capacités, ambiancesProposees, noteCapacites, PHRASE_RENDU_COMMERCIALISATION),
  CarteCommandeImage (capacités demandées à l'ouverture et relues au devis ; phrase « rendu de commercialisation…
  cadrage… peut différer de l'aperçu »). copilot-chat et CopilotMessage.tsx NON touchés.
TESTS — serveur 216 fichiers : 1 561 OK, 16 échecs d'environnement connus ; goldens 17/17, 11/11, 11/11 sans
  régénération ; front 211 fichiers : 1 518 OK, 0 échec ; tsc copilot-chat 0, serveur ciblé 0, front ciblé 0 ;
  nouveaux : integration8-capacites 3/3, integration8CapacitesCommande 5/5. Studio : importPlans 68/68, lecturePlan 29/29,
  cloudRender 101/101 (+ cloudRenderSecrets 2 échecs préexistants, fichiers identiques à 04c7de1) ; pytest worker 210 OK
  + 2 échecs « --spec » préexistants, test_images3 réel 6/6 ; copies --verifier 0 écart.
TAILLES — import-plans-v1 3,189 Mo ; commande-image-v1 0,189 Mo ; commande-image-depot-v1 0,184 Mo (nouvelle).
À FAIRE : PLAN-MISE-EN-PRODUCTION-8.md (après le n° 7) : migration 20261203130000 par l'éditeur SQL (pg_cron vérifié),
  deploy commande-image-depot-v1 --no-verify-jwt, commande-image-v1, import-plans-v1, site main, Studio main en avance
  rapide ; RunPod NON allumé. Jamais db push.
```
