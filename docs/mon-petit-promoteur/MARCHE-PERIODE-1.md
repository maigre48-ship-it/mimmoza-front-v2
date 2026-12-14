# MARCHE-PERIODE-1 — période des ventes DVF dans l'étude de marché, zonage ABC des arrondissements PLM, diagnostic DVF / SmartScore

Branche `marche-periode-1`, partie de `1d7ffa5e` (MEP 29). Agent MARCHE-PERIODE-1, 14/12/2026.
Rien de poussé, de déployé ni d'appliqué ; aucune écriture en base (lectures SQL et journaux seulement).

## 1. Période couverte des ventes DVF (market-study-investisseur-v1 / market-study-promoteur-v1 / copilot-chat)

### Constat
Essai du 14/12 (Ascain) : 128 ventes, médiane 4 931 €/m², et « Période exacte : non fournie dans la sortie tronquée ».
Relu en base (vue `dvf`, 64/65, filtre 500–25 000 €/m², depuis le 14/12/2024) : 128 ventes, du **15/01/2025** au **26/06/2026**,
médiane 4 931 €/m², `dvf_date_max()` = 30/06/2026.

Deux causes :
- les deux études ne donnaient que `fenetre_label` (« 24 derniers mois »), jamais les dates des ventes ;
- au tour suivant, le rappel des outils (`buildPriorToolResultsBlock`) coupe chaque sortie à **900 caractères**
  (`PRIOR_RESULT_MAX_CHARS`) ; le bloc `marche_dvf` du résumé arrive après `meta.perimetres` (≈ 2 Ko) : il est coupé.

### Correctif
- Nouveau module pur `supabase/functions/_shared/marche/periodeDvf.ts` : `periodeCouverteDvf(ventes, { baseDateMax, fenetreLabel })`
  (dates min/max des ventes RETENUES, sinon fraîcheur de la base), `lireDvfDateMax(client)` (RPC `dvf_date_max`, jamais bloquante),
  interrupteur `COPILOT_ETUDE_MARCHE_PERIODE` (« actif » seulement).
- Les deux études : interrupteur allumé → `core.dvf.periode_couverte` en **première clé** du bloc DVF ; RPC lancée en parallèle.
  Éteint : aucune requête ni clé de plus (empreintes mep-27 / mep-28 inchangées, vérifiées).
- copilot-chat, `summarizeMarketStudy` seulement : si `core.dvf.periode_couverte` existe, `periode_dvf` devient la **première clé** de `data`
  (survit à `etudeMarcheSegmentee`, à `clarifierSourcesMarche`, et au rappel de 900 caractères). Sinon rien ne change.

Forme (Ascain, valeurs de la base) :
```json
"periode_couverte": {
  "libelle": "ventes DVF du 15/01/2025 au 26/06/2026 (fenêtre : 24 derniers mois ; base DVF à jour au 30/06/2026)",
  "du": "2025-01-15", "au": "2026-06-26", "base_a_jour_au": "2026-06-30", "source": "ventes_retenues"
}
```
Aucune vente : `{ "libelle": "aucune vente retenue ; base DVF à jour au 30/06/2026", "du": null, "au": null, "source": "base_dvf", … }`.

### AVANT / APRÈS

market-study-investisseur-v1/index.ts (même schéma dans market-study-promoteur-v1, fenêtre « 24 derniers mois ») :

AVANT
```ts
  try {
    const supabase = getSupabaseClient();

    // Calcul des bornes temporelles dynamiques
```
APRÈS
```ts
  try {
    const supabase = getSupabaseClient();
    // MARCHE-PERIODE-1 : interrupteur allumé → fraîcheur de la base (dvf_date_max) lue en parallèle, jamais bloquante ;
    // éteint : aucune requête de plus, sortie identique.
    const periodeActive = periodeDvfActive((k) => Deno.env.get(k));
    const dateMaxP = periodeActive ? lireDvfDateMax(supabase) : null;

    // Calcul des bornes temporelles dynamiques
```
AVANT
```ts
    if (resPrincipal.error || !resPrincipal.data?.length) return empty;
```
APRÈS
```ts
    if (resPrincipal.error || !resPrincipal.data?.length) {
      // MARCHE-PERIODE-1 : aucune vente retenue → la période dit au moins jusqu'où va la base.
      return periodeActive ? { periode_couverte: periodeCouverteDvf([], { baseDateMax: await dateMaxP }), ...empty } : empty;
    }
```
AVANT
```ts
    return {
      // MARCHE-DONNEES-1 : nombre de ventes sur lequel portent médiane,
```
APRÈS
```ts
    return {
      // MARCHE-PERIODE-1 (interrupteur allumé) : EN TÊTE, court — une sortie tronquée le garde.
      ...(periodeActive ? {
        periode_couverte: periodeCouverteDvf(data as Array<{ date_mutation?: unknown }>, {
          baseDateMax: await dateMaxP,
          fenetreLabel: fenetreElargie ? "tout l'historique disponible (moins de 10 ventes sur 24 mois)" : `${DVF_FENETRE_MOIS} derniers mois`,
        }),
      } : {}),
      // MARCHE-DONNEES-1 : nombre de ventes sur lequel portent médiane,
```
(+ import de `periodeDvf.ts`, + champ facultatif `periode_couverte?: PeriodeCouverteDvf` dans `DvfData`.)

copilot-chat/index.ts, `summarizeMarketStudy` :

AVANT
```ts
  return {
    status: 'ok',
    data: {
      convention_scores: 'Scores sur 100 : un score élevé est POSITIF.',
```
APRÈS
```ts
  return {
    status: 'ok',
    data: {
      // MARCHE-PERIODE-1 : période des ventes DVF EN TÊTE (le rappel des outils coupe chaque sortie à 900 caractères) ;
      // présente seulement si la fonction d'étude l'a fournie (interrupteur serveur allumé) — sinon rien ne change.
      ...(dvf?.periode_couverte && typeof dvf.periode_couverte === 'object'
        ? { periode_dvf: pick(dvf.periode_couverte, ['libelle', 'du', 'au', 'base_a_jour_au']) }
        : {}),
      convention_scores: 'Scores sur 100 : un score élevé est POSITIF.',
```
Aucun golden ni assertion existante modifiés ; aucun golden ne change (registre, prompts, empreintes mep-27 / mep-28 : verts).

## 2. zonage-abc-v1 : arrondissement PLM → zonage de la commune

### Constat
« Zonage ABC introuvable pour Paris 16e arrondissement (code INSEE 75116) ». La table `zonage_abc` est communale : 75056 Paris (Abis),
69123 Lyon (A), 13055 Marseille (A), **aucun** code d'arrondissement (relu le 14/12).
La version DÉPLOYÉE (v67, publiée depuis le dépôt Mimmoza_backend) n'a que le repli commune → arrondissements : 75116 lu, absent, fin.
Le dépôt (commit 43f3477c du 07/08, « Correctifs A et B ») contenait déjà un repli inverse, jamais déployé.

### Correctif
Arrondissement PLM (75101–75120, 69381–69389, 13201–13216) : lecture de la **commune en premier** (une requête), repli **dit** :
« Paris 16e arrondissement (code INSEE 75116) : zonage de la commune de Paris (code INSEE 75056, le zonage ABC est fixé à la commune
et vaut pour tous ses arrondissements) — zone Abis (…) », et `stats.zonage_de_la_commune = "zonage de la commune de Paris (75056)"`.
Commune hors PLM ou code global : phrase d'avant, aucune clé ajoutée.

AVANT
```ts
    let row = await readByInsee(codeInsee);
    …
    const codeGlobalPlm = communeGlobaleDArrondissement(codeInsee);
    if (!row && codeGlobalPlm) row = await readByInsee(codeGlobalPlm);
    …
    const suffixeRepli = _insee.repli_plm
      ? ` (Zonage lu sur le code INSEE ${codeInterroge} : le zonage ABC est commun à tous les arrondissements.)`
      : '';
    …
      summary: `${row.commune_nom ?? codeInsee} est en zone ${zone} (${ZONE_LIBELLE[zone] ?? 'zonage ABC'}). ${PINEL_NOTE}` + suffixeRepli + suffixeAjustement,
```
APRÈS
```ts
    const codeCommunePlm = communeGlobaleDArrondissement(codeInsee);
    let row = codeCommunePlm ? await readByInsee(codeCommunePlm) : null;
    if (!row) row = await readByInsee(codeInsee);
    …
    const codeGlobalPlm = codeCommunePlm; // MARCHE-PERIODE-1 : déjà lu en premier ci-dessus (plus de seconde lecture).
    …
    const repliCommune = _insee.repli_plm && codeCommunePlm != null && codeInterroge === codeCommunePlm;
    const nomCommunePlm = repliCommune ? String(row.commune_nom ?? PLM_NOM_GLOBAL[codeCommunePlm!] ?? codeCommunePlm) : null;
    const suffixeRepli = _insee.repli_plm && !repliCommune ? ` (Zonage lu sur le code INSEE ${codeInterroge} : …)` : '';
    const phrase = repliCommune
      ? `${communeNomResolu ?? `Code INSEE ${codeInsee}`} (code INSEE ${codeInsee}) : zonage de la commune de ${nomCommunePlm} ` +
        `(code INSEE ${codeInterroge}, le zonage ABC est fixé à la commune et vaut pour tous ses arrondissements) — ` +
        `zone ${zone} (${ZONE_LIBELLE[zone] ?? 'zonage ABC'}). ${PINEL_NOTE}`
      : `${row.commune_nom ?? codeInsee} est en zone ${zone} (${ZONE_LIBELLE[zone] ?? 'zonage ABC'}). ${PINEL_NOTE}`;
    …
      summary: phrase + suffixeRepli + suffixeAjustement,
    …
        ...(repliCommune ? { zonage_de_la_commune: `zonage de la commune de ${nomCommunePlm} (${codeInterroge})` } : {}),
```
⚠️ Redéployer zonage-abc-v1 depuis cette branche livre AUSSI les « Correctifs A et B » du 07/08 (vérification INSEE au référentiel,
bloc `_insee`, `code_insee_demande`), présents dans le dépôt mais absents de la v67 déployée.

## 3. Diagnostic (aucun code) — dvf-comparables-v1 et smartscore-enriched-v3

### Chiffres (lus le 14/12)
| | jusqu'au 31/12/2025 | S1 2026 (absent de geo-dvf) | part manquante |
|---|---|---|---|
| Paris 16e (75/116), lignes `dvf` 500–25 000 €/m² depuis le 14/12/2024 | 2 910 | 1 432 | 33 % |
| Ascain (64/65), idem | 91 | 37 | 29 % |

- geo-dvf `latest` : 2021–2025 (journal du 14/12 11:21 : « 75116 — lues : 2025, 2024, 2023 · sans donnée : 2026 · lignes : 23 319 »).
  Sur une fenêtre de 24 mois au 14/12/2026, dvf-comparables-v1 ne voit donc que ~12,5 mois de ventes.
- Base : vue `dvf` (3 semestres, ≈ 5,5 M lignes, ≈ 1 Go), **sans coordonnées** ; `dvf_2026_s1` porte section + n° de plan (100 % des 4 022 lignes du 16e).
- `dvf_geo` : 0 ligne (table + index GiST prêts). `cadastre_parcelles` : 3,7 M parcelles, **8 départements seulement** (75, 77, 78, 91–95), 5 Go.
- Base totale : 16 Go.

### SmartScore Paris 16e (journal du 14/12, 11:21:12–11:21:23, parcelle 75116000DT0032)
1. **Mauvais point** : copilot-chat (`toolSmartScore`) remplit lat/lon avec le **centroïde de la commune** (48,8589 ; 2,347 = Châtelet)
   quand la parcelle n'a pas encore de coordonnées ; smartscore-enriched-v3 privilégie lat/lon au `parcel_id`
   (« Point resolu depuis payload lat/lon »). Tout le score est calculé à ~4,7 km de la parcelle (48,8629 ; 2,2833).
2. **Marché 22/100** : le CSV geo-dvf du 16e est filtré par un rayon de 2 km autour de Châtelet → 0 vente → repli RPC
   `get_dvf_market_stats_radius` sur `dvf_geo` (vide) → 0 → le pilier marché est calculé sans vente.
3. **Transport 30/100** : `transport-score-gtfs-v1` répond `{ score: { total, pillars: { rail: { score… } } } }` alors que
   `extractMobilityFromGtfsResponse` lit `json.scoring ?? json` puis `.scoreTransport ?? .total` → null → « réponse invalide ou score=0 » →
   repli OSM puis IDFM (30). La tentative GTFS ne peut jamais aboutir (contrat incompatible), même à Châtelet (39 arrêts de métro).
4. smartscore-enriched-v4 : DVF par code postal sur `dvf_2025_s1` seul ; PLU, risques et **transport en bouchons « not_implemented »**.

### Options
| Option | Coût | Risques | Gain |
|---|---|---|---|
| A. Géolocaliser toute la base (`dvf_geo` rempli) | Import cadastre Etalab national (≈ 88 M parcelles) ou centroïdes des seules parcelles vendues (≈ 3 M) : 2–4 j + ≈ 1–1,5 Go en base ; à refaire chaque semestre | lourd, base déjà à 16 Go, maintenance semestrielle, erreurs de jointure section/plan (préfixes, lots) | rayon à jour au 30/06/2026 |
| A'. Géolocaliser S1 2026 en Île-de-France seulement (`cadastre_parcelles` déjà là) | ≈ 1 j, ≈ 1,7 M lignes à joindre, quelques centaines de Mo | couverture partielle (8 départements) → deux régimes à expliquer | Paris/IDF à jour |
| B. Garder geo-dvf + **déclarer la période** et compléter par la base au niveau communal | ≈ 0,5–1 j (dvf-comparables : `periode_couverte` avec `au = 31/12/2025`, + ligne « commune, S1 2026 : n ventes, médiane » depuis `dvf`) | deux périmètres (rayon / commune) : à étiqueter | honnêteté immédiate, aucun stockage |
| C. Migrer le chat vers smartscore v4 | 1–2 j | **régression** : transport, PLU, risques non implémentés ; DVF limité à 2025 S1 | aucun |
| D. Corriger v3 (3 défauts ci-dessus) | ≈ 0,5–1 j : (1) ne pas envoyer le centroïde communal quand `parcel_id` est connu (ou parcel_id prioritaire) ; (2) lire `json.score.total` / `pillars.*.score` ; (3) repli RPC sur la vue `dvf` communale au lieu de `dvf_geo` | goldens copilot-chat si (1) touche le corps envoyé → À VALIDER | marché et transport réels au point de la parcelle |

### Recommandation
1. **D tout de suite** (le 22/100 et le 30/100 viennent d'abord du mauvais point et du contrat GTFS cassé, pas de la fraîcheur DVF).
2. **B** pour dvf-comparables-v1 (dire « ventes géolocalisées jusqu'au 31/12/2025 » + complément communal S1 2026 de la base) ; geo-dvf
   rattrapera S1 2026 à sa prochaine publication, sans coût.
3. **Pas de C.** **A** seulement si les comparables au rayon à jour deviennent un argument commercial ; commencer par **A'** (IDF).

## Tests
Commande : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test …`
- Nouveaux : `_shared/marche/periodeDvf.test.ts` 12/12 ; `copilot-chat/marche-periode-1.test.ts` 3/3 ; `zonage-abc-v1/marche-periode-1.test.ts` 10/10.
- market-study-investisseur-v1 + market-study-promoteur-v1 (17 fichiers existants) : 46/46.
- copilot-chat + _shared/marche (214 fichiers existants) : 1 626 tests, 1 602 réussis, 10 todo, 4 sautés, **10 échecs identiques sur 1d7ffa5e**
  (PGlite / dépendances indisponibles sous la VM : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-sql, C9) → 0 régression.
  Empreintes « tous interrupteurs éteints » mep-27 (12) et mep-28 (18) : vertes. Goldens : verts, non régénérés.
- tsc copilot-chat (`tsconfig.index.json`) : 0 erreur. tsc des deux market-study + zonage : mêmes 4 erreurs qu'avant (std/http introuvable, `fenetre_mois`), 0 nouvelle.
- Tailles : market-study-investisseur-v1 410 778 o ; market-study-promoteur-v1 341 692 o ; zonage-abc-v1 28 509 o ;
  copilot-chat (copie `preparer-deploiement`) 3 637 814 o < 4 000 000 (copie supprimée ensuite).

## À redéployer (dans cet ordre)
1. `market-study-investisseur-v1`, `market-study-promoteur-v1` (inertes tant que le secret n'est pas posé).
2. `copilot-chat` (via `node scripts/preparer-deploiement.mjs copilot-chat`).
3. `zonage-abc-v1`.
4. Puis secret `COPILOT_ETUDE_MARCHE_PERIODE=actif` (fonctions market-study).

PowerShell (depuis une copie de travail propre sur la branche fusionnée, jamais depuis `mimmoza-front-v2` avec ses fichiers non commités) :
```powershell
npx supabase functions deploy market-study-investisseur-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy market-study-promoteur-v1 --project-ref fwvrqngbafqdaekbdfnm --yes }
if ($LASTEXITCODE -eq 0) { node scripts/preparer-deploiement.mjs copilot-chat }
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy zonage-abc-v1 --project-ref fwvrqngbafqdaekbdfnm --yes }
# puis, après un essai d'étude de marché (Ascain) :
npx supabase secrets set "COPILOT_ETUDE_MARCHE_PERIODE=actif" --project-ref fwvrqngbafqdaekbdfnm
# retour arrière : npx supabase secrets unset COPILOT_ETUDE_MARCHE_PERIODE --project-ref fwvrqngbafqdaekbdfnm
```
Vérifier que `verify_jwt` de zonage-abc-v1 reste celui de la production (v67 : `verify_jwt = true`).
