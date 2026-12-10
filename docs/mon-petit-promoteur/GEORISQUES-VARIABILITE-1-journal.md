# GEORISQUES-VARIABILITE-1 — journal (10/12/2026)

Branche `georisques-variabilite-1`, partie de `902f1478` (main en production, MEP-18). Seule fonction modifiée : **risk-study-v1**. copilot-chat **inchangé**.

## 1. Constat

Même question « Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? » (75116000DT0032) :

- 09/12 ~12 h 30 et ~18 h (Paris) : séisme zone 1, radon classe 1, 7 critères sur 9, « PPR R111.3 Anciennes carrières : centre de la parcelle DANS le périmètre numérisé ».
- 10/12 ~11 h 43 (copilot-chat v373) : 5 critères sur 9, séisme / radon / argiles / SIS « non disponibles », aucune mention des anciennes carrières ni du gypse.

## 2. Preuves (journaux Supabase et `copilot_tool_calls`, lecture seule)

| | 09/12 11:30Z | 09/12 17:00Z | 10/12 10:43Z |
|---|---|---|---|
| get_risks_georisques (durée) | 1 470 ms | 1 151 ms | **4 197 ms** |
| journal risk-study | SIS HTTP 500, ARGILES vide | idem | idem + **`[Commune] geo.api INSEE 75116 injoignable, tentative reverse`** |
| `commune_insee` rendu | 75116 « Paris 16e Arrondissement » | 75116 | **75056 « Paris »** |
| radon / séisme | classe 1 / zone 1 | classe 1 / zone 1 | **inconnu / Non mesuré** |
| critères mesurés | 7 / 9 | 7 / 9 | **5 / 9** |
| get_ppr_detail (ppr-detail-v1) | appelé (825 ms) | appelé (597 ms) | **non appelé par le modèle** |

- SIS (HTTP 500 Géorisques) et argiles (corps vide) : identiques les deux jours → pas la cause de l'écart.
- Le signal « Anciennes carrières » des 09/12 venait **uniquement** de get_ppr_detail (`recherche_au_point: "retourne"`, `parcelle_dans_perimetre: true`). Le 10/12 le modèle ne l'a pas appelé.

## 3. Causes

1. **Externe (déclencheur)** : geo.api.gouv.fr n'a pas répondu à `/communes/75116` dans le délai de 3,5 s (4 197 ms au total).
2. **Notre code (risk-study-v1/index.ts, `resolveCommune`)** : sur cet échec, le reverse geo.api par coordonnées rend la **commune** 75056 et `if (communeByLatLon) return communeByLatLon;` **remplaçait** le code d'arrondissement transmis (75116). Radon et zonage sismique sont indexés à l'arrondissement (RISQUES-4 : 75056 → 0 résultat) → « non disponibles ».
3. **Notre code (risk-study-v1)** : la recherche PPRN **au point** (`fetchPprnAuPoint`) rendait bien « R111.3 - Anciennes carrières » (aucun avertissement `[PPRN point]` le 10/12, `ppri_au_point: false` = recherche répondue), mais seul le drapeau PPRI en était tiré ; l'insight ne disait que « 3 Plan(s) … applicable(s) », sans noms. Le signal dépendait donc du choix du modèle d'appeler get_ppr_detail.

## 4. Correction (risk-study-v1 seulement)

- `georisques.ts` : `communeRetenue` (code transmis prioritaire ; reverse = nom / région seulement, dans la même commune), `pprAuPoint` (tous les PPR retournés au point), `insightsPprAuPoint` (constat « point testé dans le périmètre numérisé du PPR « … » », PPR non retournés nommés ; recherche en panne → « non disponible », PPR connus nommés).
- `index.ts` : `resolveCommune` passe par `communeRetenue` ; `data.ppr_au_point` ; constat PPR au point inséré juste après le constat global (le chat garde les 12 premiers) ; décompte des PPR nommé. Point `parcel` / `insee` (centre de commune) : aucun constat « au point ».

## 5. Vérifications

- Tests neufs : `supabase/functions/risk-study-v1/georisques-variabilite1.test.ts` (4) et `evals/copilot/fiabilite/georisques-variabilite-1.chaine.test.ts` (3, gestionnaire réel + summarizeRisks). Chaîne : **3 rouges sur 902f1478** (commune 75056 attendue 75116…), **3 verts** après.
- risk-study-v1 + ppr-detail-v1 : 29 / 29 (25 existants + 4 neufs).
- Goldens copilot-chat : 53 / 53. Banc : 63 V / 1 R (FIA-A06) / 3 n.t., « 0 régression ».
- Taille risk-study-v1 : 125 010 o (avant 117 443 o).
- Aucun test existant ni golden modifié.

## 6. À faire

- Redéployer **risk-study-v1** uniquement. Essai réel : même question ; attendu `commune_insee 75116`, séisme zone 1, radon classe 1 même si geo.api est lent, et le constat « Anciennes carrières » dans la réponse même sans get_ppr_detail.
- Non traité : nouvel essai sur 5xx Géorisques (SIS en 500 constant les deux jours : pas un incident passager).
