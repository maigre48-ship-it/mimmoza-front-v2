# INTEGRATION-9 — journal (03/12/2026)

Branche site **`mpp-integration-9`**, partie de `images-4` (8b894301 = `mpp-integration-8` + verrou de vente des images),
puis fusions de `risques-3` (c96ee7f8), `chat-risques-1` (7893cc06, contient `lecture-reponses-1` 69d888c1) et
`ux-images-1` (41c90ece). Studio : `mpp-integration-8` = 8cf2e7e, inchangé (rien à fusionner côté Studio).
Travail dans la VM (clone `$HOME/work/front-integ9` de `$HOME/work/front`, branches lues par `git fetch` depuis
`C:\Users\maigr\Dev\mimmoza-front-v2`, `node_modules` = lien vers celui du dépôt Windows) ; branche renvoyée dans le
dépôt Windows par `git fetch` (aucun checkout sur le montage).

Rien n'a été poussé, déployé, migré ; aucun secret posé ; aucun appel réel ; aucune dépense. `main` et les branches
existantes ne sont pas modifiées. Journaux lus en entier : INTEGRATION-8, IMAGES-4, PLAN-MISE-EN-PRODUCTION-8 (sur
`images-4`), RISQUES-3 (sur `risques-3`), CHAT-RISQUES-1 et LECTURE-REPONSES-1 (sur `chat-risques-1`), UX-IMAGES-1 (sur
`ux-images-1`). Non lu : le document du Projet claude.ai DEFAUTS-UX-parcours-images-2026-12-02 (pas d'accès depuis cette
session ; son principe est cité par la consigne de mission et par UX-IMAGES-1).

## 1. Commits

| Commit | Contenu |
|---|---|
| d384b3bf | fusion `risques-3` — aucun conflit. Apporte aussi `main` a80acb32 (VIS-94 « Consigne pour l'IA » dans `FilmVisitePanel.tsx/.css`, `parcours.store.ts`), absent d'`images-4` |
| 3fd3f377 | fusion `chat-risques-1` — aucun conflit (seule branche à toucher `copilot-chat/` avant ce lot) ; apporte la migration `20261203141500_lecture_plan_navigateur_depot.sql` et son retour arrière (déjà rangé dans `migrations_rollback/`) |
| 36328fbf | fusion `ux-images-1` — aucun conflit textuel ; `FilmVisitePanel.tsx` fusionné automatiquement (contrôlé à la main, § 2) |
| 8ac52e01 | 2b : devis du chat, thème non choisi = « Mimmo choisit » derrière l'interrupteur `COPILOT_HABILLAGE_PAR_DEFAUT` (§ 4) |
| 28c2ccdb | 2a : bouton « Lancer » retiré du panneau de droite (§ 3) |
| 7b53130f | 2c : test `vis57HabillageProjet.test.ts` réécrit pour la nouvelle exigence (§ 5) |
| df50dc7e + commit suivant | ce journal, puis `PLAN-MISE-EN-PRODUCTION-9.md` (remplace le n° 8) |

**Ordre des fusions et raison.** `risques-3` d'abord : elle part de `main` (production) et apporte donc VIS-94 dans
`FilmVisitePanel.tsx` seule, sans mélange avec les gros changements d'interface ; ses fichiers (fonctions de risques)
sont disjoints de tout le reste. Puis `chat-risques-1` : seule à toucher `copilot-chat/`, disjointe du front de
`images-4` et `ux-images-1`. Enfin `ux-images-1`, la plus large côté front (et qui contient elle aussi `main`), pour
que la seule zone à risque (`FilmVisitePanel.tsx`, touché par IMAGES-2/4, VIS-94 et UX-IMAGES-1) soit fusionnée en
dernier sur une base déjà stable, juste avant les compléments 2a-2c qui la touchent.

## 2. Contrôle de la fusion de `FilmVisitePanel.tsx` (aucun conflit textuel)

Git a fusionné seul ; relu ligne à ligne les zones des trois intentions :
- IMAGES-4 : `venteOuverte` (lecture `commandeImage.vente()`), « Commander en 4K » seulement `venteOuverte &&
  peutCommanderImage(t)`, `onCommanderImage={indispo || !venteOuverte ? undefined : setCommandeSource}`, `CarteCommandeImage` — intacts ;
- VIS-94 : état `ambianceIA` gardé par conversation, consigne dans la charge du travail image (`charge.ambianceIA`),
  zone « Consigne pour l'IA » dans la feuille Image — intacts ;
- UX-IMAGES-1 : `habillageAvecDefauts` + `deleguerParDefaut` dans `lancerTravail`, fiche avec `habillageLance`,
  phrase « Mimmo choisit par défaut », défilement « frais » (`demandeDeDefilementFraiche`), lancement commandé par le
  chat (`commandeLanceType`), vues validées (`vuesInitiales`) — intacts.
Aucune résolution non triviale : pas de test de résolution dédié ; les tests qui lisent ce fichier sont tous verts
après fusion : `images4VenteFermee` 7/7, `vis28EcranParcours` 6/6, `vis85Revue` 7/7, `demandeRenduChat` 2/2,
`defilementPanneau` 5/5 (le seul rouge était `vis57HabillageProjet`, attendu et traité au § 5).
`supabase/config.toml` : modifié par `images-4` seulement (`commande-image-depot-v1`, `verify_jwt = false`) ; aucune
fusion à faire. `copilot-chat/index.ts` : modifié par `chat-risques-1` seulement avant ce lot.

## 3. Complément 2a — le panneau de droite ne lance plus

Principe validé par Albé : « un seul endroit pour lancer, dans le fil du chat ; le panneau de droite montre, il ne
commande pas » (UX-IMAGES-1 l'avait laissé faute de pouvoir toucher ce fichier). « Commander en 4K » (IMAGES-4) n'est
pas un lancement de rendu : gardé tel quel (verrou de vente compris).

`src/spaces/copilot/studio3d/FilmVisitePanel.tsx` — AVANT
```tsx
  const lancer = async () => {
    if (!feuille || lancement) return;
    const optionsImage: OptionsImage = ambianceChoisie ? image : (({ ambiance: _a, ...reste }) => reste)(image);
    if (feuille === 'film') majMemoireParcours(conversationId, { film: reglagesFilm(film) });
    if (feuille === 'visite360') majMemoireParcours(conversationId, { visite: reglagesVisite(visite) });
    const apercuFV = definitionFV === 'apercu' ? { qualite: 'apercu' as const } : {};
    await lancerTravail(feuille, feuille === 'film' ? { ...film, ...apercuFV } : feuille === 'image' ? optionsImage : { ...visite, ...apercuFV });
  };
…
    if (!terrain) { if (relanceDe) ouvrirFeuille(type); else setTerrainManquant(true); return; }
…
  const confirmerTerrain = (terrain: ConfirmedTerrain & { adresse: string | null }) => {
    retenirParcelle(conversationId, terrain);
    setTerrainManquant(!parcelleRetenue(conversationId));
  };
…
          <button type="button" className="mzia-rendu__lancer" disabled={lancement || terrainManquant} title={terrainManquant ? 'Confirmez d’abord l’emplacement du terrain (ci-dessus).' : undefined} onClick={() => void lancer()}>
            {lancement ? <><Loader2 size={16} className="mzia-rendu__tourne" /> Lancement…</> : terrainManquant ? 'Confirmez le terrain pour lancer' : 'Lancer'}
          </button>
```
APRÈS
```tsx
  // INTEGRATION-9 : lancement demandé dans la conversation alors que le terrain manquait — il part dès le terrain confirmé
  const [enAttenteTerrain, setEnAttenteTerrain] = useState<{ type: TypeTravail; options: unknown } | null>(null);
…   (fonction `lancer` supprimée : plus aucun appelant)
    if (!terrain) { if (relanceDe) ouvrirFeuille(type); else { setTerrainManquant(true); setEnAttenteTerrain({ type, options }); } return; }
    setEnAttenteTerrain(null);
…
  const confirmerTerrain = (terrain: ConfirmedTerrain & { adresse: string | null }) => {
    retenirParcelle(conversationId, terrain);
    setTerrainManquant(!parcelleRetenue(conversationId));
    // INTEGRATION-9 : le lancement demandé dans la conversation part maintenant (aucun second clic dans le panneau).
    if (enAttenteTerrain && parcelleRetenue(conversationId)) {
      const attente = enAttenteTerrain;
      setEnAttenteTerrain(null);
      void lancerTravail(attente.type, attente.options);
    }
  };
…
          {lancement
            ? <p className="mzia-rendu__estimation" role="status"><Loader2 size={14} className="mzia-rendu__tourne" /> Lancement…</p>
            : <p className="mzia-rendu__estimation" role="note">{phraseLancementDansLeChat(terrainManquant, enAttenteTerrain !== null)}</p>}
```
`src/spaces/copilot/studio3d/defilementPanneau.ts` — AJOUT (pur) `phraseLancementDansLeChat(terrainManquant, enAttente)` :
- « Pour lancer, cliquez « Lancer » à l’étape de votre parcours, dans la conversation, ou demandez-le à Mimmo. Ici, vous réglez et suivez le rendu. »
- terrain manquant : « Confirmez le terrain ci-dessus, puis lancez depuis l’étape de votre parcours, dans la conversation. »
- terrain manquant avec un lancement demandé : « Confirmez le terrain ci-dessus : le lancement demandé dans la conversation partira aussitôt. »

Pourquoi la mise en attente : sans elle, un « Lancer » du chat sur un projet sans terrain retenu ouvrait la
confirmation du terrain dans le panneau, et il fallait ensuite… le bouton du panneau. Désormais le clic du chat suffit :
le terrain confirmé, le même lancement part (mêmes options). Une relance d'un rendu en échec garde son comportement.
Gardés volontairement dans le panneau (à arbitrer par Albé, § 8) : « Relancer » d'un rendu en échec (VIS-28),
« Proposer des scénarios de film » (envoie un message dans le chat), la carte de scénario compacte du film (son bouton
« Valider et lancer le film » envoie le bloc de scénario dans le chat), la « Consigne pour l'IA » (réglage, pas commande).

Nouveau test `src/spaces/copilot/studio3d/integration9LancementChat.test.ts` (4) : plus de « Lancer » ni de `lancer()`
dans le panneau ; « Commander en 4K » toujours derrière le verrou ; mise en attente du terrain ; phrases sans nom
interne. Sur le fichier d'avant (36328fbf) : 2 échecs sur 4 (vérifié).

## 4. Complément 2b — devis du chat : thème non choisi = « Mimmo choisit »

**Arrêt partiel, expliqué.** Remplacer purement la garde par `habillageAvecDefauts` casse DEUX tests EXISTANTS de
`supabase/functions/copilot-chat/agent/vis57-habillage.test.ts` : « GARDE — clic « Valider et lancer le film » sans
habillage : AUCUN devis… » et « GARDE — un seul thème manquant suffit à bloquer ; il est nommé ». Ils décrivent
l'ancienne exigence, mais la règle de mission n'autorise la réécriture que de `vis57HabillageProjet.test.ts` (2c). Je
ne les ai donc PAS modifiés et n'ai pas « contourné » : la nouvelle règle est livrée derrière un interrupteur
**`COPILOT_HABILLAGE_PAR_DEFAUT=actif`** (même principe que `COPILOT_COMMANDE_IMAGES`, lu par `index.ts`, passé dans
`EnvStudio`), **éteint par défaut** : éteint, la garde VIS-57 est strictement celle d'avant (les 9 tests vis57 serveur
verts, inchangés). Allumé (plan n° 9, étape 9.2, après essai) : plus aucun blocage. Pour supprimer l'interrupteur, il
faudra qu'Albé autorise la réécriture de ces deux tests (même démarche qu'au § 5).
Effet côté utilisateur tant qu'il est éteint : la carte « Habiller le projet » s'affiche encore au premier devis
demandé par écrit, mais son bouton « Continuer : établir le devis » n'est plus grisé (UX-IMAGES-1) : il délègue les
thèmes restants à Mimmo puis redemande le devis (un clic de plus, jamais bloquant).

`supabase/functions/copilot-chat/agent/studio.ts` (~l. 2870) — AVANT
```ts
  let tracesDevis: unknown[] | null = null;
  if (!extension && env.depot.habillageTraces && env.conversationId) {
    const traces = await env.depot.habillageTraces(uid, env.conversationId);
    tracesDevis = traces;
    if (traces) {
      habillageDevis = habillageDesTraces(traces);
      const g = gardeHabillage(habillageDevis, type);
      if (g) return { ...g, source: SOURCE_STUDIO };
    }
  }
```
APRÈS
```ts
  let tracesDevis: unknown[] | null = null;
  // INTEGRATION-9 (UX-IMAGES-1) : interrupteur allumé → plus de blocage, les thèmes non choisis valent « Mimmo choisit ».
  let habillageParDefautDevis: ThemeHabillage[] = [];
  if (!extension && env.depot.habillageTraces && env.conversationId) {
    const traces = await env.depot.habillageTraces(uid, env.conversationId);
    tracesDevis = traces;
    if (traces) {
      habillageDevis = habillageDesTraces(traces);
      if (env.habillageParDefaut) {
        const d = habillageAvecDefauts(habillageDevis, new Date(maintenant).toISOString());
        habillageDevis = d.habillage;
        habillageParDefautDevis = d.parDefaut;
      } else {
        const g = gardeHabillage(habillageDevis, type);
        if (g) return { ...g, source: SOURCE_STUDIO };
      }
    }
  }
```
et, dans le même fichier :
- AJOUT `export function habillageParDefautActif(lire)` (`lire('COPILOT_HABILLAGE_PAR_DEFAUT') === 'actif'`) et champ
  facultatif `habillageParDefaut?: boolean` dans `EnvStudio` ;
- devis : AJOUT `...(habillageParDefautDevis.length ? { habillage_par_defaut: phraseHabillageParDefaut(habillageParDefautDevis) } : {})`
  (« Mimmo choisit par défaut : « Matières » et « Extérieurs ». Vous pouvez le modifier… ») et, à la fin du message du
  devis, seulement dans ce cas : « Habillage : les thèmes non choisis sont pris par Mimmo par défaut
  (devis.habillage_par_defaut) : dis-le en une ligne, en précisant que c’est modifiable dans « Habiller le projet ». » ;
- lancement confirmé (~l. 2565) — AVANT `if (tracesHab) fiche = ficheAvecHabillage(fiche, habillageDesTraces(tracesHab));`
  APRÈS `if (tracesHab) fiche = ficheAvecHabillage(fiche, env.habillageParDefaut ? habillageAvecDefauts(habillageDesTraces(tracesHab), new Date(maintenant).toISOString()).habillage : habillageDesTraces(tracesHab));`
  (la fiche du travail dit « Mimmo choisit » pour chaque thème non choisi, au lieu de « à choisir »).
`agent/studio-films.ts` : `EnvFilms.habillageParDefaut?` ; allumé, la phrase de la carte de scénarios devient « …chaque
thème non choisi sera pris par Mimmo par défaut au lancement, modifiable dans le Studio… » (AVANT, inchangé éteint :
« le film ne se lance qu’une fois chaque thème choisi dans le Studio ou délégué à Mimmo »).
`index.ts` : import `habillageParDefautActif` ; `envStudio` : `...(habillageParDefautActif((k) => Deno.env.get(k)) ? { habillageParDefaut: true } : {})` ;
outil `studio_proposer_film` : `...(e.habillageParDefaut ? { habillageParDefaut: true } : {})`.
Aucun texte fixe (prompt système, descriptions d'outils) changé : goldens verts SANS régénération (§ 6).

Nouveau test `supabase/functions/copilot-chat/agent/integration9-habillage-defaut.test.ts` (7) : interrupteur ;
allumé, film sans thème choisi lancé avec les 3 thèmes « délégué » dans la fiche ; thème choisi gardé ; devis d'image
`confirmation_requise` avec `habillage_par_defaut` et la phrase « modifiable » ; éteint, garde inchangée ; phrase de la
carte de scénarios ; câblage de `index.ts`. Sur l'ancien code : échec au chargement (export absent, vérifié).

## 5. Complément 2c — test réécrit pour la nouvelle exigence (changement d'exigence, pas un contournement)

Exigence d'Albé (document du Projet DEFAUTS-UX-parcours-images-2026-12-02, cité par la mission et par UX-IMAGES-1) :
« jamais de bouton grisé muet ; choix par défaut jamais bloquants ». Le test existant exigeait l'inverse (bouton grisé
tant que les 3 thèmes ne sont pas choisis). Seul CE test est réécrit ; aucun autre test existant n'est touché.

`src/lib/studio/vis57HabillageProjet.test.ts` — AVANT
```ts
test('lancement depuis l’Espace 3D : la fiche du travail porte l’habillage et l’aménagement ; bouton grisé tant que tout n’est pas choisi', () => {
  const panneau = readFileSync(path.join(RACINE, 'src/spaces/copilot/studio3d/FilmVisitePanel.tsx'), 'utf8');
  assert.match(panneau, /fiche: ficheAvecHabillage\(avecDessin\.travail\.fiche, habillage\)/);
  assert.match(panneau, /disabled=\{lancement \|\| terrainManquant \|\| !habillageComplet\(habillage\)\}/);
  const carte = readFileSync(path.join(RACINE, 'src/spaces/copilot/studio3d/CarteScenarioFilm.tsx'), 'utf8');
  assert.match(carte, /if \(!onSend \|\| envoi \|\| !etat\.ok \|\| !habille\) return;/);
  assert.match(carte, /<CarteHabillageProjet messageId=\{messageId\} type="film" integree \/>/);
});
```
APRÈS
```ts
// INTEGRATION-9 — exigence changée par Albé (DEFAUTS-UX-parcours-images-2026-12-02 : « jamais de bouton grisé muet ; choix
// par défaut jamais bloquants ») : un thème non choisi vaut « Mimmo choisit » ; l'habillage ne grise plus aucun lancement.
test('lancement depuis l’Espace 3D : la fiche du travail porte l’habillage (thème non choisi = « Mimmo choisit ») et l’aménagement ; jamais grisé pour l’habillage', () => {
  const panneau = readFileSync(path.join(RACINE, 'src/spaces/copilot/studio3d/FilmVisitePanel.tsx'), 'utf8');
  assert.match(panneau, /const \{ habillage: habillageLance, parDefaut \} = habillageAvecDefauts\(habillage, new Date\(\)\.toISOString\(\)\);/);
  assert.match(panneau, /if \(parDefaut\.length\) deleguerParDefaut\(parDefaut\);/);
  assert.match(panneau, /fiche: ficheAvecHabillage\(avecDessin\.travail\.fiche, habillageLance\)/);
  assert.doesNotMatch(panneau, /habillageComplet\(habillage\)/, 'l’habillage ne conditionne plus le lancement');
  const carte = readFileSync(path.join(RACINE, 'src/spaces/copilot/studio3d/CarteScenarioFilm.tsx'), 'utf8');
  assert.match(carte, /if \(!onSend \|\| envoi \|\| !etat\.ok\) return;\s+if \(manquants\.length\) deleguerParDefaut\(manquants\);/);
  assert.match(carte, /disabled=\{!onSend \|\| !etat\.ok \|\| envoi !== null\} onClick=\{lancer\}/);
  assert.doesNotMatch(carte, /Habillez le projet pour lancer/);
  assert.match(carte, /<CarteHabillageProjet messageId=\{messageId\} type="film" integree \/>/);
});
```
Résultat : 9/9. Le même fichier avec `FilmVisitePanel.tsx` et `CarteScenarioFilm.tsx` d'`images-4` : ce test échoue
(vérifié) — il garde donc sa valeur de garde-fou, pour la nouvelle règle.

## 6. Tests (VM Linux, Node 22 ; une commande coupée n'est jamais comptée)

| Suite | Résultat |
|---|---|
| Serveur : **222 fichiers** `supabase/functions/**/*.test.ts`, un processus par fichier (`deno-node.mjs`, 4 en parallèle) | **1 604 réussis, 16 échecs** = exactement les 16 d'environnement connus (PGlite : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; unpdf : extractionPdf ; pdf-lib : agent-action-envoyer-v1 ; interior-architect-v1/tests ×4). Aucun nouvel échec, aucun fichier coupé |
| Goldens SANS régénération (`MAJ_GOLDEN` absent ; aucun fichier modifié par la suite, `git status` propre) | registre-golden 17/17, urbanisme-golden 11/11, mission-carte-golden 11/11 |
| Ciblés | securite-p0-bilan 7/7, `_shared/urbanisme/rejeu` 4/4, vis57-habillage 9/9 (inchangé), vis46-films-chat 9/9, **integration9-habillage-defaut 7/7 (nouveau)**, chat-risques-1 10/10, lecture-reponses 7/7, images4-verrou-vente 9/9, georisques/lecture 4/4, argiles-risques3 6/6 |
| Front : **221 fichiers** (`src/**/*.test.ts` hors vitest + `middleware.test.ts`, `ESBUILD_MODULE`, 4 en parallèle) | **1 562 réussis, 0 échec**, 7 `skip` préexistants. 216 fichiers verts dans les lots ; 5 relancés SEULS : conceptionLogique 12/12 (62 s), chiffrageBilanChat 3/3 (61 s), rapportExport 10/10 (71 s) — coupés à 120 s en parallèle ; metreStudio 7/7 (0,6 s seul ; une fois bloqué en parallèle, test 7 BroadcastChannel) ; lecturePlanNavigateur 6/6 seul (test 4 « appareil trop lent » rouge une fois sous charge : test de chronométrage). Dont **integration9LancementChat 4/4 et vis57HabillageProjet 9/9** |
| tsc `copilot-chat` (`__outils__/tsc/tsconfig.index.json`) | **0 erreur** |
| tsc front ciblé (config temporaire étendant `tsconfig.app.json`, types `vite/client` + `node`, non commitée) : FilmVisitePanel, defilementPanneau, CarteScenarioFilm, CarteHabillageProjet, CarteCommandeImage, JarvisDraftPanel, CopilotChat, CartePlanReconnu, extraction + 3 tests | **0 erreur** |
| ESLint (fichiers touchés) | `studio.ts`, `index.ts`, `studio-films.ts`, `defilementPanneau.ts`, les 2 nouveaux tests : **0**. `FilmVisitePanel.tsx` : **7 erreurs, toutes préexistantes** (images-4 : 6 ; après fusion ux-images-1 : 8 — `_a` inutilisé l. 243 et `react-hooks/immutability` « lancerTravail accessed before it is declared » dans l'effet du lancement commandé, venus d'UX-IMAGES-1 ; 2a en retire une : l'ancien `_a` de `lancer`) ; aucune sur les lignes ajoutées. `vis57HabillageProjet.test.ts` : 1 préexistante (l. 69, `any`), identique avant |
| Copies Studio : `synchroniser-copies-site.mjs <site> --verifier` lancé depuis une extraction `git archive 8cf2e7e` des fichiers suivis | **41 fichiers suivis (20 entrées), 0 écart**, code 0 |
| Non exécutés | ESLint complet, tsc front complet (`npx tsc -b`), SQL des migrations (pas de psql), essais dans un navigateur : plan n° 9, étape 0 et 8 |

## 7. Tailles (`node scripts/taille-fonction.mjs <f>`)

| Fonction | Mesure | État par rapport à la branche d'origine |
|---|---|---|
| copilot-chat (copie compacte, `preparer-deploiement.mjs` puis `--max 4000000`) | 212 fichiers, **3 807 129 o (3,807 Mo)**, code 0 | modifiée (chat-risques-1 + lecture-reponses-1 + 2b + `habillageProjet.ts` d'UX-IMAGES-1) : à déployer depuis integ9 |
| import-plans-v1 | 14 fichiers, 3 189 462 o (3,189 Mo) | identique à `images-4` |
| commande-image-v1 | 11 fichiers, 194 854 o (0,195 Mo) | identique à `images-4` (verrou de vente) |
| commande-image-depot-v1 | 10 fichiers, 184 447 o (0,184 Mo) | identique à `images-4` (nouvelle) |
| risk-study-v1 / marchand-risques-v1 / risks-refresh-v1 / banque-risques-v1 | 0,079 / 0,060 / 0,047 / 0,036 Mo | fichiers téléversés identiques à `risques-3` (`git diff` vide) |

## 8. Restes et points à arbitrer

- **2b** : allumer `COPILOT_HABILLAGE_PAR_DEFAUT=actif` après essai (plan, étape 9.2) ; puis, avec l'accord d'Albé,
  réécrire les deux tests « GARDE » de `vis57-habillage.test.ts` et retirer l'interrupteur.
- **Contrôles restés dans le panneau** (2a) : « Relancer » d'un rendu en échec, carte de scénario du film compacte
  (bouton « Valider et lancer le film », qui envoie dans le chat), « Proposer des scénarios de film ». À dire par Albé
  si le principe « le panneau ne commande pas » les vise aussi.
- Hérités : CHAT-RISQUES-1 « NON MESURÉ » avec un risk-study d'avant RISQUES-3 (à arbitrer) ; RISQUES-3 statut exact
  du corps vide (200 ou 204) à noter à l'essai ; UX-IMAGES-1 hypothèse de saut quand `parcours.courante` change ;
  ESLint préexistants de `FilmVisitePanel.tsx` ; SQL des lanceurs IMAGES-1/2 jamais rejoués ; RunPod éteint.
- VM : clone `$HOME/work/front-integ9` et dossier `$HOME/work/integ9` supprimés à la fin de la mission, après
  contrôle de la branche dans le dépôt Windows.

## Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (site React/Vite + Edge Supabase Deno, dépôt mimmoza-front-v2). INTÉGRATION 9 (03/12/2026) ;
rien de poussé, déployé, migré ni posé. Production : main = a80acb32 (MEP-7). Studio : mpp-integration-8 = 8cf2e7e (inchangé).
SITE mpp-integration-9 = images-4 (8b894301 = mpp-integration-8 + verrou de vente 4K)
  + risques-3 [d384b3bf] (lecture défensive Géorisques ; apporte main a80acb32 / VIS-94)
  + chat-risques-1 [3fd3f377] (contient lecture-reponses-1 ; migration 20261203141500)
  + ux-images-1 [36328fbf] (9 défauts d'interface) — aucun conflit textuel, FilmVisitePanel.tsx relu.
COMPLÉMENTS :
  2a [28c2ccdb] FilmVisitePanel.tsx : bouton « Lancer » de la feuille retiré (fonction lancer supprimée) ; phrase
     phraseLancementDansLeChat (defilementPanneau.ts) ; lancement du chat sans terrain mis en attente
     (enAttenteTerrain) et lancé à la confirmation du terrain. « Commander en 4K » (IMAGES-4) inchangé.
  2b [8ac52e01] copilot-chat/agent/studio.ts : garde VIS-57 remplacée par habillageAvecDefauts SEULEMENT si
     COPILOT_HABILLAGE_PAR_DEFAUT=actif (EnvStudio.habillageParDefaut, lu par index.ts ; studio-films.ts idem) ;
     devis.habillage_par_defaut + phrase « modifiable » ; fiche du travail avec thèmes délégués. Éteint = comportement
     d'avant, car 2 tests existants de vis57-habillage.test.ts exigent la garde (non modifiés : décision d'Albé).
  2c [7b53130f] src/lib/studio/vis57HabillageProjet.test.ts : test « bouton grisé tant que tout n'est pas choisi »
     réécrit pour l'exigence d'Albé (Mimmo choisit par défaut, jamais grisé). Seul test existant modifié.
TESTS — serveur 222 fichiers : 1 604 OK, 16 échecs d'environnement connus ; goldens 17/17, 11/11, 11/11 sans
  régénération ; securite-p0-bilan 7/7 ; rejeu 4/4 ; front 221 fichiers : 1 562 OK, 0 échec ; nouveaux :
  integration9-habillage-defaut 7/7, integration9LancementChat 4/4 ; tsc copilot-chat 0 ; tsc front ciblé 0 ;
  ESLint fichiers touchés 0 nouvelle erreur ; copies Studio --verifier 0 écart.
TAILLES — copilot-chat compact 3,807 Mo ; import-plans-v1 3,189 ; commande-image-v1 0,195 ; commande-image-depot-v1
  0,184 ; risk-study-v1 0,079 ; marchand-risques-v1 0,060 ; risks-refresh-v1 0,047 ; banque-risques-v1 0,036.
À FAIRE — docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-9.md (remplace le n° 8) : chaque étape = constat en
  lecture seule, action seulement si nécessaire, vérification, retour arrière. Jamais db push.
```
