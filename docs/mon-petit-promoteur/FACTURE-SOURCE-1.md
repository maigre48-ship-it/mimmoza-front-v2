# FACTURE-SOURCE-1 — facturation d'un module livré dégradé par la panne d'une source (26/12/2026)

Branche `facture-source-1`, base `mep-62` (29550776). Agent seul sur l'exécution des missions.

## 1. Constat

- Missions du 26/12 (Ascain) : l'API Géorisques était injoignable. M04 « Risques » a été livré avec 1 critère mesuré sur 9
  (naturels « inconnu » 1/4, technologiques 0/1, pollution 0/2, géotechniques 0/2, « GASPAR n'a pas répondu »,
  coverage = error) et **débité plein**. Règle MC-0 : « remboursé seulement si aucun résultat visible ».
- La base applique déjà cette règle (`agent_mission_modules_regle_visible` : visible ⇒ jamais remboursé ; ligne réglée figée par
  `_agent_mission_modules_proteger`). Un module montré ne peut donc pas être remboursé ensuite sans changer MC-0.
- La couverture existe déjà dans les données : risk-study-v1 donne `criteres_mesures` / `criteres_total` par catégorie et en
  global (9 critères), et `coverage: 'error'` par source. `summarizeRisks` (copilot-chat) les transmet. La fiche M04 les
  affiche (« Critères mesurés »).
- M13 ne lit pas M04 dans le code de la mission. M17 exige M04 (`depend_de`) et écrivait « fiche Géorisques au point cadastral »
  sans condition.
- M03 (lignes PPR « Géorisques injoignable ») ne déclare pas de couverture : inchangé.

## 2. Règle (interrupteur `COPILOT_REMBOURSEMENT_COUVERTURE`, éteint)

Couverture = critères mesurés / critères attendus, déclarée par le module dans `donnees.couverture` (M04 seul aujourd'hui).
Seuils [H] : `SEUIL_COUVERTURE = 0,5`, `DUREE_RELANCE_JOURS = 7` (`_shared/mission-carte/couverture.ts`).

| Couverture | Source en panne | Issue |
|---|---|---|
| < 50 % | oui | **non livré, jamais marqué visible, remboursé intégralement** (`terminer('echec')`, MC-0 intacte). Seul un avis est montré : « Source Géorisques (…) injoignable le 26/12 à 10:42 : 1 critère mesuré sur 9 (11 %) … Relancez le module plus tard ». Les dépendants non démarrés (M17) sont retirés et remboursés par la cascade existante. |
| < 50 % | non | livré, débité, mention « couverture partielle » (il n'y a pas de panne à rembourser : décision D-FS1-3). |
| 50 à 99 % | oui ou non | livré, débité, bloc « **Couverture partielle** : 8 critères mesurés sur 9 (88 %) » sous la fiche ; raison de la ligne idem ; M17 écrit « RISQUES INCOMPLETS ». |
| 100 % | — | rien ne change ; si une relance gratuite est ouverte pour ce livrable, il est livré **sans débit**. |

Pourquoi 50 % : sous la moitié des critères, aucune catégorie n'est mesurée complètement (26/12 : 0 catégorie sur 4) et la note
globale est déjà refusée sous 7/9 (FIABILITE-CORR-1). Au-dessus, le livrable a une valeur réelle et reste dû. Pourquoi pas
« après coup » : la base interdit de rembourser un module visible. La décision est donc prise **avant** de marquer visible.

Relance gratuite (interrupteur distinct `COPILOT_RELANCE_COUVERTURE`, éteint, **après** la migration) : ouverte quand une source
était en panne (remboursé ou partiel), clé = artefacts du livrable (`risques:<idu>`), 7 jours, consommée une fois. Le module
relancé est livré avec `jetons_debites = 0` : son forfait reste dans la réservation et est rendu à la clôture.
Relance éteinte : remboursement seul, la mention dit « Relancez le module plus tard. » sans promettre la gratuité.

## 3. Cohérence récapitulatif / totaux (code lu, base non touchée)

- `mission_module_terminer` 'echec' sans visible → `statut = rembourse`, `jetons_rembourses = prix`, `jetons_consommes` inchangé.
- `mission_carte_cloturer` → `agent_mission_regler` → `copilot_settle_credits(least(consommés, réservés))` ou
  `copilot_refund_credits` si 0 : le module remboursé n'est jamais prélevé. Relance gratuite : `jetons_debites = 0`, rendu idem.
- Invariants testés à chaque scénario (miroir des contraintes) : total débité = somme des lignes ; rendu = réservé − débité ;
  jamais débit ET remboursement sur une ligne ; sous le forfait ; visible ⇒ jamais remboursé.
- Récapitulatif : M04 dans « Remboursés » avec la raison, plus un paragraphe « Couverture des sources » (et la règle).

## 4. AVANT / APRÈS (blocs modifiés)

### `_shared/mission-carte/execution.ts` — livraison d'un module
AVANT
```ts
      if (!res.artefacts.length) throw new PanneModule('livrable sans artefact vérifié');
      await p.fond?.avantLivraison(code, res);
      await p.port.marquerVisible(code);
      emissions.push({ code, blocs: res.blocs, partiel: false });
      const e = await p.port.terminer(code, 'livre', res.artefacts);
      livres.set(code, res);
      journal.push(`${code} : livré, ${e.jetonsDebites} jetons débités`);
```
APRÈS
```ts
      if (!res.artefacts.length) throw new PanneModule('livrable sans artefact vérifié');
      const cv = couverture ? evaluerCouverture(code, res.donnees, horloge(), relances) : null;
      if (cv?.issue === 'rembourse' && !p.port.etat(code)?.resultatVisibleLe) {
        const e = await p.port.terminer(code, 'echec', [], raisonCouverture(cv));
        emissions.push({ code, blocs: [blocRemboursementCouverture(cv, ligne.libelle, e.jetonsRembourses)], partiel: false });
        couvertures.push(cv);
        if (e.jetonsRembourses > 0) await ouvrirRelance(code, res.artefacts, cv);
        journal.push(`${code} : couverture ${cv.mesures}/${cv.attendus} (…injoignable), aucun débit, remboursé`);
        continue;
      }
      const montre = cv?.issue === 'partielle' || cv?.issue === 'rembourse' ? { ...res, blocs: [...res.blocs, blocCouverturePartielle(cv)] } : res;
      await p.fond?.avantLivraison(code, montre);
      await p.port.marquerVisible(code);
      emissions.push({ code, blocs: montre.blocs, partiel: false });
      let e = null;
      if (cv && relances && p.port.terminerRelance) { try { e = await p.port.terminerRelance(…); } catch { /* journal, livraison d'avant */ } }
      const gratuite = e !== null && e.statut === 'livre' && e.jetonsDebites === 0;
      if (!e) e = cv && cv.issue !== 'complete' ? await p.port.terminer(code, 'livre', res.artefacts, raisonCouverture(cv)) : await p.port.terminer(code, 'livre', res.artefacts);
      livres.set(code, montre);
      if (cv) { couvertures.push(gratuite ? { ...cv, relanceGratuite: true } : cv); if (cv.issue !== 'complete' && e.statut === 'livre') await ouvrirRelance(code, res.artefacts, cv); }
      journal.push(`${code} : livré, ${e.jetonsDebites} jetons débités${…}`);
```
Plus : `PortFacturationMission.ouvrirRelance?` / `terminerRelance?` (facultatifs), `ParametresExecution.remboursementCouverture?` /
`relancesCouverture?`, `RapportExecution.couvertures?` (présent seulement s'il y a une décision), `RelancesMemoire` et les deux
méthodes du port mémoire (mêmes règles que les RPC).

### `copilot-chat/agent/mission-carte-reels.ts` — M04
AVANT
```ts
    return { blocs: [texte(md, 'Fiche risques Géorisques.')], artefacts: [`risques:${f.idu}`] };
```
APRÈS
```ts
    const cv = couverture ? couvertureGeorisques(d) : null;
    return { blocs: [texte(md, 'Fiche risques Géorisques.')], artefacts: [`risques:${f.idu}`], ...(cv ? { donnees: { couverture: cv } } : {}) };
```
(unité foncière : somme des parcelles lues, même interrupteur ; `M04: m04(o.appeler, o.remboursementCouverture ?? remboursementCouvertureActif(o.lire))`.)

### `copilot-chat/agent/mission-carte-documents.ts` — rubrique « Risques » de M17
AVANT
```ts
      ['Risques', 'fiche Géorisques au point cadastral', `${nomModule('M04')} — Géorisques`],
```
APRÈS
```ts
      ['Risques', contenuRisquesDossier(c.livres.get('M04')), `${nomModule('M04')} — Géorisques`],
```
(sans couverture déclarée : « fiche Géorisques au point cadastral », à l'octet ; partielle : « … — **RISQUES INCOMPLETS** : 8 critères mesurés sur 9, à compléter avant tout envoi à une banque ».)

### `_shared/mission-carte/recapitulatif.ts`
AVANT : `arrets,` puis `b.perteAbsorbee > 0 ? …` — APRÈS : `arrets, couv,` (`couv` = `texteCouvertures(...)` si `rapport.couvertures`, sinon chaîne vide, filtrée).

### `copilot-chat/agent/mission-carte.ts` — consigne au modèle
AVANT `… + empriseDeclaree + noteArrets(r);` — APRÈS `… + noteArrets(r) + (r.couvertures?.length ? noteCouvertures(r.couvertures) : '');`

### `_shared/mission-carte/port-supabase.ts`
Ajout de `ouvrirRelance` (RPC `mission_relance_couverture_ouvrir`) et `terminerRelance` (RPC `mission_module_terminer_relance`,
null si `eligible: false`). Appelées seulement interrupteur `COPILOT_RELANCE_COUVERTURE` allumé.

### `src/spaces/copilot/rendu/composants/configurateur.css` — contraste (sans interrupteur)
AVANT : rien ; `.mzr-bouton--principal { color: #fff }` (rendu.css) écrasé dans le fil par
`.mzia-chat-content .copilot-chat__messages * { color: #0f172a !important }` (MimmozIAPage.css) → 2,3:1.
APRÈS
```css
.mzr-config .mzr-bouton.mzr-bouton--principal, .mzr-config .mzr-bouton.mzr-bouton--principal * { color: var(--mzr-sur-accent, #fff) !important; }
```
Blanc sur `#24577D` = 7,7:1 (AA et AAA). `ConfigurateurMission.tsx` non modifié.

## 5. Migration à décider (non appliquée)
`supabase/migrations_a_decider/20261226120000_facture_source_1_relance_couverture.sql` (+ `.verification.sql`, `_rollback.sql`) :
table `mission_relances_couverture` (RLS sans politique, service_role seul) + 2 fonctions SECURITY DEFINER service_role seul.
Aucune fonction ni contrainte existante modifiée. Pas nécessaire pour le remboursement < 50 %. Non exécutée ici (pas de PGlite).

## 6. Tests
- Nouveaux : `copilot-chat/agent/facture-source-1.test.ts` (10 tests, fixtures `__fixtures__/facture-source-1/m04-ascain.ts`
  reconstruites depuis le texte des fiches du 26/12 et du 18/12), `src/spaces/copilot/rendu/configurateurContraste.test.ts` (2).
- Suites mission (392) : 382 ok, 0 échec (todo d'avant). Autres suites qui importent ces fichiers (507) : 1 échec, **déjà présent
  sur mep-62** (`interrupteurs.test.ts`, INTERRUPTEURS-1 statique, `mission-m13b.ts`).
- `npm test` : 2798 / 2782 / 0. `npx tsc -b` : 0. `npx vite build` : tué par manque de mémoire (3 essais), non vérifié.
- Aucun test existant ni golden modifié.

## 7. Ce que verra Albé (interrupteur allumé)
- Panne Géorisques : à la place de la fiche, « Risques — non livré, remboursé (source injoignable) », l'heure de Paris et
  « Relancez le module plus tard » ; le récapitulatif liste M04 en « Remboursés » ; le Dossier banque n'est pas produit (retiré, remboursé).
- Couverture 50 à 99 % : la fiche, puis « Couverture partielle : 8 critères mesurés sur 9 (88 %) », débité ; dossier banque « RISQUES INCOMPLETS ».

## 8. Décisions pour Albé
- D-FS1-1 [H] seuil 50 % et 7 jours.
- D-FS1-2 relance gratuite après un REMBOURSEMENT (< 50 %) : comme demandé, M04 est alors gratuit au total. Variante : relance
  gratuite seulement après un module DÉBITÉ partiel (une ligne : `if (e.jetonsRembourses > 0) await ouvrirRelance(…)` à retirer).
- D-FS1-3 < 50 % SANS panne de source (donnée absente au point) : débité avec « couverture partielle ». À confirmer.
- D-FS1-4 la relance passe par une nouvelle mission : M01 (prérequis de M04) y est refacturé tant que le pré-vol « déjà fait »
  n'existe pas. Pas de bouton « Relancer » dans l'avis (registre d'actions fermé).
- D-FS1-5 M17 après un M04 remboursé : retiré par la cascade (aucun dossier banque sans risques). Le produire quand même avec
  « risques non établis » demanderait de changer `depend_de` / la cascade MC-0.
- D-FS1-6 la règle n'est pas encore annoncée au configurateur (texte `REGLE_REMBOURSEMENT` du devis, figé et enregistré) : seul le
  récapitulatif la dit.
- D-FS1-7 le même défaut de contraste touche les autres `.mzr-bouton--principal` du fil (hors configurateur) : corrigé ici pour le
  configurateur seulement.
- Limites : `portSansBlocsRelus` (mission-file/tranche.ts, cas rare de reprise avec blocs relus) ne relaie pas les méthodes de
  relance → livraison au prix normal dans ce cas. En mission de fond, l'avis d'une tranche antérieure n'est pas republié ; la raison
  de la ligne (récapitulatif) porte la mention.
