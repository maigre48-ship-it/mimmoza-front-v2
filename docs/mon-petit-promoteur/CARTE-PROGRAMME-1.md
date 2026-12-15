# CARTE-PROGRAMME-1 — nombre de logements souhaité et marge cible dans la mission à la carte (15/12/2026)

Branche `carte-programme-1`, partie de `livrables-ux-1` (aa695870, MEP 41 en cours de mise en ligne). Lots B5 et B8 de
LIVRABLES-UX-1 (« ce qui reste »), sur le modèle de CARTE-FONCIER-1.
Interrupteur : **`COPILOT_CARTE_PROGRAMME=actif`** (lu par `_shared/config/interrupteurs.ts` : secret individuel, sinon la
liste `COPILOT_INTERRUPTEURS` ; **éteint par défaut** ; éteint = sortie identique à l'octet, prouvé par un rejeu `cmp`).
Aucun push, aucun déploiement, aucune migration, aucune écriture Supabase. Aucun golden ni test existant modifié.

## 1. Constat

« Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à Ascain, 12 logements, prix du foncier 100 000 € » → M06 sortait le
plafond théorique (24 logements, SHAB 1 508 m²) et M07 / M13 le reprenaient : le nombre de logements demandé n'était transmis
à aucun module. La marge cible du bilan à rebours était toujours le défaut du moteur (18 % du CA HT), même quand la
conversation en donnait une.

## 2. Ce qui change (interrupteur allumé)

Nouveau module pur `supabase/functions/copilot-chat/agent/carte-programme.ts` (interrupteur, lecteurs, note, saisies,
préalables, application à M06).

### 2.1 Configurateur (site + serveur)

- **Lecteurs déterministes** du message de l'utilisateur (`ctx.message_utilisateur`, blocs de code ignorés) :
  `logementsDeLaDemande` (« 12 logements », « 18 appartements » ; ignorés : « plus de 3 logements », « dès 4 logements »,
  « 4 logements sociaux »), `surfaceMoyenneDeLaDemande` (« surface moyenne de 70 m² », « 65 m² en moyenne »),
  `margeCibleDeLaDemande` (« marge 10 % », « marge cible de 12,5 % », « 15 % de marge »). À défaut, paramètres de l'outil
  (valeur citée plus haut dans la conversation) : `nombre_logements`, `surface_moyenne_logement_m2`, `marge_cible_pct`,
  ajoutés au schéma de `mission_carte` **seulement allumé** (éteint : `OUTIL_MISSION_CARTE_DEF`, même objet). Le texte de
  l'utilisateur prime. Bornes : 1–999 logements (entier), 20–200 m², 0,5–60 %. Jamais estimé.
- **Bloc** `configurateur_mission.programmeSouhaite = { logements, surfaceMoyenneM2, margeCiblePct }`, chacun
  `{ valeur, origine: 'message' | 'outil' | 'validation' | null }` (validé par `validerMessageBlocs`). Note au modèle :
  « Nombre de logements souhaité : 12, PRÉREMPLI … M06 le retient s'il tient dans l'enveloppe … jamais un gabarit ni un
  nombre de logements affirmé » ; marge : « PRÉREMPLIE », ou « champ vide, défaut du moteur 18 %, et le bilan le dit ».
- **Site** (`ConfigurateurMission.tsx`, confirmation) : « Nombre de logements souhaité (facultatif) » (M06 coché) et
  « Marge cible (% du CA HT, facultatif) » (M13 coché), préremplis, origine dite, règle dite (« M06 retient ce nombre s'il
  tient dans l'enveloppe, sinon il le dit et propose le plafond » ; « Vide : 18 % du CA HT, valeur par défaut du moteur »),
  saisie invalide signalée (bouton inactif). Montrés seulement si le bloc porte `programmeSouhaite`.
- **Validation** : `logements_souhaites`, `surface_moyenne_m2` (seulement avec un nombre), `marge_cible_pct` dans le contexte
  de l'action ; phrases « Nombre de logements souhaité : 12. Marge cible : 10 % du CA HT. » ; relus par `lireValidation`.
  Ne changent jamais le devis. Champs vidés : message d'avant à l'identique.
- **Serveur, `valider`** : saisies `logements_souhaites`, `surface_moyenne_logement_m2`, `marge_cible_pct_ca` (exécution
  directe ET mission de fond) ; un nouveau devis après refus les garde (`origine: 'validation'`).

AVANT / APRÈS (`_shared/mission-carte/configurateur.ts`, `actionValidation`) :
```ts
// AVANT
      ...(prixFoncierNet(v.prixAcquisitionEur) !== undefined ? { prix_acquisition_eur: prixFoncierNet(v.prixAcquisitionEur)! } : {}),
      ...(empreinteScenarioNette(v.scenarioFilm) ? { scenario_film: v.scenarioFilm! } : {}),
```
```ts
// APRÈS
      ...(prixFoncierNet(v.prixAcquisitionEur) !== undefined ? { prix_acquisition_eur: prixFoncierNet(v.prixAcquisitionEur)! } : {}),
      ...(logementsSouhaitesNet(v.logementsSouhaites) !== undefined ? { logements_souhaites: logementsSouhaitesNet(v.logementsSouhaites)! } : {}),
      ...(logementsSouhaitesNet(v.logementsSouhaites) !== undefined && surfaceMoyenneNet(v.surfaceMoyenneM2) !== undefined ? { surface_moyenne_m2: surfaceMoyenneNet(v.surfaceMoyenneM2)! } : {}),
      ...(margeCibleNet(v.margeCiblePct) !== undefined ? { marge_cible_pct: margeCibleNet(v.margeCiblePct)! } : {}),
      ...(empreinteScenarioNette(v.scenarioFilm) ? { scenario_film: v.scenarioFilm! } : {}),
```
AVANT / APRÈS (`agent/mission-carte.ts`, exécution réelle) :
```ts
// AVANT
    const bloc = o.prixFoncier ? avecPrixFoncier(bloc0, o.prixFoncier) : bloc0;
    …
      ? await reel.fond.lancer(validation, devis, { …prix de vente…, ...saisieFilm, ...foncierValide })
```
```ts
// APRÈS
    const bloc1 = o.prixFoncier ? avecPrixFoncier(bloc0, o.prixFoncier) : bloc0;
    const bloc = o.programme ? avecProgrammeSouhaite(bloc1, o.programme) : bloc1;          // éteint : même objet
    …
    const programmeValide = o.programmeActif ? saisieProgrammeSouhaite(validation) : {};
    …
      ? await reel.fond.lancer(validation, devis, { …prix de vente…, ...saisieFilm, ...foncierValide, ...programmeValide })
```
AVANT / APRÈS (site, confirmation) :
```tsx
// AVANT
          {champFoncier && selection.includes('M13') && ( <ChampPrixFoncier … /> )}
          <div className="mzr-outils">
            <button … disabled={prixInvalide || foncierInvalide} onClick={confirmer}>Confirmer et lancer</button>
```
```tsx
// APRÈS
          {champFoncier && selection.includes('M13') && ( <ChampPrixFoncier … /> )}
          {champsProgramme && selection.includes('M06') && ( <ChampLogementsSouhaites id={id} valeur={logementsSaisis} … /> )}
          {champsProgramme && selection.includes('M13') && ( <ChampMargeCible id={id} valeur={margeSaisie} … /> )}
          <div className="mzr-outils">
            <button … disabled={prixInvalide || foncierInvalide || logementsInvalides || margeInvalide} onClick={confirmer}>Confirmer et lancer</button>
```

### 2.2 M06 : programme retenu ou plafond proposé

- `prealablesReels` (allumé) enveloppe le préalable de M06 (`avecProgrammeSouhaitePrealable`) et celui de M13
  (`avecMargeCiblePrealable`) ; `executeursReels` (allumé) enveloppe l'exécutant de M06 (`avecProgrammeSouhaiteM06`), qui
  calcule le plafond comme avant puis, s'il y a un programme souhaité :
  - **SHAB souhaitée = N × surface moyenne** (62 m² SHAB, défaut du moteur [H], ou celle de la conversation) ;
    **SDP = SHAB ÷ ratio SHAB/SDP du plafond** ; typologies indicatives 25 % T2 / 50 % T3 / 25 % T4 (mêmes arrondis que
    `listeTypologies` de planPropose.ts : la maquette de M07 dessine les mêmes) ;
  - **tient dans l'enveloppe** (SHAB souhaitée ≤ SHAB du plafond) → `donnees` porte le programme RETENU (`sdp_m2`,
    `shab_m2`, `logements`, `typologies`, `logements_trace`) avec la marque déjà lue par M07, M13, M17, M18 et le pont
    projet (`variante_retenue: 'PS'`, `programme_variante` avec `origine: 'souhaite'` et le `plafond`) ; bloc « Programme
    retenu pour la suite de la mission : programme souhaité (12 logements) » avec le tableau plafond / retenu ;
  - **ne tient pas** → `donnees` d'avant + `programme_souhaite.appliquee = false` et la raison ; bloc « Programme souhaité
    (30 logements) : non retenu » qui **propose le plafond** (« la suite reste sur le plafond calculé (20 logements …).
    Pour un programme plus petit, indiquez au plus 20 logements … ») ; M13 le rappelle dans ses avertissements.
- `programmeRetenuDeM06` rend `origine: 'souhaite'` ; `libelleRetenu(vr)` écrit « programme souhaité » (variante : « variante
  A », textes d'avant à l'octet) dans M13, M17 et M07.

AVANT / APRÈS (`agent/mission-carte-reels.ts`, `executeursReels` / `prealablesReels`) :
```ts
// AVANT
… M06: m06(o.plafondSaisi ?? plafondSaisiActif(), chiffres, o.gardeEmprise ?? gardeEmpriseActif()), M13: …
…
  return { M06: question ? prealableM06(…) : chiffres ? prealableM06({ chiffres: true }) : prealableM06(), M13: (o.coherence ?? coherence1Active()) ? avecCoutBaremeM13(m13f, appeler) : m13f };
```
```ts
// APRÈS
… M06: (o.carteProgramme ?? carteProgrammeActif(o.lire)) ? avecProgrammeSouhaiteM06(m06(…)) : m06(…), M13: …
…
  const m06p = question ? prealableM06(…) : chiffres ? prealableM06({ chiffres: true }) : prealableM06();
  const m13c = (o.coherence ?? coherence1Active()) ? avecCoutBaremeM13(m13f, appeler) : m13f;
  if (!(o.carteProgramme ?? carteProgrammeActif())) return { M06: m06p, M13: m13c };
  return { M06: avecProgrammeSouhaitePrealable(m06p), M13: avecMargeCiblePrealable(m13c) };
```

### 2.3 M13 (bilan) et M07 (maquette proposée)

- **M13** : sur le programme retenu (mécanisme VARIANTE-MISSION-2 : SHAB et nombre de logements fournis, provenance
  `utilisateur`, source « nombre de logements souhaité par l'utilisateur (configurateur de la mission) ») ; titre
  « … — 12 logements souhaités » (≤ 120 caractères) ; avertissement « Programme du bilan : programme SOUHAITÉ par vous au
  configurateur (12 logements, 875 m² de SDP, 744 m² de SHAB vendue) — pas le plafond calculé par M06 (…) » ; tableau
  « Programme du bilan : retenu (programme souhaité), pas le plafond ». **Marge cible saisie** → `margeCiblePct` des entrées
  du moteur (source dite), charge foncière admissible recalculée : « Charge foncière admissible : … HT pour une marge cible
  de 10 % du CA HT (marge cible saisie par l'utilisateur (configurateur de la mission)) » ; données
  `marge_cible_saisie`. Champ vide : texte d'avant (« 18 % … hypothèse par défaut [H] »). Avec un prix du foncier saisi
  (CARTE-FONCIER-1), la comparaison utilise la même marge cible.
- **M07** (`propositionDepuisLivres`) : `nb_logements` = programme retenu ; source « 12 logement(s) du programme de M06
  (programme souhaité au configurateur, retenu par M06 dans l'enveloppe — plafond calculé : 20 logements) ».
- **M17** : ligne « Programme retenu | programme souhaité au configurateur : … — plafond calculé par M06 : … (non retenu) »,
  « Bilan à rebours | sur le programme retenu (programme souhaité) : … » ; même programme exigé que M13 (inchangé).

AVANT / APRÈS (`agent/mission-carte-reels.ts`, `m13`, entrées) :
```ts
// AVANT
      provenances: { …, ...(vr ? { shabM2: 'outil' as const, nombreLogements: 'outil' as const } : {}), ...(cb ? { coutTravauxEurM2Sdp: 'outil' as const } : {}) },
      sources: { …, ...(cb ? { coutTravauxEurM2Sdp: cb.source } : {}) },
    };
```
```ts
// APRÈS
      provenances: { …, ...(vr ? { shabM2: provVr, nombreLogements: provVr } : {}), ...(cb ? { coutTravauxEurM2Sdp: 'outil' as const } : {}), ...(mcs !== null ? { margeCiblePct: 'utilisateur' as const } : {}) },
      sources: { …, ...(cb ? { coutTravauxEurM2Sdp: cb.source } : {}), ...(mcs !== null ? { margeCiblePct: SOURCE_MARGE_CIBLE_SAISIE } : {}) },
      ...(mcs !== null ? { margeCiblePct: mcs } : {}),
    };
```
(`provVr` = `'utilisateur'` pour le programme souhaité, `'outil'` pour une variante, comme avant ; `mcs` null éteint.)

## 3. Tests

`supabase/functions/copilot-chat/agent/carte-programme-1.test.ts` (11, sans réseau ; sorties d'outils FICTIVES, moteur réel) :
interrupteur ; schéma (éteint = même objet) ; lecteurs (message exact → 12, règles ignorées, bornes, priorité) ;
**rejeu ÉTEINT** du message exact (sortie identique avec ou sans message et paramètres ; validation forgée sans effet) ;
**rejeu ALLUMÉ** du message exact (+ marge 10 % passée par le modèle) : bloc préremplis, validation, M06 « 12 logements »
(plafond FICTIF 20 / 1 292 m² à côté), M13 sur 12 logements et marge 10 %, proposition M07 à 12 logements, hypothèses
transmises (`shabM2` 744, `nombreLogements` 12, `margeCiblePct` 10, provenance utilisateur) ; M06 seul ; surface moyenne
citée (70 m² → SHAB 840) ; **cas programme > enveloppe** (30 logements : non retenu, plafond proposé, M13 et M07 sur le
plafond, avertissement) ; sans saisie allumé = éteint (égalité JSON) et saisie forgée éteint ignorée ; marge seule (charge
admissible plus haute, texte) ; M17 livré sur le programme souhaité.

`src/spaces/copilot/rendu/carteProgramme1Front.test.ts` (4) : validateur du bloc ; champs rendus (« 12 », « 10 », origine,
erreurs) ; aller-retour de la validation (champs vidés = message d'avant à l'octet) ; rendu du configurateur identique avec
ou sans `programmeSouhaite` hors confirmation.

**Preuve « éteint = à l'octet »** (non commitée) : même script (proposer avec le message exact + « marge 10 % » et les trois
paramètres ; validation M01…M13 + M17 avec prix de vente ; validation forgée portant `logements_souhaites` / `marge_cible_pct` ;
`executerMission` avec saisies forgées) lancé sur un `git worktree` de `livrables-ux-1` et sur `carte-programme-1`,
interrupteurs absents : sorties JSON **identiques** (155 299 octets, `cmp`).

## 4. Vérifications (vs livrables-ux-1)

| Contrôle | livrables-ux-1 | carte-programme-1 |
|---|---|---|
| `npx tsc -b` | 0 | 0 |
| tsc index (`tsconfig.index.json`) | 0 | 0 |
| vite build (`NODE_OPTIONS=--max-old-space-size=6144`) | ok | ok (1 min 33 s) |
| `npm test` | 2 524 / 2 508 / 0 | **2 528 / 2 512 / 0** (+4), 16 ignorés |
| tests fonctions | 3 069 verts / 17 rouges connus | **3 080 verts** (+11) / **17 rouges, les mêmes** (16 Deno-only + `mep-28-interactions` daté), 10 todo, 9 ignorés |
| taille `copilot-chat` | 313 fichiers, 3 775 044 o | sources 340 fichiers / 7 502 932 o → copie **314 fichiers, 3 792 581 o** (plafond 4 000 000) |
| fonctions touchées (fermeture) | — | `copilot-chat` (verify_jwt = false) ; `plu-reglement-v1` (verify_jwt = false) n'importe de `blocs.ts` que des types et `lienPublicAdmis` : redéploiement facultatif |

## 5. Décisions et limites

- **D-CP1-1** — le texte de l'utilisateur prime sur les paramètres du modèle (comme D-CF1-1). À confirmer par Albé.
- **D-CP1-2** — critère « tient dans l'enveloppe » : SHAB souhaitée (N × surface moyenne) ≤ SHAB du plafond de M06 ; SDP
  retenue au ratio SHAB/SDP du plafond. Au-dessus : jamais forcé, plafond retenu et proposé.
- **D-CP1-3** — le programme souhaité réutilise la marque de la variante retenue (code `PS`, `origine: 'souhaite'`) : aucun
  nouveau chemin dans M07 / M13 / M17 / M18 / pont projet. Une variante retenue d'une autre source (VARIANTE-MISSION-2) ou un
  programme confirmé (terrain bâti) prime ; le programme souhaité est alors dit non retenu.
- **D-CP1-4** — typologies : répartition par défaut de la maquette (25/50/25), dite « indicative » ; la carte M07 garde
  `typologies: null` (le site applique la même répartition). Saisie des typologies : non faite.
- **D-CP1-5** — marge cible reprise « de la conversation » via le paramètre `marge_cible_pct` du modèle (le serveur ne relit
  que le message du tour) ; le lecteur déterministe couvre le message du tour.
- **D-CP1-6** — le jour où l'interrupteur devient le défaut, les goldens `mission-carte/outils-*.json` / `registre.json`
  devront être régénérés (3 paramètres) dans un commit « À VALIDER PAR ALBÉ ».
- Site modifié (champs de la confirmation) : un site non redéployé ignore `programmeSouhaite` (comportement d'avant) ; un
  serveur éteint n'envoie pas le champ. Aucun ordre de déploiement imposé.

## 6. Mise en service

1. Déployer le site et `copilot-chat` (`verify_jwt = false`) ; copie compacte régénérée juste avant :
   `node scripts/preparer-deploiement.mjs copilot-chat`.
2. Ajouter `COPILOT_CARTE_PROGRAMME` à la liste `COPILOT_INTERRUPTEURS` (avec `COPILOT_CARTE_PRIX_FONCIER` pour le message
   complet). Retour arrière : l'en retirer.
3. Contrôle : rejouer le message du 15/12 → « Nombre de logements souhaité : 12 » prérempli ; M06 « Programme retenu … 12
   logements » à côté du plafond ; bilan M13 et maquette M07 sur 12 logements.
