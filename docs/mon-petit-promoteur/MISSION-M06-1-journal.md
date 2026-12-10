# MISSION-M06-1 — journal (10/12/2026)

Branche `mission-m06-1`, créée depuis `mission-m07-1` (7b779372, qui contient parcours-integration-2). C'est une
PROPOSITION : pas de push, aucun déploiement, aucune dépense, aucun appel à un modèle, aucune base de données, aucun prix
modifié, aucune branche existante modifiée. Le dossier principal du site reste sur `main`.

Fichiers NON touchés (autres agents) : `_shared/urbanisme/chiffres.ts`, classification des servitudes, `_shared/urbanisme/rnu.ts`,
`src/spaces/copilot/**`. Branches `urba-rnu-1` (b0729676) et `urba-ruptures-1` (104fdcd3) NON fusionnées.

Tout le nouveau comportement est derrière **`COPILOT_MISSION_M06_QUESTION=actif`** (ÉTEINT par défaut ; seule la valeur exacte
« actif » l'allume). Éteint : la mission est identique à l'octet près au code d'avant, prouvé sur les 10 parcelles réelles
(sortie de 7b779372 figée dans `eteint-avant.json`, comparée en JSON complet).

| Commit | Contenu |
|---|---|
| `07b3cba8` | code : question de M06, M03 « à compléter », reprise, M13 / M17 / pont M07 |
| `8c19b851` | code : « je ne sais pas » arrête aussi M13 (défaut trouvé par les tests) ; « espaces » n'est plus lu « CES » |
| `8a6b513c` | tests + fixtures réelles copiées de parcours-banc-4 + sortie du code d'avant figée |
| `ded28ff4` | accroche `synthese.rnu` (urba-rnu-1) : secteur de carte communale TYPESECT 03 → M06 arrêté, remboursé |
| `7cd4fcab` | motif sans point doublé ; Bayonne ajouté au test |
| (ce commit) | ce journal |

Aucun golden modifié (registre 17/17, mission-carte 11/11, urbanisme 11/11 sans régénération) : pas de commit « GOLDEN À
VALIDER PAR ALBÉ ». Aucune assertion existante modifiée.

## 1. Ce qui change (interrupteur allumé)

**Rupture 1 — M06 pose une question.** Quand M03 n'a lu AUCUNE règle chiffrée (aucune règle extraite avec une valeur,
aucune enveloppe chiffrée, aucun chiffre lu), M06 ne tombe plus en panne : la mission se met en attente avec la question

> Mimmoza n’a lu aucune règle chiffrée pour ce terrain : quelle hauteur maximale (en mètres) ou quel nombre de niveaux, et
> quelle emprise au sol maximale (en % du terrain ou en m²) lisez-vous dans votre règlement ? Vous pouvez aussi répondre
> « je ne sais pas ».

- Réponse avec hauteur (ou niveaux) ET emprise → M06 livré, valeurs marquées **« déclarées par l’utilisateur, non
  vérifiées »**, présenté comme un plafond (« au plus N logements »). M13, le dossier banque (M17) et le pont vers M07
  reprennent la mention.
- « je ne sais pas » → M06 **remboursé avec sa raison** ; M13 (qui en dépend) est arrêté et remboursé ; la mission se clôt
  avec ce qui ne dépend pas de M06 (M01, M03, M04, M05…).
- Réponse incomplète (hauteur sans emprise, pourcentages ambigus) → la question est reposée, rien n'est repris.
- Aucune hauteur ni emprise n'est jamais supposée. Une valeur lue au document graphique (Castelnau : R+2+A, 3 niveaux)
  est CITÉE dans la question, jamais reprise d'office.

**Rupture 2 — M03 reste livré mais le dit.** Le document est produit, donc M03 reste « livré » (pas de passage en échec :
il ne serait pas juste de rembourser une synthèse effectivement produite — zonage, risques, servitudes, sources). Il porte
un bloc « **Aucune règle chiffrée lue — à compléter** » avec le motif (règlement écrit non lu, RNU, carte communale…), et
ses données `a_completer: true`, `regles_chiffrees_lues: 0`, `motif_a_completer`, `valeurs_graphiques` sont transmises :
question de M06, tableau de M06, avertissement de M13, ligne « Urbanisme » du dossier banque, consigne au modèle.

**Accroche urba-rnu-1.** Si `synthese.rnu` existe (branche urba-rnu-1, `COPILOT_URBA_RNU`) : statut
`non_ouvert_a_la_construction` (carte communale, TYPESECT 03, Riguepeu « ZN ») → M06 s'arrête avec le motif « secteur de la
carte communale non ouvert à la construction (ZN, TYPESECT 03), sauf exceptions prévues par la loi : aucun programme
calculé ; à vérifier en mairie… (un certificat d’urbanisme peut le confirmer) » et est remboursé ; autres statuts et RNU :
la question est posée. Sans le champ (cas actuel) : rien n'est lu. Aucune dépendance à la branche.

Exemple réel (Castelnau-le-Lez CM0412, fixture parcours-banc-4), réponse « R+2, emprise 40 % » :
emprise 40 % × 601 m² = 240 m², × 3 niveaux = **720 m² de SDP**, 612 m² SHAB, **au plus 9 logements** ; M13 demande ensuite
le prix du neuf (DVF non rejoué ici) : aucun prix inventé.

## 2. AVANT / APRÈS

### 2.1 `copilot-chat/agent/mission-carte-saisie.ts`

AVANT
```ts
export function prealableM06(o: { readonly chiffres?: boolean } = {}): Prealable {
  return (c) => Promise.resolve().then(() => {
    const u = obj(c.livres.get('M03')?.donnees);
    if (!c.livres.has('M03')) return undefined;
    const sdp = nb(u.sdp_brute_m2);
    if (sdp !== null && sdp > 0) return undefined;
    …
    if (emprise === null || emprise <= 0) return undefined;   // → M06 tombe en panne, sans question
```
APRÈS
```ts
export function prealableM06(o: { readonly chiffres?: boolean; readonly question?: boolean } = {}): Prealable {
  return (c) => Promise.resolve().then(() => {
    …
    if (sdp !== null && sdp > 0) return undefined;
    // MISSION-M06-1 (interrupteur éteint : jamais atteint) : M03 n'a lu AUCUNE règle chiffrée.
    if (o.question && u.a_completer === true) return reglesDeclareesOuQuestion(c, u);
    …  // reste inchangé
```
NOUVEAU (fin du fichier) : `m06QuestionActif`, `CHAMP_REGLES_DECLAREES = 'regles_m06_declarees'`, `MENTION_DECLARE`,
`TEXTE_M03_A_COMPLETER`, `QUESTION_REGLES_M06`, `EXEMPLE_REGLES_M06`, `lireReglesDeclarees` (« R+2, emprise 40 % »,
« 9 m et 300 m² », « 4 niveaux, CES 0,6 », « je ne sais pas »), `reglesDeclareesOuQuestion` :
```ts
if (u.rnu_statut === 'non_ouvert_a_la_construction') throw new PanneModule(`secteur de la carte communale non ouvert à la construction (…)…`);
if (r?.inconnu) throw new PanneModule(`aucune règle chiffrée lue par Mimmoza (${motif}) et règles non connues de l’utilisateur (« je ne sais pas ») : programme non calculé, aucune hauteur ni emprise n’est supposée ; …`);
if (!r) throw question('');                       // SaisieRequise : la mission attend
emprise = r.emprise.m2 ?? round(terrain × pct / 100) // % sans surface connue, ou emprise > terrain : question reposée avec la raison
return { programme_declare: { sdp_m2: emprise × niveaux, …, source: '… déclarées par l’utilisateur, non vérifiées …' } };
```
AVANT
```ts
  if (champ === CHAMP_HAUTEUR_SAISIE) return lireHauteurSaisie(texte);
  return null;
```
APRÈS
```ts
  if (champ === CHAMP_HAUTEUR_SAISIE) return lireHauteurSaisie(texte);
  if (champ === CHAMP_REGLES_DECLAREES) return lireReglesDeclarees(texte);
  return null;
```
AVANT (`repriseDuTour`)
```ts
  const hauteur = lireHauteurSaisie(p.message);
  if (prix === null && projet === null && hauteur === null) return null;
```
APRÈS
```ts
  const hauteur = lireHauteurSaisie(p.message);
  const regles = m06QuestionActif(p.lire) ? lireReglesDeclarees(p.message) : null;   // éteint : null
  if (prix === null && projet === null && hauteur === null && regles === null) return null;
  …
  if (attente.champ === CHAMP_REGLES_DECLAREES && m06QuestionActif(p.lire) && (regles !== null || hauteur !== null)) return { champ: attente.champ, valeur: regles, origine: 'chat' };
```
`consigneRepriseMission` : libellé propre au nouveau champ (sinon texte d'avant).

### 2.2 `copilot-chat/agent/mission-carte-reels.ts`

AVANT
```ts
function m03(appeler: AppelerOutil, chiffres = false): Executeur {
  …
    return { blocs: [...blocs, texte(`_${MENTION_PROFESSIONNEL}_ …`)], …, donnees: { …, ...(chiffres && … ? { chiffres: d.chiffres } : {}) } };
```
APRÈS
```ts
function m03(appeler: AppelerOutil, chiffres = false, question = false): Executeur {
  …
    const vide = question ? aucuneRegleChiffree(d, chiffres) : null;            // éteint : null
    const blocVide = vide ? [texte('### Aucune règle chiffrée lue — à compléter …motif… valeurs graphiques…')] : [];
    return { blocs: [...blocs, ...blocVide, texte(`_${MENTION_PROFESSIONNEL}_ …`)], …,
      donnees: { …, ...(vide ? { a_completer: true, regles_chiffrees_lues: 0, motif_a_completer, valeurs_graphiques, rnu_statut?, rnu_secteur?, rnu_explication? } : {}) } };
```
NOUVEAU : `aucuneRegleChiffree(d, chiffres)` (pur) et `secteurRnu(d)` (lit `d.rnu.constructibilite` s'il existe).

AVANT
```ts
function m06(plafondSaisi = false, chiffres = false): Executeur {
  return (c) => Promise.resolve().then(() => {
    const f = foncierDe(c);
    const u = obj(c.livres.get('M03')?.donnees);
```
APRÈS
```ts
function m06(plafondSaisi = false, chiffres = false): Executeur {
  return (c) => Promise.resolve().then(() => {
    const f = foncierDe(c);
    const u = obj(c.livres.get('M03')?.donnees);
    const declare = (c.prealable?.programme_declare ?? null) as ProgrammeReglesDeclarees | null;   // éteint : jamais présent
    if (declare) return m06Declare(c, f, u, declare);   // NOUVEAU : même moteur SDP → SHAB → logements, « au plus », mention
```
M13 — AJOUT dans `avertissements` (seulement si `M06.regles_declarees`) :
« Programme calculé avec une hauteur (N niveau(x)) et une emprise déclarées par l’utilisateur, non vérifiées : aucune règle
chiffrée lue par Mimmoza (M03 à compléter). »

AVANT
```ts
  return { M06: chiffres ? prealableM06({ chiffres: true }) : prealableM06(), M13: … };
```
APRÈS
```ts
  const question = o.m06Question ?? m06QuestionActif();
  return { M06: question ? prealableM06({ ...(chiffres ? { chiffres: true } : {}), question: true }) : chiffres ? prealableM06({ chiffres: true }) : prealableM06(), M13: … };
```
`executeursReels` : `M03: m03(o.appeler, chiffres, o.m06Question ?? m06QuestionActif())` ; option `m06Question?`.

### 2.3 `_shared/mission-carte/execution.ts` (défaut trouvé par les tests)

Après « je ne sais pas », M06 était remboursé mais M13, mis « en attente » avec lui, n'était PAS retiré par la cascade
(qui ne vise que les modules `devis` / `en_attente`) : M13 posait alors la question du PRIX pour un programme inexistant.

AVANT
```ts
    if (livres.has(code)) continue; // reprise : déjà livré
    // Phase 2 : un dépendant d'un module en attente attend lui aussi …
```
APRÈS
```ts
    if (livres.has(code)) continue; // reprise : déjà livré
    if (p.saisies && CLE_ARRET_DEPENDANTS in p.saisies) {   // clé 'regles_m06_declarees', posée seulement interrupteur allumé
      const amontKo = ligne.depend_de.find((d) => !livres.has(d) && p.port.etat(d)?.regle === true && p.port.etat(d)?.statut !== 'livre');
      if (amontKo) {
        const e = await p.port.terminer(code, 'annule', [], `Dépend de ${amontKo}, arrêté : non démarré`);   // même voie que la clôture
        journal.push(`${code} : arrêté (dépend de ${amontKo}), …`); continue;
      }
    }
```
Sans la clé (toutes les missions d'aujourd'hui) : rien ne change. Le défaut existe aussi, latent, pour la hauteur saisie de
Lyon (`hauteur_ou_niveaux`) si M06 tombe en panne après la réponse : non corrigé ici (comportement éteint inchangé) —
décision D-M06-4.

### 2.4 `copilot-chat/agent/mission-carte.ts`

- `reponseDuContexte` : accepte `regles_m06_declarees` seulement interrupteur allumé.
- `noteTerrainBati` : AJOUT (seulement si `M03.a_completer`) « IMPORTANT : la synthèse d’urbanisme (M03) est livrée mais SANS
  AUCUNE RÈGLE CHIFFRÉE LUE — dis « aucune règle chiffrée lue, à compléter » … DÉCLARÉES PAR L’UTILISATEUR, NON VÉRIFIÉES ».
- `reprendreReel` : branche `CHAMP_REGLES_DECLAREES` (saisie enregistrée, note de reprise) ; question et exemple reposés
  si la réponse est illisible.

### 2.5 `copilot-chat/agent/mission-carte-documents.ts` (M17) et `_shared/projet/pontMission.ts` (M07)

AVANT
```ts
['Urbanisme', `statut ${…}${zone}`, 'M03 — synthèse d’urbanisme'],
['Programme', `… logements [H]${hauteur_saisie ? ' — hauteur saisie …' : ''}`, 'M06 — moteur de bilan'],
```
APRÈS
```ts
['Urbanisme', `statut ${…}${zone}${u.a_completer === true ? ' — aucune règle chiffrée lue, à compléter' : ''}`, …],
['Programme', `… ${regles_declarees ? ' — hauteur (N niveau(x)) et emprise déclarées par l’utilisateur, non vérifiées (aucune règle chiffrée lue)' : ''}`, …],
```
`demandeDossierProjetDepuisMission` : si `M06.regles_declarees`, `urbanisme.niveaux` et `urbanisme.emprise_max_m2` transmis au
moteur avec la note « DÉCLARÉS par l’utilisateur, non vérifiés (aucune règle chiffrée lue) ».

## 3. Tests

Lancés dans la copie `/tmp/m06` (Node 22.23, `--experimental-transform-types`, shim `deno-node.mjs`), un fichier par appel.

**Nouveaux (11)** — `copilot-chat/agent/mission-m06-1.test.ts`, mission RÉELLE rejouée (`executeursReels`,
`prealablesReels`, `executerMission` / `reprendreMission`, port en mémoire) par `__fixtures__/mission-m06-1/harnais.ts` sur
les fixtures RÉELLES copiées de parcours-banc-4 (e3a74800 : `cas.json` = parcelles.json + parcelles-elargies.json,
`urbanisme/`, `georisques/`) :
1. interrupteur (seul « actif » ; clé partagée avec execution.ts) ;
2. **éteint = code d'avant à l'octet près** sur les 10 parcelles (défaut et forcé éteint), contre `eteint-avant.json` figé
   par `figer-avant.ts` sur l'extraction de 7b779372 ;
3. allumé : question posée sur 6 parcelles (Bayonne, Marseille, Ladapeyre RNU, Riguepeu carte communale, Saint-Pierre,
   Castelnau), M03 livré « à compléter » avec le bon motif, R+2 de Castelnau cité ;
4. allumé : AUCUN changement là où une règle chiffrée est lue (Ascain ×2, Lyon, Paris) ;
5. réponse « R+2, emprise 40 % » (Castelnau) : 240 m² × 3 = 720 m², mention, « au plus », puis question du prix ;
6. « je ne sais pas » (Ladapeyre) : M06 et M13 remboursés (0 débité), M01 / M03 / M04 livrés, mission close, raison dite ;
7. réponse incomplète : question reposée ; 8. lecture des réponses (pur, 12 cas dont ambiguïtés et bornes) ;
9. reprise par le chat (éteint : aucune lecture en base, comme avant) ; 10. pont M07 ;
11. accroche urba-rnu-1 (forme de `rnu.ts` b0729676, valeurs de son journal : ZN, TYPESECT 03) : M06 arrêté et remboursé,
    éteint inchangé, RNU « limitée » → question.
Aucun des nouveaux textes ne contient « conforme », « purgé » ni « norme bancaire » (vérifié par les tests).

**Existants, SANS modification (tous verts)** : billing `catalogue-table` 10, `grille-2026-12-b` 7 (+4 sautés), `grille-m07` 3,
`integration14-packs` 3, `mission` 21, `tarifsFonctionnalites` 4 ; mission-carte `configurateur` 7, `execution` 8,
`parcelleCadastrale` 10, `port-supabase` 10 ; mission-file `fond` 3, `identite` 3, `missionM07` 6, `parcoursIntegration` 5,
`parcoursIntegration2` 4, `tranche` 6 ; projet `graphe` 7, `pontMission` 8 ; agent `banque-declenchement-1` 14, `-phase2` 13,
`-phase3` 10, `branchements-chat-1-chaine` 12, `mission-carte` 5, `-documents` 9 (+4 sautés), `-interrupteur` 3, `-reel` 8,
`-tick` 2, `mission-fond` 6, `mission-m07` 5, `mission` 48, `parcours-integration-1` 4, `-2` 6, `parcours-mission-1` 14 ;
`branchements-chat-1-allume` 5, `-eteint` 2 ; `blocs` 12 ; moteur `fileMoteur` 4, `fileMoteurServeur` 3 ; goldens
`registre-golden` 17, `mission-carte-golden` 11, `urbanisme-golden` 11.

`taille-deploiement` 5/5 : copie déployée de copilot-chat **3 565 017 octets** (248 fichiers), sous 4 000 000 (le journal
MISSION-M07-1 notait 3 550 130 ; les fixtures et le harnais ne sont pas importés par index.ts, donc pas déployés).

tsc ciblé `--strict` (déclaration minimale de `Deno`) : les 6 fichiers modifiés et leurs imports, puis `harnais.ts` et
`figer-avant.ts` (types Node) : **0 erreur**.

### Banc `tests/parcours` (copie locale de parcours-banc-4, NON versionnée)

Le banc ne connaît pas le nouvel interrupteur : il est lu dans l'environnement (`COPILOT_MISSION_M06_QUESTION`), donc les
deux colonnes du banc l'ont ensemble. Mesure « avant » = interrupteur éteint (code identique à 7b779372, test 2).

| Jeu | Éteint (production / allumés) | `COPILOT_MISSION_M06_QUESTION=actif` (production / allumés) |
|---|---|---|
| Référence (Ascain ×2, Bayonne, Lyon) | 46 / 54 | **46 / 54** |
| Élargi (6 parcelles) | 26 / 26 | **26 / 26** |

Par parcelle (allumés) : identique partout (Ascain 61 / 61, Bayonne 34, Lyon 51, Paris 26, Marseille 26, Ladapeyre 23,
Riguepeu 23, Saint-Pierre 26, Castelnau 26). **Aucun score ne baisse.** Le comportement change mais la grille ne le
compte pas encore : jeu élargi, « missions interrompues par une question … : **5 / 5** » (avant : missions closes,
« aucune question posée ») ; B6 « 5 en attente d’une réponse de l’utilisateur » ; B12 reste 6 (sa formule plafonne sur les
modules commandables) ; B5 / B6 restent à 0 tant qu'aucune réponse n'est rejouée (le banc ne simule que les réponses
listées dans `reponses-utilisateur.json`, et jamais une valeur de règle inventée). `banc.test.ts` + `banc-elargi.test.ts`
(`BANC_BRANCHE=parcours-integration-2`) : **17 / 17**, éteint et allumé (planchers tenus).

## 4. Limites

- **Paris BL0012 non concerné** : des règles chiffrées y sont lues (recul 0 m, gabarit), l'emprise calculée vaut 0 m² ; M06
  reste en panne comme avant. C'est la rupture « terrain bâti dense » (couverte par urba-ruptures-1, non fusionnée).
- La question n'est posée que si M03 n'a lu AUCUNE valeur ; un règlement lu partiellement sans emprise ni hauteur suit
  le chemin d'avant (Lyon : question de hauteur seule).
- Valeurs déclarées NON vérifiées : aucune lecture du règlement n'est faite à partir de la réponse ; un pourcentage est
  appliqué à la contenance cadastrale (M01), jamais à une surface constructible.
- La carte du front affiche un champ texte générique pour ce nouveau champ (aucun exemple ni libellé dédiés, car
  `recapitulatif.ts` et `src/spaces/copilot/` n'ont pas été touchés) ; la question contient déjà les exemples.
- Accroche RNU testée sur la FORME de `rnu.ts` (b0729676), pas sur la branche fusionnée ; en production, `gpu-parcelle-v1`
  n'interroge pas encore la couche `secteur-cc` (journal URBA-RNU-1 § limites) : Riguepeu aurait alors une question.
- TYPESECT 02 (« réservé aux activités ») : question posée (non arrêté) — décision D-M06-3.
- Le banc n'a pas de réponse simulée pour ce champ : B5 / B6 ne peuvent pas encore monter.

## 5. Décisions pour Albé

- **D-M06-1 — allumer `COPILOT_MISSION_M06_QUESTION`** (production, AUTRE conversation). Recommandé : oui, aucun prix changé,
  rien ne change ailleurs ; à faire avec un test manuel sur une parcelle au RNU.
- **D-M06-2 — M03 « livré » sans règle** : garder livré + « à compléter » (recommandé, fait ici) ou proposer un prix réduit
  pour une synthèse sans règle (nouvelle grille : non fait).
- **D-M06-3 — carte communale TYPESECT 02** (activités) : arrêter M06 comme le 03 pour un programme de logements ?
- **D-M06-4 — étendre l'arrêt des dépendants** (§ 2.3) à toutes les reprises (hauteur saisie de Lyon comprise) : change le
  comportement éteint, donc à décider (recommandé : oui, dans une mission dédiée).
- **D-M06-5 — banc** (PARCOURS-BANC) : ajouter une réponse simulée « je ne sais pas » (jamais de valeur de règle inventée)
  et compter « question posée au lieu d'une panne » dans B12.

## 6. Commandes PowerShell (dans un worktree ; le dossier principal reste sur main)

```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 log --oneline -7 mission-m06-1
git -C C:\Users\maigr\Dev\mimmoza-front-v2 diff --stat mission-m07-1 mission-m06-1
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add C:\Users\maigr\Dev\mimmoza-front-v2-m06 mission-m06-1
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-m06\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmoza-front-v2-m06
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/mission-m06-1.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/parcours-mission-1.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/mission-carte-golden.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/taille-deploiement.test.ts
# Banc (copie locale, NE PAS committer) : interrupteur éteint puis allumé
git restore --source parcours-banc-4 --worktree -- scripts/parcours tests/parcours
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts --jeu elargi
$env:COPILOT_MISSION_M06_QUESTION = "actif"
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts --jeu elargi
Remove-Item Env:COPILOT_MISSION_M06_QUESTION
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove --force C:\Users\maigr\Dev\mimmoza-front-v2-m06
```
Mise en production (AUTRE conversation) : `supabase secrets set COPILOT_MISSION_M06_QUESTION=actif`. Retour arrière :
`supabase secrets unset COPILOT_MISSION_M06_QUESTION` (une mission déjà en attente de cette réponse reste en attente :
sa réponse n'est plus lue, elle expire après 72 h et sa réservation est rendue).

## 7. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS immobilier, Supabase Edge Functions Deno/TypeScript). Dépôt mimmoza-front-v2, branche proposée
« mission-m06-1 » depuis « mission-m07-1 » (7b779372). Pas de push, pas de déploiement, aucun prix changé.

PROBLÈME (banc parcours-banc-4) : dans la mission à la carte, quand la synthèse d'urbanisme (M03) ne lit aucune règle
chiffrée (règlement non collecté, RNU, carte communale), M06 « Programme » tombait en panne SANS question ; M13 et M18
étaient retirés ; M03 était compté « livré » sans le dire vide.

FAIT (interrupteur COPILOT_MISSION_M06_QUESTION=actif, ÉTEINT par défaut ; éteint = sortie identique à l'octet, testé sur
10 parcelles réelles contre la sortie figée de 7b779372) :
1. copilot-chat/agent/mission-carte-reels.ts : M03 ajoute le bloc « Aucune règle chiffrée lue — à compléter » et les
   données a_completer, regles_chiffrees_lues: 0, motif_a_completer, valeurs_graphiques (+ rnu_statut/rnu_secteur si
   synthese.rnu existe) ; M06 sur règles déclarées (m06Declare : plafond « au plus N logements », mention « déclarées par
   l’utilisateur, non vérifiées ») ; avertissement M13 ; options m06Question de executeursReels / prealablesReels.
2. copilot-chat/agent/mission-carte-saisie.ts : prealableM06({ question }) → question (champ regles_m06_declarees :
   hauteur ou niveaux ET emprise en % ou m², ou « je ne sais pas ») ; lireReglesDeclarees ; « je ne sais pas » →
   PanneModule motivée (M06 remboursé) ; synthese.rnu TYPESECT 03 → PanneModule motivée ; repriseDuTour /
   valeurDuChamp / consigneRepriseMission étendus.
3. _shared/mission-carte/execution.ts : si les saisies portent regles_m06_declarees, un module dont un amont requis est
   réglé sans être livré est arrêté (terminer 'annule', remboursé) avant son préalable (sinon M13 demandait un prix).
4. copilot-chat/agent/mission-carte.ts (reprise, consigne au modèle), mission-carte-documents.ts (M17),
   _shared/projet/pontMission.ts (niveaux / emprise déclarés transmis au moteur M07 avec la mention).
5. Tests : copilot-chat/agent/mission-m06-1.test.ts (11) + __fixtures__/mission-m06-1 (fixtures réelles de
   parcours-banc-4, harnais.ts, eteint-avant.json) ; ~45 fichiers de tests existants verts sans modification ; goldens
   inchangés ; taille-deploiement 3 565 017 octets ; tsc --strict 0 erreur.
6. Banc parcours-banc-4 : référence 46/54 → 46/54, élargi 26/26 → 26/26 (aucune baisse) ; 5/5 missions du jeu élargi
   interrompues par une question au lieu d'une panne.

RESTE À FAIRE / DÉCISIONS : D-M06-1 allumer en production ; D-M06-2 M03 sans règle (livré + « à compléter » ou prix
réduit) ; D-M06-3 TYPESECT 02 ; D-M06-4 arrêt des dépendants pour toutes les reprises ; D-M06-5 banc (réponse simulée
« je ne sais pas », compter la question dans B12). Paris (terrain bâti, emprise 0) : hors périmètre (urba-ruptures-1).
```
