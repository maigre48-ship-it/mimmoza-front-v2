# MISSION-UX-1 — Trois manques d'interface du parcours « dossier complet »

Agent MISSION-UX-1, 11/12/2026. Branche `mission-ux-1`, créée depuis `parcours-integration-6` (710fe03b).
Rien n'est poussé, déployé ni appliqué en base. Aucune dépense, aucun appel au modèle, à la production ni à la base.
**Aucun prix changé.** Aucune assertion existante modifiée, aucun golden régénéré (donc pas de commit « GOLDEN À VALIDER »).
Fichiers interdits non touchés : `_shared/urbanisme/**`, `_shared/billing/**`, logique des variantes, `src/lib/maquette3d*`,
`src/spaces/visite/**`.

| Commit | Contenu |
|---|---|
| `ee305fd6` | instantané d'AVANT, rendu sur 710fe03b avant tout changement : `src/spaces/copilot/rendu/__fixtures__/mission-ux-1/` (3 HTML + 1 bloc JSON) |
| `971c1b3e` | code (3 points) + tests `mission-ux-1.test.ts` (serveur, 11) et `missionUx1Front.test.ts` (rendu, 9) |
| `30162e58` | aperçu visuel facultatif (`MISSION_UX_APERCU=<dossier>`, test sauté sans la variable) |
| (ce commit) | ce journal |

## 0. Synthèse

| Point | Avant | Après | Interrupteur |
|---|---|---|---|
| 1. « Retenir ce bilan » | état « Bilan retenu » local, perdu au rechargement | relu au montage dans le **pont de la mission** (`agent_missions.etat.mission_pont.bilanRetenu`), aucune table | aucun nouveau : l'état n'existe que si le serveur a enregistré le clic (`retenirBilanMoteur`, COPILOT_MISSION_ASYNC ; second bilan : COPILOT_MISSION_MOTEUR_DOSSIER / COPILOT_SECOND_BILAN_PRIX_M13). Rien d'enregistré → affichage d'avant, au caractère près |
| 2. D-MF-2 | proposition d'achat en texte | bouton **« Ajouter ce module »** (nouvelle action `commander_module`) → configurateur rouvert avec le module coché et ses prérequis | émis seulement **COPILOT_M07_LIVRABLES_ACHETES=actif** ET module « disponible » dans la grille lue ; lu seulement COPILOT_M07_LIVRABLES_ACHETES + COPILOT_MISSION_CARTE |
| 3. D-FPA-2 | consigne écrite sous M14 / M15 « impossible ici » | consigne + bouton **« Ouvrir l'Atelier 3D »** (événement de fenêtre, même mécanisme que `demanderOuvertureBim`) | la raison « aucune version enregistrée… » n'est envoyée que COPILOT_MISSION_FILM / COPILOT_MISSION_IMAGES allumés |

**Constat important (point 2)** : dans TOUTES les grilles du dépôt (2026-12-b active, -c, -f, -g, -h), M08, M09 et M12b sont
« bientôt ». Le bouton ne s'affiche donc **jamais aujourd'hui** : il apparaîtra de lui-même quand une grille ouvrira ces
modules. Les tests le montrent avec une copie de grille de TEST où M08 est « disponible » (aucun fichier de facturation changé).

## 1. Changements (AVANT / APRÈS)

### 1.1 Point 1 — « Bilan retenu » relu dans la mission

`src/spaces/copilot/rendu/contexte.ts`

AVANT
```ts
  readonly resoudreMedia: (ref: RefMedia, telecharger?: string) => Promise<string | null>;
}
```
APRÈS
```ts
  readonly resoudreMedia: (ref: RefMedia, telecharger?: string) => Promise<string | null>;
  /**
   * MISSION-UX-1 : relit dans la mission si le second bilan a été retenu (clé de mission du bouton) ; true / false, ou
   * null si la lecture est impossible. Absent (tests, démonstration) : état local seulement, comme avant.
   */
  readonly lireBilanRetenu?: (cleMission: string) => Promise<boolean | null>;
}
```

`src/spaces/copilot/rendu/RenduRiche.tsx`

AVANT
```tsx
export function RenduRiche({ rendus, envoyer, resoudreMedia = resoudreMediaSupabase }: RenduRicheProps) {
  if (!rendus.length) return null;
  return <div className="mzr">{rendus.map((m, i) => <MessageRendu key={i} m={m} envoyer={envoyer} resoudreMedia={resoudreMedia} />)}</div>;
```
APRÈS
```tsx
export function RenduRiche({ rendus, envoyer, resoudreMedia = resoudreMediaSupabase, lireBilanRetenu = lireBilanRetenuSupabase }: RenduRicheProps) {
  if (!rendus.length) return null;
  return <div className="mzr">{rendus.map((m, i) => <MessageRendu key={i} m={m} envoyer={envoyer} resoudreMedia={resoudreMedia} lireBilanRetenu={lireBilanRetenu} />)}</div>;
```
(`MessageRendu` passe `lireBilanRetenu` dans la valeur du contexte, comme `resoudreMedia`.)

`src/spaces/copilot/rendu/composants/RetenirBilan.tsx`

AVANT
```tsx
export function RetenirBilan({ action, retenuInitial = false }: { action: ActionProposee; retenuInitial?: boolean }) {
  const ctx = useRendu();
  const [retenu, setRetenu] = useState(retenuInitial);
  if (!ctx.envoyer) return null;
  …
      {retenu
        ? <p … role="status" …>Choix envoyé : ce second bilan … ; la réponse suivante le confirme.</p>
        : <p …>Le bilan de M13 reste celui de la mission tant que vous ne retenez pas celui-ci.</p>}
```
APRÈS
```tsx
export function RetenirBilan({ action, retenuInitial = false, origineInitiale = 'clic' }: { action: ActionProposee; retenuInitial?: boolean; origineInitiale?: OrigineRetenu }) {
  const ctx = useRendu();
  const [retenu, setRetenu] = useState(retenuInitial);
  const [origine, setOrigine] = useState<OrigineRetenu>(origineInitiale);
  const cle = action.contexte?.mission;
  const lire = ctx.lireBilanRetenu;
  useEffect(() => {
    if (!lire || !cleMissionValide(cle)) return;
    let actif = true;
    void lire(cle).then((r) => { if (actif && r === true) { setRetenu(true); setOrigine('mission'); } }).catch(() => undefined);
    return () => { actif = false; };
  }, [lire, cle]);
  if (!ctx.envoyer) return null;
  …
      {retenu
        ? origine === 'mission'
          ? <p … role="status" …>Choix enregistré dans la mission : ce second bilan (travaux de la DPGF du moteur) est le bilan de référence de la mission.</p>
          : <p … role="status" …>Choix envoyé : ce second bilan … ; la réponse suivante le confirme.</p>
        : <p …>Le bilan de M13 reste celui de la mission tant que vous ne retenez pas celui-ci.</p>}
```

Nouveaux : `rendu/bilanRetenu.ts` (pur) et `rendu/bilanRetenuClient.ts` (client Supabase du site).
```ts
export const COLONNES_BILAN_RETENU = 'bilan:etat->mission_pont->bilanRetenu, second:etat->mission_pont->secondBilan';
// relireBilanRetenu : from('agent_missions').select(COLONNES_BILAN_RETENU)
//   .eq('type', 'mission_carte').eq('criteres->>cle_mission', cle).limit(1)
// bilanRetenuDeLigne : vrai seulement si bilan.source === 'dpgf_moteur' ET bilan.travailId === second.travailId
```
Lecture avec la session de l'utilisateur (RLS « agent_missions_select_proprietaire », migration 20261030_agent_autonome),
SEULEMENT les deux sous-clés du pont. Erreur, aucune ligne, clé invalide, exception → `null` → état local d'avant.

### 1.2 Point 2 — D-MF-2, bouton « Ajouter ce module »

`supabase/functions/_shared/conversation/blocs.ts` (contrat, rétrocompatible : nom AJOUTÉ en fin de liste)

AVANT
```ts
  | 'repondre_mission';
…
  'repondre_mission',
];
…
  repondre_mission: 'Envoyer ma réponse',
};
```
APRÈS
```ts
  | 'repondre_mission'
  // MISSION-UX-1 (D-MF-2) : « Ajouter ce module » … contexte { module, adresse? } ; aucun projet requis. …
  | 'commander_module';
…
  'repondre_mission', 'commander_module',
];
…
  repondre_mission: 'Envoyer ma réponse', commander_module: 'Ajouter ce module',
};
```

`supabase/functions/_shared/mission-file/livrablesM07.ts`

AVANT
```ts
export function filtrerResultatM07(res: ResultatModule, a: AchatsM07, grille: GrilleMission = grilleActive()): ResultatModule {
…
    blocs: [...blocs, ...offres.map(({ l, o }) => blocPropositionAchat(o, l, !!(res.donnees as { second_bilan?: unknown } | undefined)?.second_bilan))],
…
  const out: ExecuteurLong = { ...ex, finaliser: async (r, c) => filtrerResultatM07(await ex.finaliser(r, c), achatsM07(achete)) };
```
APRÈS
```ts
export function filtrerResultatM07(res: ResultatModule, a: AchatsM07, grille: GrilleMission = grilleActive(), adresse: string | null = null): ResultatModule {
…
    // MISSION-UX-1 : bouton « Ajouter ce module » après la proposition, SEULEMENT si le module est commandable (sinon : d'avant).
    blocs: [...blocs, ...offres.flatMap(({ l, o }) => {
      const p = blocPropositionAchat(o, l, !!(res.donnees as { second_bilan?: unknown } | undefined)?.second_bilan);
      const b = blocCommanderModule(o, adresse);
      return b ? [p, b] : [p];
    })],
…
  const out: ExecuteurLong = { ...ex, finaliser: async (r, c) => filtrerResultatM07(await ex.finaliser(r, c), achatsM07(achete), grilleActive(), adresseDesLivres(c?.livres)) };
```
Nouveaux : `blocCommanderModule(o, adresse)` (bloc `action`, `commander_module` sur `{ type: 'livrable', id: 'm07-<livrable>' }`,
contexte `{ module, adresse? }`, AUCUN prix ; `null` si l'offre est absente ou pas « disponible ») et `adresseDesLivres`
(adresse de M01 des modules livrés).

Nouveau `supabase/functions/copilot-chat/agent/commande-module.ts` (pur) : `commandeModuleDuMessage` (action lue dans le
message REÇU, jamais un paramètre du modèle), `commandeModuleDuTour` (null si COPILOT_M07_LIVRABLES_ACHETES ou
COPILOT_MISSION_CARTE n'est pas exactement « actif », ou si `mission_carte` n'est pas offert), `commandeDuContexte`,
`selectionCommandeModule` (= `basculerModule([], module, true, impossibles, grille)` : module + prérequis ; module non
cochable → sélection vide et raison), `consigneCommandeModule`.

`supabase/functions/copilot-chat/agent/mission-carte.ts` (opération « proposer », mode réel)

AVANT
```ts
    if (operation === 'proposer' && !o.adresseBrute) {
…
    const selection = operation === 'devis' && Array.isArray(input.modules)
      ? input.modules.filter((x): x is string => typeof x === 'string')
      : doc ? doc.selection
…
      titre: o.adresseBrute ? `Votre dossier pour ${o.adresseBrute}` : 'Votre dossier à la carte',
      adresse: o.adresseBrute, selection, soldeJetons: solde, ...options(g),
```
APRÈS
```ts
    const commande = operation === 'proposer' ? commandeDuContexte(ctx.mission_carte_commande) : null;
    const adresseBrute = o.adresseBrute ?? commande?.adresse ?? null;
    if (operation === 'proposer' && !adresseBrute) {
…
    const gCommande = commande ? grilleDe([commande.module]) : undefined;
    const cmd = commande ? selectionCommandeModule(commande, options(gCommande).impossibles, gCommande) : null;
    const selection = operation === 'devis' && Array.isArray(input.modules)
      ? input.modules.filter((x): x is string => typeof x === 'string')
      : cmd ? cmd.selection
      : doc ? doc.selection
…
      titre: adresseBrute ? `Votre dossier pour ${adresseBrute}` : 'Votre dossier à la carte',
      adresse: adresseBrute, selection, soldeJetons: solde, ...options(g),
```
(+ une phrase pour le modèle : « Module … coché à la demande de l'utilisateur » ou « Module demandé non commandable ici : … ».)

`supabase/functions/copilot-chat/index.ts` (même voie qu'une demande de document, BANQUE-DECLENCHEMENT-1 ; les lignes
lues par `banque-declenchement-1.test.ts` sont restées identiques)

AVANT
```ts
  (ctx as unknown as Record<string, unknown>)[CLE_DOCUMENT_MISSION] = documentMission ? documentMission.modules : null;
  const repriseMission = !intentionMission.mission && !consigneMission && !documentMission
…
    : documentMission || repriseMission ? availableTools.filter((tool) => OUTILS_DOCUMENT_MISSION.has(tool.name))
…
    if (forcerDocument) documentForce = true;
…
      toolChoice: forcerDocument ? { type: 'tool', name: OUTIL_DOCUMENT_MISSION }
        : forcerMission ? …
      webBudget: webUnavailable || intentionMission.mission || documentMission || repriseMission ? { search: 0, fetch: 0 }
```
APRÈS
```ts
  (ctx as unknown as Record<string, unknown>)[CLE_DOCUMENT_MISSION] = documentMission ? documentMission.modules : null;
  const commandeModule = !intentionMission.mission && !consigneMission && !documentMission ? commandeModuleDuTour({
    message: userText, outilsDisponibles: availableTools.map((tool) => tool.name), lire: (k) => Deno.env.get(k),
  }) : null;
  if (commandeModule) (ctx as unknown as Record<string, unknown>)[CLE_COMMANDE_MODULE] = commandeModule;
  const repriseMission = !intentionMission.mission && !consigneMission && !documentMission && !commandeModule
…
    : commandeModule ? availableTools.filter((tool) => OUTILS_DOCUMENT_MISSION.has(tool.name))
    : documentMission || repriseMission ? availableTools.filter((tool) => OUTILS_DOCUMENT_MISSION.has(tool.name))
…   (system du tour)
    : commandeModule ? `${system}\n\n${consigneCommandeModule(commandeModule)}`
…
    const forcerCommande = Boolean(commandeModule) && !forcerDocument && !documentForce && iter === 0 && toolsDuTour.some((tool) => OUTILS_DOCUMENT_MISSION.has(tool.name));
    if (forcerDocument || forcerCommande) documentForce = true;
…
      toolChoice: forcerDocument ? { type: 'tool', name: OUTIL_DOCUMENT_MISSION }
        : forcerCommande ? { type: 'tool', name: OUTIL_DOCUMENT_MISSION }
        : forcerMission ? …
      webBudget: webUnavailable || intentionMission.mission || documentMission || repriseMission || commandeModule ? { search: 0, fetch: 0 }
```
Interrupteurs éteints : `commandeModule` = null, AUCUNE clé posée dans le contexte, chaque expression vaut celle d'avant.

`supabase/functions/copilot-chat/agent/reponse-blocs.ts` (`consigneAction`)

AVANT
```ts
  if (a.action === 'valider_mission') return 'ACTION D’UN COMPOSANT : validation explicite du configurateur …';
```
APRÈS
```ts
  if (a.action === 'commander_module') return 'ACTION D’UN COMPOSANT : ajout d’un module à une mission à la carte (bouton « Ajouter ce module »). Si l’outil mission_carte est disponible, appelle-le avec operation « proposer » ; le serveur coche le module. Sinon, dis en une phrase que l’ajout n’est pas ouvert ici (rien n’est débité). N’annonce aucun prix de tête.';
  if (a.action === 'valider_mission') return 'ACTION D’UN COMPOSANT : validation explicite du configurateur …';
```

Site : `rendu/composants/BlocActions.tsx`

AVANT
```tsx
  const autres = bloc.actions.filter((a) => a.action !== 'repondre_mission' && !estRetenirBilan(a));
…
      {retenir.map((a) => <RetenirBilan key={`retenir:${a.objet.id}`} action={a} />)}
```
APRÈS
```tsx
  const ajouter = bloc.actions.filter((a) => estCommanderModule(a));
  const autres = bloc.actions.filter((a) => a.action !== 'repondre_mission' && !estRetenirBilan(a) && !estCommanderModule(a));
…
      {retenir.map((a) => <RetenirBilan key={`retenir:${a.objet.id}`} action={a} />)}
      {ajouter.map((a) => <AjouterModule key={`ajouter:${a.objet.id}:${String(a.contexte?.module ?? '')}`} action={a} />)}
```
Nouveaux : `rendu/commanderModule.ts` (pur : message `Ajouter ce module (M08)` + action, projet de repli
« mission-sans-projet » comme `reponseMission.ts`) et `rendu/composants/AjouterModule.tsx` (bouton visible sans projet ;
après clic : « Demande envoyée » désactivé + « Le configurateur de la mission s'ouvre dans la réponse suivante avec le
module M08 coché ; rien n'est débité avant votre validation. »).

### 1.3 Point 3 — D-FPA-2, bouton « Ouvrir l'Atelier 3D »

`rendu/composants/ConfigurateurMission.tsx`

AVANT
```tsx
                  {consigne && <span className="mzr-config__info mzr-config__consigne" role="note">{consigne}</span>}
```
APRÈS
```tsx
                  {consigne && <span className="mzr-config__info mzr-config__consigne" role="note">{consigne}</span>}
                  {consigne && <button type="button" className="mzr-bouton mzr-bouton--discret mzr-config__atelier" onClick={() => demanderOuvertureAtelier(m.code)}>{LIBELLE_OUVRIR_ATELIER}</button>}
```
`rendu/composants/configurateur.css` : AVANT `.mzr-config__annonce { color: var(--mzr-accent); }` ; APRÈS, la même ligne
suivie de `.mzr-config__atelier { grid-column: 2 / -1; justify-self: start; margin-top: 4px; }`.

Nouveau `rendu/ouvrirAtelier.ts` : `EVENEMENT_OUVRIR_ATELIER = 'mimmoza:ouvrir-atelier-3d'`, `demanderOuvertureAtelier(module)`
(CustomEvent sur `window`, comme `demanderOuvertureBim`), `boutonAtelierVisible`. Le rendu des blocs n'importe aucun
magasin de l'agent (la raison de la limite 6 de FILM-PONT-ATELIER-1).

`src/spaces/copilot/agent/PanneauAgent.tsx`

AVANT
```tsx
  useEffect(() => useAgentUi.getState().monterHote(), []);

  useEffect(() => {
    if (!ouvert) return;
```
APRÈS
```tsx
  useEffect(() => useAgentUi.getState().monterHote(), []);

  // MISSION-UX-1 (D-FPA-2) : « Ouvrir l'Atelier 3D » → Atelier remontré s'il a une conception, sinon onglet Conception.
  useEffect(() => {
    const surDemande = () => {
      if (gesteOuvertureAtelier({ demandeAtelier: useAtelierConception.getState().demande }) === 'montrer_atelier') useAtelierConception.getState().montrer();
      else useAgentUi.getState().ouvrir('conception');
    };
    window.addEventListener(EVENEMENT_OUVRIR_ATELIER, surDemande);
    return () => window.removeEventListener(EVENEMENT_OUVRIR_ATELIER, surDemande);
  }, []);

  useEffect(() => {
    if (!ouvert) return;
```
Nouveau `agent/conception/ouvertureAtelier.ts` (pur) : `gesteOuvertureAtelier`.

## 2. Tests (VM Linux, Node 22.23.5, copie `/tmp`, aucun appel réseau ni modèle)

Serveur : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <f>` ;
site : `ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <f>`.

**Nouveaux**

| Fichier | Résultat | Couvre |
|---|---|---|
| `supabase/functions/copilot-chat/agent/mission-ux-1.test.ts` | **11/11** | contrat (nom en fin de liste, message d'avant rendu tel quel, nom inconnu refusé) ; grille active → aucun bouton, sortie identique ; grille de test M08 « disponible » → bloc action juste après sa proposition, sans prix, valide ; adresse lue dans M01 ; exécutant éteint (absent, « oui », « ACTIF », « 1 ») → MÊME objet ; lecture de l'action (phrase libre jamais lue, module inconnu refusé) ; chaque interrupteur éteint (absent, « oui », « ACTIF », « true ») ou outil absent → null ; configurateur rouvert : sélection = `basculerModule` (module + prérequis), adresse du bouton, total = calcul du catalogue ; M08 « bientôt » → rien coché, raison dite ; sans adresse → adresse demandée ; **sans la clé : « proposer » identique (deepEqual)** ; consignes sans prix ; câblage d'index.ts |
| `src/spaces/copilot/rendu/missionUx1Front.test.ts` | **9/9** (+1 sauté : aperçu facultatif) | alias `@shared` résolu comme `configM07Front1.test.ts` ; « Retenir ce bilan » sans lecteur ou avec lecteur : **HTML identique à la fixture d'avant** ; état relu → « Bilan retenu » + « Choix enregistré dans la mission » ; `bilanRetenuDeLigne` (même travail, sans confiance) ; requête exacte sur faux client (table, colonnes, filtres, limite) et échecs → null ; « Ajouter ce module » avec le VRAI bloc du serveur, message relu par le VRAI `commandeModuleDuMessage` ; rien sans fonction d'envoi ; actions ordinaires **identiques à la fixture** ; configurateur M15 sans version = **HTML d'avant + le seul bouton** ; autre raison → aucun bouton ; événement de fenêtre et geste du panneau |

**Existants, sans modification (tous verts)**

| Contrôle | Résultat |
|---|---|
| Éteint à l'octet : `m07Filtrage` / `filmMissionEteint` / `imagesMissionEteint` / `mission-m06-1` | 10 ; 2 ; 3 ; 11 — `git diff 710fe03b -- '*eteint-avant*'` **vide** |
| Mission-file : `filmMission` / `imagesMission` / `tranche` / `missionM07` / `secondBilanRecalc` / `bilanSecondPrix` / `parcoursIntegration` / `-2` / `fond` / `pontM07Atelier` / `pi6VersionM07` | 11 ; 11 ; 6 ; 6 ; 6 ; 6 ; 5 ; 4 ; 3 ; 5 ; 6 |
| Agent : `mission` / `mission-fond` / `mission-m07` / `mission-carte` / `-reel` / `-tick` / `-documents` / `-interrupteur` / `parcours-mission-1` / `mission-images` / `mission-film` / `film-l5-1` / `film-pont-atelier-1` / `pi5-version-atelier-images` / `pi5b-versions-m14` / `pi5b-recalcul-chat` / `pi6-version-m07` / `banque-declenchement-1` / `reponse-blocs` / `parcours-integration-1/-2/-3` / `urba-suite-1` / `branchements-chat-2` / `integration3-facturation` / `integration4-dispositif` / `integration7-documents` / `orch2/orch3` | tous fail 0 (48 ; 6 ; 5 ; 5 ; 8 ; 2 ; 9+4 sautés ; 3 ; 14 ; 7 ; 6 ; 10 ; 8 ; 6 ; 7 ; 3 ; 5 ; 14 ; 7 ; 4/6/4 ; 5 ; 6 ; 3 ; 3 ; 3 ; 7/9) |
| Contrat : `_shared/conversation/blocs` / `projet-contexte` / `bilan2-projet-bilan` / `registre-integration` | 12 ; 8 ; 4 ; 4 |
| Billing (lecture seule) : `catalogue-table` / `grille-2026-12-b` / `-d` / `-h` / `grille-m07` / `grille-film` / `grille-images` / `integration14-packs` / `mission` | 10 ; 7 (+4 sautés) ; 10 ; 12 ; 3 ; 2 ; 2 ; 3 ; 21 |
| Goldens `registre-golden` / `mission-carte-golden` / `urbanisme-golden` (aucun régénéré) | 17 ; 11 ; 11 |
| **`allegement-deploiement`** | **4/4** |
| **`taille-deploiement`** | **5/5** : copie **3 724 365 octets** (268 fichiers ; sources 6 540 055, 288 fichiers) < 4 000 000. PI-6 : 3 719 475, soit **+4 890** |
| Tests qui relisent `index.ts` (46 fichiers) | tous verts sauf **3 échecs préexistants, identiques sur 710fe03b** (relancés base) : `lecture-reponses` 1, `securite-p0-bilan` 1, `chat-fiabilite-2` (dépendance `npm:`) |
| Site : 23 fichiers `rendu/**` et `agent/**` (dont `parcoursAffichage1` 7, `configM07Front1` 6, `rendu` 19, `filmPontAtelierFront` 3, `pi6VersionM07Front` 3, `pi5VersionImagesFront` 2, `configurateur` 6, `configurateurPrix` 3, `reponseMission` 3, `integration2` 6, `filmL51Front` 7, `imagesMissionFront` 5) + `export/etudeMarche` 7 | **tous fail 0** |
| tsc `--strict` `tsconfig.index.json` (index.ts et ses imports, dont `commande-module.ts`) | **0 erreur** ; avec en plus `mission-ux-1.test.ts` et `livrablesM07.ts` (configuration temporaire, non commitée) : **0 erreur** |
| tsc du site (options de `tsconfig.app.json`, temporaire) sur les 13 fichiers du site touchés / créés + le test | **0 erreur** dans le site ; seules erreurs : `Cannot find name 'Deno'` dans 3 fichiers serveur tirés par le test (environnement, préexistant) |
| ESLint (configuration du dépôt ; eslint 9.39.5, typescript-eslint 8.66.0 installés HORS du montage, le chargement depuis le montage ne finissait pas) sur les 19 fichiers touchés / créés | **0 problème** ; `index.ts` : 1 problème **déjà présent** (`OUTIL_STUDIO_COMMANDER_DEF` inutilisé, l. 93) |

Non lancé : le banc `parcours-banc-6` (aucune donnée de devis, de prix ni de parcours modifiée) ; la suite serveur complète
(312 fichiers) — seuls les fichiers liés ci-dessus.

## 3. Limites

1. **Aucun essai réel** (ni base, ni chat de production, ni navigateur dans la VM). La requête de relecture
   (`select('bilan:etat->mission_pont->bilanRetenu, …')`, filtre `criteres->>cle_mission`) suit la syntaxe PostgREST
   documentée et la RLS existante, mais n'a été vérifiée que sur un faux client.
2. Point 1 : une requête par bouton « Retenir ce bilan » affiché (au montage) ; l'état n'est pas relu après un clic
   (l'état local prend le relais, comme avant). Si le clic a eu lieu interrupteur COPILOT_MISSION_ASYNC éteint, rien
   n'a été enregistré : rien n'est relu (affichage d'avant). Fonctionne aussi pour les messages déjà en base : la clé de
   mission était déjà dans le bouton.
3. Point 2 : **aucun bouton aujourd'hui** (M08, M09, M12b « bientôt » dans toutes les grilles). Quand ils s'ouvriront, la
   réouverture coche le module ET ses prérequis (M07…) : ils sont **recochés et rechargés** au devis, faute d'état « déjà
   fait » (pré-vol MC-3 non fait). L'utilisateur voit le total avant de valider et peut décocher.
4. Point 2 : ordre de mise en service — un site d'AVANT recevant un bloc `commander_module` le remplacerait par
   « bloc invalide ». Déployer le site AVANT d'allumer COPILOT_M07_LIVRABLES_ACHETES.
5. Point 2 : seul le mode réel de `mission_carte` lit la commande (la simulation de CONFIG-1 l'ignore). La consigne
   générique d'action (`consigneAction`) n'est posée que si COPILOT_REPONSE_BLOCS est allumé (inchangé).
6. Point 3 : l'événement n'est traité que là où `PanneauAgent` est monté (page MimmozIA). Ailleurs, le bouton ne fait rien
   et la consigne écrite reste affichée. Sans conception déjà chargée dans l'Atelier, le bouton ouvre l'onglet
   « Conception » : l'utilisateur y choisit la conception, ouvre l'Atelier puis clique « Enregistrer cette version ».
7. Captures non produites (pas de navigateur dans la VM) : aperçu HTML facultatif `MISSION_UX_APERCU` (§ 5).

## 4. Décisions (prises ici, à confirmer par Albé)

- **D-UX-1 — persistance du « Bilan retenu »** : relecture côté site du pont existant (`agent_missions.etat`, RLS) plutôt
  qu'un champ `bilanRetenu` ajouté par le serveur dans un bloc : aucune table, aucune migration, aucun changement de la
  sortie du serveur, et marche aussi pour les anciens messages. Pas de nouvel interrupteur : sans enregistrement serveur,
  l'affichage est celui d'avant.
- **D-UX-2 — « Ajouter ce module »** : bouton seulement si le module est « disponible » dans la grille lue (jamais pour
  un module « bientôt ») ; réouverture = configurateur NEUF pour la même adresse, avec le module et ses prérequis
  (règles `basculerModule`), et non la sélection complète de la mission d'origine (qui ferait tout racheter). Alternative :
  repartir de la sélection de la mission (lue dans son point de reprise).
- **D-UX-3 — « Ouvrir l'Atelier 3D »** : `demanderOuvertureBim` ouvre l'écran BIM de l'Espace 3D (chiffrage, lots), pas
  l'Atelier où l'on enregistre une version ; on reprend donc son MÉCANISME (événement de fenêtre) avec un événement propre,
  traité par le panneau de l'agent (Atelier remontré, sinon onglet Conception).

## 5. Procédure d'essai visuel

1. Aperçu statique (aucun serveur) : lancer le test avec `MISSION_UX_APERCU` (commande § 6, étape 3) puis ouvrir les 4 pages
   `1-retenir-ce-bilan-avant-clic`, `2-bilan-retenu-relu-dans-la-mission`, `3-ajouter-ce-module`,
   `4-configurateur-ouvrir-atelier` : vérifier libellés, boutons, alignement sous la consigne (page 4).
2. Site en local (`npm run dev` dans le worktree, compte d'essai) :
   - Point 3 : demander à Mimmo un devis avec le film (M15) sur un projet SANS version d'Atelier, serveur d'essai avec
     COPILOT_MISSION_FILM=actif → sous M15 « Impossible ici » : la consigne puis « Ouvrir l'Atelier 3D » ; clic → panneau
     de l'agent, onglet Conception (ou l'Atelier s'il était ouvert).
   - Point 1 : dans une conversation où « Retenir ce bilan » a été cliqué (serveur avec COPILOT_MISSION_ASYNC=actif),
     recharger la page (F5) → le bouton reste « Bilan retenu », avec « Choix enregistré dans la mission ».
   - Point 2 : non visible tant que M08 / M09 / M12b sont « bientôt » (page 3 de l'aperçu seulement).
   Ces essais demandent un serveur d'essai portant cette branche : **ne pas déployer en production** sans décision.

## 6. Commande PowerShell (PC d'Albé)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -4 mission-ux-1
git diff --stat parcours-integration-6 mission-ux-1
git -c core.autocrlf=false worktree add --detach C:\Users\maigr\Dev\_wt-mission-ux mission-ux-1
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\_wt-mission-ux\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
Copy-Item C:\Users\maigr\Dev\mimmoza-front-v2\.env.local C:\Users\maigr\Dev\_wt-mission-ux\.env.local
cd C:\Users\maigr\Dev\_wt-mission-ux
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @("--experimental-transform-types", "--no-warnings", "--import", $S, "--import", "./scripts/crochets-tests.mjs")

# 1) Serveur : nouveaux, éteint à l'octet, mission, goldens, taille — attendu : fail 0 partout
$L = @(
  "supabase/functions/copilot-chat/agent/mission-ux-1.test.ts",
  "supabase/functions/_shared/mission-file/m07Filtrage.test.ts",
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/imagesMissionEteint.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m06-1.test.ts",
  "supabase/functions/_shared/conversation/blocs.test.ts",
  "supabase/functions/copilot-chat/agent/banque-declenchement-1.test.ts",
  "supabase/functions/copilot-chat/agent/reponse-blocs.test.ts",
  "supabase/functions/copilot-chat/agent/mission-carte.test.ts",
  "supabase/functions/copilot-chat/agent/mission-carte-reel.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/agent/mission-fond.test.ts",
  "supabase/functions/copilot-chat/agent/pi6-version-m07.test.ts",
  "supabase/functions/copilot-chat/agent/film-pont-atelier-1.test.ts",
  "supabase/functions/_shared/mission-file/missionM07.test.ts",
  "supabase/functions/_shared/mission-file/secondBilanRecalc.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/allegement-deploiement.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts"
)
foreach ($t in $L) { Write-Host "== $t"; node @T --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }

# 2) Site (attendu fail 0)
$F = @(
  "src/spaces/copilot/rendu/missionUx1Front.test.ts",
  "src/spaces/copilot/rendu/parcoursAffichage1.test.ts",
  "src/spaces/copilot/rendu/configM07Front1.test.ts",
  "src/spaces/copilot/rendu/filmPontAtelierFront.test.ts",
  "src/spaces/copilot/rendu/pi6VersionM07Front.test.ts",
  "src/spaces/copilot/rendu/configurateur.test.ts",
  "src/spaces/copilot/rendu/rendu.test.ts"
)
foreach ($t in $F) { Write-Host "== $t"; node --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }

# 3) Aperçu visuel (4 pages HTML dans C:\Users\maigr\Dev\_wt-mission-ux\apercu), puis ouverture de la première
$env:MISSION_UX_APERCU = "C:\Users\maigr\Dev\_wt-mission-ux\apercu"
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/missionUx1Front.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail|skipped)"
Remove-Item Env:MISSION_UX_APERCU
Start-Process C:\Users\maigr\Dev\_wt-mission-ux\apercu\4-configurateur-ouvrir-atelier.html

# 4) tsc strict (attendu : aucune ligne) et ESLint (attendu : 1 problème déjà connu, index.ts OUTIL_STUDIO_COMMANDER_DEF)
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
$E = git diff --name-only parcours-integration-6 HEAD | Where-Object { $_ -match '\.(ts|tsx)$' }
node node_modules/eslint/bin/eslint.js $E

# 5) (facultatif) site en local pour l'essai visuel § 5 ; Ctrl+C pour arrêter
# npm run dev

# 6) Retrait : la jonction d'abord (rmdir ne supprime QUE le lien), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-mission-ux\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-mission-ux
git worktree prune
```
`--force` est nécessaire parce que `.env.local` et le dossier `apercu` ne sont pas suivis dans le worktree.

## Récapitulatif pour Codex

```
Dépôt mimmoza-front-v2, branche `mission-ux-1` (depuis `parcours-integration-6` 710fe03b ; pas de push, aucun
déploiement, aucune migration, aucun prix changé, aucun golden ni assertion existante modifiés).
Commits : ee305fd6 (fixtures HTML d'avant), 971c1b3e (code + tests), 30162e58 (aperçu facultatif), puis ce journal.

Fait :
1. « Retenir ce bilan » (second bilan) : au montage, RetenirBilan.tsx relit l'état dans le pont de la mission
   (agent_missions.etat.mission_pont.bilanRetenu, écrit par retenirBilanMoteur, mission-fond.ts) via
   rendu/bilanRetenu.ts + bilanRetenuClient.ts (session utilisateur, RLS propriétaire, colonnes du pont seulement, filtre
   criteres->>cle_mission = contexte.mission du bouton). Retenu ssi source « dpgf_moteur » et même travailId que le
   second bilan courant → « Bilan retenu » + « Choix enregistré dans la mission ». Aucune table. Rien d'enregistré ou
   lecture impossible : HTML d'avant au caractère près (fixtures).
2. D-MF-2 : action « commander_module » ajoutée en FIN de NOMS_ACTION (_shared/conversation/blocs.ts), libellé
   « Ajouter ce module ». livrablesM07.ts (interrupteur COPILOT_M07_LIVRABLES_ACHETES) ajoute un bloc action après la
   proposition d'achat SEULEMENT si le module est « disponible » dans la grille lue (aujourd'hui M08/M09/M12b sont
   « bientôt » partout → aucun bouton). Contexte { module, adresse? (M01) }, aucun prix. Serveur :
   copilot-chat/agent/commande-module.ts lit l'action du message reçu (COPILOT_M07_LIVRABLES_ACHETES +
   COPILOT_MISSION_CARTE), index.ts offre mission_carte seul et impose « proposer » (même voie que la demande de
   document), mission-carte.ts coche module + prérequis (basculerModule), prix calculés par le catalogue.
   Site : rendu/commanderModule.ts + composants/AjouterModule.tsx, branchés dans BlocActions.tsx.
3. D-FPA-2 : ConfigurateurMission.tsx affiche « Ouvrir l'Atelier 3D » sous la consigne de M14/M15 « impossible ici »
   faute de version (raison envoyée seulement COPILOT_MISSION_FILM / COPILOT_MISSION_IMAGES). Clic →
   CustomEvent 'mimmoza:ouvrir-atelier-3d' (rendu/ouvrirAtelier.ts, même mécanisme que demanderOuvertureBim) ;
   PanneauAgent.tsx : Atelier remontré s'il a une conception, sinon onglet « Conception ».

Tests : supabase/functions/copilot-chat/agent/mission-ux-1.test.ts 11/11 ; src/spaces/copilot/rendu/missionUx1Front.test.ts
9/9 (+1 sauté, aperçu MISSION_UX_APERCU) ; existants verts (éteint à l'octet : m07Filtrage, filmMissionEteint,
imagesMissionEteint, mission-m06-1 ; goldens 17/11/11 ; allegement 4/4 ; taille 5/5, 3 724 365 octets) ; 3 échecs
préexistants identiques sur la base (lecture-reponses, securite-p0-bilan, chat-fiabilite-2). tsc strict 0 erreur ;
ESLint 0 problème sur les fichiers touchés (1 préexistant dans index.ts).

Limites : aucun essai réel (requête PostgREST vérifiée sur faux client) ; bouton « Ajouter ce module » invisible tant
que M08/M09/M12b sont « bientôt » ; prérequis recochés et rechargés (pas d'état « déjà fait ») ; déployer le site AVANT
d'allumer COPILOT_M07_LIVRABLES_ACHETES (sinon « bloc invalide ») ; « Ouvrir l'Atelier 3D » n'agit que sur la page
MimmozIA (PanneauAgent monté). Décisions à confirmer : D-UX-1 (relecture du pont côté site), D-UX-2 (module +
prérequis, pas la sélection complète), D-UX-3 (événement propre plutôt que demanderOuvertureBim).
Journal : docs/mon-petit-promoteur/MISSION-UX-1-journal.md
```
