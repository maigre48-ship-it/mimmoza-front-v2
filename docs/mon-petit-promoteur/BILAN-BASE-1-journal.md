# BILAN-BASE-1 — études du bilan promoteur en base Supabase (préparé, RIEN appliqué)

Branche `bilan-base-1`, partie de `bilan-bascule-3` (e7519851). Non poussée, non déployée, aucune requête vers la base,
aucun appel à l'API Anthropic ni au chat de production. `supabase/functions/` et `copilot-chat` non touchés.

## 0. Le problème
Les hypothèses d'une étude de la page « Bilan promoteur » (prix, `base_prix` HT/TTC et sa confirmation, `tva_lots`…) sont
enregistrées **seulement dans le navigateur** :
- `u:<userId>:mimmoza.bilan.assumptions.<étude>` — JSON de l'objet `ass` de `BilanPromoteurPage.tsx` ;
- `u:<userId>:mimmoza.bilan.fonds_propres_eur.<étude>` — champ « Fonds propres (€) ».

Autre ordinateur, navigateur vidé, ou **déconnexion** (`purgeCurrentUserStorage` efface toutes les clés `u:<userId>:`) :
tout est perdu.

## 1. Ce qui est livré
| Fichier | Rôle |
|---|---|
| `supabase/migrations_a_decider/20261209210000_bilanbase1_promoteur_bilan_etudes.sql` | migration (à décider) |
| `…bilanbase1_promoteur_bilan_etudes.verification.sql` | contrôles en lecture seule, AVANT et APRÈS |
| `…bilanbase1_promoteur_bilan_etudes.rollback.sql` | retour arrière (sauvegarde les lignes avant de supprimer) |
| `src/spaces/promoteur/bilan-promoteur/etudesBilanBase.ts` | couche de stockage pure (client Supabase et stockage injectés) |
| `src/spaces/promoteur/bilan-promoteur/useEtudeBilanEnBase.ts` | crochet React : branchement sur Supabase, userStorage, minuterie |
| `src/spaces/promoteur/bilan-promoteur/BandeauEtudesEnBase.tsx` | bandeau : reprise douce, conflit, base injoignable |
| `src/spaces/promoteur/bilan-promoteur/etudesBilanBase.test.ts` | 17 tests, faux client Supabase |
| `src/spaces/promoteur/bilan-promoteur/BilanPromoteurPage.tsx` | 4 retouches (ci-dessous) |

Interrupteur : `VITE_BILAN_ETUDES_EN_BASE`. **Seule la valeur `1` l'allume** ; absent ou autre valeur → éteint (défaut).

## 2. Changements en AVANT / APRÈS

### 2.1 `BilanPromoteurPage.tsx` — imports (l. 22)
AVANT
```tsx
import { cleFondsPropres, fondsPropresPourTri, hypothesesPrixHt, indicationPrixHt, lireFondsPropresStockes, saisiesTtcActives } from "./saisiesPageBilanUnique";
import * as turf from "@turf/turf";
```
APRÈS
```tsx
import { cleFondsPropres, fondsPropresPourTri, hypothesesPrixHt, indicationPrixHt, lireFondsPropresStockes, saisiesTtcActives } from "./saisiesPageBilanUnique";
// BILAN-BASE-1 : études du bilan en base derrière l'interrupteur VITE_BILAN_ETUDES_EN_BASE (éteint par défaut).
import { useEtudeBilanEnBase } from "./useEtudeBilanEnBase";
import { BandeauEtudesEnBase } from "./BandeauEtudesEnBase";
import * as turf from "@turf/turf";
```

### 2.2 `BilanPromoteurPage.tsx` — appel du crochet (après `modeBilan`, l. 253)
AVANT
```tsx
  const modeBilan = useMemo(() => modeBilanMoteurUnique(), []);
  const [massing, setMassing] = useState<MassingMetrics | null>(null);
```
APRÈS
```tsx
  const modeBilan = useMemo(() => modeBilanMoteurUnique(), []);
  // BILAN-BASE-1 — éteint : aucun effet, `rechargement` reste 0 (l'hydratation ci-dessous ne se relance pas).
  const etudesEnBase = useEtudeBilanEnBase(studyId, ass, fondsPropresSaisis);
  const [massing, setMassing] = useState<MassingMetrics | null>(null);
```

### 2.3 `BilanPromoteurPage.tsx` — dépendance de l'hydratation (l. 310)
Le code d'hydratation lui-même ne change pas : quand la version de la base a été recopiée dans le navigateur, la page
relit son stockage **avec le même code** (donc la même règle `base_prix` / bandeau « Confirmer HT ou TTC »).

AVANT
```tsx
    hydratedRef.current = true;
  }, [studyId]);
```
APRÈS
```tsx
    hydratedRef.current = true;
  }, [studyId, etudesEnBase.rechargement]);
```

### 2.4 `BilanPromoteurPage.tsx` — bandeau (sous la bannière, l. 1305)
AVANT
```tsx
</div>

        {activeTab === "synthese" ? <PromoteurSynthesePage rawInputOverride={synthesisRawInput} /> : (
```
APRÈS
```tsx
</div>

        {etudesEnBase.actif && <BandeauEtudesEnBase e={etudesEnBase} />}

        {activeTab === "synthese" ? <PromoteurSynthesePage rawInputOverride={synthesisRawInput} /> : (
```

Les lignes de lecture et d'écriture du navigateur (`userStorage.getItem(bilanAssumptionsKey(studyId))`,
`userStorage.setItem(bilanAssumptionsKey(studyId), JSON.stringify(ass))`, fonds propres) sont **inchangées**.

### 2.5 Nouveaux fichiers (AVANT : absents)
- `etudesBilanBase.ts` — fonctions pures + `creerSynchroEtudesBilan({ client, stockage, userId })` :
  `charger`, `envoyer`, `garderBase`, `garderNavigateur`, `propositionReprise`, `envoyerReprise`.
  `demarrerEtudesBilanSiActif(...)` rend `null` si l'interrupteur est éteint ou sans compte connecté.
- `useEtudeBilanEnBase.ts` — ses trois effets commencent tous par `if (!synchro) return;` (testé).
- `BandeauEtudesEnBase.tsx` — commence par `if (!e.actif) return null;` (testé).

## 3. Fonctionnement quand l'interrupteur est allumé
- **Lecture** : à l'ouverture d'une étude, la base d'abord.
  - Étude en base, absente du navigateur → recopiée sous la clé existante, la page relit.
  - Même contenu des deux côtés → rien à faire (« synchro »).
  - Base modifiée ailleurs, navigateur inchangé depuis la dernière synchro → la base est reprise ; l'ancienne version
    du navigateur est gardée sous `mimmoza.bilan.etudes_base.sauvegarde.<étude>`.
  - Navigateur modifié hors ligne, base inchangée → la version du navigateur est envoyée.
  - Modifiée des deux côtés → **conflit** : rien n'est écrasé, bandeau « Garder la version en base » / « Garder celle
    de ce navigateur ».
  - Étude absente de la base mais présente dans le navigateur → « locale » : rien n'est envoyé sans l'accord d'Albé.
  - Base injoignable ou table absente → repli sur le navigateur, comme aujourd'hui (« Base injoignable… »).
- **Écriture** : la page écrit le navigateur exactement comme avant ; 1,5 s après la dernière saisie, la couche relit
  le navigateur et envoie **le même contenu** en base (`UPDATE … WHERE revision = n`). Échec réseau : rien n'est
  perdu, nouvel essai à la saisie suivante ou au prochain chargement (pas de boucle de requêtes).
- **Reprise douce** : à l'ouverture de la page, les études du navigateur absentes de la base sont **proposées** :
  « N études de bilan sont enregistrées seulement dans ce navigateur. Les envoyer en base… ? Rien n'est effacé de ce
  navigateur. » [Envoyer en base] [Plus tard]. L'envoi est un `INSERT … ON CONFLICT DO NOTHING` : rejouable, ne remplace
  jamais une ligne déjà en base, ne supprime rien du navigateur (seuls des repères `mimmoza.bilan.etudes_base.repere.<étude>`
  sont ajoutés). « Plus tard » : reproposé au prochain chargement.
- **`base_prix`** : l'objet des hypothèses part tel quel dans la colonne jsonb `hypotheses` ; `base_prix`,
  `base_prix_a_confirmer`, `base_prix_confirmee_le` et `tva_lots` reviennent à l'identique (testé sur trois cas :
  confirmée TTC + TVA 5,5 %, confirmée HT, ancienne « HT à confirmer » ; même CA HT Ascain après aller-retour).
- **Déconnexion** : interrupteur allumé, les clés du bilan (hypothèses, fonds propres, repères, sauvegardes) sont
  protégées de la purge (`enregistrerProtectionPurge`, même mécanisme que DEALS-BASE-2).

## 4. La migration, en clair
Elle crée **une table `public.promoteur_bilan_etudes`** : une ligne par utilisateur et par étude.
- `user_id` : le compte (rempli automatiquement avec l'utilisateur connecté) ; supprimer le compte supprime ses lignes ;
- `client_etude_id` : l'identifiant d'étude du site (`?study=`) ; un compte ne peut avoir qu'une ligne par étude ;
- `hypotheses` : l'objet des hypothèses, tel quel (256 Ko au plus) ;
- `fonds_propres_eur` : le champ « Fonds propres », vide ou supérieur à 0 ;
- `base_prix` : recopie automatique de `hypotheses.base_prix` (lecture seule, pour consulter) ;
- `version_schema` (format, 1), `revision` (+1 à chaque modification), `cree_le`, `maj_le` (heure du serveur),
  `maj_client_le` (heure du navigateur, informative).

Sécurité :
- les visiteurs non connectés (`anon`) n'ont **aucun** droit ;
- un utilisateur connecté peut lire, créer et modifier **ses seules lignes** (RLS `user_id = auth.uid()`, 3 politiques) ;
- **personne ne peut supprimer** une ligne depuis le site (DELETE non accordé) ;
- un déclencheur interdit de changer `user_id` ou `client_etude_id` et tient `revision` / `maj_le` à jour ;
- la migration se contrôle elle-même et s'annule entièrement si un contrôle échoue ; elle est rejouable.
Elle est rangée dans `supabase/migrations_a_decider/`, **pas** dans `supabase/migrations/` : `supabase db push` ne
la prend pas.

## 5. Risques
- **RLS** : correcte seulement si toutes les écritures passent par le client connecté. Le `service_role` (fonctions
  Edge) contourne la RLS — aucune fonction ne touche cette table aujourd'hui. Pas de lien vers `promoteur_studies`
  (une étude peut n'exister que dans le navigateur) : une étude supprimée ailleurs laisse sa ligne ici.
- **Pas de suppression** : voulu (aucune perte accidentelle), mais un utilisateur ne peut pas effacer une étude de
  la base depuis le site. À trancher (D-3).
- **Deux appareils** : concurrence optimiste par `revision`. Cas sûrs (une seule modification) traités seuls ; les
  modifications des deux côtés finissent en « conflit » à trancher à la main, jamais en écrasement. Premier passage
  d'un deuxième ordinateur qui a déjà une copie différente de la même étude : conflit (attendu). Deux onglets du même
  navigateur : partagent le repère ; le second à enregistrer verra un conflit.
- **Fenêtre de 1,5 s** : une saisie faite juste avant de fermer l'onglet reste dans le navigateur et part au chargement
  suivant (si la base n'a pas bougé entre-temps).
- **Prix du foncier** : voyage dans `hypotheses.landPriceEur` ; la clé séparée `mimmoza.bilan.land_price_eur.<étude>`
  n'est pas copiée (la page ne la relit que si `landPriceEur` est vide).
- **Autres clés du bilan non concernées** : terrassement, massing, programme, synthèse restent dans le navigateur.
- **Déconnexion** : interrupteur allumé, les clés du bilan ne sont plus purgées à la déconnexion (choix de prudence).
- **`npm run dev` local** utilise le projet Supabase de `.env` : allumer l'interrupteur en local écrit dans cette base
  dès la première saisie ou le premier « Envoyer en base ».
- Aucun rendu navigateur effectué ici (pas d'essai visuel).

## 6. Tests (VM Linux, Node 22.23, `node --import ./scripts/crochets-tests.mjs --test …`)
Nouveaux : `etudesBilanBase.test.ts` **17/17** — interrupteur ; **éteint : séance de page simulée avec et sans la couche,
journal du navigateur et contenu identiques au caractère près, 0 requête** ; lignes d'origine de la page intactes et
ajouts derrière l'interrupteur ; lecture base d'abord ; étude seulement locale ; base injoignable ; création puis mise à
jour (révision +1) ; échec réseau ; aller-retour `base_prix` (3 cas) ; empreintes indépendantes de l'ordre des clés ;
reprise douce (proposée, rien effacé, rejouable sans doublon, ligne existante jamais remplacée) ; hypothèses illisibles
ni proposées ni inventées ; deux appareils (base reprise + sauvegarde, envoi hors ligne, conflit et ses deux choix) ;
RLS simulée ; fichiers de migration.
Existants, **non modifiés**, tous verts avant et après : `bilanBascule` 15/15, `bilanBascule2` 11/11, `bilanBascule3` 8/8,
`syntheseBilan.caracterisation` 5/5, `chiffrageBilan` 5/5, `metreStudio` 7/7, `rapport/chiffrageBilanChat` 3/3,
`rapport/rapportExport` 10/10, `_shared/finance/bilan/ombre` 14/14, `moteur` 30/30, `programme` 14/14, `tri` 6/6,
`bilanReference.caracterisation` 25/25, `services/massing/massingEconomics.caracterisation` 6/6 (159 tests).
tsc 5.9.3 (options de `tsconfig.app.json`) : les 4 nouveaux fichiers **0 erreur** ; `BilanPromoteurPage.tsx` : seulement
2 erreurs d'environnement (`exceljs` sans types dans la copie de la VM).
ESLint 9.39.5 (configuration du dépôt) : nouveaux fichiers **0 problème** ; `BilanPromoteurPage.tsx` : 31 problèmes
**antérieurs, identiques avant et après** (aucun nouveau).
Note VM : `exceljs` remplacé par son bundle `dist/exceljs.min.js`, ESLint et TypeScript installés à part (non commités).

## 7. Décisions à prendre par Albé
- D-1 Appliquer la migration (procédure § 8) — ou non.
- D-2 Allumer `VITE_BILAN_ETUDES_EN_BASE=1` en local, puis en production (Vercel), après la migration seulement.
- D-3 Autoriser la suppression d'une étude par son propriétaire (politique DELETE) ou garder « aucune suppression ».
- D-4 Garder la protection des clés du bilan à la déconnexion (interrupteur allumé) ou non.

## 8. Appliquer la migration plus tard (quand Albé le décide)
1. Supabase → SQL Editor : exécuter le **premier** SELECT de `20261209210000_bilanbase1_promoteur_bilan_etudes.verification.sql`
   (attendu `0 | 0 | 0 | true`).
2. Exécuter `20261209210000_bilanbase1_promoteur_bilan_etudes.sql` en entier (une transaction ; « Success » attendu).
3. Exécuter le **deuxième** SELECT (attendu `1 | 3 | 1 | true | 0 | INSERT,SELECT,UPDATE | true | 1 | 0`) puis le
   troisième (3 politiques, aucune DELETE).
4. Essai local avec l'interrupteur (commandes § 9), puis seulement ensuite la variable sur Vercel.
5. Retour arrière éventuel : `…rollback.sql` (copie les lignes dans `sauvegardes_securite` avant de supprimer la table).
Jamais `supabase db push` pour ce fichier.

## 9. Commandes PowerShell (dossier à part, `main` non touché)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 bilan-base-1
git worktree add ..\_wt-bilan-base-1 bilan-base-1
cd ..\_wt-bilan-base-1
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/bilan-promoteur/etudesBilanBase.test.ts src/spaces/promoteur/bilan-promoteur/bilanBascule.test.ts src/spaces/promoteur/bilan-promoteur/bilanBascule2.test.ts src/spaces/promoteur/bilan-promoteur/bilanBascule3.test.ts
npx tsc -p tsconfig.app.json --noEmit
npx eslint src/spaces/promoteur/bilan-promoteur/etudesBilanBase.ts src/spaces/promoteur/bilan-promoteur/useEtudeBilanEnBase.ts src/spaces/promoteur/bilan-promoteur/BandeauEtudesEnBase.tsx src/spaces/promoteur/bilan-promoteur/etudesBilanBase.test.ts
```
Essai à l'écran, **seulement après la migration** (écrit dans le projet Supabase de `.env`) :
```powershell
$env:VITE_BILAN_ETUDES_EN_BASE = "1"; $env:VITE_BILAN_MOTEUR_UNIQUE = "parallele"; npm run dev
```
Ouvrir http://localhost:5173 → Promoteur → Bilan promoteur : le bandeau propose d'envoyer les études du navigateur ;
cliquer « Envoyer en base ». Modifier un prix, attendre 2 s, ouvrir la même étude dans une fenêtre privée (même compte) :
les mêmes hypothèses, le même état HT/TTC. Fin :
```powershell
Remove-Item Env:VITE_BILAN_ETUDES_EN_BASE; Remove-Item Env:VITE_BILAN_MOTEUR_UNIQUE
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir ..\_wt-bilan-base-1\node_modules
git worktree remove ..\_wt-bilan-base-1
```
(`cmd /c rmdir` retire la jonction sans toucher au `node_modules` du dépôt principal.)

## Récapitulatif pour Codex
```
Mimmoza — branche bilan-base-1 (depuis bilan-bascule-3, e7519851), proposition non poussée, non déployée, migration NON appliquée.
But : enregistrer en base Supabase les études de la page « Bilan promoteur »
(src/spaces/promoteur/bilan-promoteur/BilanPromoteurPage.tsx), aujourd'hui seulement dans le localStorage :
clés userStorage mimmoza.bilan.assumptions.<étude> (JSON de l'objet ass, avec base_prix 'HT'|'TTC',
base_prix_a_confirmer, base_prix_confirmee_le, tva_lots) et mimmoza.bilan.fonds_propres_eur.<étude>.
Interrupteur VITE_BILAN_ETUDES_EN_BASE : seule la valeur "1" l'allume ; éteint = page identique au caractère près (testé).
Migration à décider : supabase/migrations_a_decider/20261209210000_bilanbase1_promoteur_bilan_etudes.sql
(+ .verification.sql, + .rollback.sql). Table public.promoteur_bilan_etudes : id, user_id (default auth.uid(), FK
auth.users on delete cascade), client_etude_id text, hypotheses jsonb objet ≤ 256 Ko, fonds_propres_eur numeric > 0 ou null,
base_prix (générée), version_schema, revision, cree_le, maj_le, maj_client_le ; unique (user_id, client_etude_id) ;
déclencheur (revision+1, maj_le, user_id/client_etude_id immuables) ; anon : rien ; authenticated : select/insert/update ;
RLS 3 politiques user_id = (select auth.uid()) ; pas de DELETE. À appliquer par l'éditeur SQL, jamais db push.
Front : etudesBilanBase.ts (pur, client et stockage injectés), useEtudeBilanEnBase.ts (crochet), BandeauEtudesEnBase.tsx ;
BilanPromoteurPage.tsx : 4 retouches (imports, appel du crochet, dépendance etudesEnBase.rechargement de l'hydratation,
bandeau si actif). Lecture : base d'abord, sinon navigateur ; une version de la base est recopiée dans les clés existantes
puis la page relit avec son code d'hydratation inchangé. Écriture : navigateur (inchangé) puis base 1,5 s après, même
contenu, UPDATE … WHERE revision = n. Reprise douce : études seulement locales proposées (« Envoyer en base » / « Plus
tard »), INSERT … ON CONFLICT DO NOTHING, rien effacé du navigateur. Conflit deux appareils : rien écrasé, choix
« garder la base » (version du navigateur sauvée sous mimmoza.bilan.etudes_base.sauvegarde.<étude>) ou « garder ce
navigateur ». Repères locaux : mimmoza.bilan.etudes_base.repere.<étude>. Allumé : clés du bilan protégées de la purge
à la déconnexion.
Tests : node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/bilan-promoteur/etudesBilanBase.test.ts
→ 17/17 (faux client Supabase) ; 14 fichiers de tests bilan existants non modifiés, 159/159 verts ; tsc 0 erreur sur les
nouveaux fichiers ; ESLint 0 problème sur les nouveaux fichiers, rien de nouveau sur la page.
Reste à faire : décisions D-1 à D-4 du journal, essai visuel avec l'interrupteur après la migration.
```
