# GRILLE-K-1 — grille structurelle 2026-12-k : M12b (DPGF) dépend de M07 (maquette proposée) au lieu de M09 (IFC)

Branche `grille-k-1`, partie de `fe22092e` (main du 17/12). Aucun push, aucun déploiement, aucune migration appliquée,
aucune écriture en base (lectures SELECT seulement, 17/12 vers 19 h). Suite de PLANS-MOTEUR-2 § 9 (décision D-PM2-3).

## En deux phrases

Le code ne change PAS la dépendance de M12b : il **reconnaît** les deux structures (M09 avant, M07 dans 2026-12-k) et
applique celle que porte la **grille active** (« la grille fait foi »). On déploie donc le code d'abord (rien ne change, 2026-12-i
reste appliquée telle quelle), puis une migration d'un seul bloc publie 2026-12-k en **recopiant la grille active** (prix,
libellés, statuts : ceux de i, ou de j si Albé l'a publiée) avec la seule dépendance de M12b changée ; M12b reste « bientôt »
jusqu'à ce qu'Albé l'ouvre depuis Administration › Tarifs.

## 0. Ce que la base dit (lecture seule, 17/12 vers 19 h)

| Constat | Valeur |
|---|---|
| Grille active | **2026-12-i**, empreinte **ffabbe20**, 63 lignes |
| Versions en base | a, b, c, d, e, i — **j et k absentes** (2026-12-j proposée, PAS publiée) |
| Journal | d (M07 ouvert), réactivation c, e (M07 ouvert), i (M14 ouvert ; M15 libellé « Film 60 s Full HD 1080p », ouvert) |
| M12b dans i | « DPGF », 149 €, bientôt, dépendances `[M09 obligatoire, M11 conseillée]` |
| M07 / M14 / M15 dans i | 49 € / 149 € la vue (5 vues 590 €) / 149 €, disponibles ; acte `film_60s` : « Film 60 s 4K », 149 € |
| Packs contenant M12b | **aucun** (Dossier banque contient M12a ; Commercialisation : M07, M14×5, M15, M16, M18) |
| Publication (`billing_publier_grille`, `billing_reactiver_grille`) | SECURITY DEFINER, `service_role` seul (`est_appel_service_role()`), droit EXECUTE postgres + service_role |
| Gel | déclencheurs `billing_catalogue_figer` / `billing_catalogue_versions_figer` (seule `active` peut changer) ; index unique « une seule active » |
| `credit_packs` | 4 packs sur 2026-12-i |
| Postgres | 17.6 |
| Fonctions qui appliquent la grille (déployées) | copilot-chat (verify_jwt false), admin-tarifs-v1, commande-image-v1, studio-ai, facade-ai-render, rendu-travaux-v1, export-report-v1, stream-estate-ingest-v1 (verify_jwt true) ; stripe-* non déployées |

Contrôle fait en lecture seule sur la production : la requête de sérialisation de la migration (JSON canonique), lancée en
SELECT sur les lignes de 2026-12-i, rend **exactement** le texte que produit le code ; son FNV-1a = **ffabbe20** (= empreinte en base).

## 1. Conception — pourquoi « la grille fait foi » et pas « le code change la dépendance »

Constats (PLANS-MOTEUR-2) : la dépendance est dans `catalogue.ts` ET dans `billing_catalogue.details` ; elle entre dans
l'empreinte ; un code qui la change seul rend 2026-12-i incompatible (prix publiés plus appliqués, Tarifs bloqué) ; le site ne
lit pas les interrupteurs du serveur ; Tarifs ne modifie pas une dépendance.

| Chemin | Problème | Verdict |
|---|---|---|
| (a) changer `catalogue.ts` (M12b → M07) + migration, « appliqués ensemble » | entre le déploiement et la migration (ou l'inverse), le code et la base divergent : grille refusée (empreinte), **prix du code 2026-12-c affichés** (M07, M14, M15 « bientôt » sur le site, vente d'images fermée), devis refusés ; il faut 8 fonctions + le site dans la même minute ; et les grilles figées (2026-12-c-m07, f, g, h) changent d'empreinte, des goldens bougent | écarté |
| (b) interrupteur serveur | le site ne lit pas les interrupteurs : il calculerait d'autres dépendances que le serveur | écarté |
| **(c) la grille fait foi pour une variante connue** | le code accepte `[M09, M11]` ET `[M07, M11]` pour M12b, et applique celle de la grille active ; toute autre valeur est refusée comme avant (empreinte) | **retenu** : aucun ordre à tenir au plus près, aucune fenêtre de divergence de structure, retour arrière sans redéploiement, aucun test existant cassé |

Code (AVANT / APRÈS) :

`supabase/functions/_shared/billing/grilleDynamique.ts` — `appliquerLigne`, cas `module_mission` :
```ts
// AVANT
      poser(m, 'paliers', Array.isArray(p) ? … : undefined);
      return true;
// APRÈS
      poser(m, 'paliers', Array.isArray(p) ? … : undefined);
      // GRILLE-K-1 : la grille fait foi pour une variante STRUCTURELLE connue du code (M12b : M09 avant 2026-12-k, M07
      // ensuite) ; toute autre dépendance lue n'est pas appliquée (l'empreinte ne se retrouve pas : grille refusée).
      const variante = varianteDependances(m.code, d['dependances']);
      if (variante) m.dependances = variante;
      return true;
```
Même fichier, numéros réservés :
```ts
// AVANT
export const VERSIONS_RESERVEES: readonly string[] = [VERSION_GRILLE_FILM, VERSION_GRILLE_IMAGES, VERSION_GRILLE_H];
// APRÈS
export const VERSIONS_RESERVEES: readonly string[] = [VERSION_GRILLE_FILM, VERSION_GRILLE_IMAGES, VERSION_GRILLE_H, VERSION_GRILLE_K];
```
(une publication d'administration ne prend jamais « 2026-12-k » : après j vient l.)

`supabase/functions/_shared/billing/catalogue.ts` — M12b : **ligne inchangée** (`dependances: [ob('M09'), co('M11')]`),
deux lignes de commentaire au-dessus. Le défaut du code reste M09 : grilles figées, grille h, goldens, tests d'avant identiques.

Nouveau : `supabase/functions/_shared/billing/grille-2026-12-k.ts` — `VERSION_GRILLE_K = '2026-12-k'`,
`DEPENDANCES_M12B_AVANT`, `DEPENDANCES_M12B_K`, `VARIANTES_DEPENDANCES = { M12b: [avant, k] }`, `varianteDependances()`
(copie neuve, jamais la constante), `lignesGrilleK()` (ce que fait la migration, en TypeScript, pour les tests).
Pas d'import d'exécution (aucun cycle). Instantané / restauration de `grilleDynamique.ts` couvrent déjà `dependances`
(copie profonde) : un calcul d'administration ne laisse jamais la structure modifiée.

Le site applique la grille au démarrage par la même fonction (`grilleActiveNavigateur.ts` → `appliquerGrilleServeur`) :
site et serveur ont la même structure dès qu'ils lisent la même grille.

## 2. Migration (supabase/migrations_a_decider/, UTF-8 sans BOM)

| Fichier | Contenu |
|---|---|
| `20261217190000_grille_2026_12_k_m12b_m07.sql` | **un seul** `do $$ … $$;` (aucun begin/commit, aucune table temporaire, aucune fonction créée) |
| `20261217190000_grille_2026_12_k_m12b_m07.verification.sql` | **une seule** requête, lecture seule : colonnes `avant_ok` / `apres_ok` |
| `20261217190000_grille_2026_12_k_m12b_m07_rollback.sql` | **un seul** `do $$ … $$;` : réactive la grille précédente (lue au journal) |

Déroulé du bloc : `perform set_config('lock_timeout','5s',true)` ; verrou des versions (comme `billing_publier_grille`) ;
**gardes** : grille active ∈ {2026-12-i, 2026-12-j}, 2026-12-k absente, 63 lignes = celles du code (`c_ordre`, ordre de
`lignesCatalogue()`, testé), M12b porte `[M09, M11]`, M12b ouvert ⇒ M07 ouvert ; **contrôle du calcul** : empreinte de la
grille active recalculée en SQL (JSON canonique : clés triées en collation C, nombres par `trim_scale` comme
`JSON.stringify` ; FNV-1a 32 bits sur les unités UTF-16) = empreinte en base, sinon rien ; **empreinte de k** calculée de même
(et = **af8ca24c** quand la grille active est i/ffabbe20, valeur du code) ; insertion de la version (inactive) et des 63 lignes
**copiées de la grille active** (seul `details.dependances` de M12b remplacé) ; **contrôle final** : lignes relues → même
empreinte ; `credit_packs` recopiés ; activation ; journal (`publication`, auteur vide, changement « DPGF (dependances)
« M09 obligatoire, M11 conseillée » → « M07 obligatoire, M11 conseillée » »).

Rien en SECURITY DEFINER (SECURITY-DEFINER-1 respecté : aucune fonction créée ; les fonctions existantes ne sont pas touchées).

Essais réels sur un Postgres 16 local (schéma reproduit, lignes de 2026-12-i lues en base) :
- sur i : NOTICE « 2026-12-k publiée et active (empreinte af8ca24c), à partir de 2026-12-i (empreinte ffabbe20) » ;
  vérification : `apres_ok` toutes vraies ; 2e application refusée (« grille active 2026-12-k inattendue ») ;
- sur j (publiée par le code de Tarifs avec les 7 changements de PLANS-MOTEUR-2, empreinte 6e8d3432) : k = **db22a843**,
  égale au code ; M02 0 € disponible, M08 « Plans de principe cotés » 49 € disponible, M12a 29 € disponible, M12b 49 € bientôt ;
- grille active à l'empreinte falsifiée : refus « empreinte … recalculée ffabbe20 ≠ deadbeef », rien d'écrit ;
- retour arrière : i (ou j) réactivée, k conservée inactive ; 2e retour refusé.

## 3. Ordre d'application (Albé) — code d'abord, migration ensuite

**Pas de fenêtre de divergence de structure** : le code déployé accepte i, j et k. Seule reste la fenêtre habituelle de
toute publication : ≤ 60 s pour les fonctions (cache), et un onglet déjà ouvert garde la grille d'avant jusqu'au
rechargement (son devis est refusé par la base, `CATALOGUE_DESYNCHRONISE`, rien n'est débité ; « nouveau devis »). M12b
restant « bientôt » dans k, rien ne se vend différemment à la bascule.

⚠️ Ne pas appliquer la migration tant que **toutes** les fonctions de l'étape 2 et le site ne sont pas déployés : un code
d'avant refuse 2026-12-k et retombe sur les prix du code (2026-12-c : M07, M14, M15 « bientôt »).

### Étape 0 — branche
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$ProjectRef = 'fwvrqngbafqdaekbdfnm'
git status                                   # propre
git fetch origin
git bundle verify "$HOME\Downloads\grille-k-1.bundle"
git fetch "$HOME\Downloads\grille-k-1.bundle" grille-k-1:grille-k-1
git log --oneline main..grille-k-1           # 5 commits (dont 1 « À VALIDER PAR ALBÉ »)
git checkout main
git merge --ff-only grille-k-1               # si main a avancé : git merge grille-k-1
```

### Étape 1 — vérifications locales
```powershell
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/_shared/billing/grille-2026-12-k.test.ts supabase/functions/copilot-chat/agent/grille-h-1.test.ts
npm test                                     # attendu : 2660 / 2644 / 0 (16 ignorés)
npx tsc -b                                   # 0 erreur
```

### Étape 2 — fonctions (ordre indifférent entre elles ; chacune reste sur 2026-12-i, aucun effet visible)
```powershell
npx supabase functions deploy admin-tarifs-v1 --project-ref $ProjectRef --yes
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/preparer-deploiement.mjs copilot-chat --verifier }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref $ProjectRef --no-verify-jwt --yes }
foreach ($f in 'commande-image-v1','studio-ai','facade-ai-render','rendu-travaux-v1','export-report-v1','stream-estate-ingest-v1') {
  npx supabase functions deploy $f --project-ref $ProjectRef --yes
}
```
Attendu : `copilot-chat : … copie 328 fichiers, 3895224 octets (3.895 Mo ; plafond 4000000)`. Toutes sauf copilot-chat sont
en verify_jwt = true (lu dans Supabase le 17/12) : pas de `--no-verify-jwt`.

### Étape 3 — site
```powershell
git push origin main
git log --oneline -1                         # attendre « Ready » sur Vercel pour CE SHA
```
Contrôle : `/admin/tarifs` → **aucun** bandeau « ne correspond pas au code déployé » ; 2026-12-i active ; le configurateur
affiche pour la DPGF « Exige : Maquette BIM (IFC) · Conseillé : Structure (prédimensionnement) » (comme avant).

### Étape 4 — vérification AVANT (éditeur SQL)
```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261217190000_grille_2026_12_k_m12b_m07.verification.sql | Set-Clipboard
```
Coller, exécuter. Attendu : colonne **avant_ok** = true partout (« grille active » : `2026-12-i / ffabbe20`, ou
`2026-12-j / …` si publiée).

### Étape 5 — migration (éditeur SQL)
```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261217190000_grille_2026_12_k_m12b_m07.sql | Set-Clipboard
```
Coller, exécuter. Attendu : « Success. No rows returned » et, dans les messages, `GRILLE_K : 2026-12-k publiée et active
(empreinte af8ca24c), à partir de 2026-12-i (empreinte ffabbe20).` (sur j : empreinte de k différente, c'est normal).
Une erreur `GRILLE_K : …` = **rien n'a été écrit** ; me la recopier. Si la grille active est une autre version publiée depuis
Tarifs (ex. 2026-12-l), ajouter son nom dans `c_attendues` (ligne 41) : le contrôle d'empreinte reste la vraie garde.

### Étape 6 — vérification APRÈS
Même commande qu'à l'étape 4. Attendu : colonne **apres_ok** = true partout (k active, publiée à partir de i ou j, M12b
`[M07 obligatoire, M11 conseillée]`, « bientot / 149 » (ou « bientot / 49 » sur j), 63 lignes, 0 écart hors M12b, 4 packs).
Puis, ≤ 60 s après : `/admin/tarifs` (recharger) → 2026-12-k active, **sans** bandeau d'incompatibilité ; historique :
« DPGF (dependances) « M09 obligatoire, M11 conseillée » → « M07 obligatoire, M11 conseillée » — par ? » ; configurateur
(nouvelle conversation) : « Exige : Maquette 3D et volumétrie · Conseillé : Structure (prédimensionnement) ».

### Étape 7 — plus tard, sur décision : ouvrir M12b
`/admin/tarifs` → M12b · DPGF : Statut « Bientôt » → « Ouvert » (prix 49 € si D-PM2-2 validée) → « Publier » : la version
s'appelle **2026-12-l** et garde la dépendance M07. Puis les interrupteurs de PLANS-MOTEUR-2 § 8 (`COPILOT_MISSION_PLANS_MAQUETTE`,
`COPILOT_MISSION_M12`), en partant de la vraie liste en production. Avant k, Tarifs refuse : « M12b DPGF est ouvert mais exige
M09 Maquette BIM (IFC), qui ne l'est pas. »

### Retour arrière
- Immédiat, sans redéploiement : `/admin/tarifs` › Historique des grilles › ligne **2026-12-i** (ou j) › **« Réactiver »**.
- Ou, éditeur SQL :
```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261217190000_grille_2026_12_k_m12b_m07_rollback.sql | Set-Clipboard
```
  Attendu : `GRILLE_K (retour) : 2026-12-i réactivée ; 2026-12-k conservée inactive.` (refuse si k n'est plus la grille active :
  réactiver alors depuis Tarifs).
- Le code GRILLE-K-1 n'a pas à être retiré (il applique i comme avant). Retour du code seul (si voulu, APRÈS avoir réactivé i) :
  `git revert` des commits GRILLE-K-1 puis redéploiement des 8 fonctions et push.

## 4. Effets vérifiés (tests)

- **Packs** : aucun pack ne contient M12b ; Dossier banque (M12a) : prix, statut et somme des modules identiques entre i et k
  (lignes `pack_mission` identiques). Si j est publiée : alerte déjà connue (479 € pour 406 € de modules, pack fermé).
- **Configurateur** : `phrasePrerequis('M12b')` passe de « Exige : Maquette BIM (IFC) » à « Exige : Maquette 3D et volumétrie » ;
  M12b « bientôt » non cochable ; ouvert (2026-12-l), le cocher ajoute M07, M06, M03 (jamais M09) ; décocher M07 retire M12b.
  Côté site, `grilleDuBloc` d'un bloc 2026-12-k donne la même phrase ; un bloc de 2026-12-i est « périmé » (nouveau devis).
- **Exécution** : `mission-carte-reels.ts` (amont obligatoire « impossible ici ») lit les dépendances de la grille : M12b n'est
  plus arrêté par M09 impossible.
- **Variante inconnue** (ex. `[M08]`) : grille refusée (raison « empreinte »), catalogue laissé tel quel.

## 5. Contrôles (machine 2 cœurs)

| Contrôle | main fe22092e | grille-k-1 |
|---|---|---|
| `npm test` | 2 659 / 2 643 / 0 | **2 660 / 2 644 / 0** (16 ignorés ; +1 `src/lib/billing/grilleK.test.ts`) |
| `npx tsc -b` (et `--force`) | 0 | **0** |
| tsc `copilot-chat/__outils__/tsc/tsconfig.index.json` | 0 | **0** |
| `npx vite build` | OK | **OK** (1 min 10 s) |
| tests des fonctions (deno-node.mjs, un processus par fichier) | 465 fichiers, 3 229 verts, 16 rouges | **466 fichiers, 3 241 verts (+12), 16 rouges : les MÊMES** (extractionPdf, agent-action-envoyer, conception-c9, contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-sql, interior-architect ×4) |
| goldens | — | non régénérés, non touchés |
| taille copilot-chat | 3 894 395 | **3 895 224** (+829 ; marge 104 776) |
| taille admin-tarifs-v1 | — | 51 813 |

Lignes exactes :
```
copilot-chat : sources 353 fichiers, 7722830 octets -> copie 328 fichiers, 3895224 octets (3.895 Mo ; plafond 4000000)
admin-tarifs-v1 : sources 12 fichiers, 139694 octets -> copie 12 fichiers, 51813 octets (0.052 Mo ; plafond 4000000)
```

Test existant modifié (commit « À VALIDER PAR ALBÉ ») : `grille-h-1.test.ts`, 2 assertions `deepEqual(VERSIONS_RESERVEES, [f, g, h])`
→ `VERSIONS_RESERVEES.slice(0, 3)` (f, g, h toujours les trois premiers ; k réservée à la suite, testée dans `grille-2026-12-k.test.ts`).

## 6. Fonctions à déployer (toutes AVANT la migration)

| Fonction | verify_jwt (lu en prod) | Pourquoi |
|---|---|---|
| admin-tarifs-v1 | true | publications (k réservée ; Tarifs doit accepter la structure de k pour publier ensuite) |
| copilot-chat | false (`--no-verify-jwt`, copie compacte) | devis / configurateur sur k |
| commande-image-v1, studio-ai, facade-ai-render, rendu-travaux-v1, export-report-v1, stream-estate-ingest-v1 | true | appliquent la grille : un code d'avant refuserait k et retomberait sur les prix du code (vente d'images fermée) |
| agent-proactif-v1, relire-plan-v1, commande-image-depot-v1, mission-plans-v1 | — | n'appliquent pas la grille : non requis |
| site (Vercel) | — | applique la grille au démarrage : même raison |

## 7. Décisions pour Albé

- **D-GK-1** — Chemin « la grille fait foi » (variantes reconnues, défaut du code inchangé) plutôt que changer `catalogue.ts`
  (§ 1). Recommandé : oui.
- **D-GK-2** — Numéro fixe **2026-12-k**, réservé dans le code (Tarifs saute k : après j vient l). Recommandé : oui.
- **D-GK-3** — Valider le commit « À VALIDER PAR ALBÉ » (`grille-h-1.test.ts`, 2 assertions limitées aux trois premiers numéros).
- **D-GK-4** — M12b reste « bientôt » dans k ; ouverture (et prix 49 €, D-PM2-2) par Tarifs ensuite, avec les interrupteurs
  de PLANS-MOTEUR-2. Recommandé : oui.
- **D-GK-5** — Publier 2026-12-j avant ou après k : indifférent (la migration lit la grille active ; testé sur i et sur j).
