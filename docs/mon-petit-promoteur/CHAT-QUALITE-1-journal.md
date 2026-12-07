# CHAT-QUALITE-1 — journal

Branche `chat-qualite-1`, créée depuis `main` = `3011492e` (MEP-9, copilot-chat v363). Travail du 04/12 au 07/12/2026
(interruption 04/12 → 07/12 : limite d'usage ; reprise sans perte, clone et commit `973feece` intacts).

Commits :
- `973feece` — réponse finale seule dans le document, tours séparés, dossier banque sans « non déclarés », assurance
  emprunteur explicite ;
- `fc4d0788` — complément demandé par RISQUES-4 (journal RISQUES-4 § 6) : relais des nouveaux champs de risques et de PPR.

Aucune modification des fonctions de risques, de `_shared/georisques` ni de `_shared/urbanisme`. Aucun golden régénéré,
aucun test existant modifié. Aucun push, déploiement, migration ni secret.

## 1. Constats et causes

| Constat (production, 04/12) | Cause trouvée |
|---|---|
| « …puis j'interroge les risques en parallèle.Voici l'analyse… » dans la Conclusion du document | `runOrchestrator` (copilot-chat/index.ts) : `finalText += turn.textBlocks.join('\n')` — le texte de chaque tour était collé au précédent sans séparateur ; dans le flux, les jetons du tour suivant suivaient aussi sans séparateur. Côté site, `documentModele.ts` prend tout le texte avant le premier titre comme « Conclusion », brouillon compris. |
| « revenus complémentaires non déclarés (loyers, dividendes) » dans un dossier banque | Aucune consigne ni aucun gabarit ne contient cette formule (recherche dans copilot-chat, `_shared`, `reponse-blocs.ts`, `export/dossierBanque.ts`) : le modèle l'a inventée en rédigeant un dossier banque dans le chat. |
| Taux d'effort 78 % sans assurance emprunteur | Calcul posé par le modèle. Le dossier banque établi par code (`src/spaces/copilot/rendu/export/dossierBanque.ts`) est celui d'une OPÉRATION de promotion (bilan, programme) : il ne calcule ni mensualité ni taux d'effort. Donc : consigne renforcée, pas de calcul par code. |

## 2. Correctifs (AVANT → APRÈS)

### 2.1 Tours du modèle séparés (copilot-chat/index.ts + `agent/segments-texte.ts`, nouveau)

AVANT (boucle principale) :
```ts
      onToken: (delta) => sse.send({ type: 'token', delta }),
...
    finalText += turn.textBlocks.join('\n');
```
APRÈS :
```ts
      // CHAT-QUALITE-1 : le texte d'un nouveau tour commence un nouveau paragraphe (plus de « .Voici » collé).
      onToken: emetteurDeTour((delta) => sse.send({ type: 'token', delta }), () => sse.texteDiffuse),
...
    finalText = joindreSegment(finalText, turn.textBlocks.join('\n'));
```
AVANT (passe de clôture) :
```ts
        onToken: (delta) => sse.send({ type: 'token', delta }),
...
      finalText += (finalText ? '\n' : '') + finalTurn.textBlocks.join('\n');
```
APRÈS :
```ts
        onToken: emetteurDeTour((delta) => sse.send({ type: 'token', delta }), () => sse.texteDiffuse),
...
      finalText = joindreSegment(finalText, finalTurn.textBlocks.join('\n'));
```
`separateurSegments` : rien au début, rien si le texte finit déjà par une ligne vide, `\n` s'il finit par un retour à la
ligne, sinon `\n\n`. Les jetons du modèle ne sont jamais modifiés ; un tour sans texte n'émet rien.

### 2.2 Document : réponse finale seule (`src/spaces/copilot/document/documentModele.ts`)

AVANT :
```ts
  const md = sansBlocsTechniques(params.texte);
  const blocs = decouperBlocs(md);
```
APRÈS :
```ts
  // CHAT-QUALITE-1 : réponse finale seule (sans le brouillon d'avant-outils), formulations neutres pour une banque.
  const md = neutraliserFormulationsBancaires(sansBrouillonOutils(sansBlocsTechniques(params.texte)));
  const blocs = decouperBlocs(md);
```
`sansBrouillonOutils` (nouveau, exporté) : en tête du texte seulement (avant le premier titre), retire chaque segment
(paragraphe, ligne, ou morceau séparé par une jonction collée « .Voici ») dont la DERNIÈRE phrase annonce une action du
modèle à la première personne (« je vais… », « je commence par… », « je l'interroge… », « laissez-moi… »), tant qu'une
réponse suit. Garde-fous : rien n'est retiré si seule l'annonce existe, ni après le premier segment qui n'est pas une
annonce, ni dans les sections ; « ci-dessous / ci-après » (annonce du contenu de la réponse) n'est pas retiré ; segment
> 700 caractères, liste, tableau ou titre jamais retiré. Fonctionne aussi sur les messages DÉJÀ enregistrés (collés).
Le résumé du chat (`resumeChat`) et l'aperçu profitent du même découpage.

### 2.3 Dossier banque : formulation neutre

Nouveau module partagé `supabase/functions/_shared/conversation/formulations-bancaires.ts` (serveur et site) :
`neutraliserFormulationsBancaires` remplace « revenus / ressources / loyers / dividendes … non déclaré(e)(s) » par
« … non mentionné(e)(s) ici » (accord conservé). Les autres emplois (« aucun logement social déclaré », « type non
déclaré ») sont laissés tels quels.

AVANT (fin de `runOrchestrator`) :
```ts
  return {
    finalText,
```
APRÈS :
```ts
  // CHAT-QUALITE-1 : jamais « revenus non déclarés » dans le message enregistré (dossier pour une banque).
  finalText = neutraliserFormulationsBancaires(finalText);

  return {
    finalText,
```
Cas réel : « soit des revenus complémentaires non déclarés (loyers, dividendes) » → « soit des revenus complémentaires
non mentionnés ici (loyers, dividendes) ». Limite : pendant le flux, le texte déjà diffusé n'est pas réécrit ; le message
enregistré, le document et ses exports le sont.

### 2.4 Consigne de financement bancaire (`agent/financement-bancaire.ts`, nouveau)

AVANT :
```ts
  if (quartierAuTour) system = `${system}\n\n${CONSIGNE_QUARTIER}`;
```
APRÈS :
```ts
  if (quartierAuTour) system = `${system}\n\n${CONSIGNE_QUARTIER}`;
  // CHAT-QUALITE-1 : banque, prêt, dossier de financement → formulations neutres et assurance emprunteur explicite.
  if (demandeFinancementBancaire(userText)) system = `${system}\n\n${CONSIGNE_FINANCEMENT_BANCAIRE}`;
```
La consigne n'est ajoutée qu'aux tours qui parlent de banque / prêt / taux d'effort / mensualité / capacité d'emprunt /
plan de financement (partie VARIABLE du prompt) : le prompt système fixe, figé par les goldens, est inchangé. Contenu :
jamais rien qui suggère de dissimuler ou d'omettre ; jamais « revenus non déclarés » → « revenus non mentionnés ici
(loyers, dividendes…), à justifier auprès de la banque » ; mensualité et taux d'effort toujours « hors assurance
emprunteur » explicite, OU assurance incluse avec l'hypothèse affichée comme hypothèse (taux annuel en % du capital, à
confirmer par l'offre) ; norme HCSF : 35 % assurance comprise, 25 ans (27 avec différé de 2 ans) ; une comparaison au
plafond avec un chiffre hors assurance doit le dire.

Pas de calcul par code : aucun outil ne calcule le taux d'effort, et en ajouter un modifierait le registre (golden
`outils-*.json`). À proposer dans un lot dédié si Albé veut un chiffrage par le moteur (outil ou module du dossier banque
particulier, avec hypothèse d'assurance paramétrable).

Sources réglementaires vérifiées (WebSearch / WebFetch, 04/12) :
- Ministère de l'Économie, HCSF, « Mesure relative à l'octroi de crédits immobiliers » :
  https://www.economie.gouv.fr/hcsf/mesures/mesure-relative-loctroi-de-credits-immobiliers — décision D-HCSF-2021-7 du
  29/09/2021, applicable au 1er janvier 2022 ; taux d'effort ≤ 35 % ; maturité ≤ 25 ans (tolérance de 2 ans de différé) ;
  flexibilité 20 % (D-HCSF-2023-2). La page ne précise pas elle-même l'inclusion de l'assurance.
- Crédit Agricole, « Taux d'endettement maximum » :
  https://e-immobilier.credit-agricole.fr/conseils/financement/taux-endettement-maximum — « plafond de 35 % d'endettement
  (assurance comprise) », durée maximale 25 ans, 27 ans pour une construction avec différé.

### 2.5 Complément RISQUES-4 (commit `fc4d0788`, copilot-chat/index.ts uniquement)

Tous les ajouts ne sont posés QUE si le champ existe dans la réponse (fonctions d'avant RISQUES-4 : comportement actuel).

AVANT (`summarizeRisks`, catégories) :
```ts
      criteres_mesures: c.criteres_mesures ?? null,
      criteres_total: c.criteres_total ?? null,
    }));
```
APRÈS :
```ts
      criteres_mesures: c.criteres_mesures ?? null,
      criteres_total: c.criteres_total ?? null,
      ...(typeof c.mesure === 'string' ? { mesure: c.mesure } : {}),
      ...(texteCourt(c.libelle, 300) ? { libelle: texteCourt(c.libelle, 300) } : {}),
      ...(Array.isArray(c.criteres_non_mesures) ? { criteres_non_mesures: c.criteres_non_mesures } : {}),
      ...(c.niveau_minimal !== undefined ? { niveau_minimal: c.niveau_minimal ?? null } : {}),
    }));
    if (categories.some((c: JsonLibre) => c?.mesure === 'partielle')) {
      out.consigne_categories = "Catégorie « mesure: partielle » : écris « partiellement mesuré » … jamais « non mesuré », « nul » ni une note sur 100 …";
    }
```
- `confiance.categories_partielles` relayé ; bloc d'étude : ligne « Catégories PARTIELLEMENT MESURÉES ».
- `buildRiskStudyBlock` — AVANT : `if (c.score_securite == null) lines.push('- X : NON MESURÉ (aucune source disponible) …')`.
  APRÈS : `if (c.mesure === 'partielle') { lines.push(`- ${c.libelle} — ne PAS écrire « nul » ni de note sur 100 …`); continue; }`
  avant ce test.
- `faits.inondation` : `ppri_au_point`, `detail`, `nb_arretes_inondation` ; `consigne` (fonction `consignePpri`) dès que
  `ppri === true` : « jamais « aucun PPRI » » ; si `ppri_au_point === false` : « PPRI sur la commune, non retourné au
  point — à vérifier sur la carte du PPRI. N'écris jamais « aucun PPRI », ni « la parcelle est en zone inondable » ».
  Reprise dans le bloc d'étude (lignes « PPRI : … », « Inondation (source) : … »).
- `faits.gaspar_note_insee` (CatNat et PPR lus à la commune) ; ligne « GASPAR : … » dans le bloc.
- `summarizePprDedicated` (get_ppr_detail) : `portee_test_perimetre` + `consigne_perimetre` : jamais « formellement
  incluse », « la parcelle est dans le PPR » ni « entièrement » ; « le centre de la parcelle est situé dans le périmètre
  numérisé de … ; la zone réglementaire reste à lire dans le PPR » ; PPR et révision coexistants signalés.
  `summarizePprDedicated` est désormais exporté (pour le test).
- Aucun « conforme » dans les textes ajoutés (testé).

## 3. Tests

Nouveaux (tous échouent sur l'ancien code, vérifié en remettant l'ancien fichier le temps de l'essai) :
- `src/spaces/copilot/document/chatQualite1.test.ts` (6 tests) — les trois textes réels collés (Georges Mandel, AI 0001
  d'Ascain, dossier banque) : Conclusion = réponse finale ; formulation neutre ; garde-fous « aucun contenu perdu ».
  Ancien code : 5 échecs / 6.
- `supabase/functions/copilot-chat/agent/chat-qualite-1.test.ts` (7 tests) — flux et message simulés sur deux tours avec
  les trois cas réels ; câblage dans index.ts ; formulation « non déclarés » ; consigne et norme HCSF. Ancien index.ts :
  2 échecs (câblage) ; les autres portent sur des modules qui n'existaient pas.
- `supabase/functions/copilot-chat/chat-qualite-1-risques.test.ts` (6 tests) — réponse au format RISQUES-4 (Paris 16e)
  et au format antérieur. Ancien index.ts : 5 échecs / 6.

Commandes (VM) :
```
# site
ESBUILD_MODULE=$HOME/work/vc/node_modules/esbuild/lib/main.js node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/document/chatQualite1.test.ts
# serveur
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/chat-qualite-1.test.ts supabase/functions/copilot-chat/chat-qualite-1-risques.test.ts
```

Résultats :
| Contrôle | Résultat |
|---|---|
| Serveur, toutes les suites (223 fichiers, un par un) après `973feece` | 1 611 réussis, 16 échecs = exactement les 16 fichiers d'environnement connus (PGlite, unpdf, interior-architect, agent-action-envoyer ; liste identique à celle de la MEP-9) |
| Serveur, 114 fichiers de copilot-chat relancés après `fc4d0788` | 922 réussis, 10 échecs = les 10 fichiers d'environnement connus de copilot-chat (PGlite) |
| Goldens registre (17), urbanisme (11), mission-carte (11) | verts, SANS régénération |
| `securite-p0-bilan` | 7/7, fichier inchangé |
| `chat-risques-1` (existant) | 10/10 |
| Front (222 fichiers, un par un) | 1 533 réussis, 1 échec ponctuel (`lecturePlanNavigateur.test.ts`, relancé seul : 6/6) ; 4 fichiers coupés à 40 s (montage lent, `exceljs`) : `rapportExport` relancé seul 10/10 ; `conceptionLogique`, `chiffrageBilanChat`, `responseExport` n'ont pas fini en 170 s dans la VM (déjà signalés lents par INTEGRATION-8/9) — leur graphe d'imports n'atteint AUCUN fichier modifié ici (vérifié par script). À relancer sous Windows (`npm test`). |
| Front, tests qui importent copilot-chat/index (`texteVisible`, `cartesAffichees`) après le complément | 10/10 |
| tsc copilot-chat (`__outils__/tsc/tsconfig.index.json`) | 0 erreur (après chaque commit) |
| tsc front ciblé (config temporaire étendant `tsconfig.app.json` : documentModele, ses tests, PanneauDocument, ApercuDocument) | 0 erreur |
| Copie compacte (`preparer-deploiement.mjs` + `taille-fonction.mjs --max 4000000`) | 215 fichiers, 3 814 536 octets, code 0 |

## 4. Commandes PowerShell (Albé)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-chatqualite chat-qualite-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-chatqualite\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-chatqualite

# Tests ciblés
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/chat-qualite-1.test.ts supabase/functions/copilot-chat/chat-qualite-1-risques.test.ts supabase/functions/copilot-chat/registre-golden.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/document/chatQualite1.test.ts src/spaces/copilot/document/documentModele.test.ts

# Déploiement de copilot-chat (après relecture ; sortie NON redirigée)
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Le site (document, `documentModele.ts`) part avec la prochaine fusion de `chat-qualite-1` dans `main`.
Le complément RISQUES-4 fonctionne avec risk-study / ppr-detail d'avant ET d'après RISQUES-4 : l'ordre des déploiements
est libre.

Retour arrière (copilot-chat seul) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ9
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```

Essais réels conseillés après déploiement : (1) « analyse les risques du 29 avenue Georges Mandel, Paris » → le chat
affiche deux paragraphes distincts, la Conclusion du document commence par « Voici… » ; (2) « prépare mon dossier banque
pour 878 750 € » → pas de « non déclarés », mensualité marquée « hors assurance » ou assurance chiffrée en hypothèse ;
(3) PPR d'Ascain → ni « formellement incluse » ni « aucun PPRI ».

## 5. Récapitulatif pour Codex

```
Projet Mimmoza (SaaS PropTech, fonction Supabase copilot-chat + site React). Branche chat-qualite-1 (depuis main
3011492e), commits 973feece et fc4d0788.
1) Texte d'avant-outils collé à la réponse finale (« …en parallèle.Voici… ») :
   - supabase/functions/copilot-chat/agent/segments-texte.ts (nouveau) : separateurSegments / joindreSegment /
     emetteurDeTour ; index.ts (runOrchestrator) joint les tours par un paragraphe, dans le flux SSE et dans finalText.
   - src/spaces/copilot/document/documentModele.ts : sansBrouillonOutils retire, en tête du texte, les segments
     d'annonce d'action du modèle (« je vais… », « je l'interroge… ») ; marche aussi sur les anciens messages collés.
2) Dossier banque : supabase/functions/_shared/conversation/formulations-bancaires.ts (nouveau) remplace « revenus …
   non déclarés » par « … non mentionnés ici » (message enregistré + document). agent/financement-bancaire.ts (nouveau) :
   consigne ajoutée aux tours qui parlent de banque/prêt (partie variable du prompt, goldens intacts) : formulations
   neutres, assurance emprunteur explicite ou en hypothèse affichée, norme HCSF 35 % assurance comprise / 25 ans
   (D-HCSF-2021-7). Pas de calcul de taux d'effort par code (aucun moteur ne le calcule).
3) Complément RISQUES-4 (index.ts) : summarizeRisks relaie categories[].mesure/libelle/criteres_non_mesures/
   niveau_minimal, confiance.categories_partielles, inondation.ppri_au_point/detail/nb_arretes_inondation,
   gaspar.note_insee ; « partiellement mesuré » au lieu de « NON MESURÉ » ; jamais « aucun PPRI » si ppri vrai ;
   get_ppr_detail relaie stats.portee_test_perimetre et interdit « formellement incluse ». Champs absents = comportement
   d'avant. summarizePprDedicated exporté.
Tests : chatQualite1.test.ts (site), agent/chat-qualite-1.test.ts et chat-qualite-1-risques.test.ts (serveur) ;
goldens non régénérés ; serveur = seuls les 16 échecs d'environnement connus ; tsc copilot-chat 0 ; copie 3 814 536 o.
Non fait : déploiement (Albé), fusion dans main, relance Windows de conceptionLogique / chiffrageBilanChat /
responseExport (trop lents dans la VM, non touchés).
```
