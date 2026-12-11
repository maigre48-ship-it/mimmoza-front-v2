# PARCOURS-BANC-6 — journal (11/12/2026)

Agent PARCOURS-BANC-6. Branche `parcours-banc-6`, créée depuis `parcours-banc-5` (293b24f1). Fichiers touchés :
`scripts/parcours/`, `tests/parcours/` et ce journal seulement. Pas de push, aucun déploiement, aucune dépense, aucun appel
à l'API Anthropic, au chat de production ni à la base, aucune donnée inventée. Le dossier principal du site est resté sur
`main`. Journaux lus : PARCOURS-BANC-5, BILAN-SECOND-PRIX-1, SECOND-BILAN-RECALC-1, PARCOURS-INTEGRATION-4.

Décisions d'Albé du 11/12/2026 (« on valide tes recommandations ») appliquées :

- **D-B5-1** : la grille v5 est validée.
- **D-B5-2** : les planchers de `parcours-integration-3` sont validés.
- **D-BSP-2** : en « interrupteurs allumés », le banc rejoue M07 après M13 et allume `COPILOT_SECOND_BILAN_PRIX_M13`.
- **D-B5-4** : Castelnau garde l'hypothèse « emprise 40 % ». Rien n'a changé ici.
- **D-B5-5** : des planchers v5 sont posés pour la branche intégrée la plus récente.

| Commit | Contenu |
|---|---|
| `c6467a3e` | 1. Mode « interrupteurs allumés » : M07 rejoué dans l'ordre réel de la tâche de fond et `COPILOT_SECOND_BILAN_PRIX_M13` allumé ; `COPILOT_URBA_RNU` exercé ; les deux autres interrupteurs ne sont pas exercés et la sortie dit pourquoi. Grille v5 marquée « validée ». |
| `44b7850d` | 2. **PLANCHERS v5 — DÉCISION ALBÉ 11/12** : `parcours-integration-4` et `parcours-integration-5` aux valeurs mesurées ; les planchers v5 de PI-3 sont notés validés. |
| (ce commit) | ce journal |

Le commit 1 ne modifie **aucune assertion**. Les assertions ne changent que dans le commit 2, celui des planchers. **Aucun
plancher existant n'a été modifié ni abaissé** : le diff de `planchers*.json` ne retire qu'une ligne de texte (règle / note
de `grille_v5`, « À VALIDER » devenu « VALIDÉS »).

**Commits de banc-5 validés (point 4).** Le commit « GRILLE À VALIDER PAR ALBÉ » (94b17c9c, grille v5) et le commit
« PLANCHERS À VALIDER PAR ALBÉ » (d156aceb, planchers de `parcours-integration-3`) sont **validés par Albé le 11/12/2026**
(D-B5-1, D-B5-2). Il n'y a rien à refaire : les valeurs sont inchangées. Seuls les libellés ont changé : la grille v5
s'affiche « validée par Albé le 11/12, D-B5-1 », et la règle de `grille_v5` dans les fichiers de planchers dit « VALIDÉS ».

## 1. Changements (AVANT / APRÈS)

### 1.1 M07 dans l'ordre réel de la tâche de fond (`scripts/parcours/banc.ts`, D-BSP-2)

En production, M07 est un module long (`tranche.ts`, `executeurDeFile`). Il se déroule en deux tranches :

1. **Tranche 1.** M07 dépose son travail dans la file du moteur (`TravailEnFile`, module « à suivre »). Les autres modules
   continuent : M13, M18 et M17 sont livrés.
2. **Tranche suivante.** M07 relit le travail fini puis le finalise. M13 est alors déjà livré.

Jusqu'ici, le banc déposait et finalisait M07 d'un trait, dans l'ordre du devis (M07 avant M13). Le second bilan ne
trouvait donc jamais le prix de M13 (PARCOURS-BANC-5 § 2.3, BILAN-SECOND-PRIX-1 § 4.1).

Le banc reproduit maintenant ces deux temps, avec les fonctions réelles :

- `executerMission` avec l'option `fond` ;
- puis `reprendreMission` avec les modules déjà livrés.

Il n'y a **pas** de réordonnancement artificiel du devis. Le moteur reste SIMULÉ : c'est la sortie figée de
PARCOURS-MOTEUR-1, pour Ascain AP0350 seulement.

**Exécutant de M07** — AVANT
```ts
  const lireEnv = (k: string) => ({ COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1' } as Record<string, string>)[k] ?? process.env[k];
  const executeur = (cas: string): NonNullable<Executeurs[CodeModule]> => async (ctx) => {
    if (cas !== CAS_M07_FIGE) throw new execution.PanneModule(`${NON_REJOUABLE} : …`);
    … // faux client, executeurDossierProjet
    const { travailId } = await ex.enfiler(ctx, 'mission:banc-m07:M07');
    const job = t.moteur_jobs[0];
    job.statut = 'termine'; // MOTEUR SIMULÉ
    job.resultat = structuredClone(fige);
    const etat = await ex.lire(travailId);
    return await ex.finaliser(etat?.resultat ?? {}, ctx);
  };
  return (outilsM07 = { …, executeur, prealable: m7.prealableM07 });
```
APRÈS
```ts
  const secondBilanPrixM13 = typeof dm.secondBilanPrixM13Actif === 'function';
  const lireEnv = (k: string) => ({ COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_SECOND_BILAN_PRIX_M13: 'actif' } as Record<string, string>)[k] ?? process.env[k];
  const executeur = (cas: string, fond: boolean): NonNullable<Executeurs[CodeModule]> => {
   let travail: TravailM07 | null = null;           // un exécutant PAR MISSION
   return async (ctx) => {
    if (cas !== CAS_M07_FIGE) throw new execution.PanneModule(`${NON_REJOUABLE} : …`);
    if (travail) {                                   // tranche suivante : travail fini → finalisation (M13 livré)
      const etat = await travail.ex.lire(travail.travailId);
      return await travail.ex.finaliser(etat?.resultat ?? {}, ctx);
    }
    … // faux client, executeurDossierProjet, enfiler, MOTEUR SIMULÉ (inchangé)
    travail = { ex, travailId };
    const TEF = (execution as Obj).TravailEnFile as (new (a: unknown) => Error) | undefined;
    if (fond && TEF) throw new TEF({ code: 'M07', etat: 'en_file', libelle: 'travail déposé dans la file du service moteur (BANC : moteur SIMULÉ, finalisé à la tranche suivante)', travailId });
    const etat = await ex.lire(travailId);           // sans mission de fond : d'un trait, comme avant
    return await ex.finaliser(etat?.resultat ?? {}, ctx);
   };
  };
  return (outilsM07 = { …, executeur, prealable: m7.prealableM07, secondBilanPrixM13 });
```

**Rejeu de la mission (`rejouer`)** — AVANT
```ts
  const bruts: Executeurs = m07 ? { ...bruts0, M07: m07.executeur(c.cle) } : bruts0;
  …
  const r1 = await executerMission({ ...commun, validation } as never);
  let r: RapportExecution = r1;
  …
      const livres = new Map([...rendus].filter(([code]) => port.etat(code)?.statut === 'livre'));
      r = await execution.reprendreMission({ ...commun, saisies: { [sim.champ]: valeur }, livres } as never);
  …
    const conv: MessageProjet[] = [{ role: 'user', text: `Fais-moi le dossier complet de ${adresse}` }, messageDe(r1, 0)];
    if (reponseSimulee) conv.push({ role: 'user', text: reponseSimulee.texte }, messageDe(r, 1));
  …
    journal: reponseSimulee ? [...r1.journal, `réponse SIMULÉE pour le banc (…)`, ...r.journal] : r.journal,
```
APRÈS
```ts
  const bruts: Executeurs = m07 ? { ...bruts0, M07: m07.executeur(c.cle, o.fond) } : bruts0;
  …
  const livresDuPort = () => new Map([...rendus].filter(([code]) => port.etat(code)?.statut === 'livre'));
  const rapports: { r: RapportExecution; etiquette: string | null; apresReponse: boolean }[] = [];
  const tranchesSuivantes = async (x0, apresReponse) => {      // comme tranche.ts : au plus 3 tranches de plus
    let x = x0;
    for (let i = 0; i < 3 && x.statut === 'a_suivre' && typeof (execution as Obj).reprendreMission === 'function'; i++) {
      x = await execution.reprendreMission({ ...commun, livres: livresDuPort() } as never);
      rapports.push({ r: x, etiquette: `tranche suivante de la mission de fond (PARCOURS-BANC-6) : reprise de …`, apresReponse });
    }
    return x;
  };
  const r0 = await executerMission({ ...commun, validation } as never);
  rapports.push({ r: r0, etiquette: null, apresReponse: false });
  const r1 = await tranchesSuivantes(r0, false);
  …
      const rr = await execution.reprendreMission({ ...commun, saisies: { [sim.champ]: valeur }, livres: livresDuPort() } as never);
      rapports.push({ r: rr, etiquette: `réponse SIMULÉE pour le banc (…)`, apresReponse: true });
      r = await tranchesSuivantes(rr, true);
  …
    // un message du chat par rapport (tranches de fond comprises), la réponse simulée avant sa reprise
    rapports.forEach((x, i) => { if (x.apresReponse && !dejaRepondu && reponseSimulee) conv.push({ role: 'user', … }); conv.push(messageDe(x.r, i)); });
  …
    journal: rapports.flatMap((x) => [...(x.etiquette ? [x.etiquette] : []), ...x.r.journal]),
```
Voici le journal rejoué d'Ascain AP0350 en « interrupteurs allumés » sur PI-4 :

```text
réservation : 1680 jetons
M01 … M06 : livré
M07 : travail déposé dans la file du service moteur (BANC : moteur SIMULÉ, finalisé à la tranche suivante)
M13 : livré, 309 jetons débités
M18 : livré ; M17 : livré
à suivre : M07
tranche suivante de la mission de fond (PARCOURS-BANC-6) : reprise de M07
reprise : M01, M03, M04, M05, M06, M13, M18, M17 déjà livré(s)
M07 : livré, 490 jetons débités
clôture : 1680 débités, 0 remboursés, 0 rendus sur 1680 réservés
```

Le second bilan est maintenant **calculé**. La mesure `secondBilanM07` vaut `true` et `refusSecondBilanM07` vaut `null`.

En production actuelle (mode `production`), rien ne change, parce que `m07` y est `null` et que l'option `fond` est
éteinte. Les missions rejouées sont **identiques** à celles de banc-5 sur PI-3, PI-4 et PI-5, pour les deux jeux de
parcelles (comparaison JSON des missions, durée exclue).

### 1.2 `COPILOT_URBA_RNU` exercé (`scripts/parcours/banc.ts` + nouvelle fixture)

En production, `plu-reglement-v1` appelle `construireSynthese` avec `urbaRnu: true`. Pour une commune au RNU ou en carte
communale, la synthèse reçoit alors le bloc suivant (`synthese.ts`, l. 267) :

```ts
rnu = syntheseRnu({ regime, idu, commune, date_consultation, secteurs_cc, interrogation_secteur })
```

Les synthèses du banc sont figées, calculées avec l'interrupteur éteint. Le banc leur joint maintenant ce même bloc, en
appelant **la fonction `syntheseRnu` de la branche** avec les mêmes entrées, lues dans la synthèse figée. Le secteur de
carte communale n'est fourni **que si la branche lit cette couche** (`secteurCc.ts`, URBA-SUITE-1 : présent dans PI-4 et
PI-5, absent de PI-3). Dans ce cas, la valeur vient de la **collecte réelle du 02/12/2026**.

AVANT (`outilsSimules`, outil `synthese_urbanisme`)
```ts
      const s = ext && existsSync(ext) ? obj(lireJson(ext).synthese) : c.urbanisme && existsSync(fx) ? obj(lireJson(fx).synthese) : null;
```
APRÈS
```ts
      const s0 = ext && existsSync(ext) ? obj(lireJson(ext).synthese) : c.urbanisme && existsSync(fx) ? obj(lireJson(fx).synthese) : null;
      const s = s0 && rnu ? rnu.joindre(s0) : s0; // PARCOURS-BANC-6 : COPILOT_URBA_RNU (« interrupteurs allumés »)
```
Nouveau code (`chargerRnu`, exporté) :

```ts
  const joindre = (s) => {
    if ((s.regime !== 'rnu' && s.regime !== 'carte_communale') || s.rnu) return s;
    const c = secteurCc && s.regime === 'carte_communale' && collecte[idu] ? collecte[idu] : null;   // secteurCc.ts : hors RNU seulement
    const rnu = r.syntheseRnu({ regime, idu, commune: s.parcelle.commune, date_consultation: s.date_consultation,
      secteurs_cc: c ? c.secteurs : null, interrogation_secteur: c ? 'point' : null });
    return rnu ? { ...s, rnu } : s;
  };
```
`rejouer` ne passe `rnu` qu'en « interrupteurs allumés ». En production, l'appel `outilsSimules(…, rnu = null)` reste le
même qu'avant.

Nouvelle fixture `tests/parcours/fixtures/urbanisme-rnu/secteurs-cc.json`. Elle est sourcée : URL, date, statut HTTP et
empreinte selon le manifeste. Seules les propriétés `libelle`, `libelong` et `typesect` y sont reprises.

| Parcelle | Réponse de `apicarto.ign.fr/api/gpu/secteur-cc` au point (02/12/2026) |
|---|---|
| Ladapeyre 23102000AW0034 (RNU) | 0 objet (commune au RNU : la couche n'est de toute façon pas lue) |
| Riguepeu 323430000D0002 (carte communale) | 1 objet : `ZN`, TYPESECT **03** (« Secteur non ouvert à la construction, sauf exceptions prévues par la loi ») |

Effet sur la synthèse :

- Ladapeyre : `rnu.constructibilite.statut = limitee_aux_parties_urbanisees`.
- Riguepeu, sur PI-4 et PI-5 : `non_ouvert_a_la_construction`, secteur ZN.
- Riguepeu, sur PI-3 : pas de secteur (couche non lue).

### 1.3 Interrupteurs non exercés : ce que le banc dit

`detecterCapacites` rend un nouveau champ, `interrupteurs` (5 phrases), affiché dans la sortie quand le mode
« interrupteurs allumés » est mesuré. Les 5 `constats` existants ne changent pas : l'assertion « 5 constats » reste
inchangée.

| Interrupteur | Exercé ? | Raison |
|---|---|---|
| `COPILOT_SECOND_BILAN_PRIX_M13` | **oui** (si la branche porte `secondBilanPrixM13Actif`) | Lu par l'exécutant de M07 (`lireEnv` du banc). |
| `COPILOT_URBA_RNU` | **oui** (si la branche porte `rnu.ts`) | § 1.2. |
| `COPILOT_VARIANTES_PROGRAMME` | **non** | C'est l'outil du chat `comparer_trois_programmes` (orchestrateur `copilot-chat/index.ts`). La mission à la carte que rejoue le banc ne l'appelle jamais. Il est mesuré par le banc de fiabilité (FAISA-VARIANTES-1). |
| `COPILOT_URBA_RUPTURES` | **non** | Il est lu par `plu-reglement-v1` AVANT la synthèse (bâtiments BD TOPO, informations surfaciques, retraits ambigus). Pour l'exercer, il faudrait rejouer `construireSynthese` sur la collecte BRUTE, qui n'est pas dans les fixtures du banc (synthèses figées). |

AVANT (`Capacites`) : `… readonly constats: readonly string[]; }`
APRÈS : `… readonly constats: readonly string[]; readonly interrupteurs: readonly string[]; }`, plus
`INTERRUPTEURS_NON_EXERCES` (exporté).

### 1.4 Libellés (grille validée)

| Fichier | AVANT | APRÈS |
|---|---|---|
| `banc-grille.ts` `NOM_GRILLE.v5` | `'parcours-banc-5 (v5, À VALIDER PAR ALBÉ)'` | `'parcours-banc-5 (v5, validée par Albé le 11/12, D-B5-1)'` |
| `banc-grille.ts` en-tête et commentaire de `GRILLE` | « GRILLE À VALIDER PAR ALBÉ » | « grille VALIDÉE PAR ALBÉ le 11/12/2026 (D-B5-1…) » |
| `banc.ts` usage `--grille` | « v5, À VALIDER PAR ALBÉ » | « v5, validée par Albé le 11/12 (D-B5-1) » |
| `banc.ts` champ `banc` du résultat et du JSON | `'parcours-banc-5'` | `'parcours-banc-6'` |

### 1.5 Commit 2 : PLANCHERS v5 — DÉCISION ALBÉ 11/12

`tests/parcours/planchers.json`, nouveaux planchers dans `grille_v5.par_branche` :

- `parcours-integration-4` : production 45, allumés **66,95**, bloc par bloc ;
- `parcours-integration-5` : mêmes valeurs ;
- une ligne d'historique par branche.

`tests/parcours/planchers-elargis.json` : `grille_v5.par_branche` reçoit les mêmes deux branches, **par parcelle** et par
mode, avec une ligne d'historique pour chacune.

Les valeurs sont celles du § 2, mesurées le 11/12/2026 :

- `parcours-integration-4` mesuré à e9f0160a ;
- `parcours-integration-5` mesuré à **eb9e0cbc**, sa pointe au moment de la mesure. L'agent d'intégration n'avait pas
  encore écrit son journal. La branche a ensuite avancé jusqu'à **c9b1da76** (grille unique 2026-12-h INACTIVE, D-IM-4,
  D-GU-3). Elle a été re-mesurée à ce commit : scores et missions sont **identiques** (comparaison JSON), et les tests
  passent à 19 / 19.

| Fichier | AVANT (texte de la règle v5) | APRÈS |
|---|---|---|
| `planchers.json` `grille_v5.regle` | « PARCOURS-BANC-5 — PLANCHERS À VALIDER PAR ALBÉ, grille v5 (À VALIDER PAR ALBÉ) : … » | « PARCOURS-BANC-5 — planchers v5 de parcours-integration-3 et grille v5 VALIDÉS PAR ALBÉ le 11/12/2026 (D-B5-1, D-B5-2) ; PARCOURS-BANC-6 : planchers v5 de parcours-integration-4 et parcours-integration-5 (D-B5-5) : … » |
| `planchers-elargis.json` `grille_v5.note` | « PARCOURS-BANC-5 — PLANCHERS À VALIDER PAR ALBÉ, grille v5 (À VALIDER PAR ALBÉ), … » | « … VALIDÉS PAR ALBÉ le 11/12/2026 (D-B5-1, D-B5-2), … » + phrase PARCOURS-BANC-6 (D-B5-5) |

Les planchers v4 de PI-4 et de PI-5 n'ont pas été posés (D-B5-5 ne porte que sur la v5). Ces deux branches restent
vérifiées en v4 avec les planchers communs.

## 2. Scores

Mesures faites dans `/tmp` (Node 22.23.5). Le code de chaque branche est extrait par `git archive`, avec
`scripts/parcours` et `tests/parcours` repris du banc. Les colonnes « AVANT → APRÈS » vont du banc `parcours-banc-5`
(293b24f1) au banc `parcours-banc-6`. Chaque case donne le score v5, suivi du score v4 entre parenthèses. Quand AVANT et
APRÈS sont égaux, une seule valeur est donnée.

### 2.1 Jeu de référence

| Parcelle | PI-3 prod. | PI-3 allumés | PI-4 prod. | PI-4 allumés | PI-5 prod. | PI-5 allumés |
|---|---|---|---|---|---|---|
| **Jeu entier** | 45 (46) | 65,45 (65,45) | 45 (46) | 65,45 → **66,95** (65,45) | 45 (46) | 65,45 → **66,95** (65,45) |
| Ascain AI0002 | 45 (45) | 61,25 (61,25) | 45 (45) | 61,25 (61,25) | 45 (45) | 61,25 (61,25) |
| Ascain AP0350 | 45 (45) | 72,45 (72,45) | 45 (45) | 72,45 → **73,95** (72,45) | 45 (45) | 72,45 → **73,95** (72,45) |
| Bayonne BC0009 | 30 (34) | 34,25 (34,25) | 30 (34) | 34,25 (34,25) | 30 (34) | 34,25 (34,25) |
| Lyon 3e EM0156 | 51 (51) | 51,25 (51,25) | 51 (51) | 51,25 (51,25) | 51 (51) | 51,25 (51,25) |

### 2.2 Jeu élargi

| Parcelle | PI-3 prod. | PI-3 allumés | PI-4 prod. | PI-4 allumés | PI-5 prod. | PI-5 allumés |
|---|---|---|---|---|---|---|
| **Jeu entier** | 22 (26) | 28,24 (28,91) | 22 (26) | 28,24 → **27,58** (28,91) | 22 (26) | 28,24 → **27,58** (28,91) |
| Paris 11e BL0012 | 22 (26) | 22,25 (26,25) | 22 (26) | 22,25 (26,25) | 22 (26) | 22,25 (26,25) |
| Marseille 4e 0E0219 | 22 (26) | 26,25 (26,25) | 22 (26) | 26,25 (26,25) | 22 (26) | 26,25 (26,25) |
| Ladapeyre AW0034 (RNU) | 19 (23) | 23,25 (23,25) | 19 (23) | 23,25 (23,25) | 19 (23) | 23,25 (23,25) |
| Riguepeu 0D0002 (CC) | 19 (23) | 23,25 (23,25) | 19 (23) | 23,25 → **19,25** (23,25) | 19 (23) | 23,25 → **19,25** (23,25) |
| Saint-Pierre BC0187 | 22 (26) | 26,25 (26,25) | 22 (26) | 26,25 (26,25) | 22 (26) | 26,25 (26,25) |
| Castelnau CM0412 | 22 (26) | 42,25 (42,25) | 22 (26) | 42,25 (42,25) | 22 (26) | 42,25 (42,25) |

### 2.3 Ce qui bouge, et pourquoi

| Mesure | Bloc | AVANT → APRÈS | Raison |
|---|---|---|---|
| PI-4 et PI-5, référence, allumés (v5) | B9 | 1 → **2,5** | « DPGF de M07 → second bilan, M13 livré ; M07 sur le PC » (Ascain AP0350). C'est le +1,5 annoncé par D-BSP-2, désormais mesuré par le banc. |
| PI-4 et PI-5, élargi, allumés (v5) | B12 | 5,58 → **4,92** | Riguepeu : M06 **s'arrête avec un motif** au lieu de poser sa question. Message : « secteur de la carte communale non ouvert à la construction (ZN, TYPESECT 03), sauf exceptions prévues par la loi : aucun programme calculé ; à vérifier en mairie… ». La grille v5 compte cet arrêt comme une « panne sans question » (4 / 6 au lieu de 5 / 6). Par parcelle : 23,25 → 19,25. |
| PI-3, allumés | — | aucun changement | B9 reste 1 : PI-3 ne porte pas `COPILOT_SECOND_BILAN_PRIX_M13`. Le second bilan est donc toujours refusé, faute de prix du neuf, même finalisé après M13. Riguepeu est inchangé : PI-3 ne lit pas la couche `secteur-cc`, et le bloc `rnu` sans secteur ne change pas la question de M06. |
| Grille v4, partout | — | aucun changement | B9 en v4 ne crédite pas M07. B12 en v4 ne compte que les interruptions par une question. |

PI-5 (eb9e0cbc, puis c9b1da76) donne **exactement les scores de PI-4**, dans les deux grilles, les deux modes et les deux jeux.

### 2.4 Tests du banc (`banc.test.ts` + `banc-elargi.test.ts`, 19 tests)

| Code mesuré | `BANC_BRANCHE` | Résultat |
|---|---|---|
| parcours-integration-3 | parcours-integration-3 | **19 / 19** |
| parcours-integration-4 | parcours-integration-4 | **19 / 19** |
| parcours-integration-5 (eb9e0cbc, puis c9b1da76) | parcours-integration-5 | **19 / 19** (aux deux commits) |
| parcours-integration-4 | parcours-integration-5 | 19 / 19 |
| parcours-integration-3 | parcours-integration-4 (contrôle négatif) | 17 / 19 : « grille v5 : score 65.45 < plancher 66.95 », « B9 1 < plancher 2.5 » — les planchers mordent |
| parcours-integration-3 | parcours-integration-5 (contrôle négatif) | 17 / 19 (mêmes messages) |
| parcours-integration-4 | parcours-integration-3 (croisé) | 18 / 19 : « riguepeu-0D0002 grille v5 : score 19.25 < plancher 23.25 » (voir § 3, limite 1) |

## 3. Limites

1. **La grille v5 pénalise un arrêt motivé par une règle lue.** Sur Riguepeu (PI-4, PI-5), M06 s'arrête à bon droit
   (TYPESECT 03, D-M06-3 validée), mais B12 v5 y voit « une panne sans question ». PI-4 fait donc moins bien que PI-3 en
   v5 sur cette parcelle (19,25 contre 23,25), alors que le produit y est plus juste. Les planchers v5 de PI-4 et de PI-5
   sont posés à cette valeur mesurée. La grille n'est **pas** modifiée ici : c'est la décision D-B6-1.
2. **M07 n'est rejoué que sur Ascain AP0350**, la seule sortie du moteur figée. Partout ailleurs il est « non rejouable »
   (D-M07-5 reste ouverte). B9 v5 plafonne à 2,5 parce que M07 tourne sur le PC d'Albé (« PC »).
3. **Le recalcul du second bilan (SECOND-BILAN-RECALC-1)** n'est pas mesuré par le banc. Il agit dans `tranche.ts`
   (`recalculsApresLivraison`), quand M13 arrive APRÈS la finalisation de M07 (M13 en attente d'une question). Le banc
   n'utilise pas `tranche.ts`, et sur ses parcelles M13 est toujours livré avant la tranche de M07.
4. **Le secteur de carte communale a été interrogé au point** (collecte du 02/12/2026), alors qu'en production
   `gpu-parcelle-v1` l'interroge sur le contour de la parcelle quand il le connaît. Le résultat est marqué « point ».
5. **`COPILOT_VARIANTES_PROGRAMME` et `COPILOT_URBA_RUPTURES` ne sont pas exercés** (§ 1.3). Pour les ruptures, il faudrait
   un rejeu de la synthèse à partir de la collecte brute (`_urba-reel`, hors dépôt) avec `urbaRuptures: true`. Cela ferait
   aussi bouger tout ce qui a changé dans `_shared/urbanisme` depuis mpp-integration-18, et non le seul interrupteur.
6. Le banc n'allume pas non plus les interrupteurs arrivés avec PI-5 : `COPILOT_M07_LIVRABLES_ACHETES`,
   `COPILOT_MISSION_IMAGES` (M14 de fond) et `COPILOT_MISSION_FILM`. M14 et M15 restent « hors mission » dans la grille
   2026-12-c du banc.
7. **`parcours-integration-5` était encore en construction** au moment de la mesure. Les planchers portent son nom et ont
   été mesurés à eb9e0cbc, puis vérifiés identiques à c9b1da76. Si la branche avance encore, il faut relancer les tests
   du banc (§ 5) : un échec voudra dire qu'un commit ultérieur fait baisser le score.
8. Pas de vérification `tsc` de `banc.ts`. Le banc s'exécute avec `--experimental-transform-types` (sans contrôle de
   types), comme avant.
9. La panne est toujours détectée au texte (« Panne » dans la raison) pour B12 v5 (limite déjà notée par PARCOURS-BANC-5).

## 4. Décisions (Albé)

- **D-B6-1 — B12 v5 et les arrêts motivés par une règle lue.** Deux options :
  - ne plus compter comme « panne sans question » un arrêt de M06 motivé par une règle LUE (secteur non ouvert à la
    construction, secteur réservé aux activités) : grille v6, avec Riguepeu 19,25 → 23,25 en v5 ;
  - garder la v5 telle quelle.

  Recommandé : la grille v6, car le produit a raison de ne pas poser de question.
- **D-B6-2 — planchers v5 de PI-5 à re-mesurer** quand l'agent PARCOURS-INTEGRATION-5 aura écrit son journal, si la
  branche a bougé depuis c9b1da76. Ils ne seront relevés qu'en cas de gain, jamais abaissés.
- **D-B6-3 — `COPILOT_URBA_RUPTURES` dans le banc** : figer la collecte brute des 10 parcelles (ou un rejeu de la synthèse
  avec la branche, avec puis sans l'interrupteur) pour pouvoir l'exercer. Ce n'est pas fait ici.
- Restent ouvertes : D-B5-4 (Castelnau garde l'emprise 40 % en attendant le règlement écrit ; rien n'a changé ici),
  D-M07-5 (autres sorties du moteur), D-B4-4 (DVF des 6 communes).

## 5. Commandes PowerShell (worktree `C:\Users\maigr\Dev\_wt-banc-6` ; le dossier principal reste sur `main`)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -4 parcours-banc-6
git -c core.autocrlf=false worktree add --detach C:\Users\maigr\Dev\_wt-banc-6 parcours-integration-4
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\_wt-banc-6\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-banc-6
git restore --source parcours-banc-6 --worktree -- scripts/parcours tests/parcours
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @("--experimental-transform-types", "--no-warnings", "--import", $S, "--import", "./scripts/crochets-tests.mjs")
# 1) parcours-integration-4 : attendu (v5) 45 / 66,95 et 22 / 27,58 ; (v4) 46 / 65,45 et 26 / 28,91
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
node @T scripts/parcours/banc.ts --jeu reference --grille v4
node @T scripts/parcours/banc.ts --jeu elargi --grille v4
$env:BANC_BRANCHE = "parcours-integration-4"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"; Remove-Item Env:BANC_BRANCHE
# 2) parcours-integration-5 (même worktree) : attendu identique à PI-4
git checkout --detach parcours-integration-5
git restore --source parcours-banc-6 --worktree -- scripts/parcours tests/parcours
git log --oneline -1
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
$env:BANC_BRANCHE = "parcours-integration-5"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"; Remove-Item Env:BANC_BRANCHE
# 3) parcours-integration-3 (même worktree) : attendu (v5) 45 / 65,45 et 22 / 28,24 ; (v4) 46 / 65,45 et 26 / 28,91
git checkout --detach parcours-integration-3
git restore --source parcours-banc-6 --worktree -- scripts/parcours tests/parcours
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
$env:BANC_BRANCHE = "parcours-integration-3"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"; Remove-Item Env:BANC_BRANCHE
# 4) Retrait
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-banc-6\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-banc-6
```

Résultat attendu :

- `# pass 19` et `# fail 0` sur chaque branche ;
- dans la sortie, la ligne « Interrupteurs de la seconde vague en « interrupteurs allumés » (PARCOURS-BANC-6) » suivie de
  5 lignes ;
- pour Ascain AP0350, le journal contient « M07 : travail déposé dans la file … » puis « tranche suivante … ».

`git checkout --detach` ne touche que le worktree, pas le dossier principal. L'option `--force` du retrait est nécessaire
parce que les fichiers du banc restaurés ne sont pas suivis dans la branche mesurée.

## 6. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech, dépôt C:\Users\maigr\Dev\mimmoza-front-v2). Le « banc Parcours complet »
(scripts/parcours/banc.ts, grille scripts/parcours/banc-grille.ts, tests tests/parcours/banc.test.ts et
banc-elargi.test.ts, planchers tests/parcours/planchers.json et planchers-elargis.json) rejoue hors ligne la mission à
la carte du chat sur 10 parcelles réelles (jeu « reference » : Ascain AI0002 / AP0350, Bayonne, Lyon 3e ; jeu « elargi » :
Paris 11e, Marseille 4e, Ladapeyre RNU, Riguepeu carte communale, Saint-Pierre-des-Corps, Castelnau-le-Lez), en
« production actuelle » et « interrupteurs allumés », et note sur 100 (13 blocs ; grille v5 VALIDÉE par Albé le 11/12,
v4 gardée avec --grille v4). Aucun réseau, aucun modèle, aucune base. Il s'exécute dans un worktree de la branche mesurée
après « git restore --source parcours-banc-6 -- scripts/parcours tests/parcours » ; BANC_BRANCHE choisit les planchers.

FAIT (branche parcours-banc-6, depuis parcours-banc-5 293b24f1 ; non poussée) :
1. c6467a3e — « interrupteurs allumés » seulement (production inchangée, missions identiques à banc-5) :
   a) M07 rejoué dans l'ORDRE RÉEL de la tâche de fond (D-BSP-2) : son exécutant (VRAI executeurDossierProjet + moteur
      SIMULÉ figé, Ascain AP0350 seulement) dépose le travail et lève TravailEnFile (option fond) ; executerMission
      continue (M13, M18, M17 livrés) et rend « a_suivre » ; le banc enchaîne reprendreMission (au plus 3 tranches) avec
      les modules livrés ; M07 relit le travail fini et finalise, M13 déjà livré. Journal et conversation (page de garde
      du dossier banque) suivent chaque rapport.
   b) COPILOT_SECOND_BILAN_PRIX_M13='actif' dans le lireEnv de l'exécutant M07 → le second bilan prend le prix retenu
      par M13 (repli ECLN 64 2026-T3) sur les branches qui le portent (PI-4, PI-5).
   c) COPILOT_URBA_RNU : chargerRnu() joint à la synthèse figée (régime rnu / carte_communale) le bloc rnu calculé par
      syntheseRnu DE LA BRANCHE ; secteur de carte communale tiré de la collecte réelle du 02/12/2026
      (nouvelle fixture tests/parcours/fixtures/urbanisme-rnu/secteurs-cc.json : Riguepeu ZN TYPESECT 03, Ladapeyre
      0 objet), seulement si la branche porte _shared/urbanisme/secteurCc.ts.
   d) COPILOT_VARIANTES_PROGRAMME (outil du chat, hors mission) et COPILOT_URBA_RUPTURES (lu avant la synthèse, collecte
      brute non figée) NON exercés : INTERRUPTEURS_NON_EXERCES, Capacites.interrupteurs (5 phrases, affichées).
   e) Libellés « grille v5 validée par Albé le 11/12 (D-B5-1) » ; champ banc = 'parcours-banc-6'. Aucune assertion modifiée.
2. 44b7850d — « PLANCHERS v5 — DÉCISION ALBÉ 11/12 » (D-B5-5) : grille_v5.par_branche de planchers.json et
   planchers-elargis.json pour parcours-integration-4 (e9f0160a) et parcours-integration-5 (mesuré à eb9e0cbc, identique à
   c9b1da76), aux valeurs
   mesurées ; règle / note v5 : « VALIDÉS PAR ALBÉ le 11/12 ». Aucun plancher existant modifié ni abaissé.

SCORES (banc-5 → banc-6, v5 ; v4 inchangée partout) :
- PI-3 : référence 45 | 65,45 ; élargi 22 | 28,24 (inchangé : pas de second-bilan-prix ni de secteurCc).
- PI-4 et PI-5 : référence 45 | 65,45 → 66,95 (B9 1 → 2,5 ; Ascain AP0350 72,45 → 73,95) ;
  élargi 22 | 28,24 → 27,58 (B12 5,58 → 4,92 ; Riguepeu 23,25 → 19,25 : M06 s'arrête, motif « secteur non ouvert à la
  construction (ZN, TYPESECT 03) », compté par la v5 comme une panne sans question).
Tests du banc 19/19 sur PI-3, PI-4, PI-5 (chacune avec ses planchers) ; contrôles négatifs : code PI-3 + planchers PI-4/PI-5
→ 2 échecs (B9) ; code PI-4 + planchers PI-3 → 1 échec (Riguepeu v5).

RESTE : D-B6-1 (B12 v5 : ne pas compter un arrêt de M06 motivé par une règle LUE comme une panne → grille v6 ; recommandé) ;
D-B6-2 (re-mesurer PI-5 si la branche a avancé après c9b1da76 ; relever seulement) ; D-B6-3 (exercer COPILOT_URBA_RUPTURES
via la collecte brute) ; D-B5-4 (emprise de Castelnau), D-M07-5, D-B4-4.
RÈGLES : ne jamais inventer de donnée, aucune dépense, pas de push ni de déploiement, planchers jamais abaissés, textes en
français. Commandes : docs/mon-petit-promoteur/PARCOURS-BANC-6-journal.md § 5.
```
