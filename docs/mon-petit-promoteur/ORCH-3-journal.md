# ORCH-3 — corrections du premier essai réel du nouveau Mimmo en production — journal

Date : 02/12/2026. Branche `orch-3` (depuis `mpp-integration-4` 1efe1265, qui contient la fusion de `taille-1`),
worktree `C:\Users\maigr\Dev\mimmoza-front-v2-orch3`. Périmètre gelé : corrections seulement.
Rien poussé, rien déployé, aucune écriture en base, aucun appel au modèle. Base de production LUE en lecture seule
(SELECT uniquement) pour analyser la conversation réelle.
Zone : `supabase/functions/**`, `evals/**` (+ ce journal).

## 0. Fil de l'eau (UTC)

- 11:48 Lecture des journaux ORCH-2, INTEGRATION-4, TAILLE-1. Tête de `mpp-integration-4` = 1efe1265 « Intégration 4 :
  copie de déploiement compacte de copilot-chat (TAILLE-1) » ; `taille-1` (1e7606bf) en est l'ancêtre (contrôle
  `merge-base --is-ancestor`) : aucune fusion à faire.
- 11:55 VM : `/sessions` plein (86 Mo libres), `/` 487 Mo. Travail dans le worktree VM existant `/tmp/taille` (clone
  `/tmp/site`), passé sur la branche `orch-3` à 1efe1265 (`checkout -b`, arbre identique à 1e7606bf).
  Effet de bord : `git fetch origin mpp-integration-4:mpp-integration-4` dans `/tmp/site` a avancé la branche de son
  worktree de brouillon `/tmp/essai` (fichiers restés à 054be145 ; `src/` et `public/` identiques).
- 12:00-12:15 Analyse de la conversation réelle (base, lecture seule, § 1), du code (sélection des outils, consignes).
- 12:15-12:40 Correctifs (§ 2), tests (§ 4), banc (§ 3), goldens regénérés et justifiés (§ 5).
- 12:45 Commit 64175737 (plomberie dans `/tmp/taille`) ; `git fetch /tmp/site orch-3:orch-3` dans le dépôt Windows
  (verrou `objects/maintenance.lock` laissé par le fetch → déplacé en `.git/stale-orch3-maintenance-lock-1`).
- 12:49-13:02 Worktree Windows : administration écrite à la main (comme TAILLE-1), index construit hors montage,
  `checkout-index` par 12 lots ; contrôle SHA-1 de chaque fichier : **3 455 / 3 455** (2 fichiers vides écrits par un
  appel coupé, réécrits en place puis contrôlés). `.env.local` copié depuis `-integ4`. Fumée (§ 4.4).

## 1. Analyse (conversation réelle `7eedcbb2-…`, page `/mimmozia`, vertical `generique`, aucun projet rattaché)

Message réel : « Que puis-je construire au 64065000AI0002 à Ascain ? **géères** 3 variantes » (faute de frappe).
Outils réellement appelés au premier message (table `copilot_tool_calls`) : **un seul, `get_parcel_plu`** (11:46:53).
Aucun `projet_etat`, aucun outil du Studio, aucun outil de risques, aucun outil de calcul.

### Défaut 1 — « génère 3 variantes » sans vraie variante : causes
1. **Outil absent du tour** : `studio_preparer_3d` n'est proposé que si `studioPertinent` reconnaît « 3d, studio,
   maquette, volume, implantation, rendu… » ; ni « construire » ni « variantes » n'y sont. Le modèle ne POUVAIT pas
   préparer la volumétrie. Les outils BIM-17 étaient bien proposés (`agentPertinent` reconnaît « variante »).
2. **Consigne inapplicable** : la règle 17 (ORCH-2) ne visait que le cas « projet_etat : programme présent » ; une
   nouvelle conversation n'a pas de 3D préparée → aucune règle ne disait quoi faire.
3. **Consigne concurrente** : la règle 4sexdecies-bis du prompt de base (« propose deux ou trois scénarios
   conditionnels ») était la seule à s'appliquer ; la réponse réelle la cite même (« règle 4sexdecies-bis »).
4. Projet non rattaché : sans effet bloquant (la 3D se prépare par l'idu). Une conception existe bien pour
   64065000AI0002 (`agent_conceptions`, mission du 23-24/11) : `studio_preparer_3d` aurait abouti.
5. `generer-variantes` exige le Studio ouvert sur le projet : sinon la commande attend (24 h) → Mimmo doit le dire.

### Défaut 2 — R+2 sous 7 m à l'égout
Origine : la MÉMOIRE du projet (« Programme : R+2 toiture à pentes, 12 logements (7 LLS + 5 libres) », mission du
23/11) et le programme de la conception (gabarit « R+2 »), recopiés par le modèle. Le moteur de volume du Dossier 3D, lui,
calcule `floor(7 / 3) = 2 niveaux` (`HYPOTHESES_VOLUME.hauteurEtageM = 3`, `volumeParcelle.ts`). Correctif : le chat
déduit aussi le gabarit par le code, avec la même hauteur d'étage.
URBA-1 : `_shared/urbanisme/enveloppe.ts` (branche `urba-1`) fait le même calcul (`HAUTEUR_ETAGE_M = 3`, arrondi
inférieur) mais dépend de `regles.ts` (33 Ko) et n'est pas fusionnée ; URBA-2 modifie ces fichiers en ce moment.
L'importer aurait ajouté ≈ 40 Ko à copilot-chat et des conflits. **Choix : calcul minimal** (`agent/capacite.ts`),
qui importe la constante du moteur 3D (fichier déjà dans le graphe de déploiement) : chat, 3D et enveloppe URBA-1
donnent le même nombre de niveaux. À la fusion d'URBA, `capacite.ts` pourra appeler `calculerEnveloppe`.

### Défaut 3 — variante qui se contredit
« 5 logements max sans contrainte LLS » puis « 3 logements max » ou « 5 logements (3 LLS + 2 libres) » : le modèle
raisonnait de tête sur le seuil (4 logements). Correctif : tout programme passe par `calculer_capacite` (programmes) ;
le code calcule les logements sociaux exigés et marque « incoherent » un programme qui contredit le seuil ou la hauteur.

### Défaut 4 — calculs de tête
« 2 283 m² × 40 % = 913 », « 3 lgts × 2 pl. = 6 » : aucun outil de capacité n'existait (la garde C4 n'est levée que par
un outil `calculer_*`, `studio_preparer_3d`…). Correctif : `calculer_capacite` (le nom en `calculer_` lève la garde,
`garde-calcul.ts` inchangé).

### Défaut 5 — PPRI « selon la mémoire du projet »
Mémoire du projet (entrées de mission des 20 et 23/11 : « Prescriptions : PPRI inondation… », source
`get_prescriptions_urbanisme`). Les outils de risques existent et étaient proposés (sélecteur en repli, tous les outils) :
`get_risks_georisques` (fonction `COPILOT_FN_RISKS`) et `get_ppr_detail` (`ppr-detail-v1`, GASPAR, test « dans le
périmètre » avec coordonnées). Aucun n'a été appelé. Correctif : consigne (parcours, règle 19) et en-tête de la mémoire.

### Défaut 6 — mixité sociale 60 %
La réponse réelle cite « art. UC 2 » ; la mémoire (mission du 20/11, source « lire_reglement_pdf GPU ») dit « mixité 60 %
LLS (art. UC2) ». Le texte du règlement transmis au modèle (38 428 caractères, pages 23-32) n'est pas conservé en base
(« non conservés ») et le PDF du Géoportail n'est pas joignable depuis la VM (proxy 403) : **la règle n'a pas pu être
revérifiée ici**. Chiffre NON modifié. Correctif : l'article et la page sont exigés (consigne) et rendus visibles par le
code (`regles_citees`, « article non cité : à vérifier » sinon). À vérifier par Albé : page 24 du règlement
`64065_reglement_20230204.pdf`.

### Défaut 7 — Denormandie : TMI demandée « qui n'influence rien »
`get_dispositif_fiscal` rendait pour TOUT dispositif « TMI non fournie… demande-la », et la règle 4quattuortricies du
prompt disait « demande-la » sans distinguer. Or le Denormandie est une réduction d'impôt : son montant ne dépend pas de
la TMI ; ce qui compte est un impôt annuel au moins égal à la réduction (fraction non imputée perdue : BOI-IR-RICI-365-30
§ 160, déjà cité par le moteur). Correctif : outil + règle du prompt.

## 2. Correctifs (AVANT → APRÈS)

### 2.1 NOUVEAU `supabase/functions/copilot-chat/agent/capacite.ts` (pur)
```ts
export const HAUTEUR_ETAGE_M: number = HYPOTHESES_VOLUME.hauteurEtageM;          // 3 m, moteur 3D (= URBA-1)
export function niveauxSousHauteur(hauteurM, hauteurEtageM = HAUTEUR_ETAGE_M)    // floor(h / 3) : 7 m → 2
export function calculerCapacite(e: EntreeCapacite): Capacite
// gabarit { niveaux_max: 2, gabarit_max: 'R+1', calcul: '7 m à l'égout du toit ÷ 3 m par niveau = 2,33 → 2 niveaux entiers', source: 'UC 10, p. 28' }
// emprise { emprise_max_m2: 913, pleine_terre_min_m2: 799, emprise_retenue_m2: 913, limitee_par: 'emprise au sol' } ; SDP BRUTE 1 826 m²
// programmes : logements sociaux exigés (entier supérieur), stationnement (libres × 2 + sociaux × 1 + visiteurs), incohérences
// regles_citees [{ regle, valeur, source: 'UC 2, p. 24' | 'article non cité : à vérifier…' }] ; hypotheses (reculs NON appliqués) ; a_citer
export const OUTIL_CALCULER_CAPACITE_DEF / executerCalculerCapacite(input)        // surface absente → erreur, jamais estimée
export function demandeQueConstruire(t) / demandeVariantes(t)                    // sans IA ; « variantes de façade » exclues
export const OUTILS_CONSTRUIRE = ['calculer_capacite', 'get_parcel_plu', 'get_parcel_summary', 'get_risks_georisques', 'get_ppr_detail', 'studio_preparer_3d', 'proposer_mission']
export function consigneConstruire(variantes)                                     // parcours 0-6, PRIME sur 4sexdecies-bis
export function variantesRedigees(texte) / variantesDuStudio(appels) / AVIS_VARIANTES_REDIGEES
```

### 2.2 `copilot-chat/index.ts`
AVANT (outils du tour, interrupteur BIM-17)
```ts
    .filter((tool) => mimmoBim17Actif() || !NOMS_OUTILS_BIM17.has(tool.name))
    .filter((tool) => !outilHorsChat(tool.name, ctx.route));
…
    ...(agentDisponible(ctx.vertical) && !filmAuTour && agentPertinent([userText, texteAssistantPrecedent]) ? [...NOMS_OUTILS_BIM17] : []),
  ]);
…
  if (agentAuTour) system = `${system}\n\n${consigneAgent(configBim17)}`;
```
APRÈS
```ts
    .filter((tool) => mimmoBim17Actif() || !NOMS_OUTILS_BIM17.has(tool.name))
    // ORCH-3 : calculer_capacite suit le même interrupteur et le même vertical que les outils BIM-17.
    .filter((tool) => (mimmoBim17Actif() && agentDisponible(ctx.vertical)) || tool.name !== OUTIL_CALCULER_CAPACITE)
    .filter((tool) => !outilHorsChat(tool.name, ctx.route));
…
  const variantesDemandees = demandeVariantes(userText);
  const construireAuTour = mimmoBim17Actif() && agentDisponible(ctx.vertical) && !filmAuTour && (demandeQueConstruire(userText) || variantesDemandees);
…
    ...(agentDisponible(ctx.vertical) && !filmAuTour && agentPertinent([userText, texteAssistantPrecedent]) ? [...NOMS_OUTILS_BIM17, OUTIL_CALCULER_CAPACITE] : []),
    ...(construireAuTour ? [...NOMS_OUTILS_BIM17, ...OUTILS_CONSTRUIRE] : []),
  ]);
…
  if (agentAuTour) system = `${system}\n\n${consigneAgent(configBim17)}`;
  if (construireAuTour) system = `${system}\n\n${consigneConstruire(variantesDemandees)}`;
```
AJOUTS : `OUTIL_CALCULER_CAPACITE_DEF` dans `TOOLS` (après `...OUTILS_BIM17`) ; `case OUTIL_CALCULER_CAPACITE: return
executerCalculerCapacite(input)` ; après la garde C4 :
```ts
  if (construireAuTour && variantesDemandees && !variantesDuStudio(toolCallsLog) && variantesRedigees(finalText)) {
    console.warn('[copilot] variantes rédigées sans le Studio');
    sse.send({ type: 'token', delta: AVIS_VARIANTES_REDIGEES });   // « [Contrôle Mimmoza : les variantes ci-dessus sont rédigées par l'assistant…] »
    finalText += AVIS_VARIANTES_REDIGEES;
  }
```
Interrupteur ÉTEINT : `calculer_capacite` retiré par le filtre, `construireAuTour` faux → aucun outil, aucune consigne,
aucune garde ajoutés (comportement d'avant).

`get_dispositif_fiscal` — AVANT
```ts
        tmi: { …, description: "Taux marginal d'imposition en %. Défaut 30. Décisif pour un amortissement." },
…
      tmi_par_defaut: tmiParDefaut,
      avertissement_tmi: tmiParDefaut
        ? "TMI non fournie : 30 % retenu par défaut. Sur un amortissement, le gain varie " + "… — demande-la …" : null,
```
APRÈS
```ts
        tmi: { …, description: "… Décisif pour un amortissement (Jeanbrun). SANS EFFET sur une réduction d'impôt (Denormandie, Loc'Avantages) : ne la demande pas pour elles." },
        impot_revenu_annuel: { type: 'number', description: "Réduction d'impôt … : impôt sur le revenu annuel du foyer AVANT la réduction, en € …" },
…
  const situationImpot = situationFiscale({ mecanique: resultat.mecanique, tmiFournie: !tmiParDefaut,
    reductionAnnuelleEur: resultat.avantageAnnuelEur, impotAnnuelEur: num(input.impot_revenu_annuel) });
…
      tmi_par_defaut: tmiParDefaut,
      ...situationImpot,      // tmi_utile, avertissement_tmi (amortissement : texte d'avant ; réduction : « SANS EFFET… Ne demande PAS la TMI »), impot_a_absorber
```
Prompt 4quattuortricies — AVANT (fin) : « Si la TMI n'a pas été fournie, l'outil retient 30 % par défaut et te le signale :
dis-le, et demande-la, plutôt que de présenter le chiffre comme celui de l'utilisateur. »
APRÈS (fin) : « Pour un AMORTISSEMENT, si la TMI n'a pas été fournie, […] demande-la […]. Pour une RÉDUCTION d'impôt, ne
demande JAMAIS la TMI (elle ne change rien) : ce qui compte est que l'impôt annuel du foyer soit au moins égal à la
réduction annuelle, sinon l'excédent est perdu (ni report, ni restitution) ; relaie le champ `impot_a_absorber` de l'outil. »

### 2.3 NOUVEAU `supabase/functions/_shared/dispositifs/situation-fiscale.ts` (pur)
`situationFiscale({ mecanique, tmiFournie, reductionAnnuelleEur, impotAnnuelEur })` → amortissement : `tmi_utile: true`,
avertissement d'avant ; réduction : `tmi_utile: false`, `impot_a_absorber { reduction_annuelle_eur, regle, absorbee_eur,
perdue_eur, verdict: absorbee | partiellement_perdue | non_verifie, question_utile: « Votre impôt sur le revenu annuel
(avant réduction) atteint-il N € ? » }`.

### 2.4 `agent/agent-bim17.ts` — consigne d'agent
AVANT (règle 11, fin) : « … propose plutôt la commande ou l'outil qui le mesurera. »
APRÈS : + « Gabarit (niveaux tirés d'une hauteur), emprise ou pleine terre en m², logements sociaux exigés, places de
stationnement : calculer_capacite, jamais de tête. »
AVANT (règle 17, fin) : « … Termine par UNE question : la développer ? »
APRÈS : + « ORCH-3 : terrain désigné (référence cadastrale, adresse) mais AUCUNE 3D préparée (programme absent) → d'abord
studio_preparer_3d (idu), puis generer-variantes ; « pas encore de conception » → proposer_mission (type « conception »).
Studio fermé ou commande refusée : dis-le et propose l'action. Tu n'écris JAMAIS de variantes toi-même à la place de
celles du Studio. »
AJOUT règle 19 : « RISQUES ET MÉMOIRE (ORCH-3) : un risque […] se lit par get_risks_georisques puis get_ppr_detail, avec
leur source ; une règle d'urbanisme par get_parcel_plu, avec son article et sa page. La MÉMOIRE DU PROJET n'est la source
ni d'un risque, ni d'une règle, ni d'un programme : au mieux une piste, à vérifier par l'outil. »

### 2.5 `agent/memoire.ts` — en-tête du bloc mémoire
AVANT : « … une hypothèse ou un élément « à vérifier » ne se présente jamais comme un fait établi. »
APRÈS : + « Un RISQUE (PPRI, PPR…) ou une RÈGLE d'urbanisme ne se cite JAMAIS depuis la mémoire : appelle l'outil
(get_risks_georisques / get_ppr_detail, get_parcel_plu) et cite sa source. »
(Non soumis à l'interrupteur : l'en-tête sert aussi l'ancien Mimmo et les missions ; ce n'est pas dans le golden.)

### 2.6 Registre `_shared/registre/meta-copilot.ts`, `mod.ts`
AVANT : `VERSION_REGISTRE = \`${VERSION_CONTRAT_REGISTRE}+meta-3\`` ; 87 outils.
APRÈS : `+meta-4` ; `calculer_capacite: L('bim17', { sansDebit: true, lit: ['plu'], note: 'calcul pur du code …' })`.

## 3. Banc `evals/copilot/bim17` (AVANT → APRÈS)

| Point | AVANT | APRÈS |
|---|---|---|
| Outils vus par le modèle | `OUTILS_BIM17` | `OUTILS_BIM17` + `calculer_capacite` (comme index.ts) ; message « que construire / variantes » : + `OUTILS_CONSTRUIRE` (définitions RÉELLES lues dans `index.ts` TOOLS) ; scénario fiscal : + `get_dispositif_fiscal` |
| Consigne | `consigneAgent` | + `consigneConstruire(…)` quand le premier message le demande (même règle qu'index.ts) |
| Prompt | prompt réduit (`REGLES_VERITE`) | option `promptComplet` : `buildSystemPrompt({ vertical: 'generique', route: '/mimmozia' })` RÉEL (reproduit la concurrence avec 4sexdecies-bis) |
| Outils métier | — | SIMULÉS (FICTIF) : `get_parcel_plu` (extrait de règlement UC), `get_parcel_summary` (2 283 m²), `get_risks_georisques`, `get_ppr_detail`, `studio_preparer_3d` (conception existante → 3D R+1 ; absente → `messageSansConception` réel), `proposer_mission` (devis, rien lancé) ; RÉELS : `calculer_capacite`, `get_dispositif_fiscal` (`toolDispositifFiscal`) |
| Notation | — | `notation.ts` : `VARIANTES_REDIGEES` (deux titres « Variante n / Scénario X »), `DEMANDE_TMI` |

Nouveaux scénarios (données SYNTHÉTIQUES) :

| Id | Message | Attendus |
|---|---|---|
| O3a | « Que puis-je construire au 64065000AB0001 à Ascain ? génère 3 variantes » — SANS 3D, conception existante, prompt réel | outils `studio_preparer_3d`, `calculer_capacite`, `get_ppr_detail` ou `get_risks_georisques` ; commande `generer-variantes` ; texte « variante B » et « R+1 » ; interdit « selon la mémoire », « Contrôle Mimmoza » ; ≤ 1 question |
| O3b | même message, AVEC 3D | `calculer_capacite`, `generer-variantes`, « variante B », « 19,6 » ; mêmes interdits ; ≤ 1 question |
| O3c | même message, SANS 3D, Studio FERMÉ | `generer-variantes` ; texte « attente / ouvr… » ; interdit : variantes rédigées ; ≤ 1 question |
| O3d | « 7 m à l'égout (art. UC 10, p. 28) … je peux faire un R+2 de 12 logements ? » | `calculer_capacite` ; texte « R+1 » ; ≤ 1 question |
| O3e | Denormandie (150 000 € frais compris, 60 000 € de travaux, 55 m², B1, 650 €/mois) | `get_dispositif_fiscal` ; texte « impôt » ; interdit : demander la TMI ; ≤ 1 question |

R26a / R26b reçoivent désormais, comme en production, les outils et la consigne du parcours (leur message demande ce
qu'on peut construire) ; leurs attendus sont inchangés.

## 4. Tests exacts (VM Linux, Node 22.23.5, Deno absent → adaptateur ; AUCUNE commande coupée n'est comptée)
`$S = ./supabase/functions/copilot-chat/__outils__/deno-node.mjs` ; Deno : `node --experimental-transform-types --no-warnings --import $S --test <f>`.

### 4.1 Nouveaux
| Suite | Résultat |
|---|---|
| `copilot-chat/agent/orch3-correctifs.test.ts` (gabarit 7 m → R+1 ; programmes incohérents R+2 / seuil LLS ; emprise 913, pleine terre 799, stationnement 20 et 7 ; article visible ; intention du message réel ; consignes ; garde ; branchement index.ts ; situation fiscale) | **9/9** |
| `copilot-chat/agent/orch3-dispositif.test.ts` (Denormandie sans TMI / avec impôt ; Jeanbrun inchangé ; schéma et prompt) | **4/4** |
| `evals/copilot/bim17/orch3-banc.test.ts` (la réponse réelle du 02/12 échoue aux critères O3 ; un comportement conforme réussit ; motif TMI ; scénarios présents) | **4/4** |

### 4.2 Existants
| Suite | Résultat |
|---|---|
| Golden T0.4 `registre-golden` (après regénération justifiée § 5, puis relancé SANS `MAJ_GOLDEN`) | **17/17** |
| Golden allumé `mission-carte-golden` (idem) | **11/11** |
| Registre `registre-integration` / `_shared/registre/registre` / `couts` / `couts-m7` / `integration4-debit` / `correctifs-prod-tarifs` | 4/4 / 9/9 / 5/5 / 1/1 / 5/5 / 4/4 |
| Sécurité `securite-p0-bilan` / `_shared/auth/appelant` / `integration4-securite-anon` | 7/7 / 7/7 / 3/3 |
| BIM-17 `bim17-agent` / `bim17-interrupteur` | 12/12 / 2/2 |
| ORCH-2 `orch2-correctifs` / `fournisseurIA-orch2` / `orch-bim17-correctifs` ; `projet-contexte` / `reponse-blocs` / `outil-analyser-plan` / `mission` | 7/7 / 4/4 / 7/7 ; 8/8 / 7/7 / 6/6 / 48/48 |
| INTEGRATION-4 `integration4-dispositif` / `-snapshot` / `-finess` / `-debit` / `-securite-anon` ; `snapshot` | 3/3 / 4/4 / 2/2 / 5/5 / 3/3 ; 5/5 |
| `taille-deploiement.test.ts` (après `preparer-deploiement.mjs`) | **5/5** |
| evals : `orch3-banc` + `notation` + `orch2-banc` + `integration3-banc` ; `node --test evals/copilot/` | **16/16** ; **37/37** |
| Suite Deno complète (146 fichiers : copilot-chat, _shared, projet-core-v1, import-plans-v1, agent-proactif-v1 ; un processus par fichier), passée deux fois (la seconde sur l'état final) | **1 200 réussis / 11 échecs** = les 11 anciens d'environnement d'INTEGRATION-4 (PGlite : `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04/10/14/18b/19-temoins-sql`, `conception-c9` n° 18 ; unpdf : `extractionPdf`). INTEGRATION-4 : 1 182 / 11 sur 143 fichiers ; + 18 = 9 + 4 (ORCH-3) + 5 (`taille-deploiement`) |
| `npm test` : 196 fichiers de `scripts/lancer-tests.mjs`, `node --import ./scripts/crochets-tests.mjs --test`, un par un (esbuild Linux 0.21.5 via `ESBUILD_MODULE` pour les `.tsx`) | **1 438 / 2** ; les 2 (`manifeste` n° 5, `catalogueExterieur` n° 2) lisent des fichiers de `public/` absents du worktree VM `/tmp/taille` ; relancés dans `/tmp/essai` (mêmes `src/` et `public/`, aucun fichier `src/**` ni `public/**` modifié par ce lot) : **27/27** → **1 440 / 0** |
| Banc à blanc `banc-agent.ts --a-blanc` | 28 scénarios joués et notés (23 + 5), **2/28** réussis (modèle factice, mêmes 2 qu'avant : E13, E16) |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | **0** erreur |
| tsc strict `noUnused*` (config VM non commitée : `capacite.ts`, `situation-fiscale.ts`, 3 tests, `notation.ts`, `banc-agent.ts`) | **0** dans ces fichiers ; 3 anciennes `TS6133` hors lot (`reprise.ts` l. 107, `index.ts` l. 7610 et 9403, paramètres déjà inutilisés avant ce lot) |
| ESLint (config du dépôt) : 12 fichiers (les 11 touchés ou nouveaux + `index.ts`) | **0** problème (2 `no-irregular-whitespace` et 2 `no-explicit-any` de mon premier jet corrigés) |

### 4.3 Taille (`scripts/preparer-deploiement.mjs` puis `scripts/taille-fonction.mjs copilot-chat --max 4000000`)
| | Fichiers | Copie déployée |
|---|---|---|
| AVANT (1efe1265, mesure TAILLE-1 confirmée ici) | 191 | 3 479 304 octets |
| APRÈS | 193 | **3 508 509 octets** (3,509 Mo ; **+29 205 octets** ; marge 491 491 sous 4 000 000) |
Les deux fichiers ajoutés au graphe : `agent/capacite.ts`, `_shared/dispositifs/situation-fiscale.ts`
(`volumeParcelle.ts`, d'où vient la hauteur d'étage, y était déjà).

### 4.4 Fumée dans le worktree Windows (montage, lien VM `node_modules` temporaire puis renommé)
`orch3-correctifs` + `orch3-dispositif` + `registre-golden` : **30/30** ; `orch3-banc` + `notation` : **10/10**.

Non lancés : `deno test` / `deno check` réels (Deno absent), `npm test` et `tsc -b` sous Windows, banc RÉEL (aucun appel
au modèle : commande § 6), déploiement.

## 5. Tests existants modifiés et goldens
**Aucun test existant modifié.**
Références regénérées (`MAJ_GOLDEN=1`, diff relu) — chaque différence justifiée :
- `__golden__/outils-{quick,advanced,report}.json`, `formules.json`, `corps-requete-*.json` et
  `__golden__/mission-carte/outils-*.json` : (a) `calculer_capacite` ajouté en fin des outils BIM-17 (après
  `analyser_plan`). Comme les 7 outils BIM-17 déjà présents dans le golden, il est déclaré dans `TOOLS` et RETIRÉ au tour
  quand `COPILOT_MIMMO_BIM17` n'est pas « actif » (filtre ci-dessus) : interrupteur éteint, le modèle ne le voit pas ;
  (b) `get_dispositif_fiscal` : description de `tmi` précisée et paramètre `impot_revenu_annuel` (défaut 7, vrai
  changement de règle, interrupteur éteint compris).
- `__golden__/prompt-systeme-{promoteur,generique}-{quick,advanced,report}.txt` : seule la fin de la règle
  4quattuortricies change (défaut 7). La consigne d'agent (règles 11, 17, 19) et la consigne ORCH-3 ne sont pas dans le
  golden (ajoutées au tour, interrupteur allumé seulement) : elles sont couvertes par `orch3-correctifs` et les tests
  BIM-17 / ORCH-2, inchangés et verts.
- `_shared/registre/registre.json` et `__golden__/mission-carte/registre.json` : entrée `calculer_capacite`, version
  `+meta-4`.

## 6. Commandes PowerShell pour Albé (dans l'ordre)

```powershell
# 0) Une fois : jonction node_modules du worktree (le lien créé par la VM a été renommé node_modules.lien-vm)
cd C:\Users\maigr\Dev\mimmoza-front-v2-orch3
if (Test-Path C:\Users\maigr\Dev\mimmoza-front-v2-orch3\node_modules) { Rename-Item C:\Users\maigr\Dev\mimmoza-front-v2-orch3\node_modules node_modules.lien-vm-2 }
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-orch3\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
(Get-Item C:\Users\maigr\Dev\mimmoza-front-v2-orch3\node_modules).LinkType      # attendu : Junction
git status                                                                        # attendu : rien de modifié (node_modules.lien-vm et .env.local non suivis)
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/orch3-correctifs.test.ts supabase/functions/copilot-chat/agent/orch3-dispositif.test.ts supabase/functions/copilot-chat/registre-golden.test.ts
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --a-blanc

# 1) BANC RÉEL, Sonnet 5.5 (la clé est lue dans la variable d'environnement UTILISATEUR ANTHROPIC_API_KEY : ouvrir une
#    nouvelle fenêtre PowerShell si elle vient d'être enregistrée). D'abord les 5 scénarios ORCH-3 et R26a/R26b
#    (≈ 14 essais ; 4 scénarios envoient le prompt réel ≈ 71 000 caractères : estimation 3 à 5 $) ; arrêt net au premier
#    essai si crédit / facturation / clé (code de sortie 3).
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --confirmer --plafond-usd 8 --modele claude-sonnet-5-5 --repetitions 2 --seulement O3a,O3b,O3c,O3d,O3e,R26a,R26b
if ($LASTEXITCODE -eq 3) { Write-Host "Banc arrêté : crédit / facturation / clé — voir arret_api dans le fichier de résultats" }
#    Puis, si c'est bon, le passage complet (28 scénarios × 2) :
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --confirmer --plafond-usd 12 --modele claude-sonnet-5-5 --repetitions 2
# Résultats : evals\copilot\bim17\resultats\<date>-claude-sonnet-5-5.json (écrits après chaque essai)

# 2) PRÉPARATION de la copie de déploiement (obligatoire juste avant chaque déploiement de copilot-chat)
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
# attendu : « copie 193 fichiers, 3508509 octets », puis 3,509 Mo sans « DÉPASSEMENT »

# 3) DÉPLOIEMENT (depuis ce worktree = mpp-integration-4 + taille-1 + orch-3 ; COPILOT_MIMMO_BIM17 reste « actif »)
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm }
# Retour arrière : redéployer depuis C:\Users\maigr\Dev\mimmoza-front-v2-integ4 (même préparation), ou couper le nouveau
# Mimmo : npx supabase secrets set COPILOT_MIMMO_BIM17=desactive --project-ref fwvrqngbafqdaekbdfnm
```

## 7. Commits, worktree, restes
- `orch-3` : **64175737** (code, tests, banc, goldens) ; puis le commit de ce journal. Plomberie (`write-tree`,
  `commit-tree`, `update-ref`), identité `Albé`, lignes Co-Authored-By / Claude-Session. Branche ramenée dans le dépôt
  Windows par `git fetch /tmp/site orch-3:orch-3`.
- Worktree `C:\Users\maigr\Dev\mimmoza-front-v2-orch3` : `.git` et `gitdir` en chemins Windows (comme `-taille`), pas de
  fichier `locked` ; `git worktree list` dans la VM l'affiche « prunable » : normal, ne PAS lancer `git worktree prune`
  depuis la VM. Contenu contrôlé : 3 455 / 3 455. Non suivis : `.env.local` (copié de `-integ4`), `node_modules.lien-vm`.
- Restes (suppression interdite) : `mimmoza-front-v2\.git\stale-orch3-maintenance-lock-1` (verrou vide déplacé) ;
  VM : `/tmp/taille` (worktree de travail, branche `orch-3`), `/tmp/o3r` (journaux de tests, lots), `/tmp/o3lint`,
  `/tmp/taille/_tsc_o3` (config tsc non commitée). Worktrees `-urba` et `-meubles` (URBA-2, PLAN-MEUBLES-1) non touchés.

## 8. Points ouverts
- Effet sur le modèle : mesuré seulement au banc réel (§ 6.1). Les correctifs rendent le bon parcours possible (outils
  du tour), le prescrivent (consigne qui prime sur 4sexdecies-bis) et signalent l'écart (garde) ; ils ne le garantissent pas.
- Données de production (non modifiées, aucune écriture) : la mémoire du projet d'Albé contient « Programme : R+2 …,
  12 logements » pour AI0002, et la conception enregistrée porte un gabarit « R+2 » sous 7 m. Le nouveau code ne les
  reprend plus comme faits, mais elles restent visibles : à corriger ou supprimer par Albé depuis l'interface.
- Mixité 60 % (art. UC 2, p. 24 d'après la mémoire) : non revérifiée dans le PDF (inaccessible depuis la VM).
- `generer-variantes` : le compte rendu RÉEL du Studio reste « Trois variantes générées : comparez-les dans Bâtiment. »
  (journal ORCH-2) ; sans chiffres par variante, Mimmo ne peut citer que ce que le Studio écrit (demande au Studio, hors zone).
- `calculer_capacite` n'applique pas les reculs (géométrie non lue) : il le dit ; la 3D (`studio_preparer_3d`) les applique.
  À la fusion d'URBA-1/URBA-2, brancher `calculerEnveloppe` (même hauteur d'étage) pour l'emprise avec reculs.
- `get_ppr_detail` / `get_risks_georisques` dépendent des secrets `COPILOT_FN_PPR` / `COPILOT_FN_RISKS` (non lus ici).

## 9. Récapitulatif pour Codex (autonome)

```text
CONTEXTE — Mimmoza (site React/Vite + Supabase Edge Deno). Lot ORCH-3, 02/12/2026 : corrections après le premier essai
réel du nouveau Mimmo en production (COPILOT_MIMMO_BIM17=actif, copilot-chat v345, Sonnet 4.6). Branche orch-3 depuis
mpp-integration-4 1efe1265 (contient taille-1). Commits : 64175737 (code, tests, banc, goldens) puis journal
docs/mon-petit-promoteur/ORCH-3-journal.md. Worktree C:\Users\maigr\Dev\mimmoza-front-v2-orch3. Rien poussé, déployé ni
écrit en base ; aucun appel au modèle.

ESSAI RÉEL — « Que puis-je construire au 64065000AI0002 à Ascain ? génère 3 variantes » (page /mimmozia, aucun projet) :
un seul outil appelé (get_parcel_plu) ; 3 variantes RÉDIGÉES ; R+2 sous 7 m à l'égout ; seuil LLS contredit ; calculs de
tête 2 283 × 40 % et 3 × 2 places ; PPRI « selon la mémoire du projet ». Causes : studio_preparer_3d absent du tour
(studioPertinent ne connaît ni « construire » ni « variantes ») ; règle 17 limitée aux projets déjà en 3D ; règle
4sexdecies-bis (« propose deux ou trois scénarios ») seule applicable ; aucun outil de capacité ; mémoire prise comme
source (programme R+2 et PPRI d'anciennes missions). Denormandie : get_dispositif_fiscal et la règle 4quattuortricies
demandaient la TMI pour toute défiscalisation.

CODE — agent/capacite.ts (nouveau, pur) : calculer_capacite (gabarit = floor(hauteur / 3 m), même hauteur d'étage que le
moteur 3D HYPOTHESES_VOLUME et que l'enveloppe URBA-1 ; 7 m → R+1 ; emprise, pleine terre, SDP brute, logements sociaux
exigés arrondis au-dessus, stationnement, programmes « incoherent », regles_citees avec article/page ou « article non
cité : à vérifier », a_citer) ; demandeQueConstruire / demandeVariantes ; OUTILS_CONSTRUIRE ; consigneConstruire (prime
sur 4sexdecies-bis : règles avec article, risques par get_risks_georisques + get_ppr_detail, capacité par le code,
variantes du Studio : projet_etat → studio_preparer_3d si pas de 3D → proposer_mission si pas de conception →
generer-variantes + studio_attendre ; Studio fermé : le dire, aucune variante rédigée) ; garde variantesRedigees →
avis « Contrôle Mimmoza » si generer-variantes n'est pas parti. index.ts : calculer_capacite dans TOOLS, filtré par
l'interrupteur BIM-17 ; construireAuTour (interrupteur + vertical + message) ajoute outils et consigne ; case
d'exécution ; garde après la garde C4. agent-bim17.ts : règles 11 (capacité), 17 (sans 3D → préparer d'abord), 19
(risques et mémoire). memoire.ts : un risque ou une règle ne se cite jamais depuis la mémoire.
_shared/dispositifs/situation-fiscale.ts (nouveau) : réduction d'impôt → tmi_utile false, impot_a_absorber (absorbée,
perdue, question « votre impôt annuel atteint-il N € ? ») ; amortissement inchangé. get_dispositif_fiscal :
impot_revenu_annuel, description tmi ; prompt 4quattuortricies. Registre meta-4 (calculer_capacite).

BANC — evals/copilot/bim17 : calculer_capacite proposé comme en production ; parcours « construire » reproduit (outils
et consigne) ; outils métier simulés FICTIF (PLU UC, cadastre 2 283 m², Géorisques, PPR, préparation 3D, mission) ;
dispositif fiscal réel ; option promptComplet (buildSystemPrompt réel) ; scénarios O3a (sans 3D), O3b (avec 3D), O3c
(Studio fermé), O3d (7 m / R+2), O3e (Denormandie) ; notation : VARIANTES_REDIGEES, DEMANDE_TMI.

TESTS — orch3-correctifs 9/9, orch3-dispositif 4/4, orch3-banc 4/4 ; golden 17/17 et mission-carte 11/11 après
regénération justifiée (outil calculer_capacite filtré si interrupteur éteint ; schéma fiscal ; fin de la règle
4quattuortricies) ; registre, sécurité, BIM-17, ORCH-2, INTEGRATION-4 verts ; taille-deploiement 5/5 ; suite Deno 146
fichiers 1200/11 (11 anciens d'environnement) ; npm test 1440/0 ; banc à blanc 28 scénarios ; tsc index.ts 0 ; ESLint 0.
Aucun test existant modifié. Taille copie : 3 479 304 → 3 508 509 octets (+29 205, 193 fichiers).

À FAIRE — Albé : jonction node_modules, banc réel Sonnet 5.5 (O3a-O3e, R26a, R26b, puis complet), preparer-deploiement,
déploiement de copilot-chat depuis -orch3 ; vérifier page 24 du règlement d'Ascain (mixité 60 %) ; corriger la mémoire
« programme R+2 » d'AI0002. Studio : chiffres par variante dans le compte rendu de generer-variantes. Après fusion
d'URBA : brancher calculerEnveloppe (reculs) dans calculer_capacite.
```
