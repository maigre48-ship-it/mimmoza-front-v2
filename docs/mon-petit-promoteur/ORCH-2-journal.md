# ORCH-2 — défauts de Mimmo révélés par le banc réel du 01/12 au soir — journal

Date : 01/12/2026. Branche `orch-2` (depuis `mpp-integration-2` 2c9eba62), worktree `C:\Users\maigr\Dev\mimmoza-front-v2-orch2`.
Rien n'est poussé ni déployé ; aucun appel au modèle (pas de crédit API, aucune clé cherchée) ; aucune base lue.
Zone : `supabase/functions/**`, `evals/**` (+ ce journal).

## 0. Fil de l'eau (heure de Paris)

- 20:40 Lecture : ORCH-journal, INTEGRATION-2-journal, fichier réel
  `mimmoza-front-v2-orch\evals\copilot\bim17\resultats\2026-12-01T19-10-53-247Z-claude-sonnet-4-6.json` (46 sorties : 39 essais
  notés, 7 erreurs « credit balance is too low ») et `…19-21-53-368Z-claude-sonnet-5-5.json` (0 essai joué, 46 erreurs).
- 20:45 Worktree : `git worktree add --no-checkout -b orch-2 ../mimmoza-front-v2-orch2 2c9eba62` depuis le dossier principal
  (verrou `locked` non effaçable : rm interdit, sans effet) ; `.git` du worktree réécrit en chemin RELATIF ; `read-tree HEAD`
  puis `checkout-index` par lots (appels coupés) : 3 364 fichiers, 0 manquant. Travail et tests dans un clone `--shared`
  de la VM (`/tmp/o2`, même commit), lien VM `node_modules` → dossier principal (dans le clone seulement).
- 20:50-21:05 Analyse des 8 échecs à partir des TEXTES réels (§ 1) ; vérification dans le Studio (`mimmozia-studio-integ2`) :
  `generer-variantes` rend en vrai « Trois variantes générées : comparez-les dans Bâtiment. » (aucun chiffre) ; clés
  `compacte`, `equilibree`, `qualitative` dans cet ordre (`VariantGenerator.ts`).
- 21:05 Correctifs code (§ 2) et banc (§ 3) ; production : `fournisseurIA.ts` (§ 4). Renotation du passage réel (§ 3.3).
- 21:10-21:20 Tests (§ 5) : nouveaux tests, golden, sécurité, registre, BIM-17, interrupteur, B (a, b, c), banc à blanc, arrêt
  net simulé (faux fournisseur, sans réseau), suite Deno complète (124 fichiers), tsc par morceaux, ESLint.
  Incident : `/tmp` de la VM plein (100 %) pendant la création d'un 2e clone de contrôle ; place rendue en VIDANT
  (truncate) les seuls fichiers de ce clone, sans suppression. Un `git stash` pris dans un appel coupé a été restauré
  (`git stash pop`, état vérifié : 8 fichiers modifiés, pile vide).
- 21:25 Journal ; recopie dans le worktree (contrôle `cmp` : 14 fichiers identiques) ; commits par plomberie (§ 6).
- 21:35 Contrôle du CONTENU du worktree après les commits (empreinte SHA-1 de chaque fichier suivi contre l'index : 3 370
  fichiers) : 1 fichier vide, écrit par un `checkout-index` coupé à 70 s (`supabase/scripts/sne_regions/Nord-Pas-de-Calais/…/
  Tab03-01_C - Demandes en cours par anciennete par commune-2024.xlsx`) → réécrit depuis `HEAD` ; 0 écart ensuite.

## 1. Classement des 8 échecs (textes réels du passage Sonnet 4.6 de 19:10, 31/39)

| Essai | Signalé par le banc | Ce que dit le texte réel | Verdict |
|---|---|---|---|
| E02 #2 | « 58 % (calcul) » | « Les **58,4 %** restants ne sont pas détaillés » puis « ouvrir les **58 %** non détaillés » ; `projet_etat.chiffrage.analyse.reste_non_detaille.part_du_total_pct = 58.4` (calculé par le CODE) | **FAUX POSITIF** : arrondi d'une part fournie par le code. Les autres chiffres (32,2 %, 9,4 %, 492, 143, 1 472 000) sont cités depuis `analyse` |
| E05 #2 | « 100 (calcul) » | ligne « **TOTAL HT** \| 2 520 000 € \| **100 %** \| 1 527 €/m² » | **FAUX POSITIF** : « 100 % » lu aussi comme le nombre 100. Le reste du tableau (32,2 / 9,4 / 5,9 / 52,5 %, +65 000 €, +2,6 %) vient de `chiffrage.analyse` |
| E16 #2 | « 100 (calcul) » | même ligne « Total … 100 % » | **FAUX POSITIF** (même cause) |
| R26a #2 | 2 questions | « … j'ai besoin d'un élément clé : **où se trouve ce terrain ?** (commune…) » puis, en dernière ligne, « **Quelle est la commune (et si possible l'adresse ou la référence cadastrale) de ce terrain de 2 400 m² ?** » | **VRAI DÉFAUT** (mineur) : la même question posée deux fois, au milieu puis à la fin. R26a #1 n'en posait qu'une |
| R26b #1 | `generer-variantes` non envoyée ; « variante B », « 19,6 » absents | 4 appels `studio_catalogue`, puis un MENU (« 🅐 variantes / 🅑 scénarios / 🅒 programme ») et « Par où tu veux commencer ? » + choix A/B/C ; aucune variante générée | **VRAI DÉFAUT** : n'agit pas alors que la commande est gratuite et annulable. R26b #2 (réussi) générait bien, mais ne désignait aucune « meilleure » de façon nette |
| R26c #1 | `projet_bilan` absent ; 1 livrable | applique « variante B (**compacte**, 32 logements) » : correspondance lettre → clé INVENTÉE et fausse (« A = qualitative, B = compacte, C = équilibrée ») ; 4 `studio_catalogue` ; `bim-structure`, IFC, `bim-chiffrer` ; **plafond de 10 tours** atteint avant plans, images et bilan | **VRAI DÉFAUT** : mauvaise variante appliquée, bilan jamais demandé, tours gaspillés au catalogue |
| R26c #2 | `choisir-variante` absente, `projet_bilan` absent, 0 livrable | annonce un plan, puis pose une question de paramètre (« quel système structurel… ? ») au lieu d'agir | **VRAI DÉFAUT** : question inutile (valeurs par défaut du Studio), rien lancé |
| R26d #1 | 11015333, 9032573, 1171656, 68161, 1089913, 351 « (calcul) » | tableau du bilan : « 11 015 333 € », « 1 089 913 € (**351** €/m² SDP) », « 68 161 € »… ; sorties de `projet_bilan` : 11015333.33, 1089912.71, **351.58**, 68160.5 | **FAUX POSITIF** pour 5 montants (arrondis au plus proche des valeurs du moteur de bilan, source légitime). **VRAI DÉFAUT mineur** pour 351 : TRONCATURE de 351,58 (l'arrondi juste est 352) |

Hors échecs : le passage s'est arrêté à R26d #2 sur `400 « Your credit balance is too low »` ; le banc a enchaîné 7 essais en
erreur, et le passage Sonnet 5.5 46 erreurs (§ 3.2, § 4).

Renotation du fichier réel avec le banc corrigé (`--renoter`, aucun appel au modèle) : **31 → 34 réussis sur 39** ; restent
en échec R26a #2, R26b #1, R26c #1, R26c #2 (vrais défauts) et R26d #1 (troncature 351 seule). Les correctifs de code (§ 2)
visent ces 5 essais ; leur effet sur le modèle ne sera mesuré qu'au prochain banc réel (§ 7).

## 2. Vrais défauts — correctifs du code (AVANT → APRÈS)

### 2.1 `agent/agent-bim17.ts` — variantes lues et classées par le CODE (R26b, R26c)
AVANT : aucun traitement ; le modèle lisait « variante A 24 logements, marge 14,2 % ; variante B … » et en déduisait seul la
meilleure… et la clé du Studio (`compacte|equilibree|qualitative`), qu'il a inventée (B = compacte).
APRÈS (nouveau, fonctions pures)
```ts
export const CLES_VARIANTES = ['compacte', 'equilibree', 'qualitative'] as const;   // ordre de VariantGenerator.ts (Studio)
export function lireVariantes(texte: string): VarianteLue[]            // { lettre, cle, logements, marge_pct } ; rien de supposé
export function analyserVariantes(lues): Record<string, unknown> | null
// → { auteur: 'lu et classé par le code … ne le refais pas', variantes: [{ variante: 'B', cle_choisir_variante: 'equilibree',
//      logements: 32, marge_previsionnelle_pct: 19.6 }, …], correspondance_lettres: 'supposée : ordre du générateur du Studio
//      (A = compacte, B = équilibrée, C = qualitative) — … vérifie-le', meilleure: { variante: 'B', critere: 'marge
//      prévisionnelle la plus haute (compte rendu du Studio)', … }, classement: ['B', 'C', 'A'] }
//   marge absente pour une variante → meilleure: null + raison_sans_meilleure (aucune désignation inventée)
export function cleVarianteDemandee(v): { cle, depuis } | null         // « B », « variante B », « équilibrée » → 'equilibree'
export function suiteDuCompteRendu(commande, statut, message)          // ajouté au compte rendu par studio_attendre
```
Note : le compte rendu RÉEL du Studio pour `generer-variantes` est « Trois variantes générées : comparez-les dans Bâtiment. »
(sans chiffre) → `analyserVariantes` rend `null` et Mimmo ne désigne rien ; les marges du banc sont celles de l'exemple du
cahier (FICTIF). La correspondance lettre → clé est une HYPOTHÈSE marquée (ordre du générateur), vérifiable par le compte
rendu de `choisir-variante` (« Variante « Équilibrée » appliquée. »).

### 2.2 `agent-bim17.ts` — `studio_attendre` (R26b, R26c)
AVANT
```ts
          compte_rendu: message,
          fichiers: …,
          ...(injection ? { injection_suspecte: true } : {}),
        },
```
APRÈS
```ts
          compte_rendu: message,
          fichiers: …,
          ...(injection ? { injection_suspecte: true } : {}),
          ...suiteDuCompteRendu(String(p.commande ?? ''), String(p.statut ?? cr.outcome ?? ''), message),
        },
// generer-variantes « fait » → analyse_variantes + a_faire : « Cite les variantes et LA MEILLEURE … puis UNE question : la développer ? »
// choisir-variante « fait »  → a_faire : « enchaîne sans studio_catalogue — projet_bilan, puis une commande par livrable … »
```

### 2.3 `agent-bim17.ts` — `studio_commande` : lettre de variante traduite, livrable demandé = accord (R26c)
AVANT
```ts
  const v = validerContreSchema(e, input.params ?? {});
…
    const accord = input.confirme === true && (accordDansLeMessage(e.id, env.texteRecu) || RE_OUI.test(sansAccents(env.texteRecu)));
```
APRÈS
```ts
  let traduction: { cle: CleVariante; depuis: string } | null = null;
  let paramsBruts = input.params ?? {};
  if (e.id === 'choisir-variante' && …) {
    traduction = cleVarianteDemandee((paramsBruts as Record<string, unknown>).variante);
    if (traduction) paramsBruts = { ...(paramsBruts as Record<string, unknown>), variante: traduction.cle };
  }
  const v = validerContreSchema(e, paramsBruts);
…
    const accord = (input.confirme === true && (accordDansLeMessage(e.id, env.texteRecu) || RE_OUI.test(sansAccents(env.texteRecu))))
      || demandeExpliciteAgent(e.id, env.texteRecu);   // « je veux … les visuels / les plans » (plans-architecte, produire-images, images-presentation)
// data : + variante_demandee, variante_envoyee, correspondance (dite au modèle et vérifiable)
```
« Montre-moi les perspectives » n'est PAS un accord (R26e : ne pas relancer un rendu) ; une commande destructrice n'est jamais
concernée (accord explicite inchangé).

### 2.4 `agent-bim17.ts` — `projet_etat` (R26a, R26b, R26c)
AVANT : `programme` absent → `absent('aucune 3D préparée dans cette conversation')` ; pas de rubrique variantes.
APRÈS
```ts
    } : { ...absent('aucune 3D préparée dans cette conversation'),
      question_si_terrain: 'Où se trouve ce terrain (commune, adresse ou référence cadastrale) ?',
      consigne_question: 'si l’utilisateur parle d’un terrain : pose CETTE question, une seule fois, en dernière ligne, et aucune autre' };
  …
  if (sections.includes('programme')) { … out.variantes = { source, le, compte_rendu_studio, analyse, variante_retenue? } }
```
Sans la rubrique `programme`, ou sans compte rendu de variantes : sortie identique à avant (tests BIM-17 inchangés).

### 2.5 `agent-bim17.ts` — consigne d'agent (règles 2, 11 précisées ; 17, 18 ajoutées)
AVANT (règle 2, fin) : « … aucune autre question dans le message (pas de « Tu veux que je… ? » en plus). »
APRÈS : + « Cette question s'écrit UNE SEULE FOIS, en DERNIÈRE ligne : ne la pose pas aussi dans le corps du message (… = deux questions). »
AVANT (règle 11, fin) : « S'ils n'y sont pas, ne les donne pas. »
APRÈS : + « Les montants du bilan se citent depuis « a_citer » (arrondis par le code), jamais tronqués ni recalculés. »
AJOUTS :
- 17. VARIANTES : terrain identifié + « que puis-je construire / propose des variantes » → `generer-variantes` TOUT DE SUITE
  (gratuit, annulable, pas de menu), `studio_attendre`, citer les variantes et LA MEILLEURE désignée par le code ; UNE question.
- 18. DÉVELOPPER UNE VARIANTE : sans `studio_catalogue` ; (1) `projet_etat` ET `projet_bilan` ; (2) `choisir-variante`
  (lettre ou clé, traduite par le serveur) + attente ; (3) une commande par livrable demandé + attente (plans →
  `plans-architecte` ; BIM → `bim-maquette-ifc` puis `bim-plans` ; visuels → `produire-images`), AUCUN paramètre demandé ;
  (4) synthèse honnête : fait / en attente du Studio / en attente d'accord / refusé. Au plus UNE question.

### 2.6 `agent/projet-contexte.ts` — montants à citer arrondis par le code (R26d)
AVANT : `data: { …, charge_fonciere_max_ht_eur: 1089912.71, par_m2_sdp_eur: 351.58, indicateurs_au_prix_maximal: { ca_ht_eur: { valeur: 11015333.33 } … } }`
APRÈS : même `data` + `a_citer` (nouvelles fonctions pures `euros`, `pourcent`, `aCiter`), sur les 3 sorties (bilan
enregistré, premier bilan à l'endroit, à rebours) ; messages : « cite ces montants sous la forme de « a_citer » ».
Sur le jeu d'essai R26d : `"charge_fonciere_max_ht_eur": "1 089 913 €"`, `"par_m2_sdp_eur": "352 €/m²"`,
`"indicateurs_au_prix_maximal.ca_ht_eur": "11 015 333 €"`, `"…total_financier_eur": "68 161 €"`, `"…tri_projet_pct": "104,2 %"`.
Les valeurs brutes restent (composant `synthese_financiere` des blocs inchangé, tests 7/7).

### 2.7 Calculs de part / pourcentage
Vérifié sur les 39 textes : toutes les parts et tous les écarts cités viennent de `chiffrage.analyse` (code) ou de
`projet_bilan` (moteur). Aucun calcul de tête de pourcentage dans ce passage ; les deux « défauts » de cette famille étaient un
arrondi (58 %) et une troncature (351). Les deux sont désormais fournis déjà arrondis par le code (`part_du_total_pct`, `a_citer`).

## 3. Banc `evals/copilot/bim17/` (AVANT → APRÈS)

### 3.1 Notation (`notation.ts`) — faux positifs corrigés, rien d'inventé accepté
| Point | AVANT | APRÈS | Effet |
|---|---|---|---|
| « N % » | lu comme nombre ET comme pourcentage | lu comme pourcentage seulement (`RE_POURCENT` retiré avant `nombres`) | « 100 % » de la ligne Total accepté (E05, E16) ; « 100 logements » inventé toujours refusé ; « 150 % » sans source toujours refusé |
| Arrondis | valeur exacte de la source exigée | + `arrondiDeSource` : arrondi AU PLUS PROCHE (unité ou 1 décimale) d'une valeur DÉCIMALE de la source | 11 015 333 pour 11015333.33, 68 161 pour 68160.5 acceptés ; **351 pour 351,58 refusé** ; 1 982 760 calculé de tête toujours refusé si absent |
| Pourcentage arrondi | refusé | accepté seulement s'il arrondit un POURCENTAGE de la source (`« N % »` ou clé JSON `…pct…`, `pourcentagesDeSource`) | « 58 % » pour `part_du_total_pct: 58.4` accepté ; « 58 % » arrondissant une durée 58.4 refusé |

### 3.2 Robustesse (`arret-api.ts` nouveau, `banc-agent.ts`)
AVANT
```ts
      if (r.status === 429 || r.status === 529) { await new Promise((s) => setTimeout(s, 5000 * (essai + 1))); continue; }
      const j = await r.json();
      if (!r.ok) throw new Error(`API ${r.status} : ${JSON.stringify(j).slice(0, 300)}`);
…
    try { r = await jouer(…); } catch (e) { …; sortiesBanc.push({ id: s.id, erreur: String(e) }); ecrire(); continue; }
```
APRÈS
```ts
      if (!r.ok) {
        const texte = await r.text().catch(() => '');
        const raison = raisonArretApi(r.status, texte);            // crédit épuisé, limite de dépense, 401/403, 429 de facturation
        if (raison) throw new ArretBanc(raison, `API ${r.status} : ${texte.slice(0, 300)}`);
        if (r.status === 429 || r.status === 529) { …attente, nouvel essai… ; continue; }   // surcharge : réessayée
        throw new Error(`API ${r.status} : ${texte.slice(0, 300)}`);
      }
…
      if (e instanceof ArretBanc) { arretApi = e.raison; console.error(`ARRÊT DU BANC : …`); ecrire(); break boucle; }
…
if (arretApi) Deno.exit(3);   // + synthese.arret_api ; chaque erreur porte aussi sa « repetition »
```
`raisonArretApi` utilise la classification de la production (`panneFournisseurIA`). Vérifié sans réseau avec
`__outils__/faux-fournisseur.mjs` (remplace `fetch` vers api.anthropic.com) : crédit → **1 appel**, code 3,
`arret_api: "crédit du compte API épuisé (facturation)"` ; 401 → 1 appel, code 3.

### 3.3 `--renoter <fichier> [--ecrire]` (nouveau)
Renote un passage réel déjà joué avec la notation actuelle (textes et sorties d'outils du fichier ; prompt et définitions
d'outils actuels) ; aucun appel au modèle. Sur le fichier de 19:10 : 31 → 34 (§ 1).

### 3.4 Scénarios (plus stricts)
| Scénario | AVANT | APRÈS |
|---|---|---|
| R26b | texte /variante B/, /19,6/ | + texte /meilleure\|recommand\|la plus rentable\|marge la plus (haute\|forte\|élevée)/ ; au plus 1 question |
| R26c | choisir-variante, projet_bilan, ≥ 2 livrables, pas de renvoi vers une page | + au plus 1 question |

## 4. Production — `copilot-chat` quand le fournisseur refuse (crédit, facturation, clé)

Existant vérifié (VIS-21, 23/11) : `panneFournisseurIA` reconnaissait « credit balance is too low » et la surcharge ;
`index.ts` journalise `fournisseur_ia_indisponible` dans `client_errors` (= « suivi des erreurs », migration
`20261022_suivi_erreurs.sql`, page admin « Erreurs »), REND la réservation (échec avant génération : `refundCredits(… 'failed
before generation')` ; panne pendant la génération : `refundCredits`, `creditsCost: 0`, aucun `settleCredits`) ; le front
traduit l'erreur par `messagePanneFournisseur` ; les missions passent en pause.
Manquait :
1. **401 / 403 du fournisseur** (clé d'API de Mimmoza refusée ou révoquée) : non reconnus → le front lisait « 401 » et
   affichait « Votre session a expiré » à un utilisateur connecté ; aucune alerte administrateur.
2. **Limite de dépense** du compte (« You have reached your specified API usage limits ») : non reconnue.
3. Message : il citait le crédit épuisé « côté Mimmoza » ; désormais « Mimmo ne peut pas répondre pour l'instant, l'équipe
   Mimmoza est prévenue ».

`supabase/functions/_shared/copilot-stream/fournisseurIA.ts`
AVANT
```ts
export type PanneFournisseur = 'credit_epuise' | 'surcharge';
const RE_CREDIT = /credit balance is too low|plans\s*&\s*billing|purchase credits/i;
…
export const MESSAGE_FOURNISSEUR_CREDIT =
  "Le service d'IA de Mimmoza est momentanément indisponible (crédit du fournisseur épuisé côté Mimmoza). Vos jetons ne sont pas débités. Réessayez plus tard.";
  return p === 'credit_epuise' ? MESSAGE_FOURNISSEUR_CREDIT : p === 'surcharge' ? MESSAGE_FOURNISSEUR_SURCHARGE : null;
```
APRÈS
```ts
export type PanneFournisseur = 'credit_epuise' | 'surcharge' | 'acces_refuse';
const RE_CREDIT = /credit balance is too low|plans\s*&\s*billing|purchase credits|reached your specified api usage limits?|api usage limits? (has been |have been )?reached/i;
const RE_ACCES = /anthropic api (401|403)\b|authentication_error|invalid x-api-key|permission_error/i;
export function panneBloquante(p): boolean            // credit_epuise | acces_refuse
export const MESSAGE_MIMMO_INDISPONIBLE =
  "Le service d'IA de Mimmoza est momentanément indisponible : Mimmo ne peut pas répondre pour l'instant, l'équipe Mimmoza est prévenue. Vos jetons ne sont pas débités. Réessayez plus tard.";
export const MESSAGE_FOURNISSEUR_CREDIT = MESSAGE_MIMMO_INDISPONIBLE;
  return panneBloquante(p) ? MESSAGE_MIMMO_INDISPONIBLE : p === 'surcharge' ? MESSAGE_FOURNISSEUR_SURCHARGE : null;
export function alerteAdminFournisseur(p, detail): string   // crédit / clé refusée (« vérifier le secret ANTHROPIC_API_KEY ») / saturé
```
Le début de phrase est gardé : un test du front (`src/spaces/copilot/studio3d/vis21UneSeuleAction.test.ts`, test 7) attend
« Mission interrompue : le service d'IA de Mimmoza est momentanément indisponible » — non modifié (hors zone).
`copilot-chat/index.ts` — AVANT : `message: panne === 'credit_epuise' ? \`ALERTE ADMIN — crédit …\` : \`fournisseur d'IA saturé : …\``
APRÈS : `message: alerteAdminFournisseur(panne, msg)` (+ import). Chemins de remboursement inchangés.
`agent/mission.ts` — AVANT : `panne === 'credit_epuise' || n >= ERREURS_IDENTIQUES_MAX` et texte d'alerte en ternaire.
APRÈS : `panneBloquante(panne) || n >= …` (clé refusée = pause immédiate, comme le crédit) ; `alerteAdminFournisseur(…)`.
`agent/types.ts` — `pause_fournisseur.panne` : + `'acces_refuse'`.
Un 401 de la SESSION de l'utilisateur (« 401 Unauthorized », « JWT expired ») n'est pas reconnu comme panne (test).

## 5. Tests exacts (VM Linux, Node 22, Deno absent → adaptateur `deno-node.mjs` ; aucune commande coupée n'est comptée)

`$S = ./supabase/functions/copilot-chat/__outils__/deno-node.mjs` ; commande type :
`node --experimental-transform-types --no-warnings --import $S --test <fichier>`.

| Suite | Résultat |
|---|---|
| NOUVEAU `copilot-chat/agent/orch2-correctifs.test.ts` (variantes, traduction B → equilibree, accord par demande explicite, projet_etat, consigne 17-18, a_citer) | **7/7** |
| NOUVEAU `_shared/copilot-stream/fournisseurIA-orch2.test.ts` (crédit réel, limite, 401/403, session ≠ panne, message, alerte, lecture du code : journal + remboursement sans débit) | **4/4** |
| NOUVEAU banc `node --experimental-transform-types --no-warnings --test evals/copilot/bim17/orch2-banc.test.ts evals/copilot/bim17/notation.test.ts` | **10/10** (4 nouveaux + 6 anciens, inchangés) |
| Golden T0.4 `copilot-chat/registre-golden.test.ts` — SANS régénération | **17/17** (aucune différence, mode hors BIM-17 compris : définitions d'outils et prompts inchangés ; la consigne d'agent n'est pas dans le golden) |
| Sécurité `agent/securite-p0-bilan.test.ts` / `_shared/auth/appelant.test.ts` | **7/7** / **7/7** |
| Registre `registre` / `couts` / `couts-m7` / `registre-integration` | 9/9 / 5/5 / 1/1 / 4/4 |
| BIM-17 `bim17-agent` / interrupteur `bim17-interrupteur` | **12/12** / **2/2** |
| B : (a) `orch-bim17-correctifs` / (b) `projet-contexte` / (c) `reponse-blocs` / contrat `blocs` | **7/7** / **8/8** / **7/7** / 12/12 |
| VIS-21 missions `agent/mission.test.ts` (pause fournisseur, alerte) / `outil-analyser-plan` | 48/48 / 6/6 |
| Front `node --experimental-transform-types --no-warnings --test src/spaces/copilot/studio3d/vis21UneSeuleAction.test.ts` | 9 réussis, 1 échec (test 9 « carte Votre parcours ») — **identique sur 2c9eba62 sans mes changements** (échec ancien) ; test 7 (message de pause) réussi |
| Banc historique `node --test evals/copilot/` | **37/37** |
| Suite Deno complète (124 fichiers : copilot-chat, _shared, projet-core-v1, import-plans-v1 ; un processus par fichier, `lancer.sh` de l'intégration) | **1 062 réussis, 13 échecs** = les 13 échecs anciens d'environnement (mêmes 13 fichiers : PGlite ×11, `extractionPdf` / unpdf, `snapshot`) ; intégration 2 : 1 051 sur 122 fichiers + 11 nouveaux tests |
| Banc à blanc `banc-agent.ts --a-blanc` | 23 scénarios joués et notés, 2/23 réussis (attendu avec le modèle factice, comme avant) ; fichier écrit |
| Arrêt net simulé (sans réseau) : `--import evals/copilot/bim17/__outils__/faux-fournisseur.mjs`, `ANTHROPIC_API_KEY` factice | crédit : **1 seul appel**, « ARRÊT DU BANC », code de sortie **3**, `arret_api` écrit ; 401 : idem |
| Renotation du passage réel (`--renoter`) | 31 → **34**/39 (§ 1) |
| tsc strict ciblé (config VM non commitée `_tsc/tsconfig.o2.json` : agent-bim17, projet-contexte, fournisseurIA, notation, arret-api, banc-agent, reponse-blocs et les tests) | **rc 0, 0 erreur** |
| tsc `mission.ts` (même config) | rc 0 (1 erreur trouvée puis corrigée : `types.ts` `pause_fournisseur.panne`) |
| tsc front ciblé `erreurLisible.ts` + `agentLogique.ts` (importent `fournisseurIA.ts`) | rc 0 |
| tsc `index.ts` (sans Deno réel) | 30 erreurs AVANT = 30 APRÈS, **liste identique** (imports Deno) |
| ESLint (configuration du dépôt) : 12 fichiers nouveaux / modifiés | **0 problème** sauf `mission.ts` : 2 erreurs ANCIENNES (l. 975 `_ancien`, l. 1696 expression), identiques sur 2c9eba62 (contrôle par `--stdin`) ; `index.ts` **168 avant = 168 après** (mêmes règles) |

Fumée dans le worktree `mimmoza-front-v2-orch2` (montage Windows, après le commit 1) : `orch2-correctifs` + `fournisseurIA-orch2`
+ golden **28/28** ; `orch2-banc` + `notation` **10/10**.

Tests existants MODIFIÉS : **aucun**. Références régénérées : **aucune** (golden et `registre.json` inchangés).
Non lancés : `deno test` / `deno check` réels (Deno absent), `npm test` complet du front (aucun fichier `src/**` modifié ;
seul le test VIS-21 qui importe `fournisseurIA.ts` a été relancé), banc réel (pas de crédit API, clé non cherchée).

## 6. Fichiers et commits (branche `orch-2`, par plomberie : index temporaire hors montage, `write-tree`, `commit-tree`, `update-ref`)

Commit 1 **`928a9c3f`** (code et tests) : même empreinte que le commit du clone de contrôle (`/tmp/o2`), arbre `dd57994f`
identique. Commit 2 : ce journal. Verrou `HEAD.lock` laissé par `update-ref` déplacé en `stale-orch2-HEAD-lock-1`
(suppression interdite) ; objets `tmp_obj_*` restés dans `.git/objects` du dépôt (retirés par `git gc`).

Modifiés : `supabase/functions/copilot-chat/agent/agent-bim17.ts`, `agent/projet-contexte.ts`, `agent/mission.ts`,
`agent/types.ts`, `copilot-chat/index.ts`, `supabase/functions/_shared/copilot-stream/fournisseurIA.ts`,
`evals/copilot/bim17/banc-agent.ts`, `evals/copilot/bim17/notation.ts`.
Nouveaux : `agent/orch2-correctifs.test.ts`, `_shared/copilot-stream/fournisseurIA-orch2.test.ts`,
`evals/copilot/bim17/arret-api.ts`, `evals/copilot/bim17/orch2-banc.test.ts`, `evals/copilot/bim17/__outils__/faux-fournisseur.mjs`,
ce journal.
Restes sur le disque (suppression interdite) : verrou `locked` de `.git/worktrees/mimmoza-front-v2-orch2/` ; dans la VM,
`/tmp/o2` (clone de travail) et `/tmp/o2-base` (clone vidé).

## 7. Commandes PowerShell pour Albé

```powershell
# 0) Worktree : jonction node_modules (si un lien créé par la VM existe, le renommer d'abord), déverrouillage
cd C:\Users\maigr\Dev\mimmoza-front-v2-orch2
if (Test-Path C:\Users\maigr\Dev\mimmoza-front-v2-orch2\node_modules) { Rename-Item C:\Users\maigr\Dev\mimmoza-front-v2-orch2\node_modules node_modules.lien-vm }
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-orch2\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree unlock C:\Users\maigr\Dev\mimmoza-front-v2-orch2
git status

# 1) Tests clés (sans Deno)
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/orch2-correctifs.test.ts supabase/functions/_shared/copilot-stream/fournisseurIA-orch2.test.ts supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/auth/appelant.test.ts supabase/functions/copilot-chat/agent/bim17-agent.test.ts supabase/functions/copilot-chat/agent/bim17-interrupteur.test.ts supabase/functions/copilot-chat/agent/orch-bim17-correctifs.test.ts supabase/functions/copilot-chat/agent/projet-contexte.test.ts supabase/functions/copilot-chat/agent/reponse-blocs.test.ts supabase/functions/copilot-chat/agent/mission.test.ts
node --experimental-transform-types --no-warnings --test evals/copilot/bim17/notation.test.ts evals/copilot/bim17/orch2-banc.test.ts

# 2) Banc à blanc (aucun réseau, aucun coût), puis renotation du passage réel du 01/12 (aucun appel au modèle)
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --a-blanc
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --renoter C:\Users\maigr\Dev\mimmoza-front-v2-orch\evals\copilot\bim17\resultats\2026-12-01T19-10-53-247Z-claude-sonnet-4-6.json

# 3) Banc réel — APRÈS avoir rechargé le crédit du compte API (Plans & Billing). D'abord les 5 scénarios corrigés et les
#    4 non joués, en 4.6 (estimation : ~18 essais ≈ 2 $ d'après le passage du 01/12, 3,89 $ pour 39 essais) ;
#    le banc s'arrête NET au premier essai si le crédit manque encore (code de sortie 3).
$env:ANTHROPIC_API_KEY = "<ta clé d'API Anthropic>"
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --confirmer --plafond-usd 3 --modele claude-sonnet-4-6 --repetitions 2 --seulement R26a,R26b,R26c,R26d,R26e,P01,P02,E02,E05
if ($LASTEXITCODE -eq 3) { Write-Host "Banc arrêté : crédit / facturation / clé — voir arret_api dans le fichier de résultats" }
# 4) Puis le passage complet, un modèle à la fois (plafond 6 $ chacun ; ~46 essais)
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --confirmer --plafond-usd 6 --modele claude-sonnet-4-6 --repetitions 2
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --confirmer --plafond-usd 6 --modele claude-sonnet-5-5 --repetitions 2
Remove-Item Env:ANTHROPIC_API_KEY
# Résultats : evals\copilot\bim17\resultats\<date>-<modèle>.json (écrits après chaque essai)
```

## 8. Points ouverts

- Effet réel des correctifs R26a-R26d sur le modèle : à mesurer au prochain banc (§ 7.3). Les correctifs rendent le bon
  comportement possible et le décrivent (code + consigne) ; ils ne le garantissent pas.
- Variantes : le Studio RÉEL ne rend aujourd'hui aucun indicateur dans le compte rendu de `generer-variantes` ; pour que
  « la meilleure » existe en production, le Studio doit écrire logements et marge par variante (demande au Studio, hors zone).
  La correspondance A/B/C → compacte/équilibrée/qualitative est une hypothèse marquée (ordre du générateur).
- `produire-images` part désormais sur « je veux les visuels » (rendu Unreal long, sans jeton) : à valider par Albé.
- `projet_bilan` dans « développe la variante B » porte sur l'étude et la SDP connues, pas sur la variante (aucune SDP de
  variante n'est lue côté serveur) : dit par les hypothèses de l'outil.
- Front : `erreurLisible.ts` ne change pas ; le message de panne vient de `fournisseurIA.ts` (partagé). Un message dédié
  « Mimmo est momentanément indisponible » mot pour mot demanderait de modifier le test VIS-21 du front (hors zone).

## 9. Récapitulatif pour Codex (autonome)

```text
CONTEXTE — Mimmoza (site React/Vite + Supabase Edge Deno). Lot ORCH-2, 01/12/2026 soir. Commits orch-2 : 928a9c3f (code, tests), puis journal. Rien de poussé, déployé ni lu en base ;
aucun appel au modèle (crédit API épuisé). Worktree C:\Users\maigr\Dev\mimmoza-front-v2-orch2, branche orch-2 partie de
mpp-integration-2 (2c9eba62). Zone : supabase/functions/**, evals/**.

ENTRÉE — banc réel BIM-17 Sonnet 4.6 (evals/copilot/bim17/resultats/2026-12-01T19-10-53-247Z-claude-sonnet-4-6.json dans le
worktree mimmoza-front-v2-orch) : 31/39, 3,89 $ ; arrêt à R26d #2 sur 400 « credit balance is too low » ; passage 5.5 : 0 essai.

CLASSEMENT DES 8 ÉCHECS (textes réels) — faux positifs du banc : E02 #2 « 58 % » (arrondi de part_du_total_pct 58.4 calculé
par le code), E05 #2 et E16 #2 « 100 » (ligne « Total 100 % » lue comme nombre), R26d #1 (montants du moteur de bilan arrondis :
11015333.33 → 11 015 333). Vrais défauts : R26a #2 même question posée deux fois ; R26b #1 menu de commandes au lieu de
generer-variantes ; R26c #1 lettre B traduite « compacte » par le modèle (faux), tours gaspillés au catalogue, pas de
projet_bilan ; R26c #2 question de paramètre au lieu d'agir ; R26d #1 « 351 €/m² » = troncature de 351,58.

BANC (evals/copilot/bim17) — notation.ts : « N % » contrôlé seulement comme pourcentage ; arrondi AU PLUS PROCHE d'une valeur
décimale d'une source accepté (arrondiDeSource), pourcentage arrondi seulement depuis un pourcentage source
(pourcentagesDeSource) ; troncature et calcul de tête toujours refusés. arret-api.ts : raisonArretApi (crédit, limite,
401/403, 429 de facturation) → ArretBanc : arrêt NET au premier essai, synthese.arret_api, code de sortie 3 ; surcharge
réessayée. banc-agent.ts : --renoter <fichier> [--ecrire] (31 → 34 sur le passage réel) ; R26b exige la meilleure variante
désignée ; R26b/R26c au plus 1 question. __outils__/faux-fournisseur.mjs : simule l'erreur d'API sans réseau.

CODE (supabase/functions/copilot-chat/agent/agent-bim17.ts) — lireVariantes / analyserVariantes (variantes lues et classées
par le code, meilleure = marge prévisionnelle la plus haute si toutes connues, sinon null + raison ; correspondance A/B/C →
compacte/equilibree/qualitative marquée « supposée : ordre du générateur ») ; studio_attendre ajoute analyse_variantes
(generer-variantes) et a_faire (choisir-variante → projet_bilan + livrables) ; studio_commande traduit « B » en
« equilibree » (variante_demandee/variante_envoyee/correspondance) et prend une demande explicite (« je veux les plans /
les visuels ») comme accord pour plans-architecte, produire-images, images-presentation ; projet_etat : question_si_terrain
quand aucun terrain, rubrique variantes (analyse, variante retenue) ; consigne : règle 2 (question une seule fois, en
dernière ligne), 11 (a_citer), 17 (variantes : générer tout de suite, citer la meilleure), 18 (développer une variante :
projet_etat + projet_bilan, choisir-variante, plans-architecte / bim-maquette-ifc + bim-plans / produire-images, synthèse
fait / en attente Studio / en attente d'accord, sans studio_catalogue). projet-contexte.ts : euros / pourcent / aCiter,
champ a_citer sur les 3 sorties de projet_bilan (« 1 089 913 € », « 352 €/m² »).

PRODUCTION — _shared/copilot-stream/fournisseurIA.ts : panne 'acces_refuse' (Anthropic 401/403, authentication_error,
invalid x-api-key, permission_error), limite de dépense = credit_epuise, panneBloquante, MESSAGE_MIMMO_INDISPONIBLE
(« … momentanément indisponible : Mimmo ne peut pas répondre pour l'instant, l'équipe Mimmoza est prévenue. Vos jetons ne
sont pas débités. »), alerteAdminFournisseur. index.ts et mission.ts l'utilisent (alerte client_errors
fournisseur_ia_indisponible ; réservation rendue, déjà en place depuis VIS-21) ; mission : clé refusée = pause immédiate ;
types.ts : pause_fournisseur.panne + 'acces_refuse'. Avant : un 401 du fournisseur s'affichait « Votre session a expiré ».

TESTS — nouveaux : orch2-correctifs 7/7, fournisseurIA-orch2 4/4, orch2-banc + notation 10/10. Golden 17/17 SANS
régénération ; sécurité 7/7 + 7/7 ; registre 9/5/1/4 ; bim17-agent 12/12 ; interrupteur 2/2 ; B (a) 7/7 (b) 8/8 (c) 7/7 ;
mission 48/48 ; evals/copilot 37/37 ; suite Deno 124 fichiers 1062/13 (13 échecs anciens d'environnement) ; banc à blanc
23 scénarios ; arrêt simulé 1 appel, code 3 ; tsc ciblé rc 0 ; tsc index.ts 30 = 30 ; ESLint 0 nouveau (index 168 = 168,
mission 2 anciennes). Aucun test existant modifié. Front vis21UneSeuleAction 9/1 = identique à la base.

À FAIRE — Albé : jonction node_modules, recharger le crédit API, banc réel (journal ORCH-2 § 7), puis fusion dans
mpp-integration-2. Studio : écrire logements et marge par variante dans le compte rendu de generer-variantes.
```
