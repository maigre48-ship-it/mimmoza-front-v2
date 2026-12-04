# SITE-CHAINE-2 — Une seule branche site c2 : chaîne des rendus + DPGF, plan de visite validé, migration préparée (journal, 04/12/2026)

Dépôt `mimmoza-front-v2`, branche **`c2-site-chaine-2`** partie de **`c2-site-chaine-1` (`0813c5af`)**, avec
**`c2-bim-chiffrage-3` (`848b4ba7`)** fusionnée (contient BIM-CHIFFRAGE-1 et -2). Les deux partaient de `mpp-integration-5`
(`c1f5803f`). Studio (`mimmozia-studio`, branche `c2-visite-3`) : **lu seulement**. `supabase/functions/copilot-chat/**` :
non touché. Aucun push, aucun déploiement, **migration écrite mais NON appliquée** (aucun outil Supabase appelé),
`supabase/config.toml` non touché, aucun paquet installé dans le dépôt, aucune dépense, aucun test existant modifié.
Travail fait dans un clone `--shared` de la VM (`/tmp/c2-site-chaine2`, supprimé à la fin), branche renvoyée par `git fetch`.

## 0. Décisions prises en l'absence d'Albé (nuit)

1. **Fusion sans conflit** : `git merge --no-ff c2-bim-chiffrage-3` s'est fait automatiquement (les deux lots ne touchent
   aucun fichier commun). Aucun AVANT/APRÈS de résolution n'est donc nécessaire (§ 1).
2. **Le site ne reçoit aujourd'hui le plan de visite validé d'AUCUNE façon** (vérifié, § 2.1) : le Studio le garde dans
   son onglet (`planVisitePourRendu()`) et ne l'envoie ni par le pont d'échange (`commande.compte-rendu`, fichiers), ni par
   une notification. Conformément à la consigne, je livre **seulement le module de validation + l'option**, testés :
   `creerTravail(travail, { planVisite })` sait joindre `options.plan_visite` à une visite 360°, derrière le MÊME
   interrupteur (`CHAINE_RENDUS_OPTIONS_ACTIVES = false`) et avec le MÊME repli (un seul nouvel essai sans aucune clé de
   la chaîne si la base répond 22023). **Aucun appelant du front ne le remplit** (rien à lui donner).
3. **Orthographe du format du plan** : le Studio écrit `mimmozia.plan-visite-valide` (avec « ia »,
   `src/core/visite360/planValideTransport.ts` › `FORMAT_PLAN_VALIDE`), alors que la consigne de nuit écrivait
   `mimmoza.plan-visite-valide`. La base doit accepter ce que le Studio produit : **la migration et le site utilisent
   `mimmozia.plan-visite-valide`**. La séquence du film garde `mimmoza.sequence-film` (orthographe réelle de
   `FORMAT_SEQUENCE`, `src/lib/studio/film/sequenceUnreal.ts`). Les deux sont vérifiés par le test 6.
4. **Règles du plan recopiées à la lettre du Studio** (`lirePlanValide`, `controleVersionPlanValide`) : même lecture,
   mêmes raisons de refus, mêmes textes (comparaison automatique ligne à ligne : identiques). Un plan illisible n'est
   **pas envoyé** (dit : « … La visite calculera ses points de vue elle-même. ») ; un plan d'une **autre version** que les
   plans ou la maquette est **refusé avant création** (la machine de rendu le refuserait avant tout calcul) ; jamais de
   plan joint à un film ou à une image (dit).
5. **Taille du plan : 64 Kio** (65 536 octets du texte jsonb). Un plan du Studio a au plus 60 points (≈ 25 Kio avec les
   libellés les plus longs permis, testé) ; la seule partie non bornée par le Studio est la liste `retires` / `ajouts`.
   Le site compte la taille **comme la base** (`(valeur)::text` : « , » et « : » suivis d'une espace) sur le document
   NETTOYÉ, et refuse avant l'envoi ce que la base refuserait.
6. **Séquence du film** : borne 256 Kio côté base comme demandé ; mesuré sur la fixture réelle VIS-34 : 4,5 Kio (30 s),
   7,6 Kio (60 s), 8,5 Kio (90 et 120 s) — large marge, aucune borne ajoutée côté site.
7. **Migration** : seule `_studio_job_options_valides` est recréée (copie à la lettre de la version VIS-82 + ajouts) ;
   `_studio_soleil_valide` et les autres fonctions appelées ne sont pas recréées (inchangées). Le contrôle des deux
   versions « pd1 » est posé **une fois, pour tous les types**, juste après le contrôle « objet » (un `when … then false`).
   Un **retour arrière** est écrit dans `supabase/migrations_rollback/` (convention du dépôt : jamais dans `migrations/`).
8. **Clés de la chaîne** : `plan_visite` ajoutée à `CLES_CHAINE` (le repli retire donc aussi le plan). Le test existant
   de `sansOptionsChaine` (SITE-CHAINE-1, test 6) reste vrai sans modification.

## 1. Fusion de `c2-bim-chiffrage-3`

Commit de fusion `be8c6bb2` (« SITE-CHAINE-2 : fusion de c2-bim-chiffrage-3 … — sans conflit »). Fichiers apportés
(21, aucun en commun avec SITE-CHAINE-1 / FILM-1) :
- nouveaux : `docs/mon-petit-promoteur/BIM-CHIFFRAGE-{1,2,3}-journal.md`, `src/lib/bim/{dpgf,dpgfCsv,dpgfVersBilan,lectureQuantitatif,saisiesDpgf}.ts`
  et leurs tests (`dpgf`, `dpgfBilan`, `quantitatifChiffrage`, `saisiesDpgf`), `src/spaces/copilot/studio3d/bim/{TableauDpgf.tsx,dpgfPresentation.ts}`
  et tests (`tableauDpgf`, `tableauDpgfQuantitatif`) ;
- modifiés par BIM-CHIFFRAGE (leurs AVANT/APRÈS sont dans leurs journaux) : `src/lib/bim/canalChiffrage.ts`,
  `src/lib/bim/useChiffrageModele.ts`, `src/spaces/copilot/studio3d/bim/Bim.css`, `EcranBimCout.tsx`,
  `supabase/functions/_shared/finance/bilan/programme.ts`.
Conflits : **aucun** → aucun bloc résolu à la main.

## 2. Plan de visite validé (Studio `c2-visite-3`)

### 2.1 Ce qui existe (constat)
| Question | Constat |
|---|---|
| Où vit le plan validé ? | Studio, `src/ui/visite360/planVisiteStudio.ts` › `planVisitePourRendu()` (mémoire de l'onglet du Studio). |
| Qui le lit ? | Machine de rendu, `worker/src/planVisiteValide.ts` › `options.plan_visite` d'un travail `visite360`. |
| Le Studio l'envoie-t-il au site ? | **Non.** Pas de champ dans `ChargeCompteRendu` (pont `mimmoza-commandes-studio`, copie identique des deux côtés), pas de fichier joint au compte rendu, pas de notification ; la commande `montrer-plan-visite` n'est pas au catalogue du pont (VISITE-3 § 0.6). Le journal VISITE-3 (§ 6.1) le dit aussi. |
| Où le site crée-t-il des visites 360° ? | `src/lib/studio/travaux.ts` › `creerTravail`, appelé par `FilmVisitePanel.tsx` (feuille Visite 360°) — sans plan. Chat : `copilot-chat/agent/studio.ts` › `lancerRendu` (réservé, non touché). |

### 2.2 Ce qui est livré
- **Nouveau module pur `src/lib/studio/chaineRendus/planVisiteTravail.ts`** :
  `FORMAT_PLAN_VISITE`, `VERSION_PLAN_VISITE`, `OPTION_PLAN_VISITE = 'plan_visite'`, `POINTS_MAX_PLAN_VISITE = 60`,
  `TAILLE_MAX_PLAN_VISITE = 65536` ; `lirePlanVisitePourTravail(brut)` (lecture sans confiance du Studio + taille) ;
  `controleVersionPlanVisite(plan, versionMaquette, versionPlans)` (règle CHAINE-1, textes du Studio) ;
  `tailleTexteJsonb(v)` ; `planVisitePourTravail({ type, planVisite, versionPlans, versionMaquette })`.
- **Option** : `optionsChaineRendu({ …, planVisite })` et `DemandeChaine.planVisite` → `creerTravail(travail, { planVisite })`
  (`travaux.ts` inchangé : il transmettait déjà `DemandeChaine`). Interrupteur éteint : options strictement inchangées.

### 2.3 Ce qu'il faudrait pour que le plan arrive vraiment (non fait, décision des deux côtés)
1. Studio : à « Lancer la visite avec ce plan » (ou sur la commande `montrer-plan-visite` ajoutée au catalogue du pont),
   joindre au compte rendu un fichier `plan-visite-valide.json` (contenu = `planVisitePourRendu()`), comme le fichier de
   variante (`NOM_FICHIER_VARIANTE`).
2. Site : dans `pontCommandesSite.ts` › `recevoirCompteRendu`, reconnaître ce fichier, le relire par
   `lirePlanVisitePourTravail`, le mémoriser par conversation (comme `noterVersionPlans`) et le ranger dans la trace
   (`copilot_action_runs`) ; `FilmVisitePanel` le passe à `creerTravail(…, { planVisite })` ; le chat le relit dans
   `lancerRendu` (§ 7 de SITE-CHAINE-1 : `optionsChaineRendu({ …, planVisite })`).
Pont = copie identique dans les deux dépôts : **à décider par Albé**, rien n'a été changé au protocole.

## 3. Migration PRÉPARÉE — NON APPLIQUÉE

- `supabase/migrations/20261204120000_c2_options_chaine_rendus.sql` : recrée `public._studio_job_options_valides` à
  partir de `20261128200000_vis82_rendu_soleil_image.sql` (dernière version, vérifié sur TOUTES les branches du dépôt :
  aucune migration plus récente ne recrée cette fonction). Ajouts seulement :
  - tous types : `version_plans`, `version_maquette` — texte `^pd1-[0-9a-f]{12}$` ;
  - film : `sequence_film` — objet, `format = 'mimmoza.sequence-film'`, `version` nombre = 1, ≤ 262 144 octets ;
  - visite360 : `plan_visite` — objet, `format = 'mimmozia.plan-visite-valide'`, `version` nombre = 1, ≤ 65 536 octets ;
  - image : `version_plans`, `version_maquette` seulement (ni séquence ni plan).
  Toutes les autres lignes VIS-82 sont conservées (vérifié par le test 6 : chaque ligne de la fonction VIS-82 est
  présente, 20 lignes ajoutées, aucune retirée).
- `supabase/migrations_rollback/20261204120000_c2_options_chaine_rendus_rollback.sql` : remet la fonction VIS-82 à
  l'identique (test 6).

### Ordre d'activation pour Albé (dans cet ordre, rien avant ton accord)
1. **Appliquer la migration** `20261204120000_c2_options_chaine_rendus.sql` (avec ton accord ; elle ne fait que
   permettre de nouvelles clés, aucun travail existant n'est refusé).
2. **Allumer l'interrupteur** : `src/lib/studio/chaineRendus/optionsChaine.ts`
   AVANT `export const CHAINE_RENDUS_OPTIONS_ACTIVES = false;` → APRÈS `export const CHAINE_RENDUS_OPTIONS_ACTIVES = true;`
   (et adapter les deux assertions `CHAINE_RENDUS_OPTIONS_ACTIVES, false` : test 6 de `siteChaine1.test.ts`, test 5 de
   `siteChaine2.test.ts` — tests de ces lots).
3. **Brancher copilot-chat** (§ 7 de SITE-CHAINE-1), en ajoutant `planVisite` à l'appel `optionsChaineRendu` quand le
   plan sera connu du chat (§ 2.3).
Retour arrière : remettre l'interrupteur à `false` AVANT d'appliquer le fichier de `migrations_rollback/`.

## 4. Fichiers

### 4.1 Nouveaux
| Fichier | Rôle |
|---|---|
| `src/lib/studio/chaineRendus/planVisiteTravail.ts` | Plan de visite validé : lecture sans confiance, version, taille, option du travail (§ 2.2). |
| `src/lib/studio/chaineRendus/siteChaine2.test.ts` | 7 tests `node:test` (§ 5). |
| `supabase/migrations/20261204120000_c2_options_chaine_rendus.sql` | Migration préparée, non appliquée (§ 3). |
| `supabase/migrations_rollback/20261204120000_c2_options_chaine_rendus_rollback.sql` | Retour arrière (fonction VIS-82). |
| `docs/mon-petit-promoteur/SITE-CHAINE-2-journal.md` | Ce journal. |

### 4.2 Existants modifiés (AVANT → APRÈS)

**1. `src/lib/studio/chaineRendus/optionsChaine.ts`** (4 endroits)

a) Imports — AVANT :
```ts
import { verdictVersionRendu, versionLue, type RenduChaine, type VerdictVersionRendu } from './versionRendus.ts';
```
APRÈS :
```ts
import { verdictVersionRendu, versionLue, type RenduChaine, type VerdictVersionRendu } from './versionRendus.ts';
// SITE-CHAINE-2 — plan de visite validé du Studio (« mimmozia.plan-visite-valide » v1), visite 360° seulement.
import { planVisitePourTravail } from './planVisiteTravail.ts';
```
b) Clés — AVANT :
```ts
export const CLES_CHAINE = ['version_plans', 'version_maquette', 'sequence_film'] as const;
```
APRÈS :
```ts
export const CLES_CHAINE = ['version_plans', 'version_maquette', 'sequence_film', 'plan_visite'] as const;
```
c) Entrée — AVANT :
```ts
  /** Fichier de séquence du film (FILM-1), si le chat en a préparé un pour CE film. */
  readonly sequence?: unknown;
}
```
APRÈS :
```ts
  /** Fichier de séquence du film (FILM-1), si le chat en a préparé un pour CE film. */
  readonly sequence?: unknown;
  /** SITE-CHAINE-2 — plan de visite validé dans le Studio (visite 360° seulement), s'il est connu. */
  readonly planVisite?: unknown;
}
```
d) Fin de `optionsChaineRendu` — AVANT :
```ts
    }
  }
  return { ok: true, cles, verdict, notes };
}
```
APRÈS :
```ts
    }
  }
  // SITE-CHAINE-2 : plan de visite validé (visite 360° seulement) ; autre version que les plans / la maquette → refus.
  const pv = planVisitePourTravail({ type: e.type, planVisite: e.planVisite, versionPlans, versionMaquette });
  if (!pv.ok) return { ok: false, verdict, message: pv.message };
  notes.push(...pv.notes);
  if (pv.plan) cles.plan_visite = pv.plan;
  return { ok: true, cles, verdict, notes };
}
```

**2. `src/lib/studio/chaineRendus/travailChaine.ts`** (2 endroits)

a) AVANT :
```ts
  /** Fichier de séquence « mimmoza.sequence-film » (film seulement). */
  readonly sequence?: unknown;
}
```
APRÈS :
```ts
  /** Fichier de séquence « mimmoza.sequence-film » (film seulement). */
  readonly sequence?: unknown;
  /** SITE-CHAINE-2 — plan de visite validé « mimmozia.plan-visite-valide » (visite 360° seulement), s'il est connu. */
  readonly planVisite?: unknown;
}
```
b) AVANT :
```ts
  const c = optionsChaineRendu({ type, versionPlans, versionMaquette: demande.versionMaquette ?? null, sequence: demande.sequence ?? null });
```
APRÈS :
```ts
  const c = optionsChaineRendu({ type, versionPlans, versionMaquette: demande.versionMaquette ?? null, sequence: demande.sequence ?? null, planVisite: demande.planVisite ?? null });
```

**3. `src/lib/studio/chaineRendus/index.ts`** (1 endroit) — AVANT :
```ts
export * from './travailChaine.ts';
```
APRÈS :
```ts
export * from './travailChaine.ts';
export * from './planVisiteTravail.ts';
```

## 5. Tests

VM Linux, Node 22.23.5 ; `node_modules` du dépôt monté relié par lien symbolique dans la copie `/tmp` (non suivi) ;
esbuild 0.28.2 Linux installé HORS dépôt (`ESBUILD_MODULE`).

- `siteChaine2.test.ts` → **7/7** : 1. lecture sans confiance (document nettoyé, 12 refus aux textes du Studio) ;
  2. version du plan (textes du Studio) ; 3. taille comptée comme la base, document trop gros refusé, 60 points longs
  acceptés ; 4. options : visite seulement, refus avant création si autre version, plan sans version accepté et dit,
  illisible jamais envoyé ; 5. création : interrupteur éteint = même objet, allumé = plan joint, repli sans aucune clé,
  refus « autre version », film sans plan ; 6. **migration (texte, sans base)** : plus récente à recréer la fonction,
  « PRÉPARÉE, NON APPLIQUÉE », toutes les lignes VIS-82 gardées, 20 lignes ajoutées, clés par type, formats (pd1,
  séquence, plan), bornes, aucun `CREATE FUNCTION` nu, retour arrière = VIS-82 et rangé hors de `migrations/` ;
  7. textes sans « conforme » ni nom d'outil interne.
- `siteChaine1.test.ts` (non modifié) → 8/8 ; `securiteP0.test.ts` (vérifie aussi qu'aucun retour arrière n'est dans
  `migrations/`) → vert.
- **Suite complète de `npm test` : 208 fichiers** (201 de SITE-CHAINE-1 + 6 de BIM-CHIFFRAGE + 1 de ce lot), lancée par
  lots de 8 fichiers (26 lots) puis les **7 fichiers lents un par un** (`conceptionLogique`, `chiffrageBilanChat`,
  `rapportExport`, `responseExport`, `etudeMarche`, `implantationLimite`, `reculVoie` : 77 tests, tous verts) :
  **1 529 tests, 1 522 réussis, 0 échec, 7 ignorés**.
  - Ignorés : 3 marqués d'avance dans le dépôt (CONVERGENCE massing / parking, « échoue aujourd'hui », questions à Albé),
    2 « jsdom absent » (chemin d'une autre session), 2 « dépôt mimmozia-studio absent à côté » (la copie `/tmp` n'a pas le
    Studio à côté). Essai avec le Studio monté à côté : ces 2 tests comparent avec la copie de travail du Studio, qui est
    aujourd'hui sur la branche `mpp-projectgraph` → ils échouent par écart de branche, pas à cause de ce lot (sous
    Windows, leur résultat dépend de la branche ouverte dans `C:\Users\maigr\Dev\mimmozia-studio`).
  - **Intermittent constaté** (hors de ce lot) : `src/lib/studio/dossierClient/dossierClient.test.ts` › « PDF complet … AUCUN
    fournisseur tiers » a échoué une fois (motif `/blender\s*kit|poly\s*haven|cc0/i` trouvé dans les octets du PDF), puis
    est passé deux fois seul et une fois dans son lot complet (95/95). Fichier non touché par ce lot ni par la fusion. À
    surveiller : le motif `cc0` peut apparaître par hasard dans des octets du PDF.
- Typage : `tsc` (options de `tsconfig.app.json`, strict) sur les fichiers touchés et voisins (`planVisiteTravail.ts`,
  `optionsChaine.ts`, `travailChaine.ts`, `index.ts`, `travaux.ts`, les deux tests, `EcranBimCout.tsx`,
  `EcranPlansArchitecte.tsx`, `FilmVisitePanel.tsx`, `useChiffrageModele.ts`, `canalChiffrage.ts`) → **0 erreur**. Le `tsc`
  complet du projet n'a pas pu tourner dans la VM (durée) : à lancer sous Windows (§ 6).

## 6. Vérifier sous Windows (PowerShell)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -4 c2-site-chaine-2
git diff --stat c2-site-chaine-1 c2-site-chaine-2
# Copie de travail temporaire de la branche (la copie de travail courante n'est pas touchée)
$d = Join-Path $env:TEMP "site-chaine-2"
git worktree add --detach $d c2-site-chaine-2
# node_modules du dépôt principal relié par jonction (aucun paquet installé)
New-Item -ItemType Junction -Path (Join-Path $d "node_modules") -Target (Join-Path (Get-Location) "node_modules") | Out-Null
cd $d
node --import ./scripts/crochets-tests.mjs --test src/lib/studio/chaineRendus/siteChaine2.test.ts src/lib/studio/chaineRendus/siteChaine1.test.ts
npm test
npx tsc --noEmit -p tsconfig.app.json
# Retrait : la jonction d'abord (sans toucher au node_modules du dépôt), puis la copie temporaire
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir (Join-Path $d "node_modules")
git worktree remove --force $d
```

## 7. Ce qui reste
- **Ton accord puis l'application** de la migration (§ 3, étape 1), puis l'interrupteur (étape 2), puis copilot-chat (étape 3).
- **Transport du plan de visite Studio → site** (§ 2.3) : décision de protocole du pont, des deux côtés.
- Bouton « Visite 360° » de `FilmVisitePanel` : lui passer le plan quand le site le connaîtra (aujourd'hui rien).
- Intermittent `dossierClient.test.ts` (§ 5) à regarder à part.
- `tsc` complet et `npm test` sous Windows (§ 6) : la VM n'a vérifié que des lots et les fichiers touchés.

Avancement honnête : la branche site c2 est **unique** (chaîne des rendus + DPGF), le site sait **valider et joindre**
un plan de visite validé à une visite 360°, et la migration qui permettra à la base d'accepter toutes ces clés est
**prête mais pas appliquée**. **Rien de nouveau ne part encore** vers la machine de rendu : interrupteur éteint, et le
plan de visite n'arrive pas encore du Studio jusqu'au site.

## 8. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS PropTech, React/Vite + Supabase), dépôt C:\Users\maigr\Dev\mimmoza-front-v2.
Branche c2-site-chaine-2 = c2-site-chaine-1 (0813c5af : version des plans « pd1-<12 hex> » et séquence du film jointes
aux travaux studio_jobs, derrière CHAINE_RENDUS_OPTIONS_ACTIVES = false) + fusion de c2-bim-chiffrage-3 (848b4ba7 :
DPGF, écran DPGF, quantitatif du Studio), fusion sans conflit (commit be8c6bb2). C'est désormais LA branche site c2.

FAIT :
1. src/lib/studio/chaineRendus/planVisiteTravail.ts (nouveau, pur) : plan de visite validé du Studio, format
   « mimmozia.plan-visite-valide » v1 (orthographe du Studio, avec « ia »), clé options.plan_visite d'un travail
   visite360. lirePlanVisitePourTravail (règles et textes recopiés de mimmozia-studio c2-visite-3
   src/core/visite360/planValideTransport.ts › lirePlanValide, + taille ≤ 65 536 octets comptée comme jsonb::text),
   controleVersionPlanVisite (règle CHAINE-1 : autre version que plans/maquette → refus), planVisitePourTravail,
   tailleTexteJsonb.
2. optionsChaine.ts : CLES_CHAINE + 'plan_visite' ; optionsChaineRendu({ …, planVisite }) ; travailChaine.ts :
   DemandeChaine.planVisite. Donc creerTravail(travail, { planVisite }) joint le plan à une visite 360° quand
   l'interrupteur est allumé ; repli sans aucune clé de la chaîne si la base répond 22023. Jamais pour film/image.
   Aucun appelant ne le remplit : le Studio n'envoie pas encore ce plan au site (pas de champ ni fichier dans le pont).
3. Migration PRÉPARÉE, NON APPLIQUÉE : supabase/migrations/20261204120000_c2_options_chaine_rendus.sql recrée
   public._studio_job_options_valides depuis 20261128200000_vis82_rendu_soleil_image.sql + version_plans /
   version_maquette (tous types, ^pd1-[0-9a-f]{12}$), sequence_film (film, objet format 'mimmoza.sequence-film',
   version 1, ≤ 262144 octets), plan_visite (visite360, objet format 'mimmozia.plan-visite-valide', version 1,
   ≤ 65536 octets). Retour arrière : supabase/migrations_rollback/20261204120000_c2_options_chaine_rendus_rollback.sql.
4. Tests : src/lib/studio/chaineRendus/siteChaine2.test.ts (7 tests, dont vérification TEXTE de la migration).
   npm test : 208 fichiers, 1529 tests, 0 échec, 7 ignorés (conditions d'environnement / marqués d'avance) ;
   1 intermittent hors lot (dossierClient.test.ts, motif cc0 dans les octets du PDF). tsc 0 erreur sur les fichiers touchés.

À FAIRE, DANS CET ORDRE :
1. Albé applique la migration 20261204120000_c2_options_chaine_rendus.sql.
2. CHAINE_RENDUS_OPTIONS_ACTIVES = true (src/lib/studio/chaineRendus/optionsChaine.ts) ; adapter l'assertion
   « false » du test 6 de siteChaine1.test.ts et du test 5 de siteChaine2.test.ts.
3. supabase/functions/copilot-chat/agent/studio.ts › lancerRendu : brancher optionsChaineRendu comme décrit au § 7
   de docs/mon-petit-promoteur/SITE-CHAINE-1-journal.md (+ planVisite quand il sera connu).
4. Transport du plan Studio → site (décision des deux dépôts, pont = copie identique) : fichier
   plan-visite-valide.json joint au compte rendu, relu par lirePlanVisitePourTravail dans pontCommandesSite.ts,
   mémorisé par conversation, passé à creerTravail par FilmVisitePanel et relu par le chat.
RÈGLES : jamais de donnée inventée, jamais le mot « conforme », textes utilisateur en français sans nom d'outil
interne, aucun test existant modifié, aucune dépense, aucune migration appliquée sans l'accord d'Albé.
```
