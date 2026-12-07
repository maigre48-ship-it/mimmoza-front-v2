# CHAT-FIABILITE-1 — journal (07/12/2026)

Agent : CHAT-FIABILITE-1, seul autorisé sur `supabase/functions/copilot-chat/` pendant la mission.
Branche : `chat-fiabilite-1`, partie de `mpp-integration-12` (ac29efd5), avec la fusion de `banc-fiabilite-1` (f468ca88)
pour avoir le banc de fiabilité (fichiers `evals/copilot/fiabilite/**` et journal du banc ; aucun autre fichier).
Les fonctions de risques (`risk-study-v1`, `ppr-detail-v1`) et les `_shared` ne sont **pas** modifiés (réservés à
FIABILITE-CORR-1). Aucun test existant n'a été modifié ; aucun golden n'a été régénéré.

Lus avant d'écrire : `BANC-FIABILITE-1-journal.md` (§ 5, défaut n° 1), `RISQUES-4-journal.md`, `CHAT-QUALITE-1-journal.md`,
`FIABILITE-CORR-1-journal.md` § 6 (correction proposée pour le défaut n° 1, branche `fiabilite-corr-1` = c5c6d896).

## 1. Défaut corrigé et passe sur les trois fonctions

| # | Où | Avant | Après |
|---|---|---|---|
| 1 (FIA-R03) | `buildRiskStudyBlock`, ligne « Inondation » | Paris 16e (29 av. Georges Mandel), `ppri_au_point: false` : « Inondation : zone inondable ⚠️ (PPRI) », puis la consigne « N'écris jamais … la parcelle est en zone inondable » | « Inondation : PPRI sur la commune ; le point testé n'est pas dans son périmètre numérisé — à vérifier ; 9 arrêté(s) CatNat inondation sur la commune (historique communal, ne localise pas la parcelle) — ne pas écrire « la parcelle est en zone inondable » ni « hors zone » » |
| 1 bis | même ligne, PPRI au point | « zone inondable ⚠️ (PPRI) » | « dans le périmètre du PPRI au point testé (centre de la parcelle) — zone réglementaire à vérifier — ne pas étendre à toute la parcelle » |
| 1 ter | même ligne, `ppri_au_point` absent (risk-study antérieur) | « zone inondable ⚠️ (PPRI) » | « PPRI sur la commune ; point non testé — position de la parcelle à vérifier sur la carte du PPRI — ne pas écrire … » |
| 1 quater | même ligne, donnée indisponible | « non mesuré (GASPAR indisponible) » | « non disponible (GASPAR n'a pas répondu) — ne pas conclure « hors zone » » |
| 2 (constat) | `pointTesteRisques` + `consignePpri` | — | **Constat en lisant risk-study** : `parcel_id` seul et `commune_insee` seul sont géocodés au **centre de la COMMUNE** (`resolveCoordinates` → `geocodeInseeCode`, `meta.location_source` = `parcel` / `insee`). Un test « au point » fait là ne dit rien de la parcelle : ligne et consigne disent alors « le point testé est le centre de la commune, pas la parcelle — position de la parcelle à vérifier ». `coordinates` (ou source absente) → « centre de la parcelle » (c'est le cas de l'outil du chat : `pointVerifie` = centroïde cadastral ou parcelle ouverte) ; `address` → « adresse géocodée ». |
| 3 (FIA-R07) | `summarizeRisks` → `constatsGlobauxFiables` (outil ET bloc) | « Niveau de risque global TRÈS FAIBLE (score sécurité: 93/100) » relayé sur une couverture partielle | « Score de sécurité global 93/100 calculé sur 8 critère(s) sur 9 (couverture partielle) — aucun niveau de risque global ne doit en être tiré. » |
| 4 (FIA-R13) | idem | « Aucun risque majeur identifié sur cette zone » relayé avec un PPRI communal et des arrêtés | retiré si couverture partielle, PPRI, PPR (`ppr_count > 0`) ou arrêtés CatNat (`catnat_count > 0`) sur la commune ; gardé sinon (même règle que FIABILITE-CORR-1 à la source) |
| 5 | ligne « Scores de sécurité » | « global 93/100 · … » sur couverture partielle | « global 93/100 (sur 8/9 critères — couverture partielle, pas un niveau de risque global) · … » ; couverture `ok` : inchangée |
| 6 | ligne « Catégories NON MESURÉES » | « Le score global a été renormalisé … » même quand le score global est null (risk-study ≥ 1.3.0) | score null → « Score global non calculé (couverture insuffisante) — ne donne aucune note globale … » (suggestion annexe de FIABILITE-CORR-1 § 6) |
| 7 | ligne « Feux de forêt » | « hors zone » / « zone à risque (débroussaillement obligatoire) » | risk-study ne lit que le **département** (liste interne de 24 départements) : « département hors de la liste des départements à risque (évaluation départementale, pas une mesure au point) » / « département classé à risque (liste départementale Mimmoza, pas une mesure au point) — obligation légale de débroussaillement possible : à vérifier selon la distance aux bois et forêts (arrêté préfectoral) » |
| 8 | `summarizePprDedicated` | ppr-detail-v1 antérieur à RISQUES-4 : `parcelle_dans_perimetre` par PPR relayé SANS consigne de portée (« true » se lit « parcelle incluse ») | consigne de portée jointe dès qu'un item porte `parcelle_dans_perimetre` booléen ; la consigne dit aussi que `false` = « non retourné au point testé — à vérifier », jamais « hors du PPR » |

Correction proposée par FIABILITE-CORR-1 (§ 6) : **reprise en partie**. Repris : la garde sur la même ligne
(« — ne pas écrire « la parcelle est en zone inondable » ni « hors zone » ») et la suggestion annexe (n° 6).
Non repris : sa formulation « commune exposée (…) » remplacée par les formulations exigées par la mission ; et sa
branche « arrêtés CatNat seuls » (PPRI absent) : la mission demande « aucun PPRI ET donnée disponible → comme
aujourd'hui ». **Décision à prendre par Albé** : aujourd'hui, une commune SANS PPRI mais avec au moins un arrêté CatNat
inondation donne encore « Inondation : zone inondable ⚠️ » (et sans arrêté : « hors zone (donnée GASPAR confirmée) ») ;
c'est la même surinterprétation (historique communal ≠ parcelle). Formulation proposée : « Inondation : aucun PPRI
recensé ; N arrêté(s) CatNat inondation sur la commune (historique communal, ne localise pas la parcelle) — ne pas écrire
« la parcelle est en zone inondable » ».

Non corrigés (hors périmètre, signalés) : FIA-R09 (score « global 100/100 » sur 1 critère sur 9 : corrigé à la source
par FIABILITE-CORR-1, seuil 7/9 ; ici la ligne l'annonce seulement « partielle ») ; `index.ts` ~l. 10024 (bloc
« Géorisques » du snapshot de parcelle) écrit « Zone inondable : OUI ⚠️ / non » depuis un booléen du snapshot dont le
sens est à confirmer.

## 2. Blocs AVANT → APRÈS (`supabase/functions/copilot-chat/index.ts`)

Ligne « Inondation » de `buildRiskStudyBlock` :
```ts
// AVANT
  if (f.inondation?.zone_inondable == null) {
    faits.push("Inondation : non mesuré (GASPAR indisponible) — ne pas conclure « hors zone »");
  } else if (f.inondation.zone_inondable === false && f.gaspar_coverage === 'partial') {
    faits.push("Inondation : NON CONFIRMÉ (GASPAR partiel : CatNat ou PPR n'a pas répondu) — ne pas conclure « hors zone »");
  } else {
    faits.push(`Inondation : ${f.inondation.zone_inondable ? 'zone inondable ⚠️' : 'hors zone (donnée GASPAR confirmée)'}${f.inondation.ppri ? ' (PPRI)' : ''}`);
  }
// APRÈS
  if (f.inondation?.zone_inondable == null) {
    faits.push("Inondation : non disponible (GASPAR n'a pas répondu) — ne pas conclure « hors zone »");
  } else if (f.inondation.zone_inondable === false && f.gaspar_coverage === 'partial') {
    faits.push("Inondation : NON CONFIRMÉ (GASPAR partiel : CatNat ou PPR n'a pas répondu) — ne pas conclure « hors zone »");
  } else if (f.inondation.ppri === true) {
    faits.push(`Inondation : ${lignePpriInondation(f.inondation, (rs.meta as JsonLibre)?.location_source)}`);
  } else {
    faits.push(`Inondation : ${f.inondation.zone_inondable ? 'zone inondable ⚠️' : 'hors zone (donnée GASPAR confirmée)'}`);
  }
```
Nouvelles fonctions (après `consignePpri`) :
```ts
function pointTesteRisques(source: unknown): { libelle: string; commune: boolean } {
  if (source === 'parcel' || source === 'insee') return { libelle: 'centre de la commune, pas la parcelle', commune: true };
  if (source === 'address') return { libelle: 'adresse géocodée', commune: false };
  return { libelle: 'centre de la parcelle', commune: false };
}
function lignePpriInondation(inondation: JsonLibre, source: unknown): string {
  // commune → « PPRI sur la commune ; le point testé est le centre de la commune, pas la parcelle — … »
  // au point → « dans le périmètre du PPRI au point testé (<point>) — zone réglementaire à vérifier — ne pas étendre à toute la parcelle »
  // non retourné → « PPRI sur la commune ; le point testé n'est pas dans son périmètre numérisé — à vérifier »
  // non testé → « PPRI sur la commune ; point non testé — position de la parcelle à vérifier sur la carte du PPRI »
  // + « ; N arrêté(s) CatNat inondation sur la commune (historique communal, ne localise pas la parcelle) » si N > 0
  // + « — ne pas écrire « la parcelle est en zone inondable » ni « hors zone » » (sauf au point)
}
```
`consignePpri(inondation)` → `consignePpri(inondation, meta.location_source)` : AVANT « PPRI retourné au point interrogé
(un point de la parcelle) — … » ; APRÈS « PPRI retourné au point testé (<point>) — … N'écris jamais « aucun PPRI », ni
que toute la parcelle est en zone inondable. » ; source commune → phrase « centre de la commune, pas la parcelle ». Le
texte du cas `ppri_au_point: false` est inchangé (testé par chat-qualite-1-risques).

Constats (`summarizeRisks`) :
```ts
// AVANT
  if (insights.length > 0) {
    out.insights = insights.slice(0, 12).map((i: JsonLibre) => ({ … }));
// APRÈS
  const constats = constatsGlobauxFiables(insights, scores, data);
  if (constats.length > 0) {
    out.insights = constats.slice(0, 12).map((i: JsonLibre) => ({ … }));
```
Feux de forêt :
```ts
// AVANT
  if (f.feux_foret?.zone_risque != null) faits.push(`Feux de forêt : ${f.feux_foret.zone_risque ? 'zone à risque' : 'hors zone'}${f.feux_foret.obligation_debroussaillement ? ' (débroussaillement obligatoire)' : ''}`);
// APRÈS
  if (f.feux_foret?.zone_risque != null) faits.push(`Feux de forêt : ${f.feux_foret.zone_risque ? 'département classé à risque (liste départementale Mimmoza, pas une mesure au point)' : 'département hors de la liste des départements à risque (évaluation départementale, pas une mesure au point)'}${f.feux_foret.obligation_debroussaillement ? ' — obligation légale de débroussaillement possible : à vérifier selon la distance aux bois et forêts (arrêté préfectoral)' : ''}`);
```
PPR dédié :
```ts
// AVANT
        ...(texteCourt(stats.portee_test_perimetre, 300) ? { portee_test_perimetre, consigne_perimetre } : {}),
// APRÈS
        ...(texteCourt(stats.portee_test_perimetre, 300) ? { portee_test_perimetre, consigne_perimetre }
          : (items.some((i) => typeof i?.parcelle_dans_perimetre === 'boolean') ? { consigne_perimetre } : {})),
```
(Code exact : `git diff ac29efd5 chat-fiabilite-1 -- supabase/functions/copilot-chat/index.ts`, 9 blocs.)

## 3. Banc de fiabilité AVANT / APRÈS (VM, Node 22, hors ligne, aucun réseau)

`etat-reference.json` de fiabilite-corr-1 (46 verts) utilisé pour la comparaison, comme demandé ; ses verts R09, P07,
D08, U04, A03 dépendent du code de FIABILITE-CORR-1, absent de cette branche, d'où les « régressions » listées
ci-dessous, identiques avant et après (ce ne sont pas des effets de cette mission).

| Arbre | Total | Rouges |
|---|---|---|
| AVANT : integ12 (ac29efd5) + banc | 42 verts, 9 rouges, 3 n/t | R03, R07, R09, R13, P07, D08, U04, A03, A06 |
| APRÈS : chat-fiabilite-1 | **45 verts, 6 rouges, 3 n/t** | R09, P07, D08, U04, A03, A06 |
| Essai jetable : chat-fiabilite-1 + fusion de fiabilite-corr-1 (c5c6d896), non conservé | **50 verts, 1 rouge (A06), 3 n/t** ; 0 régression / 0 amélioration contre la référence fusionnée | A06 (interrupteur COPILOT_VARIANTES_PROGRAMME éteint) |

Passés au vert : **FIA-R03** (défaut n° 1), FIA-R07, FIA-R13. Aucun vert n'a rougi (comparaison cas par cas des deux
rapports). Ligne rejouée APRÈS (Paris 16e) : « - Inondation : PPRI sur la commune ; le point testé n'est pas dans son
périmètre numérisé — à vérifier ; 9 arrêté(s) CatNat inondation sur la commune (historique communal, ne localise pas la
parcelle) — ne pas écrire « la parcelle est en zone inondable » ni « hors zone » ».

`etat-reference.json` de la branche : celui de banc-fiabilite-1 avec R03, R07, R13 → vert (commit séparé). La fusion
d'essai avec fiabilite-corr-1 est **propre** (le fichier se fusionne seul ; `fiabilite.test.ts` 5/5 sur l'arbre fusionné).

## 4. Tests exécutés (VM)

| Suite | Résultat |
|---|---|
| `copilot-chat/chat-fiabilite-1.test.ts` (nouveau, 11 tests) | **11/11** ; sur l'ANCIEN `index.ts` : 10 échecs, seul « jamais conforme / formellement » (garde) passe |
| Serveur : 228 fichiers `supabase/functions/**/*.test.ts` (227 + le nouveau), un processus par fichier, 3 en parallèle | **1 657 réussis, 16 échecs** = les 16 d'environnement connus (PGlite : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; unpdf : extractionPdf ; agent-action-envoyer-v1 ; interior-architect-v1/tests ×4). Aucun fichier coupé |
| Goldens SANS régénération (`MAJ_GOLDEN` vide, `git status` propre) | registre-golden 17/17, registre-integration 4/4, urbanisme-golden 11/11, mission-carte-golden 11/11, `_shared/registre/registre` 9/9 |
| Ciblés | securite-p0-bilan **7/7**, chat-risques-1 **10/10**, chat-qualite-1-risques **6/6** |
| Banc : `evals/copilot/fiabilite/fiabilite.test.ts` | 5/5 (branche) ; 5/5 (essai fusionné avec fiabilite-corr-1) |
| Banc historique `node --test evals/copilot/` | 37/37 |
| Essai fusionné avec fiabilite-corr-1 | chat-fiabilite-1 11/11, chat-risques-1 10/10, chat-qualite-1-risques 6/6, goldens 17/11/11, securite-p0-bilan 7/7, risk-study-v1/fiabilite-corr1 6/6 |
| tsc `copilot-chat` (`__outils__/tsc/tsconfig.index.json`) | **0 erreur** |
| Copie compacte (`preparer-deploiement.mjs`, `--verifier` code 0, `taille-fonction --max 4000000` code 0) | 216 fichiers, **3 856 304 o (3,856 Mo)** < 4 Mo (integ12 : 3 851 944 o) |
| « conforme » | absent de toutes les lignes ajoutées (`git diff … \| grep -i conforme` : 0) |

Non exécutés : ESLint, appels réels (mode réel du banc), navigateur.

## 5. PowerShell (Albé)

Branche à relire / fusionner après `mpp-integration-12` (et, de préférence, avec ou après `fiabilite-corr-1`, qui
corrige les mêmes chaînes à la source ; la fusion des deux est propre).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree list
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-chatfia chat-fiabilite-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-chatfia\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-chatfia
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/chat-fiabilite-1.test.ts supabase/functions/copilot-chat/chat-risques-1.test.ts supabase/functions/copilot-chat/chat-qualite-1-risques.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts --detail
```
Déploiement de `copilot-chat` (seulement sur décision d'Albé ; la branche contient tout `mpp-integration-12`) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-chatfia
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Attendu : copie compacte ≈ 3,856 Mo (216 fichiers), code 0. `TransportError` → relancer la dernière commande telle
quelle. Vérification : `npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm` → VERSION augmentée ; dans le
chat, sur Paris 16e (29 avenue Georges Mandel), Mimmo ne dit plus que la parcelle est en zone inondable.

Retour arrière : redéployer `copilot-chat` depuis le worktree `..\mimmoza-front-v2-integ12` (plan n° 12), ou à défaut
`..\mimmoza-front-v2-integ11` / un worktree de `ca222b45` :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ12
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Ménage du worktree : `cmd /c rmdir C:\Users\maigr\Dev\mimmoza-front-v2-chatfia\node_modules` (la jonction seulement) puis
`git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree remove ..\mimmoza-front-v2-chatfia`.

## 6. Récapitulatif pour Codex

```text
MISSION CHAT-FIABILITE-1 (Mimmoza, dépôt mimmoza-front-v2) — branche chat-fiabilite-1, partie de mpp-integration-12
(ac29efd5) + fusion de banc-fiabilite-1 (f468ca88, banc de fiabilité seulement). Fonctions de risques et _shared NON modifiés.
DÉFAUT 1 (FIA-R03) CORRIGÉ — copilot-chat/index.ts, buildRiskStudyBlock, ligne « Inondation » : avec un PPRI sur la
  commune, plus jamais « zone inondable ⚠️ (PPRI) ». PPRI au point → « dans le périmètre du PPRI au point testé (centre de
  la parcelle) — zone réglementaire à vérifier » ; PPRI non retourné au point → « PPRI sur la commune ; le point testé
  n'est pas dans son périmètre numérisé — à vérifier » ; point non testé → « PPRI sur la commune ; point non testé » ;
  GASPAR muet → « non disponible ». Arrêtés CatNat inondation dits « historique communal ». Garde « ne pas écrire « la
  parcelle est en zone inondable » ni « hors zone » » reprise de FIABILITE-CORR-1 § 6.
CONSTAT — risk-study géocode parcel_id seul / commune_insee seul au CENTRE DE LA COMMUNE (meta.location_source parcel /
  insee) : la ligne et la consigne PPRI le disent (« pas la parcelle ») au lieu de parler de la parcelle.
PASSE (même principe) — summarizeRisks : « Niveau de risque global … » reformulé sur couverture partielle, « Aucun risque
  majeur identifié » retiré avec PPRI / PPR / CatNat / couverture partielle (FIA-R07, R13 au vert) ; ligne Scores :
  « (sur M/N critères — couverture partielle) » ; score global null → « non calculé » au lieu de « renormalisé » ; feux de
  forêt = évaluation départementale ; summarizePprDedicated : consigne de portée jointe aux items parcelle_dans_perimetre
  d'un ppr-detail ancien (false = non retourné au point, pas une exclusion).
NON FAIT (décision d'Albé) — PPRI absent + arrêtés CatNat : la ligne reste « zone inondable ⚠️ » (mission : « comme
  aujourd'hui ») ; formulation proposée au journal § 1. FIA-R09 laissé à FIABILITE-CORR-1 (source). Bloc snapshot
  « Zone inondable : OUI ⚠️ » (~l. 10024) non traité.
BANC — avant 42 verts / 9 rouges ; après 45 / 6 (R03, R07, R13 verts, aucun vert rougi) ; essai fusionné avec
  fiabilite-corr-1 (c5c6d896) : 50 verts, 1 rouge (A06, interrupteur éteint), fusion propre. etat-reference.json : R03,
  R07, R13 → vert.
TESTS — chat-fiabilite-1.test.ts 11/11 (10 échouent sur l'ancien code) ; serveur 228 fichiers : 1 657 OK + 16 échecs
  d'environnement connus ; goldens registre 17/17, registre-integration 4/4, urbanisme 11/11, mission-carte 11/11 SANS
  régénération ; securite-p0-bilan 7/7 ; chat-risques-1 10/10 ; chat-qualite-1-risques 6/6 ; fiabilite.test.ts 5/5 ;
  banc historique 37/37 ; tsc copilot-chat 0 ; copie compacte 3 856 304 o (216 fichiers) < 4 Mo. Aucun « conforme ».
DÉPLOIEMENT — non fait (aucun push, aucun appel réel). Commandes et retour arrière : journal § 5.
```
