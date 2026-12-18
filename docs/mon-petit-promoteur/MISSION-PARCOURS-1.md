# MISSION-PARCOURS-1 — le parcours hérite de la mission livrée, « Et maintenant ? » (18/12/2026)

Branche `mission-parcours-1`, partie de `gh/main` 2a9a0c05 (ACCUEIL-CARTES-1). Lot SITE seul : aucune fonction serveur,
aucune migration, aucun interrupteur nouveau (le comportement ne change QUE si une mission à la carte est lisible dans le
fil ; sinon sortie identique, testé). Les gestes de la maquette restent derrière `CONVERGENCE_3D_SITE_ACTIF` (déjà allumé).

## Constat (mission d'essai d'Albé, Ascain AI0001 + AI0002)
« À la fin on me redemande les parcelles, ça serait bien que tout se lance. Le problème c'est que là je ne sais pas où aller. »
Sous la réponse de la mission (M01, M03, M04, M05, M06, M07, M13, M17, M18 terminés ; M08, M12a, M12b en échec « plusieurs
parcelles » ; M14 / M15 commandés en bons de rendu), la carte « Votre parcours · Images » affichait « 0 sur 8 », étape
suivante « 1. Terrain » (parcelles redemandées), étapes 2, 3, 7 bloquées, et « BIM & coût des travaux » / « Plans
d'architecte » « bloquée — Faites d'abord le volume 3D ».

## Cause
Le parcours (`src/lib/studio/parcours.ts`, calcul pur partagé avec le serveur) est alimenté par
`assemblerSourcesEcran` (`studio3d/parcoursEcran.ts`) : parcelle retenue du navigateur, missions de **conception**
(`agent_missions` type `conception`), 3D préparée (`studio_preparations`). Une mission **à la carte** n'est rien de tout
cela : son état n'existe que dans le fil (sortie de l'outil `mission_carte` : bloc `progression_taches` aux identifiants
`mc-<uuid>-M07`, carte `data.maquette_3d` de M07 avec sa proposition et ses bons). Le parcours ne la lisait pas.

## Règle
Nouveau module pur `src/spaces/copilot/studio3d/missionLivree.ts` (lecture SANS confiance des messages déjà reçus) :
- **Mission du fil** = dernier message de Mimmo qui porte un `progression_taches` à identifiants de module ; statut par
  module (codes normalisés « M12a »/« M12b ») ; parcelles / commune / logements de la proposition de M07 (sinon IDU lus
  dans la réponse) ; carte de M07 (proposition + bons M14 / M15).
- **Héritage du parcours** (`heriterMission`, appliqué dans `useParcours`) — seulement ce qui MANQUE :
  terrain ← M01 livré ou maquette M07 (« AI0001 + AI0002 · Ascain — terrain de la mission ») ; programme ← M06 livré
  (« Programme et faisabilité livrés par la mission : 12 logements retenus. ») sauf conception réelle faite / en cours ;
  volume ← M07 livré AVEC sa maquette (« Maquette 3D livrée par la mission (2 parcelles) : « Ouvrir la maquette 3D ». »).
  Une parcelle retenue, une conception réelle ou une 3D préparée gardent la main. Modules non terminés : rien n'est hérité.
- **Actions du parcours** quand M07 est livré : Volume / Studio / extérieurs / intérieurs → maquette DE LA MISSION (même
  geste que son bouton « Ouvrir la maquette 3D », proposition comprise) ; Vues, Aperçu, Final, film, visite → la même
  maquette sur « Images & film pro » avec les bons commandés ; « Voir la maquette 3D » de la carte aussi.
  Terrain, programme, habillage, résultats : inchangés.
- **Étapes du chat** (carte « Votre parcours ») quand M07 est livré : « Maquette 3D et coût travaux » et « Plans de
  principe cotés » (titres de l'accueil, ACCUEIL-CARTES-1). M12a / M12b (resp. M08) livré → « fait », « Voir dans la
  réponse » ; en échec ou non commandé → « à faire », raison du serveur affichée, bouton « Redemander à Mimmo »
  (« Demander à Mimmo » si non commandé) qui **préremplit** la barre de saisie (jamais envoyé seul). Un chiffrage ou des
  plans déjà produits par le Studio gardent leur étape (seul le titre change).
- **« Et maintenant ? »** en tête de la réponse de la mission la plus récente, 2 à 4 boutons selon l'état :
  « Ouvrir la maquette 3D » (M07 + carte), « Lancer les images et le film commandés » (bons ; « Lancer les images
  commandées » / « Lancer le film commandé » s'il n'y en a qu'un), « Télécharger le dossier banque » (M17),
  « Compléter la brochure » (M18). Moins de 2 actions : pas de bloc. Les deux derniers passent par l'événement
  `mimmoza:documents-projet`, écouté par `DocumentsProjet` (sous la dernière réponse) qui fait SON geste (export PDF du
  dossier / ouverture du formulaire de la brochure) ; sans écouteur : « Les boutons … sont sous la dernière réponse ».

## AVANT / APRÈS

`src/spaces/copilot/studio3d/useParcours.ts`
```ts
// AVANT
  const sources = useMemo(() => assemblerSourcesEcran({
    messages: messages as never, conversationId, typeChoisi: memoire.type, missions, travaux, parcelle, brief, film: memoire.film, visite: memoire.visite,
    fond: memoire.fond ?? null, vues: memoire.vues ?? null, projet: memoire.projet ?? null, temoinStudio: temoin, preparationRef,
  }), [messages, conversationId, memoire, missions, travaux, parcelle, brief, temoin, preparationRef]);
  ...
  return { parcours, sources, typeChoisi: memoire.type, choisirType, rafraichir, charge: !conversationId || charge === conversationId };
// APRÈS
  const mission = useMemo(() => missionLivreeDesMessages(messages as never), [messages]);
  const sources = useMemo(() => heriterMission(assemblerSourcesEcran({
    messages: messages as never, conversationId, typeChoisi: memoire.type, missions, travaux, parcelle, brief, film: memoire.film, visite: memoire.visite,
    fond: memoire.fond ?? null, vues: memoire.vues ?? null, projet: memoire.projet ?? null, temoinStudio: temoin, preparationRef,
  }), mission), [messages, conversationId, memoire, missions, travaux, parcelle, brief, temoin, preparationRef, mission]);
  ...
  return { parcours, sources, typeChoisi: memoire.type, choisirType, rafraichir, charge: !conversationId || charge === conversationId, mission };
```
(+ champ `mission: MissionLivree | null` dans `EtatParcoursEcran`.)

`src/spaces/copilot/components/CopilotChat.tsx`
```tsx
// AVANT
  const actionHabituelle: ActionnerParcours = (etape, action) => {
    setNoticeParcours(null);
    setEtapePanneau((p) => ({ cle: etape.cle, jeton: (p?.jeton ?? 0) + 1 }));
    if (action.cible === 'chat') { if (action.message) handleSend(action.message); return; }
    // VIS-21 : …
// APRÈS
  const ouvrirMaquetteMission = (pro: boolean): boolean => {
    const carte = CONVERGENCE_3D_SITE_ACTIF ? carteMaquetteMission(parcoursEcran.mission, pro) : null;
    if (!carte) return false;
    if (!demanderOuvertureMaquette(carte, setNoticeParcours)) setNoticeParcours(MESSAGE_SANS_ECOUTEUR);
    return true;
  };
  const actionHabituelle: ActionnerParcours = (etape, action) => {
    setNoticeParcours(null);
    setEtapePanneau((p) => ({ cle: etape.cle, jeton: (p?.jeton ?? 0) + 1 }));
    if (action.cible === 'chat') { if (action.message) handleSend(action.message); return; }
    { const vers = cibleMaquetteMission(parcoursEcran.mission, action.cible);
      if (vers && ouvrirMaquetteMission(vers === 'pro')) return; }
    // VIS-21 : …
```
```tsx
// AVANT
              onType={parcoursEcran.choisirType} onDetail={CONVERGENCE_3D_SITE_ACTIF ? () => {
                const demande: DemandeOuvertureMaquette = { repondre: setNoticeParcours };
  ...
              bim={<EtapesBimChat conversationId={currentConversationId ?? null} statutVolume={…} />}
// APRÈS
              onType={parcoursEcran.choisirType} onDetail={CONVERGENCE_3D_SITE_ACTIF ? () => {
                if (ouvrirMaquetteMission(false)) return;
                const demande: DemandeOuvertureMaquette = { repondre: setNoticeParcours };
  ...
              bim={<EtapesBimChat conversationId={currentConversationId ?? null} statutVolume={…}
                mission={parcoursEcran.mission} onPreremplir={(texte) => remplirSaisie(() => texte)} />}
```

`src/spaces/copilot/studio3d/bim/EtapesBimChat.tsx`
```tsx
// AVANT
export function EtapesBimChat({ conversationId, statutVolume }: { conversationId: string | null; statutVolume: string | null }) {
  …
  return <>
    {([[eBim, actionBim], [ePlans, actionPlans]] as const).map(([e, a]) => <li …
// APRÈS
export function EtapesBimChat({ conversationId, statutVolume, mission = null, onPreremplir }: { …; mission?: MissionLivree | null; onPreremplir?: (texte: string) => void }) {
  …
  const deMission = (e, a, m) => { if (!m) return [e, a]; if (e.statut === 'fait' || e.aRefaire) return [{ ...e, titre: m.titre }, a];
    /* sinon : statut / résumé / raison de la mission ; bouton « Redemander à Mimmo » (préremplit) ou « Voir dans la réponse » */ };
  const lignes = [deMission(eBim, actionBim, etapeMissionChat(mission, 'cout')), deMission(ePlans, actionPlans, etapeMissionChat(mission, 'plans'))] as const;
  return <>
    {lignes.map(([e, a]) => <li …
```

`src/spaces/copilot/components/CopilotMessage.tsx`
```tsx
// AVANT
    <div className="copilot-message copilot-message--assistant" style={{ margin: '10px 0' }}>
      {decisionLimits.length > 0 && …
// APRÈS
    <div className="copilot-message copilot-message--assistant" style={{ margin: '10px 0' }}>
      {missionFil && etMaintenant.length >= 2 && <CopilotRenderBoundary label="Et maintenant ?"><EtMaintenantMission mission={missionFil} actions={etMaintenant} /></CopilotRenderBoundary>}
      {decisionLimits.length > 0 && …
```
(`missionFil` = mission la plus récente du fil ; bloc seulement sous SA réponse ; gestes de maquette retirés si
`CONVERGENCE_3D_SITE_ACTIF` est éteint.)

`src/spaces/copilot/components/DocumentsProjet.tsx`
```tsx
// AVANT
  if (!exploitable) return null;
  …
  const exporter = async (nature, format) => { … };
  …
    <div className="copilot-message-actions" aria-busy={…} aria-label="Documents du projet" …>
// APRÈS
  const exporter = async (nature, format) => { … };   // même corps, déplacé avant le retour anticipé
  useEffect(() => {
    const surDemande = (e: Event) => {
      const d = (e as CustomEvent<DemandeDocumentsProjet>).detail;
      if (!d || d.prise || !exploitable) return;
      d.prise = true;
      if (d.action === 'dossier-banque') void exporter('dossier_banque', 'pdf');
      else setFormulaire(true);
      racineRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    };
    window.addEventListener(EVENEMENT_DOCUMENTS_PROJET, surDemande);
    return () => window.removeEventListener(EVENEMENT_DOCUMENTS_PROJET, surDemande);
  });
  if (!exploitable) return null;
  …
    <div ref={racineRef} className="copilot-message-actions" aria-busy={…} aria-label="Documents du projet" …>
```

Nouveaux fichiers : `src/spaces/copilot/studio3d/missionLivree.ts` (pur), `src/spaces/copilot/studio3d/EtMaintenantMission.tsx`,
`src/spaces/copilot/studio3d/missionParcours1Front.test.ts` (9 tests).

## Tests et contrôles
- `npm test` : AVANT 2735 / 2719 / 0 échec (16 ignorés) → APRÈS **2744 / 2728 / 0 échec** (+9, aucun test existant modifié).
- `npx tsc -b` : 0 erreur. `npx vite build` : OK (3 min 1 s).
- ESLint sur les fichiers touchés : 2 erreurs DÉJÀ présentes sur `gh/main` (CopilotMessage.tsx l. 160 `Date.now()` dans un
  useMemo ; useParcours.ts l. 62 setState dans un effet), aucune nouvelle.

## Ce que verra Albé (même conversation d'essai, après déploiement du site)
- En tête de la réponse de la mission : « Et maintenant ? » — **Ouvrir la maquette 3D** · **Lancer les images et le film
  commandés** · **Télécharger le dossier banque** · **Compléter la brochure**.
- « Votre parcours · Images » : **3 sur 8 étapes faites** ; 1. Terrain fait (« AI0001 + AI0002 · Ascain — terrain de la
  mission »), 2. Programme fait (« … 12 logements retenus »), 3. Volume fait ; « Étape suivante : 4. Style & façades » ;
  Aperçu n'est plus bloqué (son bouton ouvre « Images & film pro » de la maquette, avec les bons).
- « Maquette 3D et coût travaux » et « Plans de principe cotés » : à faire, raison « Panne : … plusieurs parcelles … »,
  bouton « Redemander à Mimmo » qui écrit la demande dans la barre de saisie (à envoyer soi-même).

## Décisions pour Albé
1. Renommage limité à la carte du chat QUAND une maquette M07 est livrée ; ailleurs (Espace 3D du Studio, conversations
   sans mission) « BIM & coût des travaux » / « Plans d'architecte » restent (le Studio produit, lui, de vrais plans
   PDF / DXF). Généraliser ? (petit lot).
2. Le bloc « PARCOURS — FAIT FOI » que relit Mimmo côté serveur (copilot-chat) ne connaît pas encore la mission à la
   carte : Mimmo peut encore dire « choisissez le terrain » si on lui demande des images. Lot serveur à confier à l'agent
   de copilot-chat (même lecture : `progression_taches` + `maquette_3d` du fil).
3. Relancer M08 / M12 sur 2 parcelles échouera tant que la réunion des parcelles n'est pas disponible côté serveur pour
   les plans et la DPGF : la demande préremplie est honnête, mais le serveur doit suivre.
