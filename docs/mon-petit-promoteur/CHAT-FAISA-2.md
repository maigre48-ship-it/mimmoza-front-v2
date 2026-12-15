# CHAT-FAISA-2 — faisabilité dans le chat : gabarit, contrôle des chiffres, zonage ABC, noms d'outils, mixité

Branche `chat-faisa-2`, partie de `mep-35-essai` (20df0711 = production d0dd463d + MEP 35 en attente).
Interrupteur : **`COPILOT_CHAT_FAISA_2=actif`** (lu comme les autres `COPILOT_*` ; **éteint par défaut** ; éteint = comportement actuel à l'octet).
Aucun push, aucun déploiement, aucune migration, aucune écriture Supabase. Aucun golden régénéré, aucun test existant modifié.

## Constat de production (15/12)

Demande : « Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à Ascain, 12 logements R+2, prix du foncier 100 000 € ».
PLU zone UC (Article UC 10, p. 28) : « 7 mètres à l'égout du toit ou à l'acrotère » ; 9 m en secteur UCa ; emprise 40 % ; mixité 60 % LLS (art. UC 2), entier supérieur.

## 1. Gabarit (le plus grave)

### Causes
- `calculer_capacite` (agent/capacite.ts) prend la hauteur **telle que le modèle la passe** (valeur ET point de mesure). Le modèle a passé « faîtage » au lieu de « égout ou acrotère » lu, puis a annoncé de lui-même « 9 m (UCa, hypothèse) ». Or la lecture du règlement (synthèse d'urbanisme, URBA_CHIFFRES) porte déjà la bonne valeur pour la zone **et** la réserve « Valeur d'un autre secteur (UCA), non applicable ici : 9 m » (fixture réelle `faisa-variantes-1/urbanisme-64065000AP0350.json`). Rien ne confrontait l'entrée du modèle à cette lecture.
- Le moteur ne donnait que les niveaux pleins (7 ÷ 3 = 2,33 → R+1) : aucune lecture « R+1 + combles » ni « niveau de plus à hauteur d'étage réduite », d'où l'arbitrage fait par le modèle.
- `calculer_bilan_financier` reçoit une SDP choisie par le modèle : rien ne la comparait au plafond de la capacité du même tour (1 880 m² = 2 niveaux contre un R+2 retenu).

### Corrections (interrupteur allumé)
1. **Hauteur lue réappliquée** (`hauteurLueAppliquee`, agent/chat-faisa-2.ts, branché dans la boucle d'outils d'index.ts) : valeur du modèle plus favorable que la lecture → remplacée par la lecture (valeur, point de mesure, article, page), avec une note citée (`hauteur_retenue`) qui reprend la réserve « autre secteur » ; même valeur avec un autre point de mesure → point de mesure du règlement. Valeur plus prudente ou égale : inchangée.
2. **Lectures du gabarit** (`optionsGabarit`, capacite.ts, clé `gabarit_options`) : niveaux pleins (R+1, 1 880 m²) ; à l'égout, **R+1 + combles** (combles non chiffrés) ; pour toute mesure, **un niveau de plus à hauteur d'étage réduite** (R+2 à 2,33 m d'étage à étage, 2 820 m², « sous l'usage du logement collectif neuf [H] 2,70 m, à faire confirmer par l'architecte »). Aucune n'est retenue ; une question unique est proposée quand le programme demandé dépasse les niveaux pleins. Le programme R+2 en niveaux pleins reste « incohérent » (garde ORCH-3 conservée).
3. **Bilan comparé à la capacité** (`coherenceBilanCapacite`) : SDP ≤ plafond → rien ; SDP couverte seulement par une lecture du gabarit → « elle suppose la lecture « R+2 », NON confirmée par l'utilisateur » ; au-delà → « INCOHÉRENT ». Champ `coherence_capacite` cité tel quel ; le bilan n'est pas réécrit.
4. **Consigne** `CONSIGNE_CHAT_FAISA_2` ajoutée au prompt du tour : point de mesure tel que lu ; jamais de valeur de sous-secteur / dérogation non établie (question ou deux scénarios, chacun avec SA capacité) ; zone ABC depuis un outil ; pas de nom d'outil ; mixité.

### AVANT / APRÈS
```ts
// AVANT — agent/capacite.ts
export function calculerCapacite(e: EntreeCapacite): Capacite {
  …
    surface_plancher_brute_max_m2: sdpBrute, programmes, regles_citees: regles, hypotheses, manquants, a_citer,
  };
}
export function executerCalculerCapacite(input: Record<string, unknown>): ResultatOutil {
```
```ts
// APRÈS — agent/capacite.ts
export function calculerCapacite(e: EntreeCapacite, opts: OptionsCapacite = {}): Capacite {
  …
    surface_plancher_brute_max_m2: sdpBrute, programmes, regles_citees: regles, hypotheses, manquants, a_citer,
    ...(opts.chatFaisa2 && h !== null && h > 0 && niveaux !== null
      ? { gabarit_options: optionsGabarit(h, mesure, niveaux, empRetenue, Array.isArray(e.programmes) ? e.programmes.slice(0, 3) : []) } : {}),
  };
}
export function executerCalculerCapacite(input: Record<string, unknown>, opts: OptionsCapacite = optionsCapaciteEnv()): ResultatOutil {
```
```ts
// AVANT — index.ts (boucle d'outils)
          : OUTILS_VARIANTE_RETENUE.has(tu.name) ? appliquerVarianteRetenue(tu.name, tu.input, varianteDuFil, userText)
          : tu.input;
        const output = mixiteLls && tu.name === 'calculer_bilan_financier'
```
```ts
// APRÈS — index.ts
          : OUTILS_VARIANTE_RETENUE.has(tu.name) ? appliquerVarianteRetenue(tu.name, tu.input, varianteDuFil, userText)
          // CHAT-FAISA-2 : hauteur LUE (synthèse du tour) réappliquée — jamais une valeur plus favorable du modèle.
          : chatFaisa2 && tu.name === OUTIL_CALCULER_CAPACITE ? (hauteurCapacite = hauteurLueAppliquee(tu.input, sortiesDuTour)).input
          : tu.input;
        const output0 = mixiteLls && tu.name === 'calculer_bilan_financier'
        …
        const output = !chatFaisa2 ? output0
          : tu.name === OUTIL_CALCULER_CAPACITE ? avecNoteHauteur(output0, hauteurCapacite?.note ?? null) as ToolResult
          : tu.name === 'calculer_bilan_financier' ? coherenceBilanCapacite(output0, entreeOutil, sortiesDuTour) as ToolResult
          : output0;
```

## 2. Contrôle des chiffres : « 1 700 €/m² » signalé sans être visible

### Cause
La garde (`gardeChiffres`, appelée en fin de `runOrchestrator`) inspecte `texteModeleTour` : **tout** le texte rédigé par le modèle dans le tour, y compris les phrases écrites entre deux appels d'outils. Or le chat n'affiche pas tout :
- après un rapport parcellaire (`get_etude_parcelle` → dossier de parcelle), `CopilotMessage.tsx` range tout ce qui précède « ## Ce qu'il faut retenir » dans l'annexe repliée, et `structurerRapportFactuel` (rapportAnalyse.ts, `lireSections` : `if (!cur) continue;`) **jette les lignes placées avant le premier titre « ## »** — exactement la phrase d'attente du modèle (« Je lance l'étude… coût 1 700 €/m²… ») écrite avant que le serveur insère le rapport ;
- la fiche ```` ```mimmoza-3d ```` est masquée (`withoutJarvisDraft`).
Le chiffre était donc dans le texte inspecté et le log serveur, pas à l'écran. (Cause établie par lecture du code ; la conversation de production n'a pas été relue en base, aucune lecture Supabase n'ayant été faite.)

### Correction
`texteAfficheParLeChat(finalText, toolCallsLog)` reproduit ces règles du front (dossier = dernier `get_etude_parcelle` en succès avec `data.evidences` ; titre à ≥ 100 caractères ; lignes avant le premier `##` retirées ; `mimmoza-3d` et marqueurs `<!-- bloc:Bn -->` retirés). `gardeChiffres` reçoit `texteAffiche` et ne signale que les chiffres qui y figurent. Rien n'est réécrit ; seule la note change.

```ts
// AVANT — agent/garde-chiffres.ts
  const manquants = chiffresSansSource(p.texteModele, sourcesDuTour(p), { libelle: p.libelle ?? gardeChiffresLibelleActif() });
```
```ts
// APRÈS
  const tous = chiffresSansSource(p.texteModele, sourcesDuTour(p), { libelle: p.libelle ?? gardeChiffresLibelleActif() });
  const affiche = p.texteAffiche === undefined ? null : propre(p.texteAffiche).replace(/\s+/g, ' ');
  const manquants = affiche === null ? tous : tous.filter((c) => affiche.includes(c.texte));
```
```ts
// APRÈS — index.ts (la clé n'est passée qu'interrupteur allumé)
    const g = gardeChiffres({ texteModele: texteModeleTour.join('\n'), sortiesOutils: toolCallsLog, messages, rappel: params.priorToolResults, contexte: ctx,
      ...(chatFaisa2 ? { texteAffiche: texteAfficheParLeChat(finalText, toolCallsLog) } : {}) });
```

## 3. Zonage ABC incohérent (B2 dans la réponse, B1 dans le devis)

### Cause
`get_couts_construction` déclare `zone_abc` comme paramètre libre (« Abis | A | B1 | B2 | C (sinon résolue depuis la commune) ») et `toolCoutsConstruction` le **transmet** à couts-construction-v1, qui l'applique avec `zone_source = 'fournie'` sans consulter la table `zonage_abc`. Le modèle a passé « B2 » de mémoire ; ailleurs la zone résolue depuis la commune (B1) a été utilisée.

### Correction
Interrupteur allumé : la zone du modèle n'est **jamais** transmise (`coutsSansZoneDuModele`) ; le barème la résout depuis le code INSEE vérifié (table `zonage_abc`) ; la sortie porte `zone_abc`, `zone_abc_texte` (« Zone ABC appliquée par le barème : B1 (zonage ABC officiel de la commune). La zone « B2 » proposée par l'assistant n'a pas été utilisée. ») et `consigne_zone`. Schéma de l'outil inchangé (goldens intacts).

```ts
// AVANT — index.ts, toolCoutsConstruction
    return avecAjustement(
      { status: s.status, source: INTERNAL_FUNCTIONS.couts, data: s.data, message: s.message },
      insee,
    );
```
```ts
// APRÈS
  const sansZone = chatFaisa2Actif() ? coutsSansZoneDuModele(input) : null;
  if (sansZone) input = sansZone.input;
  …
    const r: ToolResult = { status: s.status, source: INTERNAL_FUNCTIONS.couts, data: s.data, message: s.message };
    return avecAjustement(sansZone ? avecZoneDuBareme(r, sansZone.zoneModele) as ToolResult : r, insee);
```

## 4. Nom d'outil visible (« get_dvf_comparables sur 10–15 km »)

### Cause
`src/spaces/copilot/results/texteVisible.ts` ne filtre que les **cartes de résultat d'outil** ; le texte du message n'est filtré nulle part et la consigne ne l'interdisait pas.

### Correction (serveur, derrière l'interrupteur — le front n'est pas modifié)
`streamLLMTurn` reçoit `nomsMasques` (noms de tous les outils du registre) : `filtreFluxNomsOutils` retient la fin d'un jeton qui peut commencer un identifiant, remplace chaque identifiant **égal** à un nom d'outil par un libellé (« comparables DVF », « calcul de capacité »…, sinon nom sans préfixe ni tiret bas), et `textBlocks` reçoit le même texte (`sansNomsOutils`) : diffusé = enregistré (testé sur 200 découpages aléatoires). Les `contentBlocks` renvoyés au modèle restent intacts. Consigne ajoutée (point 4).

```ts
// AVANT — index.ts, streamLLMTurn
              if (pb.text || cited) textBlocks.push((pb.text ?? '') + cited);
              if (cited) params.onToken(cited);
```
```ts
// APRÈS
              if (pb.text || cited) textBlocks.push(nomsMasques ? sansNomsOutils((pb.text ?? '') + cited, nomsMasques) : (pb.text ?? '') + cited);
              if (cited) emettre(cited);
              fluxMasque?.vider();
```

## 5. Friction mixité (« Confirmez-vous la part de LLS à 60 % ? »)

### Cause
`bilanAvecMixite` (MIXITE-LLS-1) n'accepte une part que **lue** par la synthèse d'urbanisme du tour (statut « extraite ») ou **écrite** par l'utilisateur. Une part citée par le modèle depuis sa lecture du règlement ne compte pas (règle de sécurité voulue) ; la question rendue était longue et composite (part + seuil + article + prix bailleur), le modèle la reformulait et la reposait.

### Correction (garde conservée)
Interrupteur allumé : même blocage (aucun bilan, « jamais confirmée »), mais `question_unique` = « Confirmez-vous la part de logements sociaux à retenir : 60 % (art. UC 2) ? » et `bloc_choix` = puces « Oui, 60 % (art. UC 2) » / « Autre taux » (saisie libre ouverte), ajoutées **par le serveur** à la toute fin de la réponse (le modèle ne doit pas écrire d'autre bloc). La réponse cliquée « Mixité sociale : Oui, 60 % (art. UC 2) » contient la part : elle est reconnue comme écrite par l'utilisateur dans tous les tours suivants (l'historique de la conversation est lu), donc **jamais redemandée**. L'article vient de la synthèse du tour (même « à vérifier ») quand la part est la même, sinon il est omis.

```ts
// AVANT — agent/mixite-bilan.ts
    if (!declaree) {
      const valeur = …;
      const question = `La part de logements sociaux (${valeur}) n’a été ni lue au règlement … quelle part (ou quel nombre) …, avec son seuil et l’article du règlement, et quel prix de vente HT … ?`;
```
```ts
// APRÈS
    if (!declaree && o.chatFaisa2) {
      const q = questionMixite(partModele, nbModele, referenceMixiteDuTour(s.sorties, partModele));
      return { status: 'partial', …, data: { …, question_unique: q.question, bloc_choix: q.bloc, … } };
    }
    if (!declaree) { /* inchangé */ }
```

## 6. Narration interne visible (« Je dois passer par get_parcel_summary pour que le moteur accepte la surface… »)

### Cause
Les textes écrits par le modèle ENTRE deux appels d'outils sont diffusés tels quels (`streamLLMTurn` → `onToken`) et enregistrés (`textBlocks`) : rien ne distingue une phrase pour l'utilisateur d'une phrase sur la plomberie.

### Correction (remplace le filtre mot à mot du point 4 dans `streamLLMTurn`)
`FiltrePhrases` (chat-faisa-2.ts) découpe le texte en phrases (« . ! ? … » + espace, ou fin de ligne) ; une phrase est retirée si elle est à la première personne avec un nom d'outil ou un indice de plomberie (« en parallèle », « le moteur accepte », « passer par », « champ null », « summary »…), ou si elle parle d'un champ nul / d'un « summary » ; les autres phrases gardent leurs noms d'outils remplacés par un libellé ; blocs de code et lignes de tableau intacts. Le même objet sert au flux (`filtreFluxPhrases`, vidé à la fin de chaque bloc de texte) et au texte enregistré (`texteSansPlomberie`) : diffusé = enregistré (200 découpages aléatoires testés). Les `contentBlocks` renvoyés au modèle sont intacts. Délai d'affichage : une phrase au plus.

```ts
// AVANT — index.ts, streamLLMTurn
              if (pb.text || cited) textBlocks.push((pb.text ?? '') + cited);
// APRÈS
              if (pb.text || cited) textBlocks.push(nomsMasques ? texteSansPlomberie((pb.text ?? '') + cited, nomsMasques) : (pb.text ?? '') + cited);
              if (cited) emettre(cited);
              fluxMasque?.vider();
```

## 7. Assiette ignorée par les variantes (2 283 m² au lieu de 2 349 m²)

### Cause
`resoudreEntrees` (variantes-sources.ts) n'accepte la surface du modèle que si elle est une contenance (ou une somme de contenances) lue **dans les sorties retenues**, sinon prend `parcelle.surface_m2` de la dernière synthèse (AI0002 seule). Et `trierSourcesConversation` (FAISA-VARIANTES-2) écarte comme « autre parcelle » toute sortie d'un tour précédent qui ne porte pas exactement la parcelle courante : la lecture d'AI0001 (66 m²) n'est jamais reprise. FAISA-ASSIETTE ne consolide que la mission.

### Correction
- `assietteDesTextes` (variantes-conversation.ts) : assiette désignée par l'utilisateur (dernier message citant des parcelles : ≥ 2 références avec « assiette » / « unité foncière ») ;
- `trierSourcesConversation(…, { assiette })` : les sorties des parcelles de l'assiette ne sont plus « une autre parcelle » ;
- `surfaceAssiette` : surface = somme des contenances LUES de chaque parcelle (« AI0001 66 m² + AI0002 2 283 m² »), sinon chemin d'avant (jamais devinée) ; la surface du modèle différente est écartée, dite.
Posé par le serveur dans `_sources_du_tour.chat_faisa_2` (index.ts).

## 8. Mixité contradictoire (« lue UC 2 p. 24 » puis « déclarée par vous, non chiffrée »)

### Cause (deux chemins)
- variantes : `mxSyn` vient de la DERNIÈRE synthèse ; une synthèse plus récente (autre parcelle de l'assiette, ou lecture dont la mixité est « à vérifier » / non trouvée) remplace la règle lue plus tôt ; s'y ajoute l'écartement « autre parcelle » du point 7 ;
- bilan (`bilanAvecMixite`) : la synthèse PRÉCÉDENTE n'est relue que si le tour n'a pas de synthèse, et seulement sur EXACTEMENT les mêmes parcelles (`memesParcelles`) — une assiette AI0001+AI0002 contre une synthèse AI0002 → « non reprise ».

### Correction
`syntheseMixiteLue` : si la synthèse retenue ne chiffre pas la mixité, la dernière synthèse « ok » de la MÊME zone qui la chiffre (statut « extraite ») fournit la règle (variantes et bilan, dite « lue lors de la synthèse précédente ») ; bilan : relecture de la synthèse précédente aussi quand celle du tour ne chiffre pas, acceptée si ses parcelles sont dans l'assiette (ou celles du bilan) et de la même zone. La règle de sécurité est inchangée : une part ni lue ni écrite n'est jamais appliquée.

## 9. Bilan sur le plafond théorique (12 logements sur 1 598 m² SHAB)

### Cause
`calculer_bilan_financier` reçoit `sdp_m2` du modèle, qui a passé le plafond de capacité (1 880 m² = emprise × 2 niveaux, reculs non appliqués) au lieu du programme de la conversation (700 m² SDP).

### Correction
`sdpBilanAConfirmer` : SDP du bilan égale (± 1 m²) à un plafond connu (capacité ou programmes du tour, rappel des tours précédents) et non écrite par l'utilisateur → **aucun bilan**, une question « Quelle surface de plancher retenir pour le bilan ? 1 880 m² est le plafond théorique… ; la conversation parle de 700 m² » avec puces « 700 m² de SDP (programme) / 1 880 m² (plafond théorique) » (ajoutées par le serveur). Réponse cliquée ou surface écrite par l'utilisateur → bilan calculé. La variante retenue reste posée par FAISA-SUITE-1 (`appliquerVarianteRetenue`).

## 10. Garde des chiffres : « 4 021 €/m² » du moteur signalé sans source

### Cause
GARDE-CHIFFRES-2 (rapprochement par nature) classe l'occurrence du texte « logements sociaux » et ne la rapproche pas de la valeur du moteur rangée sous une autre famille (même faux positif que le test « MEP 28 · (todo) garde v2 »).

### Correction
`gardeChiffres({ sourcesCalcul })` : les sorties des OUTILS DE CALCUL aboutis du tour (`calculer_*`, `comparer_*`, `simuler_*`, barèmes de coûts) sont une source par VALEUR (aux arrondis près), quelle que soit la nature. Les chiffres du modèle (« 2 000–2 500 €/m² ») restent signalés.

## 11. Garde des chiffres : devis « 0,70 € à 12,60 € HT » signalé

### Cause
Le devis d'une mission (`proposer_mission`) rend des **jetons** ; la conversion en euros (grille : 1 jeton = 0,10 € HT, `eurDepuisJetons`, _shared/billing/catalogue.ts) n'apparaît dans aucune sortie : la garde ne trouvait pas 0,70 / 12,60.

### Correction
`sortiesDeCalcul` ajoute, pour chaque outil de devis abouti (`proposer_mission`, mission à la carte, film), sa sortie et ses jetons convertis en euros HT par la grille (`eurosDesJetons`) aux sources de la garde. Test CF2-12.

## 12 à 14. Mission de faisabilité (agent/mission.ts) — module `agent/chat-faisa-2-mission.ts`

### 12. Gabarit annoncé dans la synthèse de mission (« théoriquement compatible … R+2 » sous 7 m à l'égout)
**Cause** : la garde du rapport (rapport.ts, lot Q1) ne vérifie qu'une CITATION (article + page) pour la hauteur ; une phrase « compatible R+2 » passe si une règle de hauteur est citée, sans comparer le R+n à la valeur lue. En faisabilité, aucune règle de hauteur n'est même connue du moteur (`preuvesDesRegles` ne sert qu'à la conception).
**Correction** : la mission note la hauteur LUE par chaque `synthese_urbanisme` (`etat.hauteur_lue`, `hauteurLueDeSortie`) ; à la normalisation du rapport, toute phrase sans réserve qui annonce un R+n au-delà des niveaux pleins (`phraseGabarit`) est reformulée « À vérifier : … Gabarit : la hauteur lue (7 m, égout ou acrotère, Article UC 10, p. 28) permet R+1 en niveaux pleins de 3 m ; un R+2 suppose des combles au-dessus de l'égout ou des hauteurs d'étage réduites, à confirmer. » (synthèse, points forts → « à vérifier », justifications du classement) ; un programme R+2 au-delà du gabarit est dit dans les limites.

### 13. Prix du neuf de la mission (« 4 300 €/m² SHAB », leviers « 4 500–4 700 €/m² selon DVF »)
**Cause** : les hypothèses du bilan de mission (`hypotheses_communes.prix_vente_libre_eur_m2_shab`) sont posées par le modèle depuis DVF (ancien / tous biens) ; FAISA-ASSIETTE ne fait que qualifier la source ; la règle « prix du neuf strict » ne vit que dans `comparer_trois_programmes` (chat).
**Correction** (`prixNeufMission`, avant l'assemblage) : prix venu de DVF et non du neuf → repère ECLN du département (données locales `_shared/marche/ecln.ts`, appartements neufs réservés ; Pyrénées-Atlantiques 2026-T3 : 4 804 €/m² TTC hors parking → 4 003 €/m² HT à TVA 20 %), **bilans recalculés** (moteur `calculerChargeFonciere`, l'assiette FAISA-ASSIETTE se recalcule ensuite sur ce prix), source et limite explicites ; sans repère ECLN : prix gardé, « prix de vente du neuf à demander ». Les phrases qui donnent un prix DVF comme prix de vente sont reformulées (`phrasePrixDvf`).

### 14. Avertissement collé au milieu d'une phrase
**Cause** : `reformulerAVerifier` (rapport.ts) écrit « À vérifier : <phrase> — règle de destination (articles des occupations interdites / soumises à conditions) non citée (source, article et page requis). », appelé pour la synthèse, les points forts et le classement, en mission ET en conception.
**Correction** (interrupteur allumé ; éteint : texte d'avant) : « À vérifier : <phrase>. Règle de destination (occupations interdites ou soumises à conditions) : non citée, à vérifier (source, article et page). » — une phrase par règle manquante. (Le numéro d'article n'est pas inventé : le règlement de zone n'est pas lu à cet endroit.)

### Mineur : « Parcelle principale (2 283 m²) » dans le classement de l'assiette
Remplacé par « Assiette (2 349 m², AI0001 + AI0002) » dans la ligne de l'assiette (interrupteur allumé).

```ts
// AVANT — agent/mission.ts, normaliserRapport
  const brouillon = chargerBrouillon(etat.brouillon);
  …
  const r = assemblerRapportV2(brouillon, brut, {
  …
  if (m && faisaAssietteActif()) appliquerFaisaAssiette(r, m, brouillon);
```
```ts
// APRÈS
  let brouillon = chargerBrouillon(etat.brouillon);
  …
  const faisa2 = chatFaisa2Actif() && (m?.type === 'faisabilite' || m?.type === 'prospection_fonciere');
  const idu0 = Object.keys(brouillon.terrains)[0] ?? Object.keys(brouillon.bilans)[0] ?? null;
  const pn = faisa2 ? prixNeufMission(brouillon, idu0 ? idu0.slice(0, 5) : null) : null;
  if (pn) brouillon = pn.brouillon;
  const r = assemblerRapportV2(brouillon, brut, {
  …
  if (m && faisaAssietteActif()) appliquerFaisaAssiette(r, m, brouillon);
  if (pn) { (r.limites as string[]).push(...pn.limites); garderRapportMission(r, { hauteur: hl, ecln: pn.ecln, gabaritProgramme: … }); }
```
Tests : `agent/chat-faisa-2-mission.test.ts` (6 tests, CF2-M0 à M5, synthèse réelle d'Ascain).

## Reste à faire (non traité)
- **Stationnement des variantes** (2 pl/logement appliquées aux LLS) : la lecture du règlement (`_shared/urbanisme/regles.ts`) n'extrait que `stationnement_par_logement` ; les places par logement social et visiteurs ne sont prises que si le modèle les passe ET qu'on les retrouve avec l'article. Corriger = étendre l'extraction d'UC 12 (lot URBA) — non fait ici.
- Point 13 : le repère ECLN est DÉPARTEMENTAL (pas une étude des ventes neuves autour du terrain) ; la conversion HT à 20 % suppose une TVA pleine (pas de TVA réduite en zone ANRU / QPV). Décision d'Albé : garder ECLN par défaut ou poser la question à l'utilisateur.
- Point 12 en conception : la conception utilisait déjà la hauteur lue (« R+1 retenu ») ; seul l'avertissement (point 14) y change.
- Narration interne : la détection est volontairement étroite (première personne + outil/plomberie) ; une narration sans ces marqueurs reste affichée.

## Tests ajoutés (avec le code)
- `supabase/functions/copilot-chat/agent/chat-faisa-2.test.ts` (26 tests, CF2-0 à CF2-12 ; point 11 : CF2-12 ; points 6 à 10 : CF2-7a/b narration, CF2-8a-d assiette, CF2-9/9b mixité, CF2-10 SDP du bilan, CF2-11 garde) : interrupteur ; capacité éteinte identique à l'octet ; lectures du gabarit 7 m égout (R+1 1 880 m², R+1 + combles, R+2 à 2,33 m 2 820 m², question) ; acrotère/faîtage sans combles ; hauteur 9 m refusée sur la synthèse RÉELLE d'Ascain (réserve UCA citée) ; cohérence bilan ↔ capacité ; consigne ; texte affiché et garde (« 1 700 » invisible non signalé, « 4 500 » visible signalé, éteint identique) ; zone ABC ; noms d'outils et flux (200 découpages) ; question de mixité et `bilanAvecMixite` (garde conservée, confirmation reconnue, éteint identique) ; câblage d'index.ts.
- `supabase/functions/copilot-chat/chat-faisa-2-couts.test.ts` (3 tests) : `toolCoutsConstruction` réel avec doubles réseau, éteint (zone B2 transmise) / allumé (zone non transmise, B1 du référentiel dite).

## Décisions pour Albé
1. **Allumer `COPILOT_CHAT_FAISA_2`** après relecture (secret Supabase `COPILOT_CHAT_FAISA_2=actif`).
2. **Hauteur d'étage usuelle 2,70 m [H]** (hauteur sous plafond 2,50 m + plancher) utilisée seulement pour QUALIFIER la lecture « étage réduit » (jamais pour calculer) : à confirmer ou remplacer.
3. **Combles non chiffrés** : la lecture « R+1 + combles » donne la SDP des niveaux pleins seulement ; faut-il une hypothèse de surface de combles (part > 1,80 m) ?
4. **Noms d'outils dans les anciens messages** : le filtre est serveur (nouvelles réponses). Les conversations déjà enregistrées gardent les noms ; étendre `texteVisible`/`extraction.ts` côté front est possible (non fait : pas d'interrupteur côté front).
5. **Zone ABC de `simulateur dispositif fiscal`** (`zone` en paramètre, « appelle d'abord get_zonage_abc ») : même risque de zone de mémoire, non traité ici.
6. La garde « texte affiché » reproduit les règles du front à la date du 15/12 : toute évolution de `CopilotMessage.tsx` / `rapportAnalyse.ts` (coupe « Ce qu'il faut retenir ») devra être reportée dans `texteAfficheParLeChat`. Option : afficher plutôt les lignes jetées par l'annexe (correction front).
7. `comparer_trois_programmes` garde sa propre provenance des entrées (FAISA-VARIANTES) ; les lectures `gabarit_options` n'y sont pas ajoutées.

## Vérifications (comparées à MEP 35 : npm test 2 411 / 2 395 verts / 0 rouge ; fonctions 2 930 verts / 17 rouges connus)
| Contrôle | Résultat |
|---|---|
| `npx tsc -b` | 0 erreur |
| `npx vite build` | réussi (1 min 39 s) |
| `npm test` | 2 411 tests, 2 395 verts, 0 rouge, 16 ignorés — identique (front non modifié) |
| `npx tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json --noEmit` | 0 erreur |
| tests des fonctions (node + deno-node) | 3 001 tests, **2 965 verts**, **17 rouges = les 17 connus** (16 Deno-only + mep-28-interactions daté), 10 todo, 9 ignorés ; +35 verts = les 35 nouveaux tests |
| taille `node scripts/preparer-deploiement.mjs copilot-chat` | sources 331 fichiers / 7 343 220 octets → copie **305 fichiers, 3 712 928 octets** (< 4 000 000) ; MEP 35 : 303 fichiers, 3 677 824 octets |
| fonctions touchées (fermeture) | **copilot-chat** seule (verify_jwt = false, config.toml inchangé) |

Aucun test, golden, fixture ou assertion existant modifié : pas de commit « À VALIDER PAR ALBÉ ».
