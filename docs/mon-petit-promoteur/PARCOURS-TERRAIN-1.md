# PARCOURS-TERRAIN-1 — l'étape 1 « Terrain » reprend la parcelle déjà trouvée dans le chat

Branche `parcours-terrain-1`, partie de la production **1d7ffa5e** (MEP 29). Rien poussé, déployé ni appliqué ; aucune Edge Function touchée.

## Défaut (essai du 14/12/2026)

« Je veux étudier la faisabilité d'un projet de logements sur la parcelle AP0350 à Ascain (64310) » → le chat résout
64065000AP0350 (1 487 m², carte « Situer le bien »), puis la carte « Votre parcours · Images » affiche
« 1. Terrain — À faire » avec un champ **vide** « Adresse, ou parcelle(s) : 64065000AI0001 et 2 ». Albé doit ressaisir la parcelle.

## Cause

L'étape 1 est rendue par `ReglageTerrain` (`src/spaces/copilot/studio3d/EtapesTerrainProgramme.tsx`), appelée par
`reglageDeLEtape` (`ReglagesParcours.tsx`) depuis la carte du chat (`CopilotChat.tsx`) et le panneau Espace 3D
(`JarvisDraftPanel.tsx`). Elle reçoit déjà les messages du fil (`p.messages`), mais :
- le champ démarrait toujours vide (`useState('')`) ;
- l'étape ne passe « Fait » que par la parcelle **retenue** (localStorage `parcelleRetenue`, parcours photo/GPS), une 3D
  préparée ou une mission de conception (`parcoursEcran.ts`) ; les sorties des outils `get_parcelle_depuis_adresse` /
  `get_etude_parcelle` (données de la carte « Dossier de décision / Situer le bien ») n'étaient lues par personne côté parcours.

## Correctif (3 fichiers modifiés, 2 fichiers de tests ajoutés)

1. `src/lib/studio/parcoursTerrain.ts` (code pur) — ajout de :
   - `parcelleConnueDuFil(messages)` : parcelle la plus **récente** lue dans les **sorties d'outils réussies** (jamais dans le texte)
     `get_etude_parcelle`, `get_parcelle_depuis_adresse` (`data.parcelle`) et `get_parcel_summary` (`data` à plat) ; IDU 14
     caractères validé (2A/2B compris), surface arrondie, commune ; une surface/commune manquante n'est complétée que par un
     appel plus ancien sur la **même** parcelle ;
   - `libelleParcelleConnue(p)` → « 64065000AP0350, 1 487 m² » ;
   - `messageConfirmerParcelleConnue(p)` → « Je confirme mon terrain : parcelle 64065000AP0350 (1 487 m² cadastraux, Ascain),
     déjà trouvée dans cette conversation. Retiens ce terrain pour le projet, puis enchaîne ici, dans le chat, sur l'étape 2 — Programme & conception. »
     (même forme que la confirmation par la carte, `messageAssietteCarte`).
2. `EtapesTerrainProgramme.tsx` — `ReglageTerrain` reçoit `parcelleConnue` : champ pré-rempli (modifiable) avec l'IDU ; tant que
   le champ désigne cette parcelle, le bouton principal devient « Confirmer cette parcelle (64065000AP0350, 1 487 m²) » (à la place
   de « Envoyer à Mimmo », un seul bouton par action) ; « Choisir sur la carte » est gardé (centré sur la parcelle dans le
   panneau) ; note d'avertissement : la parcelle sous le point d'adresse ne prouve pas le périmètre de toute la propriété.
   Rien n'est envoyé sans clic. Étape déjà faite : comportement inchangé (champ vide, rien proposé).
3. `ReglagesParcours.tsx` — une ligne : `parcelleConnue={parcelleConnueDuFil(p.messages)}` passée à `ReglageTerrain`.

### AVANT / APRÈS

`ReglagesParcours.tsx` — `reglageDeLEtape`
```tsx
// AVANT
  if (e.reglage === 'terrain') return <ReglageTerrain key={`terrain-${String(ouvert ? p.ouvert?.jeton : 0)}`} onSend={p.onSend} conversationId={p.conversationId}
    carteDisponible={!p.dansLeChat} onOuvrirCarte={p.onOuvrirCarte} fait={e.statut === 'fait'} ouvert={ouvert} carteOuverte={ouvert && !!p.ouvert?.carte} />;
// APRÈS
  if (e.reglage === 'terrain') return <ReglageTerrain key={`terrain-${String(ouvert ? p.ouvert?.jeton : 0)}`} onSend={p.onSend} conversationId={p.conversationId}
    carteDisponible={!p.dansLeChat} onOuvrirCarte={p.onOuvrirCarte} fait={e.statut === 'fait'} ouvert={ouvert} carteOuverte={ouvert && !!p.ouvert?.carte}
    parcelleConnue={parcelleConnueDuFil(p.messages)} />;
```
(+ import `parcelleConnueDuFil` depuis `@/lib/studio/parcoursTerrain`.)

`EtapesTerrainProgramme.tsx` — état du champ
```tsx
// AVANT
  const [saisie, setSaisie] = useState('');
// APRÈS
  const [saisie, setSaisie] = useState(!fait && parcelleConnue ? parcelleConnue.idu : '');
  const [saisieTouchee, setSaisieTouchee] = useState(false);
  useEffect(() => { if (!fait && !saisieTouchee && parcelleConnue) setSaisie(parcelleConnue.idu); }, [parcelleConnue?.idu]);
```

`EtapesTerrainProgramme.tsx` — bouton principal
```tsx
// AVANT
      <button type="button" style={STYLE_PRIMAIRE} disabled={!message} onClick={envoyer}><Send size={12} aria-hidden="true" /> Envoyer à Mimmo</button>
// APRÈS
      {proposee
        ? <button type="button" style={STYLE_PRIMAIRE} onClick={confirmerConnue}>Confirmer cette parcelle ({libelleParcelleConnue(proposee)})</button>
        : <button type="button" style={STYLE_PRIMAIRE} disabled={!message} onClick={envoyer}><Send size={12} aria-hidden="true" /> Envoyer à Mimmo</button>}
```
avec `proposee = !fait && parcelleConnue && saisie (sans espaces, en capitales) === parcelleConnue.idu ? parcelleConnue : null` et
`confirmerConnue = () => onSend(messageConfirmerParcelleConnue(proposee))` ; Entrée dans le champ confirme aussi quand la parcelle est proposée.

`EtapesTerrainProgramme.tsx` — note sous le champ
```tsx
// AVANT
      : 'Plusieurs parcelles = une assiette. Mimmo les retrouve, vous les fait confirmer ici, puis passe à l’étape 2.'}
// APRÈS
      : proposee
        ? `Parcelle trouvée dans la conversation${proposee.commune ? ` (${proposee.commune})` : ''}. Attention : la parcelle sous le point d’adresse ne prouve pas le périmètre de toute la propriété. Si le terrain compte plusieurs parcelles, choisissez l’assiette sur la carte ou modifiez le champ.`
        : 'Plusieurs parcelles = une assiette. Mimmo les retrouve, vous les fait confirmer ici, puis passe à l’étape 2.'}
```

## Ce qui change à l'écran

Carte « Votre parcours » sous la réponse, après résolution de AP0350 :
- « 1. Terrain — À faire » (l'étape n'est **pas** validée d'office) ;
- champ pré-rempli « 64065000AP0350 » ;
- bouton violet « Confirmer cette parcelle (64065000AP0350, 1 487 m²) » ; « Choisir sur la carte » à côté ;
- note : « Parcelle trouvée dans la conversation (Ascain). Attention : la parcelle sous le point d'adresse ne prouve pas le périmètre de toute la propriété… ».
Un clic envoie la confirmation à Mimmo, qui retient le terrain et enchaîne sur l'étape 2. Si Albé modifie le champ, le bouton
redevient « Envoyer à Mimmo ». Sans parcelle connue, ou étape déjà faite : affichage strictement identique à avant.

## Tests

- Nouveaux : `src/lib/studio/parcoursTerrainConnue.test.ts` (5 tests, fonction pure) et
  `src/spaces/copilot/studio3d/parcoursTerrain1.test.ts` (2 tests de rendu react-dom/server) : **7/7**.
- `src/lib/studio/*.test.ts` : **249/249** (244 existants + 5 nouveaux).
- `src/spaces/copilot/studio3d/*.test.ts` : **550 réussis / 554** (avant : 548 / 552) — 1 échec **préexistant et identique**
  (`intentionPrevisualisation.test.ts` importe `vitest`, absent du lanceur node:test) + 3 ignorés, comme sur 1d7ffa5e.
- Aucune assertion existante modifiée.
- `tsc` (options de `tsconfig.app.json`) sur les 3 fichiers modifiés : **0 erreur**.

Commande (VM Linux ; sous Windows ne pas poser `ESBUILD_MODULE`) :
`node --import ./scripts/crochets-tests.mjs --test src/lib/studio/parcoursTerrainConnue.test.ts src/spaces/copilot/studio3d/parcoursTerrain1.test.ts`

## Limites

- Le clic n'est pas simulé (rendu serveur) : le message envoyé est testé dans la fonction pure.
- La confirmation passe par Mimmo (message), comme la confirmation par la carte : l'étape passe « Fait » quand Mimmo a retenu le terrain.
- Le résumé de l'étape (« Parcelle ou assiette de plusieurs parcelles, à choisir avec Mimmo. », `src/lib/studio/parcours.ts`) n'est pas modifié.

## Fichiers communs avec CHAT-COHERENCE-1

Aucun : `CopilotChat.tsx`, `CopilotMessage.tsx`, `dossier/**`, `parcoursEcran.ts` (règle d'affichage `ancreCarteParcours`) ne sont pas touchés.
Le parcours lit seulement, en lecture seule, les mêmes sorties d'outils que la carte « Dossier de décision ».
