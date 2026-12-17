# MISSION-SUITE-1 — M13 sans M06, et surfaces du plan lu (M02) reprises par M06 (17/12/2026)

Branche `mission-suite-1`, partie de **main a9c3ab91** (MEP 49, copilot-chat v421). Rien poussé, rien déployé, aucune
migration appliquée (une migration **écrite, à décider**), aucun paquet installé, aucune dépense, aucun golden régénéré,
aucun test existant modifié. Base de production `fwvrqngbafqdaekbdfnm` lue **uniquement par SELECT** (définitions des
fonctions `mission_module_demarrer` / `mission_module_terminer`).

Suites données à **D-FIA-5** (FIABILITE-M06-M13-1) et **D-M02-3** (LECTURE-M02-1).

| Lot | Interrupteur (ÉTEINT par défaut, seule la valeur exacte `actif` allume, secret individuel ou liste `COPILOT_INTERRUPTEURS`) | Éteint |
|---|---|---|
| 1. M13 sans M06 | **`COPILOT_MISSION_M13_SANS_M06`** | exécution identique à l'octet (test « rapport identique ») |
| 2. Surfaces lues par M02 → M06 | **`COPILOT_MISSION_M02_VERS_M06`** | exécutant de M06 d'origine (même fonction, testé) |

---

## 1. Lot 1 — M13 sans M06

### Constat (production, lu par SELECT)

La base empêche aujourd'hui toute « poursuite » de M13 quand M06 tombe :
- `mission_module_terminer` (M06 en `echec`/`annule`) **retire d'office** tous les dépendants transitifs encore
  `devis` / `en_attente` (CTE récursive) : M13, puis M17 ;
- `mission_module_demarrer` refuse un module dont un amont n'est pas livré (`AMONT_NON_LIVRE`).

Changer le seul code de la mission (execution.ts) ne suffit donc pas : il faut **une fonction SQL de plus**. Choix le plus
chirurgical retenu : **ne toucher à aucune fonction existante** et ajouter `mission_module_demarrer_sans_amont`, appelée
**juste avant** d'enregistrer la panne de M06. M13 passe `en_cours` ; la cascade (qui ne retire que `devis` /
`en_attente`) l'épargne ; il est ensuite livré (débité) ou remboursé par `mission_module_terminer`, inchangé.
M17 (Dossier banque, dépend de M13) reste **retiré** par la cascade : pas de dossier banque sur un programme non vérifié.

### Ce que fait le lot (interrupteur allumé)

1. M06 tombe en panne (préalable ou exécutant, y compris « je ne sais pas » après la question hauteur + emprise, en
   reprise) **et** un programme souhaité est connu (nombre de logements saisi au configurateur — champ
   `logements_souhaites` de CARTE-PROGRAMME-1, prérempli depuis la conversation — avec la surface moyenne si donnée) :
   M13 est démarré sans M06, puis M06 est enregistré en panne (remboursé, raison inchangée).
2. M13 calcule le bilan sur **votre programme** : SHAB = N × surface moyenne (saisie, sinon 62 m² [H] du moteur),
   SDP = SHAB ÷ 0,85 ([H] ratio du moteur). Prix de vente, coût, marge : préalables et moteur de M13 inchangés.
3. Le bilan le dit partout : titre « Bilan promoteur à rebours — votre programme (12 logements), non vérifié par la
   faisabilité », **premier avertissement** « Bilan sur votre programme (12 logements), non vérifié par la faisabilité
   (M06 n'a pas pu être livré : <raison>) », section « Programme du bilan : votre programme, non vérifié par la
   faisabilité » avec la raison complète et « Aucune règle d'urbanisme n'a vérifié que ce programme tient sur le terrain ».
   Aucun plafond n'est présenté (M06 n'en a pas calculé). Données : `programme_non_verifie: { sans_m06: true, raison_m06 }`.
4. **Aucun programme souhaité** : comportement actuel (M13 retiré, remboursé). **M06 livré** : rien ne change.
5. **Garde** : port sans la fonction, ou fonction absente en base (migration non appliquée) → l'appel échoue, la
   mission fait **exactement comme avant** (M13 retiré, remboursé), le journal le note. On peut donc allumer
   l'interrupteur avant la migration sans risque — mais sans effet.
6. Arrêt des dépendants (`COPILOT_MISSION_ARRET_DEPENDANTS`, en production) : M13 poursuivi n'est pas arrêté.
7. Attente : si M13 (démarré sans M06) attend une réponse (prix de vente…), la saisie `sans_amont` est rangée dans les
   données de reprise ; la reprise le sait et le livre. Interrupteur éteint entre-temps : M13 (rien montré) est remboursé.
8. Mission en tâche de fond (`COPILOT_MISSION_ASYNC`, éteint) : la tranche suivante ne relit pas la poursuite → M13
   remboursé (sûr, mais sans le bénéfice). À reprendre si l'asynchrone est allumé.

### AVANT / APRÈS (extraits)

`supabase/functions/_shared/mission-carte/execution.ts` — panne d'un module

AVANT
```ts
    const ex = p.executeurs[code];
    await p.port.demarrer(code);
    if (pannePrealable !== null) {
      const e = await p.port.terminer(code, 'echec', [], `Panne : ${pannePrealable}`);
…
      const raison = err instanceof Error ? err.message : 'panne inconnue';
      const e = await p.port.terminer(code, 'echec', [], `Panne : ${raison}`);
```
APRÈS
```ts
    const ex = p.executeurs[code];
    if (!sa) await p.port.demarrer(code);
    if (pannePrealable !== null) {
      await tenterSansAmont(code, pannePrealable);
      const e = await p.port.terminer(code, 'echec', [], `Panne : ${pannePrealable}`);
…
      const raison = err instanceof Error ? err.message : 'panne inconnue';
      await tenterSansAmont(code, raison);
      const e = await p.port.terminer(code, 'echec', [], `Panne : ${raison}`);
```

Même fichier — arrêt des dépendants

AVANT
```ts
    if (arret) {
      // ARRET-DEPENDANTS-1 : même règle, généralisée à toute panne d'un amont requis (voir INTERRUPTEUR_ARRET_DEPENDANTS).
```
APRÈS
```ts
    const sa = sansAmont.get(code);
    if (sa) {
      journal.push(`${code} : poursuivi sans ${sa.amont} (non livré)`);
    } else if (arret) {
      // ARRET-DEPENDANTS-1 : même règle, généralisée à toute panne d'un amont requis (voir INTERRUPTEUR_ARRET_DEPENDANTS).
```
(+ `livres: livresDe` au préalable et à l'exécutant — M06 remplacé par les données du programme souhaité pour CE module
seulement, jamais dans `donneesLivrees` ; `saisiesReprise` à la mise en attente ; paramètre `sansAmont?` (défaut :
interrupteur) ; méthode facultative `demarrerSansAmont?` du port ; port en mémoire : même règle que le SQL, et cascade qui
traverse un dépendant `en_cours` comme la CTE de la base.)

`supabase/functions/copilot-chat/agent/mission-carte-reels.ts` — M13

AVANT
```ts
    const avertissementsVariante = souhaitRefuse ? [souhaitRefuse] : vr ? [
…
      titre: `${comparaison ? `Bilan promoteur au prix d’acquisition saisi, comparé …
…
      avertissements: [
        // LIVRABLES-UX-1 : mixité non chiffrée en PREMIER (éteint : jamais).
…
      ...(vr ? [
        `### Programme du bilan : retenu (${libelleRetenu(vr)}), pas le plafond`,
```
APRÈS
```ts
    const sm6 = vr ? sansM06De(g) : null;
    const avertissementsVariante = sm6 ? [] : souhaitRefuse ? [souhaitRefuse] : vr ? [
…
      titre: sm6 ? `${comparaison ? 'Bilan promoteur au prix d’acquisition saisi' : 'Bilan promoteur à rebours'} — votre programme (${vr!.logements} logements), non vérifié par la faisabilité`.slice(0, 200)
        : `${comparaison ? `Bilan promoteur au prix d’acquisition saisi, comparé …
…
      avertissements: [
        ...(sm6 ? [avertissementSansM06(sm6)] : []),
        // LIVRABLES-UX-1 : mixité non chiffrée en PREMIER (éteint : jamais).
…
      ...(sm6 ? [markdownSansM06(sm6, r.programme)] : vr ? [
        `### Programme du bilan : retenu (${libelleRetenu(vr)}), pas le plafond`,
```
(+ `programme_non_verifie` dans les données ; `sm6` n'existe que si les données de M06 portent `sans_m06`, posé
uniquement par la poursuite.)

`supabase/functions/_shared/mission-carte/port-supabase.ts` — nouvelle méthode `demarrerSansAmont` → RPC
`mission_module_demarrer_sans_amont` (aucune autre ligne changée).

Nouveaux fichiers : `_shared/mission-carte/sans-amont.ts` (interrupteur, données du programme souhaité),
`copilot-chat/agent/mission-suite-1.ts` (textes), migration à décider
`supabase/migrations_a_decider/20261217120000_mission_suite1_demarrer_sans_amont.sql` (+ `.rollback.sql`).

## 2. Lot 2 — surfaces lues par M02 reprises par M06

Interrupteur allumé, M02 (`COPILOT_MISSION_M02_LECTURE`) livré dans la mission, M06 livré : un bloc s'ajoute sous M06,
« Plan déposé (lu par M02) comparé à l'enveloppe constructible ».

- Le plan est repris comme **« programme du plan — projeté ou existant, à préciser »** (un plan déposé est souvent le
  projet du promoteur ; l'utilisateur peut dire dans le chat qu'il s'agit de l'existant).
- **Seules les valeurs `lu` ou `mesure`** du lecteur sont reprises ; `deduit` / `hypothese` jamais (dit par niveau :
  « surface supposée : non reprise »).
- **Lecture contradictoire non reprise** : écart > 10 % entre surface écrite et contours mesurés d'un niveau, ou surface
  des pièces plus grande que l'emprise du niveau → valeur citée, niveau « à vérifier », total dit « au moins … » et
  « comparaison incomplète, rien n'est conclu » s'il reste sous l'enveloppe.
- Comparaisons : surface des pièces ↔ SHAB de l'enveloppe (le **plafond** de M06, même si un programme souhaité est
  retenu), emprise ↔ emprise maximale de M03, niveaux ↔ niveaux de l'enveloppe, logements lus (étiquettes) ↔ logements de
  l'enveloppe. La SDP du plan est dite « non lue (un plan donne des surfaces de pièces, pas la SDP) ».
- Jamais « conforme » ; « Le programme de M06 ci-dessus (et le bilan qui en dépend) n'est pas remplacé par le plan. »
- Données : `plan_depose_compare` (statut `projete_ou_existant_a_preciser`, surface, complète, emprise, niveaux,
  logements lus, verdicts). M06 en panne, ou M02 non livré : M06 inchangé (même objet).

AVANT (`copilot-chat/agent/mission-m02.ts`, `avecMissionM02`)
```ts
  const ajouter = (e: Executeurs): Executeurs => (e[CODE_M02] ? e : { ...e, [CODE_M02]: ex });
```
APRÈS
```ts
  // MISSION-SUITE-1 (COPILOT_MISSION_M02_VERS_M06, éteint : exécutants d'avant) : M06 compare le plan lu à l'enveloppe.
  const versM06 = m02VersM06Actif(lire);
  const ajouter0 = (e: Executeurs): Executeurs => (e[CODE_M02] ? e : { ...e, [CODE_M02]: ex });
  const ajouter = (e: Executeurs): Executeurs => { const x = ajouter0(e); return versM06 && x.M06 ? { ...x, M06: avecPlanLuM06(x.M06) } : x; };
```
(+ import de `avecPlanLuM06, m02VersM06Actif` depuis `./mission-suite-1.ts`.) Le lot 2 n'a d'effet que si
`COPILOT_MISSION_M02_LECTURE` est allumé (même enveloppe).

## 3. Tests

Nouveau : `supabase/functions/copilot-chat/agent/mission-suite-1.test.ts` — **18 tests**, exécutants et préalables
réels de M06 / M13, `executerMission` / `reprendreMission` réels :

| Test | Ce qu'il prouve |
|---|---|
| interrupteur lot 1 | éteint par défaut, « actif » seul, secret ou liste ; clés = celles du configurateur |
| données du programme souhaité | 12 × 62 m² = 744 m² SHAB, SDP 875,29 m² ; surface saisie reprise ; rien sans nombre de logements ; aucun plafond inventé |
| **e089d883 (réel) ÉTEINT** | M06 remboursé avec la raison de production **au mot près**, M13 et M17 retirés, même avec un programme souhaité |
| éteint au mot près | rapport et opérations du port identiques avec `sansAmont: null` |
| **e089d883 ALLUMÉ** | M06 remboursé (389 j.), **M13 livré** (309 j. débités), M17 retiré ; M13 démarré avant l'enregistrement de la panne ; titre, 1er avertissement, section, 744 / 875 m², [H] dits ; jamais « conforme » ; blocs valides |
| avec ARRET_DEPENDANTS | M13 poursuivi n'est pas arrêté |
| sans programme souhaité | comportement actuel |
| port Supabase réel, base **sans** la migration | appel refusé → M13 retiré, 0 débité, journal |
| port Supabase réel, migration simulée | M13 livré et débité |
| migration | service_role seul, AMONT_INVALIDE / AMONT_NON_LIVRE, aucun solde touché |
| **330b348d (réel) ALLUMÉ** | question « hauteur + emprise », « je ne sais pas » en reprise → M06 remboursé, M13 livré (12 × 65 m² = 780 m²) |
| attente après poursuite | saisie `sans_amont` dans la reprise, M13 livré ; interrupteur éteint entre-temps → remboursé |
| M06 livré | rapport identique allumé / éteint |
| interrupteur lot 2 | éteint par défaut, « actif » seul |
| comparaison pure | lues/mesurées seulement ; supposées/déduites jamais ; « au moins » ; écart > 10 % et surface > emprise non repris ; enveloppe = plafond |
| M06 enveloppé | sans M02 : même objet ; avec M02 : bloc + données, programme de M06 inchangé, jamais « conforme » |
| **bout en bout FICTIF** (DXF C11, `import-plans-v1` réel) | chaque surface reprise est une valeur `lu`/`mesure` de la carte ; RDC (279 m² écrits contre 70 m² de contours) non repris |
| branchement | éteint → exécutant M06 d'origine ; allumé → enveloppé |

### Vérifications (conteneur 2 cœurs ; Deno absent : fonctions sous Node avec `deno-node.mjs` + `crochets-tests.mjs`)

| Contrôle | main a9c3ab91 (référence) | mission-suite-1 |
|---|---|---|
| `npm test` | 2 615 / 2 599 / 0 | **2 615 / 2 599 / 0** (16 ignorés ; aucun fichier `src/` touché) |
| `npx tsc -b` | 0 | **0** |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | 0 | **0** (et 0 avec le nouveau test dans une copie temporaire non commitée de la configuration) |
| tests des fonctions (462 fichiers, un processus par fichier) | 16 rouges connus | **3 227 verts / 16 rouges, les mêmes fichiers** (Deno-only / PGlite : extractionPdf, agent-action-envoyer, conception-c9, contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-sql, interior-architect ×4) |
| `node scripts/preparer-deploiement.mjs copilot-chat` | 3 862 974 o | **copie 326 fichiers, 3 879 244 octets** (+16 270 ; marge 120 756 sous 4 000 000) ; `--verifier` : 0 écart |

## 4. Ce que verra Albé

- **Interrupteurs éteints (défaut)** : rien.
- **Lot 1 allumé, migration NON appliquée** : rien de visible (M13 retiré comme aujourd'hui).
- **Lot 1 allumé + migration appliquée + `COPILOT_CARTE_PROGRAMME` allumé** : mission « 12 logements » sur une parcelle
  où M06 échoue (ex. `64065000AI0001` seule) → récapitulatif : Programme et faisabilité **remboursé** (raison), Bilan
  promoteur **livré** avec en tête :
  > Bilan sur votre programme (12 logements), non vérifié par la faisabilité (M06 n'a pas pu être livré : enveloppe
  > constructible non calculée par la synthèse d'urbanisme …)

  puis le tableau « Votre programme — base de ce bilan » (12 logements ; 744 m² de SHAB = 12 × 62 m² [H] ; 875 m² de SDP
  = SHAB ÷ 0,85 [H]) et « Aucune règle d'urbanisme n'a vérifié que ce programme tient sur le terrain ». Dossier banque :
  retiré, remboursé. Sans nombre de logements au configurateur : comme aujourd'hui.
- **Lot 2 allumé (avec M02 lecture)** : sous « Programme et faisabilité », le tableau « Plan déposé (lu par M02) comparé
  à l'enveloppe constructible » (par niveau : surface reprise et sa nature, ou « non repris » et pourquoi ; puis plan ↔
  enveloppe et 1 à 4 constats « dans … / plus que … »).

## 5. Décisions pour Albé

- **D-MS1-1 — Lot 1 : appliquer la migration `20261217120000_mission_suite1_demarrer_sans_amont.sql`** (à décider ; une
  fonction ajoutée, aucune existante modifiée, aucun solde touché ; retour : `.rollback.sql`). Sans elle, l'interrupteur
  est sans effet (sûr).
- **D-MS1-2 — Facturation de M13 sans M06** : le lot **débite M13** (bilan livré) alors que M06 est remboursé.
  Recommandé : oui (le bilan est réellement calculé et dit sur quoi). Alternative : livrer à 0 € (exigerait de changer le
  débit, non fait).
- **D-MS1-3 — Dépendance** : le programme souhaité n'existe que si `COPILOT_CARTE_PROGRAMME` est allumé (champ
  « Nombre de logements souhaité ») : à confirmer au tableau de bord (non lisible par SQL).
- **D-MS1-4 — M17 (Dossier banque)** reste retiré quand M13 est calculé sans M06 (recommandé : pas de dossier banque
  sur un programme non vérifié).
- **D-MS1-5 — Lot 2 : le plan reste une comparaison**, il ne remplace pas le programme de M06 (ni le bilan). Option
  future : « retenir le programme du plan » comme le programme souhaité (CARTE-PROGRAMME-1), sur confirmation de
  l'utilisateur (« c'est mon projet ») — à décider.
- **D-MS1-6 — Mission en tâche de fond** : la poursuite n'est pas relue entre deux tranches (M13 remboursé) ; à traiter
  avant d'allumer `COPILOT_MISSION_ASYNC`.

## 6. Bascule (PowerShell, Albé)

Fonction à redéployer : **copilot-chat** seulement (`verify_jwt = false` dans `supabase/config.toml`, inchangé).

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$ProjectRef = 'fwvrqngbafqdaekbdfnm'
git fetch "$HOME\Downloads\mission-suite-1.bundle" mission-suite-1:mission-suite-1
git checkout main; git merge --ff-only mission-suite-1
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/preparer-deploiement.mjs copilot-chat --verifier }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref $ProjectRef --no-verify-jwt --yes }
git push origin main
# Lot 2 (après décision) — partir de la VRAIE liste en production
$Actuels = '<valeur actuelle de COPILOT_INTERRUPTEURS, recopiée du tableau de bord Supabase>'
npx supabase secrets set "COPILOT_INTERRUPTEURS=$Actuels,COPILOT_MISSION_M02_VERS_M06" --project-ref $ProjectRef
# Lot 1 (après D-MS1-1 : migration appliquée par Albé dans l'éditeur SQL, fichier
# supabase\migrations_a_decider\20261217120000_mission_suite1_demarrer_sans_amont.sql)
npx supabase secrets set "COPILOT_INTERRUPTEURS=$Actuels,COPILOT_MISSION_M02_VERS_M06,COPILOT_MISSION_M13_SANS_M06" --project-ref $ProjectRef
```
Si `main` a avancé : `git merge mission-suite-1` au lieu de `--ff-only`.
Retour : remettre `COPILOT_INTERRUPTEURS=$Actuels` (immédiat) ; puis, si voulu, `.rollback.sql`.
Vérification après migration (lecture) :
`select proname from pg_proc where proname = 'mission_module_demarrer_sans_amont';`
