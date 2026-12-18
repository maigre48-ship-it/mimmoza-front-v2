# PANNEAU-PLANS-1 — le panneau latéral hérite de la mission livrée (18/12/2026)

Lot SITE uniquement (`src/`). Aucune fonction Supabase touchée, aucune migration, aucun interrupteur serveur.
Base : `gh/main` = f7e0be04.

## 1. Constat (capture d'Albé, /mimmozia, 18/12 16 h)

Après la mission à la carte du 18/12 (Ascain, AI0001 + AI0002 ; M01, M03-M07, M08, M09, M12a, M12b, M13, M17, M18 livrés,
M13b remboursé), le fil du chat montre bien les plans de M08. Mais le **panneau de droite** (onglets « 1 Terrain · 2 Prog. ·
3 Volume · BIM € · Plans · 4 Style … ») disait :

- « BIM € » et « Plans » bloqués, « Plans d'architecte — Bloquée — Faites d'abord le volume 3D » ;
- puis la commande du Studio « Produire le dossier de plans » (texte violet sur fond vert foncé, quasi invisible),
  « Le Studio n'est pas ouvert… », « Dossiers de plans conservés — Aucun livrable conservé pour ce projet ».

## 2. État des lieux

- Le panneau (`JarvisDraftPanel.tsx` → `ParcoursPanneau` de `ParcoursGuide.tsx`) reçoit **le même `parcours`** que la carte
  « Votre parcours » du chat (`useParcours` de `CopilotChat.tsx`, qui applique déjà `heriterMission` de MISSION-PARCOURS-1).
- En revanche ses onglets « BIM € » et « Plans » viennent de `useEtapeBim` / `useEtapePlans` (`bimChat.ts`,
  `parcoursBim.ts`) qui **ignorent la mission** : « bloquée » tant que l'étape Volume n'est pas faite, et l'écran ne
  propose que la commande du Studio (`EcranPlansArchitecte.tsx`, `EcranBimCout.tsx`). La correction de MISSION-PARCOURS-1
  (`etapeMissionChat`) ne concernait que `EtapesBimChat.tsx` (carte du chat).
- Lecture seule de la base (SELECT) sur la conversation de la capture (`copilot_tool_calls` du message de la mission) :
  la sortie `mission_carte` porte bien `progression_taches` (identifiants `mc-…-M07`…), `data.maquette_3d.proposition`
  et les blocs `liste_documents` (PDF des plans, IFC, XLSX) / `apercu_plan` / `apercu_bim`. Rejouée hors ligne,
  `missionDuMessage` + `heriterMission` donnent **Terrain, Prog. et Volume faits**. Les cadenas « 2 Prog. / 3 Volume » de la
  capture ne se reproduisent donc pas avec le code de `main` : vraisemblablement un onglet ouvert avant le déploiement de
  MEP-57 (ancien code chargé). Le test 1 verrouille ce cas (forme exacte de la sortie du 18/12, chemins fictifs).
- Contraste : `.jarvis-dossier button { color:#5745a8 !important }` (JarvisDraftPanel.css) écrase le blanc de
  `.mzbim__btn.is-primaire` ; au survol, `.jarvis-dossier button:hover` remet en plus un fond lavande.

## 3. Ce qui change

1. **Onglets du panneau hérités de la mission** (`ongletMissionPanneau`, dans `missionLivree.ts` — aucune duplication :
   même `missionLivreeDesMessages`, mêmes `moduleLivre`, `etapeMissionChat`, `TITRE_COUT_MISSION`, `TITRE_PLANS_MISSION`) :
   - seulement si la mission a livré **M07 avec sa maquette dessinable** (sinon `null` → onglet d'avant à l'identique) ;
   - « BIM € » → **« Maquette 3D et coût travaux »** (modules M09, M12a, M12b) ; « Plans » → **« Plans de principe cotés »** (M08) ;
   - module livré → statut **fait**, résumé « Livré dans la mission : … », écran « ✓ Livré dans la mission » avec
     **« Voir dans la conversation »** (défile jusqu'au livrable dans la réponse de la mission) et un bouton
     **« Télécharger PDF / IFC / XLSX »** par fichier déjà listé dans la réponse (lien signé à la demande, comme
     `ListeDocuments`) ;
   - en dessous, l'écran du Studio inchangé sous l'intertitre **« Dossier complet par le Studio (sur le PC) »**
     (« Chiffrage détaillé par le Studio (sur le PC) » pour l'onglet coût), précédé de « Facultatif : … » ; plus jamais
     « bloquée » ;
   - maquette livrée mais module non commandé / non livré : « à faire » avec le résumé de la carte du chat
     (« Non commandé dans la mission — … demandez-le à Mimmo » / « Commandé … non livré (remboursé) ») ; un chiffrage ou des
     plans **déjà produits par le Studio gardent leur état** (fait, « à mettre à jour »), seul le titre change.
2. **Contraste** du bouton principal (« Produire le dossier de plans », « Voir dans la conversation ») dans le dossier de
   l'Espace 3D : texte blanc imposé, fond de la couleur de l'étape, survol compris. Blanc sur #0f766e = 5,5:1, sur #4d7c0f
   = 5,0:1 (WCAG AA ≥ 4,5:1) ; avant : violet #5745a8 sur #0f766e < 3:1.
3. **Repère de défilement** : `data-message-id` sur la bulle de réponse (`CopilotMessage.tsx`) pour viser la réponse de la
   mission (et pas une ancienne réponse au même titre).
4. Libellés longs des deux onglets sur deux lignes (classe `mz-parcours__onglet-libelle--long`) au lieu d'être tronqués.

Sans mission lisible dans le fil : **aucun changement** (onglets « BIM € » / « Plans », « Faites d'abord le volume 3D »,
écrans du Studio seuls) — testé (tests 4 et 8). Pas d'interrupteur : le changement ne s'applique qu'en présence d'une
mission à la carte ayant livré M07, comme MISSION-PARCOURS-1 (même règle que la carte du chat déjà en production).

## 4. AVANT / APRÈS

### `src/spaces/copilot/studio3d/JarvisDraftPanel.tsx`

AVANT
```tsx
  const etapePlansEcran = useEtapePlans(conversationId ?? null, parcours?.etapes.find((x) => x.cle === 'volume')?.statut ?? null); // BIM-10
…
      bim={{ etape: etapeBimEcran, ecran: <EcranBimCout conversationId={conversationId ?? null} />, plans: { etape: etapePlansEcran, ecran: <EcranPlansArchitecte conversationId={conversationId ?? null} /> } }}
```
APRÈS
```tsx
  const etapePlansEcran = useEtapePlans(conversationId ?? null, parcours?.etapes.find((x) => x.cle === 'volume')?.statut ?? null); // BIM-10
  // PANNEAU-PLANS-1 : mission à la carte du fil (null : onglets d'avant, à l'identique).
  const missionFil = useMemo(() => missionLivreeDesMessages(messages as never), [messages]);
  const ongletCout = ongletMissionPanneau(missionFil, 'cout', etapeBimEcran);
  const ongletPlans = ongletMissionPanneau(missionFil, 'plans', etapePlansEcran);
  const ecranBim = <EcranBimCout conversationId={conversationId ?? null} />;
  const ecranPlans = <EcranPlansArchitecte conversationId={conversationId ?? null} />;
…
      bim={{
        etape: ongletCout?.etape ?? etapeBimEcran,
        ecran: ongletCout ? <LivraisonMissionOnglet livraison={ongletCout.livraison} titreStudio={TITRE_STUDIO_COUT} couleur={ongletCout.etape.couleur}>{ecranBim}</LivraisonMissionOnglet> : ecranBim,
        plans: {
          etape: ongletPlans?.etape ?? etapePlansEcran,
          ecran: ongletPlans ? <LivraisonMissionOnglet livraison={ongletPlans.livraison} titreStudio={TITRE_STUDIO_PLANS} couleur={ongletPlans.etape.couleur}>{ecranPlans}</LivraisonMissionOnglet> : ecranPlans,
        },
      }}
```
(+ imports `missionLivreeDesMessages, ongletMissionPanneau, TITRE_STUDIO_COUT, TITRE_STUDIO_PLANS` et `LivraisonMissionOnglet`.)

### `src/spaces/copilot/studio3d/missionLivree.ts`

AVANT (interface et boucle de lecture)
```ts
  readonly carteMaquette: CarteMaquette3D | null;
}
…
      if (!estObj(b)) continue;
      if (b.type === 'progression_taches' && Array.isArray(b.etapes)) {
…
    carteMaquette: carte,
  };
```
APRÈS
```ts
  readonly carteMaquette: CarteMaquette3D | null;
  /** PANNEAU-PLANS-1 — fichiers déjà listés dans la réponse (blocs `liste_documents`), rangés par onglet. */
  readonly documents?: readonly DocumentMission[];
  /** PANNEAU-PLANS-1 — titres des blocs de livrables (listes de fichiers, aperçus) : repères de défilement par onglet. */
  readonly reperes?: readonly { readonly titre: string; readonly rubrique: RubriqueMission }[];
}
…
      if (!estObj(b)) continue;
      if (b.type === 'liste_documents' || b.type === 'apercu_plan' || b.type === 'apercu_bim') {
        lireBlocLivrable(b, documents, reperes);
        continue;
      }
      if (b.type === 'progression_taches' && Array.isArray(b.etapes)) {
…
    carteMaquette: carte,
    documents: documents.slice(0, 12), reperes: reperes.slice(0, 12),
  };
```
Ajouts en fin de fichier (nouveaux, sans équivalent avant) : `rubriqueLivrable`, `lireBlocLivrable`, `MODULES_ONGLET`,
`TITRE_LIVRE_MISSION`, `TITRE_STUDIO_PLANS`, `TITRE_STUDIO_COUT`, `ongletMissionPanneau`, `allerAuLivrableMission`.

### `src/spaces/copilot/studio3d/bim/Bim.css`

AVANT
```css
.mzbim__btn.is-primaire { background: var(--etape); border-color: var(--etape); color: #fff; }
```
(écrasé dans le dossier par `.jarvis-dossier button { color:#5745a8 !important }` et `:hover { background:#eee8ff }`)

APRÈS (règle inchangée + ajout en fin de fichier)
```css
.jarvis-dossier .mzbim__btn.is-primaire,
.jarvis-dossier .mzbim__btn.is-primaire:hover,
.mzia-fen3d .mzbim__btn.is-primaire,
.mzia-fen3d .mzbim__btn.is-primaire:hover { background: var(--etape) !important; border-color: var(--etape) !important; color: #fff !important; }
.jarvis-dossier .mzbim__btn.is-primaire *,
.mzia-fen3d .mzbim__btn.is-primaire * { color: #fff !important; }
.mzbim__btn.is-primaire:hover:not(:disabled) { filter: brightness(1.08); }
.mzbim__btn.is-primaire:focus-visible { outline: 2px solid #0f172a; outline-offset: 2px; }
```

### `src/spaces/copilot/studio3d/ParcoursGuide.tsx`

AVANT
```tsx
    <span className="mz-parcours__onglet-libelle" aria-hidden="true">{x.libelleCourt}{x.aRefaire ? ' ↻' : ''}</span>
```
APRÈS
```tsx
    <span className={`mz-parcours__onglet-libelle${x.libelleCourt.length > 12 ? ' mz-parcours__onglet-libelle--long' : ''}`} aria-hidden="true">{x.libelleCourt}{x.aRefaire ? ' ↻' : ''}</span>
```
(+ `ParcoursGuide.css` : règle `.mz-parcours__onglet-libelle--long`, retour à la ligne, 9,5 px.)

### `src/spaces/copilot/components/CopilotMessage.tsx`

AVANT
```tsx
    <div className="copilot-message copilot-message--assistant" style={{ margin: '10px 0' }}>
```
APRÈS
```tsx
    <div className="copilot-message copilot-message--assistant" data-message-id={message.id} style={{ margin: '10px 0' }}>
```

### Nouveaux fichiers
- `src/spaces/copilot/studio3d/bim/LivraisonMissionOnglet.tsx` — bloc « Livré dans la mission » + intertitre du Studio.
- `src/spaces/copilot/studio3d/panneauPlans1Front.test.ts` — 8 tests.
- `src/spaces/copilot/studio3d/__fixtures__/supabase-vide.panneau-plans-1.ts` — client vide pour le rendu sous Node.

## 5. Tests

- `npm test` : **2764 / 2748 réussis / 0 échec** (16 ignorés), base ≈ 2756 / 2740 / 0 → +8 (panneauPlans1Front).
  Aucun test existant modifié.
- `npx tsc -b` : 0 erreur.
- `npx vite build` : OK (4424 modules, 3 min ; `dist` supprimé).
- `eslint` sur les fichiers touchés : seules restent 4 erreurs `react-hooks/set-state-in-effect` **déjà présentes** dans
  `JarvisDraftPanel.tsx` (lignes non modifiées).

## 6. Ce que verra Albé

Sur la conversation de la mission du 18/12 (recharger la page après déploiement) :
- onglets **1 Terrain ✓ · 2 Prog. ✓ · 3 Volume ✓ · Maquette 3D et coût travaux ✓ · Plans de principe cotés ✓ · 4 Style …** ;
- onglet « Plans de principe cotés » : « Fait — Livré dans la mission : Plans de principe cotés. », bloc « ✓ Livré dans la
  mission » (M08), boutons **Voir dans la conversation** et **Télécharger PDF · Plans de principe cotés (3 planches)** ;
  puis « Dossier complet par le Studio (sur le PC) — Facultatif : … » et l'écran du Studio (format, bouton **Produire le
  dossier de plans** désormais lisible : blanc sur vert foncé) ;
- onglet « Maquette 3D et coût travaux » : M09, M12a, M12b livrés, **Télécharger IFC** et **Télécharger XLSX**, puis le
  chiffrage détaillé du Studio.
Sans mission à la carte dans la conversation : rien ne change.

## 7. Décisions pour Albé

- L'onglet « Maquette 3D et coût travaux » regroupe M09 (IFC), M12a et M12b : un seul livré suffit à le marquer « fait ».
- Si le panneau est en plein écran, « Voir dans la conversation » défile dans le fil masqué : repasser en vue côte à côte
  (comportement voulu simple ; à revoir si gênant).
- Le PDF des plans est téléchargé (lien signé 1 h), comme le bouton de la réponse ; pas d'aperçu dans le panneau.
