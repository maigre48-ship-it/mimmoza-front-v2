# MACRO-RATES-2 — journal (09/12/2026)

Branche `macro-rates-2`, créée depuis `mpp-integration-17` = `ab40fb50`. Rien n'a été poussé, déployé ni écrit en base, et la fonction de production n'a pas été appelée.
Fichiers : `supabase/functions/macro-rates-refresh-v1/logique.ts` (ajouts), `…/index.ts` (boucle d'appel remplacée), `…/macro-rates-2.test.ts` (NOUVEAU). Aucun test existant n'a été modifié. `copilot-chat` n'a pas été touché.

## 1. Cause du 503 : une indisponibilité du service de la BCE, pas une URL fausse

### Preuves (lecture seule en production)
| Source | Constat |
|---|---|
| `function_logs`, 09/12, 06:10:11.546 et 06:10:11.558 UTC | `[macro-rates] YC_10Y_AAA_EA essai 1/2 : ECB fetch failed 503: <html lang="en"><head><title>European Central Bank</title><style …` puis `essai 2/2`, avec la même page, **12 ms plus tard**, puis `[macro-rates] échec : …` |
| `function_edge_logs`, v84 | `POST 500`, durée de 9,2 s, appel par `pg_net/0.19.5` (cron) |
| `public.macro_rates` | `ESTR` : 15 lignes, du 2026-11-17 au 2026-12-07. `YC_10Y_AAA_EA` : 0 ligne |
| `cron.job` `refresh_macro_rates_daily` | `10 6 * * *`, corps `{}`, `timeout_milliseconds := 120000`, en-tête `x-mimmoza-cron` lu dans Vault (`cron_edge_secret`) |

### Clé et URL : elles sont correctes
- La clé officielle est **`YC.B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y`** : courbe des taux (YC), quotidienne (B), zone euro (U2), EUR, 4F, émetteurs notés AAA (`G_N_A`), modèle de Svensson (`SV_C_YM`), taux au comptant à 10 ans (`SR_10Y`). La série a sa page sur le portail de la BCE : https://data.ecb.europa.eu/data/datasets/YC/YC.B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y.
- La page « Euro area yield curves » de la BCE (https://www.ecb.europa.eu/stats/money/yc/html/index.en.html) propose des liens de téléchargement de la forme `https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_…`. On y voit que `G_N_A` désigne la courbe AAA et `G_N_C` la courbe de toute la zone euro. Les courbes sont mises à jour chaque jour ouvré TARGET à 12:00 CET.
- Une source tierce (eco3min.fr) donne exactement l'URL d'API `https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y`.
- **URL exacte appelée par v84**, identique à celle du code : `https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y?lastNObservations=15&format=jsondata`. Elle a la même forme que l'URL €STR, `…/data/EST/B.EU000A2X2A25.WT?lastNObservations=15&format=jsondata`, qui a fonctionné au même moment : même hôte, même chemin `service/data/<flux>/<clé>`, mêmes paramètres.

### Pourquoi c'est une panne passagère côté BCE
1. Une clé fausse ou une série absente donne **404** (« No results found ») dans les services SDMX 2.1 REST. Une requête mal formée donne **400**. Le code reçu ici est **503**, accompagné de la page HTML générique « European Central Bank » au lieu de SDMX-JSON. C'est la page d'indisponibilité du frontal de la BCE. Le corps commence par `<html>` et du CSS, sans aucun contenu SDMX. Remarque : la documentation de la BCE que j'ai lue ne liste pas les codes d'erreur. Le 404 pour « pas de résultat » vient de la norme SDMX REST, pas d'un essai fait ici.
2. Le second essai est parti **12 ms** après le premier : l'ancienne boucle réessayait sans attendre. Une indisponibilité de quelques secondes suffisait donc à faire échouer la série.
3. L'échec d'une seule série levait une exception globale, d'où le **500**. Les lignes €STR étaient déjà enregistrées, puisque les séries sont traitées dans l'ordre et €STR passe en premier, mais la réponse annonçait un échec total.

**Limite** : l'API de la BCE n'a pas pu être appelée d'ici. WebFetch répond `ROBOTS_UNREACHABLE` pour `data-api.ecb.europa.eu` et `data.ecb.europa.eu` (y compris pour l'URL €STR qui fonctionne en production), et la VM comme le conteneur sont filtrés, comme lors de SECURITE-NETTOYAGE-1. Je n'ai rien contourné. La vérification définitive sera le prochain passage du cron, ou la relance manuelle (§ 4).

## 2. Correction : AVANT → APRÈS

### `index.ts` : boucle d'appel
```ts
// AVANT
for (const spec of SERIES) {
  // Basic retry (2 tries)
  let payload: any;
  let lastErr: any = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      payload = await fetchSdmxLastN(spec.flowRef, spec.cle, lastN);
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
      console.error(`[macro-rates] ${spec.seriesKey} essai ${attempt}/2 :`, …);
    }
  }
  if (!payload) throw lastErr ?? new Error("Unknown fetch error");   // ← une série en échec = 500 global
  … upsert … if (error) throw error;
}
return json({ ok: true, mode: "lastNObservations", lastN: 15, updatedAt, results });
```
```ts
// APRÈS
const p = lireParametres(corps, new Date().toISOString().slice(0, 10));   // {} (cron) ou reprise
if (!p.ok) return json({ ok: false, error: p.erreur }, 400);
…
const results = await rafraichir(p.series, {
  maintenant: () => Date.now(),
  dormir: (ms) => new Promise((r) => setTimeout(r, ms)),
  echeance: debut + BUDGET_MS,                                   // 100 s
  journal: (m) => console.error(`[macro-rates] ${m}`),
  recuperer: (spec, delaiAppelMs) => fetchSdmxLastN(spec.flowRef, spec.cle, lastN, p.startPeriod, delaiAppelMs),
  enregistrer: async (lignes) => { const { error } = await supabase.from("macro_rates").upsert(lignes, { onConflict: "rate_date,series_key" }); return error ? String(error.message ?? error) : null; },
});
const status = statutHttp(results);                                // 200 / 207 / 500
…
return json({ ok: status === 200, partiel: status === 207, mode, lastN, startPeriod, updatedAt, dureeMs, results }, status);
```

### `index.ts` : `fetchSdmxLastN`
```ts
// AVANT
async function fetchSdmxLastN(flowRef: string, series: string, lastN: number): Promise<any> {
  const url = urlBce(flowRef, series, lastN);
  … setTimeout(() => ctrl.abort(), 15_000) …
  if (!res.ok) { const body = …; throw new Error(`ECB fetch failed ${res.status}: ${body.slice(0, 300)}`); }
```
```ts
// APRÈS
async function fetchSdmxLastN(flowRef: string, series: string, lastN: number, startPeriod: string | null = null, delaiMs = 15_000): Promise<any> {
  const url = urlBce(flowRef, series, lastN);
  const cible = startPeriod ? urlBceDepuis(flowRef, series, startPeriod) : url;
  … setTimeout(() => ctrl.abort(), delaiMs) …   // délai borné au temps restant
  if (!res.ok) {
    const body = …;
    throw new ErreurBce(`ECB fetch failed ${res.status}: ${resumerCorpsErreur(body, 300)}`,   // titre + texte, sans CSS
      res.status, estStatutReessayable(res.status), lireRetryAfter(res.headers.get("retry-after"), Date.now()));
  }
```
Le contrôle d'appelant (`identifierAppelant(req, ["cron", "service"])`), la ligne d'import de SECURITE-NETTOYAGE-1 et le `console.error("[macro-rates] échec :"` du `catch` final sont conservés tels quels. Les tests existants vérifient ces lignes.

### `logique.ts` : ajouts purs, sans réseau, à la suite du code existant, qui n'est pas modifié
| Élément | Rôle |
|---|---|
| `DELAIS_REESSAI_MS = [2000, 8000, 30000]` | 1 essai puis 3 nouveaux essais, après 2 s, 8 s et 30 s |
| `BUDGET_MS = 100000`, `DELAI_APPEL_MS = 15000`, `TEMPS_MIN_ESSAI_MS = 3000` | Budget global, sous les 120 s de `pg_net` et les 150 s d'une Edge Function. Le délai d'un appel est borné au temps restant. Aucune attente n'est lancée si elle dépasse le budget |
| `ErreurBce`, `estStatutReessayable`, `versErreurBce` | On réessaie sur 429, 5xx, une erreur réseau, un délai dépassé ou un JSON illisible. On ne réessaie **pas** sur 400 ni 404, qui signalent une URL fausse |
| `lireRetryAfter` | Respecte l'en-tête `Retry-After` (en secondes ou sous forme de date), borné à 30 s |
| `resumerCorpsErreur` | Rend la page HTML de la BCE lisible dans les journaux |
| `avecReessais` | Boucle de nouveaux essais (horloge injectée, donc testable) |
| `rafraichir` | Traite les séries **en parallèle et indépendamment**. Chaque série réussie est enregistrée. Une erreur d'upsert ne fait échouer que sa série |
| `statutHttp` | 200 si toutes les séries sont OK, **207** si au moins une est OK et au moins une en échec, 500 si aucune n'est OK |
| `lireParametres`, `urlBceDepuis` | Reprise d'historique : `{"startPeriod":"AAAA-MM-JJ","series":["YC_10Y_AAA_EA"]}`, avec une date entre 2004-01-01 et aujourd'hui et des séries connues. Sinon la fonction répond 400 |

Le pire cas, avec une BCE en 503 pendant tout le passage, dure environ 2 + 8 + 30 s d'attente plus 4 appels, soit moins de 100 s. Les deux séries tournant en parallèle, cette durée ne double pas.

## 3. Tests

```
supabase/functions/macro-rates-refresh-v1/logique.test.ts       4/4  (existants, inchangés)
supabase/functions/macro-rates-refresh-v1/macro-rates-2.test.ts 14/14 (nouveaux)
```
Les nouveaux tests couvrent : la clé et l'URL de la série 10 ans ; les statuts réessayables et `Retry-After` ; la page 503 rendue lisible ; un 503 suivi d'un succès (attentes de 2 s puis 8 s) ; un 503 persistant (4 essais, attentes de 2, 8 et 30 s) ; un 404 sans nouvel essai ; un 429 avec `Retry-After` ; une erreur réseau ou un délai dépassé ; le budget de temps (l'attente de 30 s est refusée, le délai d'appel est borné) ; **le cas du 09/12** (€STR enregistrée, YC en 503, réponse **207** avec le détail) ; YC OK au 2e essai (200) ; une erreur d'upsert (207, puis 500 si tout échoue) ; les paramètres (`startPeriod`, `series`, entrées invalides) ; le câblage de `index.ts`.
Une vérification de types `tsc --strict` sur `index.ts` et `logique.ts`, avec les modules distants simulés, ne signale aucune erreur.

## 4. Rattrapage de la série 10 ans

- Une **relance simple** (corps `{}`) récupère les 15 dernières observations de chaque série. Pour la série 10 ans, cela couvre à peu près du 17/11 au 08/12, autant que €STR. Cette relance fonctionne **dès maintenant avec v84**, si la BCE répond.
- Pour un historique plus long, la **reprise** avec `startPeriod` n'existe qu'après le déploiement de cette branche. v84 ignore le corps et renvoie toujours `lastNObservations=15`.

### Commandes PowerShell

Tests :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git switch macro-rates-2
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/macro-rates-refresh-v1/logique.test.ts supabase/functions/macro-rates-refresh-v1/macro-rates-2.test.ts
```

Redéploiement, après relecture et fusion :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
npx supabase functions deploy macro-rates-refresh-v1 --project-ref fwvrqngbafqdaekbdfnm --no-verify-jwt --yes
```

Relance manuelle depuis PowerShell, avec le secret cron collé à l'invite et jamais écrit. Le secret est `cron_edge_secret` (Dashboard → Project Settings → Vault), la même valeur que `MIMMOZA_CRON_SECRET` :
```powershell
$s = Read-Host -AsSecureString "Secret cron (cron_edge_secret)"
$c = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
# Après déploiement de macro-rates-2 : reprise depuis le 01/11 de la seule série 10 ans.
# Avec v84 : remplacer le corps par '{}'.
$r = Invoke-WebRequest -Method Post -Uri "https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/macro-rates-refresh-v1" -Headers @{ "x-mimmoza-cron" = $c } -ContentType "application/json" -Body '{"startPeriod":"2026-11-01","series":["YC_10Y_AAA_EA"]}' -SkipHttpErrorCheck -TimeoutSec 130
$r.StatusCode
$r.Content
Remove-Variable s, c
```
(`-SkipHttpErrorCheck` nécessite PowerShell 7 ou plus.)

Autre possibilité, **sans manipuler le secret**, dans le Dashboard → SQL Editor. Le secret est lu dans Vault, comme le fait le cron :
```sql
select net.http_post(
  url     := 'https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/macro-rates-refresh-v1',
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-mimmoza-cron', s.decrypted_secret),
  body    := '{"startPeriod":"2026-11-01","series":["YC_10Y_AAA_EA"]}'::jsonb,   -- '{}'::jsonb avec v84
  timeout_milliseconds := 120000
) from vault.decrypted_secrets s where s.name = 'cron_edge_secret';
-- environ 1 minute plus tard :
select id, status_code, created, left(content, 800) from net._http_response order by created desc limit 3;
```

Requête de contrôle :
```sql
select series_key, count(*), min(rate_date), max(rate_date) from public.macro_rates group by 1 order by 1;
select * from public.macro_rates_latest;
```
Résultat attendu : `YC_10Y_AAA_EA` a des lignes jusqu'au dernier jour ouvré publié (la BCE publie à 12:00 CET pour la veille).

Si la BCE répond encore 503 à la relance, regarder `function_logs` : chaque essai y est journalisé (`[macro-rates] YC_10Y_AAA_EA essai n/4 : ECB fetch failed 503: European Central Bank — …`). Un **404** signalerait au contraire une clé fausse.

## 5. Récapitulatif pour Codex

```
MACRO-RATES-2 — macro-rates-refresh-v1 robuste aux pannes passagères de la BCE (09/12/2026)
Dépôt : C:\Users\maigr\Dev\mimmoza-front-v2 — branche macro-rates-2 (depuis mpp-integration-17 = ab40fb50), non poussée, non déployée.

Constat : le 09/12 à 06:10 UTC (v84), €STR a été enregistrée (15 lignes jusqu'au 2026-12-07), mais YC_10Y_AAA_EA a reçu
« ECB fetch failed 503 » (page HTML « European Central Bank ») 2 fois en 12 ms. La fonction a répondu 500 et la série 10 ans n'a aucune ligne.
Cause : indisponibilité du service de la BCE, PAS une URL fausse. La clé officielle YC.B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y
(data.ecb.europa.eu/data/datasets/YC/YC.B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y) et l'URL
https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y?lastNObservations=15&format=jsondata
sont correctes. Une clé fausse donnerait 404. Défauts du code : nouvel essai sans attente, et l'échec d'une série provoquait un 500 global.

Modifications (supabase/functions/macro-rates-refresh-v1/) :
- logique.ts (ajouts purs) : DELAIS_REESSAI_MS [2s, 8s, 30s] (1 essai + 3 nouveaux essais), BUDGET_MS 100 s (pg_net 120 s),
  ErreurBce / estStatutReessayable (429 et 5xx oui, 4xx non), lireRetryAfter (borné à 30 s), resumerCorpsErreur (HTML → texte),
  avecReessais (horloge injectée), rafraichir (séries en parallèle et indépendantes, upsert par série),
  statutHttp (200 / 207 / 500), lireParametres + urlBceDepuis (reprise : {"startPeriod":"AAAA-MM-JJ","series":["YC_10Y_AAA_EA"]}).
- index.ts : la boucle « 2 essais sans attente + throw » est remplacée par rafraichir(). La réponse contient ok, partiel, mode,
  lastN, startPeriod, dureeMs et results (ok, essais, status et error par série). Le contrôle d'appelant cron/service est inchangé.
- macro-rates-2.test.ts : 14 tests nouveaux. logique.test.ts (4) n'est pas modifié. Résultat : 18/18.
Ni copilot-chat, ni le cron, ni la base n'ont été modifiés.

À faire : relire, fusionner, déployer :
  npx supabase functions deploy macro-rates-refresh-v1 --project-ref fwvrqngbafqdaekbdfnm --no-verify-jwt --yes
Rattrapage : SQL Editor, net.http_post (comme le cron, secret lu dans Vault cron_edge_secret) avec le corps
  {"startPeriod":"2026-11-01","series":["YC_10Y_AAA_EA"]}, ou '{}' avant déploiement (15 dernières observations).
Contrôle : select series_key, count(*), min(rate_date), max(rate_date) from public.macro_rates group by 1;
```
