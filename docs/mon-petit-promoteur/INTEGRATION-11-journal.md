# INTEGRATION-11 — journal (07/12/2026)

Intègre dans une branche **`mpp-integration-11`** de chaque dépôt tout ce qui attendait une mise en production, avec les
décisions d'Albé du 07/12 :
- **Site** `mpp-integration-11` = `mpp-integration-10` (3fd5e33f) + `mpp-integration-9b` (6844a576 = main 3011492e +
  `chat-qualite-1` + `couverture-1`) + `risques-4` (43d1a0f3, fonctions déjà en production depuis le 07/12), puis les
  points 1a, 1b (D2), D7 et la liste d'illustrations de couverture.
- **Studio** `mpp-integration-11` = **0c07d7f** = `mpp-integration-10` (3df9e9c) + le point 1c (D5), par plomberie git.

Rien n'a été poussé, déployé, migré ; aucun secret posé ; aucun appel réel ; aucune dépense. `main` et toutes les
branches existantes des deux dépôts sont inchangés. Migration c2 **non appliquée** ; `CHAINE_RENDUS_OPTIONS_ACTIVES = false`
(D1 / D3 : « après essai, avec l'accord d'Albé », plan n° 11 étape 8). Journaux lus : INTEGRATION-10 et plan n° 10,
CHAT-QUALITE-1, COUVERTURE-1, RISQUES-4 (extraits). Aucun fichier « plan 9b » n'existe dans le dépôt : la mise en
production de 9b était décrite dans les journaux CHAT-QUALITE-1 (déploiement de `copilot-chat`) et COUVERTURE-1 (site
seul) ; le plan n° 11 remplace ces consignes et le plan n° 10.

## 1. Site — commits de `mpp-integration-11` (au-dessus de 3fd5e33f)

| Commit | Contenu |
|---|---|
| 08b21a3c | fusion `mpp-integration-9b` — **aucun conflit** |
| 8c67a8fb | fusion `risques-4` — **aucun conflit** (`risques-4` n'est pas dans 9b ; `chat-qualite-1` n'en contient que le relais côté chat) |
| 21593ca7 | 1a — habillage par défaut toujours actif, interrupteur retiré, tests réécrits |
| d54f64ec | 1b / D2 — catalogue à 176 commandes, assertions 175 → 176, goldens régénérés une fois |
| 9cb9c5c6 | D7 — quantité estimée de la DPGF modifiable |
| 30ea4ba0 | liste « Illustration de couverture » du dossier banque |
| (ce commit) | ce journal et `PLAN-MISE-EN-PRODUCTION-11.md` |

Les deux fusions sont passées sans conflit : aucune résolution, donc aucun test de résolution à écrire.
`main` (3011492e) est un ancêtre de la branche (via 9b) : la fusion dans `main` n'apportera que ce qui est listé ici.

Fonctions Edge touchées par la branche par rapport à `main` (graphe d'imports parcouru comme la CLI, script
`scripts/taille-fonction.mjs`) : **`copilot-chat`** (index.ts, agent/studio.ts, agent/studio-films.ts,
agent/financement-bancaire.ts, agent/segments-texte.ts, `_shared/conversation/formulations-bancaires.ts`,
`_shared/finance/bilan/programme.ts`, catalogue JSON) et les six fonctions de risques (risk-study-v1, ppr-detail-v1,
risques-v1, marchand-risques-v1, risks-refresh-v1, banque-risques-v1). Pour ces six-là, `git diff risques-4 HEAD` sur
leurs dossiers et `_shared/georisques` est **vide** : le code déjà déployé le 07/12 depuis 43d1a0f3 est exactement celui
de la branche → **aucun redéploiement**. Aucune migration nouvelle hors la migration c2 (préparée, non appliquée).

## 2. Point 1a — « habillage non choisi = Mimmo choisit par défaut, jamais bloquant » (interrupteur retiré)

`supabase/functions/copilot-chat/agent/studio.ts` — AVANT
```ts
/** INTEGRATION-9 : interrupteur COPILOT_HABILLAGE_PAR_DEFAUT=actif (thème non choisi = « Mimmo choisit », devis jamais bloqué). */
export function habillageParDefautActif(lire: (k: string) => string | undefined): boolean {
  return lire('COPILOT_HABILLAGE_PAR_DEFAUT') === 'actif';
}
…
      habillageDevis = habillageDesTraces(traces);
      if (env.habillageParDefaut) {
        const d = habillageAvecDefauts(habillageDevis, new Date(maintenant).toISOString());
        habillageDevis = d.habillage;
        habillageParDefautDevis = d.parDefaut;
      } else {
        const g = gardeHabillage(habillageDevis, type);
        if (g) return { ...g, source: SOURCE_STUDIO };
      }
…
      if (tracesHab) fiche = ficheAvecHabillage(fiche, env.habillageParDefaut ? habillageAvecDefauts(habillageDesTraces(tracesHab), …).habillage : habillageDesTraces(tracesHab));
```
APRÈS
```ts
// (fonction habillageParDefautActif et champ EnvStudio.habillageParDefaut supprimés ; gardeHabillage n'est plus importé)
      const d = habillageAvecDefauts(habillageDesTraces(traces), new Date(maintenant).toISOString());
      habillageDevis = d.habillage;
      habillageParDefautDevis = d.parDefaut;
…
      if (tracesHab) fiche = ficheAvecHabillage(fiche, habillageAvecDefauts(habillageDesTraces(tracesHab), new Date(maintenant).toISOString()).habillage);
```
`agent/studio-films.ts` : champ `EnvFilms.habillageParDefaut` supprimé ; la carte de scénario dit toujours « chaque thème
non choisi sera pris par Mimmo par défaut au lancement, modifiable dans le Studio » (la phrase « le film ne se lance qu'une
fois chaque thème choisi… » a disparu). `index.ts` : import `habillageParDefautActif` et les deux lignes
`...(… habillageParDefaut …)` supprimés. Aucune lecture de `COPILOT_HABILLAGE_PAR_DEFAUT` ne reste dans le code
(`gardeHabillage` reste dans `src/lib/studio/habillageProjet.ts`, utilisé par ses propres tests).

Tests (changement d'exigence autorisé par Albé) :
- `agent/vis57-habillage.test.ts` : les 2 tests « GARDE » (AUCUN devis tant qu'un thème manque) sont **réécrits** en
  « RÈGLE PAR DÉFAUT » : (1) clic « Valider et lancer le film » sans habillage → film lancé (`ok`, 1 travail), aucune carte
  bloquante, jamais « AUCUN DEVIS », les 3 thèmes `delegue` dans la fiche, aucun aménagement transmis ; (2) un seul thème
  manquant → lancé, choix gardés (`matieres` choisi, `deco` délégué), le manquant (`exterieur`) délégué. Les 7 autres
  tests du fichier sont inchangés. **9/9**.
- `agent/integration9-habillage-defaut.test.ts` : base sans paramètre (plus d'interrupteur) ; les 3 tests « ALLUMÉ »
  gardent toutes leurs assertions (renommés « RÈGLE ») ; « INTERRUPTEUR » → « INTERRUPTEUR RETIRÉ » (aucune mention de
  `COPILOT_HABILLAGE_PAR_DEFAUT` ni de `habillageParDefaut` dans index.ts / studio.ts / studio-films.ts, export absent) ;
  « ÉTEINT » → « PLUS DE GARDE BLOQUANTE » (sans aucun réglage : `ok`, 1 travail, pas de carte, pas d'« AUCUN DEVIS ») ;
  « CARTE DE SCÉNARIO » : toujours « pris par Mimmo par défaut », l'ancienne phrase absente du message ET du code ;
  « CÂBLAGE » : `gardeHabillage(` n'est plus appelé, `habillageAvecDefauts(` l'est 2 fois (devis + fiche). **7/7**.

## 3. Point 1b — D2 : catalogue à 176 commandes

Copie faite par le script du Studio (`node scripts/synchroniser-copies-site.mjs <site>` depuis une extraction du Studio
**0c07d7f** avec HEAD = 0c07d7f, objets empruntés au dépôt) : 1 fichier écrit,
`src/spaces/promoteur/shared/echangeStudio/catalogueCommandesStudio.json` (175 → 176, empreinte `fnv1a32:656714b7` →
`fnv1a32:2bde0238`, commande `montrer-plan-visite`, nature « lecture », `chat: false`) et
`docs/copies-studio/EMPREINTES.json` (commitStudio 8cf2e7e… → 0c07d7f…, sha256 a75d5c09… → 6379d1b2…, 228 725 → 229 905 o).
Puis `--verifier` → **0 écart** (41 fichiers suivis) ; `copiesStudio.test.ts` 3/3. La commande n'est PAS ajoutée au
catalogue du pont du chat.

Assertions 175 → 176 (seules modifiées) :
- `_shared/registre/registre.test.ts` n° 7 : intitulé « 176 commandes… » et `na.equal(r.taille, 176)`.
- `copilot-chat/registre-integration.test.ts` n° 2 : `index.TOOLS.length + 176`. Le n° 4 ne porte pas le nombre : c'est
  l'instantané `_shared/registre/registre.json`, régénéré avec les goldens.

Goldens régénérés **une seule fois** (`MAJ_GOLDEN=1`, dans l'ordre registre-golden, registre-integration,
urbanisme-golden, mission-carte-golden), puis relancés sans `MAJ_GOLDEN` : 17/17, 4/4, 11/11, 11/11. Contrôle du diff
(annexe A, 372 lignes, sha256 du patch `1a051f33…f1098c`) :
- 12 fichiers d'outils / corps de requête (`__golden__/outils-*.json`, `corps-requete-*.json`, `urbanisme/outils-*.json`,
  `mission-carte/outils-*.json`) : **une occurrence chacun**, et le fichier régénéré est EXACTEMENT l'ancien où
  « 175 commandes » devient « 176 commandes » (vérifié par remplacement : identique octet pour octet) — c'est la phrase
  « CATALOGUE COMPLET des 175 commandes du Studio » vue par le modèle ;
- 3 instantanés du registre (`_shared/registre/registre.json`, `__golden__/urbanisme/registre.json`,
  `__golden__/mission-carte/registre.json`) : `nombre` + 1 (263 → 264 ; 264 → 265 pour les deux variantes allumées)
  et l'ajout de la même entrée `studio:montrer-plan-visite` (origine catalogue-studio, invisible du modèle, effet
  lecture, risque faible, confirmation jamais, 0 jeton) ; diff identique dans les trois.
Aucun autre écart. `VERSION_REGISTRE` (`1.0.0+meta-4`) n'est pas incrémentée : aucune métadonnée des outils du chat ne
change (le message du test n° 4 le suggère pour un changement de métadonnées ; à confirmer par Albé si souhaité).

## 4. Point 1c — D5 : `vis42PaquetPassages` (Studio, l. 106) — fait, mais le test NE PASSE PAS (arrêt expliqué)

`tests/worker/vis42PaquetPassages.test.ts` — AVANT (l. 106)
```ts
    expect(diff(geometrieDe(publiee), geometrieDe(studio), 'racine')).toBeNull();
```
APRÈS
```ts
    const baies = completerBaiesDuModele(m);
    expect(baies.ajoutees.length, 'le dessin a des façades nues : des fenêtres sont ajoutées au rendu').toBeGreaterThan(0);
    const relu = validerModele(baies.modele, { strict: true });
    expect(relu.ok).toBe(true);
    if (!relu.ok) return;
    const liRendu = liaisonsInterieur(relu.modele, pose.origine, pose.rotationDeg, pose.solM);
    const rendu = habillerFacades(construireModele(relu.modele, { origine: pose.origine, rotationDeg: pose.rotationDeg, altitudeM: pose.solM, ...(liRendu.liaisons ? { passagesVis41: liRendu.liaisons } : {}) }).noeud, relu.modele).noeud;
    expect(diff(geometrieDe(publiee), geometrieDe(rendu), 'racine')).toBeNull();
```
(+ imports `completerBaiesDuModele`, `habillerFacades`, commentaire et en-tête.) La racine publiée est comparée à la
racine du rendu construite avec la même règle que `poserModeleDansStudio` / la machine de rendu : dessin + fenêtres
ajoutées pour l'éclairement (6 sur la maison hexagonale) + kit de façade. **Cette comparaison passe** (mesuré).

**Mais le test va désormais plus loin et rencontre 3 assertions qui étaient MASQUÉES** par l'échec de la l. 106 (vitest
s'arrête au premier échec ; relevé avec une copie jetable en `expect.soft`, non commitée) :
1. l. 130, linteau : la sonde « dans l'épaisseur du mur » est prise à `centre − normale × 0,125` ; dans la géométrie
   actuelle (racine publiée ET racine brute du Studio), le mur du linteau est de l'AUTRE côté (`centre + normale × 0,05…0,20`
   → `modele-batiment/maison/c1/n0/l0`), et le passage est bien ouvert à 1,0 m à tous les décalages (mesuré) ;
2. l. 146 : le texte attendu « 2 passage(s) maison↔tourelle 1.84 × 2.10 m » ; le paquet dit « 1.00 × 2.10 m » (passages
   issus du plan intérieur VIS-41 : `largeurM: 1`) ;
3. l. 164 : la fixture `fixtures/vis42-paquet-passages.json` (lue par `unreal/tests/test_vis42_passages.py`) ne correspond
   plus (passages et escalier régénérables par `VIS42_ECRIRE=1`).
Ces trois points ne relèvent pas de la décision D5 (qui ne vise que la comparaison de la l. 106) : **non modifiés**,
conformément à la règle « hors ces cas, ne modifier aucun test ». Le fichier reste donc dans les échecs connus de
`tests/worker` (même nombre : 6), avec une cause différente. **À DÉCIDER (D5-bis)** : autoriser l'adaptation de la sonde
du linteau (côté du mur), de la largeur attendue (1,00 m, plan intérieur) et la régénération de la fixture (`VIS42_ECRIRE=1`,
puis relance de `test_vis42_passages.py`) — ou faire examiner d'abord si le côté du mur au droit du passage est voulu.

Studio — commit par plomberie dans le dépôt monté, index temporaire hors du montage
(`GIT_INDEX_FILE=/tmp/integ11/index-studio git read-tree 3df9e9c`, `hash-object -w` du fichier, `update-index --cacheinfo
100644,…`, `write-tree` = ffd1bb96…, `git diff --stat 3df9e9c <arbre>` = ce seul fichier (17 +, 2 −), `commit-tree -p
3df9e9c`, `update-ref refs/heads/mpp-integration-11 0c07d7f… 0000…` (création seulement)). Aucun checkout sur le montage.
`main` du Studio (8cf2e7e) est un ancêtre de 0c07d7f : l'avance rapide est possible. Paquet `importPlans` non touché.

## 5. D7 — DPGF : quantité « estimée » modifiable, « mesurée » verrouillée

`src/lib/bim/saisiesDpgf.ts` — AVANT
```ts
    // C2-BIM-CHIFFRAGE-3 : une quantité ESTIMÉE par le métré de la maquette (règle dite) ne se change pas ici non plus —
    // on la corrige dans le modèle, qui est rechiffré ; seule une quantité déjà saisie dans la DPGF reste modifiable.
    if (champ === 'quantite' && ligne.sourceQuantite === 'estime' && ligne.quantite !== null && saisies[ligne.id]?.quantite === undefined) {
      return { ok: false, erreur: `la quantité de la ligne ${nom} vient du métré de la maquette (estimée, règle dite) : elle ne se change pas ici — corrigez le modèle dans le Studio puis rechiffrez` };
    }
```
APRÈS
```ts
    // INTEGRATION-11 (D7, décision d'Albé du 07/12) : une quantité ESTIMÉE par le métré (règle dite) est modifiable ici,
    // datée comme toute saisie (C2-BIM-CHIFFRAGE-3 la verrouillait) ; seule la quantité MESURÉE reste verrouillée (ci-dessus).
```
`src/spaces/copilot/studio3d/bim/dpgfPresentation.ts` — AVANT : `quantite: saisissable && !quantiteDuModele(l, s)`
(mesurée OU estimée → pas de case). APRÈS : `quantite: saisissable && !quantiteVerrouillee(l, s)` avec
`quantiteVerrouillee` = source `mesure`, quantité connue, pas de saisie ; la règle de calcul reste affichée tant que la
quantité estimée n'est pas changée. Note de l'écran — AVANT « … avec leur source — seul le prix reste à saisir. » ;
APRÈS « … avec leur source — une quantité estimée se corrige ici (saisie datée), une quantité mesurée ne se change pas ;
le prix reste à saisir. » Le moteur `construireDpgf` acceptait déjà une quantité saisie sur une ligne estimée (il ne
refusait que la mesurée) : inchangé. Une saisie devient source « saisi », règle « quantité saisie par l'utilisateur le
AAAA-MM-JJ » ; vider la case rend la quantité estimée. Portée : les lignes saisissables de la DPGF (à renseigner ou
complétées) ; une ligne déjà CHIFFRÉE par le modèle se change toujours dans « Vos prix » (non demandé, à décider si besoin).

Tests : nouveau `src/lib/bim/integration11Dpgf.test.ts` (**4/4** ; sur le code d'avant : 3 échecs, mesuré) — saisie
acceptée, datée, appliquée, montant = quantité saisie × prix, CSV ; vider la case rend l'estimée ; refus motivés
inchangés (0, négatif, texte, trop grand), unité du métré fixe ; mesurée verrouillée (refus + pas de case) ; écran : case
pré-remplie « 37,5 » sur la ligne estimée, aucune sur la mesurée, note, pas de « conforme ». Deux assertions EXISTANTES
de C2-BIM-CHIFFRAGE-3 exprimaient l'ancienne exigence et sont alignées sur D7 (conséquence directe de la décision,
signalée ici) : `quantitatifChiffrage.test.ts` (« quantité estimée refusée » → acceptée) et
`tableauDpgfQuantitatif.test.ts` (`{ prix: true, quantite: false, … }` → `quantite: true` pour une ligne estimée).

## 6. Couverture du dossier banque — liste pour changer l'illustration

`src/spaces/copilot/rendu/export/couverture.ts` (ajouts purs) : `OPTIONS_ILLUSTRATION_COUVERTURE` (« Automatique (selon
le programme) » puis Immeuble de ville, Collectif à balcons, Petit collectif végétalisé, Résidence autour d'un jardin,
Maisons mitoyennes, Maisons individuelles), `lireChoixIllustration` (lecture sans confiance : toute valeur inconnue →
automatique), `illustrationDuChoix`, `noteIllustrationCouverture` (phrase d'effet : « Sans effet : le projet a un visuel,
la couverture du dossier banque le montre. » ; sinon l'illustration retenue, automatique ou « votre choix », avec la
mention « Illustration — ne représente pas le projet »). `choisirIllustration` et la règle du mot « résidence » : inchangées.

`exporterDossierProjet.ts` — AVANT
```ts
export async function exporterDossierProjet(nature, format, messages, complements = {}): Promise<DocumentExport> {
…
    let c = couvertureDossierBanque(donnees, edite, { adresse: complements.adresse });
```
APRÈS
```ts
export async function exporterDossierProjet(nature, format, messages, complements = {}, options: OptionsExportDossier = {}): Promise<DocumentExport> {
…
    let c = couvertureDossierBanque(donnees, edite, { adresse: complements.adresse, illustration: options.illustration ?? null });
```
`components/DocumentsProjet.tsx` : à côté des boutons « Dossier banque » PDF / Word, une liste
`aria-label="Illustration de couverture du dossier banque"` (composant exporté `ChoixIllustrationDossier`) suivie de la
phrase d'effet ; le choix est gardé dans le navigateur par conversation (`mimmoza.couverture.illustration.v1:<id>`) et
passé à l'export. Avec un vrai visuel, le choix ne sert que de repli si le visuel est illisible (même règle qu'avant).
Test `rendu/export/integration11Couverture.test.ts` **6/6** (liste, lecture sans confiance dont `__proto__` /
`constructor`, choix appliqué sans visuel avec la mention, automatique = règle actuelle (« Résidence… » → résidence
autour d'un jardin), sans effet avec un visuel et phrase à l'écran, rendu de la liste (7 options, valeur choisie), câblage
DocumentsProjet → export → couverture). `couverture.test.ts` 9/9, `brochure.test.ts` 10/10, `dossierBanque.test.ts` 8/8
inchangés et verts.

## 7. Tests (VM Linux, Node 22 ; une commande coupée n'est jamais comptée)

| Suite | Résultat |
|---|---|
| Serveur : **225 fichiers** `supabase/functions/**/*.test.ts`, un processus par fichier (2 en parallèle), sans `MAJ_GOLDEN` | **1 624 réussis, 16 échecs** = exactement les 16 d'environnement connus (PGlite : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; unpdf : extractionPdf ; pdf-lib : agent-action-envoyer-v1 ; interior-architect-v1/tests ×4). Aucun fichier coupé |
| Goldens après régénération unique, relancés SANS `MAJ_GOLDEN` | registre-golden 17/17, urbanisme-golden 11/11, mission-carte-golden 11/11, registre-integration 4/4, registre 9/9 ; `git status` propre |
| Ciblés | securite-p0-bilan **7/7** (inchangé), `_shared/urbanisme/rejeu` 4/4, vis57-habillage 9/9, integration9-habillage-defaut 7/7, risques4 7/7, chat-qualite-1 7/7, chat-qualite-1-risques 6/6 |
| Front : **235 fichiers** (`src/**/*.test.ts` hors vitest + middleware) | **1 660 réussis, 0 échec**, 7 `skip` préexistants. Lancés SEULS (trop lents en parallèle) : conceptionLogique 12/12 (95 s), chiffrageBilanChat 3/3 (90 s), rapportExport 10/10 (93 s), responseExport 9/9 (84 s) |
| tsc `copilot-chat` (`__outils__/tsc/tsconfig.index.json`) | **0 erreur** |
| tsc front ciblé (config temporaire étendant `tsconfig.app.json`, types `vite/client` + `node`, non commitée) : les 12 fichiers `src/` non-tests changés depuis integ10 + leurs imports (30 fichiers `src/`), puis les 4 fichiers de test touchés | **0 erreur** |
| Copie compacte `copilot-chat` (`preparer-deploiement.mjs` + `taille-fonction --max 4000000`) | 215 fichiers, **3 815 355 o (3,815 Mo)**, code 0 |
| Copies Studio → site (`--verifier` depuis le Studio 0c07d7f) | **0 écart** (41 fichiers suivis) |
| Studio 0c07d7f, extraction `git archive` dans `/tmp` (sans `textures/`, docs < 300 Ko), vitest 2.1.9 / vite 5.4.21 / jsdom 30.0.1 hors dépôt, `build:server` fait dans l'extraction | `tests/worker/` 47 fichiers : **396 / 402**, 6 échecs = briefFormes, interieursImage, privatifs, vis35PoseDessin, vis39TemoinFormeLibre, **vis42PaquetPassages** (désormais l. 130, § 4) — même liste qu'INTEGRATION-10 ; vis28EchecFilm 8/8 après `build:server` |
| pytest `cloud-render-worker/tests` (`-k "not Reel and not reel"`, pytest posé hors dépôt) | **210 réussis, 2 échecs** = les 2 connus (`'--spec' is not in list`) |
| Non exécutés | ESLint, `tsc -b` complet du site, `tsc -b` et `vitest run` complets du Studio, Python `unreal/tests`, SQL de la migration c2, essais dans un navigateur → plan n° 11, étape 0 |

## 8. Restes et décisions (reprises dans le plan n° 11)

- **D5-bis** (nouveau, § 4) : les 3 assertions de vis42 révélées par l'adaptation de la l. 106.
- D1 / D3 (migration c2, `CHAINE_RENDUS_OPTIONS_ACTIVES`) : après essai, avec l'accord d'Albé.
- D7 — portée : lignes déjà chiffrées par le modèle non concernées (« Vos prix »).
- D2 — `VERSION_REGISTRE` non incrémentée (§ 3).
- Décisions c2 restantes : D4, D6, D8, D9, vis35PoseDessin l. 206, transport du plan de visite Studio → site.

Ménage : clone `$HOME/work/front-integ11`, extraction `/tmp/integ11` (Studio, paquets de test, index temporaire) et notes
de travail supprimés à la fin, après contrôle des deux branches dans les dépôts Windows.

## Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza. INTÉGRATION 11 (07/12/2026) : rien de poussé, déployé, migré ni posé.
Production : site main = 3011492e (MEP 9), Studio main = 8cf2e7e ; fonctions de risques déjà déployées depuis risques-4 43d1a0f3.
SITE mpp-integration-11 = mpp-integration-10 3fd5e33f + mpp-integration-9b 6844a576 [08b21a3c] + risques-4 [8c67a8fb]
  (aucun conflit), puis :
  1a [21593ca7] habillage non choisi = « Mimmo choisit », toujours actif ; interrupteur COPILOT_HABILLAGE_PAR_DEFAUT
     retiré du code ; vis57 « GARDE » ×2 réécrits ; integration9-habillage-defaut 7/7.
  1b/D2 [d54f64ec] catalogue Studio 176 commandes (montrer-plan-visite, chat:false, hors pont du chat) ; 175→176 dans
     registre.test.ts n°7 et registre-integration n°2 ; goldens + registre.json régénérés UNE fois : seul écart
     « 175 → 176 commandes » (12 fichiers) et l'entrée studio:montrer-plan-visite (+1) dans 3 instantanés.
  D7 [9cb9c5c6] DPGF : quantité estimée modifiable (saisie datée ; vider = retour à l'estimée), mesurée verrouillée.
  Couverture [30ea4ba0] liste « Illustration de couverture » à côté de « Dossier banque » (Automatique + 6), sans
     effet si visuel réel (dit à l'écran) ; règle « résidence » inchangée.
STUDIO mpp-integration-11 = 0c07d7f = 3df9e9c + vis42 l.106 comparée à la racine du rendu (plomberie git).
  vis42 ÉCHOUE ENCORE : 3 assertions masquées (sonde linteau côté du mur, largeur 1,00 m au lieu de 1,84, fixture)
  → D5-bis, décision d'Albé.
TESTS — serveur 225 fichiers 1 624 OK + 16 env. connus ; goldens verts sans MAJ ; securite-p0-bilan 7/7 ; rejeu 4/4 ;
  front 235 fichiers 1 660 OK 0 échec ; tsc chat 0 ; tsc front ciblé 0 ; copilot-chat compact 3,815 Mo ;
  copies Studio→site 0 écart ; Studio worker 396/402 (6 connus) ; pytest worker 210 + 2 connus.
À FAIRE — docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-11.md (remplace 9b et 10) ; jamais db push ;
  migration c2 et options : après essai, avec accord d'Albé.
```

## Annexe A — diff EXACT des goldens et instantanés régénérés (commit d54f64ec)

```diff
diff --git a/supabase/functions/_shared/registre/registre.json b/supabase/functions/_shared/registre/registre.json
index 68b482d1..5322389b 100644
--- a/supabase/functions/_shared/registre/registre.json
+++ b/supabase/functions/_shared/registre/registre.json
@@ -1,7 +1,7 @@
 {
   "format": "mimmoza-registre-outils",
   "version": "1.0.0+meta-4",
-  "nombre": 263,
+  "nombre": 264,
   "outils": [
     {
       "id": "get_etude_parcelle",
@@ -10551,6 +10551,58 @@
       ],
       "schemaSortieDetaille": false
     },
+    {
+      "id": "studio:montrer-plan-visite",
+      "origine": "catalogue-studio",
+      "visibleDuModele": false,
+      "alias": [],
+      "famille": "studio/images-visite",
+      "executant": "studio-onglet",
+      "effet": "lecture",
+      "risque": "faible",
+      "risqueVariable": false,
+      "confirmation": "jamais",
+      "permissions": {
+        "portee": "projet",
+        "sessionRequise": true
+      },
+      "preconditions": [
+        "Studio ouvert sur le projet (sinon la commande attend son ouverture, 24 h au plus)",
+        "contrôle du Studio avant exécution (la raison du refus est rendue au chat)"
+      ],
+      "dependances": {
+        "lit": [],
+        "ecrit": []
+      },
+      "cout": {
+        "jetonsMimmoza": 0,
+        "eurFournisseur": "inconnu",
+        "gpu": "inconnu",
+        "source": "catalogue Studio : aucun jeton débité par le Studio (calcul local) : seul le message du chat est facturé"
+      },
+      "duree": {
+        "typiqueS": "inconnu",
+        "maxS": "inconnu",
+        "source": "catalogue : durée seulement en texte (cout.detail)"
+      },
+      "validationEntree": "bloquante",
+      "retry": {
+        "tentatives": 1,
+        "backoffMs": 0,
+        "surCodes": []
+      },
+      "journalisation": "complete",
+      "idempotence": {
+        "portee": "requete",
+        "dureeS": 120
+      },
+      "modes": [
+        "quick",
+        "advanced",
+        "report"
+      ],
+      "schemaSortieDetaille": false
+    },
     {
       "id": "studio:niveau-detail",
       "origine": "catalogue-studio",
diff --git a/supabase/functions/copilot-chat/__golden__/corps-requete-advanced.json b/supabase/functions/copilot-chat/__golden__/corps-requete-advanced.json
index cf82a651..00d2bd7b 100644
--- a/supabase/functions/copilot-chat/__golden__/corps-requete-advanced.json
+++ b/supabase/functions/copilot-chat/__golden__/corps-requete-advanced.json
@@ -3408,7 +3408,7 @@
     },
     {
       "name": "studio_catalogue",
-      "description": "CATALOGUE COMPLET des 175 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
+      "description": "CATALOGUE COMPLET des 176 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
       "input_schema": {
         "type": "object",
         "properties": {
diff --git a/supabase/functions/copilot-chat/__golden__/corps-requete-quick.json b/supabase/functions/copilot-chat/__golden__/corps-requete-quick.json
index 459c4408..0b04ccc8 100644
--- a/supabase/functions/copilot-chat/__golden__/corps-requete-quick.json
+++ b/supabase/functions/copilot-chat/__golden__/corps-requete-quick.json
@@ -3001,7 +3001,7 @@
     },
     {
       "name": "studio_catalogue",
-      "description": "CATALOGUE COMPLET des 175 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
+      "description": "CATALOGUE COMPLET des 176 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
       "input_schema": {
         "type": "object",
         "properties": {
diff --git a/supabase/functions/copilot-chat/__golden__/corps-requete-report.json b/supabase/functions/copilot-chat/__golden__/corps-requete-report.json
index 0d50f294..8c6d28ba 100644
--- a/supabase/functions/copilot-chat/__golden__/corps-requete-report.json
+++ b/supabase/functions/copilot-chat/__golden__/corps-requete-report.json
@@ -3408,7 +3408,7 @@
     },
     {
       "name": "studio_catalogue",
-      "description": "CATALOGUE COMPLET des 175 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
+      "description": "CATALOGUE COMPLET des 176 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
       "input_schema": {
         "type": "object",
         "properties": {
diff --git a/supabase/functions/copilot-chat/__golden__/mission-carte/outils-advanced.json b/supabase/functions/copilot-chat/__golden__/mission-carte/outils-advanced.json
index 0c40b3a9..88a27851 100644
--- a/supabase/functions/copilot-chat/__golden__/mission-carte/outils-advanced.json
+++ b/supabase/functions/copilot-chat/__golden__/mission-carte/outils-advanced.json
@@ -3389,7 +3389,7 @@
   },
   {
     "name": "studio_catalogue",
-    "description": "CATALOGUE COMPLET des 175 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
+    "description": "CATALOGUE COMPLET des 176 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
     "input_schema": {
       "type": "object",
       "properties": {
diff --git a/supabase/functions/copilot-chat/__golden__/mission-carte/outils-quick.json b/supabase/functions/copilot-chat/__golden__/mission-carte/outils-quick.json
index 11c7153f..923c8590 100644
--- a/supabase/functions/copilot-chat/__golden__/mission-carte/outils-quick.json
+++ b/supabase/functions/copilot-chat/__golden__/mission-carte/outils-quick.json
@@ -2982,7 +2982,7 @@
   },
   {
     "name": "studio_catalogue",
-    "description": "CATALOGUE COMPLET des 175 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
+    "description": "CATALOGUE COMPLET des 176 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
     "input_schema": {
       "type": "object",
       "properties": {
diff --git a/supabase/functions/copilot-chat/__golden__/mission-carte/outils-report.json b/supabase/functions/copilot-chat/__golden__/mission-carte/outils-report.json
index 0c40b3a9..88a27851 100644
--- a/supabase/functions/copilot-chat/__golden__/mission-carte/outils-report.json
+++ b/supabase/functions/copilot-chat/__golden__/mission-carte/outils-report.json
@@ -3389,7 +3389,7 @@
   },
   {
     "name": "studio_catalogue",
-    "description": "CATALOGUE COMPLET des 175 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
+    "description": "CATALOGUE COMPLET des 176 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
     "input_schema": {
       "type": "object",
       "properties": {
diff --git a/supabase/functions/copilot-chat/__golden__/mission-carte/registre.json b/supabase/functions/copilot-chat/__golden__/mission-carte/registre.json
index 61cbb907..ac79ab31 100644
--- a/supabase/functions/copilot-chat/__golden__/mission-carte/registre.json
+++ b/supabase/functions/copilot-chat/__golden__/mission-carte/registre.json
@@ -1,7 +1,7 @@
 {
   "format": "mimmoza-registre-outils",
   "version": "1.0.0+meta-4+mission_carte",
-  "nombre": 264,
+  "nombre": 265,
   "outils": [
     {
       "id": "get_etude_parcelle",
@@ -10599,6 +10599,58 @@
       ],
       "schemaSortieDetaille": false
     },
+    {
+      "id": "studio:montrer-plan-visite",
+      "origine": "catalogue-studio",
+      "visibleDuModele": false,
+      "alias": [],
+      "famille": "studio/images-visite",
+      "executant": "studio-onglet",
+      "effet": "lecture",
+      "risque": "faible",
+      "risqueVariable": false,
+      "confirmation": "jamais",
+      "permissions": {
+        "portee": "projet",
+        "sessionRequise": true
+      },
+      "preconditions": [
+        "Studio ouvert sur le projet (sinon la commande attend son ouverture, 24 h au plus)",
+        "contrôle du Studio avant exécution (la raison du refus est rendue au chat)"
+      ],
+      "dependances": {
+        "lit": [],
+        "ecrit": []
+      },
+      "cout": {
+        "jetonsMimmoza": 0,
+        "eurFournisseur": "inconnu",
+        "gpu": "inconnu",
+        "source": "catalogue Studio : aucun jeton débité par le Studio (calcul local) : seul le message du chat est facturé"
+      },
+      "duree": {
+        "typiqueS": "inconnu",
+        "maxS": "inconnu",
+        "source": "catalogue : durée seulement en texte (cout.detail)"
+      },
+      "validationEntree": "bloquante",
+      "retry": {
+        "tentatives": 1,
+        "backoffMs": 0,
+        "surCodes": []
+      },
+      "journalisation": "complete",
+      "idempotence": {
+        "portee": "requete",
+        "dureeS": 120
+      },
+      "modes": [
+        "quick",
+        "advanced",
+        "report"
+      ],
+      "schemaSortieDetaille": false
+    },
     {
       "id": "studio:niveau-detail",
       "origine": "catalogue-studio",
diff --git a/supabase/functions/copilot-chat/__golden__/outils-advanced.json b/supabase/functions/copilot-chat/__golden__/outils-advanced.json
index f8f02980..887f90e6 100644
--- a/supabase/functions/copilot-chat/__golden__/outils-advanced.json
+++ b/supabase/functions/copilot-chat/__golden__/outils-advanced.json
@@ -3389,7 +3389,7 @@
   },
   {
     "name": "studio_catalogue",
-    "description": "CATALOGUE COMPLET des 175 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
+    "description": "CATALOGUE COMPLET des 176 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
     "input_schema": {
       "type": "object",
       "properties": {
diff --git a/supabase/functions/copilot-chat/__golden__/outils-quick.json b/supabase/functions/copilot-chat/__golden__/outils-quick.json
index 11c7153f..923c8590 100644
--- a/supabase/functions/copilot-chat/__golden__/outils-quick.json
+++ b/supabase/functions/copilot-chat/__golden__/outils-quick.json
@@ -2982,7 +2982,7 @@
   },
   {
     "name": "studio_catalogue",
-    "description": "CATALOGUE COMPLET des 175 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
+    "description": "CATALOGUE COMPLET des 176 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
     "input_schema": {
       "type": "object",
       "properties": {
diff --git a/supabase/functions/copilot-chat/__golden__/outils-report.json b/supabase/functions/copilot-chat/__golden__/outils-report.json
index f8f02980..887f90e6 100644
--- a/supabase/functions/copilot-chat/__golden__/outils-report.json
+++ b/supabase/functions/copilot-chat/__golden__/outils-report.json
@@ -3389,7 +3389,7 @@
   },
   {
     "name": "studio_catalogue",
-    "description": "CATALOGUE COMPLET des 175 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
+    "description": "CATALOGUE COMPLET des 176 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
     "input_schema": {
       "type": "object",
       "properties": {
diff --git a/supabase/functions/copilot-chat/__golden__/urbanisme/outils-advanced.json b/supabase/functions/copilot-chat/__golden__/urbanisme/outils-advanced.json
index 86ceac83..bb7bb2fc 100644
--- a/supabase/functions/copilot-chat/__golden__/urbanisme/outils-advanced.json
+++ b/supabase/functions/copilot-chat/__golden__/urbanisme/outils-advanced.json
@@ -3389,7 +3389,7 @@
   },
   {
     "name": "studio_catalogue",
-    "description": "CATALOGUE COMPLET des 175 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
+    "description": "CATALOGUE COMPLET des 176 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
     "input_schema": {
       "type": "object",
       "properties": {
diff --git a/supabase/functions/copilot-chat/__golden__/urbanisme/outils-quick.json b/supabase/functions/copilot-chat/__golden__/urbanisme/outils-quick.json
index 11c7153f..923c8590 100644
--- a/supabase/functions/copilot-chat/__golden__/urbanisme/outils-quick.json
+++ b/supabase/functions/copilot-chat/__golden__/urbanisme/outils-quick.json
@@ -2982,7 +2982,7 @@
   },
   {
     "name": "studio_catalogue",
-    "description": "CATALOGUE COMPLET des 175 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
+    "description": "CATALOGUE COMPLET des 176 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
     "input_schema": {
       "type": "object",
       "properties": {
diff --git a/supabase/functions/copilot-chat/__golden__/urbanisme/outils-report.json b/supabase/functions/copilot-chat/__golden__/urbanisme/outils-report.json
index 86ceac83..bb7bb2fc 100644
--- a/supabase/functions/copilot-chat/__golden__/urbanisme/outils-report.json
+++ b/supabase/functions/copilot-chat/__golden__/urbanisme/outils-report.json
@@ -3389,7 +3389,7 @@
   },
   {
     "name": "studio_catalogue",
-    "description": "CATALOGUE COMPLET des 175 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
+    "description": "CATALOGUE COMPLET des 176 commandes du Studio 3D (tout ce que font ses boutons : bâtiment, terrain, aménagement, BIM, plans, rendus, film, vente). Cherche par `recherche` (mots-clés français) et/ou `domaine` ; `id` rend le schéma exact d’UNE commande (paramètres, coût, prérequis). Lecture seule, gratuit. À utiliser AVANT studio_commande quand l’identifiant ou un paramètre n’est pas certain.",
     "input_schema": {
       "type": "object",
       "properties": {
diff --git a/supabase/functions/copilot-chat/__golden__/urbanisme/registre.json b/supabase/functions/copilot-chat/__golden__/urbanisme/registre.json
index 7280eae3..d4ae440f 100644
--- a/supabase/functions/copilot-chat/__golden__/urbanisme/registre.json
+++ b/supabase/functions/copilot-chat/__golden__/urbanisme/registre.json
@@ -1,7 +1,7 @@
 {
   "format": "mimmoza-registre-outils",
   "version": "1.0.0+meta-4+synthese_urbanisme",
-  "nombre": 264,
+  "nombre": 265,
   "outils": [
     {
       "id": "get_etude_parcelle",
@@ -10616,6 +10616,58 @@
       ],
       "schemaSortieDetaille": false
     },
+    {
+      "id": "studio:montrer-plan-visite",
+      "origine": "catalogue-studio",
+      "visibleDuModele": false,
+      "alias": [],
+      "famille": "studio/images-visite",
+      "executant": "studio-onglet",
+      "effet": "lecture",
+      "risque": "faible",
+      "risqueVariable": false,
+      "confirmation": "jamais",
+      "permissions": {
+        "portee": "projet",
+        "sessionRequise": true
+      },
+      "preconditions": [
+        "Studio ouvert sur le projet (sinon la commande attend son ouverture, 24 h au plus)",
+        "contrôle du Studio avant exécution (la raison du refus est rendue au chat)"
+      ],
+      "dependances": {
+        "lit": [],
+        "ecrit": []
+      },
+      "cout": {
+        "jetonsMimmoza": 0,
+        "eurFournisseur": "inconnu",
+        "gpu": "inconnu",
+        "source": "catalogue Studio : aucun jeton débité par le Studio (calcul local) : seul le message du chat est facturé"
+      },
+      "duree": {
+        "typiqueS": "inconnu",
+        "maxS": "inconnu",
+        "source": "catalogue : durée seulement en texte (cout.detail)"
+      },
+      "validationEntree": "bloquante",
+      "retry": {
+        "tentatives": 1,
+        "backoffMs": 0,
+        "surCodes": []
+      },
+      "journalisation": "complete",
+      "idempotence": {
+        "portee": "requete",
+        "dureeS": 120
+      },
+      "modes": [
+        "quick",
+        "advanced",
+        "report"
+      ],
+      "schemaSortieDetaille": false
+    },
     {
       "id": "studio:niveau-detail",
       "origine": "catalogue-studio",
```
