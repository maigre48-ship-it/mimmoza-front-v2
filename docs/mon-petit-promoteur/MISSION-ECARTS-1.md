# MISSION-ECARTS-1 — écarts de la mission d'essai d'Albé (18/12/2026)

Mission de production : Ascain, parcelles 64065000AI0001 + AI0002, « 12 logements collectifs en R+1, foncier 100 000 €,
marge visée 10 % », 13 modules nommés dans la phrase. Conversation 5b47c459-…, mission mc-ac2f695a-…
Base : gh/main 2a9a0c05. Branche : `mission-ecarts-1`. Un seul interrupteur nouveau, ÉTEINT par défaut :
`COPILOT_RECAP_REMISE_PACK` (point 5 — nécessaire pour ne pas changer les empreintes figées mep-27/mep-28). Aucune
migration, aucun golden ni fixture touché, aucun test existant modifié.

## État des lieux (lu en base de production, lecture seule)

| Point | Cause trouvée |
|---|---|
| 1. Devis incohérent | (a) le serveur ignorait la liste des modules de la phrase : « proposer » ne cochait que pack Faisabilité + dossier banque + brochure (8 modules, **1 190 jetons**) ; le modèle a ensuite invité à « cocher M07, M08, M09, M10, M14 et vues souhaitées » (codes faux, images non demandées). Albé a coché à la main → validation de **14 modules / 11 830 jetons** (M14 6 vues par défaut = 7 390, M15 = 1 490). (b) Au rechargement, le configurateur reprenait sa sélection de DÉPART et réaffichait « Total : 1 190 jetons » et « Valider la mission » sous une mission déjà validée à 11 830. Le calcul du total, lui, était juste (même `devis` pour l'affichage et pour Valider). |
| 2. Synthèse financière non affichée | Contrat des blocs : titre ≤ 120 caractères. Titre produit : « Bilan promoteur au prix d’acquisition saisi, comparé à la charge foncière admissible — 12 logements souhaités — tous les logements au prix du libre (mixité sociale à vérifier) » = **175** → `texte trop long (175 > 120)` → tout le bloc refusé. Reproduit sur le bloc réel de copilot_tool_calls ff752070. |
| 3. « collectif R+2 » | Le barème n'a que `collectif_r2` (« jusqu’à R+2 ») et `collectif_r4`. 2 niveaux → `collectif_r2` : ligne correcte (la plus proche, il n'y a pas de ligne R+1), mais libellé « collectif R+2 ». |
| 4. « avant le 15/12/2026 » le 18/12 | dvf-comparables-v1 garde l'étude **7 jours** en cache (api_cache) avec la date du calcul ; relue le 18/12, la phrase du décalage gardait le 15/12. |
| 5. Remise du pack | Le récapitulatif listait « Identification foncière et cadastre : 71 jetons » sans dire pourquoi 71 et non 90. |
| 6. Parcours FAIT FOI (ajout du coordinateur) | Le bloc serveur ne lisait que conception / 3D préparée / rendus, pas la mission à la carte livrée → « choisissez le terrain » possible après la mission. |

## Point 1 — devis = ce qui est demandé ; total affiché = total réservé

Nouveau `copilot-chat/agent/modules-demandes.ts` (pur) : lit le message REÇU (`ctx.message_utilisateur`, jamais l'entrée du modèle) ; au moins 2 modules nommés → `proposer` coche exactement ces modules + prérequis obligatoires (dans la grille et avec les « impossibles ici » du devis). Visuels (M14/M15/M16) seulement s'ils sont nommés ; « sans film / pas d'images » l'emporte ; « pack … » nommé, un seul module, question ou validation : sélection d'avant. Note au modèle : modules cochés, refus (M02 sans plan), « visuels non cochés, ne l'invite pas à les ajouter », « libellés, jamais de code ».

AVANT (`mission-carte.ts`, réel) :
```ts
    const selection = operation === 'devis' && Array.isArray(input.modules)
      ? input.modules.filter((x): x is string => typeof x === 'string')
      : cmd ? cmd.selection
      : doc ? doc.selection
      : selectionDuPack(...);
```
APRÈS :
```ts
    const nommes = operation === 'proposer' && !cmd ? selectionNommee(modulesNommesDansMessage(ctx.message_utilisateur), (sel) => {
      const oN = options(grilleDe(sel));
      return { impossibles: oN.impossibles, ...('grille' in oN && oN.grille ? { grille: oN.grille } : {}) };
    }) : null;
    const selection = operation === 'devis' && Array.isArray(input.modules) ? ...
      : cmd ? cmd.selection
      : nommes ? nommes.selection
      : doc ? doc.selection
      : selectionDuPack(...);
```
Site — nouveau `src/spaces/copilot/rendu/validationsMission.ts` (validations du fil par missionId, lues par `lireValidation`, le lecteur du serveur), fourni par `CopilotChat.tsx`.

AVANT (`ConfigurateurMission.tsx`) :
```tsx
  const [selection, setSelection] = useState<CodeModule[]>(() => bloc.selection.filter(...));
  const [phase, setPhase] = useState<...>(bloc.statut === 'validee' ? 'envoyee' : 'choix');
  ...
  <strong>Total : {jetons(devis.total_jetons)}</strong>
  {phase === 'envoyee' && <p ...>Mission validée : Mimmo exécute les modules un par un.</p>}
```
APRÈS :
```tsx
  const validee = useContext(ValidationsMissionDuFil).get(bloc.missionId) ?? null;
  const [selection, setSelection] = useState<CodeModule[]>(() => (validee ? validee.selection : bloc.selection).filter(...));
  const [phase, setPhase] = useState<...>(validee || bloc.statut === 'validee' ? 'envoyee' : 'choix');
  const totalAffiche = validee ? validee.totalJetons : devis.total_jetons;
  ...
  <strong>{validee ? 'Total réservé' : 'Total'} : {jetons(totalAffiche)}</strong>
  {phase === 'envoyee' && <p ...>{validee ? `Mission validée : N module(s), X jetons (Y € HT) réservés — <module prix> · …` : 'Mission validée : Mimmo exécute les modules un par un.'}</p>}
```
Sans validation dans le fil : HTML identique (testé).

## Point 2 — synthèse financière affichée

AVANT (`mission-carte-reels.ts`) : `titre: \`…${mixiteEnTete ? SUFFIXE_TITRE_MIXITE : ''}\`.slice(0, 200)` (175 caractères → bloc refusé).
APRÈS : `titre: titreSyntheseM13(…même texte…)` — titre ≤ 120 rendu tel quel ; sinon libellés de tête raccourcis, puis « — mixité sociale à vérifier », puis coupure « … ». Ascain : « Bilan au prix d’acquisition saisi — 12 logements souhaités — mixité sociale à vérifier ». La mixité reste le 1er avertissement.

AVANT (`comparaisonPrixFoncier`, inatteignable) : « même avec un terrain gratuit, la marge cible de 10 % du CA HT n’est pas atteinte ».
APRÈS : « marge cible de 10 % du CA HT inatteignable même avec un terrain gratuit (charge foncière admissible : 0 € HT) » ; résumé : « … charge foncière admissible 0 € HT — marge cible de 10 % inatteignable même avec un terrain gratuit. » Montants inchangés (CA 2 978 480, coût 2 792 871, marge 185 609, 6,23 %).

## Point 3 — ligne du barème selon les niveaux réels

Tableaux du barème NON modifiés, typologie choisie inchangée. Le barème n'a pas de ligne « collectif R+1 » : 2 niveaux → ligne la plus proche « collectif jusqu’à R+2 » (`collectif_r2`, déjà retenue), désormais DITE comme telle.
AVANT (`mission-coherence-1.ts`, `lireCoutBareme`) : source « barème Mimmoza (get_couts_construction) : collectif R+2, gamme standard, zone B1, indexé BT01, ordre de grandeur à confirmer par devis ».
APRÈS (1 ou 2 niveaux) : même texte + « — programme R+1 (2 niveaux) : ligne « collectif jusqu’à R+2 », la plus proche, le barème n’ayant pas de ligne collectif R+1 » (`precisionLigneBareme`). 3 niveaux et plus, ou niveaux inconnus : source d'avant à l'identique. `avecCoutBaremeM13` passe les niveaux du programme (`niveauxDuProgramme`).

## Point 4 — date du jour dans l'étude de marché

Nouveau module léger `_shared/marche/etudeAuJour.ts` (`etudeAuJour` / `etudeDvfAuJour`, purs ; pas d'import du moteur etudeMarche.ts dans copilot-chat, règle MARCHE-1) : recalcule `decalage` (date, mois), la phrase « Décalage de publication … avant le JJ/MM/AAAA » et la mention de la synthèse ; ventes, médianes, période inchangées ; même jour : même objet.
AVANT (`dvf-comparables-v1/handler.ts`) : `etude = cached.etude;`
APRÈS : `etude = etudeAuJour(cached.etude as EtudeMarcheDvf, new Date().toISOString().slice(0, 10));`
Et côté chat (protège aussi tant que dvf-comparables-v1 n'est pas redéployé) — AVANT (`index.ts`, `toolDvfComparables`) : `annoterEtudeAncrage(await callInternalFunction(dedicated, body), ancrage)` ; APRÈS : `annoterEtudeAncrage(etudeDvfAuJour(await callInternalFunction(dedicated, body), <aujourd’hui>), ancrage)`.

## Point 5 — remise du pack dans le récapitulatif

AVANT (`_shared/mission-carte/recapitulatif.ts`) : `Devis : … réservés. Débité : …. Rendu à la clôture : ….` puis les débits.
APRÈS : ligne ajoutée — **interrupteur `COPILOT_RECAP_REMISE_PACK`, ÉTEINT par défaut** (seule la valeur « actif », secret individuel ou liste COPILOT_INTERRUPTEURS) et seulement si un pack s'applique ; éteint : récapitulatif d'avant à l'octet (empreintes mep-28 inchangées) : « Remise du Pack Faisabilité : ses modules coûtent 1190 jetons au lieu de 1500, prix du pack réparti entre eux au prorata — chaque module est compté une fois, à son prix remisé (Identification foncière et cadastre 90 → 71, Urbanisme et PLU 190 → 151, …) ; économie : 310 jetons. »

## Point 6 — le parcours FAIT FOI hérite de la mission livrée

Nouveau `copilot-chat/agent/parcours-mission.ts` (pur), mêmes règles que le site (MISSION-PARCOURS-1, `missionLivree.ts`) : lit la sortie de `mission_carte` (progression `mc-<uuid>-Mxx`, `data.maquette_3d` : parcelles, commune, `programme.nb_logements`, bons M14/M15). Terrain (M01 livré ou maquette), programme (M06), volume (M07 + maquette) considérés faits — seulement s'ils manquent. Consigne ajoutée sous le bloc : « Ne redemande JAMAIS le terrain… Images et film DÉJÀ COMMANDÉS … : « Ouvrir la maquette 3D » puis « Images & film pro » — aucun nouveau devis ».
`index.ts` (`buildParcoursBlock`) : lecture en plus (nom de l'outil via `OUTIL_SORTIES_A_LA_CARTE`, pour garder le câblage de l'interrupteur CONFIG-1 localisé à 8 lignes) des 3 dernières sorties `mission_carte` réussies (copilot_tool_calls, même conversation, même utilisateur). `parcours-chat.ts` : `sourcesServeur` passe par `heriterMissionServeur`, `blocParcoursServeur` ajoute la consigne. Sans mission lisible : bloc identique (testé).

## Tests

- `supabase/functions/copilot-chat/agent/mission-ecarts-1.test.ts` : 10 tests (message exact d'Albé, outil réel « proposer », titre de production refusé AVANT / affiché APRÈS, inatteignable, barème R+1, étude du 15/12 relue le 18/12, remise du pack) — 9/9.
- `supabase/functions/copilot-chat/agent/parcours-mission.test.ts` : 4 tests (sortie de production, bloc FAIT FOI, identique sans mission, pas d'écrasement) — 4/4.
- `src/spaces/copilot/rendu/missionEcarts1Front.test.ts` : 3 tests (validations du fil, HTML d'avant sans validation, configurateur validé « Total réservé ») — 3/3.
- `npm test` : 2738 / 2722 / 0 (base 2735 / 2719 / 0, +3).
- `npx tsc -b` : 0 erreur. `npx vite build` : OK.
- Tests des fonctions (476 fichiers) : 3367 tests, rouges = les connus seulement (SQL/PGlite, Deno, interior-architect, extractionPdf, agent-action-envoyer, C9, MM5 déjà rouge sur gh/main) + TODO.

## Déploiement (à faire par Albé)

- copilot-chat (verify_jwt = false) : `node scripts/preparer-deploiement.mjs copilot-chat` → « copie 332 fichiers, 3926195 octets » (plafond 4 000 000 ; marge ≈ 74 Ko).
- dvf-comparables-v1 (verify_jwt = false) : `node scripts/preparer-deploiement.mjs dvf-comparables-v1` → « copie 11 fichiers, 59907 octets ».
- Site (Vercel) : CopilotChat, ConfigurateurMission, validationsMission.
- etudeMarche.ts n'est pas modifié : market-study-* inchangés.
- Pour voir la ligne de remise du pack : secret `COPILOT_RECAP_REMISE_PACK=actif` (ou l'ajouter à COPILOT_INTERRUPTEURS) ; empreintes mep-28 à refaire alors (commit « À VALIDER PAR ALBÉ »).

## Ce que verra Albé

- Même phrase : configurateur avec ses 13 modules cochés (Lecture du plan refusée faute de plan, dit), sans images ni film ; le total affiché est celui que Valider réserve.
- Après rechargement : configurateur « validé », « Total réservé : 11 830 jetons », plus de bouton Valider.
- Bilan M13 affiché (synthèse financière) avec « marge cible de 10 % … inatteignable même avec un terrain gratuit ».
- Coût des travaux : « … collectif R+2, … — programme R+1 (2 niveaux) : ligne « collectif jusqu’à R+2 », la plus proche, le barème n’ayant pas de ligne collectif R+1 ».
- Étude de marché : « … avant le 18/12/2026 » (date du jour).
- Récapitulatif : une ligne explique la remise du pack (après allumage de COPILOT_RECAP_REMISE_PACK).
- « Je veux les images » après la mission : Mimmo renvoie à la maquette 3D › Images & film pro, bons déjà commandés, sans redemander le terrain.

## Décisions pour Albé

1. Pré-cochage d'après la phrase sans interrupteur (correctif d'un défaut) — à mettre derrière un interrupteur si vous préférez.
2. M14 coché à la main garde 6 vues par défaut (7 390 jetons) : réduire le défaut à 1 vue ? (non changé ici).
3. Fusion : `CopilotChat.tsx` est aussi modifié par mission-parcours-1 (imports et provider à concilier). `mission-plans-maquette.ts` non touché.
