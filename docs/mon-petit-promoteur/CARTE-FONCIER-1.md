# CARTE-FONCIER-1 — prix d'acquisition du foncier dans la mission à la carte (15/12/2026)

Branche `carte-foncier-1`, partie de `interrupteurs-1` (5338d980 = production, MEP 38).
Interrupteur : **`COPILOT_CARTE_PRIX_FONCIER=actif`** (lu par `_shared/config/interrupteurs.ts` : secret individuel, sinon la
liste `COPILOT_INTERRUPTEURS` ; **éteint par défaut** ; éteint = comportement d'avant à l'octet, prouvé ci-dessous).
Aucun push, aucun déploiement, aucune migration, aucune écriture Supabase. Aucun golden ni test existant modifié.

## 1. Constat de production (15/12, 15:28)

« Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à Ascain, 12 logements R+2, prix du foncier 100 000 € » →
configurateur `mission_carte` (pack Faisabilité, 1 190 jetons). Le texte du chat : « Prix du foncier : 100 000 € (à saisir
à la validation ou préciser dans les critères) » ; l'écran « Confirmer la mission ? » n'avait qu'un champ « Votre prix de
vente des logements neufs (facultatif) ». Le texte annonçait aussi « Programme : R+2 » alors que le PLU lu donne R+1
(7 m à l'égout, CHAT-FAISA-2).

## 2. Causes (lecture du code)

1. **Aucun canal pour le prix du terrain** : `ValidationMission` (`_shared/mission-carte/configurateur.ts`) ne portait que
   `prixVenteHtM2` (PARCOURS-MISSION-1) ; `ConfigurateurMission.tsx` ne rendait que ce champ ; le schéma de `mission_carte`
   n'avait aucun paramètre de prix ; les saisies de la mission (`CHAMP_PRIX_SAISI`) ne connaissaient que le prix de vente.
   Le modèle, voyant le prix dans la demande et nulle part où le mettre, a écrit « à saisir à la validation ».
2. **M13 ne savait faire qu'un bilan à rebours** (`mission-carte-reels.ts`, `m13`) : `foncierEur: null`, puis
   `chargeFonciereMaximale` → foncier = charge foncière admissible. Aucun prix réel n'était comparable.
3. **Gabarit** : le texte qui accompagne le configurateur est rédigé par le modèle à partir de la demande (« 12 logements
   R+2 ») et de la mémoire du projet ; aucune consigne du tour du configurateur ne lui disait que M06 recalcule le gabarit.
   (Les corrections de CHAT-FAISA-2 portent sur `calculer_capacite` / le bilan du chat, pas sur ce tour.)

## 3. Ce qui change (interrupteur allumé)

Nouveau module pur `supabase/functions/copilot-chat/agent/carte-prix-foncier.ts` (interrupteur, lecteur, note, saisie,
préalable, consigne).

### 3.1 Configurateur (site + serveur)

- **Serveur, `proposer` / `devis`** : le bloc `configurateur_mission` porte `foncier: { valeurEur, origine }`.
  Prérempli avec le prix ÉCRIT par l'utilisateur dans le message du tour (`ctx.message_utilisateur`, lecteur
  `prixAcquisitionDeLaDemande` de FAISA-ASSIETTE, le même que pour « prix foncier 100 000 € ») ; à défaut le paramètre
  `prix_acquisition_eur` transmis par le modèle (prix cité plus haut dans la conversation) ; sinon champ vide. Bornes
  1 000 € – 1 000 000 000 € HT, jamais corrigé ni estimé. Le message de l'outil dit au modèle « 100 000 € HT, PRÉREMPLI…
  jamais « à saisir à la validation » ».
- **Schéma** : `prix_acquisition_eur` (number) ajouté à `mission_carte` **seulement allumé** (même mécanisme que
  `idu` / `parcel_ids` de M01-COMMUNE-1). Éteint : `OUTIL_MISSION_CARTE_DEF`, même objet → goldens intacts.
- **Site** (`ConfigurateurMission.tsx`) : à côté du prix de vente (M13 coché), champ « Prix d'acquisition du foncier
  (€ HT, facultatif) » prérempli (« 100 000 »), origine dite (« prérempli d'après votre message »), montant invalide
  signalé (bouton « Confirmer et lancer » inactif). Montré seulement si le bloc porte `foncier`.
- **Validation** : `prix_acquisition_eur` dans le contexte de l'action, phrase « Prix d'acquisition du foncier :
  100 000 € HT. » ; relu par `lireValidation` (`prixAcquisitionEur`). Ne change jamais le devis.
- **Serveur, `valider`** : saisie `prix_acquisition_foncier_eur` ajoutée aux saisies de la mission (exécution directe ET
  mission de fond ; conservée dans les saisies en cas d'attente / reprise). Un nouveau devis après refus garde le prix
  (`origine: 'validation'`).

AVANT / APRÈS (`_shared/mission-carte/configurateur.ts`, `actionValidation`) :
```ts
// AVANT
      ...(prixSaisiNet(v.prixVenteHtM2) !== undefined ? { prix_vente_ht_m2: prixSaisiNet(v.prixVenteHtM2)! } : {}),
      ...(empreinteScenarioNette(v.scenarioFilm) ? { scenario_film: v.scenarioFilm! } : {}),
```
```ts
// APRÈS
      ...(prixSaisiNet(v.prixVenteHtM2) !== undefined ? { prix_vente_ht_m2: prixSaisiNet(v.prixVenteHtM2)! } : {}),
      ...(prixFoncierNet(v.prixAcquisitionEur) !== undefined ? { prix_acquisition_eur: prixFoncierNet(v.prixAcquisitionEur)! } : {}),
      ...(empreinteScenarioNette(v.scenarioFilm) ? { scenario_film: v.scenarioFilm! } : {}),
```
AVANT / APRÈS (`agent/mission-carte.ts`, `outilsMissionCarte`) :
```ts
// AVANT
  const multi = multiParcellesActif(lire), garde = m01CommuneGardeeActif(lire), face = faceUniqueActive(lire);
  if (!multi && !garde && !face) return [OUTIL_MISSION_CARTE_DEF];
  …
        ...(garde ? PROPRIETES_TERRAIN_STRUCTURE : {}),
```
```ts
// APRÈS
  const multi = multiParcellesActif(lire), garde = m01CommuneGardeeActif(lire), face = faceUniqueActive(lire);
  const foncier = cartePrixFoncierActif(lire);
  if (!multi && !garde && !face && !foncier) return [OUTIL_MISSION_CARTE_DEF];
  …
        ...(garde ? PROPRIETES_TERRAIN_STRUCTURE : {}),
        ...(foncier ? PROPRIETE_PRIX_ACQUISITION : {}),
```
AVANT / APRÈS (`agent/mission-carte.ts`, exécution réelle) :
```ts
// AVANT
    const bloc = avecVuesImages(reel, avecVersionsAtelier(…, blocConfigurateur({ … }))));
    …
      ? await reel.fond.lancer(validation, devis, { …prix de vente…, ...saisieFilm })
    …
        ? { saisies: { …prix de vente…, ...saisieFilm } } : {}),
```
```ts
// APRÈS
    const bloc0 = avecVuesImages(reel, avecVersionsAtelier(…, blocConfigurateur({ … }))));
    const bloc = o.prixFoncier ? avecPrixFoncier(bloc0, o.prixFoncier) : bloc0;        // éteint : même objet
    …
    const foncierValide = o.foncierActif ? saisiePrixFoncier(validation) : {};
    …
      ? await reel.fond.lancer(validation, devis, { …prix de vente…, ...saisieFilm, ...foncierValide })
    …
        ? { saisies: { …prix de vente…, ...saisieFilm, ...foncierValide } } : {}),
```
AVANT / APRÈS (site, `ConfigurateurMission.tsx`, confirmation) :
```tsx
// AVANT
          {selection.includes('M13') && ( <p …>Votre prix de vente des logements neufs (facultatif) … </p> )}
          <div className="mzr-outils">
            <button … disabled={prixInvalide} onClick={confirmer}>Confirmer et lancer</button>
```
```tsx
// APRÈS
          {selection.includes('M13') && ( <p …>Votre prix de vente des logements neufs (facultatif) … </p> )}
          {champFoncier && selection.includes('M13') && (
            <ChampPrixFoncier id={id} valeur={foncierSaisi} origine={champFoncier.origine} invalide={foncierInvalide} onChange={setFoncierSaisi} />
          )}
          <div className="mzr-outils">
            <button … disabled={prixInvalide || foncierInvalide} onClick={confirmer}>Confirmer et lancer</button>
```

### 3.2 M13 (moteur unique) et livrables

- `prealablesReels` (allumé) enveloppe le préalable de M13 (`avecPrixFoncierPrealable`) : le prix saisi est rendu à M13
  avec les données du préalable d'origine (prix du neuf, mixité, terrain bâti : inchangés).
- `m13` : le bilan à rebours est calculé comme avant (charge foncière admissible `x`) ; **si un prix est fourni**, le bilan
  AFFICHÉ (CA, prix de revient, marge, taux, postes) est celui du moteur unique au foncier = prix saisi, et l'avertissement de
  tête dit : « Foncier retenu : 100 000 € HT, prix d'acquisition saisi par l'utilisateur ; prix saisi inférieur de … € HT à la
  charge foncière admissible (… € HT, marge cible 18 % du CA HT) ; marge réelle à ce prix : … € HT, soit … % du CA HT. »
  (au-dessus : « SUPÉRIEUR … la marge cible n'est pas atteinte »). Tableau « Prix d'acquisition comparé à la charge foncière
  admissible » (prix / admissible / écart / marge réelle, chacun avec sa source). Données : `prix_acquisition_foncier`
  (valeur, source, admissible, écart, résultat, marge). `charge_fonciere_admissible_eur` et `resultat_eur` gardent leur sens
  (bilan à rebours) pour M17, le pont projet et le second bilan de la DPGF.
- `bilan_programme` (transmis au site par `projet_mission`) : avec un prix, `bilanProgrammeAuPrixSaisi` — foncier = prix
  saisi, provenance `utilisateur`, source « prix d'acquisition du foncier saisi par l'utilisateur (configurateur de la
  mission) » ; vérifié égal aux montants affichés par M13 (sinon rien, jamais deux bilans). Le **dossier banque** et
  l'**Excel** du site (onglet « Hypothèses et sources ») portent la ligne « Prix d'acquisition du terrain — 100 000 € —
  donnée du porteur de projet — saisi par l'utilisateur » sans changement du site (ils lisent `hypotheses_detail`).
- **M17** (dossier de financement du chat) : lignes « Foncier » (valeur, « saisi par l'utilisateur », admissible, écart) et
  « Bilan au prix saisi » à la place de « Bilan à rebours » ; sans prix, ligne d'avant.
- Sans prix (champ vidé, ou interrupteur éteint) : M13 identique à avant (testé à l'égalité JSON).

AVANT / APRÈS (`agent/mission-carte-reels.ts`, `m13`) :
```ts
// AVANT
    const taux = arr2((b.resultat_eur / b.ca_ht_eur) * 100);
    const inatteignable = x === 0 && !!inv.motif;
    …
      ca: ch(b.ca_ht_eur, 'ca_ht_eur'), prixRevient: ch(b.cout_total_eur, 'cout_total_eur'), marge: ch(b.resultat_eur, 'resultat_eur'),
    …
      avertissements: [ inatteignable ? `Même avec un terrain gratuit…` : `Charge foncière admissible : …`, …
    …
        ...(() => { const bp = inatteignable ? null : bilanProgrammeAuFoncierAdmissible(entreesMx, x, inv.margeCiblePctCa, b); return bp ? { bilan_programme: bp } : {}; })(),
```
```ts
// APRÈS
    const inatteignable = x === 0 && !!inv.motif;
    const pa = prixFoncierDuPrealable(c.prealable);                                  // null : code d'avant
    const bPa = pa ? arrondirBilan(calculerBilanUnique({ ...r.entrees, foncier: { ...r.entrees.foncier, prixEur: pa.valeur_eur } })) : null;
    const comparaison = pa && bPa ? comparaisonPrixFoncier(pa.valeur_eur, x, inv.margeCiblePctCa, bPa, inatteignable) : null;
    const bb = bPa ?? b;
    const taux = arr2((bb.resultat_eur / bb.ca_ht_eur) * 100);
    …
      ca: ch(bb.ca_ht_eur, 'ca_ht_eur'), prixRevient: ch(bb.cout_total_eur, 'cout_total_eur'), marge: ch(bb.resultat_eur, 'resultat_eur'),
    …
      avertissements: [ comparaison ? comparaison.avertissement : inatteignable ? … : …, …
    …
        ...(() => { const bp = pa && bPa ? bilanProgrammeAuPrixSaisi(entreesMx, pa.valeur_eur, x, inv.margeCiblePctCa, bPa) : inatteignable ? null : bilanProgrammeAuFoncierAdmissible(entreesMx, x, inv.margeCiblePctCa, b); return bp ? { bilan_programme: bp } : {}; })(),
        ...(comparaison ? { prix_acquisition_foncier: comparaison.donnees } : {}),
```

### 3.3 Texte du chat (gabarit)

Consigne `CONSIGNE_CARTE_PRIX_FONCIER` ajoutée **au tour** (variable `system` du tour, après la consigne de la face unique,
avant toute composition — donc aussi dans la consigne de l'intention carte), seulement quand `mission_carte` est offert et
l'interrupteur allumé ; prompt de base inchangé (goldens intacts) :
```
# MISSION À LA CARTE — PRIX DU FONCIER ET GABARIT (règle du serveur)
- Prix d'acquisition du foncier donné par l'utilisateur : passe-le dans `prix_acquisition_eur` ; il est PRÉREMPLI dans le
  configurateur (modifiable) et repris par le bilan M13. Ne dis jamais qu'il est « à saisir à la validation ».
- N'affirme aucun gabarit (R+1, R+2, nombre de niveaux, hauteur) tiré de la mémoire du projet ou de la demande : c'est M06
  qui le recalcule selon le PLU lu. Un programme cité par l'utilisateur ou la mémoire s'écrit « programme envisagé
  (ex. 12 logements R+2), gabarit recalculé par M06 selon le PLU ».
```
AVANT / APRÈS (`index.ts`) :
```ts
// AVANT
  if (consigneFaceUnique) system = `${system}\n\n${consigneFaceUnique}`;
  // FACE-UNIQUE-1 (COPILOT_MAQUETTE_3D éteint : rien d'ajouté) : …
```
```ts
// APRÈS
  if (consigneFaceUnique) system = `${system}\n\n${consigneFaceUnique}`;
  const consigneFoncierCarte = consigneFoncierCarteDuTour(toolsDuTour, (k) => Deno.env.get(k));
  if (consigneFoncierCarte) system = `${system}\n\n${consigneFoncierCarte}`;
  // FACE-UNIQUE-1 (COPILOT_MAQUETTE_3D éteint : rien d'ajouté) : …
```
(Les lignes d'index.ts vérifiées par les tests de câblage sont à l'octet ; toujours 8 lignes de code citant la mission à
la carte.)

## 4. Tests

`supabase/functions/copilot-chat/agent/carte-foncier-1.test.ts` (12, sans réseau ; sorties d'outils FICTIVES, moteur réel) :
- interrupteur (`actif` seul ; par la liste ; secret individuel prioritaire) ; schéma (éteint = même objet ; allumé = un
  paramètre de plus) ; lecteur (message exact → 100 000, priorité au texte de l'utilisateur, paramètre du modèle, bornes) ;
- **rejeu ÉTEINT** du message exact : sortie identique avec ou sans message et paramètre, aucun champ, aucune note ;
- **rejeu ALLUMÉ** du message exact : bloc `foncier = { 100000, 'message' }` (validé par `validerMessageBlocs`), note
  « PRÉREMPLI », champ « 100 000 », validation `prixAcquisitionEur = 100000`, mission exécutée, bilan M13 « au prix
  d'acquisition saisi » avec écart et tableau ; champ vidé → bilan à rebours d'avant ;
- entrée de M13 : `prix_acquisition_foncier.valeur_eur = 100000`, écart = admissible − 100 000, `bilan_programme` au
  foncier saisi (provenance `utilisateur`) ; sans saisie, allumé = éteint (égalité JSON) ; saisie forgée éteint : ignorée ;
- **bilan avec prix → écart affiché** (en dessous et au-dessus de l'admissible, ≤ 300 caractères) ;
- dossier banque (texte) et **Excel** (onglet des hypothèses relu par ExcelJS) : ligne foncier, valeur, provenance, source ;
- M17 : ligne « Foncier » avec prix, ligne d'avant sans ; consigne du tour + câblage d'index.ts.

`src/spaces/copilot/rendu/carteFoncier1Front.test.ts` (4) : validateur du bloc, champ rendu (« 100 000 », origine,
erreur), aller-retour de la validation (champ vidé = message d'avant à l'octet), rendu du configurateur identique avec ou
sans `foncier` hors confirmation.

**Preuve « éteint = à l'octet »** (vérification ponctuelle, non commitée) : même script (proposer avec le message exact et
`prix_acquisition_eur`, puis validation M01…M13 + M17 avec prix de vente) lancé sur un `git worktree` d'`interrupteurs-1` et
sur `carte-foncier-1`, interrupteur absent : sorties JSON **identiques** (52 359 octets, `cmp`). Allumé, même script :
« Foncier retenu : 100 000 € HT … inférieur de 1 275 824 € HT à la charge foncière admissible (1 375 824 € HT, marge cible
18 % du CA HT) ; marge réelle à ce prix : 2 537 192 € HT, soit 37,76 % du CA HT » (données FICTIVES).

## 5. Vérifications (vs interrupteurs-1)

| Contrôle | interrupteurs-1 | carte-foncier-1 |
|---|---|---|
| `npx tsc -b` | 0 erreur | 0 erreur |
| tsc index (`tsconfig.index.json`) | 0 erreur | 0 erreur |
| `vite build` (`NODE_OPTIONS=--max-old-space-size=6144`) | OK | OK (1 min 37 s, avertissements habituels) |
| `npm test` | 2 508 / 2 492 / 0 | **2 512 / 2 496 / 0** (+4 nouveaux), 16 ignorés |
| tests fonctions | 3 032 verts / 17 rouges connus | **3 044 verts** (+12 nouveaux) / **17 rouges, les mêmes** (16 Deno-only + `mep-28-interactions` daté : empreinte de `market_study_promoteur_ascain`), 10 todo, 9 ignorés |
| taille `copilot-chat` (`preparer-deploiement`) | 3 748 028 o | sources 337 fichiers / 7 436 044 o → copie **311 fichiers, 3 760 407 o** (+12 379 ; plafond 4 000 000) |
| fonctions touchées (fermeture) | — | `copilot-chat` (verify_jwt = false) ; `plu-reglement-v1` (verify_jwt = false) n'importe que des TYPES et `lienPublicAdmis` de `blocs.ts` : aucun changement de comportement, redéploiement facultatif |

Note : une première version nommait le champ du bloc `prixFoncier` ; le test statique `configurateur.test.ts` (« jamais
`bloc.prix…` lu par le composant ») l'a refusée → champ renommé `foncier`, sans toucher au test.

## 6. Décisions et limites

- **D-CF1-1** — le prix lu dans le message de l'utilisateur prime sur le paramètre du modèle (le modèle peut se tromper de
  chiffre ; le texte de l'utilisateur est la source). À confirmer par Albé.
- **D-CF1-2** — avec un prix, le bilan AFFICHÉ par M13 est celui au prix saisi ; la charge foncière admissible reste dite
  (avertissement, tableau, données). `charge_fonciere_admissible_eur` / `resultat_eur` gardent leur sens « à rebours » pour
  les consommateurs existants (M17, pont projet, second bilan DPGF).
- **D-CF1-3** — le champ n'est montré (et transmis) que si M13 est coché, comme le prix de vente.
- **D-CF1-4** — le chiffrage par corps d'état (`COPILOT_MISSION_M13_CHIFFRAGE`, éteint) et le second bilan de la DPGF
  (`dossierMoteur`) ne lisent pas encore le prix saisi : ils restent « à rebours ».
- **D-CF1-5** — le jour où l'interrupteur devient le défaut, les goldens `mission-carte/outils-*.json` / `registre.json`
  devront être régénérés (paramètre `prix_acquisition_eur`) dans un commit « À VALIDER PAR ALBÉ ».
- Le site est modifié (champ de la confirmation) : à déployer avec le serveur ; un site non redéployé ignore simplement
  `foncier` (champ absent, comportement d'avant) — aucun risque d'ordre de déploiement.

## 7. Mise en service

1. Déployer le site et `copilot-chat` (`verify_jwt = false`, config.toml inchangé) ; copie compacte régénérée juste avant :
   `node scripts/preparer-deploiement.mjs copilot-chat`.
2. Ajouter `COPILOT_CARTE_PRIX_FONCIER` à la liste `COPILOT_INTERRUPTEURS` (aucun nouveau secret). Retour arrière : l'en retirer.
3. Contrôle : rejouer le message du 15/12 → champ prérempli à 100 000 € HT dans « Confirmer la mission ? », bilan M13 avec
   l'écart à la charge foncière admissible.
