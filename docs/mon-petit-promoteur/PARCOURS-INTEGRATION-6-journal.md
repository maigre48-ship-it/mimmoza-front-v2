# PARCOURS-INTEGRATION-6 — journal (11/12/2026)

Agent PARCOURS-INTEGRATION-6. Branche **`parcours-integration-6`**, créée depuis **`parcours-integration-5b`**
(`967d7634`). C'est une PROPOSITION : pas de push, aucun déploiement, aucune migration appliquée, aucune dépense, aucun
appel à l'API Anthropic, au chat de production ni à la base, aucun outil MCP Supabase. Aucun prix changé, aucune grille
activée (2026-12-h toujours INACTIVE, empreinte `dee883f6` inchangée). Aucune donnée inventée : les identifiants des
nouveaux tests sont des données d'ESSAI, nommées comme telles. La chaîne Ascain AP0350 reprend les sorties réelles figées
de PARCOURS-COMPLET-1, avec le moteur SIMULÉ de PONT-M07-ATELIER-1. Le dossier principal du site est resté sur `main`.
Travail fait dans un clone `--shared` sparse de la VM (`/tmp/pi6`, supprimé à la fin). La branche a été renvoyée par
`git fetch` dans le dépôt monté.

Problème traité : une mission NEUVE qui commande M07 avec M15 (ou M14) ne pouvait pas vendre le film ni les images. Au
moment du devis, aucune version de l'Atelier n'existait encore (« impossible ici »), et celle que M07 écrit à sa
finalisation (PONT-M07-ATELIER-1) n'arrivait qu'après.

**Aucune assertion existante modifiée, aucun golden régénéré** : il n'y a donc pas de commit « GOLDEN À VALIDER ».

## 1. Commits

| # | Commit | Contenu |
|---|---|---|
| 1 | `141c02af` | Fusion de **`pont-m07-atelier-1`** (`6e684efc`), sans conflit textuel |
| 2 | `f9bfd8c0` | Raccord du **devis** et de l'**exécution** à « Maquette produite par M07 (à venir) », plus 3 nouveaux fichiers de test |
| 3 | `f4c9b36a` | Test d'exécution : typage pour tsc `--strict`, import inutilisé retiré (ESLint) |
| 4 | (ce commit) | ce journal |

## 2. Fusion de `pont-m07-atelier-1`

Base commune : `469b0df1` (`second-bilan-recalc-1`). La branche apporte six fichiers. Un seul était modifié des deux
côtés : `_shared/mission-file/dossierMoteur.ts`. Git l'a fusionné automatiquement, sans conflit, car les zones touchées
sont disjointes. Les deux côtés sont gardés :

- **PI-5B (D-SBR-4)** : `dateRecalcul` en heure de Paris, avec `FORMAT_DATE_PARIS`. Ce bloc était à la l. 122.
- **PONT-M07-ATELIER-1** : import de `pontAtelier.ts`, et `...donneesAtelier` dans les deux branches de `finaliser`.

AVANT (parcours-integration-5b, `finaliser` de M07)
```ts
      const donneesCg = cg ? { controle_gabarit: { … } } : {};
      if (!b.applique) {
        return { blocs: [ … ], artefacts, donnees: { dossier_projet: dossier, second_bilan: null, second_bilan_refus: b.raisons, ...donneesCg } } satisfies ResultatModule;
      }
      … donnees: { dossier_projet: dossier, second_bilan: { … }, ...donneesCg },
```
APRÈS (fusion `141c02af` : date de Paris gardée plus haut dans le fichier, l. 125–140)
```ts
import { m07VersionAtelierActive, versionAtelierDeM07, type ClientAtelier } from './pontAtelier.ts';
…
      const donneesCg = cg ? { controle_gabarit: { … } } : {};
      const donneesAtelier = m07VersionAtelierActive(a.lire) ? await versionAtelierDeM07({ db: a.db as ClientAtelier, identite: a.identite, sorties, resultat }) : {};
      if (!b.applique) {
        return { …, donnees: { dossier_projet: dossier, second_bilan: null, second_bilan_refus: b.raisons, ...donneesCg, ...donneesAtelier } } satisfies ResultatModule;
      }
      … donnees: { dossier_projet: dossier, second_bilan: { … }, ...donneesCg, ...donneesAtelier },
```
Les autres fichiers sont ajoutés tels quels :
- `pontAtelier.ts`, `pontM07Atelier.test.ts` et la fixture `__fixtures__/pont-m07-atelier-1/` ;
- le journal `PONT-M07-ATELIER-1-journal.md` ;
- `pontProjet.ts`, avec `EtatPont.versionAtelier` et `versionAtelierRefus`.

Après la fusion, `pontM07Atelier` passe à **5/5**.

## 3. Raccord au DEVIS

Règle : l'entrée « **Maquette produite par M07 (à venir) »** est proposable quand quatre conditions sont réunies :
1. `COPILOT_M07_VERSION_ATELIER=actif` ;
2. M07 est vendable ici (`reel.m07` présent, sans `raisonImpossible`) ;
3. la source des versions de l'Atelier est branchée (film et/ou images) ;
4. la lecture des versions n'est pas en erreur.

Comportement de l'entrée :
- Clé `va1-m07`, `n = 0` (numéro pas encore connu), aucune date.
- Elle vient **après** les versions enregistrées, qui sont au plus 7, plus elle.
- Elle est **par défaut seulement s'il n'existe aucune autre version**.
- Le site ne la montre **que si M07 est coché**.
- Une liste vide ne rend plus M14 / M15 « impossible ici ». C'est cohérent, car M14 et M15 exigent M07.
- À la validation, elle devient `version_n: 'm07'`, **sans** `conception_id`, dans `film_scenario` et `images_vues`.
- Le serveur la relit : refus motivé si elle n'est pas proposée ici, ou si M07 n'est pas dans la sélection.
- Interrupteur éteint, ou M07 impossible : rien ne change.

### 3.1 `copilot-chat/agent/mission-m07.ts` (`avecMissionM07`)
AVANT
```ts
      m07: { raisonImpossible: raisonM07Impossible(lire, { fond: !!reel.fond }) },
```
APRÈS
```ts
      m07: {
        raisonImpossible: raisonM07Impossible(lire, { fond: !!reel.fond }),
        ...(m07VersionAtelierActive(lire) ? { versionAtelier: true as const } : {}),   // éteint : objet d'avant
      },
```

### 3.2 `copilot-chat/agent/mission-carte.ts`
Type `ModeReelMissionCarte.m07` — AVANT `{ readonly raisonImpossible: string | null }` → APRÈS
`{ readonly raisonImpossible: string | null; readonly versionAtelier?: true }`.

Calcul des raisons
```ts
// AVANT
  const raisonVersions = versionsFilm === null ? RAISON_VERSIONS_ILLISIBLES : versionsFilm && !versionsFilm.length ? RAISON_SANS_VERSION_ATELIER : null;
// APRÈS
  const versionM07 = !!(reel.m07?.versionAtelier && !reel.m07.raisonImpossible && sourceVersions);
  const raisonVersions = versionsFilm === null ? RAISON_VERSIONS_ILLISIBLES : versionsFilm && !versionsFilm.length && !versionM07 ? RAISON_SANS_VERSION_ATELIER : null;
```
`avecVersionsAtelier` (les deux appels reçoivent `versionM07`)
```ts
// AVANT
function avecVersionsAtelier(versions, bloc) {
  …
  if (!versions?.length || !(film || images)) return bloc;
  const l = versionsAtelierDevis(versions);
  return { ...bloc, versionsAtelier: l, versionAtelierDefaut: l[0].cle };
}
// APRÈS
function avecVersionsAtelier(versions, versionM07: boolean, bloc) {
  …
  const m07 = versionM07 && versions !== null && vendable(CODE_M07);
  if (!(versions?.length || m07) || !(film || images)) return bloc;
  const l = m07 ? [...versionsAtelierDevis(versions ?? []).slice(0, VERSIONS_ATELIER_MAX - 1), ENTREE_VERSION_M07_DEVIS] : versionsAtelierDevis(versions!);
  return { ...bloc, versionsAtelier: l, versionAtelierDefaut: l[0].cle };
}
```
`noteVersionAtelier` : sans l'entrée M07, le texte est identique à avant. Avec elle, la consigne vient de
`noteVersionAtelierM07` (NOUVELLE). Elle dit : « … aucune version enregistrée : « Maquette produite par M07 (à venir) »
(proposée par défaut), la maquette que M07 produira dans cette mission, proposée seulement si M07 est coché ; le film et
les images l'attendent et sont remboursés si elle ne peut pas être enregistrée… ».

Validation du film (M15)
```ts
// AVANT
      let version: VersionAtelier | null = null;
      if (versionsFilm !== undefined) {
        const v = choixVersionAtelier(versionsFilm, validation);
        …
// APRÈS
      let version: VersionAtelier | typeof VERSION_N_M07 | null = null;
      const refusM07 = validation.versionAtelier === CLE_VERSION_ATELIER_M07 ? refusVersionM07(versionM07, validation, 'M15') : null;
      if (refusM07) { …nouveau devis, rien de lancé ni débité… }
      if (validation.versionAtelier === CLE_VERSION_ATELIER_M07) version = VERSION_N_M07;
      else if (versionsFilm !== undefined) {
        const v = choixVersionAtelier(versionsFilm, validation, versionM07);   // liste vide + M07 proposable → « choisir »
        …
```
Validation des images (M14)
```ts
// AVANT
      let versionImages: VersionAtelier | null = null;
      if (versionsFilm?.length) {
        const raisonV = !validation.versionAtelier ? '…choisir…' : !(versionImages = choisirVersionAtelier(versionsFilm, validation.versionAtelier)) ? '…pas (ou plus)…' : null;
      …
      const choix = choixVuesImages(reel.images.vues, validation, versionImages ? { conceptionId: versionImages.conceptionId, n: versionImages.n } : null);
// APRÈS
      let versionImages: VersionAtelier | typeof VERSION_N_M07 | null = null;
      const choixM07 = validation.versionAtelier === CLE_VERSION_ATELIER_M07;
      if (choixM07 && !refusVersionM07(versionM07, validation, 'M14')) versionImages = VERSION_N_M07;
      if (versionsFilm?.length || (versionM07 && versionsFilm) || choixM07) {
        const raisonV = choixM07 ? refusVersionM07(versionM07, validation, 'M14') : !validation.versionAtelier ? '…choisir…'
          : !(versionImages = choisirVersionAtelier(versionsFilm ?? [], validation.versionAtelier)) ? '…pas (ou plus)…' : null;
      …
      const choix = choixVuesImages(reel.images.vues, validation, versionImages === VERSION_N_M07 ? VERSION_N_M07
        : versionImages ? { conceptionId: versionImages.conceptionId, n: versionImages.n } : null);
```
`choixVersionAtelier(versions, v)` → `choixVersionAtelier(versions, v, versionM07 = false)`. Le message « enregistrez
d'abord une version » n'est plus donné quand l'entrée M07 est proposable. NOUVELLE fonction `refusVersionM07` : « … n'est
pas proposée sur ce serveur » ou « … demande que la maquette 3D (M07) fasse partie de la mission ».

### 3.3 `_shared/mission-file/versionsAtelier.ts`, `_shared/conversation/blocs.ts`, `_shared/mission-carte/configurateur.ts`
- `blocs.ts` (NOUVEAU) : `CLE_VERSION_ATELIER_M07 = 'va1-m07'`, `LIBELLE_VERSION_ATELIER_M07`, `cleVersionDevisValide`.
  Dans le validateur du bloc :
  ```ts
  // AVANT
  if (!RE_CLE_VERSION_ATELIER.test(k)) throw …;  … n: nombre(m.n, `${c}.n`, 1, 999_999, true) …
  if (!RE_CLE_VERSION_ATELIER.test(k)) throw …   // versionAtelierDefaut
  // APRÈS
  if (!cleVersionDevisValide(k)) throw …;  … n: k === CLE_VERSION_ATELIER_M07 ? nombre(m.n, …, 0, 0, true) : nombre(m.n, …, 1, 999_999, true) …
  if (!cleVersionDevisValide(k)) throw …
  ```
  `RE_CLE_VERSION_ATELIER` est inchangé : `lireCleVersionAtelier` et `choisirVersionAtelier` ne lisent jamais `va1-m07`
  comme une version enregistrée.
- `versionsAtelier.ts` (NOUVEAU) : `ENTREE_VERSION_M07_DEVIS = { cle: 'va1-m07', n: 0, libelle: 'Maquette produite par
  M07 (à venir)', creeLe: null }`, plus les ré-exports.
- `configurateur.ts` (partagé avec le site)
  ```ts
  // AVANT
  return MODULES_VERSION_ATELIER.some((c) => selection.includes(c)) && !!b.versionsAtelier?.length;        // versionAtelierRequise
  return typeof v === 'string' && RE_CLE_VERSION_ATELIER.test(v) ? v : undefined;                          // cleVersionAtelierNette
  // APRÈS
  return MODULES_VERSION_ATELIER.some((c) => selection.includes(c)) && versionsAtelierVisibles(selection, b).length > 0;
  return typeof v === 'string' && (RE_CLE_VERSION_ATELIER.test(v) || v === CLE_VERSION_ATELIER_M07) ? v : undefined;
  // NOUVEAU : versionsAtelierVisibles(selection, b) — retire 'va1-m07' si M07 n'est pas coché ; export CLE_VERSION_ATELIER_M07
  ```

### 3.4 Site — `src/spaces/copilot/rendu/composants/ConfigurateurMission.tsx`
```tsx
// AVANT
  const versionChoisie = versionRequise ? bloc.versionsAtelier?.find((v) => v.cle === versionAtelier) ?? null : null;
  … {bloc.versionsAtelier!.map((v) => { …
      <label …>{v.libelle}{v.cle === defautVersion ? ' (la plus récente, proposée par défaut)' : ''}</label>
      <span …>{dateVersion(v.creeLe)}</span>
  … {versionChoisie && (versionFilmee ? <p>Maquette filmée : … : <p>Maquette rendue en images : …)}
// APRÈS
  const versionsVisibles = versionsAtelierVisibles(selection, bloc);
  const versionChoisie = versionRequise ? versionsVisibles.find((v) => v.cle === versionAtelier) ?? null : null;
  const versionM07 = versionChoisie?.cle === CLE_VERSION_ATELIER_M07;
  … {versionsVisibles.map((v) => { …
      <label …>{v.libelle}{v.cle === defautVersion ? (v.cle === CLE_VERSION_ATELIER_M07 ? ' (proposée par défaut : aucune version enregistrée)' : ' (la plus récente, proposée par défaut)') : ''}</label>
      <span …>{v.cle === CLE_VERSION_ATELIER_M07 ? 'écrite par M07 à sa livraison' : dateVersion(v.creeLe)}</span>
  … {versionChoisie && (versionM07 ? <p>Maquette filmée | rendue en images : la maquette produite par M07 dans cette mission (… attend M07 ; si elle ne peut pas être enregistrée, … remboursé…)</p>
      : versionFilmee ? <p>Maquette filmée : … : <p>Maquette rendue en images : …)}
```

## 4. Raccord à l'EXÉCUTION

### 4.1 NOUVEAU `_shared/mission-file/versionM07.ts`
- `VERSION_N_M07 = 'm07'`.
- `versionEcriteParM07(pont, donneesM07)` lit d'abord `pont.versionAtelier`, puis `donnees.version_atelier` de M07.
- `versionDeM07PourRendu({ db, identite, port, c, module, attenteMaxMs })` traite quatre cas :
  1. **version écrite** : `port.versionEnregistree(conceptionId, n)`, avec le même `modele_ref`. Si elle est introuvable,
     c'est une panne motivée, jamais une autre version.
  2. **refus** (`pont.versionAtelierRefus` ou `version_atelier_refus` de M07) : `PanneModule` « la maquette produite par
     M07 n'a pas pu être enregistrée comme version de l'Atelier 3D (<raison>) : rien n'est rendu, … remboursé ».
  3. **M07 livré sans rien** (moteur v1, ou interrupteur éteint à sa finalisation) : panne motivée.
  4. **M07 pas livré** : `AttenteAmont(libellé, attenteMaxMs)`.

### 4.2 `_shared/mission-file/filmMission.ts` et `imagesMission.ts`
```ts
// AVANT (lireChoixFilm / lireChoixImages)
  const n = brut.version_n;
  if (n !== undefined && n !== null && !(Number.isInteger(n) && … && typeof c === 'string')) return { ok: false, … };
// APRÈS
  const n = brut.version_n;
  if (n === VERSION_N_M07) {
    if (c !== undefined && c !== null) return { ok: false, raison: 'maquette du devis : « M07 (à venir) » ne porte pas de conception' };
    return { ok: true, choix: { …, conceptionId: null, versionN: null, versionM07: true } };
  }
  if (n !== undefined && …   // inchangé
```
Les choix gagnent un champ facultatif, `versionM07?: true`. Sans « m07 », la clé est absente : le choix est le même
qu'avant (testé). Les préalables transmettent `version_n: 'm07'`.
```ts
// AVANT — filmMission.enfiler
      if (!choix) throw new PanneModule('scénario du devis non transmis à l’exécutant du film');
      const conceptionId = choix.conceptionId ?? (await lirePont(a.db, a.identite)).conceptionId ?? null;
// APRÈS
      if (!choix) throw new PanneModule('scénario du devis non transmis à l’exécutant du film');
      if (choix.versionM07) {
        const choisie = await versionDeM07PourRendu({ db: a.db, identite: a.identite, port, c, module: 'M15', attenteMaxMs: ATTENTE_M07_FILM_MS });
        … return deposerFilm({ conception: choisie, … });
      }
      const conceptionId = …   // inchangé
// AVANT — imagesMission.enfiler
      const version = choix.versionN !== null && choix.conceptionId ? await versionEnregistree(…) : await conceptionARendre(…);
// APRÈS
      const version = choix.versionM07
        ? await versionDeM07PourRendu({ db: a.db, identite: a.identite, port, c, module: 'M14', attenteMaxMs: ATTENTE_M07_IMAGES_MS })
        : choix.versionN !== null && choix.conceptionId ? await versionEnregistree(…) : await conceptionARendre(…);
```
`saisieDesVues(vues, conceptionId?, versionN?: number | 'm07' | null)` : « m07 » produit `{ vues, version_n: 'm07' }`.
`ATTENTE_M07_FILM_MS = DELAIS_FILM.livraisonMaxMs` et `ATTENTE_M07_IMAGES_MS = DELAIS_IMAGES.livraisonMaxMs`. Ce sont
des délais propres à chaque module, de 7 jours chacun aujourd'hui.

`copilot-chat/agent/mission-film.ts` (`saisieDuScenario`) et `mission-images.ts` (`choixVuesImages`) acceptent
`'m07'`. Ils produisent la saisie explicite, sans conception ; les autres cas sont inchangés.

### 4.3 `_shared/mission-file/tranche.ts` (+ `point.ts`)
```ts
// AVANT (executeurDeFileAvecDelais)
    if (!s.travail) {
      const { travailId } = await long.enfiler(c, `mission:${p.point.cle_mission}:${code}`);
// APRÈS
    if (!s.travail) {
      let depot: { travailId: string };
      try { depot = await long.enfiler(c, `mission:${p.point.cle_mission}:${code}`); }
      catch (e) {
        if (!(e instanceof AttenteAmont)) throw e;
        const depuis = s.attenteAmont?.depuis ?? new Date(maintenant).toISOString();
        if (maintenant - Date.parse(depuis) > e.attenteMaxMs) throw new PanneModule(`${e.message} : toujours rien après …, module arrêté et remboursé s’il n’a rien montré`);
        s.attenteAmont = { depuis, libelle: e.message }; await sauver();
        throw new TravailEnFile({ code, etat: 'en_file', libelle: e.message });
      }
      const { travailId } = depot;
```
Ajouts :
- NOUVELLE classe `AttenteAmont`, dans `tranche.ts` ;
- NOUVEAU champ facultatif `SuiviModuleFile.attenteAmont` dans `point.ts`. Il n'est jamais posé hors de ce cas.
Le chemin sans délais propres (M07, `executeurDeFile`) n'est pas touché.

**Une seule version pour M14 et M15 (D-FPA-3)** : les deux exécutants lisent le MÊME `etat.mission_pont.versionAtelier`.

## 5. Tests (VM Linux, Node 22.23.5, copie `/tmp`, aucun appel réseau ni modèle)

Serveur : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <f>` ;
site : `ESBUILD_MODULE=<esbuild 0.28.2 Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <f>`.

**Nouveaux**

| Fichier | Résultat | Couvre |
|---|---|---|
| `copilot-chat/agent/pi6-version-m07.test.ts` | **5/5** | (1) devis M07 + M15, mission neuve : M15 vendable, entrée seule et par défaut, bloc validé, saisie `version_n: 'm07'`, refus sans choix, aller-retour du message ; (2) devis M07 + M14 ; (3) devis **M07 + M14 + M15** : une entrée pour les deux, même « m07 » posé ; avec versions, elle vient après et n'est pas par défaut ; 7 + 1 ; une version enregistrée reste choisissable ; (4) sans M07 : M07 impossible → pas d'entrée, site : masquée si M07 décoché, « m07 » sans M07 refusé, liste illisible → d'avant ; (5) **interrupteur éteint** (absent, « oui », « Actif ») : objet `m07` d'avant, entrée jamais proposée, règle d'avant, « m07 » refusé |
| `_shared/mission-file/pi6VersionM07.test.ts` | **6/6** | lecture du choix ; **chaîne M07 + M14 + M15 (grille h, mission neuve)** : tranche 1 → M14 / M15 « à suivre (dépend de M07) », aucun dépôt ; tranche 2 → M07 livré, version écrite, **M14 et M15 déposés sur CETTE version** (la même), jamais « dernière version » ; tranche 3 → livrés ; **échec de la version** (empreinte fausse) → M14 / M15 remboursés (0 débité) avec la raison, rien déposé ; M07 livré sans version (moteur v1, interrupteur éteint) → remboursés ; **attente bornée** (`AttenteAmont`) : attente dite, début conservé, dépôt dès que prêt, ou panne et remboursement après 7 jours ; choix d'avant inchangé |
| `src/spaces/copilot/rendu/pi6VersionM07Front.test.ts` | **3/3** | rendu React : entrée pré-choisie et bouton actif ; avec versions : la plus récente pré-choisie, entrée en dernier ; M07 décoché → masquée ; textes « à rendre en images » |

**Demandés et existants (aucun modifié)**

| Contrôle | Résultat |
|---|---|
| `pontM07Atelier` / `film-pont-atelier-1` / `pi5b-versions-m14` / `mission-film` | 5/5 ; 8/8 ; 7/7 ; 6/6 |
| Éteint : `filmMissionEteint` / `imagesMissionEteint` / `m07Filtrage` / `mission-m06-1` | 2/2 ; 3/3 ; 10/10 ; 11/11 — les `eteint-avant.json` **identiques à l'octet** (`git diff 967d7634 HEAD -- '*eteint-avant.json'` vide) |
| Mission-file : `filmMission` / `imagesMission` / `tranche` / `missionM07` / `secondBilanRecalc` / `bilanSecondPrix` / `parcoursIntegration` / `-2` / `fond` | 11 ; 11 ; 6 ; 6 ; 6 ; 6 ; 5 ; 4 ; 3 — fail 0 |
| Agent : `mission` / `mission-fond` / `mission-m07` / `parcours-mission-1` / `mission-images` / `pi5-version-atelier-images` / `film-l5-1` / `pi5b-recalcul-chat` / `urba-suite-1` / `parcours-integration-1/-2/-3` / `banque-declenchement-1` / `branchements-chat-2` | 48 ; 6 ; 5 ; 14 ; 7 ; 6 ; 10 ; 3 ; 5 ; 4 ; 6 ; 4 ; 14 ; 6 — fail 0 |
| Rendu / projet : `fileStudioServeur` / `fileStudioServeurImages` / `pontMission` | 7 ; 4 ; 8 |
| Billing : `catalogue-table` / `grille-2026-12-b` / `-d` / `-h` / `grille-m07` / `grille-film` / `grille-images` / `integration14-packs` / `mission` | 10 ; 7 (+4 sautés) ; 10 ; **12** (empreinte `dee883f6`) ; 3 ; 2 ; 2 ; 3 ; 21 — fail 0 |
| Goldens `registre-golden` / `mission-carte-golden` / `urbanisme-golden` (aucun régénéré) | 17 ; 11 ; 11 |
| **`allegement-deploiement`** | **4/4** |
| **`taille-deploiement`** | **5/5** : copie **3 719 475 octets** (267 fichiers ; sources 6 528 674, 287 fichiers), sous 4 000 000. PI-5B : 3 691 553, soit +27 922 (fusion PONT-M07 + ce lot). |
| Serveur complet (**312 fichiers**, tout `supabase/functions`) | **2 224 tests : 2 196 réussis, 20 échecs, 8 sautés**. Les 20 sont **tous préexistants** : 10 SQL `pglite` absent (`conception-c9` 1, `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04/10/14/18b-sql`, `vis19-temoins-sql`) ; `lecture-reponses` 1 et `securite-p0-bilan` 1 ; dépendances `npm:` non chargeables sous Node (`extractionPdf`, `agent-action-envoyer-v1/logique`, `interior-architect-v1` ×4, `chat-fiabilite-2`, `import-plans` 1). `chat-fiabilite-2`, `import-plans`, `interior-architect` (logique, handler), `lecture-reponses` et `securite-p0-bilan` ont été relancés sur `967d7634` : **mêmes résultats**. |
| Site (17 fichiers : les 16 de PI-5B + `pi6VersionM07Front`) | **104 réussis, 0 échec, 3 sautés** |
| tsc `--strict` `tsconfig.index.json` (index.ts et ses imports) | **0 erreur** |
| tsc ciblé (mêmes options ; index.ts + `pi6-version-m07`, `pi6VersionM07`, `versionM07.ts`, `pontM07Atelier`, `pi5b-versions-m14`, `film-pont-atelier-1`) | **0 erreur** (configuration temporaire, non commitée) |
| tsc du site sur `ConfigurateurMission.tsx` (options de `tsconfig.app.json`, temporaire) | **0 erreur** (base aussi 0) |
| ESLint (configuration du dépôt, mêmes versions installées hors du montage : eslint 9.39.5, typescript-eslint 8.66.0) sur les 20 fichiers `.ts/.tsx` touchés | **1 problème, déjà présent sur `967d7634`** : `configurateur.ts` `no-irregular-whitespace` (l. 342 → 356) |

### Banc `parcours-banc-6` contre `parcours-integration-6`

`scripts/parcours` et `tests/parcours` ont été restaurés depuis `parcours-banc-6` dans la copie. Ils ne sont pas
versionnés ici et ont été retirés après usage.

| Jeu / grille | Production | Interrupteurs allumés | PI-5B |
|---|---|---|---|
| référence, v5 | **45** | **66,95** | 45 / 66,95 |
| élargi, v5 | **22** | **27,58** | 22 / 27,58 |
| référence, v4 | **46** | **65,45** | 46 / 65,45 |
| élargi, v4 | **26** | **28,91** | 26 / 28,91 |

Tests du banc : `BANC_BRANCHE=parcours-integration-6` **19/19** ; `BANC_BRANCHE=parcours-integration-5b` **19/19**. Le banc
n'exerce ni M14 / M15 ni `COPILOT_M07_VERSION_ATELIER` : les scores sont identiques, comme attendu.

## 6. Limites

1. **Aucun essai réel** : ni chat de production, ni base, ni worker, ni moteur. Le dépôt de la version dans
   `agent-conception` au nom du serveur reste à vérifier au premier essai (limite de PONT-M07-ATELIER-1).
2. **M07 + M14 + M15 vendus ensemble** : seulement avec la grille 2026-12-h ACTIVE. Tant qu'elle est inactive, le devis
   M07 + M14 + M15 est chiffré dans la grille du film, où M14 est « bientôt » (limite 4 de PI-5). Le test de devis vérifie
   l'entrée commune et le même « m07 » posé pour le film et pour les images. Le test d'exécution, lui, construit la
   mission dans `grilleH()` : les deux modules y rendent la MÊME version.
3. **L'attente « M07 pas livré » est une sécurité.** En pratique, M14 et M15 dépendent de M07 (dépendance obligatoire du
   catalogue) : le moteur de mission les met « à suivre (dépend de M07) » tant que M07 n'est pas livré, et quand ils
   démarrent, le pont porte déjà la version ou son refus. `AttenteAmont` couvre le cas où ils démarreraient avant (ordre
   des modules, reprise). Sa durée (7 jours) s'ajoute à celle du rendu (7 jours depuis le dépôt) : le pire cas fait 14
   jours.
4. **Liste des versions illisible** : M14 / M15 restent « impossible ici », comme avant, même si l'entrée M07 serait
   proposable. Choix prudent : jamais vendu à l'aveugle.
5. **Version écrite mais `modele_ref` différent** à la relecture : panne motivée, puis remboursement. Aucune autre
   version n'est prise à sa place.
6. **Refus d'écriture** : il n'est retenté qu'à une finalisation rejouée de M07 (limite de PONT-M07-ATELIER-1). M14 / M15
   sont alors remboursés avec la raison.
7. **Fichiers `.keep` du dépôt monté** : les fetch vers le dépôt monté laissent des fichiers
   `.git/objects/pack/pack-*.keep`. La suppression est interdite dans la VM, ils n'ont pas été touchés.
8. **Lenteur d'ESLint** : ESLint lu depuis le `node_modules` monté était trop lent (chargement des règles plus de 170 s).
   Il a été relancé avec les mêmes versions installées dans `/tmp`, supprimées à la fin.

## 7. Décisions (à confirmer par Albé)

- **D-PI6-1** — Clé au devis `va1-m07`, avec `n = 0`, sans date. Saisie : `version_n: 'm07'`, **sans** `conception_id`.
  Toute autre forme est refusée : « M07 » en majuscules, ou « m07 » avec une conception.
- **D-PI6-2** — Place de l'entrée : en dernier ; par défaut seulement s'il n'existe aucune version enregistrée. Au plus 7
  versions plus elle, pour tenir dans les 8 du contrat du bloc, que je n'ai pas élargi.
- **D-PI6-3** — Une liste vide ne rend plus M14 / M15 « impossible ici » quand l'entrée est proposable. Une liste
  illisible les laisse impossibles.
- **D-PI6-4** — Le délai d'attente est propre à chaque module : M15 `ATTENTE_M07_FILM_MS` et M14
  `ATTENTE_M07_IMAGES_MS`, égaux aujourd'hui à leur délai de livraison (7 jours, D-F3). Le dépassement entraîne une panne
  motivée, puis le remboursement.
- **D-PI6-5** — M07 livré SANS version ni refus (moteur v1, ou interrupteur éteint à sa finalisation) : M14 / M15
  remboursés avec la raison. On ne se rabat jamais sur « dernière version ».

## 8. Liste unique de mise en service — changements par rapport à PARCOURS-INTEGRATION-5B § 7

Le reste (ordre, secrets, migrations) est celui de PI-5 § 8 avec les deux lignes de PI-5B.

| # | Avant (PI-5B) | Après (PI-6) |
|---|---|---|
| 0 | Redéployer `copilot-chat`, `gpu-parcelle-v1`, `plu-reglement-v1`, `dvf-comparables-v1` + **site** depuis `parcours-integration-5b` | idem depuis **`parcours-integration-6`** (copilot-chat : `mission-carte.ts`, `mission-m07.ts`, `mission-film.ts`, `mission-images.ts` et les `_shared` touchés ; site : `ConfigurateurMission.tsx`, `configurateur.ts` / `blocs.ts` partagés) |
| **22 (NOUVEAU)** | — | **PRÉREQUIS** : le **service moteur du PC** passe d'abord sur une branche Studio qui contient **`pont-m07-atelier-studio-1`** (contrat `dossier-projet` v2, `donnees.dossierProjet.studio`). Ensuite seulement : `supabase secrets set COPILOT_M07_VERSION_ATELIER=actif`, après 14 (M07), 17 (film) et/ou 20 (images). Effets : à la livraison de M07, sa maquette devient une version de l'Atelier ; au devis, « Maquette produite par M07 (à venir) » pour M14 / M15. Lu par : copilot-chat (devis, exécutant M07, exécutants M14 / M15). Retour : `supabase secrets unset COPILOT_M07_VERSION_ATELIER`. Aucune migration. |

Secret nouveau depuis PI-5B : `COPILOT_M07_VERSION_ATELIER`, et aucun autre. Sans le moteur v2, l'interrupteur allumé ne
casse rien côté M07, qui reste identique. En revanche, un client qui choisirait « M07 (à venir) » serait remboursé de
M14 / M15 (D-PI6-5). D'où l'ordre : moteur d'abord.

## 9. Vérifier sous Windows (PowerShell)

Worktree `C:\Users\maigr\Dev\_wt-pi6`, jonction `node_modules`, puis retrait. Le dossier principal reste sur `main`.

```powershell
$env:GIT_PAGER = "cat"
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -5 parcours-integration-6
git diff --stat parcours-integration-5b parcours-integration-6
git -c core.autocrlf=false worktree add --detach C:\Users\maigr\Dev\_wt-pi6 parcours-integration-6
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\_wt-pi6\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-pi6
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @("--experimental-transform-types", "--no-warnings", "--import", $S, "--import", "./scripts/crochets-tests.mjs")

# 1) Nouveaux tests, demandés, éteint à l'octet, billing, mission, goldens, taille — attendu : fail 0 partout
$L = @(
  "supabase/functions/copilot-chat/agent/pi6-version-m07.test.ts",
  "supabase/functions/_shared/mission-file/pi6VersionM07.test.ts",
  "supabase/functions/_shared/mission-file/pontM07Atelier.test.ts",
  "supabase/functions/copilot-chat/agent/film-pont-atelier-1.test.ts",
  "supabase/functions/copilot-chat/agent/pi5b-versions-m14.test.ts",
  "supabase/functions/copilot-chat/agent/mission-film.test.ts",
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/imagesMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/m07Filtrage.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m06-1.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/_shared/mission-file/imagesMission.test.ts",
  "supabase/functions/_shared/mission-file/tranche.test.ts",
  "supabase/functions/_shared/mission-file/missionM07.test.ts",
  "supabase/functions/_shared/mission-file/secondBilanRecalc.test.ts",
  "supabase/functions/copilot-chat/agent/mission-images.test.ts",
  "supabase/functions/copilot-chat/agent/pi5-version-atelier-images.test.ts",
  "supabase/functions/copilot-chat/agent/pi5b-recalcul-chat.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-h.test.ts",
  "supabase/functions/_shared/billing/catalogue-table.test.ts",
  "supabase/functions/_shared/billing/grille-film.test.ts",
  "supabase/functions/_shared/billing/grille-images.test.ts",
  "supabase/functions/_shared/billing/grille-m07.test.ts",
  "supabase/functions/_shared/billing/mission.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/agent/mission-fond.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m07.test.ts",
  "supabase/functions/copilot-chat/agent/parcours-mission-1.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/allegement-deploiement.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts"
)
foreach ($t in $L) { Write-Host "== $t"; node @T --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }

# 2) Site (attendu fail 0)
$F = @(
  "src/spaces/copilot/rendu/pi6VersionM07Front.test.ts",
  "src/spaces/copilot/rendu/filmPontAtelierFront.test.ts",
  "src/spaces/copilot/rendu/pi5VersionImagesFront.test.ts",
  "src/spaces/copilot/rendu/configurateur.test.ts",
  "src/spaces/copilot/rendu/rendu.test.ts"
)
foreach ($t in $F) { Write-Host "== $t"; node --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }

# 3) tsc strict (attendu : aucune ligne) et ESLint (attendu : 1 problème déjà connu, configurateur.ts no-irregular-whitespace)
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
$E = git diff --name-only parcours-integration-5b parcours-integration-6 | Where-Object { $_ -match '\.(ts|tsx)$' }
node node_modules/eslint/bin/eslint.js $E

# 4) Banc parcours-banc-6 contre cette branche (fichiers du banc NON versionnés ici)
#    Attendu (v5) 45 / 66,95 et 22 / 27,58 ; (v4) 46 / 65,45 et 26 / 28,91 ; tests 19 / 19
git restore --source parcours-banc-6 --worktree -- scripts/parcours tests/parcours
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
$env:BANC_BRANCHE = "parcours-integration-6"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"; Remove-Item Env:BANC_BRANCHE

# 5) Retrait : la jonction d'abord (rmdir ne supprime QUE le lien), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-pi6\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-pi6
git worktree prune
```
`--force` est nécessaire parce que les fichiers du banc, restaurés depuis `parcours-banc-6`, ne sont pas suivis dans
cette branche.

## 10. Récapitulatif pour Codex

```text
PARCOURS-INTEGRATION-6 — Mimmoza (SaaS PropTech), dépôt mimmoza-front-v2 (Supabase Edge Functions en Deno + site React).
Branche parcours-integration-6, créée depuis parcours-integration-5b (967d7634) ; NON poussée, rien déployé, aucune
migration, aucune grille activée (2026-12-h inactive, empreinte dee883f6), aucun prix changé.
Commits : 141c02af fusion de pont-m07-atelier-1 (6e684efc, sans conflit : dossierMoteur.ts garde la date de Paris de PI-5B
et ...donneesAtelier) ; f9bfd8c0 code + tests ; f4c9b36a typage / lint du test ; puis ce journal.
But : une mission NEUVE qui commande M07 + M15 (et/ou M14) peut vendre le film / les images alors qu'aucune version de
l'Atelier 3D n'existe encore. M07 écrit sa maquette comme version de l'Atelier à sa finalisation (PONT-M07-ATELIER-1,
etat.mission_pont.versionAtelier, interrupteur COPILOT_M07_VERSION_ATELIER).
DEVIS (interrupteur allumé + M07 vendable + source des versions branchée et lisible) :
- entrée « Maquette produite par M07 (à venir) », clé 'va1-m07', n = 0, après les versions enregistrées (7 au plus + elle),
  par défaut seulement s'il n'y en a aucune ; le site ne la montre que si M07 est coché (versionsAtelierVisibles,
  configurateur.ts) ; une liste vide ne rend plus M14/M15 impossibles ;
- validation : saisie explicite version_n: 'm07' sans conception_id (film_scenario et images_vues) ; refus motivé si non
  proposée ou si M07 absent de la sélection. Fichiers : copilot-chat/agent/mission-carte.ts (versionM07,
  avecVersionsAtelier, refusVersionM07, noteVersionAtelierM07), mission-m07.ts (reel.m07.versionAtelier), mission-film.ts,
  mission-images.ts, _shared/conversation/blocs.ts (CLE_VERSION_ATELIER_M07, validateur), _shared/mission-carte/
  configurateur.ts, _shared/mission-file/versionsAtelier.ts (ENTREE_VERSION_M07_DEVIS), src/…/ConfigurateurMission.tsx.
EXÉCUTION : _shared/mission-file/versionM07.ts (NOUVEAU, versionDeM07PourRendu) appelé par filmMission.enfiler et
imagesMission.enfiler quand version_n = 'm07' :
- version écrite → relue chez le propriétaire (même modele_ref) et rendue, la MÊME pour M14 et M15 (D-FPA-3) ;
- refus (versionAtelierRefus / version_atelier_refus) → PanneModule avec la raison → remboursé ;
- M07 livré sans version → remboursé ;
- M07 pas livré → AttenteAmont (tranche.ts, NOUVEAU) : attente dite dans la file, champ point.modules[code].attenteAmont,
  au plus ATTENTE_M07_FILM_MS / ATTENTE_M07_IMAGES_MS (7 jours) puis panne → remboursé.
Tests : pi6-version-m07 5/5, pi6VersionM07 6/6, pi6VersionM07Front 3/3 ; pontM07Atelier 5, film-pont-atelier-1 8,
pi5b-versions-m14 7, mission-film 6 ; eteint-avant.json identiques à l'octet ; serveur complet 2 224 tests, 20 échecs
tous préexistants (pglite, npm:, lecture-reponses, securite-p0-bilan) ; site 104/0/3 ; tsc --strict 0 erreur ; ESLint 1
problème préexistant ; taille-deploiement 3 719 475 octets < 4 000 000 ; banc parcours-banc-6 identique à PI-5B
(45/66,95 ; 22/27,58 ; v4 46/65,45 ; 26/28,91), 19/19.
Mise en service : PRÉREQUIS service moteur du PC sur une branche Studio contenant pont-m07-atelier-studio-1 (contrat v2),
puis COPILOT_M07_VERSION_ATELIER=actif après COPILOT_MISSION_M07 (14), COPILOT_MISSION_FILM (17) et/ou
COPILOT_MISSION_IMAGES (20) ; redéployer copilot-chat + site depuis parcours-integration-6. Aucune migration.
Limites : aucun essai réel ; M07+M14+M15 vendus ensemble seulement avec la grille h active ; attente M07 = sécurité (la
dépendance obligatoire retient déjà M14/M15).
```
