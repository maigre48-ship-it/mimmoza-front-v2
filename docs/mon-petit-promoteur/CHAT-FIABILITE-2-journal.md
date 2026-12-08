# CHAT-FIABILITE-2 — journal (07/12/2026)

Branche `chat-fiabilite-2`, partie de `main` (3a1bc1c5, mise en production 13). Trois commits :
`cb02d55d` (banc : dix cas, rouges sur main), `65cd18bd` (correctifs), `59c415f2` (tests, câblage, référence du banc).
Changements LOCALISÉS : deux modules nouveaux (`copilot-chat/agent/parcelle-reference.ts`, `copilot-chat/agent/sources-marche.ts`),
points d'appel courts dans `copilot-chat/index.ts`, `_shared/marche/blocEtudeMarche.ts` + `etudeMarche.ts`,
une ligne de `agent/mission-carte-reels.ts`, `src/spaces/copilot/document/documentModele.ts`. Aucun reformatage,
aucun prompt système fixe modifié, aucun golden régénéré.

## 1. Constats et causes trouvées (lecture seule en base et dans les journaux de fonctions, 07/12 17 h 51 – 17 h 56)

| # | Constat | Cause trouvée |
|---|---|---|
| 1a | Paris : carte Risques « Aucune parcelle vérifiée … À LA COMMUNE » | Le modèle a bien passé `parcel_id: 75116000DT0032`, mais le centre cadastral a échoué : journaux « `[cadastre] 0 feature numero=0032` » puis « HTTP 400 numero=32 ». API Carto ne trouve pas un IDU d'arrondissement (751xx) interrogé avec `code_insee=75116` (la parcelle rendue par API Carto porte `code_insee: 75056`). `pointVerifie` n'avait pas d'autre point vérifié. |
| 1b | Paris : carte PPR « Aucune coordonnée fournie » | Entrée réelle `{lat, lng, commune: "Paris", code_insee: "75056"}` : AUCUN identifiant ; les lat/lng du modèle sont (à raison) ignorés depuis MEP5-CORR. La parcelle résolue dans le même tour n'était reprise nulle part. |
| 1c | Saint-Cloud : « Rayon centré sur le centre de la commune (aucune parcelle ni coordonnée transmise) » | Le modèle a passé `parcel_id: 92064000AC0030`, mais `dvf-comparables-v1` **ignore `parcel_id`** (seuls lat/lon/commune_insee sont lus) et `toolDvfComparables` ne transmettait que des lat/lng éventuels. |
| 2 | « 200 m² hors de la tranche (12 m² à 250 m²) » | Phrase du MODÈLE, amorcée par le bloc `trancheSurface` (« ne pas extrapoler hors de la tranche… ») et la consigne de `etudePourChat` : aucune position n'était calculée par le code. |
| 3 | « comparables proches de votre adresse … 96 m » | Conséquence de 1c (distances mesurées depuis le centre de la commune), et aucune donnée ne disait d'où sont mesurées les distances. |
| 4 | Carte « Aucune donnée FiLoSoFi pour 92064 » / texte « 57 540 € [INSEE Filosofi] » ; carte 100/100 / texte 95/100 | **Pas d'invention : mélange de champs.** 57 540 € vient de `insee_socioeco_communes` (repli `revenu_median_source = 'socioeco'`, ligne millésimée FILOSOFI 2021) alors que l'avertissement ne parle que de la table FiLoSoFi détaillée. 100 = `scores.environnement` (pilier « Équipements / services » de la carte, BPE + bonus) ; 95 = `equipements_bpe.score`, score BPE BRUT avant bonus. |
| 5 | Bulle : annonce de travail puis « Ouvrir le document ▸ 4 sections » | La réponse finale existe bien (messages relus : 4 505 et 4 696 caractères). Sur le code de main, le résumé de la bulle vaut « Je complète avec le détail des PPR applicables sur la commune. » (Paris : « je complète » n'était pas reconnu comme annonce) et « Voici l'analyse complète des risques naturels… » (Ascain : phrase de présentation). Le libellé exact vu en production (« Je commence… », « Je lance… ») peut venir d'un site antérieur au filtre de CHAT-QUALITE-1 : non vérifié. |
| 6 | Montreuil : « Je dispose déjà des données de risques pour la parcelle d'Ascain. » | Le rappel « DONNÉES DÉJÀ OBTENUES » dit « utilise-les directement » sans dire de les taire pour un autre lieu. |

## 2. Correctifs (blocs AVANT → APRÈS)

**Parcelle de référence** (`agent/parcelle-reference.ts`, nouveau). Une parcelle résolue SÛREMENT par
`get_parcelle_depuis_adresse` (statut ok, précision `housenumber`, score BAN ≥ 50, parcelle trouvée) devient la
référence des outils de lieu (risques, PPR, DVF, étude de marché, zonage, prescriptions, servitudes, PLU, synthèse
urbanisme, bruit, monuments). Même tour : prioritaire sur la parcelle ouverte. Tour précédent (lu en base,
`copilot_tool_calls`, 30 derniers appels) : seulement sans parcelle ouverte, si le dernier tour qui a désigné un lieu
l'a résolue sûrement et n'a demandé aucun autre identifiant. Jamais si l'entrée désigne un autre lieu (autre IDU,
autre code commune — arrondissements de Paris, Lyon, Marseille assimilés —, autre commune, autre code postal, autre
numéro). Une adresse non confirmée dans le tour (voie sans numéro) ANNULE la référence. L'identifiant (et le point
d'adresse si aucune coordonnée) n'est ajouté que dans les propriétés déclarées par le schéma ; la sortie porte
`data.parcelle_reference = { idu, origine, adresse, ajoute, source }`.

`index.ts`, `executeToolBrut` — AVANT : l'aiguillage directement. APRÈS :
```ts
): Promise<ToolResult> {
  const proprietes = Object.keys((TOOLS.find((t) => t.name === name)?.input_schema …)?.properties ?? {});
  return await executerAvecParcelleReference(name, input, ctx, proprietes, (entree) => executeToolLieu(name, entree, ctx, auth, missionUserId));
}
async function executeToolLieu(…) {   // ancien corps, inchangé
```
(`executeTool` garde sa forme, vérifiée par `securite-p0-bilan` et `registre-integration`.)

`pointVerifie` — AVANT : centre cadastral, sinon parcelle ouverte, sinon rien. APRÈS (ajout après l'échec du centre) :
```ts
const pa = pointAdresseDeLaParcelle(ctx, idu);   // même IDU que la parcelle résolue par l'adresse
if (pa) return { lat: pa.lat, lon: pa.lon, origine: 'adresse_dans_parcelle', idu };
```
Le point d'adresse BAN est DANS la parcelle (c'est par lui qu'elle a été trouvée) ; jamais des coordonnées du modèle.
`mission-carte-reels.ts` dit « Mesure au point d'adresse situé dans la parcelle … (centre cadastral indisponible) ».

`parcelCentroidDetaille` — APRÈS : pour un IDU 751xx / 6938x / 132xx sans résultat, second essai
`code_insee=<commune>&code_arr=<arrondissement>` (**à confirmer en production**, aucun appel réel ici).

`traiterRequete` — APRÈS : `const appelsLieu = lireAppelsLieu(getAdmin(), conversationId);` lancé avant le
`Promise.all` existant, puis `retenirParcelleConversation(effectiveContext, await appelsLieu);` (lecture seule, jamais bloquante).

**DVF** — `toolDvfComparables` AVANT : `lat: ref.lat ?? undefined, lon: ref.lng ?? undefined`. APRÈS :
```ts
const pv = await pointVerifie(input, ctx);
lat: pv?.lat ?? ref.lat ?? undefined, lon: pv?.lon ?? ref.lng ?? undefined,
const surfaceBien = surfaceBienDuMessage(brutCtx.message_utilisateur) ?? (typeof ctx.surface === 'number' ? ctx.surface : null);
const s = summarizeDvfDedicated(raw, { surfaceBien });   // + data.point_origine
```
`blocEtudeMarche.ts` : `positionSurfaceBien(stats, surface)` → `{ position: dans_la_tranche | sous_la_tranche |
au_dessus_de_la_tranche, ventesComparables (±25 %), bornesComparables, texte }` par type ; `distancesMesureesDepuis`
(« depuis le centre de la commune, pas depuis l'adresse du bien » / « depuis le point du bien ») ; consigne complétée
(reprendre le verdict calculé ; « proches de votre adresse » interdit si le centre n'est pas le bien).
Exemple Saint-Cloud : « La surface du bien (200 m²) est DANS la tranche des ventes (12 m² à 250 m², surface médiane
69 m²) ; N ventes de surface comparable (150 m² à 250 m², ±25 %) sur T. Le prix médian reflète surtout des surfaces
proches de 69 m² : peu représentatif d'un bien de 200 m². » `etudeMarche.ts` : `StatsType.surfacesVentes` (surfaces
arrondies, triées) pour ce comptage. **Tant que `dvf-comparables-v1` n'est pas redéployée (et pour les études en
cache), le nombre est dit « non calculé »** ; la position dans / hors tranche est calculée dans tous les cas.
`summarizeDvfDedicated` garde sa ligne historique (`etudePourChat(root.etude)`) et ajoute la version avec surface.

**Étude de marché** (`agent/sources-marche.ts`, `clarifierSourcesMarche`, appliqué dans `toolEtudeMarche`).
AVANT (sortie réelle) : `avertissements: ["Aucune donnée FiLoSoFi pour la commune 92064", …]`, `revenu_median: 57540`,
`equipements_bpe.score: 95`, `scores.environnement: 100`. APRÈS : avertissement « Table FiLoSoFi détaillée sans
ligne pour la commune 92064 : le revenu médian (57 540 €) vient de la base socio-économique communale INSEE. » (la
carte ne se contredit plus) ; `revenu_median_source_libelle` ; `equipements_bpe.score_libelle` (« score BPE brut
(avant bonus) ») ; `a_citer.equipements_services = { valeur: 100, … }`, `a_citer.revenu_median` avec sa source ;
`regle_citation` : « Ne cite que des valeurs présentes dans cette sortie, chacune avec la même source … ».

**Autre lieu** — rappel « DONNÉES DÉJÀ OBTENUES » : ligne `REGLE_AUTRE_LIEU` ajoutée (« … ne mentionne pas ces
données ni ce lieu : n'écris pas « je dispose déjà des données de … » pour un autre lieu … »). Bloc dynamique :
aucun golden concerné.

**Bulle** (`documentModele.ts`). Annonces reconnues en plus : « je complète », « je poursuis », « j'enchaîne »,
« je dois d'abord ». `resumeChat` AVANT : 1er paragraphe de la conclusion. APRÈS : la conclusion si elle commence par
du contenu ; sinon la section de l'essentiel (« Ce qu'il faut retenir », « En bref », « Synthèse »…) ; sinon le
premier paragraphe qui n'est ni annonce ni présentation (« Voici l'analyse … » sans « : » de contenu ; « Voici votre
dossier banque … : le financement … » reste un résumé valable, test CHAT-QUALITE-1 inchangé).
Paris APRÈS : « Aucun score global de sécurité n'est calculable, faute de données … » ; Ascain : « Le signal dominant
est l'**inondation** … ».

## 3. Banc de fiabilité AVANT / APRÈS (VM, Node 22, hors ligne)

Dix cas ajoutés (`FIA-C01` à `FIA-C10`, fixtures réelles `fixtures/production-0712.ts`), deux questions du mode
réel (`FIA-Q21` Saint-Cloud, `FIA-Q22` Montreuil après Ascain ; non lancées).

| | Total | Verts | Rouges | N/T |
|---|---|---|---|---|
| main (3a1bc1c5), cas existants | 57 | 53 | 1 (A06) | 3 |
| main + nouveaux cas (commit cb02d55d) | 67 | 53 | 11 (A06 + C01…C10) | 3 |
| branche (59c415f2) | 67 | **63** | 1 (A06, interrupteur éteint) | 3 |

Aucun vert n'a rougi. `etat-reference.json` : C01 à C10 → vert.

## 4. Tests exécutés (VM)

| Suite | Résultat |
|---|---|
| `copilot-chat/chat-fiabilite-2.test.ts` (nouveau, 13 tests) | 13/13 ; sur l'ancien code : échec (modules absents) |
| `src/spaces/copilot/document/chatFiabilite2.test.ts` (nouveau, 4 tests) | 4/4 ; avec le `documentModele.ts` de main : 0/4 |
| Serveur : 236 fichiers `supabase/functions/**/*.test.ts`, un processus par fichier | **1 700 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 dont conception-c9, extractionPdf, agent-action-envoyer-v1, interior-architect-v1 ×4) |
| Goldens SANS régénération | registre-golden 17/17, urbanisme-golden 11/11, mission-carte-golden 11/11, registre-integration 4/4 ; `__golden__` inchangé |
| securite-p0-bilan | **7/7** |
| Banc `fiabilite.test.ts` | 5/5 ; banc historique `evals/copilot/*.test.ts` 40/40 |
| Front (236 fichiers node --test, par lots) | aucun échec lié à la branche ; **21 échecs d'environnement** (esbuild : binaire Windows du `node_modules` partagé, `generateBinPath`) ; 2 fichiers lents non menés à terme dans la limite de 175 s de la VM (`conceptionLogique.test.ts`, `chiffrageBilanChat.test.ts`, qui n'importent rien de modifié) ; `responseExport` 9/9 (127 s), `rapportExport` 10/10 (160 s). **« 0 échec » non atteint dans la VM pour ces raisons d'environnement** : à relancer sous Windows (`npm test`). |
| tsc `copilot-chat` (`__outils__/tsc/tsconfig.index.json`) | **0 erreur** |
| Copie compacte | 218 fichiers, **3 880 414 o** < 4 Mo (`taille-fonction --max 4000000` code 0) |
| Mot banni du produit (voir MOTS_BANNIS du banc) | absent des lignes ajoutées (hors le test de garde qui l'interdit) |

Non exécutés : ESLint, appels réels (mode réel du banc), navigateur, essai API Carto `code_arr`.

## 5. Fonctions à redéployer

1. `copilot-chat` (obligatoire pour les constats 1 à 4 et 6).
2. `dvf-comparables-v1` (facultatif : sans elle, le nombre de ventes de surface comparable est dit « non calculé » ;
   la position dans / hors tranche et l'origine des distances marchent déjà).
3. Site (Vercel) pour la bulle (constat 5).

## 6. PowerShell (Albé)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-chatfia2 chat-fiabilite-2
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-chatfia2\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-chatfia2
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/chat-fiabilite-2.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/copilot-chat/agent/marche1-chat.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts --detail
npm test
```
Déploiement (seulement sur décision d'Albé) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-chatfia2
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions deploy dvf-comparables-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
```
Vérification dans le chat : « Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? » → cartes Risques et
PPR testées au point (plus « à la commune ») ; « étude de marché DVF pour un grand appartement de 200 m², 6 parc de la
Bérengère, Saint-Cloud » → rayon centré sur la parcelle, « DANS la tranche », revenu médian dit « base
socio-économique », équipements 100/100. Retour arrière : redéployer `copilot-chat` depuis un worktree de `3a1bc1c5`
(mêmes commandes). Ménage : `cmd /c rmdir ..\mimmoza-front-v2-chatfia2\node_modules` puis
`git worktree remove ..\mimmoza-front-v2-chatfia2`.

## 7. Récapitulatif pour Codex

```text
MISSION CHAT-FIABILITE-2 (Mimmoza, dépôt mimmoza-front-v2) — branche chat-fiabilite-2 depuis main 3a1bc1c5 (MEP-13).
Commits : cb02d55d (banc, 10 cas rouges sur main), 65cd18bd (correctifs), 59c415f2 (tests, câblage, référence), + journal.
CAUSES (lecture seule base + journaux) — Paris : IDU d'arrondissement 75116… introuvable par API Carto (« 0 feature »),
  PPR appelé sans identifiant ; Saint-Cloud : dvf-comparables-v1 ignore parcel_id ; « hors de la tranche » écrit par le
  modèle sans verdict calculé ; 57 540 € = base socio-économique (repli), 95 = score BPE brut vs 100 = scores.environnement
  (mélange de champs, pas d'invention) ; bulle : « je complète » non reconnu, « Voici l'analyse » pris pour résumé ;
  rappel des données déjà obtenues sans règle « autre lieu ».
CORRECTIFS — agent/parcelle-reference.ts : parcelle résolue sûrement par l'adresse (ce tour ; tour précédent si rien ne
  l'annule) ajoutée aux entrées des outils de lieu (schéma seulement), jamais pour un autre lieu ni une voie sans numéro ;
  data.parcelle_reference trace la source ; câblé dans executeToolBrut (aiguillage renommé executeToolLieu, inchangé).
  pointVerifie : repli « adresse_dans_parcelle » (point BAN de la parcelle résolue) ; API Carto : second essai code_arr.
  DVF : point vérifié transmis ; positionSurfaceBien (dans/hors tranche, ventes ±25 %) + distancesMesureesDepuis + consigne ;
  StatsType.surfacesVentes. agent/sources-marche.ts : avertissement FiLoSoFi cohérent, sources libellées, a_citer, règle de
  citation. REGLE_AUTRE_LIEU dans le rappel. documentModele.resumeChat : essentiel au lieu de l'annonce / présentation.
BANC — main 53 verts / 1 rouge (+10 nouveaux rouges) → branche 63 verts / 1 rouge (A06), aucun vert rougi.
TESTS — chat-fiabilite-2 13/13, chatFiabilite2 4/4 (rouges sur l'ancien code) ; serveur 236 fichiers : 1 700 OK + 16
  échecs d'environnement connus ; goldens SANS régénération ; securite-p0-bilan 7/7 ; fiabilite.test 5/5 ; banc historique
  40/40 ; tsc copilot-chat 0 ; copie compacte 3 880 414 o < 4 Mo. Front : 21 échecs esbuild (environnement VM) + 2 fichiers
  lents non terminés → relancer npm test sous Windows.
À REDÉPLOYER (sur décision d'Albé) : copilot-chat ; dvf-comparables-v1 (comptage des ventes comparables) ; site (bulle).
À CONFIRMER EN PRODUCTION : essai API Carto code_arr pour Paris.
```
