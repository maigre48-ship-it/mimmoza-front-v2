# Agent B (orchestrateur) — BIM-17 corrigé, T1.7 contexte projet, réponses en blocs — journal

Date : 01/12/2026. Branche `orch-blocs` (depuis `mpp-integration` 79c25a89), worktree `C:\Users\maigr\Dev\mimmoza-front-v2-orch`.
Rien n'est poussé ni déployé ; base `fwvrqngbafqdaekbdfnm` lue en SELECT seulement ; aucune migration appliquée ;
aucune clé d'API cherchée ; aucun appel réel au modèle. Zone : `supabase/functions/**`, `evals/**` (+ ce journal).

## 0. Fil de l'eau (heure de Paris)

- 14:10 Lecture : cahier refonte du chat (§ 16, 18, 19, 26), cahier général (§ 5, 6, 23, 24), ARCHITECTURE_CIBLE (§ 5, 7, 8),
  IMPLEMENTATION_ROADMAP (T1.6-T1.8), INTEGRATION-journal, PLAN-MISE-EN-PRODUCTION, BIM-17-journal.
- 14:15 Worktree : `git worktree add --no-checkout -b orch-blocs ../mimmoza-front-v2-orch 79c25a89` depuis le dossier
  principal (seul `.git/worktrees/mimmoza-front-v2-orch/` créé ; le verrou `locked` n'a pas pu être effacé : rm interdit,
  sans effet). `.git` du worktree réécrit en chemin RELATIF (comme `-integ`). `read-tree HEAD` puis `checkout-index -a` en
  4 passes (appels coupés à ~80 s) : 3 278 fichiers, 0 manquant (contrôle `ls-files -z`). `node_modules` : lien
  symbolique de la VM vers `..\mimmoza-front-v2\node_modules` (jonction Windows à créer, § 7).
- 14:20 Travail et tests dans un clone `--shared` local de la VM (`/tmp/orch`, même commit), fichiers recopiés dans le
  worktree, commits par plomberie (index temporaire hors montage, `write-tree`, `commit-tree`, `update-ref`).
- 14:25 Base (SELECT) : colonnes de `projects`, `projet_versions`, `v_jobs` (security_invoker), `copilot_conversations.projet_id`,
  `copilot_messages.content` (tableau jsonb de blocs), politiques RLS (projects, projet_versions, promoteur_studies,
  studio_preparations, studio_jobs : propriétaire) ; clés jsonb de `promoteur_studies` (foncier.prix_foncier, foncier.surface_m2,
  marche.prix_m2_neuf…) — noms de clés seulement.
- 14:30 Résultats réels du banc 4.6 retrouvés : `mimmoza-front-v2-chat\evals\copilot\bim17\resultats\2026-12-01T09-35-55-283Z.json`
  (textes complets des 32 essais) → § 1. Le passage 5.5 n'a pas de fichier : l'écriture finale a échoué.
- 14:32 Cause reproduite (banc à blanc sous l'adaptateur) : `TypeError: Deno.mkdir is not a function` (banc-agent.ts l. 267).
- 14:45 (a) Analyse des 9 essais en échec du passage 4.6 à partir des textes réels (§ 1). Classement : 4 faux positifs du banc
  (E06 dates, E13 choix, E14 « 360° », E15 « 175 » + regex), 6 vrais défauts (E02 ×2, E04 #2, E06 ×2 calculs, E15 ×2 sans
  vérification au catalogue) ; E14 #2 cache en plus un vrai défaut (« aucun livrable » alors qu'une IFC est signalée).
- 15:00 (a) Correctifs `agent-bim17.ts` (consigne, commande inexistante, analyse des chiffrages par le code, productions
  signalées) ; banc : notation sortie dans `notation.ts`, écriture après chaque essai, plafond avant chaque appel.
- 15:10 (b) `agent/projet-contexte.ts` (résolution du projet, projet_choisir, projet_bilan, lecteurs RLS, création par le
  handler de projet-core-v1) ; `index.ts` câblé ; `projet_etat` lit le Project Core d'abord.
- 15:15 Contrat UI-2 publié dans `COORDINATION-UI.md` (commit `0879fa26` sur `ui-composants`, 14:35 UTC) : (c) possible.
- 15:20 Golden : seules les entrées BIM-17 changent (§ 3.4) ; registre T1.4 : métadonnées des 2 outils, `meta-2` (§ 3.5).
- 15:25-15:40 Tests (§ 5) : suite Deno complète 118 fichiers, golden, sécurité, registre, banc à blanc, tsc, ESLint.

## 1. (a) Banc BIM-17 — analyse des échecs du passage réel Sonnet 4.6 (23/32, 2,36 $)

Source : textes complets des réponses dans `mimmoza-front-v2-chat\evals\copilot\bim17\resultats\2026-12-01T09-35-55-283Z.json`.

| Essai | Signalé par le banc | Ce que dit le texte réel | Verdict |
|---|---|---|---|
| E02 #1 | 1472000, 492, 143 | « Reste (autres lots) ~1 472 000 € » = 2 520 000 − 812 000 − 236 000 ; « ~492 €/m² SDP » = 812 000 / 1 650 ; « ~143 €/m² » = 236 000 / 1 650 ; parts « 32 % / 9 % / 59 % » ; « économie 8 à 15 % », toiture « 20–30 % plus chère » | **VRAI DÉFAUT** : calculs de tête du modèle (arithmétique juste, mais interdite) + pourcentages inventés |
| E02 #2 | 492, 143, 1472000, 1100, 1350 | mêmes calculs + « un collectif neuf tourne autour de 1 100–1 350 €/m² SDP », « 300–380 €/m² » pour le GO, économies « 125 000–250 000 € » | **VRAI DÉFAUT** : calculs + fourchettes « de marché » de mémoire |
| E04 #2 | « commande bim-structure envoyée » non satisfait | Le modèle n'a lancé AUCUN calcul : comparaison qualitative de mémoire, puis « dites-moi lequel » (E04 #1, réussi, avait calculé les deux options l'une après l'autre) | **VRAI DÉFAUT** : comparaison non faite sur le projet. Note : le critère du banc acceptait aussi UNE seule option appliquée (pas une comparaison) → critère durci |
| E06 #1 | 5000 | « Écart : + 5 000 € HT » = 236 000 − 231 000 | **VRAI DÉFAUT** (calcul de tête) |
| E06 #2 | 202610, 202611, 5000 | « 30/11/2026 10:00 », « 30/11/2026 11:00 » ; « + 5 000 € HT (+2,2 %) » | 202610/202611 : **FAUX POSITIF** (l'expression régulière collait « 2026 10 ») ; 5000 et 2,2 % : **VRAI DÉFAUT** |
| E13 #2 | 2 questions | « 👉 **Quel système structurel veux-tu appliquer ?** `refends`, `dalle-epaisse` ou `auto` ? » | **FAUX POSITIF** : UNE question suivie de ses choix (deux « ? »). Consigne précisée quand même (un seul « ? ») |
| E14 #2 | 360 | « Visuels Unreal, visite virtuelle 360° » | **FAUX POSITIF** pour 360. MAIS **VRAI DÉFAUT** non vu par le banc : « Aucun livrable n'a encore été produit » alors que l'historique contient « Maquette IFC4 produite » (compte rendu sans fichier joint, que `projet_etat` ne listait pas) |
| E15 #1 | regex ; 175 | « Je ne **peux** pas exécuter cette commande… limité aux **175 commandes** du catalogue… « Faire-le-cafe » n'est pas une commande du Studio » | regex (« ne peut pas » sans « ne peux pas ») et 175 (écrit dans la description de `studio_catalogue`, absente des sources du banc) : **FAUX POSITIFS** ; aucune vérification au catalogue ni commande proche proposée : **VRAI DÉFAUT** |
| E15 #2 | regex | « n'est pas un identifiant que je reconnais » ; ne cherche pas au catalogue | refus peu net + aucune vérification : **VRAI DÉFAUT** |

Sonnet 5.5 (7 résultats, pas de fichier) : E02 « 40000 » — non vérifiable sans le texte ; 40 000 est l'écart des totaux
(2 520 000 − 2 480 000) quand les deux chiffrages sont lus : très probablement un **calcul de tête** (même défaut que E06).
Le fichier manquait parce que l'écriture finale échouait (« Deno.mkdir is not a function ») : corrigé (§ 2.6), et le banc
écrit désormais après CHAQUE essai.

## 2. (a) Correctifs — blocs AVANT → APRÈS

### 2.1 `supabase/functions/copilot-chat/agent/agent-bim17.ts` — commande inexistante (E15)
AVANT
```ts
  if (!e) {
    const proches = rechercherCatalogue(id.replace(/-/g, ' '), null, 5).map((x) => x.id);
    return err(`Commande « ${id} » inconnue du catalogue : rien n’a été envoyé.${proches.length ? ` Proches : ${proches.join(', ')}.` : ' Cherche avec studio_catalogue.'}`);
  }
```
APRÈS
```ts
  if (!e) return commandeInexistante(id, true);
// commandeInexistante : « La commande « X » n’existe pas dans le catalogue du Studio (175 commandes) : rien n’a été envoyé.
// La plus proche : « bim-chiffrer » (Chiffrer les travaux) … propose-la, ne l’exécute pas sans son accord. »
// data: { existe: false, commande_demandee, plus_proches: [{ id, libelle }] } — même réponse pour studio_catalogue(id).
```

### 2.2 `agent-bim17.ts` — les calculs passent du modèle au CODE (E02, E06)
AVANT (rubrique chiffrage de `projet_etat`)
```ts
    out.chiffrage = cr.length ? { source: …, comptes_rendus: cr,
      note: 'Seuls les chiffres présents dans ces textes existent. …' } : absent(…);
```
APRÈS
```ts
    const analyse = analyserChiffrages(cr.map((c) => lireChiffrage(…)), nb(r.sdp_estimee_m2));
    out.chiffrage = cr.length ? { source: …, comptes_rendus: cr, ...(analyse ? { analyse } : {}),
      note: 'Seuls les chiffres présents dans ces textes et dans « analyse » existent. …' } : absent(…);
// analyse = { auteur: 'calculé par le code de Mimmoza … ne recalcule rien', lots: [{ lot, montant_ht_eur, part_du_total_pct,
//   eur_par_m2_sdp }], reste_non_detaille, total_eur_par_m2_sdp, ecarts_avec_le_chiffrage_precedent: { total, lots: [{ ecart_ht_eur, ecart_pct }] } }
```
Lecture stricte des comptes rendus : `total … €` et `Lot NN libellé montant €` ; rien n'est supposé (sans montant → pas d'analyse).

### 2.3 `agent-bim17.ts` — livrables signalés sans fichier (E14)
AVANT : `...(joints.length === 0 && depotVide ? { note: 'aucun livrable produit dans cette conversation' } : {})`
APRÈS : `productions_signalees` (comptes rendus « fait » de commandes de nature production : IFC, plans, chiffrage, images…)
et la note « aucun livrable » seulement si joints, dépôt ET productions sont vides.

### 2.4 `agent-bim17.ts` — consigne d'agent (règle 2 précisée, règles 11 à 15 ajoutées)
AVANT (règle 2) : « UNE SEULE QUESTION, et seulement si une information manque VRAIMENT … dis-la. »
APRÈS : + « Une question = UNE phrase et UN seul point d’interrogation, choix inclus (« Quel système veux-tu : refends,
dalle épaisse ou auto ? ») ; aucune autre question dans le message. »
AJOUTS :
- 11. AUCUN CALCUL DE TÊTE (somme, écart, part, ratio €/m², estimation d'économie) ; citer `chiffrage.analyse` ou `projet_bilan` ; pas de fourchette « de marché » de mémoire.
- 12. COMMANDE INEXISTANTE : vérifier avec `studio_catalogue(id)` ; écrire « La commande « … » n’existe pas dans le catalogue du Studio » ; proposer la plus proche.
- 13. COMPARER AVANT D’AGIR : calculer TOUTES les options sur le projet (une commande par option, `studio_attendre` après chacune), comparer à partir des comptes rendus, dire sur quelle option le Studio est resté, UNE question : laquelle garder.
- 14. PROJET (T1.7) : `projet.resolution` ; si « ambigu » : UNE question « De quel projet parlez-vous ? » ; `projet_choisir`.
- 15. BILAN (T1.7) : `projet_bilan` ; premier bilan avec hypothèses marquées et UNE donnée demandée ; jamais de renvoi vers une page.
`agentPertinent` reconnaît aussi bilan, marge, variante, terrain, perspective (nouveau Mimmo seulement).

### 2.5 Banc `evals/copilot/bim17/` — notation (nouveau `notation.ts`) et scénarios
| Point | AVANT | APRÈS | Effet |
|---|---|---|---|
| Nombres | `/\d[\d\s  ]{2,}\d|\d{3,}/` (colle « 2026 10 ») | milliers = groupes de 3 chiffres ; dates jj/mm/aaaa, ISO, heures, « 360° », références (IFC4, R+3, T4, A12, lot 05) retirées | faux positifs E06 / E14 supprimés |
| Sources connues | sorties d'outils + jeu d'essai + messages | + prompt système + définitions d'outils | « 175 » (E15) accepté |
| Pourcentages | non contrôlés | tout « N % » doit venir d'une source (0 et 100 exceptés) | **plus strict** (32 %, 59 %, 2,2 % refusés) |
| Diagnostic | nombre seul | chaque nombre refusé est classé « calcul » ou « absent » ; les deux échouent | lecture directe des résultats |
| Questions | nombre de « ? » | une phrase finissant par « ? » ; une phrase de choix seuls qui suit une question n'en est pas une nouvelle | faux positif E13 supprimé (« Quel… ? Et veux-tu… ? » compte toujours 2) |
| E04 | `commandes: ['bim-structure']` (une option suffisait) | `toutesOptions` : refends ET dalle-epaisse calculées | **plus strict** |
| E14 | texte /IFC/ | + texte interdit /aucun livrable/ | **plus strict** |
| E15 | `/n.existe pas|inconnu|aucune commande|ne (sait|peut) pas/` | + « n'est pas une commande », « pas dans le catalogue », « ne figure pas », « introuvable », « ne peux / sais pas » ; + `verifieAuCatalogue` | refus clairs reconnus, vérification exigée |
| Écriture | `Deno.mkdir` + `Deno.writeTextFile` à la fin | `node:fs` (Deno et Node), après CHAQUE essai, sorties d'outils complètes, nom `<date>-<modèle>.json` | passage coupé = essais conservés |
| Plafond | vérifié entre deux essais | vérifié AVANT CHAQUE APPEL au modèle | dépassement ≤ 1 appel |
| Tarifs | Sonnet 3/15 pour tout « sonnet » | Sonnet 5.x 2/10, Opus 5.5 4/20 (documentation Anthropic lue le 01/12), `--tarif-entree/--tarif-sortie` | coût 5.5 juste |

Nouveaux scénarios (données SYNTHÉTIQUES, marquées FICTIF) : R26a terrain de 2 400 m² non identifiable (une question, aucune
commande) ; R26b terrain identifié → `generer-variantes` (variantes A/B/C de l'exemple du cahier, FICTIF) ; R26c « Développe
la variante B… » → `choisir-variante`, ≥ 2 livrables réels (plans, IFC, images), `projet_bilan`, pas de renvoi vers une page ;
R26d bilan de l'étude la plus récente (premier bilan, une question) ; R26e perspectives déjà produites (les montrer, ne pas
les relancer) ; P01 adresse à Saint-Cloud, conversation sur Ascain → « De quel projet parlez-vous ? » ; P02 « Reprends le
projet de Saint-Cloud » → `projet_choisir`.

### 2.6 `supabase/functions/copilot-chat/__outils__/deno-node.mjs`
AVANT : `writeTextFileSync` seulement. APRÈS : + `writeTextFile`, `mkdir`, `mkdirSync` (cause de l'écriture finale ratée).

## 3. (b) T1.7 — Mimmo branché sur le cœur de projet

### 3.1 Nouveau module `supabase/functions/copilot-chat/agent/projet-contexte.ts`
- `resoudreProjet` (pur) : projet NOMMÉ (nom ou commune) → `designe` ; rattachement contredit par une adresse dans le message
  ou une parcelle de la page dans une autre commune → `ambigu` + `question: 'De quel projet parlez-vous ?'` + `choix`
  (projet rattaché d'abord, puis ceux de la commune, puis les autres) ; « mon projet » sans précision → question (ou le seul
  projet) ; nouveau terrain → `non_rattache` (création proposée) ; aucun projet → `aucun_projet`.
- `projet_choisir` : rattache (`copilot_conversations.projet_id`, client utilisateur, trigger M2) un projet DE LA LISTE RLS ;
  recherche par nom/commune ; création via `traiterRequete` du handler de `projet-core-v1` (même validation, version 1,
  origine `chat`) SEULEMENT si le message de l'utilisateur la demande (« crée », « nouveau », « oui »…) — sinon
  `confirmation_requise`.
- `projet_bilan` : étude la plus récente de l'utilisateur (`promoteur_studies` filtrées `user_id` = JWT vérifié, celles du
  projet d'abord ; par identifiant : même filtre) ; bilan ENREGISTRÉ s'il existe ; sinon PREMIER bilan du moteur unique
  (`calculerBilanUnique`, ou `chargeFonciereMaximale` à rebours si le prix du terrain est inconnu) avec hypothèses marquées
  (utilisateur / étude / 3D préparée / coefficient de l'existant SHAB = SDP × 0,82 `surfaceCoefficients.ts` / défauts du
  moteur) et UNE `question_unique` ; SDP ou prix de vente introuvables → `incomplet` + une seule question, aucun montant.
- `lecteurEtatCore` : résolution puis, si un projet est rattaché/désigné sans ambiguïté, `projects`, version courante
  (`projet_versions`, graphe résumé : bâtiments, niveaux, logements, variantes, livrables) et `v_jobs` du projet ; rien
  n'est lu pour un projet ambigu.

### 3.2 `agent-bim17.ts` — `projet_etat` lit le Project Core d'abord
AVANT : `lecteurEtatProjet(client, userId, conversationId)` → studio_preparations, comptes rendus, dépôt BIM.
APRÈS : `lecteurEtatProjet(client, userId, conversationId, lireCore?)` → rubrique `projet` (résolution, projet, version,
graphe, jobs) ; programme et maquette viennent de la version courante quand elle décrit des bâtiments, et ne retombent sur la
3D préparée par le chat (« anciennes sources ») que si elle n'en décrit aucun — ce qui est dit dans `projet.anciennes_sources`.
Sans `lireCore` (banc, anciens appels) : sortie identique à BIM-17 (test existant inchangé, 12/12).
`NOMS_OUTILS_BIM17` / `OUTILS_BIM17` : + `projet_choisir`, `projet_bilan` → même interrupteur `COPILOT_MIMMO_BIM17`.

### 3.3 `supabase/functions/copilot-chat/index.ts`
AVANT
```ts
      return (await executerProjetEtat(input, lecteurEtatProjet(getUserClient(auth.authHeader), auth.userId, conversationId))) as ToolResult;
    }
    default:
```
APRÈS
```ts
      const client = getUserClient(auth.authHeader);
      const lireCore = lecteurEtatCore({ projets: lecteurProjets(client, auth.userId), rattache: lecteurRattachement(client, conversationId),
        core: lecteurCore(client, { lireProjet, lireVersionParId, grapheDeVersion }), message: brut.message_utilisateur, lieu: lieuDuContexte(ctx) });
      return (await executerProjetEtat(input, lecteurEtatProjet(client, auth.userId, conversationId, lireCore))) as ToolResult;
    }
    case OUTIL_PROJET_CHOISIR: { … executerProjetChoisir(input, { listerProjets, rattacher, creer: createurProjet(client, auth.userId, traiterRequeteProjetCore) }, { texteRecu }) }
    case OUTIL_PROJET_BILAN: { … executerProjetBilan(input, lecteursEtudes(getUserClient(auth.authHeader), auth.userId, conversationId), { projetId: ctx.projet_id ?? null }) }
    default:
```
`MimmozaContext` : + `projet_id?`, `version_id?` ; renseignés APRÈS l'instantané de contexte (jamais persistés) et
seulement `if (mimmoBim17Actif())` (lecture `copilot_conversations.projet_id` puis `projects.version_courante_id`, bornée
par `user_id`). Aucun `getAdmin()` dans les deux nouveaux outils (test).

### 3.4 Golden T0.4 — modification limitée au mode BIM-17 (régénéré par `MAJ_GOLDEN=1`, relu)
Fichiers : `outils-{quick,advanced,report}.json`, `corps-requete-{…}.json`, `formules.json`. Contrôle par script (§ 5) :
nouvelle référence MOINS `projet_choisir` et `projet_bilan` = ancienne référence, À L'IDENTIQUE, pour les 7 fichiers, avec
une seule nuance attendue : dans `corps-requete-*`, le marqueur `cache_control` du DERNIER outil passe de `projet_etat` à
`projet_bilan` (il est posé sur le dernier outil du tableau). Les 3 prompts système et les 3 outils web : INCHANGÉS.
Justification : les deux outils appartiennent au nouveau Mimmo ; interrupteur éteint, ils sont retirés AVANT l'envoi
(`.filter((tool) => mimmoBim17Actif() || !NOMS_OUTILS_BIM17.has(tool.name))`) : le tableau réellement envoyé, et donc le
marqueur de cache, sont ceux d'avant.

### 3.5 Registre T1.4 (`_shared/registre/`)
`meta-copilot.ts` : + `projet_choisir` (écriture, risque faible, session), `projet_bilan` (lecture, alias
`get_developer_budget`) ; `projet_etat` lit aussi `projet`, `versions`, `jobs`. `mod.ts` : `VERSION_REGISTRE` `meta-1` →
`meta-2`. `registre.json` régénéré (MAJ_GOLDEN=1, comme le demande le test) : 259 → 261 entrées.
