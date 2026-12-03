# RISQUES-3 — argiles Géorisques : corps vide lu comme du JSON (03/12/2026)

Branche `risques-3`, partie de `main` (a80acb32). Rien n'a été poussé ni déployé.

## Constat (production, 03/12, 17 h 15)
Pack express, mission à la carte, 29 avenue Georges Mandel, 75016 Paris. `risk-study-v1` v101 a journalisé deux fois :
`[ARGILES] Error: SyntaxError: Unexpected end of JSON input … at async fetchArgiles … at async Promise.all (index 3)`.
L'index 3 du `Promise.all` est bien `fetchArgiles(lat, lon)`.

## Cause exacte
- **L'adresse et les paramètres sont bons.** `GET https://georisques.gouv.fr/api/v1/rga?latlon=<lon>,<lat>` a été lu directement le 03/12 (outil de lecture web ; ni la VM ni le conteneur n'atteignent Géorisques) :
  - Ascain (-1.6214, 43.3486) → `{"codeExposition":"2","exposition":"Exposition moyenne"}` ;
  - Toulouse (1.4442, 43.6047) → `{"codeExposition":"2","exposition":"Exposition moyenne"}` ;
  - Montreuil (2.44, 48.86) → `{"codeExposition":"3","exposition":"Exposition forte"}` ;
  - Paris 16e (2.2836, 48.8635), Paris 11e (2.38, 48.86) et Paris 20e (2.399, 48.864) → **corps vide**.
- `fetchArgiles` faisait `if (!res.ok) return empty; … alea_rga(await res.json())`. Avec un 2xx sans corps, `res.json()` lève `SyntaxError: Unexpected end of JSON input`. Le `catch` renvoyait `inconnu / no_data` : il n'y avait donc pas de faux « aléa nul » dans `risk-study-v1`, mais l'erreur était journalisée et le motif perdu.
- La carte d'exposition RGA (couche officielle reprise par Esri, champ ALEA) ne contient que des zones **Faible, Moyen et Fort**. Un point hors de ces zones semble donc renvoyer un corps vide. Cela **ne prouve pas** l'absence d'aléa : la donnée est traitée comme **non disponible**.
- **Reste à vérifier en réel :** le statut HTTP exact de la réponse vide (200 à corps vide ou 204). L'outil de lecture web ne montre pas les en-têtes. Le correctif traite les deux cas.
- La documentation officielle (`https://www.georisques.gouv.fr/doc-api`, page dynamique) n'a pas pu être lue. data.gouv.fr indique « Documentation machine (OpenAPI) manquante ». Les constats ci-dessus viennent donc d'appels réels, pas de la documentation.

### Défauts voisins trouvés pendant la lecture
- **`risks-refresh-v1`** (dossier banque, via `banque-operation-enrich-v1`) :
  - l'aléa argiles était **écrit en dur à « faible »**, sans aucun appel à Géorisques ;
  - l'ICPE était interrogée par `lat=&lon=`, que l'API **ignore** : 139 110 installations de toute la France sont renvoyées, contre 92 avec `latlon=2.2836,48.8635&rayon=1000` (constaté le 03/12). Le risque industriel valait donc toujours « moyen ».
- **`marchand-risques-v1`** : toute source muette (ICPE, SIS, cavités, mouvements de terrain, CatNat, risques GASPAR) devenait « 0 recensé » puis « non concerné ».
- **`banque-risques-v1`** : un 200 à corps vide était compté comme une réponse, ce qui donnait « 0 arrêté CatNat » et « Aucun PPR identifié ».

## Correctifs (AVANT → APRÈS)
**Nouveau module** `supabase/functions/_shared/georisques/lecture.ts`, sans dépendance :
- `lireReponseGeorisques(res)` lit d'abord le texte, puis distingue `http` (statut hors 2xx), `vide` (204 ou corps blanc), `non_json` (HTML…) et sinon `ok` avec le JSON. Elle ne lève jamais d'exception.
- `lireGeorisques(url, {timeoutMs, fetchImpl})` fait l'appel et la lecture ; un échec réseau ou un délai dépassé donne le motif `reseau`.
- `phraseNonDisponible(l, sujet)` produit « … : non disponible (Géorisques n'a renvoyé aucune valeur pour ce point) — à vérifier, ce n'est pas une absence de risque. »
- `statutEffectif(l)` : un 2xx sans JSON exploitable donne 0.

**`risk-study-v1/georisques.ts`** : `argilesDepuisLecture(l)` et `niveauArgiles(libelle)`. Une donnée non disponible donne `risk_level 'inconnu'`, `niveau_alea null`, `disponible:false`, `motif_indisponible` et `detail` ; « nul » n'est retenu que si Géorisques écrit ce libellé.

**`risk-study-v1/index.ts`**
```ts
// AVANT
const res = await fetch(urlsRiskStudy.rga(lat, lon), { signal: AbortSignal.timeout(8000) });
if (!res.ok) return empty;
const niveau = alea_rga(await res.json());
// APRÈS
const argiles = argilesDepuisLecture(await lireGeorisques(urlsRiskStudy.rga(lat, lon), { timeoutMs: 8000 }));
if (!argiles.disponible) console.warn("[ARGILES] non disponible :", argiles.motif_indisponible, argiles.detail);
return argiles;
```
- Même lecture pour CatNat, PPR (3 familles), radon, ICPE, SIS, cavités, mouvements de terrain et sismicité. Pour l'ICPE, les cavités et les mouvements, une réponse sans tableau `data` donne « indisponible » et non « aucune ». Le format `data` a été confirmé le 03/12 pour `/cavites` et `/mvt`.
- `ArgilesData` reçoit quatre champs optionnels : `code_exposition`, `disponible`, `motif_indisponible` et `detail`. Le détail de la catégorie géotechnique devient `niveau_alea || detail`.

**`marchand-risques-v1/index.ts`**
- `safeFetch` passe par `lireGeorisques` (AVANT : `await resp.json()`). Chaque fetch renvoie `disponible`.
- `buildRisks` : une source muette donne `level "inconnu"` et « Non disponible (Géorisques n'a pas fourni la donnée) — à vérifier… » (AVANT : « non concerné », « 0 … recensés »).
- La justification nomme les données non disponibles.
- Clé de cache `v: 2`, et un résultat incomplet n'est plus mis en cache.

**`risks-refresh-v1/index.ts`**
- `fetchJsonWithRetryDetailed` : `lireReponseGeorisques` remplace `r.json()`. Un corps vide n'est plus pris pour une panne réseau ni réessayé.
- ICPE : `installations_classees?lat=&lon=` → `urlsRiskStudy.icpe` (`latlon=lon,lat&rayon`).
- Nouvel appel `rga`. Le résumé reçoit `flags.argiles`, `levels.argiles` et `argiles {niveau_alea, disponible, detail}`.
- `clay_shrinkage` : `"faible"` en dur → niveau lu sur `/rga`, sinon `"inconnu"`.
- `industrial` : une ICPE muette donne `"inconnu"` (AVANT : `"faible"`).

**`banque-risques-v1/index.ts`**
- La boucle Géorisques passe par `lireGeorisques`, avec `statutEffectif` : un 2xx vide est noté 0. Les champs `http_status` et `indisponibles` sont ajoutés.
- `ensure` et les clés `ppr_*` exigent un résultat non nul.
- Clé de cache `v: 9`.

`_shared/urbanisme/risques.ts` : aucun appel réseau, rien à changer. Quand Géorisques ne donne pas `niveau_alea`, la synthèse écrit déjà « non vérifié — Donnée non renvoyée par Géorisques pour ce point. » (test ajouté).

## Ce que voit l'utilisateur quand l'aléa argiles est indisponible
- **Synthèse d'urbanisme** : ligne argiles « non vérifié », jamais « non constaté ». C'est correct.
- **Mission à la carte (M04)** : la ligne « argiles : niveau risque = inconnu ». Rien n'indique « aucun ».
- **Chat** (`copilot-chat/index.ts`, NON modifié ici) : `summarizeRisks` ne relaie que `niveau_alea` et `risk_level`. La liste de faits n'écrit la ligne argiles que si `niveau_alea != null`. L'aléa indisponible est donc **tu**, et le modèle peut le prendre pour une absence. **Changement à faire par l'agent du chat :**
  - dans `faits.argiles`, ajouter `disponible: data.argiles?.disponible ?? null` et `detail: data.argiles?.detail ?? null` ;
  - après `if (f.argiles?.niveau_alea != null) faits.push(...)`, ajouter `else faits.push("Retrait-gonflement argiles : NON DISPONIBLE (Géorisques n'a renvoyé aucune classe d'exposition pour ce point) — ne pas écrire « aléa nul », « aucun » ni « faible » ; à vérifier sur georisques.gouv.fr")`.
- **Dossier banque** : `risks-refresh-v1` affiche « Retrait-gonflement argiles : inconnu » et la justification « niveau inconnu (donnees indisponibles) », au lieu d'un « faible » inventé.

## Tests (VM, Node + adaptateur deno-node)
- **Nouveau** `_shared/georisques/lecture.test.ts` : 4/4.
  - reproduction de la cause : `new Response('').json()` lève « Unexpected end of JSON input » ;
  - corps vide 200, blancs, 204, 404, HTML 200 et 502, JSON valide ;
  - réseau en échec ;
  - phrases sans « aucun », « nul » ni « conforme » ;
  - `statutEffectif`.
- **Nouveau** `risk-study-v1/argiles-risques3.test.ts` : 6/6.
  - argiles en corps vide, 204, 404, HTML, `{}` ;
  - JSON réels (Ascain moyen, Montreuil fort, faible) ;
  - aucun `.json()` nu dans les 8 fetch de risk-study, ni dans `safeFetch` (marchand) ni dans `fetchJsonWithRetryDetailed` (risks-refresh) ; banque passe par `lireGeorisques` ;
  - risks-refresh interroge `rga`, n'écrit plus les argiles en dur et n'utilise plus `?lat=` ;
  - marchand : `disponible: false` et `inconnu` ;
  - synthèse : `non_verifie`.
- **Échec sur l'ancien code (a80acb32), vérifié :**
  - le fichier `argiles-risques3.test.ts` échoue à l'import (`argilesDepuisLecture` absent) ;
  - les mêmes contrôles de source, rejoués sur `git show a80acb32:…`, trouvent `.json()` nu dans les 8 fetch de risk-study, dans `safeFetch` de marchand et dans risks-refresh, `?lat=` pour l'ICPE, les argiles en dur et aucun `lireGeorisques` dans banque.
- **Non-régression :** `risk-study-v1/georisques.test.ts` 3/3, `ppr-detail-v1/logique.test.ts` 3/3, `_shared/urbanisme/risques.test.ts` 6/6, `rejeu.test.ts` 4/4, `risques-v1/logique.test.ts` 2/2.
- **tsc** (strict, avec une cale pour `Deno` et les imports https) sur les 4 `index.ts`, `lecture.ts` et `georisques.ts` : 0 erreur.
- **Non fait :** suite serveur complète ; `deno check` (Deno absent de la VM).

## Déploiement (avec l'accord d'Albé)
`copilot-chat` n'est pas touché. Fonctions à déployer : `risk-study-v1`, `marchand-risques-v1`, `risks-refresh-v1`, `banque-risques-v1`. Aucun secret, aucune migration.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout risques-3
foreach ($f in "risk-study-v1","marchand-risques-v1","risks-refresh-v1","banque-risques-v1") { npx supabase functions deploy $f --project-ref fwvrqngbafqdaekbdfnm --yes; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT sur $f"; break } }
```
(Sortie non redirigée : la CLI 3.5 peut demander une confirmation.)

## Retour arrière
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git checkout main
foreach ($f in "risk-study-v1","marchand-risques-v1","risks-refresh-v1","banque-risques-v1") { npx supabase functions deploy $f --project-ref fwvrqngbafqdaekbdfnm --yes; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT sur $f"; break } }
```
Les caches `api_cache` (marchand v1 → v2, banque v8 → v9) changent seulement de clé. Après un retour arrière, les anciennes entrées sont relues telles quelles.

## Essai réel à faire
1. **Paris** : pack express ou chat, « Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? ».
   - Attendu : plus aucun `[ARGILES] Error` dans les journaux de `risk-study-v1`, mais `[ARGILES] non disponible : vide …` ;
   - noter le statut affiché (« HTTP 200 » ou « HTTP 204 ») : c'est le point encore à vérifier ;
   - l'aléa argiles est « inconnu / non disponible », jamais « nul ».
2. **Ascain** : « Et les risques naturels sur la parcelle AI 0001 à Ascain ? ». Attendu : argiles « Exposition moyenne » (code 2), niveau moyen.
3. **Dossier banque** (si un dossier d'essai existe) : relancer l'enrichissement. Attendu : argiles lues (ou « inconnu »), ICPE comptée autour du point (quelques dizaines, pas 100).

## Récapitulatif pour Codex
```
RISQUES-3 (branche risques-3, partie de main a80acb32) — Mimmoza, Edge Functions Supabase de risques.
Cause : GET https://georisques.gouv.fr/api/v1/rga?latlon=<lon>,<lat> renvoie un CORPS VIDE hors des zones d'exposition RGA
(constaté le 03/12 pour Paris 16e, 11e et 20e ; Ascain, Toulouse et Montreuil renvoient {"codeExposition":"2|3","exposition":"Exposition …"}).
fetchArgiles (risk-study-v1) faisait res.json() → SyntaxError « Unexpected end of JSON input ». Statut exact du corps vide (200 ou 204) : à confirmer.
Correctif :
- nouveau supabase/functions/_shared/georisques/lecture.ts : lireReponseGeorisques / lireGeorisques (motifs http | vide | non_json | reseau,
  jamais d'exception), phraseNonDisponible, statutEffectif (2xx sans JSON = 0) ;
- risk-study-v1/georisques.ts : argilesDepuisLecture → indisponible = risk_level 'inconnu', disponible:false, detail « non disponible … » ;
- risk-study-v1 : les 8 fetch Géorisques passent par lireGeorisques ;
- marchand-risques-v1 : safeFetch défensif ; source muette = « inconnu » / « Non disponible » (plus « non concerné » ni « 0 ») ; cache v2,
  pas de cache si incomplet ;
- risks-refresh-v1 : lecture défensive, argiles lues sur /rga (AVANT « faible » en dur), ICPE par latlon (lat=&lon= était ignoré :
  139 110 résultats), ICPE muette = inconnu ;
- banque-risques-v1 : lireGeorisques + statutEffectif, ensure exige un résultat non nul, cache v9.
Tests : _shared/georisques/lecture.test.ts 4/4, risk-study-v1/argiles-risques3.test.ts 6/6 ; non-régression risques verte ; tsc ciblé 0.
À faire côté copilot-chat (non touché) : relayer argiles.disponible/detail et écrire « NON DISPONIBLE » quand niveau_alea est null.
Déploiement : risk-study-v1, marchand-risques-v1, risks-refresh-v1, banque-risques-v1 (npx supabase functions deploy <f> --project-ref fwvrqngbafqdaekbdfnm --yes).
```
