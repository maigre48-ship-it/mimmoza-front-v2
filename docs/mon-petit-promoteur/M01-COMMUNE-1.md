# M01-COMMUNE-1 — M01 ne livre jamais une autre commune (lots 0 et 1 de FUSION-MISSIONS-1)

Branche `m01-commune-1`, partie de `chat-faisa-2` (3e36b39a = MEP 36, en cours de mise en production).
Interrupteur : **`COPILOT_M01_COMMUNE_GARDEE=actif`** (secret de la fonction, lu comme les autres `COPILOT_*` ; **éteint par défaut** ; éteint = comportement actuel à l'octet).
Aucun push, aucun déploiement, aucune migration, aucune écriture Supabase. Aucun golden régénéré, aucun test existant modifié.

## Incident de production (15/12)

Mission à la carte **330b348d** (type `mission_carte`). L'outil `mission_carte` (opération `proposer`) a reçu le terrain en texte libre : `adresse: "Ascain, parcelles AI0001 et AI0002"`.

### Cause
1. `lireReferenceCadastrale` (`_shared/mission-carte/parcelle-cadastrale.ts`) n'accepte que « parcelle » au singulier suivi d'un blanc, ou « section », et attend la commune **après** la référence (« … à Ascain »). Ici : pluriel « parcelles », section collée au numéro (« AI0001 ») et commune écrite **avant**.
2. `lireReferencesCadastrales` (plusieurs parcelles) lit bien « parcelles AI0001 et AI0002 », mais rejette la liste faute de commune après la dernière référence.
3. Rien n'étant lu, M01 passait au géocodeur (`get_parcelle_depuis_adresse`, BAN) avec le texte entier → parcelle **18015000AW0739 (Aubigny-sur-Nère)**. Aucune vérification ne comparait la commune trouvée à la commune écrite.
4. M01, M03, M04, M05 ont été livrés et vus → **492 jetons débités**, non remboursables par la règle R4 (résultat visible). M06 en panne (PLU d'Aubigny sans règle chiffrée), M13 / M17 / M18 retirés.

La mission de l'agent, dans la même conversation, avait reçu `criteres.idu = 64065000AI0002` + `parcel_ids` **structurés** : la mission à la carte, elle, n'avait aucun champ pour les recevoir.

## Lot 0 — lecture du terrain et garde de commune

Nouveau module `supabase/functions/_shared/mission-carte/commune-gardee.ts` (lecture pure + vérification avec réseau injecté).

### Lecture (`lireTerrainCadastral`)
- **Commune écrite en tête** : « Ascain, parcelles … », « Ascain (64) : section … », « À Ascain, … », « Commune d'Ascain 64310 - … ». Le reste est remis dans la forme des lecteurs EXISTANTS (« <références> à <commune> ») : aucune grammaire dupliquée.
- **Pluriel d'une seule référence** : « parcelles AI0001 à Ascain » (`lireListeSections`, simplement exportée de `references-cadastrales.ts`, sans changement).
- Formes lues (tests) : « parcelles AI0001 et AI0002 », « AI 1 et AI 2 », « section AI n° 1 et 2 », « AI0001+AI0002 », commune avant ou après ; IDU à 14 caractères avec ou sans commune.
- **Commune nommée** rendue avec la lecture (référence « section + numéro », ou commune écrite après un IDU : « 64065000AI0001 à Ascain »). Pour une adresse postale : `communeDeLAdresse` (« 64310 Ascain », « …, Ascain »).
- **Trace cadastrale illisible** (mot-clé cadastral suivi d'une section et d'un numéro, ou « AI0001 », que personne ne sait lire) : M01 s'arrête, le texte n'est **jamais** envoyé au géocodeur.

### Résolution commune → code INSEE
Inchangée et commune au reste du code : `resoudreReferenceCadastrale` → `communeParNom` (référentiel **geo.api.gouv.fr**, déjà utilisé par `resoudreInseeFiable` d'index.ts) puis **API Carto cadastre** (`code_insee`, `section` sur 2, `numero` sur 4) → IDU de 14 caractères rendu par le cadastre : `64065` + `000` + `AI` + `0001` = **64065000AI0001**.

### Garde (`verifierCommune`)
- Toutes les parcelles résolues dans **une** commune (Paris / Lyon / Marseille : un arrondissement vaut sa commune, table `ARRONDISSEMENTS_PLM`).
- La commune nommée est celle des parcelles : noms identiques (même normalisation que `communeParNom`) → aucun appel ; sinon le référentiel des communes dit si le nom écrit est une commune et laquelle.
- Nom écrit inconnu du référentiel (« Résidence les Pins ») : ce n'est pas une commune nommée → pas de blocage. Référentiel injoignable alors que les noms diffèrent → **vérification impossible = panne** (jamais une commune supposée).
- Échec → `PanneModule` levée par M01 **après la résolution et avant** toute lecture du bâti, tout bloc et toute livraison. Règles existantes d'`execution.ts` : M01 remboursé (aucun résultat visible, R3), dépendants retirés et remboursés, **rien n'est débité**. Message à l'utilisateur, par exemple :
  > la parcelle trouvée (18015000AW0739 — Aubigny-sur-Nère, INSEE 18015) n'est pas dans la commune demandée (Ascain, INSEE 64065). Rien n'est livré ni débité : vérifiez la référence ou donnez l'identifiant cadastral à 14 caractères
- Plusieurs parcelles (interrupteur `COPILOT_MISSION_MULTI_PARCELLES` allumé) : la même garde dans `resoudreUniteFonciere` → M01 en panne **et** récapitulatif d'avant devis « à corriger » (avant tout prix).

### AVANT / APRÈS (mission-carte-reels.ts, m01)
```ts
// AVANT
function m01(appeler: AppelerOutil, adresse: string | null, lireBati?: (idu: string) => Promise<BatiParcelle | null>, chercher?: Chercher, multi = false): Executeur {
  return async () => {
    if (!adresse) throw new PanneModule('aucune adresse de terrain dans la mission');
    if (multi && chercher) {
      const r = await resoudreUniteFonciere(adresse, chercher);
      …
    }
    const ref = chercher ? lireReferenceCadastrale(adresse) : null;
    const s: SortieOutilChat = ref ? await resoudreReferenceCadastrale(ref, chercher!) : await appeler('get_parcelle_depuis_adresse', { adresse });
    …
      commune: tx(a.commune, 120), adresse: tx(a.libelle, 200) ?? adresse,
    };
    const score = nb(a.score_confiance);
```
```ts
// APRÈS
function m01(appeler: AppelerOutil, adresse: string | null, lireBati?: (idu: string) => Promise<BatiParcelle | null>, chercher?: Chercher, multi = false, gardee = false): Executeur {
  return async () => {
    if (!adresse) throw new PanneModule('aucune adresse de terrain dans la mission');
    const lu = gardee && chercher ? lireTerrainCadastral(adresse) : null;           // éteint : null, lecture d'avant
    if (multi && chercher) {
      const r = await resoudreUniteFonciere(adresse, chercher, lu ? { communeGardee: true } : {});
      …
    }
    if (lu?.traceIllisible) throw new PanneModule(MESSAGE_TRACE_ILLISIBLE);       // jamais géocodée
    const ref = lu ? (lu.refs[0] ?? null) : chercher ? lireReferenceCadastrale(adresse) : null;
    const s: SortieOutilChat = ref ? await resoudreReferenceCadastrale(ref, chercher!) : await appeler('get_parcelle_depuis_adresse', { adresse });
    …
      commune: tx(a.commune, 120), adresse: tx(a.libelle, 200) ?? adresse,
    };
    if (lu) {                                                                      // AVANT tout affichage
      const v = await verifierCommune(ref ? lu.commune : communeDeLAdresse(adresse), [{ idu, code_insee: f.code_insee, commune: f.commune }], chercher!);
      if (!v.ok) throw new PanneModule(v.message);
    }
    const score = nb(a.score_confiance);
```
Raccordement : `executeursReels` (option `communeGardee`, défaut = interrupteur), `dependancesReelles` (exécutants, reprise, récapitulatif), `recapParcellesAvantDevis` (option `communeGardee`). La mission de fond (`mission-fond.ts`) lit l'interrupteur par le défaut d'`executeursReels`.

## Lot 1 — terrain structuré dans `mission_carte`

- **Schéma** : `outilsMissionCarte(lire)` ajoute `idu` (chaîne) et `parcel_ids` (liste de chaînes) **seulement interrupteur allumé** — même mécanisme que `COPILOT_MISSION_MULTI_PARCELLES`. Éteint : `OUTIL_MISSION_CARTE_DEF` rendu tel quel (même objet) → **aucun golden modifié** (`__golden__/mission-carte/outils-*.json`, `registre.json`, `outils-*.json` inchangés ; mission-carte-golden.test.ts vert). Aucun commit « À VALIDER » n'a donc été nécessaire.
- **Exécution** (`executerOutilMissionCarte`, opérations `proposer` et `devis`, réel et simulation) : `idu` / `parcel_ids` fournis → le terrain de la mission devient « `64065000AI0002, 64065000AI0001 à Ascain` » (IDU dans l'ordre donné, `idu` d'abord, sans doublon ; commune nommée lue dans `adresse` si elle est lisible, pour que la garde la vérifie). Ce texte est celui du configurateur, donc de la validation et de M01, qui lit les IDU par **API Carto (parcelle par IDU)**, sans géocodage. Identifiant illisible ou plus de 8 parcelles → refus motivé, rien d'affiché ni débité.
- Aucune migration : le terrain reste porté par `adresse` (configurateur, validation, `agent_missions`, reprise, mission de fond).

### AVANT / APRÈS (mission-carte.ts)
```ts
// AVANT
  const operation = input.operation;
  const adresseBrute = typeof input.adresse === 'string' && input.adresse.trim() ? input.adresse.trim().slice(0, 200) : null;
  if (deps.reel) return …
```
```ts
// APRÈS
  const operation = input.operation;
  let adresseBrute = typeof input.adresse === 'string' && input.adresse.trim() ? input.adresse.trim().slice(0, 200) : null;
  if ((operation === 'proposer' || operation === 'devis') && (deps.communeGardee ?? m01CommuneGardeeActif())) {
    const st = idusStructures(input, MAX_PARCELLES_UNITE);
    if (st.invalides.length || st.trop) return { status: 'error', … 'Rien n’est affiché ni débité …' };
    if (st.idus.length) adresseBrute = terrainDepuisIdus(st.idus, adresseBrute);
  }
  if (deps.reel) return …
```

## Tests

Nouveau fichier `supabase/functions/copilot-chat/agent/m01-commune-1.test.ts` (18 tests, sans réseau : AI0002 = réponse RÉELLE d'API Carto enregistrée ; AI0001 et AW0739 = réponses FICTIVES de même forme ; géocodeur simulé qui rend Aubigny comme le 15/12) :
- interrupteur (`actif` seulement) ;
- lecture : **texte exact de l'incident → AI0001 + AI0002 à Ascain** (constat : l'ancien lecteur n'y lit rien) ; formes réelles ; adresses postales non lues ; trace illisible ;
- résolution : `nom=ascain` → 64065 → **64065000AI0001**, **64065000AI0002** ;
- ÉTEINT : le texte de l'incident part au géocodeur et livre Aubigny (comportement d'avant, à l'identique) ;
- ALLUMÉ : texte exact de l'incident → **64065000AI0001 + 64065000AI0002 (Ascain)**, plusieurs parcelles admises ou non ; jamais « 18015 », jamais « Aubigny », jamais le géocodeur ;
- **commune divergente → panne sans débit** : adresse « 64310 Ascain » géocodée à Aubigny ; IDU d'Ascain annoncé « à Ciboure » ; assiette sur deux communes ; trace illisible ; référentiel injoignable. Chaque fois : M01 `rembourse`, aucun module livré, 0 jeton débité, aucun outil aval appelé, aucune donnée de M01 ;
- lot 1 : outil éteint = même objet ; allumé = `idu`, `parcel_ids` en plus et rien d'autre ; `proposer` avec IDU → configurateur « IDU, IDU à Ascain » (éteint : texte libre) ; validation → M01 par le cadastre ; IDU d'Aubigny annoncé à Ascain → panne sans débit.

## Vérifications (comparées à MEP 36 : npm test 2 411 / 2 395 / 0 ; fonctions 2 965 verts / 17 rouges connus)

| Vérification | Résultat |
|---|---|
| `npx tsc -b` | 0 erreur |
| `npx vite build` | construit (1 min 28 s), avertissements habituels seulement |
| `npm test` | **2 411 tests, 2 395 verts, 0 rouge**, 16 ignorés — identique à MEP 36 |
| `npx tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json --noEmit` | 0 erreur |
| tests des fonctions (node + deno-node) | 3 019 tests, **2 983 verts** (= 2 965 + les 18 nouveaux), **17 rouges = les 17 connus** (16 Deno-only + mep-28-interactions daté ; liste identique à celle de MEP 35), 10 todo, 9 ignorés |
| taille `node scripts/preparer-deploiement.mjs copilot-chat` | sources 332 fichiers / 7 366 369 octets → copie **306 fichiers, 3 724 367 octets** (< 4 000 000) ; MEP 36 : 305 fichiers, 3 712 928 octets (+1 fichier, +11 439 octets) |
| fonctions touchées (fermeture) | **copilot-chat** seule (verify_jwt = false, config.toml inchangé) |
| goldens | aucun modifié (éteint = définition d'outil d'avant, même objet) |

## Décisions et limites

- **D-M01C-1** — la vérification de commune passe par le référentiel geo.api.gouv.fr (même source que `communeParNom`) ; si les noms diffèrent et qu'il est injoignable, M01 tombe en panne (remboursé) plutôt que de livrer sans vérifier. À confirmer par Albé (alternative : livrer avec une réserve).
- **D-M01C-2** — une adresse postale sans commune lisible (« 12 rue X » seul) n'est pas vérifiable : comportement d'avant (géocodage). La garde ne porte que sur ce que le texte nomme.
- **D-M01C-3** — `COPILOT_MISSION_MULTI_PARCELLES` éteint : un terrain de plusieurs références reste traité sur la **première** (comportement d'avant, désormais vérifié pour sa commune). L'état de cet interrupteur en production est à confirmer ; pour « Ascain, parcelles AI0001 et AI0002 », l'allumer donne l'assiette des deux parcelles.
- **D-M01C-4** — le schéma `idu` / `parcel_ids` n'est montré au modèle que interrupteur allumé : les goldens éteints ne bougent pas. Le jour où l'interrupteur devient le défaut, les goldens `mission-carte/outils-{advanced,report}.json` et `registre.json` devront être régénérés dans un commit « À VALIDER PAR ALBÉ ».
- **Hors code (Q3 de FUSION-MISSIONS-1)** : geste commercial sur la mission 330b348d (492 jetons débités pour Aubigny-sur-Nère) — décision d'Albé ; aucune écriture faite.
- Le banc de parcours (`scripts/parcours/banc.ts`) n'a pas été raccordé à ce nouvel interrupteur.

## Mise en service
1. Déployer `copilot-chat` (seule fonction touchée ; `verify_jwt = false`, config.toml inchangé), copie compacte régénérée juste avant : `node scripts/preparer-deploiement.mjs copilot-chat`.
2. Secret `COPILOT_M01_COMMUNE_GARDEE=actif` (tableau de bord Supabase → Edge Functions → Secrets). Retour arrière : retirer le secret.
3. Contrôle : mission à la carte « Ascain, parcelles AI0001 et AI0002 » → récapitulatif / M01 sur 64065000AI0001 (+ AI0002 si plusieurs parcelles admises).
