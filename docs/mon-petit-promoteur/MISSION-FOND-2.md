# MISSION-FOND-2 — la mission à la carte prête pour le mode « en arrière-plan » (sans l'allumer)

Date : 17-18/12/2026 (nuit) · Branche : `mission-fond-2` (depuis `mep-54` fa1ab1fc) · Agent : MISSION-FOND-2 (seul agent
autorisé à modifier `supabase/functions/copilot-chat` cette nuit).
Rien n'a été appliqué, déployé, poussé ni payé. Aucune base consultée (tout est rejoué sur la base fictive en mémoire).
**`COPILOT_MISSION_ASYNC` reste ÉTEINT** ; la migration PA-1 reste « à décider » (non touchée).

## 1. En français simple

Quand l'interrupteur « mission en arrière-plan » sera allumé, une mission à la carte trop longue pour une seule réponse
continue toute seule, par « tranches » (la première dans le chat, les suivantes par la tâche planifiée chaque minute).
Les agents précédents avaient relevé quatre trous dans ce mode ; ils sont bouchés (ou vérifiés) ici :

| # | Trou | Avant (mode fond) | Maintenant (mode fond) |
|---|---|---|---|
| 1 | MISSION-ASYNC-1 § 5.2 | Mission finie en tâche de fond : ni carte « Ouvrir la maquette 3D », ni bons des images / du film ; un bon remis dans une tranche antérieure était perdu ; les boutons des bons n'apparaissaient pas dans le récapitulatif | Carte de M07 + ses bons publiés avec le récapitulatif (relus par le site), bons gardés d'une tranche à l'autre dans le point de reprise, boutons affichés comme en mode normal |
| 2 | LECTURE-M02-1 D-M02-4 | M02 (lecture du plan) n'avait AUCUN exécutant en mode fond, même dans la première tranche du chat → « exécutant non branché », remboursé. Même défaut pour les bons de M14 / M15 et les préalables de M07 / M14 / M15 dans la première tranche | M02 est lu dans la **première tranche, dans le chat** (avec la session de l'utilisateur), juste après M01. La tâche planifiée ne le lit **jamais** (pas de session) : si M02 n'a pas pu se faire dans le chat (coupure), il est remboursé avec une raison claire (« redemandez « lis mon plan » dans le chat ») |
| 3 | MISSION-SUITE-1 D-MS1-6 | « M13 sans M06 » : la poursuite n'était pas relue à la tranche suivante → M13 remboursé, ou tranche en erreur (`AMONT_NON_LIVRE`) | La poursuite est gardée dans le point de reprise : M13 est calculé sur le programme souhaité et livré par la tranche suivante |
| 4 | PLANS-MOTEUR-2 | M08 / M12a / M12b par la tâche planifiée : non testé | Vérifié de bout en bout : M07 livré en tranche 1, M08 / M12a / M12b livrés par la route planifiée réelle, fichiers déposés au nom du propriétaire de la mission (identité relue en base). Fonctionnait déjà en production ; seule la testabilité a été ajoutée |

**Pourquoi M02 ne passe pas par la tâche planifiée** (choix « propre » demandé) : la lecture du plan passe par la fonction
`import-plans-v1`, qui exige le jeton (JWT) de l'utilisateur — jamais la clé de service. La tâche planifiée n'a pas ce
jeton. Lui en donner un supposerait soit d'ouvrir `import-plans-v1` à la clé de service (nouvelle porte, dans une autre
fonction), soit de fabriquer un jeton utilisateur côté serveur : aucune des deux n'est propre. M02 est donc exécuté dans
la première tranche du chat (ordre du devis : M01 puis M02 ; un module est borné à 40 s, la tranche du chat à 45 s : M02
démarre toujours dans cette tranche). Le cas « coupure du serveur pendant la lecture » est dit clairement et remboursé.

## 2. Interrupteurs

Aucun nouvel interrupteur. Tout est derrière les interrupteurs EXISTANTS, éteints :

- `COPILOT_MISSION_ASYNC` (mode fond) : éteint → `reel.fond` absent → `mission-carte.ts` n'appelle pas `fond.lancer`
  (le 4e argument n'est jamais construit), la route répond `{ eteint: true }`, `executerMission` reçoit `fond` absent :
  les deux nouveaux rappels (`poursuiteSansAmont`, `bonRemis`) ne sont jamais appelés.
- `COPILOT_MISSION_RENDUS_MAQUETTE` (bons) : éteint → aucun bon, `a_la_livraison` jamais posé, `emissionsVisibles`,
  rapport et publication d'avant (même objet).
- `COPILOT_MISSION_M13_SANS_M06` : éteint → aucune poursuite, aucune clé ajoutée aux saisies du point (testé).
- `COPILOT_MISSION_M02_LECTURE` : éteint → `executeursM02DeFond` rend le même objet (testé).
- `COPILOT_MISSION_PLANS_MAQUETTE` : éteint → exécutants M08 / M12 d'avant (testé).

## 3. AVANT / APRÈS

### 3.1 `copilot-chat/agent/mission-fond.ts` — publication de fin de mission (§ 5.2)

AVANT
```ts
  const pm = projetMissionDeLIssue(issue);
  const insertion = db.from('copilot_messages').insert({ … });
  const r = pm ? await insertion.select('id').single() : await insertion;
  if (r.error) throw new Error(`publication dans la conversation : ${r.error.message ?? 'erreur'}`);
  if (!pm) return;
  …
    const t = await db.from('copilot_tool_calls').insert(ligneOutilProjetMission(m, messageId, pm));
```
APRÈS
```ts
  const pm = projetMissionDeLIssue(issue);
  // MISSION-FOND-2 : carte de M07 et ses bons (sans M07 maquette livré : null, insertion d'avant).
  const maquette = maquetteDeLIssue(issue);
  const insertion = db.from('copilot_messages').insert({ … });
  const r = pm || maquette ? await insertion.select('id').single() : await insertion;
  if (r.error) throw new Error(`publication dans la conversation : ${r.error.message ?? 'erreur'}`);
  if (!pm && !maquette) return;
  …
    const t = await db.from('copilot_tool_calls').insert(ligneOutilProjetMission(m, messageId, pm, maquette));
```
Nouvelle fonction pure (même calcul que le chemin synchrone de `mission-carte.ts`) :
```ts
export function maquetteDeLIssue(issue: Pick<IssueFond, 'rapport'>): MaquetteDeLIssue | null {
  return issue.rapport.statut === 'terminee' ? carteAvecBons(carteMaquetteDuRapport(issue.rapport.donneesLivrees), bonsDuRapport(issue.rapport.aLaLivraison)) : null;
}
```
`ligneOutilProjetMission` AVANT
```ts
export function ligneOutilProjetMission(m, messageId: string, pm: ProjetMission): Record<string, unknown> {
      data: { kind: 'mission_carte_v1', operation: 'fond', simulation: false, mission_id: m.id, projet_mission: pm },
```
APRÈS
```ts
export function ligneOutilProjetMission(m, messageId: string, pm: ProjetMission | null, maquette?: MaquetteDeLIssue | null): Record<string, unknown> {
      data: { kind: 'mission_carte_v1', operation: 'fond', simulation: false, mission_id: m.id, ...(pm ? { projet_mission: pm } : {}), ...(maquette ? { maquette_3d: maquette } : {}) },
```
(avec `projet_mission` seul : mêmes clés, même ordre qu'avant — testé.)

### 3.2 `_shared/mission-carte/execution.ts` — deux rappels FACULTATIFS du mode fond

AVANT
```ts
export interface ExecutionDeFond {
  avantLivraison(code: CodeModule, resultat: ResultatModule): Promise<void>;
}
```
APRÈS
```ts
export interface ExecutionDeFond {
  avantLivraison(code: CodeModule, resultat: ResultatModule): Promise<void>;
  poursuiteSansAmont?(p: { readonly dependant: CodeModule; readonly amont: CodeModule; readonly raison: string }): Promise<void>;
  bonRemis?(code: CodeModule, blocs: readonly Bloc[], donnees: Readonly<Record<string, unknown>>): Promise<void>;
}
```
Appelés (seulement si `p.fond` les fournit ; une erreur est notée au journal, jamais bloquante) : après
`demarrerSansAmont` réussi (M13 démarré sans M06), et après le `terminer('annule')` d'un module qui a remis un bon.

### 3.3 `_shared/mission-file/tranche.ts` — point de reprise

AVANT (`fond` de `avancerTranche`)
```ts
  const fond = {
    avantLivraison: async (code, res) => { … await sauver(); },
  };
```
APRÈS
```ts
  const fond = {
    avantLivraison: async (code, res) => { … await sauver(); },
    poursuiteSansAmont: async (x) => {
      reserve = true;
      p.point.saisies[CLE_SANS_AMONT] = { dependant: x.dependant, amont: x.amont, raison: x.raison };
      noter(p.point, [`${x.dependant} : poursuite sans ${x.amont} gardée pour les tranches suivantes`]);
      await sauver();
    },
    bonRemis: async (code, blocs, donnees) => {
      reserve = true;
      ajouterEmission(p.point, { code, blocs, partiel: false });
      p.point.a_la_livraison = { ...(p.point.a_la_livraison ?? {}), [code]: donnees };
      await sauver();
    },
  };
```
et, après le rapport de la tranche :
```ts
  // Aucun bon : rapport d'avant (même objet).
  if (p.point.a_la_livraison && Object.keys(p.point.a_la_livraison).length) {
    rapport = { ...rapport, aLaLivraison: { ...p.point.a_la_livraison, ...(rapport.aLaLivraison ?? {}) } };
  }
```
La clé `CLE_SANS_AMONT` est celle que la reprise synchrone relit déjà (`executerLignes` : M13 « en cours », non réglé).
Paramètre de test `sansAmont?` ajouté à `ParametresTranche` (défaut : l'interrupteur, comme `executerMission`).

### 3.4 `_shared/mission-file/point.ts` et `etats.ts`

`PointMission` : champ facultatif `a_la_livraison?` (absent tant qu'aucun bon n'est remis : point d'avant).

`emissionsVisibles` AVANT
```ts
  return point.emissions.filter((e) => !!port.etat(e.code)?.resultatVisibleLe);
```
APRÈS
```ts
  const bons = point.a_la_livraison;
  return point.emissions.filter((e) => !!port.etat(e.code)?.resultatVisibleLe || (!!bons && !!bons[e.code] && !e.partiel));
```
(un bon n'est jamais « visible » en base — rien n'est débité — mais son bouton doit être montré, comme en synchrone.)

### 3.5 `copilot-chat/agent/mission-carte.ts` + `mission-fond.ts` — lancement de fond avec le mode réel COMPLET (D-M02-4)

Cause : dans `index.ts`, `avecMissionM02` (et `avecMissionImages` / `avecMissionFilm` / `avecMissionM07`) enveloppent
`avecMissionDeFond` de l'EXTÉRIEUR ; `fond.lancer` utilisait les exécutants / préalables INTÉRIEURS (sans M02, sans bons,
sans préalables de M07 / M14 / M15). La reprise de fond dans le chat, elle, recevait déjà ceux de l'extérieur.

`mission-carte.ts` AVANT
```ts
      ? await reel.fond.lancer(validation, devis, { …saisies… })
```
APRÈS
```ts
      ? await reel.fond.lancer(validation, devis, { …saisies… },
        // MISSION-FOND-2 (D-M02-4) : mêmes exécutants / préalables que le chemin synchrone ci-dessous (M02 lu dans cette tranche).
        { executeurs: reel.executeurs(validation), ...(reel.prealables ? { prealables: reel.prealables(validation) } : {}) })
```
`mission-fond.ts` (`avecMissionDeFond`, `lancer`) AVANT
```ts
        async lancer(v, devis, saisies) {
          …
            construction: { executeurs: avecVarianteMission(reel.executeurs(v), …), ...(reel.prealables ? { prealables: reel.prealables(v) } : {}), … },
```
APRÈS
```ts
        async lancer(v, devis, saisies, exterieur?) {
          const executeursLancement = exterieur ? exterieur.executeurs : reel.executeurs(v);
          const prealablesLancement = exterieur ? exterieur.prealables : reel.prealables?.(v);
          …
            construction: { executeurs: avecVarianteMission(executeursLancement, …), ...(prealablesLancement ? { prealables: prealablesLancement } : {}), … },
```
`index.ts` : **non modifié** (le test de câblage de LECTURE-M02-1 reste vrai).

### 3.6 `copilot-chat/agent/mission-m02.ts` + route planifiée

Ajouts : `RAISON_M02_FOND`, `executeurM02RouteFond` (panne motivée, toujours), `executeursM02DeFond(e, lire)` (M02 posé et
M06 comparé au plan lu comme dans le chat ; éteint : même objet). `construireMissionDeFond` AVANT
```ts
  return await construireMissionDeFondAvant(m, d, id, appeler, h);
```
APRÈS
```ts
  const c = await construireMissionDeFondAvant(m, d, id, appeler, h);
  const executeurs = executeursM02DeFond(c.executeurs, d.lire);
  return executeurs === c.executeurs ? c : { ...c, executeurs };
```
(même enveloppe sur la branche des bons). `construireMissionDeFondAvant` : `executeursReels` reçoit `lire: d.lire`
(celui de la route — en production `(k) => Deno.env.get(k)`, donc les mêmes interrupteurs qu'avant) et, pour les tests
seulement, `DepsRouteFond.produirePlans` (service des plans ; défaut : appel réel de mission-plans-v1).

## 4. Tests

Nouveau : `supabase/functions/copilot-chat/agent/mission-fond-2.test.ts` — **9 tests, 9 verts**, chaque cas rejoué EN
MODE FOND sur la base fictive (`_shared/mission-carte/__outils__/baseFictive.ts`, même client que `fond.test.ts`) :
première tranche du chat (`lancerMissionDeFond` / enveloppe réelle `avecMissionM02(avecMissionDeFond(…))`), puis route
planifiée (`avancerMissionsDeFond`, `construireMissionDeFond` réel), point de reprise relu en base entre les tranches.

1. § 5.2 : M07 (exécutant réel, cadastre simulé) + bon M14 en tranche 1, bon M15 en tranche 2 → publication : carte
   `maquette_3d` + 2 bons, relue par le site (`lireCarteMaquette3D`), boutons dans le récapitulatif, débit = M01…M07 seuls.
2. § 5.2 : point relu en JSON entre deux tranches ; carte du mode fond = carte du mode synchrone (`executerMission`).
3. § 5.2 éteint : sans M07 maquette ni bon, publication d'avant (aucune ligne d'outil) ; ligne `projet_mission` seule
   identique (clés et ordre).
4. D-M02-4 chat : M02 lu dans la première tranche (avant : « Exécutant non branché », remboursé — rejoué dans le test).
5. D-M02-4 câblage de `mission-carte.ts`.
6. D-M02-4 route : panne motivée, aucun outil appelé, M03 continue ; éteint : même objet ; M06 comparé si M02_VERS_M06.
7. D-MS1-6 : M06 en panne, tranche épuisée → M13 livré par la route sur 12 logements souhaités ; M06 remboursé.
8. D-MS1-6 éteint : M13 retiré comme avant, aucune clé ajoutée au point.
9. PLANS-MOTEUR-2 : M08 / M12a / M12b livrés par la route réelle (mission-plans-v1 en processus), au nom du propriétaire ;
   éteint : exécutant M08 d'avant.

Preuve : avec les fichiers `_shared` d'avant (execution.ts, tranche.ts, etats.ts), les tests 1, 2 et 7 sont ROUGES.

Commandes et résultats :
- `node … --test supabase/functions/copilot-chat/agent/mission-fond-2.test.ts` : 9 / 9.
- Tests des fonctions voisines (mission*.test.ts de copilot-chat, `_shared/mission-file/*`, `_shared/mission-carte/*`,
  variante-m*, pi5b) : 438 tests, 434 verts, 0 rouge, 4 ignorés (comme avant). Aucun test existant modifié.
- `npm test` : 2676 / 2660 / 0 (= ligne de base).
- Ensemble des tests des fonctions sous Node (467 fichiers) : 3302 tests, 3267 verts, **16 rouges = les 16 connus**
  (Deno / PGlite / SQL : extractionPdf, agent-action-envoyer-v1, contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-sql,
  interior-architect-v1 ×4, conception C9 PGlite) ; aucun rouge nouveau.
- `npx tsc -b` : 0 erreur ; contrôle de types ponctuel des fichiers modifiés (tsc sur mission-fond.ts, tranche.ts,
  mission-carte.ts, mission-m02.ts) : 0 erreur dans ces fichiers (les erreurs restantes sont les globales Deno, déjà là).
- Taille : `node scripts/preparer-deploiement.mjs copilot-chat` →
  `copilot-chat : sources 353 fichiers, 7732702 octets -> copie 328 fichiers, 3898035 octets (3.898 Mo ; plafond 4000000)`
  (+2 811 octets par rapport aux 3 895 224 de mep-54 ; marge restante 101 965 octets).

## 5. Ce que verra Albé

Rien tant que `COPILOT_MISSION_ASYNC` est éteint (cas actuel). Une fois allumé (procédure de MISSION-ASYNC-1 § 4) :
- une mission avec la maquette 3D finie en tâche de fond affiche, à la réouverture de la conversation, le bouton
  « Ouvrir la maquette 3D » (et le panneau « Images & film pro » avec les commandes déjà remplies si M14 / M15 étaient
  au devis) — comme une mission finie dans le chat ;
- M02 au devis : la lecture du plan se fait dans le chat, au lancement ; dans le cas rare d'une coupure à ce moment-là,
  M02 est remboursé avec la phrase « … redemandez « lis mon plan » dans le chat » ;
- M13 sans M06 (interrupteur `COPILOT_MISSION_M13_SANS_M06`) : le bilan sur votre programme arrive même si la mission
  a dû continuer en tâche de fond.

## 6. Fonctions à déployer

- **copilot-chat** seulement (`verify_jwt = false` dans `supabase/config.toml`, inchangé). Aucune migration, aucun secret.
  Déploiement sans effet visible tant que `COPILOT_MISSION_ASYNC` est éteint.

## 7. Décisions pour Albé

- **D-MF2-1** M02 en mode fond : lu dans la première tranche du chat (choisi, aucune porte nouvelle) — ou, plus tard,
  ouvrir `import-plans-v1` à un appel serveur au nom du propriétaire (nouvelle surface de sécurité : déconseillé).
- **D-MF2-2** Préalables de M07 / M14 / M15 et bons de M14 / M15 désormais présents dès la première tranche de fond
  (alignement sur le mode synchrone et sur la route planifiée) — à valider lors de l'essai de MISSION-ASYNC-1 étape 5,
  idéalement avec une mission M01 + M03 + M06 + M07 + M15 (bon de film).
- **D-MA1-4** (MISSION-ASYNC-1) : traité par ce lot.
- D-MS1-6 et D-M02-4 : levés pour l'allumage de l'asynchrone.

## 8. Récapitulatif pour Codex

Voir le rapport de l'agent (bloc autonome).
