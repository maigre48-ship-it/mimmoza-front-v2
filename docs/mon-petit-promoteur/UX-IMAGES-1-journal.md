# UX-IMAGES-1 — journal (03/12/2026)

Branche `ux-images-1` partie de `main` a80acb32 (mise en production 7). Aucun push, aucun déploiement, aucune migration.
`supabase/functions/copilot-chat/` **non modifié** (un autre agent y travaille) ; `CarteCommandeImage.tsx`,
`src/lib/studio/commandeImage*`, `plans-navigateur/**`, `CartePlanReconnu*` non touchés.

Ordre traité : 8, 7, 6, nom d'outil brut, 1, 5, 3, 4, 2.

---

## 8 — Le chat saute en bas à chaque mise à jour

Cause : `components/CopilotChat.tsx` défilait en bas à CHAQUE changement de `messages` (y compris la carte de progression mise à jour en place).

AVANT
```tsx
useEffect(() => {
  scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
}, [messages]);
```
APRÈS
```tsx
const enBasRef = useRef(true);                    // relevé à chaque défilement de l'utilisateur (donc AVANT le changement)
const signatureRef = useRef<SignatureFil | null>(null);
useEffect(() => { /* écouteur 'scroll' : enBasRef.current = estEnBas(el) */ }, []);
useEffect(() => {
  const apres = signatureFil(currentConversationId ?? null, messages);
  const changement = changementFil(signatureRef.current, apres);
  signatureRef.current = apres;
  const el = scrollRef.current;
  if (!el || !doitSuivreLeBas(changement, enBasRef.current, apres)) return;
  el.scrollTo({ top: el.scrollHeight, behavior: 'auto' });
  enBasRef.current = true;
}, [messages, currentConversationId]);
```
Règles (module pur `components/defilementChat.ts`) : nouvelle conversation / premier chargement → en bas ; nouveau message → en bas
seulement si l'utilisateur y était, ou si c'est SON envoi ; mise à jour en place → jamais, sauf la réponse de Mimmo en cours
d'écriture quand l'utilisateur est déjà en bas (il ne perd rien). Saut immédiat (`auto`) : une animation émettrait des positions
intermédiaires « pas en bas » et ferait perdre le suivi.

## 7 — Le panneau de droite remonte tout seul pendant le suivi du rendu

Cause : `FilmVisitePanel.tsx` (effet sur `jetonCommande`) et `FicheProjet3D.tsx` (StyleFiche, effet sur `jeton`) font
`scrollIntoView` ; quand le composant est REMONTÉ pendant le suivi (rendu/fiche relus), sa mémoire du dernier jeton repart
de 0 et le même vieux jeton refait défiler en haut.

AVANT (FilmVisitePanel)
```tsx
} else setFeuille(null);
racine.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
```
APRÈS
```tsx
const fraiche = demandeDeDefilementFraiche({ jeton: jetonCommande, dejaTraite: precedentJeton, emiseLe: commande.emiseLe, maintenant: Date.now() });
if (fraiche) racine.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
```
AVANT (FicheProjet3D)
```tsx
if (controle && ouverte && jeton > 0) section.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
```
APRÈS
```tsx
const frais = demandeDeDefilementFraiche({ jeton, dejaTraite: jetonDefile.current, emiseLe: habillage?.emiseLe, maintenant: Date.now() });
jetonDefile.current = jeton;
if (frais) section.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
```
Les demandes portent désormais leur date (`emiseLe`, champ facultatif ajouté à `CommandeRendu` et `EtatHabillage`), posée au
clic par `JarvisDraftPanel` et `CopilotChat` ; plus de 2 s après → ancienne → pas de défilement. Module pur `studio3d/defilementPanneau.ts`.
Hypothèse NON corrigée (à vérifier à la main) : `JarvisDraftPanel` remet l'étape affichée sur l'étape courante quand
`parcours.courante` change (ex. aperçu qui démarre) ; le contenu du panneau change alors de hauteur.

## 6 — L'orbe « Je vous écoute… » recouvre la zone de saisie (panneau de droite ouvert)

Cause : la marge gauche de la saisie est centrée (`(100% − largeur max)/2`) ; quand l'espace de travail s'ouvre, la colonne du
chat rétrécit et la marge tombe à 16 px, sous l'orbe (absolue, 80 px, en bas à gauche, ≥ 1280 px).

AVANT (`theme/mpp-chat.css`) : rien pour ce cas.
APRÈS
```css
@media (min-width: 1280px) {
  .mzia-page.is-chatting .copilot-chat--jarvis .copilot-composer,
  .mzia-page.is-chatting .copilot-chat--jarvis .copilot-chat__disclaimer {
    padding-left: max(112px, calc((100% - var(--mpp-conversation-max)) / 2));
  }
}
```

## Nom d'outil interne visible (« mission_carte · En cours… »)

AVANT (`CopilotToolCallCard.tsx`)
```tsx
const label = libelleEtapeAgent(call.name, call.input, call.output) ?? TOOL_LABELS[call.name] ?? call.name;
```
APRÈS
```tsx
const label = libelleOutil(call.name, call.input, call.output);
```
`lib/libellesOutils.ts` : table française de TOUS les outils relevés dans `copilot-chat` le 03/12 (≈ 110 noms, dont
`mission_carte` → « Mission à la carte »), repli par famille (`studio_` → « Travail dans le Studio », `get_` → « Consultation de
données »…), puis « Étape de travail de Mimmo ». Statut inconnu : plus affiché brut. Même règle pour la liste d'outils de l'orbe
(`MimmozIAPage.tsx`, `deriveActiveTools`). Les fins de ligne CRLF d'origine de `CopilotToolCallCard.tsx` sont conservées.

## 1 — Lancement bloqué tant que les 3 thèmes d'habillage ne sont pas choisis

AVANT (`FilmVisitePanel.tsx`)
```tsx
if (!habillageComplet(habillage)) { …; setMessage('Habillez d’abord le projet : …'); return; }
…
<button className="mzia-rendu__lancer" disabled={lancement || terrainManquant || !habillageComplet(habillage)}>
  {… habillageComplet(habillage) ? 'Lancer' : 'Habillez le projet pour lancer'}
```
APRÈS
```tsx
const { habillage: habillageLance, parDefaut } = habillageAvecDefauts(habillage, new Date().toISOString());
… if (parDefaut.length) deleguerParDefaut(parDefaut);           // mêmes traces que « Laisser Mimmo choisir »
… fiche: ficheAvecHabillage(avecDessin.travail.fiche, habillageLance)
{phraseParDefaut && <p role="note">{phraseParDefaut}</p>}       // « Mimmo choisit par défaut : « Déco des pièces » et … »
<button disabled={lancement || terrainManquant} title={terrainManquant ? 'Confirmez d’abord l’emplacement du terrain (ci-dessus).' : undefined}>
  {… terrainManquant ? 'Confirmez le terrain pour lancer' : 'Lancer'}
```
- `src/lib/studio/habillageProjet.ts` : AJOUT de `habillageAvecDefauts` et `phraseHabillageParDefaut` (purs) ; `habillageComplet` /
  `gardeHabillage` inchangés (le serveur les utilise).
- `CarteHabillageProjet.tsx` : hook `useDeleguerParDefaut` (trace + commande Studio, comme le bouton) ; thème non choisi affiché
  « Mimmo choisit (par défaut) » ; « Continuer : établir le devis » n'est plus grisé (délègue ce qui reste, puis envoie).
- `CarteScenarioFilm.tsx` : même défaut (« Habillez le projet pour lancer le film » grisé) → « Valider et lancer le film » toujours actif.

## 5 — Pas d'« étape suivante » visible après une validation

`studio3d/etapeSuivante.ts` (pur) + `ParcoursGuide.tsx` :
- carte « Votre parcours » du chat : bandeau « Étape suivante : 7. Aperçu » (texte + renvoi au bouton de l'étape — UN seul
  bouton par étape, règle VIS-17 conservée) et « ✓ Étape 6 « Vues & ambiance » validée. Étape suivante : 7. Aperçu. » quand une
  étape vient de passer à « Fait » (mémoire des statuts par conversation : la carte est remontée sous chaque message) ;
- récapitulatif de l'Espace 3D : « Étape suivante : … — à lancer depuis la conversation » (texte seul).

## 3 — « Étude seule » ne confirme rien ; validation de l'étape 6 par un « Choisir » éloigné

Constat : sans étude rattachée, l'étape 6 ne pouvait JAMAIS passer à « Fait » (`vuesChoisies` ne venait que du brief d'étude).
- `ReglagesParcours.tsx` (ChoixFondParcours) : sous les tuiles, « ✓ Fond retenu : « Étude seule ». » et le bouton
  « Valider l’étape : 6 vues (3/4 gauche, …) » (vues de l'étude, sinon validées, sinon proposées par l'étape).
- `parcours.store.ts` : mémoire `vues` (relue contre le catalogue) ; `parcoursEcran.ts` / `useParcours.ts` : ces vues comptent
  quand l'étude n'en a pas → étape 6 « Fait ». Avec étude : les vues sont aussi écrites dans son brief (`CopilotChat`, `onValiderVues`).
- `FilmVisitePanel.tsx` : la feuille Image reprend ces vues validées (fonction `vuesInitiales`).

AVANT (`parcoursEcran.ts`) `const vues = e.brief?.rendu.vues ?? [];`
APRÈS `const vues = e.brief?.rendu.vues?.length ? e.brief.rendu.vues : e.vues ?? [];`

## 4 — Même lancement à deux endroits qui ne disent pas la même chose

AVANT : « Lancer » de l'étape 7 / 8 du chat ouvrait seulement la feuille du panneau, où un 2ᵉ bouton (« Lancer » ou
« Habillez le projet pour lancer ») lançait vraiment.
APRÈS : « Lancer » du chat LANCE (`JarvisDraftPanel` → `CommandeRendu.lancer: true`) ; le panneau ouvre la feuille et montre le
suivi ; le chat dit « Lancement demandé : l’avancement s’affiche dans l’espace de travail, à droite. ». Garde : `commandeLanceType`
exige une demande fraîche et datée (un remontage ne relance jamais) ; le film reste commandé par sa carte de scénario du chat.
RESTE : le bouton « Lancer » de la feuille du panneau existe toujours (le retirer touche trop `FilmVisitePanel.tsx`, aussi
modifié par `images-2`) ; à retirer à l'intégration pour que le panneau ne commande plus rien.

## 2 — « Lance l'image finale 3/4 gauche… » écrit dans le chat : aucun travail créé

Causes trouvées (lecture du code, sans accès aux journaux de production) :
1. **Côté site (corrigé)** : `studio3d/intentionPrevisualisation.ts` interceptait toute phrase « verbe + la 3D / en 3D »
   (« Lance l'image finale … de la 3D ») : la page ouvrait la préparation du Studio et le message ne partait jamais à Mimmo.
   Désormais une demande d'image / film / visite / aperçu / perspective n'est jamais interceptée.
2. **Côté serveur (NON modifié, à faire par l'agent de `copilot-chat`)** : `agent/studio.ts` (~l. 2860, VIS-57) renvoie
   `partial` « RIEN N’A ÉTÉ LANCÉ, AUCUN DEVIS » tant que les 3 thèmes d'habillage ne sont pas tracés (`gardeHabillage`).
   Correction proposée : remplacer la garde par les défauts — `const { habillage, parDefaut } = habillageAvecDefauts(habillageDevis, maintenantIso)` ;
   poursuivre le devis avec cet habillage et dire dans le devis « Habillage : Mimmo choisit (modifiable) » pour `parDefaut`.
   Les fonctions sont déjà dans `src/lib/studio/habillageProjet.ts` (pures, importables par Deno).
3. **Par conception** : même sans garde, la 1ʳᵉ demande ne crée qu'un DEVIS (`confirmation_requise`) ; le travail
   `studio_jobs` n'est inséré qu'au message suivant portant l'accord. À vérifier dans la conversation du 02/12 : présence d'un devis.

---

## Tests

Nouveaux tests (échouent sur l'ancien code : modules ou comportements absents) :
- `src/spaces/copilot/components/defilementChat.test.ts` (5)
- `src/spaces/copilot/studio3d/defilementPanneau.test.ts` (5)
- `src/spaces/copilot/lib/libellesOutils.test.ts` (5)
- `src/lib/studio/habillageParDefaut.test.ts` (3)
- `src/spaces/copilot/studio3d/etapeSuivante.test.ts` (3)
- `src/spaces/copilot/studio3d/etapeVuesFond.test.ts` (3)
- `src/spaces/copilot/studio3d/demandeRenduChat.test.ts` (2)

Commande (un fichier) :
`ESBUILD_MODULE=$HOME/work/vc/node_modules/esbuild/lib/main.js node --import ./scripts/crochets-tests.mjs --test <fichier>`

Front complet (215 fichiers, fichier par fichier car la suite entière dépasse le temps d'un appel) : **1 échec**, tout le reste vert
(4 fichiers lents — conceptionLogique, chiffrageBilanChat, rapportExport, responseExport — passés à part, 62 à 78 s chacun ;
aussi lents sur a80acb32).
**Échec restant, volontairement non « contourné »** : `src/lib/studio/vis57HabillageProjet.test.ts` › « lancement depuis l’Espace
3D : … ; bouton grisé tant que tout n’est pas choisi ». Ce test existant lit le source et exige
`disabled={lancement || terrainManquant || !habillageComplet(habillage)}` et `if (!onSend || envoi || !etat.ok || !habille) return;`
— c'est exactement le comportement qu'Albé a demandé de supprimer (défaut n° 1). Je ne l'ai pas modifié (règle) ni contourné en
déguisant le code. Décision à prendre par Albé / l'intégrateur : mettre à jour ce test pour la nouvelle règle (« Mimmo choisit »
par défaut, bouton jamais grisé pour l'habillage).

tsc ciblé (tsconfig.app.json, les 29 fichiers .ts/.tsx modifiés ou créés et leurs imports) : **0 erreur**.

## Essais manuels pour Albé (pas de navigateur dans la VM : rien de ce qui suit n'a été vu à l'écran)

1. Chat (défaut 8) : longue conversation, lancer un rendu ; remonter à mi-hauteur pendant que la carte de progression avance →
   le fil ne doit plus bouger. Redescendre tout en bas, envoyer un message → la réponse qui s'écrit reste suivie.
2. Panneau (défaut 7) : espace de travail ouvert sur l'étape aperçu/final, se placer à mi-hauteur pour suivre la barre →
   plus de remontée en haut jusqu'à la fin du rendu. Un clic sur une étape du chat fait encore défiler le panneau vers la feuille.
3. Orbe (défaut 6) : écran ≥ 1280 px, ouvrir l'espace de travail (côté, puis agrandi) → la zone de saisie et la mention sous
   la saisie commencent à droite de l'orbe.
4. Mission à la carte : lancer une mission → la puce affiche « Mission à la carte · En cours… », jamais « mission_carte ».
5. Habillage (défaut 1) : sans rien choisir, ouvrir la feuille Image → phrase « Mimmo choisit par défaut : … », bouton
   « Lancer » actif ; lancer → le rendu part ; la carte « Habiller le projet » montre ensuite les thèmes « Mimmo choisit ».
   Même essai avec la carte « Scénario du film » (« Valider et lancer le film » actif).
6. Étape 6 (défauts 3 et 5) : dans la carte « Votre parcours », cliquer « Étude seule » → « ✓ Fond retenu : « Étude seule ». » ;
   cliquer « Valider l’étape : … » → l'étape 6 passe « Fait », bandeau vert « Étape 6 … validée. Étape suivante : 7. Aperçu. ».
7. Lancement (défaut 4) : étape 7 « Lancer l’aperçu » dans le chat → le rendu démarre sans 2ᵉ clic, le panneau montre la
   progression, le chat affiche « Lancement demandé… ».
8. Chat écrit (défaut 2) : écrire « Lance l'image finale 3/4 gauche de la 3D » → le message part à Mimmo (il apparaît dans le
   fil) ; aujourd'hui Mimmo répondra encore « habillez le projet » tant que la garde serveur (cause 2) n'est pas remplacée ;
   cliquer « Continuer : établir le devis » (jamais grisé) délègue le reste et demande le devis ; répondre « oui » → travail créé.

## Pour l'intégration (FilmVisitePanel.tsx, aussi modifié par `images-2`)

Changements localisés : import `defilementPanneau` ; type `CommandeRendu` (+ `emiseLe`, `lancer`) ; effet `jetonCommande`
(défilement conditionnel + lancement commandé) ; `vuesInitiales` (+ vues mémorisées) ; `lancerTravail` (garde d'habillage
remplacée par `habillageAvecDefauts` + `deleguerParDefaut`, fiche avec `habillageLance`) ; bas de la feuille (phrase par défaut,
bouton sans condition d'habillage).

## Ce qui reste

- Garde d'habillage du serveur (`copilot-chat/agent/studio.ts`) à remplacer par les défauts (cause 2 du défaut n° 2).
- Test `vis57HabillageProjet.test.ts` à mettre à jour (décision d'Albé).
- Retirer le bouton « Lancer » de la feuille du panneau une fois la commande du chat (et `CarteCommandeImage`) intégrée.
- Hypothèse de saut résiduel du panneau quand `parcours.courante` change (voir défaut 7) : à observer.
- Délégation par défaut sans message encore rangé dans la conversation : le rendu part avec l'habillage par défaut dans sa
  fiche, mais aucune trace n'est écrite (même limite que le bouton « Laisser Mimmo choisir »).

## Récapitulatif pour Codex

```
Branche ux-images-1 (depuis main a80acb32), 14 commits, front seulement (copilot-chat NON modifié).
Défauts corrigés (essais d'Albé 02/12 + prod 03/12) :
- Chat : ne suit le bas que si l'utilisateur y est et à l'arrivée d'un message (components/defilementChat.ts, CopilotChat.tsx).
- Panneau droit : plus de scrollIntoView au remontage (studio3d/defilementPanneau.ts, champ emiseLe sur CommandeRendu /
  EtatHabillage ; FilmVisitePanel, FicheProjet3D, JarvisDraftPanel).
- Orbe sur la saisie : padding-left ≥ 112 px à ≥ 1280 px (theme/mpp-chat.css).
- Aucun nom d'outil interne : lib/libellesOutils.ts (table complète + repli français), CopilotToolCallCard, MimmozIAPage.
- Habillage « Mimmo choisit » par défaut : habillageAvecDefauts / phraseHabillageParDefaut (src/lib/studio/habillageProjet.ts),
  useDeleguerParDefaut (CarteHabillageProjet) ; boutons de lancement jamais grisés pour l'habillage (FilmVisitePanel,
  CarteScenarioFilm, CarteHabillageProjet).
- Étape suivante toujours visible + validation annoncée (studio3d/etapeSuivante.ts, ParcoursGuide.tsx/.css).
- Étape 6 : fond confirmé + « Valider l'étape » sous les tuiles ; vues mémorisées (parcours.store, parcoursEcran, useParcours,
  ReglagesParcours, CopilotChat).
- « Lancer » étape 7/8 du chat lance (CommandeRendu.lancer, commandeLanceType) ; panneau = suivi.
- Demande écrite d'image/film/visite plus interceptée comme « ouvrir la 3D » (intentionPrevisualisation.ts).
À faire côté serveur (autre agent) : agent/studio.ts ~l.2860 remplacer gardeHabillage par habillageAvecDefauts.
Tests : 7 nouveaux fichiers (26 tests) verts ; front complet : 1 échec = vis57HabillageProjet.test.ts (exige l'ancien bouton grisé,
à mettre à jour sur décision d'Albé) ; tsc ciblé 0 erreur. Essais manuels : voir journal docs/mon-petit-promoteur/UX-IMAGES-1-journal.md.
```
