# INTÉGRATION 14 — journal (07/12/2026)

Site `mpp-integration-14` = `main` **3a1bc1c5** (MEP-13, constaté) + `securite-nettoyage-1` (7527d818) + `audit-prod-1`
(22046760, rapport seul) + `mission-carte-3` (0a7a910b) + `marchand-bilan-1` (5bac095f) + `film-visite-2` site (**4cc8f26c**,
tête finale annoncée ; 099cf8fb puis 3ba90e70 intégrés en chemin) + `chat-fiabilite-2` (**70de82b7**, ajoutée en cours de mission) + compléments ci-dessous.
Studio `mpp-integration-14` = **060c254** = `main` **e0f81a3** (constaté) + `film-visite-2` **d19bbc9** (tête finale :
8ecb37f aligne `test_vis42_passages.py`, d19bbc9 journal ; journal FILM-VISITE-2 terminé).
Rien poussé, déployé ni appliqué ; Supabase en lecture seule (SELECT) ; aucun secret ; aucune dépense. Travail dans des
clones de la VM (`$HOME/work/front-integ14`, `$HOME/work/studio-integ14.git` nu + extraction `git archive`) ; le montage
du Studio (extrait sur une branche d'une autre conversation) n'a pas été touché ; branches renvoyées par `git fetch`.

## 1. Commits (site)
| Commit | Contenu |
|---|---|
| 1c4485c2 | fusion securite-nettoyage-1 (sans conflit) |
| ce1a9f41 | fusion audit-prod-1 : `AUDIT-PROD-1.md` seulement ; `supabase/migrations_propositions/` écartées (remplacées par les versions relues de `migrations_a_decider/`) |
| d91ff2c8 | fusion mission-carte-3 (sans conflit) |
| 4eed0ab2 | fusion marchand-bilan-1 — **conflit** `RentabilitePanel.tsx` (§ 2) |
| 4c058383, 34492829, 23512a78 | fusions film-visite-2 site 099cf8fb → 3ba90e70 → 4cc8f26c (journal seulement après 330260fa) |
| daa8c1e6 | **ouverture M17 / M18 (inclus, 0 €)** : correctif MC-3, tests § 5 évolués, test des packs (§ 3) |
| a436834b | **outil `calculer_bilan_marchand`** branché dans copilot-chat, goldens régénérés une fois (§ 4) |
| 35a1f0cd | **révocation de TRUNCATE** (migration à décider, retour arrière, vérification, banc) (§ 5) |
| 0f24cbc8 | banc de fiabilité : appel de risk-study-v1 avec une clé de service fictive (§ 2) |
| 09a09c89 | journal et plan n° 14 (première version) |
| 64b104cf | fusion chat-fiabilite-2 (70de82b7) — aucun conflit git (`index.ts`, `mission-carte-reels.ts` fusionnés automatiquement, M04 garde le texte « point d'adresse situé dans la parcelle » ; `dvf-comparables-v1` garde `exigerAppelant` ET le point vérifié) |
| 128cf2ea | journal et plan mis à jour pour chat-fiabilite-2 |
| 70bd460a | décisions d'Albé du 07/12 : `calculer_bilan_marchand` derrière `COPILOT_BILAN_MARCHAND` (éteint), goldens d'avant ; budget travaux libellé selon D-MB2 (§ 10) |
| (ce commit) | journal et plan mis à jour (§ 10) |

## 2. Conflits et résolutions (les deux intentions gardées)
**`src/spaces/investisseur/components/analyse/RentabilitePanel.tsx`** (BOM + CRLF côté main/sécurité, LF côté marchand) :
version marchand-bilan-1 (moteur unique, D-MB1..3) + affichage du taux sans risque de SÉCURITÉ-NETTOYAGE-1.
AVANT (marchand-bilan-1)
```tsx
          {riskFreeRate && (
            <div className="ml-auto text-right">
              <p className="text-xs text-gray-400">Taux sans risque (ECB)</p>
              <p className="text-sm font-semibold text-gray-700">
                {formatPct(riskFreeRate.valuePct)}
                <span className="text-xs text-gray-400 ml-1">
                  {riskFreeRate.source === "fallback" ? "(fallback)" : ""}
                </span>
              </p>
              <p className="text-xs text-gray-400">{riskFreeRate.rateDate}</p>
            </div>
          )}
```
APRÈS (+ `import { affichageTauxSansRisque } from "../../services/macroRatesAffichage";`)
```tsx
          {riskFreeRate && (() => {
            // SÉCURITÉ-NETTOYAGE-1 : taux de repli → « non disponible » + hypothèse de calcul nommée.
            const taux = affichageTauxSansRisque(riskFreeRate, formatPct);
            return (
              <div className="ml-auto text-right">
                <p className="text-xs text-gray-400">Taux sans risque (ECB)</p>
                <p className="text-sm font-semibold text-gray-700">{taux.principal}</p>
                {taux.detail && <p className="text-xs text-gray-400">{taux.detail}</p>}
              </div>
            );
          })()}
```
Test : `securiteNettoyage1.test.ts` + `bilanMarchandAdaptateurs.test.ts` **18/18**.

**Conflit fonctionnel trouvé par le banc** (pas un conflit git) : avec le contrôle d'appelant de SÉCURITÉ-NETTOYAGE-1,
le gestionnaire réel de `risk-study-v1` répondait **401** au banc de fiabilité (appel sans `Authorization`) → 18 cas
risques en exception, `fiabilite.test.ts` n° 5 rouge. Le banc appelle désormais comme `copilot-chat` en production.
`evals/copilot/fiabilite/chaines.ts` (outil du banc, aucune assertion touchée) — AVANT
```ts
    const res = await h(new Request('http://banc.local/risk-study-v1', { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json' } }));
```
APRÈS
```ts
    const env = (globalThis as Json).process?.env as Record<string, string | undefined> | undefined;
    if (env && !env.SUPABASE_SERVICE_ROLE_KEY) env.SUPABASE_SERVICE_ROLE_KEY = CLE_SERVICE_BANC;   // valeur FICTIVE
    const cle = env?.SUPABASE_SERVICE_ROLE_KEY ?? CLE_SERVICE_BANC;
    const res = await h(new Request('http://banc.local/risk-study-v1', { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cle}` } }));
```
Avant correction : 5 cas verts devenus rouges + exceptions ; après : **57 cas, 53 verts, 1 rouge connu (FIA-A06), 3 n/t,
0 régression** ; interrupteur allumé : A06 vert ; `fiabilite.test.ts` 5/5. Après chat-fiabilite-2 (10 cas FIA-C01..C10) :
**67 cas, 63 verts, 1 rouge (FIA-A06), 3 n/t, 0 régression** ; `fiabilite.test.ts` 5/5.

## 3. Ouverture M17 dossier banque / M18 brochure (décision d'Albé du 07/12 : inclus, 0 €, boutons gratuits conservés)
- `MISSION-CARTE-3-ouverture.patch` appliqué tel quel (prix déjà à 0 €) : `catalogue.ts` VERSION_GRILLE `2026-12-b`, M17 / M18
  « disponible » à 0 € (dépendances de la grille candidate), démonstration du configurateur (`2026-12-b`, `99a1fa79`).
- Migration de grille **laissée** dans `supabase/migrations_a_decider/` (éditeur SQL ; `db push` ne la lit pas).
- `grille-2026-12-b.ts` : en-tête « ouverte sur décision d'Albé ». Les tests « fermé / ouvert » de MC-3 basculent seuls.

Tests évolués (liste du § 5 MISSION-CARTE-3 ; conséquence directe de la décision ; AVANT → APRÈS) :
| Test | AVANT | APRÈS |
|---|---|---|
| `catalogue-table` n° 1 | bloc comparé à la migration MC-0, `set active = (version_grille = '${VERSION_GRILLE}')` | bloc comparé à `migrations_a_decider/20261207120000_mc3_grille_2026_12_b.sql`, `set active = true where version_grille = '${VERSION_GRILLE}'` ; la migration MC-0 garde `values ('2026-12-a', '0a393c07', 0.1)` (vérifié) |
| `catalogue-table` n° 3 | devis `mc0_devis/*.json` = version et empreinte courantes | devis MC-0 liés à `2026-12-a` / `0a393c07` (lignes reproduites à l'identique par la grille active) ; devis `mc3_devis/devis_b_*.json` = version et empreinte courantes, reproduits |
| `catalogue-table` n° 7 | packs `dossier_banque: [479, 555]`, `commercialisation: [3390, 3768]` | `+ assert M17: 0, M18: 0` ; `[479, 456]`, `[3390, 3619]` |
| `mission.test` n° 10 | 6 lignes ; pack `dossier_banque` ; 479 € ; somme 5 550 | 7 lignes (M17 en plus) ; pack `faisabilite` ; 425 € ; somme 4 560 (M17 inclus n'est plus au tarif plein → pack Dossier banque inapplicable) |
| `mission.test` n° 11 | pack `commercialisation`, total 33 900 + 2 980 + 90 + 190 + 490 | aucun pack ; total 90 + 190 + 490 + 490 + 0 + 8 880 + 14 900 + 14 900 ; M18 `inclus` |
| `mission-carte-reel` n° 1 | urbanisme absent `['M03','M06','M13']` ; DVF absent `['M05']` | `['M03','M06','M13','M17','M18']` ; `['M05','M17']` (M17 exige M05 : écart non listé au § 5 MC-3, même cause) |
| `mission-carte-reel` n° 8 | `['M03','M06','M13']` | `['M03','M06','M13','M17','M18']` |
| site `grilleCatalogue` n° 4 | `['dossier_banque', 479, 555], ['commercialisation', 3390, 3768]` | `… 456] … 3619]` |
| site `grilleValidee` n° 1 / 3 | `"2026-12-a"` / `"0a393c07"` | `"2026-12-b"` / `"99a1fa79"` |
| site `rendu/configurateur` n° 6 | — | vert grâce au correctif (aucune modification) |

**Packs Dossier banque et Commercialisation (fermés)** : avec M17 / M18 inclus ils ne peuvent plus s'appliquer (un pack
exige des lignes au tarif plein) et le pack Dossier banque (479 €) coûterait PLUS que ses modules (456 €). Laissés fermés ;
nouveau test `_shared/billing/integration14-packs.test.ts` (3) : un pack ouvert ne contient aucun module inclus et coûte
moins que ses modules ; les deux packs restent fermés et ne sont pas ouvrables tels quels ; devis M17 seul = pack
Faisabilité + dossier (1 190 jetons), M18 seul 770. Sur le code d'avant : 2 échecs sur 3. **À décider (Albé)** avant leur
ouverture : contenu et prix (ex. Dossier banque sans M17, ou prix < 456 €).

## 4. Outil `calculer_bilan_marchand` (MARCHAND-BILAN-1 § 7)
**Mis à jour par le § 10 (décisions d'Albé du 07/12) : l'outil est désormais derrière `COPILOT_BILAN_MARCHAND`, ÉTEINT par
défaut, et les goldens sont revenus à ceux d'avant (meta-4). Ce § décrit le premier branchement (commit a436834b).**
Choix : **outil allumé par défaut, sans interrupteur**. Un interrupteur aurait évité de toucher aux goldens, mais l'outil
serait resté invisible aux utilisateurs (marchands de biens servis par le bilan promoteur, convention de marge
différente). Le diff des goldens a été vérifié strictement limité à l'ajout (ci-dessous), d'où la régénération unique.
Code (AVANT → APRÈS) :
- `copilot-chat/index.ts` imports : + `import { CHAT_BILAN_MARCHAND_SCHEMA, executerBilanMarchandTchat } from '../_shared/finance/marchand/mod.ts';`
- déclaration après `calculer_bilan_financier` : `{ name: 'calculer_bilan_marchand', description: "CALCULE le bilan d'une opération de MARCHAND DE BIENS (…) Ne calcule rien toi-même : cite a_citer ; signale les hypothèses [H] ; demande les données manquantes.", input_schema: CHAT_BILAN_MARCHAND_SCHEMA, available_in_modes: ['quick', 'advanced', 'report'] }` (texte exact du journal MB-1).
- aiguillage : AVANT `case 'calculer_bilan_financier': return calculateChatBilan(input);` APRÈS + `case 'calculer_bilan_marchand': { const r = executerBilanMarchandTchat(input); return { status: r.status === 'ok' ? 'ok' : 'partial', source: 'moteur bilan marchand Mimmoza', data: { ...r.data, a_citer: r.a_citer }, message: r.message }; }`
- règle 4sexvicies : après « …ou lire le bloc rentabilite du snapshot investisseur/marchand. » ajout de « Pour un MARCHAND DE BIENS (achat-revente d'un bien existant, avec ou sans travaux ou division), appelle calculer_bilan_marchand plutôt que calculer_bilan_financier et cite ses résultats a_citer (marge sur coût de revient et sur CA, TVA, TRI, prix d'achat cible) sans les recalculer. »
- A16 : AVANT `- Budget total TTC : …` APRÈS `- Budget total HT : …` (le simulateur de travaux — `total` « HT (assumption) » — et la saisie de la rentabilité sont en HT).
- Registre : `meta-copilot.ts` + `calculer_bilan_marchand: L('finance', { lit: ['bilan'], note: 'calcul déterministe (_shared/finance/marchand/chat.ts)' })` ; `registre/mod.ts` VERSION_REGISTRE `meta-4` → `meta-5`.
- Routage `selector.ts` : outil ajouté aux règles `building_renovation` et `rental_profitability`.
- Libellés : `agent/reponse-blocs.ts` « Calcul du bilan marchand » ; site `libellesOutils.ts` « Calcul du bilan marchand de biens ».

**Diff EXACT des goldens** (`MAJ_GOLDEN=1` une fois, puis relance sans : 17/17, 11/11, 11/11, 4/4, faisabilité allumée 10/10) —
vérifié par script (objets JSON comparés après retrait de l'outil et de la phrase) :
- `__golden__/outils-{quick,advanced,report}.json`, `urbanisme/outils-*.json`, `mission-carte/outils-*.json` : + l'entrée
  `calculer_bilan_marchand` seulement (après `calculer_bilan_financier`) ;
- `prompt-systeme-{promoteur,generique}-{quick,advanced,report}.txt` : + la phrase de consigne ci-dessus seulement ;
- `corps-requete-*.json` : + l'outil et la phrase seulement ;
- `formules.json` : + `calculer_bilan_marchand` dans `basic`, `advanced`, `pro` ;
- `_shared/registre/registre.json`, `urbanisme/registre.json`, `mission-carte/registre.json` : + l'entrée, `nombre` + 1,
  `version` `1.0.0+meta-4…` → `1.0.0+meta-5…` (incrément exigé par le test du registre). Aucun autre écart.
Tests nouveaux : `copilot-chat/integration14-marchand.test.ts` (4 : déclaration 3 modes, aiguillage + cas R1 « 36 717 € »,
consigne + « HT », routage + libellé) — **4 échecs sur le code d'avant** ; site `integration14Libelles.test.ts` (1).

## 5. Révocation de TRUNCATE (à décider, `supabase/migrations_a_decider/`)
Constat production (SELECT, 07/12) : anon a TRUNCATE sur 230 relations de `public` (229 tables + vues), authenticated
sur 235 tables + vues ; privilèges par défaut (postgres et supabase_admin) `arwdDxtm` pour anon / authenticated.
Fonctions : `pg_proc` (tous schémas hors catalogue) — 2 occurrences du mot, dans `storage.list_objects_with_delimiter` et
`storage.search_by_timestamp`, **commentaires** (« Truncate to milliseconds… »), 0 instruction ; dépôt : 0 instruction
TRUNCATE (seuls des REVOKE et des commentaires). Fichiers :
- `20261207170000_integ14_revoquer_truncate.sql` : instantané dans le schéma privé `sauvegardes_securite` (aucun droit
  public), REVOKE objet par objet de ce que postgres a accordé, `ALTER DEFAULT PRIVILEGES FOR ROLE postgres … REVOKE
  TRUNCATE ON TABLES FROM anon, authenticated` (+ supabase_admin si permis, sinon avis), contrôles (exception sinon),
  avis listant les objets hors de portée (PostGIS de supabase_admin : spatial_ref_sys, geometry_columns, geography_columns).
- `.rollback.sql` : rend exactement les droits de l'instantané et les privilèges par défaut, supprime le schéma.
- `.verification.sql` : SELECT seulement (avant / après).
Banc PostgreSQL 16.15 jetable (conteneur de travail ; jamais Supabase) :
- `essai/essai-integ14.sh` sur le socle SÉCURITÉ-NETTOYAGE-1, dans l'ordre de production : 5 migrations puis TRUNCATE —
  **28 OK** : anon / authenticated perdent TRUNCATE (refus réel), service_role le garde, autres droits identiques (294),
  nouvelle table sans TRUNCATE, schéma de sauvegarde fermé, parcours (dossier de parcelle sous RLS, balayage) inchangés,
  rejeu sans effet, retour arrière ×2 → ACL de toutes les relations et privilèges par défaut **identiques à l'avant**, ré-application.
- Rôles « à la Supabase » (postgres non superutilisateur, supabase_admin propriétaire d'un objet d'extension) : 45 révoqués,
  avis « hors de portée : spatial_ref_sys », avis sur les défauts de supabase_admin, retour arrière identique.
- `essai.sh` (SÉCURITÉ-NETTOYAGE-1) **40 OK** ; `mc3_bouchon/run.sh` : MC3_AVANT_OK, MC3_SCENARIOS_OK, retour arrière
  identique, et **le même scénario avec TRUNCATE révoqué d'abord : identique** (aucune RPC n'en dépend).

## 6. Tests (VM Linux, Node 22.23.5 ; une commande coupée n'est jamais comptée)
| Suite | Résultat |
|---|---|
| Serveur (arbre final 70bd460a) : 245 fichiers, un processus par fichier, `MAJ_GOLDEN` vide | **1 757 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 + conception-c9 n° 18, unpdf, agent-action-envoyer-v1, interior-architect-v1 ×4) |
| Goldens (sans régénération après l'unique MAJ du § 4 ; relancés après chat-fiabilite-2) | registre-golden 17/17, urbanisme 11/11, mission-carte 11/11, registre-integration 4/4, faisabilité allumée 10/10 |
| chat-fiabilite-2 · marche1-chat · chatFiabilite2 (site) | 13/13 · 6/6 · 4/4 |
| `securite-p0-bilan` · `rejeu` | 7/7 · 4/4 |
| Mission à la carte (catalogue-table 10, mission 21, mission-carte-reel 8, grille-2026-12-b, documents, packs 3) | 0 échec (inclus dans la suite serveur) |
| Banc de fiabilité | 57 cas : 53 verts, 1 rouge connu (A06), 3 n/t, 0 régression ; allumé A06 vert ; `fiabilite.test` 5/5 |
| Front : 240 fichiers (= `npm test`, arbre AVANT chat-fiabilite-2), un par un ; 4 lourds seuls (conceptionLogique 12, chiffrageBilanChat 3, rapportExport 10, responseExport 9) | **1 688 réussis, 0 échec** |
| Front après chat-fiabilite-2 : fichiers qui importent documentModele / blocEtudeMarche / etudeMarche + chatFiabilite2 (6) | 56/56 (`npm test` complet à faire sous Windows : étape 0.2) |
| tsc `copilot-chat/__outils__/tsc/tsconfig.index.json` | **0 erreur** |
| tsc front ciblé (30 fichiers ajoutés / modifiés, `tsconfig.app.json`, types node + vite/client ; contrôlé sur une erreur volontaire) | **0 erreur** |
| Copie compacte `copilot-chat` (arbre final 70bd460a) | **228 fichiers, 3 967 831 o** < 4 000 000 — **marge 32 169 o (32,2 Ko)** (main : 3 862 083 ; chat-fiabilite-2 seule : 3 880 414 ; avant le § 10 : 3 965 312) ; `--verifier` 0 écart ; `taille-fonction` code 0 |
| Tailles | risk-study-v1 0,117 Mo ; dvf-comparables-v1 0,087 Mo ; macro-rates-refresh-v1 0,014 Mo |
| Studio `tests/worker` (47 fichiers, `build:server` fait) | **397 / 402**, 5 échecs connus (briefFormes, interieursImage, privatifs, vis35PoseDessin, vis39TemoinFormeLibre) |
| Studio vitest touchés : filmVisite2PassageAuNu, filmVisite2FenetresAjoutees, vis42CoquePassages | 18/18 |
| Studio Python : test_vis42_passages, test_film_visite2_pieces_nues | 19/19 |
| Copies Studio → site `--verifier` (arbre 9f9c675 ; d19bbc9 ne diffère que par un test Python et le journal) | **0 écart** (41 fichiers, 20 entrées) |
| Non exécutés | `npm test` / `tsc -b` sous Windows, ESLint, `tsc -b` et `--verifier` du paquet Studio, Deno, PowerShell, navigateur, appels réels |

## 7. Fonctions à déployer (graphe des imports relatifs depuis chaque `index.ts`)
`copilot-chat` (compacte), `risk-study-v1`, `dvf-comparables-v1` (SÉCURITÉ-NETTOYAGE-1 + CHAT-FIABILITE-2), `macro-rates-refresh-v1` (les trois `--no-verify-jwt`),
`commande-image-v1` (compare `VERSION_GRILLE` dans ses devis d'images : à redéployer avec copilot-chat). Touchées aussi par
`_shared/billing/catalogue.ts` sans lire la version ni M17 / M18 (facultatif) : agent-proactif-v1, commande-image-depot-v1,
export-report-v1, facade-ai-render, relire-plan-v1, rendu-travaux-v1, stream-estate-ingest-v1, studio-ai.

## 8. Décisions restantes (Albé)
1. Packs Dossier banque / Commercialisation : contenu et prix avant toute ouverture (§ 3).
2. Migrations à décider : toutes listées au plan n° 14 (ordre, vérifications) ; TRUNCATE comprise.
3. `COPILOT_VARIANTES_PROGRAMME` : après essai.
4. Restent ouverts : D-MB6 / D-MB7 (barèmes rénovation, BT01), D6 / D8 de FILM-VISITE-2.
5. Copie compacte de copilot-chat à **32,2 Ko** du plafond : le prochain ajout devra être mesuré (ou le plafond revu).
7. `COPILOT_BILAN_MARCHAND` : NON posé ; à décider après essai (§ 10).
6. Second essai cadastral `code_arr` (Paris, Lyon, Marseille) : jamais testé en réel (essai du plan n° 14, étape 7.5).

## 9. Ménage et à savoir
Clones `$HOME/work/front-integ14`, `$HOME/work/studio-integ14.git`, `$HOME/work/s14`, fichiers `$HOME/work/i14-*` et le banc
`/tmp/i14*` du conteneur supprimés à la fin. Archive du banc copiée pour l'exécution :
`C:\Users\maigr\Dev\_mimmoza-agents\integ14\banc-pg.tgz` (copie de fichiers du dépôt, supprimable). Le renvoi `git fetch`
vers le dépôt Windows du site a laissé un fichier `.git/objects/pack/pack-…keep` (suppression refusée dans le montage) :
sans effet sur Git, supprimable à la main.

## 10. Décisions d'Albé du 07/12 sur ce rapport (commit 70bd460a)

**10.1 Goldens** — la régénération unique du commit a436834b est **acceptée a posteriori par Albé** (07/12). La règle ne
change pas : aucune régénération sans accord préalable. Après le § 10.2, l'état éteint coïncide avec les goldens d'AVANT :
les 22 fichiers (`__golden__/**`, `_shared/registre/registre.json`) sont remis à l'identique de `main` (`git checkout main --`),
c'est-à-dire l'annulation exacte de la régénération (diff limité à l'outil, à sa consigne et à la version du registre,
vérifié au § 4) ; aucun `MAJ_GOLDEN` ; `git diff main -- __golden__ registre.json` vide.

**10.2 `calculer_bilan_marchand` derrière `COPILOT_BILAN_MARCHAND`, ÉTEINT par défaut** (patron de
`COPILOT_VARIANTES_PROGRAMME` ; option choisie : état éteint = goldens d'avant meta-4, ce qui garde intacts les tests
« allumé » existants et ne demande aucune régénération). Nouveau `copilot-chat/agent/bilan-marchand.ts` :
`bilanMarchandActif` (« actif » seul), `OUTIL_BILAN_MARCHAND_DEF`, `outilsBilanMarchand`, `consigneBilanMarchand`,
`executerOutilBilanMarchand`.
`index.ts` — déclaration, AVANT
```ts
  {
    // INTÉGRATION 14 (MARCHAND-BILAN-1 § 7) : moteur du bilan marchand de biens (_shared/finance/marchand/).
    name: 'calculer_bilan_marchand',
    …
  },
```
APRÈS
```ts
  // INTÉGRATION 14 : bilan marchand de biens — AUCUN outil ajouté quand COPILOT_BILAN_MARCHAND n'est pas « actif ».
  ...outilsBilanMarchand((k) => Deno.env.get(k)),
```
Aiguillage, AVANT `case 'calculer_bilan_marchand': { const r = executerBilanMarchandTchat(input); … }` dans le switch ;
APRÈS (avant le switch, comme les autres interrupteurs ; aucun `case` : complétude du registre éteint inchangée)
```ts
  if (name === OUTIL_BILAN_MARCHAND && bilanMarchandActif((k) => Deno.env.get(k))) return executerOutilBilanMarchand(input) as ToolResult;
```
Consigne 4sexvicies, AVANT `…snapshot investisseur/marchand. Pour un MARCHAND DE BIENS (…) sans les recalculer. Pour un nouveau bilan,…`
APRÈS `…snapshot investisseur/marchand. " + consigneBilanMarchand((k) => Deno.env.get(k)) + "Pour un nouveau bilan,…` (chaîne vide si éteint).
Registre — AVANT `META_COPILOT.calculer_bilan_marchand = L('finance', …)` et `VERSION_REGISTRE = …+meta-5` ; APRÈS entrée dans
`META_INTERRUPTEURS` (`construire({ famille: 'finance', gabarit: 'lecture', lit: ['bilan'], … })`) et `VERSION_REGISTRE = …+meta-4`
(allumé : version suffixée `+calculer_bilan_marchand`). Routage et libellés inchangés (sans effet quand l'outil est absent).
Tests : `integration14-marchand.test.ts` réécrit en mode ALLUMÉ (5 : outils = golden éteint + l'outil après
calculer_bilan_financier ; prompt = golden éteint + la seule phrase ; registre = éteint + 1 entrée, version suffixée ;
aiguillage + cas R1 « 36 717 € » ; routage + libellé) ; nouveau `integration14-marchand-eteint.test.ts` (2 : seule « actif »
allume ; éteint = absent de TOOLS des 3 modes, du registre et du prompt). Le plan n° 14 ne pose PAS l'interrupteur.

**10.3 Packs Dossier banque et Commercialisation** : restent fermés, rien changé.

**10.4 Budget travaux (vérifié contre D-MB2)** — constat : `predictive_snapshot.travaux_budget` est TOUJOURS un montant HT
(total du simulateur « HT », ou travaux saisis HT dans la Rentabilité ; le moteur ne le majore qu'en interne). D-MB2 :
compté TTC (+20 % [H]) au bilan si la revente est exonérée, HT si elle est soumise à TVA. Le régime n'était pas transmis :
ajout de `travaux_regime_tva_revente` au snapshot (site `buildPredictiveSnapshotForCopilot.ts`, lu dans les entrées
persistées de la Rentabilité ; type corrigé « € TTC » → « € HT »). `index.ts`, AVANT (commit a436834b)
```ts
    lines.push(`- Budget total HT : ${ps.travaux_budget.toLocaleString('fr-FR')} €`);
```
APRÈS (`agent/budget-travaux.ts`, pur)
```ts
    lines.push(...lignesBudgetTravaux(ps.travaux_budget, ps.travaux_regime_tva_revente));
```
| Cas | Lignes envoyées au modèle (40 000 € saisis) |
|---|---|
| revente exonérée | « Budget travaux saisi HT : 40 000 € » + « Budget travaux retenu au bilan (travaux TTC, revente exonérée) : 48 000 € — TVA sur travaux 20 % [H] non récupérable (D-MB2) » |
| TVA sur la marge | « Budget travaux HT : 40 000 € — retenu HT au bilan (revente soumise à TVA sur la marge, TVA sur travaux récupérable) » |
| TVA sur le prix total | idem « … sur le prix total … » |
| régime non renseigné (ex. budget lu dans le simulateur marchand) | « Budget travaux saisi HT : 40 000 € — régime de TVA de la revente non renseigné : compté TTC (+20 % [H]) si la revente est exonérée, HT si elle est soumise à TVA » |
Jamais « HT » sur un montant qui contient de la TVA. Test `integration14-budget-travaux.test.ts` (5 : un par cas + absence
de « Budget total TTC/HT » et transmission du régime par le site).

**10.5 Contrôles relancés (arbre 70bd460a)** : goldens SANS régénération registre 17/17, urbanisme 11/11, mission-carte 11/11,
registre-integration 4/4, faisabilité allumée 10/10, `_shared/registre/registre` 9/9, mission-carte-interrupteur 3/3 ;
securite-p0-bilan 7/7 ; rejeu 4/4 ; chat-fiabilite-2 13/13 ; marche1-chat 6/6 ; integration14 5 + 2 + 5 ; banc 67 cas, 63
verts, seul rouge FIA-A06, 0 régression ; `fiabilite.test` 5/5 ; tsc copilot-chat 0 ; tsc front ciblé (snapshot, types,
contexte, libellés) 0 ; front libellés + fichiers qui lisent le snapshot 34/34 ; serveur 245 fichiers **1 757 réussis + 16
échecs d'environnement connus** ; copie compacte **3 967 831 o (228 fichiers), marge 32,2 Ko** — à surveiller.

## Récapitulatif pour Codex
```
INTÉGRATION 14 (Mimmoza, 07/12/2026). Rien poussé, déployé ni migré ; Supabase lu en SELECT seulement.
SITE mpp-integration-14 (mimmoza-front-v2) = main 3a1bc1c5 + securite-nettoyage-1 7527d818 + audit-prod-1 22046760 (rapport
seul, migrations_propositions écartées) + mission-carte-3 0a7a910b + marchand-bilan-1 5bac095f + film-visite-2 4cc8f26c
+ chat-fiabilite-2 70de82b7 (sans conflit ; banc 67 cas, 63 verts, A06 seul rouge, 0 régression ; 13/13, 4/4).
STUDIO mpp-integration-14 (mimmozia-studio) = 060c254 = main e0f81a3 + film-visite-2 d19bbc9 (avance rapide possible).
Conflit : RentabilitePanel.tsx = moteur marchand + affichage du taux sans risque (affichageTauxSansRisque) ; 18/18.
Banc de fiabilité : risk-study-v1 exige un appelant → chaines.ts appelle avec Bearer clé de service FICTIVE (57 cas, 53 verts,
A06 rouge connu, 3 n/t, 0 régression).
Ouverture M17/M18 (inclus 0 €) : patch MC-3 appliqué (VERSION_GRILLE 2026-12-b, empreinte 99a1fa79) ; migration de grille
dans supabase/migrations_a_decider (éditeur SQL) ; tests évolués : catalogue-table 1/3/7, mission 10/11, mission-carte-reel
1/8, grilleCatalogue 4, grilleValidee 1/3 ; integration14-packs.test.ts : packs Dossier banque/Commercialisation fermés,
non ouvrables tels quels (prix à revoir).
calculer_bilan_marchand derrière l'interrupteur COPILOT_BILAN_MARCHAND (« actif » seul allume ; ÉTEINT par défaut, secret NON
posé) : agent/bilan-marchand.ts (outil après calculer_bilan_financier, aiguillage avant le switch, consigne 4sexvicies
conditionnelle, META_INTERRUPTEURS, version suffixée +calculer_bilan_marchand) ; éteint = goldens et registre d'avant (meta-4,
fichiers remis à l'identique de main, aucun MAJ_GOLDEN) ; la régénération unique faite plus tôt a été acceptée a posteriori par
Albé (règle inchangée : aucune régénération sans accord préalable). Tests : integration14-marchand (allumé) 5/5,
integration14-marchand-eteint 2/2. Budget travaux du contexte (D-MB2) : agent/budget-travaux.ts lignesBudgetTravaux —
exonérée : « saisi HT » + « retenu au bilan (travaux TTC, revente exonérée) » ×1,20 [H] ; marge / prix total : HT retenu HT ;
régime inconnu : saisi HT + règle ; snapshot travaux_regime_tva_revente ; integration14-budget-travaux 5/5.
TRUNCATE : migrations_a_decider/20261207170000_integ14_revoquer_truncate(.sql/.rollback.sql/.verification.sql) — instantané
sauvegardes_securite, REVOKE + ALTER DEFAULT PRIVILEGES ; aucune fonction ni code n'utilise TRUNCATE ; banc PG16 28 OK,
retour arrière identique ; essai.sh 40 OK ; mc3 bouchon identique avec TRUNCATE révoqué.
Tests : serveur 245 fichiers 1757 OK + 16 échecs d'environnement connus ; front 240 fichiers 1688 OK 0 échec (avant
chat-fiabilite-2 ; fichiers touchés ensuite 56/56 ; npm test complet à faire sous Windows) ; goldens 17/11/11/4/10 ;
securite-p0-bilan 7/7 ; rejeu 4/4 ; tsc copilot-chat 0 ; tsc front ciblé 0 ; copie compacte 3 967 831 o (32,2 Ko de marge) ; Studio tests/worker
397/402 (5 connus), vitest touchés 18/18, Python 19/19 ; copies Studio→site 0 écart.
Déployer : site d'abord, puis risk-study-v1, dvf-comparables-v1, macro-rates-refresh-v1 (--no-verify-jwt), copilot-chat
(compacte), commande-image-v1 ; puis migrations à l'éditeur SQL (grille MC-3 juste après copilot-chat, dossiers de parcelle,
balayage, index, bucket, maires_rne, TRUNCATE) ; Studio main en avance rapide (dossiers de plans à refaire pour les dessins
à tourelle/aile : pd1 change) ; essais ; lots A/B/C un par jour (-Lot A -SauvegardeSeulement d'abord).
Plan : docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-14.md ; journal : INTEGRATION-14-journal.md.
```
