# CHAT-COHERENCE-1 — cohérence des cartes du chat (14/12/2026)

Branche `chat-coherence-1`, partie de la production `1d7ffa5e` (MEP 29). Rien n'a été poussé, déployé ni écrit en base.
Essai de référence : « Je veux étudier la faisabilité d'un projet de logements sur la parcelle AP0350 à Ascain (64310) ».

## 1. Causes

| # | Défaut à l'écran | Cause dans le code |
|---|---|---|
| 1 | Le « Dossier de décision » affiche « Zone au point : Non disponible · Règlement écrit à vérifier · Règlement PLU manquant · Constructibilité non déterminable » alors que la carte « Règles du PLU » de la même réponse affiche « UC — Règlement écrit lu » | `src/spaces/copilot/dossier/parcelDossier.ts` (`buildParcelDossier`) lit **uniquement** `get_etude_parcelle`. La zone vient de la couche GPU `zone-urba` de l'étude (vide quand le GPU de l'étude n'a pas répondu) et l'indice `reglement_plu` de l'étude est **toujours** `unavailable` (absence déclarée « structurelle » dans `etude-parcelle-v1`). Le résultat `get_parcel_plu` (plu-reglement-v1) de la même réponse n'était jamais lu par le dossier. |
| 1b | « Le règlement PLU n'est pas collecté par cette étude (il est extrait côté application, page Foncier) » | Textes écrits en dur dans `supabase/functions/etude-parcelle-v1/index.ts` (avertissement, source de l'indice `reglement_plu`, motif/condition du verdict de constructibilité, tableau des sources), repris tels quels dans les « Contraintes et contradictions relevées » et le tableau des données du dossier, et lus par le modèle. |
| 2 | « 3 · Préparer la sortie — Ex. bureaux, commerces, locaux d'activité… » pour une demande de logements | `ParcelDecisionDossier.tsx` : texte d'introduction, placeholder et liste d'options écrits en dur, sans regarder la demande. |
| 3 | Carte « Votre parcours · Images » (8 étapes) sous « Quel est le marché immobilier à Ascain ? » | `CopilotChat.tsx` collait la carte sous le **dernier** message dès que `ancreCarteParcours` trouvait une ancre **n'importe où** dans la conversation — ou, à défaut, dès qu'une conception était terminée / une 3D préparée / un rendu existait. L'ancre (id du message) était calculée mais ignorée : toute question suivante, même hors sujet, recevait la carte. |

## 2. Règles retenues

1. **PLU** — si la même réponse contient un résultat `get_parcel_plu` / `get_zonage_plu` exploitable (statut ni `error` / `not_found` / `not_configured`, données non vides), le dossier en reprend la zone (si la couche GPU de l'étude n'en donne pas) et le niveau de lecture. Règlement écrit lu (`reglement_lu`) ou règlement importé chiffré : « Règlement écrit lu dans cette réponse », signal bleu « Règlement PLU lu · zone UC — Règles lues dans la réponse, constructibilité à confirmer », indice `reglement_plu` passé à « partielle » avec la source plu-reglement-v1. **Aucune capacité constructive n'est déduite** ; « zonage seul » reprend la zone mais laisse le règlement « manquant ». Aucun renvoi « page Foncier » n'est plus affiché par le dossier (anciens et nouveaux textes de l'étude reformulés : « demandez au chat de lire le règlement écrit de la zone »).
2. **Préparer la sortie** — destination lue dans la question liée à la réponse : logements → « Ex. logements collectifs, maisons individuelles, résidence seniors… », options résidentielles, et « Logements » sert de programme à l'analyse si le champ reste vide (le champ n'est pas rempli d'office) ; tertiaire → l'ancien exemple « bureaux, commerces, locaux d'activité » ; demande mixte ou inconnue → neutre (« Ex. logements, hôtel, résidence services, commerces… »).
3. **Votre parcours** (`affichageCarteParcours`, `parcoursEcran.ts`) :
   - **carte** si la **dernière** réponse touche au parcours visuel : sa question parle d'images / visuels / perspectives / plaquette / rendus / film / vidéo / visite (virtuelle, 360) / **3D / maquette / Studio**, ou porte un bloc parcours / brief, ou la réponse a appelé un outil `studio_*`, `proposer_mission`, `etat_mission` ;
   - **bouton discret** « Afficher votre parcours (images, film, visite) » si le parcours existe dans la conversation (ancre ou conception / 3D / rendus) mais que la dernière réponse est hors sujet ; un clic ouvre la carte sous cette réponse, la réponse suivante la referme si elle est hors sujet ;
   - **rien** sans parcours. La carte reste unique, en bas du fil, jamais pendant une réponse (décision du 23/11 conservée). `ancreCarteParcours` et ses tests ne changent pas.

## 3. Changements AVANT / APRÈS

### `src/spaces/copilot/dossier/parcelDossier.ts`
AVANT
```ts
  const zone = layerValues(urbanisme, 'zone-urba')[0] ?? null;
  ...
  const evidences: DossierEvidence[] = data.evidences.map(asRecord)...map((ev) => ({ id: ..., source: asText(ev.source) ?? 'Source non précisée', ... }));
  const warnings = Array.isArray(data.avertissements) ? data.avertissements.map(asText).filter(...) : [];
  return { ..., sourceDate };
```
APRÈS
```ts
export interface DossierPluLu { zone; niveau: 'reglement_lu'|'importe'|'zonage_seul'|'a_preciser'; source; dateApprobation; url; reglesChiffrees }
// ParcelDossier : + pluLu?: DossierPluLu | null
export function pluLuDansLaReponse(calls): DossierPluLu | null   // dernier get_parcel_plu / get_zonage_plu exploitable (mêmes champs que la carte « Règles du PLU »)
export const reglementLu = (plu) => !!plu && (plu.niveau === 'reglement_lu' || plu.niveau === 'importe');
const RENVOI_PAGE_FONCIER = /page Foncier|get_parcel_plu|lu dans le chat/i;
  const pluLu = pluLuDansLaReponse(calls);
  const zone = layerValues(urbanisme, 'zone-urba')[0] ?? pluLu?.zone ?? null;
  // indice reglement_plu : règlement lu → value « Zone UC — règlement écrit lu », status 'partial', source plu-reglement-v1,
  //   warning « Règles lues dans la réponse ; la constructibilité reste à confirmer (…) » ; sinon source « page Foncier » reformulée.
  // avertissements « page Foncier » / « lu dans le chat » → « Règlement du PLU lu dans cette réponse (zone UC) : règles lues,
  //   constructibilité à confirmer. … » ou « … demandez au chat de lire le règlement écrit de la zone. … »
  return { ..., sourceDate, pluLu };
```

### `src/spaces/copilot/dossier/dossierCalculations.ts` (`decisionStatus`, dernier cas « Analyse à compléter »)
AVANT `detail: 'Le périmètre est choisi ; les règles écrites et les pièces du bien restent nécessaires avant de conclure sur la faisabilité.'`
APRÈS `detail: reglementLu(dossier.pluLu) ? 'Le périmètre est choisi et le règlement écrit a été lu dans cette réponse ; la constructibilité reste à confirmer avec les pièces du bien avant de conclure sur la faisabilité.' : <texte d'avant>`

### `src/spaces/copilot/dossier/parcelStrategy.ts`
AVANT : rien (exemples en dur dans le composant).
APRÈS : `destinationDemande(demande): 'logement' | 'tertiaire' | null` et `orientationSortie(demande): { placeholder, intro, programmeParDefaut, options }`.

### `src/spaces/copilot/dossier/ParcelDecisionDossier.tsx` (+ 1 règle CSS `.mzia-dossier-signal--read`)
AVANT
```tsx
<small>Règlement écrit à vérifier</small>
const pluMissing = dossier.evidences.some((e) => e.id === 'reglement_plu' && e.status === 'unavailable');
<p>Comparez librement des usages ou indiquez un programme précis. …</p>
<input … placeholder="Ex. bureaux, commerces, locaux d’activité…" />
<datalist …><option value="Logements" /><option value="Hôtel" />…</datalist>
const prompt = buildParcelStrategyPrompt(dossier, selected, programmeIntent);
```
APRÈS
```tsx
<small>{pluLu ? 'Règlement écrit lu dans cette réponse' : 'Règlement écrit à vérifier'}</small>
const pluLu = reglementLu(dossier.pluLu);
const pluMissing = !pluLu && dossier.evidences.some(…);
{pluLu && <div className="mzia-dossier-signal mzia-dossier-signal--read"><strong>Règlement PLU lu · zone UC</strong><span>Règles lues dans la réponse, constructibilité à confirmer.</span></div>}
<p>{orientation.intro}</p>
<input … placeholder={orientation.placeholder} />
<datalist …>{orientation.options.map(…)}</datalist>
const programmeEffectif = programmeIntent.trim() || orientation.programmeParDefaut;
const prompt = buildParcelStrategyPrompt(dossier, selected, programmeEffectif);
```
Nouvelle prop facultative `demande?: string | null`.

### `src/spaces/copilot/components/CopilotMessage.tsx`
AVANT `<ParcelDecisionDossier dossier={dossier} conversationId={conversationId} messageId={message.id} onAnalyze={onSend} />`
APRÈS `<ParcelDecisionDossier … onAnalyze={onSend} demande={linkedQuestion} />`

### `src/spaces/copilot/studio3d/parcoursEcran.ts`
AVANT : seule `ancreCarteParcours` (inchangée).
APRÈS : + `affichageCarteParcours(messages, sources): 'carte' | 'bouton' | null` et `parle3D` (règle § 2.3).

### `src/spaces/copilot/components/CopilotChat.tsx`
AVANT
```tsx
const ancreParcours = useMemo(() => (showStudioDraft ? ancreCarteParcours(messages as never, parcoursEcran.sources) : null), …);
if (index !== messages.length - 1 || !ancreParcours || isStreaming || …) return message;
return <Fragment>{message}<CarteParcours … /></Fragment>;
```
APRÈS
```tsx
const affichageParcours = useMemo(() => (showStudioDraft ? affichageCarteParcours(messages as never, parcoursEcran.sources) : null), …);
const [parcoursOuvertSous, setParcoursOuvertSous] = useState<string | null>(null);
if (index !== messages.length - 1 || !affichageParcours || isStreaming || …) return message;
if (affichageParcours === 'bouton' && parcoursOuvertSous !== m.id) return <Fragment>{message}<button … onClick={() => setParcoursOuvertSous(m.id)}>Afficher votre parcours (images, film, visite)</button></Fragment>;
return <Fragment>{message}<CarteParcours … /></Fragment>;
```

### `supabase/functions/etude-parcelle-v1/index.ts` (textes seulement)
| Endroit | AVANT | APRÈS |
|---|---|---|
| indice `reglement_plu`.source | Non collecté par cette étude — extraction assurée côté application (page Foncier) | Non collecté par cette étude — règlement écrit lu dans le chat (Géoportail de l'urbanisme) |
| verdict.constructibilite.motif | … (limite d'architecture : il est extrait côté application, page Foncier). … | … (limite d'architecture : il est lu dans le chat, au Géoportail de l'urbanisme). … |
| verdict.constructibilite.condition_levee | Fournir le règlement PLU de la zone via la page Foncier, ou produire un certificat d'urbanisme opérationnel. | Faire lire le règlement PLU de la zone dans le chat ou y joindre son PDF, ou produire un certificat d'urbanisme opérationnel. |
| tableau des sources (jeu / motif) | Non collecté par cette fonction (extraction côté application) / hors de portée d'une Edge Function — voir page Foncier | Non collecté par cette fonction (lu dans le chat) / non collecté par cette étude — lecture du règlement écrit dans le chat |
| avertissement | … (il est extrait côté application, page Foncier) : … | … (il est lu dans le chat, au Géoportail de l'urbanisme) : … |

Le statut `indeterminable` et l'absence de toute capacité constructive sont inchangés.

## 4. Tests

| Lot | Résultat |
|---|---|
| Nouveaux : `src/spaces/copilot/dossier/chatCoherence1.test.ts` (4) + `src/spaces/copilot/studio3d/chatCoherence1Parcours.test.ts` (5) | 9/9 |
| `src/spaces/copilot/dossier/*.test.ts` + `results/*.test.ts` | 53/53 (dont les 4 nouveaux ; dossier seul : 16/16) |
| `src/spaces/copilot/studio3d/*.test.ts` | 541 tests : 522 réussis, 16 échecs ; base 1d7ffa5e : 536 tests, 517 réussis, 16 échecs (+5 = nouveaux tests) ; les **16 mêmes échecs** des deux côtés, tous dus à esbuild (binaire Windows de `node_modules` lancé dans la VM Linux : « esbuild is written with native code… ») — 0 régression |
| `components/*.test.*` + `agent/*.test.ts` | 37/37 |
| Goldens copilot-chat (urbanisme, registre, mission-carte, marche-etude-neuf) | 48/48, fichiers `__golden__` intacts |
| `_shared/auth/securite-nettoyage-1.test.ts` (lit etude-parcelle-v1) | 7/7 |
| tsc (options de tsconfig.app.json) sur les 7 fichiers src modifiés et leurs imports | 0 erreur ; etude-parcelle-v1 : transpilation TypeScript sans diagnostic |

Aucune assertion existante modifiée ; aucun golden régénéré.

## 5. Déploiement et effet à l'écran

- **Front (site)** : déployer la branche. À l'écran : dossier de décision « Zone au point UC — Règlement écrit lu dans cette réponse », signal bleu « Règlement PLU lu · zone UC — Règles lues dans la réponse, constructibilité à confirmer » à la place de « Règlement PLU manquant » ; « Préparer la sortie » avec exemples logements ; plus de carte « Votre parcours » sous les réponses hors sujet (simple bouton si un parcours existe). Les anciens textes « page Foncier » de l'étude déjà enregistrés dans les conversations sont reformulés par le front.
- **Edge Function à redéployer : `etude-parcelle-v1`** (textes seulement) : le modèle ne lit plus le renvoi « page Foncier » et ne peut donc plus le répéter dans sa réponse. Sans ce redéploiement, le front corrige les cartes mais le texte du modèle peut encore citer la page Foncier.

## 6. Points ouverts (non appliqués : zones réservées)

1. **`supabase/functions/copilot-chat/agent/cartes-plu.ts`** (`textesRepliZonageSeul`, cas « zonage seul ») — la note AFFICHÉE dans la carte « Règles du PLU » renvoie encore vers la page Foncier. Proposition :
   - AVANT `"Aucun règlement de PLU n'a été importé sur la page Foncier" + … + " ou l'importer sur la page Foncier de Mimmoza."`
   - APRÈS `"Le règlement écrit du PLU n'a pas été lu pour cette réponse" + … + " (lecture ciblée de la zone, jusqu'à 50 Mo) ou demander au chat de relire le règlement au Géoportail de l'urbanisme."` (même chose dans `consignes`).
   **À VALIDER PAR ALBÉ** : `cartes-plu.test.ts` (l. 17 et 21) et `src/spaces/copilot/results/texteVisible.test.ts` / `apiResultModel.cartesPlu.test.ts` affirment le texte actuel : leurs assertions devraient changer.
2. **`supabase/functions/copilot-chat/index.ts`** — l. 3503, 3517, 4881, 6061 (« Aucune donnée PLU disponible : le règlement n'a pas été importé sur la page Foncier de Mimmoza… »), 10700 (« inviter l'utilisateur à importer le règlement PLU sur la page Foncier ») : remplacer par « joindre le PDF du règlement au chat ». Fichier réservé à un autre agent ; ne pas appliquer ici.
3. Hors chat (espace Promoteur, non demandé) : `implantationCheck.ts` / `useControleImplantation.ts` renvoient encore « ouvrez la page Foncier / PLU ».
4. Effet de bord voulu à signaler : `contexteVolume.ts` (Espace 3D) relit `buildParcelDossier` ; la zone du dossier peut désormais venir du règlement lu dans la même réponse quand le GPU de l'étude n'en donne pas.
5. Les tests de rendu (esbuild) de `studio3d` ne tournent pas dans la VM Linux : à relancer sous Windows (`node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/vis17Parcours.test.ts`).
