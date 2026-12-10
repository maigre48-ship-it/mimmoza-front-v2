# URBA-SUITE-1 — journal (10/12/2026)

- Branche `urba-suite-1`, créée depuis `parcours-integration-3` (d1affe6c). Commit de code : `d335f011`. Ce journal est
  dans un commit séparé.
- Agent : URBA-SUITE-1. Pas de push, aucun déploiement, aucune migration, aucune dépense, aucun appel à l'API Anthropic,
  au chat de production ni à la base. Le dossier principal du site reste sur `main`.
- Fichiers interdits non touchés : `_shared/mission-file/**`, `copilot-chat/agent/mission-m07.ts`, `_shared/billing/**`.
  `_shared/mission-carte/**` n'a pas été touché non plus (voir § 2.5 : la logique d'arrêt de M06 est dans
  `copilot-chat/agent/mission-carte-saisie.ts`).
- Aucune assertion existante modifiée. Aucun golden créé ni régénéré (registre 17/17, mission-carte 11/11, urbanisme 11/11) :
  pas de commit « GOLDEN À VALIDER PAR ALBÉ ».

Journaux lus avant de commencer : URBA-RNU-1, URBA-RUPTURES-1, MISSION-M06-1, PARCOURS-INTEGRATION-3 et PARCOURS-BANC-4
(ce dernier lu dans la branche `parcours-banc-4`, e3a74800, qui n'est pas dans `parcours-integration-3`).

## 1. Ce qui change (interrupteurs allumés)

Tout le nouveau comportement est derrière les interrupteurs existants. Il n'y a aucun nouvel interrupteur.

| Point | Interrupteur(s) | Effet |
|---|---|---|
| 1. Secteur de carte communale | `COPILOT_URBA_RNU` (lu par `gpu-parcelle-v1` et `copilot-chat`, en plus de `plu-reglement-v1`) | `gpu-parcelle-v1` lit la couche `secteur-cc` **sur la parcelle** ; la synthèse remplit `synthese.rnu` avec le vrai secteur |
| 2. TYPESECT 02 | `COPILOT_URBA_RNU` + `COPILOT_MISSION_M06_QUESTION` | M06 s'arrête avec le motif « secteur réservé aux activités : logement non admis, à vérifier en mairie », remboursé |
| 3. BD TOPO dans la collecte | aucun (script lancé à la main sur le PC) ; la lecture au rejeu reste derrière `COPILOT_URBA_RUPTURES` | la collecte enregistre `bdtopo-batiments` |

Résultat en conditions réelles : Riguepeu 323430000D0002 (carte communale 32343_CC_20161219, secteur « ZN », TYPESECT 03),
avec `COPILOT_URBA_RNU` et `COPILOT_MISSION_M06_QUESTION` allumés, reçoit désormais **l'arrêt motivé de M06** (remboursé,
M13 retiré) au lieu de la question des règles. Avant ce lot, en production, Riguepeu aurait reçu la question
(PARCOURS-INTEGRATION-3 § 5).

### 1.1 Comment le secteur est lu en production

1. Le chat (`synthese_urbanisme`, puis M03 de la mission) appelle la vue « zonage » (`toolZonagePlu` → `callGpu`). Interrupteur
   allumé, le chat ajoute au corps l'identifiant de parcelle (`idu`) et le contour s'il l'a.
2. `gpu-parcelle-v1` interroge `municipality` et `zone-urba` comme avant. Il lit ensuite `secteur-cc` **seulement si** :
   - `COPILOT_URBA_RNU` vaut exactement `actif` ;
   - la commune n'est pas au RNU (`is_rnu = false`) ;
   - la couche `zone-urba` a été interrogée **et** n'a rien rendu. Une carte communale n'a pas de zone-urba : à Riguepeu,
     `gpu-zone-urba` = 0 objet (collecte du 02/12/2026).
3. La couche est lue sur le **contour de la parcelle** (reçu, sinon récupéré au cadastre depuis l'`idu`), sinon au point, et
   c'est dit (`interrogation`).
4. URL : la même construction que la collecte du 02/12/2026 (`urlGpu`) et que `urlCouche` :
   `https://apicarto.ign.fr/api/gpu/secteur-cc?geom=<GeoJSON encodé>`. Le test US1-3 vérifie que l'URL au point est
   **identique, caractère pour caractère**, à celle du manifeste de la collecte (Riguepeu et Ladapeyre).
5. La réponse ajoute `stats.secteur_cc = { statut, interrogation }` et `items.secteurs_cc = [{ libelle, libelong, typesect }]`.
   La vue « zonage » du chat les reprend en `data.secteurs_cc` et `data.interrogation_secteur`.
6. `synthese.ts` passe ces secteurs à `rnu.ts` (inchangé) avec `interrogation_secteur = 'parcelle'` quand c'est le cas.

## 2. Changements (AVANT / APRÈS)

### 2.1 `supabase/functions/_shared/urbanisme/secteurCc.ts` (NOUVEAU, module pur, `fetch` injecté)

AVANT : aucun fichier.

APRÈS (108 lignes) :

- `secteurCcActif(lire)` : vrai seulement si `COPILOT_URBA_RNU` vaut `actif` (`INTERRUPTEUR_SECTEUR_CC === INTERRUPTEUR_URBA_RNU`).
- `doitLireSecteurCc({ actif, auRnu, zonesInterrogees, zones })` : la règle du § 1.1 (2).
- `urlSecteurCc(base, lon, lat, parcelle)` : contour de la parcelle si connu, sinon le point.
- `secteursDepuisReponse(fc)` : mêmes champs que `rejeu.ts` (`zonageDepuisBrut`).
- `lireSecteursCc({ fetch, base, lon, lat, parcelle, timeoutMs, reparer })` : un seul appel ; un échec rend `statut: 'echec'`,
  jamais d'exception.
- `phraseSecteurCc(l)` : phrase du résumé de `gpu-parcelle-v1`.
- `champsReponseSecteurCc(l)` : `{ stats: {}, items: {} }` si `l` est `null` (interrupteur éteint).
- `champsZonageSecteurCc(stats, items)` : `{}` si `items.secteurs_cc` est absent.
- `interrogationDuZonage(data)` : `'parcelle'` seulement si la vue zonage le dit ; sinon `'point'` (rejeu, réponses d'avant).

Le type `SecteurCc` est redéclaré ici (même forme que `SecteurCarteCommunale` de `rnu.ts`), pour ne rien importer de plus
dans la copie déployée du chat.

### 2.2 `supabase/functions/gpu-parcelle-v1/index.ts`

AVANT
```ts
import { alertesValeursMultiples, COUCHES_SUR_PARCELLE, geometrieDepuisIdu, geometrieValide, urlCouche, type GeometrieParcelle } from './logique.ts';
```
APRÈS
```ts
import { alertesValeursMultiples, COUCHES_SUR_PARCELLE, geometrieDepuisIdu, geometrieValide, urlCouche, type GeometrieParcelle } from './logique.ts';
import { champsReponseSecteurCc, doitLireSecteurCc, lireSecteursCc, phraseSecteurCc, secteurCcActif } from '../_shared/urbanisme/secteurCc.ts';
```

AVANT
```ts
  // ── Zone d'urbanisme ─────────────────────────────────────────
  const zonesRaw = parCouche.get('zone-urba');
  const zones = (zonesRaw ?? []).map((f: any) => {
```
APRÈS
```ts
  // ── Zone d'urbanisme ─────────────────────────────────────────
  const zonesRaw = parCouche.get('zone-urba');

  // ── URBA-SUITE-1 : secteur de carte communale (interrupteur COPILOT_URBA_RNU, ÉTEINT par défaut : jamais lu) ──
  const lectureSecteur = doitLireSecteurCc({
    actif: secteurCcActif((k) => Deno.env.get(k)), auRnu: commune.au_rnu,
    zonesInterrogees: aInterroger.includes('zone-urba'), zones: zonesRaw ?? null,
  })
    ? await lireSecteursCc({
      fetch, base: APICARTO, lon, lat, timeoutMs: TIMEOUT_MS, reparer: reparerEncodageProfond,
      parcelle: parcelle ?? geometrieValide(body.geometrie) ??
        (typeof body.idu === 'string' && body.idu.trim() ? await geometrieDepuisIdu(body.idu, fetch).catch(() => null) : null),
    })
    : null;
  const secteurCc = champsReponseSecteurCc(lectureSecteur);
  const zones = (zonesRaw ?? []).map((f: any) => {
```

AVANT
```ts
  const rienDeTrouve = zones.length === 0 && prescriptions.length === 0 && infos.length === 0;
```
APRÈS
```ts
  const rienDeTrouve = zones.length === 0 && prescriptions.length === 0 && infos.length === 0 && !lectureSecteur?.secteurs?.length;
```

AVANT
```ts
    (alertes.length ? `⚠️ ${alertes.join(' ')} ` : '') +
    (interrogation === 'point' ? 'Prescriptions lues au POINT seulement …' : '') +
```
APRÈS
```ts
    (alertes.length ? `⚠️ ${alertes.join(' ')} ` : '') +
    (lectureSecteur ? `${phraseSecteurCc(lectureSecteur)} ` : '') +
    (interrogation === 'point' ? 'Prescriptions lues au POINT seulement …' : '') +
```

AVANT (fin de `stats` et de `items`)
```ts
      ...(alertes.length ? { alertes_prescriptions: alertes } : {}),
    },
    items: {
      zones,
      prescriptions: prescriptions.slice(0, limite),
      informations: infos.slice(0, limite),
    },
```
APRÈS
```ts
      ...(alertes.length ? { alertes_prescriptions: alertes } : {}),
      ...secteurCc.stats,   // URBA-SUITE-1 : absent interrupteur éteint
    },
    items: {
      zones,
      prescriptions: prescriptions.slice(0, limite),
      informations: infos.slice(0, limite),
      ...secteurCc.items,   // URBA-SUITE-1 : secteurs_cc, absent interrupteur éteint
    },
```

L'en-tête de la fonction liste aussi la nouvelle couche (commentaire).

### 2.3 `supabase/functions/copilot-chat/index.ts`

AVANT
```ts
import { compterTokensAnthropic } from './agent/conception.ts';
```
APRÈS
```ts
import { compterTokensAnthropic } from './agent/conception.ts';
import { champsZonageSecteurCc, secteurCcActif } from '../_shared/urbanisme/secteurCc.ts';   // URBA-SUITE-1
```

AVANT (`summarizeGpu`, vue « zonage »)
```ts
        zone_principale: stats.zone_principale ?? null,
        zones: Array.isArray(items.zones) ? items.zones : [],
      },
```
APRÈS
```ts
        zone_principale: stats.zone_principale ?? null,
        zones: Array.isArray(items.zones) ? items.zones : [],
        // URBA-SUITE-1 : secteur de carte communale (gpu-parcelle-v1, COPILOT_URBA_RNU) ; absent interrupteur éteint.
        ...champsZonageSecteurCc(stats, items),
      },
```

AVANT (`callGpu`)
```ts
      if (idu) body.idu = idu;
    }

    const raw = await callInternalFunction(INTERNAL_FUNCTIONS.gpu, body);
```
APRÈS
```ts
      if (idu) body.idu = idu;
    }
    if (vue === 'zonage' && secteurCcActif((k) => Deno.env.get(k))) {
      // URBA-SUITE-1 (COPILOT_URBA_RNU ; éteint : corps inchangé) : contour ou idu transmis pour que gpu-parcelle-v1 lise
      // le secteur de carte communale sur la PARCELLE entière (couche secteur-cc), pas seulement au point.
      const g = input.geometrie as { type?: unknown } | undefined;
      if (g && typeof g === 'object' && (g.type === 'Polygon' || g.type === 'MultiPolygon')) body.geometrie = g;
      const ref = resolveParcelRef(input, ctx);
      const idu = [str(input.cadastral_ref), str(input.parcel_id), ref.cadastral_ref, ref.parcel_id].map((x) => (x ?? '').replace(/\s/g, '').toUpperCase())
        .find((x) => /^(?:2[AB]\d{3}|\d{5})\d{3}[0-9A-Z]{2}\d{4}$/.test(x));
      if (idu) body.idu = idu;
    }

    const raw = await callInternalFunction(INTERNAL_FUNCTIONS.gpu, body);
```

### 2.4 `supabase/functions/_shared/urbanisme/synthese.ts` (2 lignes)

AVANT
```ts
import { documentRnuMarkdown, syntheseRnu, type SecteurCarteCommunale, type SyntheseRnu } from './rnu.ts';
```
APRÈS
```ts
import { documentRnuMarkdown, syntheseRnu, type SecteurCarteCommunale, type SyntheseRnu } from './rnu.ts';
import { interrogationDuZonage } from './secteurCc.ts';
```

AVANT
```ts
    const rnu = syntheseRnu({ regime, idu: e.point.idu, commune: txt(commune.nom), date_consultation: e.dateConsultation, secteurs_cc: secteurs, interrogation_secteur: secteurs ? 'point' : null });
```
APRÈS
```ts
    const rnu = syntheseRnu({ regime, idu: e.point.idu, commune: txt(commune.nom), date_consultation: e.dateConsultation, secteurs_cc: secteurs, interrogation_secteur: secteurs ? interrogationDuZonage(zd) : null });   // URBA-SUITE-1 : « parcelle » si gpu-parcelle-v1 l'a lue sur le contour
```

Ce bloc n'est atteint que si `urbaRnu === true` (inchangé). Pour le rejeu (collecte au point), `interrogationDuZonage` rend
`'point'` : la sortie des tests d'avant est inchangée (PI-3 n° 1 vérifie toujours `interrogation = 'point'`).

### 2.5 `supabase/functions/copilot-chat/agent/mission-carte-saisie.ts` (point 2, TYPESECT 02)

La demande désignait « la logique de M06 dans `_shared/mission-carte` ». Cette logique (préalable `reglesDeclareesOuQuestion`,
arrêt TYPESECT 03 de MISSION-M06-1) est en fait dans `copilot-chat/agent/mission-carte-saisie.ts`. C'est donc ce fichier qui
est modifié ; `_shared/mission-carte/**` n'est pas touché.

AVANT
```ts
  if (u.rnu_statut === 'non_ouvert_a_la_construction') {
    throw new PanneModule(`secteur de la carte communale non ouvert à la construction…`);
  }
  if (r?.inconnu) {
```
APRÈS
```ts
  if (u.rnu_statut === 'non_ouvert_a_la_construction') {
    throw new PanneModule(`secteur de la carte communale non ouvert à la construction…`);
  }
  // URBA-SUITE-1 (décision D-M06-3 retenue par Albé) : secteur de carte communale « réservé aux activités » (TYPESECT 02 du
  // standard CNIG CC v2024 rév. 2025-11, énumération SecteurType ; art. R161-5 du code de l'urbanisme cité par le standard :
  // secteur « réservé à l'implantation d'activités, notamment celles qui sont incompatibles avec le voisinage des zones
  // habitées ») → pas de programme de logements calculé : M06 arrêté avec ce motif et remboursé ; jamais de question.
  if (u.rnu_statut === 'reserve_aux_activites') {
    throw new PanneModule(`secteur réservé aux activités : logement non admis, à vérifier en mairie (carte communale${typeof u.rnu_secteur === 'string' ? `, ${u.rnu_secteur}` : ''} ; standard CNIG « Secteur réservé aux activités », art. R161-5 du code de l’urbanisme) : aucun programme de logements calculé ; un certificat d’urbanisme peut le confirmer`);
  }
  if (r?.inconnu) {
```

Motif obtenu (test, variante « ZA ») : « Panne : secteur réservé aux activités : logement non admis, à vérifier en mairie
(carte communale, ZA, TYPESECT 02 ; standard CNIG « Secteur réservé aux activités », art. R161-5 du code de l’urbanisme) :
aucun programme de logements calculé ; un certificat d’urbanisme peut le confirmer — Aucun résultat visible : remboursé. »

Ce code n'est atteint que si `COPILOT_MISSION_M06_QUESTION` est allumé (préalable avec `question: true`) **et** que M03 porte
`rnu_statut`, ce qui n'arrive que si `synthese.rnu` existe (`COPILOT_URBA_RNU`).

**Sens exact du code 02 (standard CNIG)** — lu le 10/12/2026 dans une copie conservée par l'outil de lecture web (date de la
copie non affichée) de https://cnig.gouv.fr/IMG/pdf/252212_standard_cnig_cc_v2024_rev2025-11.pdf (version v2025-11, document
du 24/10/2025) :

- Attribut TYPESECT (table SECTEUR_CC, p. 22) : « Type du secteur classé dans une nomenclature simplifiée » ; « Valeur vide
  interdite ».
- Énumération SecteurType (§ 3.2, p. 26), « Type de secteur de la carte communale » :
  - 01 : « Secteur ouvert à la construction » ;
  - **02 : « Secteur réservé aux activités »** ;
  - 03 : « Secteur non ouvert à la construction, sauf exceptions prévues par la loi » ;
  - 99 : « Zone non couverte par la carte communale ».
- Le standard ne définit pas le code 02 au-delà de son libellé. Il renvoie (§ 2.1, p. 10, et § 2.2, p. 14) à l'article
  R. 161-5 du code de l'urbanisme : « Le ou les documents graphiques peuvent préciser qu'un secteur est réservé à
  l'implantation d'activités, notamment celles qui sont incompatibles avec le voisinage des zones habitées. »
- L'article R161-5 n'a **pas** été relu sur Légifrance : il est cité tel que le standard le reproduit.

### 2.6 `scripts/urbanisme/collecter-reel.mjs` (point 3, `bdtopo-batiments`)

La collecte est dans `scripts/urbanisme/collecter-reel.mjs` (pas dans `scripts/parcours/`).

AVANT
```js
async function collecterParcelle(p, opts) {
  …
  await c.obtenir('bdtopo-troncons', SRC.bdtopo, `https://data.geopf.fr/wfs/ows?…troncon_de_route…`);
  await c.obtenir('cadastre-voisines', SRC.cadastre, …);
```
APRÈS
```js
/** URBA-SUITE-1 (D-UR-4) — URL WFS des bâtiments BD TOPO de la parcelle : la MÊME que plu-reglement-v1 en production … */
export async function urlBatimentsBdTopo(geometrie) {
  const m = await import('../../supabase/functions/_shared/extension/bdtopoParcelle.ts');
  const anneau = m.anneauParcelle(geometrie);
  return anneau ? m.urlBatimentsParcelle(m.contourEnLambert93(anneau)) : null;
}

export async function collecterParcelle(p, opts) {
  …
  await c.obtenir('bdtopo-troncons', SRC.bdtopo, `https://data.geopf.fr/wfs/ows?…troncon_de_route…`);
  // URBA-SUITE-1 (D-UR-4) : bâtiments BD TOPO de la parcelle (réponse brute, Lambert-93) …
  let urlBat = null, raisonBat = null;
  try { urlBat = await urlBatimentsBdTopo(geometrie); } catch (e) { raisonBat = `module bdtopoParcelle.ts non chargé (…) : relancer avec node --experimental-transform-types`; }
  if (urlBat) await c.obtenir('bdtopo-batiments', SRC.bdtopo, urlBat);
  else { c.reponses.push({ nom: 'bdtopo-batiments', …, erreur: raisonBat ?? 'contour de la parcelle illisible : requête non construite' }); … }
  await c.obtenir('cadastre-voisines', SRC.cadastre, …);
```

- L'URL n'est pas recopiée : le module de production est **importé**. Aucune dérive possible entre la collecte et
  `plu-reglement-v1` (`complements.ts`, option `batiments`). Le test US1-8 le vérifie.
- `collecterParcelle` est exportée (pour le test). Le comportement en ligne de commande ne change pas.
- L'en-tête et l'aide (`--aide`, lignes 2 à 39) mentionnent la nouvelle réponse et l'option `--experimental-transform-types`.
- `rejeu.ts` lisait déjà `bdtopo-batiments` s'il est présent (URBA-RUPTURES-1) : rien à changer.

### 2.7 Fixture `supabase/functions/_shared/urbanisme/fixtures/urba-suite-1/carte-communale-reel-20261202.json` (NOUVEAU, 7,6 Ko)

Extraits des réponses **brutes** de la collecte réelle du 02/12/2026 (`C:\Users\maigr\Dev\_urba-reel\<idu>\`), avec URL,
date, statut HTTP, taille et SHA-256 du corps brut recopiés du manifeste :

- Riguepeu 323430000D0002 : `cadastre-idu` (réponse entière : contour réel, 22 sommets), `gpu-municipality` (propriétés :
  `is_rnu: false`), `gpu-zone-urba` (réponse entière : 0 objet), `gpu-secteur-cc` (propriétés entières : « ZN », TYPESECT
  « 03 », `datappro` 20161219… ; géométrie retirée : MultiPolygon de 7 991 sommets, 470 671 octets ré-indentés).
- Contrôle recalculé par cet agent le 10/12/2026 : les **22 sommets distincts** du contour sont dans le polygone réel du
  secteur (pair-impair, trous déduits). Cela ne prouve pas l'inclusion des arêtes.
- Ladapeyre 23102000AW0034 : `gpu-municipality` (`is_rnu: true`), `gpu-zone-urba` et `gpu-secteur-cc` (réponses entières,
  vides).

## 3. Tests

Copie de travail `/tmp/urba-suite-1b` (clone `--shared`, clairsemé), Node 22.23.5, un fichier par appel :
`node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <fichier>`.

### 3.1 Nouveaux (14)

`supabase/functions/_shared/urbanisme/urba-suite-1.test.ts` — **9/9**

1. Interrupteur : seul `actif` allume ; c'est le même que la synthèse RNU.
2. Décision sur données réelles : Riguepeu → lu ; Ladapeyre (RNU) → non ; éteint → jamais ; zone-urba non interrogée, en échec
   ou non vide → non.
3. URL au point **identique** à celle du manifeste du 02/12 (Riguepeu et Ladapeyre) ; sur la parcelle, contour réel.
4. Lecture sur la parcelle (réponse réelle figée) → `[{ ZN, null, 03 }]`, un seul appel ; HTTP 500, exception réseau, réponse
   sans `features` → `echec`, sans exception.
5. Chaîne de production simulée (mêmes fonctions que `gpu-parcelle-v1` et `summarizeGpu`) → vrai `construireSynthese`
   (`urbaRnu: true`) → `rnu.constructibilite.statut = non_ouvert_a_la_construction`, `interrogation = parcelle`,
   « sur l’emprise de la parcelle : ZN (TYPESECT 03 : … sauf exceptions prévues par la loi) » ; contour absent → « au point
   interrogé (le reste de la parcelle peut relever d’un autre secteur) » ; couche en échec → `non_lu` ; aucun mot interdit.
6. **Interrupteur éteint** : aucune requête `secteur-cc`, aucun champ ajouté (`stats`, `items`, vue zonage), synthèse
   identique (`deepEqual`) avec et sans la vue zonage d'avant ; rejeu toujours « point ».
7. Câblage (lecture du source) : la lecture et la transmission sont derrière `secteurCcActif` dans `gpu-parcelle-v1` et le chat.
8. Collecte : l'URL `bdtopo-batiments` est **celle que demande `plu-reglement-v1`** (`collecterComplements`,
   `batiments: true`) pour le contour réel de Paris BL0012 ; même rectangle que la transcription du 09/12.
9. Collecte complète avec `fetch` simulé (réponses figées : contour réel de Paris, transcription BD TOPO du 09/12) :
   `bdtopo-batiments` est enregistrée (URL, HTTP 200, SHA-256, source), le dossier écrit est rejoué par `rejeu.ts` →
   `batiments_bdtopo` identique → « Terrain déjà bâti : 2 bâtiment(s) de la BD TOPO sur la parcelle » ; sans la clé,
   compléments inchangés. Le dossier temporaire est supprimé.

`supabase/functions/copilot-chat/agent/urba-suite-1.test.ts` — **5/5** (mission réelle, harnais de mission-m06-1)

1. Riguepeu, conditions réelles (secteur lu sur la parcelle) : M06 arrêté « non ouvert à la construction (ZN, TYPESECT 03) …
   mairie », **0 jeton débité**, M13 retiré, M01 et M03 livrés, aucune question, aucun mot interdit.
2. TYPESECT 02 : M06 arrêté avec « secteur réservé aux activités : logement non admis, à vérifier en mairie », « ZA,
   TYPESECT 02 », R161-5, remboursé, M13 retiré, aucune question. **Variante de test** : aucune carte communale réelle à
   TYPESECT 02 n'a été collectée ; seul le code du secteur réel de Riguepeu est remplacé, et c'est écrit dans le test.
3. TYPESECT 01 (variante) : la question des règles est toujours posée (comportement d'avant gardé).
4. TYPESECT 02 avec `COPILOT_MISSION_M06_QUESTION` éteint : mêmes lignes, statuts et débits que la mission d'avant ;
   `eteint-avant.json` redonné à l'identique.
5. **Tous interrupteurs éteints** : aucun secteur lu, synthèse sans `rnu` ni `alertes`, mission identique à l'octet à
   `eteint-avant.json` (sortie figée de 7b779372).

### 3.2 Suites demandées

| Contrôle | Avant (d1affe6c, PI-3) | Après (d335f011) |
|---|---|---|
| `_shared/urbanisme/*.test.ts` | 101 / 101 | **110 / 110** (101 inchangés + 9 nouveaux) |
| `copilot-chat/agent/mission-m06-1.test.ts` | 11 / 11 | **11 / 11** |
| `copilot-chat/agent/parcours-integration-3.test.ts` | 4 / 4 | **4 / 4** |
| `copilot-chat/agent/urba-suite-1.test.ts` | — | **5 / 5** |
| `gpu-parcelle-v1/logique*.test.ts` | 4 / 4 | **4 / 4** |
| Goldens `registre-golden`, `mission-carte-golden`, `urbanisme-golden` | 17, 11, 11 | **17, 11, 11** (aucun régénéré) |
| `taille-deploiement` | 5 / 5, 3 567 424 octets, 248 fichiers | **5 / 5, 3 571 150 octets, 249 fichiers** (+ `secteurCc.ts`), sous 4 000 000 |
| Serveur complet (`copilot-chat/*`, `copilot-chat/agent/*`, `_shared/{mission-carte, mission-file, projet, billing, conversation, moteur}`), 165 fichiers | 1 085 réussis, 12 échecs, 8 sautés | **1 090 réussis, 12 échecs, 8 sautés** |

Les 12 échecs sont **les mêmes** que dans PARCOURS-INTEGRATION-3 § 3.3, tous préexistants : 10 fichiers SQL (paquet
`npm:@electric-sql/pglite` absent de la VM : `conception-c9` 1 test, `contrat-sql`, `extension-sql`, `studio-sql`, `studio`,
`vis04-sql`, `vis10-sql`, `vis14-sql`, `vis18b-sql`, `vis19-temoins-sql`) ; `lecture-reponses` 7 et `securite-p0-bilan` 7
(« câblage index.ts … expected 3, actual 4 », déjà en échec sur 083e4b4f).

tsc `--strict --noEmit` (déclaration minimale de `Deno`, TypeScript 5.9.3) :

- `secteurCc.ts`, `synthese.ts`, `urba-suite-1.test.ts` (urbanisme), `gpu-parcelle-v1/index.ts`, `mission-carte-saisie.ts`,
  `copilot-chat/agent/urba-suite-1.test.ts` et leurs imports : **0 erreur**.
- `copilot-chat/index.ts` : 11 erreurs d'environnement (types `npm:@supabase/supabase-js@2` absents, `any` implicites qui en
  découlent, `supabaseClient` du front), **les mêmes 11** sur le fichier d'avant (d1affe6c) ; aucune dans les lignes touchées.

Banc `tests/parcours` : non relancé. Il rejoue des synthèses **figées** et n'appelle ni `gpu-parcelle-v1` ni
`plu-reglement-v1` : ce lot ne peut pas le faire bouger (PARCOURS-INTEGRATION-3 § 4). Il bougera quand ses fixtures seront
refaites à partir d'une collecte qui contient `bdtopo-batiments` (§ 6).

## 4. Limites

- **Aucune lecture réseau ici.** La VM n'atteint ni `apicarto.ign.fr` ni `data.geopf.fr`. Tout est testé sur des réponses
  réelles figées. En production, l'appel `secteur-cc` sur un **contour** n'a jamais été fait : la réponse figée de Riguepeu
  est celle du **point** (02/12/2026). Elle est rendue au test pour l'URL du contour. C'est justifié par le contrôle des 22
  sommets, tous dans le secteur ZN. Sur une parcelle à cheval sur deux secteurs, la réponse au contour aura deux objets :
  `rnu.ts` dit alors « plusieurs secteurs … à vérifier en mairie » et M06 pose la question (pas d'arrêt).
- La couche n'est lue que si `zone-urba` est **vide**. Une commune dont la carte communale et un ancien zonage coexistent au GPU
  ne serait pas lue (cas non rencontré).
- Un appel réseau de plus (un seul, délai 9 s) pour chaque vue « zonage » d'une commune hors RNU sans zone-urba, interrupteur
  allumé. Si le contour n'est ni reçu ni connu, un appel au cadastre de plus. Ces appels sont faits en série après la
  première vague (la synthèse attend jusqu'à 9 s de plus dans le pire cas).
- TYPESECT 02 : « logement non admis » est la formulation **retenue par Albé (D-M06-3)**. Le standard CNIG dit seulement
  « Secteur réservé aux activités » et R161-5 « réservé à l'implantation d'activités, notamment celles qui sont incompatibles
  avec le voisinage des zones habitées » : il n'écrit pas que tout logement est exclu (logement de gardien, par exemple).
  D'où « à vérifier en mairie » dans le motif. R161-5 n'a pas été relu sur Légifrance.
- TYPESECT 02 n'est testé que sur une **variante** du secteur réel de Riguepeu : aucune carte communale réelle à secteur 02
  n'a été collectée.
- `bdtopo-batiments` : code et test seulement. La collecte n'a **pas** été lancée (réseau). Les dossiers du 02/12 n'ont pas cette
  réponse. La fixture de Paris reste une **transcription** (09/12) sans octets bruts.
- Avec un Node antérieur à 22.18 lancé sans `--experimental-transform-types`, l'import du module TypeScript échoue : la
  réponse est notée « non collectée » avec la raison, le reste de la collecte continue. La commande donnée au § 6 met l'option.
- La collecte lit toujours `gpu-secteur-cc` **au point** (inchangé, pour garder la comparaison avec le 02/12). La production lit
  désormais sur la parcelle : le rejeu et la production peuvent différer pour une parcelle à cheval.

## 5. Décisions

Prises (recommandations suivies par Albé) :

- **D-M06-3** : TYPESECT 02 → M06 arrêté et remboursé, motif « secteur réservé aux activités : logement non admis, à vérifier
  en mairie ». Fait (§ 2.5).
- **D-UR-4** : `bdtopo-batiments` dans la collecte réelle. Fait (§ 2.6) ; collecte à lancer par Albé (§ 6).
- **URBA-RNU-1 « à faire » n° 1** : `secteur-cc` lu sur la parcelle dans `gpu-parcelle-v1`. Fait (§ 2.2), derrière
  `COPILOT_URBA_RNU`.

Restent à décider :

- **D-US1-1** — allumer `COPILOT_URBA_RNU` : il agit maintenant sur **trois** fonctions (`plu-reglement-v1`, `gpu-parcelle-v1`,
  `copilot-chat`). Le secret étant commun au projet, il faut redéployer `gpu-parcelle-v1` **et** `copilot-chat` depuis cette
  branche avant de l'allumer, sinon Riguepeu garde la question. Rang inchangé dans la liste des secrets (n° 6, avant
  `COPILOT_MISSION_M06_QUESTION`). Toujours après relecture de Légifrance (URBA-RNU-1).
- **D-US1-2** — collecte : lire aussi `secteur-cc` **sur la parcelle** (`gpu-secteur-cc-parcelle`) pour que le rejeu suive la
  production ? Recommandé : oui, dans le lot du banc (non fait ici pour ne pas changer le rejeu).
- **D-US1-3** — banc : refaire les fixtures `tests/parcours/fixtures/urbanisme/*.json` depuis la nouvelle collecte, avec
  `COPILOT_URBA_RUPTURES` allumé, pour mesurer le bâti existant (Paris BL0012, Marseille 0E0219).

## 6. Commandes PowerShell (worktree `C:\Users\maigr\Dev\_wt-urba-suite-1` ; le dossier principal reste sur `main`)

### 6.1 Vérifier

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 urba-suite-1
git diff --stat parcours-integration-3 urba-suite-1
git -c core.autocrlf=false worktree add C:\Users\maigr\Dev\_wt-urba-suite-1 urba-suite-1
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\_wt-urba-suite-1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-urba-suite-1
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @("--experimental-transform-types", "--no-warnings", "--import", $S, "--import", "./scripts/crochets-tests.mjs")
# 1) Nouveaux tests (9 puis 5 attendus)
node @T --test supabase/functions/_shared/urbanisme/urba-suite-1.test.ts
node @T --test supabase/functions/copilot-chat/agent/urba-suite-1.test.ts
# 2) Urbanisme (110 attendus), M06, intégration 3, gpu-parcelle-v1
node @T --test (Get-ChildItem supabase/functions/_shared/urbanisme/*.test.ts).FullName
node @T --test supabase/functions/copilot-chat/agent/mission-m06-1.test.ts
node @T --test supabase/functions/copilot-chat/agent/parcours-integration-3.test.ts
node @T --test supabase/functions/gpu-parcelle-v1/logique.test.ts supabase/functions/gpu-parcelle-v1/logique-urba3.test.ts
# 3) Goldens et taille (17, 11, 11, 5 attendus)
node @T --test supabase/functions/copilot-chat/registre-golden.test.ts
node @T --test supabase/functions/copilot-chat/mission-carte-golden.test.ts
node @T --test supabase/functions/copilot-chat/urbanisme-golden.test.ts
node @T --test supabase/functions/copilot-chat/taille-deploiement.test.ts
# 4) Retrait du worktree
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-urba-suite-1\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-urba-suite-1
```
Attendu : `# fail 0` partout.

### 6.2 Collecter (demain, depuis le PC : la VM n'atteint pas data.geopf.fr)

Nouvelle collecte dans un **nouveau** dossier, pour garder intacte celle du 02/12 (empreintes citées par les fixtures).
À lancer **avant** l'étape 4 ci-dessus (retrait du worktree), ou après avoir recréé le worktree :

```powershell
cd C:\Users\maigr\Dev\_wt-urba-suite-1
# Les 6 parcelles prévues (dont Paris BL0012, terrain bâti) — PDF compris, comme le 02/12
node --experimental-transform-types --no-warnings scripts/urbanisme/collecter-reel.mjs --sortie C:\Users\maigr\Dev\_urba-reel-20261211
# Les 2 parcelles bâties du banc élargi absentes de la liste (point = centre de la parcelle)
node --experimental-transform-types --no-warnings scripts/urbanisme/collecter-reel.mjs --idu 132048180E0219 --cle marseille4-0E0219 --sortie C:\Users\maigr\Dev\_urba-reel-20261211
node --experimental-transform-types --no-warnings scripts/urbanisme/collecter-reel.mjs --idu 34057000CM0412 --cle castelnau-CM0412 --sortie C:\Users\maigr\Dev\_urba-reel-20261211
# Contrôle : une réponse « bdtopo-batiments » sans erreur par parcelle
Get-ChildItem C:\Users\maigr\Dev\_urba-reel-20261211 -Directory | ForEach-Object { $m = Get-Content "$($_.FullName)\manifest.json" -Raw | ConvertFrom-Json; $r = $m.reponses | Where-Object nom -eq 'bdtopo-batiments'; "{0}  HTTP {1}  {2} octets  erreur={3}" -f $_.Name, $r.statut_http, $r.octets, $r.erreur }
```
Plus rapide, sans les PDF : ajouter `--sans-pdf` (le règlement ne pourra alors pas être rejoué depuis ce dossier).

## 7. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS immobilier ; Supabase Edge Functions Deno/TypeScript). Dépôt mimmoza-front-v2. Branche proposée
« urba-suite-1 » depuis « parcours-integration-3 » (d1affe6c) ; code d335f011 ; journal
docs/mon-petit-promoteur/URBA-SUITE-1-journal.md. Non poussée, rien déployé. Aucun golden ni assertion existante modifiés.

PROBLÈMES :
1) En production, gpu-parcelle-v1 n'interrogeait pas la couche « secteur-cc » (API Carto GPU) : avec COPILOT_URBA_RNU allumé,
   la synthèse d'une commune en carte communale disait « aucun secteur renvoyé », et M06 posait une question au lieu de
   s'arrêter (Riguepeu 323430000D0002 : secteur « ZN », TYPESECT 03, non ouvert à la construction).
2) Décision D-M06-3 : un secteur TYPESECT 02 (« Secteur réservé aux activités », standard CNIG CC v2024 rév. 2025-11 ;
   art. R161-5 : « réservé à l'implantation d'activités, notamment celles qui sont incompatibles avec le voisinage des
   zones habitées ») doit aussi arrêter M06.
3) Décision D-UR-4 : la collecte réelle (scripts/urbanisme/collecter-reel.mjs) ne contenait pas les bâtiments BD TOPO.

FAIT (tout derrière les interrupteurs existants, valeur exacte « actif », éteints par défaut) :
- supabase/functions/_shared/urbanisme/secteurCc.ts (nouveau, pur) : secteurCcActif (COPILOT_URBA_RNU), doitLireSecteurCc
  (allumé, commune hors RNU, zone-urba interrogée ET vide), urlSecteurCc (https://apicarto.ign.fr/api/gpu/secteur-cc?geom=…,
  contour de la parcelle sinon point), lireSecteursCc (un appel, échec → statut 'echec'), champsReponseSecteurCc,
  champsZonageSecteurCc, interrogationDuZonage.
- gpu-parcelle-v1/index.ts : lecture secteur-cc après la première vague, contour reçu ou récupéré par l'idu ; ajoute
  stats.secteur_cc {statut, interrogation} et items.secteurs_cc [{libelle, libelong, typesect}] ; phrase dans le résumé.
- copilot-chat/index.ts : vue « zonage » de summarizeGpu reprend secteurs_cc et interrogation_secteur ; callGpu envoie
  idu / geometrie en vue zonage seulement interrupteur allumé.
- _shared/urbanisme/synthese.ts : interrogation_secteur = interrogationDuZonage(zonage.data) (« parcelle » ou « point »).
- copilot-chat/agent/mission-carte-saisie.ts (reglesDeclareesOuQuestion) : rnu_statut 'reserve_aux_activites' →
  PanneModule « secteur réservé aux activités : logement non admis, à vérifier en mairie (carte communale, <secteur> ;
  standard CNIG …, art. R161-5 …) : aucun programme de logements calculé … » → M06 remboursé, M13 retiré. Atteint seulement
  avec COPILOT_MISSION_M06_QUESTION et COPILOT_URBA_RNU.
- scripts/urbanisme/collecter-reel.mjs : réponse « bdtopo-batiments » ; URL importée de
  _shared/extension/bdtopoParcelle.ts (anneauParcelle, contourEnLambert93, urlBatimentsParcelle) = celle de
  plu-reglement-v1 ; collecterParcelle exportée ; lancer avec node --experimental-transform-types.
- Fixture réelle : _shared/urbanisme/fixtures/urba-suite-1/carte-communale-reel-20261202.json (collecte du 02/12/2026,
  Riguepeu et Ladapeyre, SHA-256 du manifeste ; 22/22 sommets du contour dans le secteur ZN).

TESTS : _shared/urbanisme/urba-suite-1.test.ts 9/9 ; copilot-chat/agent/urba-suite-1.test.ts 5/5 (Riguepeu réel → M06
arrêté TYPESECT 03 ; variante TYPESECT 02 → arrêt avec le motif ; tout éteint → mission identique à l'octet à
eteint-avant.json). Urbanisme 110/110 ; mission-m06-1 11/11 ; parcours-integration-3 4/4 ; goldens 17/11/11 ;
taille-deploiement 5/5 (3 571 150 octets) ; serveur 165 fichiers : 1 090 réussis, 12 échecs préexistants identiques
(pglite ×10, lecture-reponses 7, securite-p0-bilan 7) ; tsc --strict 0 erreur dans les fichiers touchés.

LIMITES : réseau absent (réponses figées ; la réponse secteur-cc figée est celle du point, rendue pour le contour) ; une
parcelle à cheval sur deux secteurs → « plusieurs secteurs », question posée ; TYPESECT 02 testé sur une variante ;
R161-5 non relu sur Légifrance ; collecte bdtopo-batiments non lancée.

RESTE : redéployer gpu-parcelle-v1 ET copilot-chat avant d'allumer COPILOT_URBA_RNU (D-US1-1) ; lancer la collecte
(journal § 6.2) ; lire aussi secteur-cc sur la parcelle dans la collecte (D-US1-2) ; refaire les fixtures du banc (D-US1-3).

RÈGLES : jamais « conforme », « purgé », « norme bancaire » ; aucune donnée inventée ; pas de push ni de déploiement ;
ne pas toucher _shared/mission-file/**, copilot-chat/agent/mission-m07.ts, _shared/billing/**.
```
