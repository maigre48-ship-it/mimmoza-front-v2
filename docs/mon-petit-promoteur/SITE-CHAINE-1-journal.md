# SITE-CHAINE-1 — Côté site : version des plans et séquence du film transmises aux travaux de rendu (journal, 03-04/12/2026)

Dépôt `mimmoza-front-v2`, branche **`c2-site-chaine-1`** partie de **`c2-film-1` (`447b1591`)** (base `mpp-integration-5` `c1f5803f`).
Studio (`mimmozia-studio`) : **lu seulement** (`c2-chaine-1`, `c2-rendus-1`), aucun fichier modifié.
`supabase/functions/copilot-chat/**` : **lu seulement** (branchement décrit au § 7). Aucun push, aucun déploiement, aucune
migration (ni écrite ni appliquée), aucun paquet installé dans le dépôt, aucune dépense, aucun test existant modifié.

## 0. Décisions prises en l'absence d'Albé (nuit)

1. **La base refuse aujourd'hui les nouvelles clés** : `_studio_job_options_valides` (dernière version :
   `supabase/migrations/20261128200000_vis82_rendu_soleil_image.sql`) n'accepte, pour chaque type, qu'une liste fermée de
   clés ; `version_plans`, `version_maquette`, `sequence_film` feraient échouer TOUT lancement (« Options du travail
   invalides », code 22023). Migration interdite dans ce lot → **interrupteur `CHAINE_RENDUS_OPTIONS_ACTIVES = false`**
   (`src/lib/studio/chaineRendus/optionsChaine.ts`). Éteint, le site se comporte **exactement comme avant** (même objet
   d'options, une seule insertion). La migration à écrire est décrite au § 6 ; Albé allume l'interrupteur après l'avoir appliquée.
2. Même allumé, un **repli** est prévu : si la base refuse encore ces clés (22023 / « Options du travail invalides »), un
   seul nouvel essai part SANS elles (la machine de rendu dira alors « Version non vérifiée », jamais en silence).
3. **Jamais de séquence jointe à une image ni à une visite** : la lecture des options d'IMAGE de la machine de rendu
   refuse toute clé hors liste (elle accepte `version_plans` / `version_maquette`, pas `sequence_film`). Seul le film la reçoit.
4. **Le site ne calcule pas la version de la maquette** (« pd1 » = empreinte calculée par le Studio sur la racine 3D et
   la spec ; aucune copie de ce calcul côté site, rien d'inventé) : `version_maquette` n'est envoyée que si un appelant la
   fournit. La machine de rendu la recalcule sur la maquette publiée et la préfère (RENDUS-1). Conséquence : avant le
   rendu, le site ne dit **jamais « à jour »** lui-même.
5. **Où le site apprend la version des plans** : le Studio l'écrit dans le compte rendu de la commande « plans
   d'architecte » (`src/ui/commandes/plansArchitecte.ts` du Studio : « … Version des plans : pd1-xxxxxxxxxxxx. »), compte
   rendu rangé dans la conversation (`copilot_action_runs`, `params.commande = 'plans-architecte'`). Le protocole du pont
   (`pontCommandesStudio.ts`, copie identique du Studio) n'a PAS été modifié : la version est relue dans ce texte (format
   strict `^pd1-[0-9a-f]{12}$`). Le DERNIER dossier de plans décide ; un dossier plus récent sans version (projet du
   moteur d'architecture) efface la précédente (rien n'est supposé).
6. **Séquence du film côté front** : aucun écran du site ne produit aujourd'hui de fichier `mimmoza.sequence-film`
   (FILM-1 l'expose à l'outil du chat, non branché). `creerTravail` accepte une séquence (`chaine.sequence`) et la vérifie
   (FILM-1), mais **aucun appelant du front ne lui en passe** : calculer une séquence dans la feuille « Film » à partir du
   scénario risquerait une séquence différente du scénario envoyé (FILM-1 remet l'ordre en alternance). À brancher par
   le chat (§ 7).
7. Textes de la règle de version : **recopiés à la lettre** du Studio (`src/core/chaineRendus/versionRendus.ts`,
   CHAINE-1), vérifié par comparaison automatique des lignes de textes (identiques) et par le test 1.

## 1. État des lieux (avant ce lot)

### 1.1 Où les travaux de rendu sont créés (table `studio_jobs`)
| Chemin | Fichier / fonction | Interdit ? |
|---|---|---|
| Front, point d'insertion UNIQUE | `src/lib/studio/travaux.ts` › `creerTravail` (l. 63 avant ce lot) | non → **branché** |
| ↳ appelants | `src/spaces/copilot/studio3d/FilmVisitePanel.tsx` (l. 256, feuille Film / Visite 360° / Image) ; `AtelierPlacement.tsx` (l. 128, image) ; `src/spaces/copilot/agent/conception/PanneauConception.tsx` (l. 136) | non (inchangés : la version vient de la mémoire de la conversation) |
| Chat (Edge) | `supabase/functions/copilot-chat/agent/studio.ts` › `lancerRendu` (l. 2441) → `env.depot.insererTravail` (l. 2585 et 2592 ; dépôt l. 3561) | **oui** → décrit § 7 |
| Base | trigger `_studio_jobs_proteger` → `_studio_job_options_valides` (clés fermées par type) | migration interdite → décrite § 6 |

### 1.2 Où le site connaît la version des plans
- **Nulle part avant ce lot** (aucune occurrence de `pd1-`, `DossierChat`, `version_plans` dans `src/` ni `supabase/functions/`).
- La version n'arrive que dans le **texte** du compte rendu du Studio (§ 0.5) : `ChargeCompteRendu.message` →
  `recevoirCompteRendu` (`src/spaces/copilot/studio3d/pontCommandesSite.ts`) → trace rangée dans la conversation
  (`params: { origine: 'studio', type: 'compte-rendu', commande: 'plans-architecte', statut }`, `message`) et suivi
  de session (`useCommandesStudio`, sans identifiant de conversation).
- `DossierChat.version` / `resume.version` existent côté Studio (`src/core/plansArchitecte/index.ts`) mais ne voyagent
  pas en champ structuré vers le site.

### 1.3 Ce que la machine de rendu lit (Studio, `c2-rendus-1`, lu)
`worker/src/versionRendu.ts` : `version_plans`, `version_maquette` (format « pd1- » + 12 hex, sinon ignorées et dit),
`sequence_film` (film) ; contrôle à la lecture des options (versions déclarées) puis sur la maquette publiée recalculée ;
`worker/src/options.ts` › `lireOptionsImage` accepte `version_plans` et `version_maquette`, refuse toute autre clé inconnue.

## 2. Ce qui est livré
(a) **Module pur `src/lib/studio/chaineRendus/`** : options `{ version_plans, version_maquette?, sequence_film? }` d'un
travail à partir de ce que le site connaît, verdict d'affichage (à jour / périmé / non vérifiée) avec la même règle et
les mêmes textes que le Studio, lecture de la version dans les comptes rendus, mémoire par conversation.
(b) **Branchement dans `creerTravail`** derrière l'interrupteur (éteint) : rendu périmé refusé avant insertion, repli sans
les clés si la base les refuse.
(c) **Affichage** « Version des plans : pd1-… » dans l'écran « Plans d'architecte » de l'Espace 3D et sur la feuille de
lancement Film / Visite 360° / Image (avec ce que deviendra la vérification).

## 3. Fichiers

### 3.1 Nouveaux fichiers
| Fichier | Rôle |
|---|---|
| `src/lib/studio/chaineRendus/versionRendus.ts` | Règle du Studio : `verdictVersionRendu(rendu, versionRendu, versionPlans)` → `a-jour` / `perime` (bloquant) / `sans-plans` / `sans-version`, `versionLue` (`^pd1-[0-9a-f]{12}$` seulement), `memeVersion`, `renduPerime`. Textes identiques au Studio. |
| `src/lib/studio/chaineRendus/optionsChaine.ts` | `CHAINE_RENDUS_OPTIONS_ACTIVES` (false), `CLES_CHAINE`, `renduDuType` ; `versionPlansDuTexte`, `estTraceDossierPlans`, `estSuiviDossierPlans`, `versionPlansConnue({ traces, suivis })` ; `lireSequencePourTravail` (forme minimale + `verifierSequence` de FILM-1) ; `optionsChaineRendu({ type, versionPlans, versionMaquette, sequence })` (refus si maquette ≠ plans ou séquence écrite pour une autre « pd1 » ; valeurs illisibles jamais envoyées, dit) ; `avecOptionsChaine`, `sansOptionsChaine`, `estRefusOptions` ; `ligneVersionPlans`, `etatVersionAvantLancement`. |
| `src/lib/studio/chaineRendus/travailChaine.ts` | `optionsDuTravailChaine(type, conversationId, options, demande, actif)` : éteint → options inchangées (même objet) ; allumé → clés ajoutées + options de repli. |
| `src/lib/studio/chaineRendus/memoireVersionPlans.ts` | `noterVersionPlans`, `versionPlansMemorisee`, `oublierVersionsPlans` (Map par conversation). |
| `src/lib/studio/chaineRendus/index.ts` | Réexports. |
| `src/lib/studio/chaineRendus/siteChaine1.test.ts` | 8 tests `node:test` (§ 4). |
| `src/spaces/copilot/studio3d/useVersionPlans.ts` | Crochet React : version relue dans les traces de la conversation COURANTE, notée dans la mémoire. |
| `src/spaces/copilot/studio3d/LigneVersionPlans.tsx` | Composant d'affichage (écran Plans : « Version des plans : pd1-… » ; feuille de lancement : ligne + message de vérification). |
| `docs/mon-petit-promoteur/SITE-CHAINE-1-journal.md` | Ce journal. |

### 3.2 Fichiers existants modifiés (AVANT → APRÈS)

**1. `src/lib/studio/travaux.ts`**

a) Imports — AVANT :
```ts
// VIS-10 — livraison commerciale demandée d'office pour toute image en qualité finale (drapeau VUES_VIS_INT2_ACTIVES).
import { avecLivraisonParDefaut } from './livraisonCommerciale';
```
APRÈS :
```ts
// VIS-10 — livraison commerciale demandée d'office pour toute image en qualité finale (drapeau VUES_VIS_INT2_ACTIVES).
import { avecLivraisonParDefaut } from './livraisonCommerciale';
// SITE-CHAINE-1 — version des plans (et séquence du film) jointes aux options du travail, derrière un interrupteur.
import { estRefusOptions } from './chaineRendus/optionsChaine';
import { optionsDuTravailChaine, type DemandeChaine } from './chaineRendus/travailChaine';
```

b) `creerTravail` — AVANT :
```ts
/** Clic « Lancer » : insère le travail (le serveur force statut et suivi). */
export async function creerTravail(travail: NouveauTravail): Promise<Reponse<TravailStudio>> {
  const { data: session } = await supabase.auth.getUser();
  const userId = session.user?.id;
  if (!userId) throw new ErreurTravail('Connectez-vous pour lancer un rendu.');
  // VIS-10 : point d'insertion UNIQUE du front (FilmVisitePanel, atelier, conception) — image finale ⇒ livraison: {active: true}.
  const options = avecLivraisonParDefaut(travail.type, travail.options as unknown as Record<string, unknown>) as unknown as NouveauTravail['options'];
  const { data, error } = await supabase.from('studio_jobs')
    .insert({ ...travail, options, user_id: userId })
    .select(COLONNES).single();
  if (error) {
```
APRÈS :
```ts
/**
 * Clic « Lancer » : insère le travail (le serveur force statut et suivi).
 * SITE-CHAINE-1 : `chaine` (facultatif) — version des plans / de la maquette, séquence du film ; sans elle, la version des
 * plans mémorisée pour la conversation. Rien n'est ajouté tant que `CHAINE_RENDUS_OPTIONS_ACTIVES` est éteint.
 */
export async function creerTravail(travail: NouveauTravail, chaine: DemandeChaine = {}): Promise<Reponse<TravailStudio>> {
  const { data: session } = await supabase.auth.getUser();
  const userId = session.user?.id;
  if (!userId) throw new ErreurTravail('Connectez-vous pour lancer un rendu.');
  // VIS-10 : point d'insertion UNIQUE du front (FilmVisitePanel, atelier, conception) — image finale ⇒ livraison: {active: true}.
  const options0 = avecLivraisonParDefaut(travail.type, travail.options as unknown as Record<string, unknown>) as unknown as NouveauTravail['options'];
  // SITE-CHAINE-1 : rendu périmé refusé avant insertion ; base qui refuse encore ces clés → un seul nouvel essai sans elles.
  const c = optionsDuTravailChaine(travail.type, travail.conversation_id, options0, chaine);
  if (!c.ok) throw new ErreurTravail(c.message);
  const inserer = (options: NouveauTravail['options']) => supabase.from('studio_jobs')
    .insert({ ...travail, options, user_id: userId })
    .select(COLONNES).single();
  let { data, error } = await inserer(c.options);
  if (error && c.repli && estRefusOptions(error)) ({ data, error } = await inserer(c.repli));
  if (error) {
```
(Interrupteur éteint : `c.options === options0`, `c.repli === null` → une seule insertion, options identiques à avant.)

**2. `src/spaces/copilot/studio3d/pontCommandesSite.ts`**

a) Imports — AVANT :
```ts
import { NOM_FICHIER_VARIANTE, traceVarianteRetenue, varianteDuFichier, varianteRetenuePartagee, type VarianteRetenue } from '../../../lib/variantes/varianteFacade.ts';
```
APRÈS :
```ts
import { NOM_FICHIER_VARIANTE, traceVarianteRetenue, varianteDuFichier, varianteRetenuePartagee, type VarianteRetenue } from '../../../lib/variantes/varianteFacade.ts';
// SITE-CHAINE-1 : dossier de plans reçu → version des plans mémorisée pour la conversation (lue à la création d'un rendu).
import { versionPlansDuTexte } from '../../../lib/studio/chaineRendus/optionsChaine.ts';
import { noterVersionPlans } from '../../../lib/studio/chaineRendus/memoireVersionPlans.ts';
```
b) `recevoirCompteRendu` — AVANT :
```ts
  if (variante && messageId) deps.ranger(traceVarianteRetenue(variante, messageId), conversationId);
  const etat: EtatCommande = c.statut === 'fait' ? 'fait' : …
```
APRÈS :
```ts
  if (variante && messageId) deps.ranger(traceVarianteRetenue(variante, messageId), conversationId);
  if (c.commandeId === 'plans-architecte' && c.statut === 'fait') noterVersionPlans(conversationId, { version: versionPlansDuTexte(c.message), dossierProduit: true, source: 'session' });
  const etat: EtatCommande = c.statut === 'fait' ? 'fait' : …
```

**3. `src/spaces/copilot/studio3d/FilmVisitePanel.tsx`**

a) Imports — AVANT :
```tsx
import { LIBELLE_BOUTON_REVUE, mediasDuPanneau, type MediaAffichePanneau } from '@/lib/revue/mediasPanneau';
```
APRÈS :
```tsx
import { LIBELLE_BOUTON_REVUE, mediasDuPanneau, type MediaAffichePanneau } from '@/lib/revue/mediasPanneau';
// SITE-CHAINE-1 : version des plans montrée avant le lancement (et mémorisée pour la création du travail).
import { LigneVersionPlans } from './LigneVersionPlans';
```
b) Feuille de lancement — AVANT :
```tsx
          <CarteHabillageProjet messageId={`local-espace3d-habillage-${conversationId}`} type={feuille} integree />
          {message && <p className="mzia-rendu__erreur" role="alert">{message}</p>}
```
APRÈS :
```tsx
          <CarteHabillageProjet messageId={`local-espace3d-habillage-${conversationId}`} type={feuille} integree />
          <LigneVersionPlans conversationId={conversationId} type={feuille} className="mzia-rendu__estimation" />
          {message && <p className="mzia-rendu__erreur" role="alert">{message}</p>}
```

**4. `src/spaces/copilot/studio3d/bim/EcranPlansArchitecte.tsx`**

a) Imports — AVANT :
```tsx
import { SuiviBim } from './SuiviBim';
import './Bim.css';
```
APRÈS :
```tsx
import { SuiviBim } from './SuiviBim';
// SITE-CHAINE-1 : version du dernier dossier de plans (« Version des plans : pd1-… »).
import { LigneVersionPlans } from '../LigneVersionPlans';
import './Bim.css';
```
b) Rendu — AVANT :
```tsx
    <SuiviBim appelIds={envois} />
    <ListeLivrablesBim conversationId={conversationId} sortes={['plan-pdf', 'plan-dxf', 'plan-autre']} titre="Dossiers de plans conservés" />
```
APRÈS :
```tsx
    <SuiviBim appelIds={envois} />
    <LigneVersionPlans conversationId={conversationId} className="mzbim__note" />
    <ListeLivrablesBim conversationId={conversationId} sortes={['plan-pdf', 'plan-dxf', 'plan-autre']} titre="Dossiers de plans conservés" />
```

### 3.3 Textes affichés (utilisateur)
- Écran Plans : « Version des plans : pd1-xxxxxxxxxxxx. » ; dernier dossier sans version : « Le dernier dossier de plans ne porte pas de version du projet dessiné. » ; aucun dossier : rien.
- Feuille de lancement, sans dossier versionné : texte de la règle, ex. « Version non vérifiée : aucun dossier de plans portant sa version n'a été produit, rien ne garantit que le film montre la version des plans. »
- Avec version, interrupteur éteint : « Version des plans : pd1-…. Version non vérifiée : la comparaison de la maquette rendue avec cette version n'est pas encore active. »
- Avec version, interrupteur allumé : « Version des plans : pd1-…. La maquette rendue sera comparée à cette version avant tout calcul : un rendu sur une autre version est refusé. »

## 4. Tests

VM Linux, Node 22.23.5, `node_modules` du dépôt monté relié par lien symbolique dans la copie de travail `/tmp` (non suivi
par git), esbuild 0.28.2 Linux installé HORS dépôt (`/tmp/c2-site-chaine/outils`, variable `ESBUILD_MODULE`).

- `node --import ./scripts/crochets-tests.mjs --test src/lib/studio/chaineRendus/siteChaine1.test.ts` → **8/8** :
  1. règle de version : 4 statuts, textes IDENTIQUES au Studio, formats refusés (`sq1-`, `mb1-`, majuscules, 11 hex) ;
  2. version lue dans le compte rendu (dernier dossier décide, dossier sans version efface, autres commandes ignorées, suivis de session prioritaires) ;
  3. options d'un film : `version_plans` + séquence FILM-1 réelle (fixture VIS-34, 60 s), pas de `version_maquette` inventée ; maquette = plans → à jour ;
  4. refus avant création : maquette ≠ plans (texte exact du Studio), séquence écrite pour une autre « pd1 » ;
  5. séquence lue sans confiance (vent, trou d'images, format, forme) → non transmise et dit ; image : jamais de séquence ; valeur illisible jamais envoyée ;
  6. création : interrupteur éteint = même objet d'options ; allumé = version mémorisée de la conversation, repli, options d'origine intactes, refus « périmé », `estRefusOptions` ;
  7. affichage avant lancement : jamais « à jour », pas de « conforme », aucun nom d'outil interne ;
  8. pont du Studio : compte rendu « plans-architecte » réussi → version mémorisée pour SA conversation ; échec / autre commande : rien ; dossier sans version : effacée.
- **Suite complète (201 fichiers de `npm test`)** lancée par lots dans la VM (une commande ne peut pas dépasser ≈ 1 min 30) :
  **1 476 tests réussis, 0 échec, 1 ignoré (déjà ignoré avant)**. Les 7 fichiers qui chargent `exceljs` ou un gros moteur
  depuis le dossier monté (≈ 70 s chacun : `conceptionLogique`, `chiffrageBilanChat`, `rapportExport`, `responseExport`,
  `etudeMarche`, `implantationLimite`, `reculVoie`) ont été lancés un par un : tous verts.
- Typage : `tsc` du dépôt (options de `tsconfig.app.json`, strict, `erasableSyntaxOnly`, `verbatimModuleSyntax`) sur les
  8 fichiers nouveaux / modifiés (dont `FilmVisitePanel.tsx`, `travaux.ts`, le test) → **0 erreur**.
- Comparaison des textes de la règle avec `c2-rendus-1:src/core/chaineRendus/versionRendus.ts` → identiques (7 lignes).

## 5. Vérifier sous Windows (PowerShell)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -2 c2-site-chaine-1
git diff --stat c2-film-1 c2-site-chaine-1
# Copie de la branche dans un dossier temporaire (la copie de travail courante n'est pas touchée)
$d = Join-Path $env:TEMP "site-chaine-1"
if (Test-Path $d) { Remove-Item -Recurse -Force $d }
New-Item -ItemType Directory $d | Out-Null
git archive -o "$d.tar" c2-site-chaine-1   # fichier .tar (un tuyau PowerShell abîmerait l'archive)
tar -xf "$d.tar" -C $d
Remove-Item "$d.tar"
# node_modules du dépôt principal relié par jonction (aucun paquet installé)
New-Item -ItemType Junction -Path (Join-Path $d "node_modules") -Target (Join-Path (Get-Location) "node_modules") | Out-Null
cd $d
node --import ./scripts/crochets-tests.mjs --test src/lib/studio/chaineRendus/siteChaine1.test.ts
npm test
npx tsc -p tsconfig.app.json --noEmit
# Retrait : la jonction d'abord (sans toucher à node_modules du dépôt), puis le dossier
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir (Join-Path $d "node_modules")
Remove-Item -Recurse -Force $d
```

## 6. Migration à écrire (NON écrite ici) puis interrupteur

Nouvelle migration (ex. `supabase/migrations/2026120XXXXXXX_chaine_rendus_options.sql`) qui recrée
`public._studio_job_options_valides` **à partir de la version de `20261128200000_vis82_rendu_soleil_image.sql`** (ne rien
perdre : `soleil`, `scenario`, `nuit`, `rendu`, `livraison`…), en ajoutant :
- film : clés `version_plans`, `version_maquette`, `sequence_film` ;
- visite360 et image : clés `version_plans`, `version_maquette` (PAS `sequence_film`) ;
- contrôles (tous types) :
  `and (p_options->'version_plans' is null or (jsonb_typeof(p_options->'version_plans') = 'string' and p_options->>'version_plans' ~ '^pd1-[0-9a-f]{12}$'))`
  et la même chose pour `version_maquette` ;
- film : `and (p_options->'sequence_film' is null or (jsonb_typeof(p_options->'sequence_film') = 'object' and p_options->'sequence_film'->>'format' = 'mimmoza.sequence-film' and p_options->'sequence_film'->>'version' = '1' and octet_length((p_options->'sequence_film')::text) <= 262144))`
  (contrôle de forme seulement : le contenu est revérifié par le site et par la machine de rendu).
Puis, après application par Albé : dans `src/lib/studio/chaineRendus/optionsChaine.ts`,
AVANT `export const CHAINE_RENDUS_OPTIONS_ACTIVES = false;` → APRÈS `export const CHAINE_RENDUS_OPTIONS_ACTIVES = true;`
(et adapter l'assertion `assert.equal(CHAINE_RENDUS_OPTIONS_ACTIVES, false, …)` du test 6 de `siteChaine1.test.ts`, test de CE lot).
Aucune modification de `supabase/config.toml` n'est nécessaire (aucune nouvelle fonction).

## 7. Branchement à faire dans le chat (fichiers réservés — NON écrits ici)

Fichier `supabase/functions/copilot-chat/agent/studio.ts` :
1. **Dépôt** (interface `DepotStudio`, près de `typeRenduAutorise` l. 1786 ; implémentation près de `habillageTraces`
   l. 3440) : ajouter `tracesPlans(userId, conversationId)` qui lit `copilot_action_runs`
   `select('message, params, created_at').eq('user_id', userId).eq('conversation_id', conversationId).eq('params->>origine', 'studio').eq('params->>commande', 'plans-architecte')`
   `.order('created_at', { ascending: false }).limit(10)` et rend `{ message, params, createdAt: created_at }[]` (null en cas d'erreur).
2. **`lancerRendu`** (l. 2441), juste APRÈS le bloc VIS-46 du scénario (fin l. 2580) et AVANT `let t: TravailLu;` (l. 2581) :
   ```ts
   // SITE-CHAINE-1 — version des plans (et séquence du film) jointes au travail ; périmé : refusé avant insertion.
   const vp = versionPlansConnue({ traces: (await env.depot.tracesPlans(uid, j.c)) ?? [] }).version;
   const ch = optionsChaineRendu({ type: j.t, versionPlans: vp, sequence: sequenceDuFilm ?? null }); // sequenceDuFilm : f.sequence de preparerFilm (FILM-1 § 6), sinon null
   if (!ch.ok) return erreur(`${ch.message} RIEN N’A ÉTÉ LANCÉ.`);
   let noteVersion = ch.verdict && !ch.verdict.aJour && !vp ? ch.verdict.message : '';
   if (Object.keys(ch.cles).length) {
     const avecChaine = { ...optionsTravail, ...ch.cles };
     if ((await env.depot.typeRenduAutorise(j.t, avecChaine)) !== false) optionsTravail = avecChaine;
     else noteVersion = 'Version non vérifiée : la version des plans n’a pas pu être transmise au rendu.';
   }
   ```
   avec `import { optionsChaineRendu, versionPlansConnue } from '../../../../src/lib/studio/chaineRendus/optionsChaine.ts';`
   (même chemin d'import que FILM-1 pour `preparerFilm`).
3. Dans le `catch` de repli (l. 2588–2592), retirer aussi `version_plans`, `version_maquette`, `sequence_film` quand la
   base refuse les options (comme `scenario`) : `const sans = sansOptionsChaine(…)`.
4. Relayer `noteVersion` dans le message de résultat (comme `noteScenario`).
5. `executerOutilProposerFilm` (`agent/studio-films.ts`, FILM-1 § 6) : garder `f.sequence` de `preparerFilm` avec le
   scénario retenu (même devis) pour le passer au point 2 ; ne JAMAIS envoyer une séquence calculée sur un autre scénario.

## 8. Ce qui reste
- Migration du § 6 (Albé), puis interrupteur à `true`.
- Branchement chat du § 7 (agent propriétaire de `copilot-chat`).
- Séquence du film depuis le front : seulement si la feuille « Film » obtient un jour la séquence du MÊME scénario (aujourd'hui : rien n'est envoyé, dit).
- Historique des rendus : afficher la version transmise (`options.version_plans`) et le verdict de la machine de rendu (elle l'écrit dans les avertissements) — non fait ici (fichier `HistoriqueRendus.tsx` non touché).
- Pose du dessin (RENDUS-1 § 7.2) : un dossier de plans produit avec une autre pose donnerait « périmé » alors que le bâtiment est le même ; à vérifier sur un vrai travail.
- Le Studio pourrait ajouter un champ structuré `version` au compte rendu du pont (protocole commun) pour ne plus relire le texte : décision à prendre des deux côtés (copie identique).

Avancement honnête : le site sait désormais lire la version des plans, l'afficher, construire et contrôler les options
de la chaîne et les joindre à tout travail créé par le front — mais **rien ne part encore** : la base refuse ces clés tant
que la migration du § 6 n'est pas appliquée (interrupteur éteint), et le chemin du chat (§ 7) reste à brancher.

## 9. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS PropTech, React/Vite + Supabase Edge Deno), dépôt C:\Users\maigr\Dev\mimmoza-front-v2,
branche c2-site-chaine-1 partie de c2-film-1 (447b1591). Le Studio (mimmozia-studio, branche c2-rendus-1) fait vérifier
par sa machine de rendu la version « pd1-<12 hex> » des plans d'architecte : options d'un travail studio_jobs
`version_plans`, `version_maquette` (facultative, recalculée par la machine), `sequence_film` (film seulement, fichier
« mimmoza.sequence-film » v1 de FILM-1). Règle : même version → à jour ; différentes → périmé, refusé avant calcul ;
absente → « Version non vérifiée », dit.

FAIT (site) :
- Nouveau module pur src/lib/studio/chaineRendus/ : versionRendus.ts (règle + textes identiques au Studio),
  optionsChaine.ts (CHAINE_RENDUS_OPTIONS_ACTIVES=false ; versionPlansDuTexte / versionPlansConnue : version lue dans le
  compte rendu « plans-architecte » du Studio, « Version des plans : pd1-… » ; lireSequencePourTravail ;
  optionsChaineRendu ; avecOptionsChaine / sansOptionsChaine / estRefusOptions ; ligneVersionPlans ;
  etatVersionAvantLancement), travailChaine.ts (optionsDuTravailChaine), memoireVersionPlans.ts, index.ts,
  siteChaine1.test.ts (8 tests).
- src/lib/studio/travaux.ts › creerTravail(travail, chaine = {}) : options de la chaîne ajoutées si l'interrupteur est
  allumé, périmé refusé avant insertion, repli sans les clés si la base répond 22023. Interrupteur éteint : inchangé.
- src/spaces/copilot/studio3d/pontCommandesSite.ts › recevoirCompteRendu : dossier de plans reçu → version mémorisée.
- Affichage « Version des plans : pd1-… » : useVersionPlans.ts + LigneVersionPlans.tsx, posés dans
  bim/EcranPlansArchitecte.tsx et dans la feuille de lancement de FilmVisitePanel.tsx.
- Tests : siteChaine1 8/8 ; suite complète 201 fichiers, 1476 réussis, 0 échec ; tsc 0 erreur sur les fichiers touchés.

À FAIRE :
1. Migration : recréer public._studio_job_options_valides depuis 20261128200000_vis82_rendu_soleil_image.sql en
   ajoutant version_plans / version_maquette (tous types, format ^pd1-[0-9a-f]{12}$) et sequence_film (film, objet
   format mimmoza.sequence-film, version 1, ≤ 256 Kio). Puis CHAINE_RENDUS_OPTIONS_ACTIVES = true (et adapter le test 6
   de siteChaine1.test.ts).
2. supabase/functions/copilot-chat/agent/studio.ts : dépôt tracesPlans (copilot_action_runs, params.commande =
   'plans-architecte') ; dans lancerRendu avant `let t: TravailLu;` : versionPlansConnue → optionsChaineRendu →
   refus si !ok, sinon ajout des clés si typeRenduAutorise accepte, repli sans les clés dans le catch, note relayée.
   Film : passer la séquence de preparerFilm du MÊME scénario.
RÈGLES : jamais de donnée inventée (le site ne calcule pas la version de la maquette), jamais le mot « conforme »,
textes utilisateur en français sans nom d'outil interne, aucun test existant modifié, aucune dépense.
```
