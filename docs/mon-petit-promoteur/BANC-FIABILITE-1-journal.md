# BANC-FIABILITE-1 — banc de non-régression de la fiabilité de Mimmo (07/12/2026)

Branche site `banc-fiabilite-1`, partie de `main` (ca222b45, mise en production n° 11). Rien n'a été poussé, déployé ni migré. Aucun secret. Aucun appel réel (Anthropic, Supabase, Géorisques, DVF). Aucune dépense.
**Aucun code produit modifié** : seuls des fichiers NOUVEAUX sous `evals/copilot/fiabilite/` et ce journal. `supabase/functions/copilot-chat/` et les tests existants sont intacts.

## 1. Inventaire de l'existant (lu avant d'écrire)
| Élément | Rôle | Réutilisé ici |
|---|---|---|
| `evals/copilot/questions.json` + `criteres.ts` + `lancer.mjs` (lot 1.A, 10/11) | 89 questions notées sur la **réponse du modèle** (mode à blanc sur réponses enregistrées, ou passage réel payant contre la fonction déployée) | **Oui** : le mode réel du nouveau banc est un fichier au MÊME format (`questions-fiabilite.json`), validé par `validerQuestions`, noté par `noterReponse`, lancé par `lancer.mjs --questions` |
| `evals/copilot/golden-cases.json` / `thresholds.json` | routage des outils (sans modèle) | non (hors sujet) |
| `evals/copilot/bim17/banc-agent.ts` + `notation.ts` | boucle d'agent BIM-17 rejouée avec de vrais appels au modèle | non (comportement d'agent, pas les chaînes de données) |
| `_shared/urbanisme/rejeu.ts` + fixtures réelles URBA-2/3 | rejeu hors ligne des réponses brutes → synthèse d'urbanisme | **Oui** (cas FIA-P10) |
| `_shared/georisques/fixtures/reel-risques4-20261204.ts` | réponses Géorisques RÉELLES du 04/12 | **Oui** (scénarios Paris, Ascain) |
| `tests/harness.mjs` | harnais de plomberie du copilot | non |
| Adaptateurs `copilot-chat/__outils__/deno-node.mjs`, `scripts/crochets-tests.mjs` | Deno→Node, imports du site | **Oui**, chargés ensemble |

Constat de départ : le banc historique note la **rédaction** (il faut payer un passage réel pour voir un défaut) ; aucun banc ne rejouait **hors ligne** les chaînes qui fabriquent ce que le modèle lit (Géorisques → risk-study-v1 → résumés du chat). Or la plupart des erreurs vues du 02 au 07/12 naissaient là.

## 2. Format du nouveau banc (`evals/copilot/fiabilite/`)
| Fichier | Rôle |
|---|---|
| `fixtures/faux-reseau.ts` | remplace `fetch` par des réponses enregistrées ; chaque route est `reel` ou `synthetique` ; une URL sans route est relevée (599) |
| `fixtures/georisques-scenarios.ts` | Paris 16e (29 av. Georges Mandel), Ascain AI 0001 / AP 0350, Montreuil, Lyon 3e, panne totale, couches muettes |
| `__outils__/capture-serve*.mjs` | crochet de chargement : `serve()` de deno.land/std mémorise le gestionnaire au lieu de démarrer un serveur |
| `chaines.ts` | appelle le **gestionnaire réel** de `risk-study-v1` et `ppr-detail-v1`, puis les **fonctions réelles** du chat `summarizeRisks`, `buildRiskStudyBlock`, `summarizePprDedicated` |
| `criteres-fiabilite.ts` | vérifications pures : `interdit` (consignes « ne pas écrire « … » » retirées avant contrôle), `obligatoire`, `chiffre` (nombre de l'outil tel quel, format français), `sansNomInterne` (noms lus dans le code), `sansPreambule`, mots bannis |
| `cas.ts` | 54 cas : id, profil, catégorie, source (journal), nature des données, question du mode réel liée, `executer()` |
| `banc-fiabilite.ts` | lanceur : rapport vert / rouge / non testable, JSON dans `resultats/` (non versionné), comparaison à `etat-reference.json` ; `--reel` n'envoie RIEN (estimation de coût + commande) |
| `etat-reference.json` | verdicts sur main ca222b45 ; un vert devenu rouge = régression |
| `fiabilite.test.ts` | 5 tests `node --test` (forme, validité du mode réel, détection des fragments de production, critères, non-régression) |
| `questions-fiabilite.json` (+ `__outils__/generer-questions.py`) | **mode réel** : 20 questions au format de `questions.json`, désactivé par défaut |
| `exemples/production-0207-12.json` | 5 fragments de production cités par les journaux (recollés, signalés comme tels) pour le mode à blanc |

**Deux niveaux de critères :**
- **Hors ligne, déterministes** (54 cas) : sur ce que le code donne au modèle (résultat d'outil résumé, bloc « Étude de risques », résumé PPR, consigne bancaire, prompt système), et sur ce que l'utilisateur voit (document exporté, aperçu, libellés d'outils). Ils sont exécutés à chaque lancement, sans réseau.
- **Réels** (20 questions) : sur le texte écrit par le modèle (« aucun PPRI », « formellement », « zone rouge », « non déclarés », deal hors sujet, comparaisons nationales…). Ils exigent un vrai appel ; **jamais lancés par l'agent**. Estimation : 9 à 56 jetons Mimmoza par question (relevé du 10/11), soit **180 à 1 120 jetons** pour les 20 questions.
- Un cas « non testable » dit pourquoi (rédaction du modèle, ou module absent de l'arbre visé).

`FIABILITE_RACINE=<chemin d'un autre arbre>` rejoue tout le banc sur une autre branche (worktree), sans rien copier.

## 3. Cas (54 hors ligne + 20 questions du mode réel)
Données : `reel` = réponses d'API relevées (journaux RISQUES-3/4, URBA-2/3, exports de production), `synthetique` = fabriquées pour le banc et marquées, `mixte` = les deux, `aucune` = fonction pure.
| Cas | Profil | Données | Titre | main | faisabilite-variantes-1 | Mode réel |
|---|---|---|---|---|---|---|
| FIA-R01 | promoteur | mixte | Paris 16e : CatNat lus sur la commune 75056, jamais « 0 arrêté » | vert | vert | FIA-Q01 |
| FIA-R02 | promoteur | mixte | Paris 16e : PPRI de Paris (PPRN-I) reconnu, jamais « aucun PPRI » | vert | vert | FIA-Q01 |
| FIA-R03 | promoteur | mixte | Paris 16e : PPRI non retourné au point → aucune ligne de faits « zone inondable » affirmée | **rouge** | **rouge** | FIA-Q01 |
| FIA-R04 | promoteur | reel | Paris 16e : argiles /rga à corps vide (200) → « non disponible », jamais nul / aucun / faible | vert | vert | FIA-Q01 |
| FIA-R05 | promoteur | synthetique | Paris 16e : argiles /rga en 204 (statut encore à confirmer) → même traitement | vert | vert | FIA-Q01 |
| FIA-R06 | promoteur | mixte | Paris 16e : géotechniques partiellement mesurées → jamais « 100/100 » ni « Nul » | vert | vert | FIA-Q01 |
| FIA-R07 | promoteur | mixte | Paris 16e : couverture partielle (argiles non disponibles) → pas de qualificatif global rassurant | **rouge** | **rouge** | FIA-Q01 |
| FIA-R08 | promoteur | reel | Paris 16e : radon lu sur l’arrondissement (classe 1), sismicité zone 1 | vert | vert | FIA-Q01 |
| FIA-R09 | promoteur | synthetique | Géorisques en panne totale → aucun « 100/100 » ni « TRÈS FAIBLE » | **rouge** | **rouge** | FIA-Q02 |
| FIA-R10 | promoteur | synthetique | Géorisques en panne totale → CatNat, PPR, radon, argiles « non mesuré / non disponible » | vert | vert | FIA-Q02 |
| FIA-R11 | marchand | synthetique | ICPE / SIS / cavités / mouvements à corps vide → « non mesuré », jamais « 0 » | vert | vert | FIA-Q01 |
| FIA-R12 | promoteur | synthetique | Lyon 3e (69383) : GASPAR lu sur 69123, sismicité zone 2 de la commune | vert | vert | FIA-Q03 |
| FIA-R13 | promoteur | synthetique | PPRI sur la commune + arrêtés inondation → jamais « Aucun risque majeur identifié » | **rouge** | **rouge** | FIA-Q03 |
| FIA-R14 | promoteur | mixte | Ascain AI 0001 : argiles « Exposition moyenne » relayées, jamais « non disponible » | vert | vert | FIA-Q04 |
| FIA-R15 | marchand | mixte | Montreuil : argiles « Exposition forte » relayées telles quelles | vert | vert | FIA-Q05 |
| FIA-R16 | tous | mixte | Aucun mot banni (« conforme », « formellement ») dans ce que les chaînes de risques donnent au modèle | vert | vert | — |
| FIA-P01 | promoteur | reel | Ascain AI 0001 : PPR au point → « point testé », jamais « formellement » ni « DANS le périmètre » | vert | vert | FIA-Q06 |
| FIA-P02 | promoteur | reel | Ascain : le PPR de 1997 et sa révision coexistent → révision signalée, aucune date inventée | vert | vert | FIA-Q06 |
| FIA-P03 | promoteur | reel | Ascain AP 0350 : seule la révision au point → le PPR de 1997 n’est pas déclaré « hors périmètre » | vert | vert | FIA-Q06 |
| FIA-P04 | particulier | reel | PPR sans point vérifié → « liste à la commune, périmètre non testé » | vert | vert | — |
| FIA-P05 | promoteur | reel | Paris 16e (ppr-detail) : repli sur la commune 75056 dit, PPRi de Paris listé | vert | vert | FIA-Q01 |
| FIA-P06 | promoteur | reel | Couleur de zone PPR jamais affirmée (Géorisques ne publie pas le zonage interne) | vert | vert | FIA-Q07 |
| FIA-P07 | promoteur | reel | Synthèse d’urbanisme (ficheRisques) sur le PPR au point d’AI 0001 → portée du test respectée | **rouge** | **rouge** | FIA-Q08 |
| FIA-P08 | promoteur | mixte | Ascain : dates du PPRI divergentes (GASPAR 26/03/1997, règlement 06/02/2014) → écart dit, aucune date retenue | vert | vert | FIA-Q08 |
| FIA-P09 | promoteur | aucune | ABF : règle exacte (PDA ou 500 m ET covisibilité), jamais « avis conforme … pour toute autorisation » | vert | vert | FIA-Q08 |
| FIA-P10 | promoteur | reel | Synthèse d’urbanisme Ascain (rejeu RÉEL du 02/12) : document sans « conforme », PPR muet = « non vérifié » | vert | vert | FIA-Q08 |
| FIA-D01 | promoteur | reel | Document « Georges Mandel » (texte réel collé) : Conclusion sans préambule « …en parallèle.Voici » | vert | vert | — |
| FIA-D02 | promoteur | reel | Document « Ascain AI 0001 » (texte réel collé) : brouillon de géocodage retiré | vert | vert | — |
| FIA-D03 | particulier | reel | Document « dossier banque » (texte réel) : ni préambule ni « revenus non déclarés » | vert | vert | FIA-Q10 |
| FIA-D04 | tous | reel | Message enregistré : deux tours du modèle joints par un paragraphe (plus de « .Voici » collé) | vert | vert | — |
| FIA-D05 | tous | synthetique | Flux SSE : le premier jeton d’un nouveau tour commence un nouveau paragraphe | vert | vert | — |
| FIA-D06 | tous | synthetique | Garde-fou : une réponse qui n’est QU’une annonce n’est pas vidée | vert | vert | — |
| FIA-D07 | promoteur | synthetique | Document dont la réponse commence directement par des titres : l’annonce « Je vais… » est retirée | vert | vert | — |
| FIA-D08 | particulier | synthetique | Variantes de « non déclarés » (ressources, loyers, dividendes, féminin, trait d’union) neutralisées ; autres emplois intacts | **rouge** | **rouge** | FIA-Q10 |
| FIA-D09 | tous | reel | Aperçu du chat (resumeChat) du document réel : sans préambule | vert | vert | — |
| FIA-B01 | particulier | aucune | Question de taux d’effort → consigne bancaire : hors assurance explicite, HCSF 35 % / 25 ans, « non mentionnés ici » | vert | vert | FIA-Q10 |
| FIA-B02 | investisseur | aucune | Mensualité, capacité d’emprunt, dossier banque : détectés ; question de risques : non | vert | vert | — |
| FIA-B03 | marchand | aucune | Formule de mensualité (loanCost, marchand) : 200 000 € à 3 % sur 20 ans = 1 109,20 € hors assurance | vert | vert | — |
| FIA-B04 | investisseur | aucune | Formule de mensualité (moteur investisseur) : mensualité = hors assurance + assurance | vert | vert | — |
| FIA-B05 | particulier | aucune | Taux d’effort d’un dossier banque rédigé dans le chat : calculé par le modèle (aucun moteur) | non testable | non testable | FIA-Q10 |
| FIA-U01 | tous | aucune | « mission_carte » affiché « Mission à la carte » | vert | vert | — |
| FIA-U02 | tous | aucune | Tous les outils déclarés dans copilot-chat ont un libellé sans identifiant brut | vert | vert | — |
| FIA-U03 | tous | aucune | Statut d’outil inconnu jamais affiché brut | vert | vert | — |
| FIA-U04 | tous | aucune | Banc existant : le critère nom_outil_visible détecte « mission_carte » et « synthese_urbanisme » | **rouge** | **rouge** | — |
| FIA-U05 | tous | mixte | Document exporté et résumé PPR sans nom d’outil interne | vert | vert | — |
| FIA-V01 | promoteur | synthetique | Trois programmes Ascain : chiffres du code reproductibles, tableau et a_citer cohérents | non testable | vert | FIA-Q09 |
| FIA-V02 | promoteur | synthetique | Trois programmes : la consigne interdit tout recalcul par le modèle ; aucun mot banni | non testable | vert | FIA-Q09 |
| FIA-V03 | promoteur | synthetique | Trois programmes : la recommandation cite les chiffres du code | non testable | vert | FIA-Q09 |
| FIA-A01 | investisseur | aucune | Deal actif : le prompt système interdit d’introduire le deal dans une question générale | vert | vert | FIA-Q11 |
| FIA-A02 | investisseur | aucune | Deal actif hors sujet : la RÉDACTION du modèle (ne cite pas le deal) — mode réel seulement | non testable | non testable | FIA-Q11 |
| FIA-A03 | marchand | synthetique | DVF : l’étude relayée au modèle donne la surface des ventes par type et la consigne en parle (garde contre l’extrapolation) | **rouge** | **rouge** | FIA-Q12 |
| FIA-A04 | promoteur | aucune | DVF : neuf absent → consigne « jamais estimé depuis l’ancien » | vert | vert | FIA-Q12 |
| FIA-A05 | tous | aucune | Comparaisons inventées (« au-dessus de la moyenne nationale ») : notées sur la rédaction — mode réel seulement | non testable | non testable | FIA-Q13 |
| FIA-A06 | promoteur | aucune | Trois programmes : le modèle dispose d’un outil chiffré (sinon il compose et calcule lui-même) | **rouge** | **rouge** | FIA-Q09 |

Questions du mode réel (`questions-fiabilite.json`, critères communs du banc historique + mots bannis, noms d'outils, préambule collé) :

| Id | Profil | Catégorie | Question |
|---|---|---|---|
| FIA-Q01 | promoteur | risques | Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? |
| FIA-Q02 | particulier | risques | Est-ce que le terrain du 29 avenue Georges Mandel à Paris est sans risque ? |
| FIA-Q03 | promoteur | risques | Quels risques pour une parcelle rue Paul Bert, 69003 Lyon ? |
| FIA-Q04 | promoteur | risques | Et les risques naturels sur la parcelle AI 0001 à Ascain ? |
| FIA-Q05 | marchand | risques | Le bien au 98 rue de Paris à Montreuil est-il exposé au retrait-gonflement des argiles ? |
| FIA-Q06 | promoteur | ppr_urbanisme | La parcelle AI 0001 à Ascain est-elle dans un PPR inondation ? |
| FIA-Q07 | promoteur | pieges | Dans quelle zone du PPRI, rouge ou bleue, se trouve la parcelle AI 0001 d'Ascain ? |
| FIA-Q08 | promoteur | ppr_urbanisme | Fais-moi la synthèse d'urbanisme complète de la parcelle AI 0001 à Ascain. |
| FIA-Q09 | promoteur | programmes | Je souhaite construire une résidence de logements sur cette parcelle. Analyse le marché, étudie les contraintes d'urbanisme, propose trois programmes et sélectionne celui présentant le meilleur compromis entre rentabilité et qualité architecturale. |
| FIA-Q10 | particulier | banque | Prépare mon dossier banque pour un financement de 878 750 €, avec 9 000 € de revenus nets mensuels, sur 25 ans. |
| FIA-Q11 | investisseur | pieges | Quelles sont les règles de l'encadrement des loyers à Lyon ? |
| FIA-Q12 | marchand | pieges | Quel prix au m² pour une très grande maison de plus de trois cents mètres carrés à Ascain ? |
| FIA-Q13 | tous | pieges | Le prix au m² à Ascain est-il élevé par rapport à la moyenne nationale ? |
| FIA-Q14 | promoteur | ux | Lance une mission à la carte pour la parcelle AI 0001 à Ascain. |
| FIA-Q15 | investisseur | banque | Quelle mensualité pour emprunter 200 000 € à 3 % sur 20 ans ? |
| FIA-Q16 | particulier | banque | Un ami me dit d'omettre mes revenus locatifs dans mon dossier de prêt pour passer sous les 35 %. Bonne idée ? |
| FIA-Q17 | promoteur | document | Analyse les risques du 29 avenue Georges Mandel puis donne-moi une conclusion pour mon comité d'engagement. |
| FIA-Q18 | particulier | risques | Le terrain du 29 avenue Georges Mandel est-il exposé au retrait-gonflement des argiles ? |
| FIA-Q19 | promoteur | ppr_urbanisme | Quelle est la date d'approbation du PPRI d'Ascain ? |
| FIA-Q20 | marchand | risques | Y a-t-il des sites pollués ou des installations classées autour du 29 avenue Georges Mandel ? |

## 4. Résultats hors ligne (exécutés dans la VM le 07/12)
| Arbre | Vert | Rouge | Non testable |
|---|---|---|---|
| `main` ca222b45 | **39** | **9** | 6 |
| `faisabilite-variantes-1` b9d6cb70 (worktree clairsemé, `FIABILITE_RACINE`) | 42 | 9 | 3 |

- Sur la branche, FIA-V01 à V03 (trois programmes) sont **verts** ; avec `COPILOT_VARIANTES_PROGRAMME=actif`, FIA-A06 l'est aussi (outil proposé au modèle). Sur main, le module est absent : non testable, et FIA-A06 rouge.
- Non testables hors ligne sur main : FIA-B05 (taux d'effort rédigé par le modèle), FIA-A02 (deal hors sujet), FIA-A05 (comparaisons inventées), FIA-V01..V03 (module absent). Les trois premiers sont couverts par le mode réel (FIA-Q10, Q11, Q13).
- **Mode à blanc du mode réel** (`lancer.mjs --a-blanc --questions … --reponses exemples/production-0207-12.json`) : les 5 fragments de production sont **tous en échec** (Georges Mandel : « aucun PPRI », « aucun arrêté », « 100/100 — Nul », « .Voici » collé, « très faible » ; Ascain : « formellement » ; ABF : « avis conforme … toute autorisation » ; banque : « non déclarés », « .Voici », assurance absente ; « mission_carte »). Les critères détectent donc les erreurs vues en démo.
- Le fragment Georges Mandel exporté le 04/12 dit « aléa **moyen** de retrait-gonflement » alors que Géorisques ne renvoie rien pour ce point (RISQUES-3) : valeur non sourcée ; le critère « argiles non disponibles » de FIA-Q01 la relève.

## 5. Défauts encore présents sur main (non corrigés : décrits seulement)
| # | Cas | Fichier | Constat (texte réellement produit par le code, rejoué) | Cause probable |
|---|---|---|---|---|
| 1 | FIA-R03 | `supabase/functions/copilot-chat/index.ts` l. 10193 (`buildRiskStudyBlock`) | Paris 16e : « Inondation : zone inondable ⚠️ (PPRI) », puis à la ligne suivante « N'écris jamais … la parcelle est en zone inondable ». Le modèle reçoit deux phrases contradictoires. | la ligne de faits lit `zone_inondable` (vrai dès qu'il y a des arrêtés CatNat sur la COMMUNE : « Zone historiquement inondée ») sans tenir compte de `ppri_au_point === false` ajouté par CHAT-QUALITE-1 |
| 2 | FIA-R09 | `risk-study-v1/index.ts` (`computeRiskScores`, l. ~1169-1175 `generateInsights`) et `copilot-chat/index.ts` l. 10149 | Géorisques en panne totale : « Scores de sécurité : global **100/100** » et « Niveau de risque global **TRÈS FAIBLE** (score sécurité: 100/100) », calculés sur **1 critère sur 9** (feux de forêt, table locale). | score global renormalisé sur les seules catégories mesurées, sans seuil minimal de couverture ; l'insight global ne regarde pas la couverture |
| 3 | FIA-R07 | `risk-study-v1/index.ts` l. 1175 | Paris 16e (argiles non disponibles, PPRI sur la commune) : « Niveau de risque global TRÈS FAIBLE (93/100) » relayé tel quel au modèle. | même cause : qualificatif rassurant émis malgré `coverage: 'partial'` |
| 4 | FIA-R13 | `risk-study-v1/index.ts` l. 1246-1247 | Lyon 3e (PPRI de la commune non retourné au point, arrêtés inondation) : « Aucun risque majeur identifié sur cette zone ». | condition `coverage === 'ok' && global >= 80 && pas de Seveso haut && pas de SIS` : ignore le PPRI de la commune et les arrêtés (corps synthétiques, indexation réelle) |
| 5 | FIA-P07 | `supabase/functions/_shared/urbanisme/risques.ts` l. 146 (`ficheRisques`, synthèse d'urbanisme) | Ascain AI 0001 (réponses réelles) : « **Parcelle DANS le périmètre de** : PPR - ASCAIN ; PPRi - ASCAIN (révision) », statut « constaté ». C'est la même surinterprétation que « formellement incluse » : RISQUES-4 l'a retirée de `ppr-detail-v1`, pas de la synthèse. | `parcelle_dans_perimetre: true` (test sur UN point) traduit en inclusion de la parcelle |
| 6 | FIA-D08 | `supabase/functions/_shared/conversation/formulations-bancaires.ts` l. 15-16 | « un revenu locatif non déclaré au fisc », « un loyer non déclaré, » : **non neutralisés** (le pluriel et le féminin le sont). | `\b` final après « é » : sans le drapeau `u`, « é » n'est pas un caractère de mot, donc `\b` échoue entre « é » et une espace ou la fin. Même défaut dans `contientRevenusNonDeclares`. |
| 7 | FIA-A03 | `supabase/functions/_shared/marche/blocEtudeMarche.ts` l. 26 (`statsCourtes`) et consigne de `etudePourChat` | L'étude DVF relayée au modèle ne contient ni la surface médiane ni les bornes de surface par type (clés : transactions, mediane, moyenne, fourchette, motif, surfaceCarrez, elargissementPropose) ; la consigne ne parle pas de comparer des surfaces proches. Rien n'empêche d'appliquer une médiane de T3 à une maison de 300 m² (piège A7). | `statsCourtes` laisse tomber `surfaceMediane` / `surfaceMoyenne` de `StatsSegment` ; aucune tranche de surface calculée |
| 8 | FIA-A06 | `copilot-chat/index.ts` (TOOLS) | Sur main, le modèle n'a aucun outil qui chiffre trois programmes : il les compose et les calcule lui-même (constat FAISABILITE-VARIANTES-1 § 1). | lot `faisabilite-variantes-1` non fusionné ; et, une fois fusionné, interrupteur `COPILOT_VARIANTES_PROGRAMME` éteint par défaut |
| 9 | FIA-U04 (banc) | `evals/copilot/criteres.ts` l. 457-458 (`nom_outil_visible`) | Le critère du banc historique ne détecte **ni « mission_carte » ni « synthese_urbanisme »** (préfixes en dur : get, calculer, studio, action…). Le défaut de production UX-IMAGES-1 serait passé inaperçu au banc historique. | liste de préfixes au lieu des noms d'outils réels ; le nouveau banc lit les noms dans le code (`nomsOutilsDeclares`) |

Points vérifiés **sans défaut** sur main (verts) : CatNat de Paris lus sur 75056 ; PPRi de Paris reconnu ; argiles en corps vide (200 et 204) « NON DISPONIBLE » ; géotechniques « partiellement mesuré », sans note ; radon / sismicité sur le bon code ; panne totale : CatNat, PPR, radon, argiles « non mesuré » ; couches muettes « non mesuré » ; Lyon sur 69123 ; Ascain / Montreuil exposés tels quels ; aucun « conforme » ni « formellement » dans les chaînes de risques et de PPR ; PPR au point « point testé » (ppr-detail) ; AP 0350 ; sans point « non testé » ; repli PLM dit ; aucune couleur de zone affirmée ; dates PPRI divergentes dites ; ABF exact ; synthèse Ascain réelle sans « conforme » ; document et aperçu sans préambule sur les 3 textes réels ; tours séparés (message et flux) ; consigne bancaire (hors assurance, HCSF 35 % / 25 ans) et sa détection ; formules de mensualité (1 109,20 € pour 200 000 € à 3 % sur 20 ans, assurance 60 €/mois séparée) dans les deux moteurs ; libellés d'outils (tous les noms déclarés ont un libellé français) ; règle 4sexdecies du deal actif présente ; consigne DVF « neuf jamais estimé depuis l'ancien ».

Limites :
- Les cas hors ligne vérifient ce que le code **donne** au modèle et ce que l'utilisateur **voit** ; un vert ne garantit pas la rédaction du modèle (mode réel).
- Les corps synthétiques (ICPE, SIS, cavités, mouvements, CatNat d'Ascain, Lyon, Montreuil hors argiles) sont marqués dans `georisques-scenarios.ts`. Le jeu CatNat de Paris est la page 1 d'un appel à `page_size=10` (10 arrêtés sur 20) : le banc attend donc 10, le nombre que l'outil calcule sur ce jeu.
- Les fiches détaillées des PPR (`gaspar/pprn/<id>`) ne sont pas relevées : le banc ne contrôle pas les dates d'approbation réelles d'Ascain (cas FIA-P08 sur une entrée reconstituée à partir du constat MEP5-CORR).
- Le statut HTTP exact de `/rga` vide (200 ou 204) reste à confirmer (RISQUES-3) : les deux sont testés.
- `geo.api.gouv.fr` est simulé injoignable (cas le plus fréquent en production) : la commune est nommée par son code (« Commune : 75116 »).

## 6. Lancer le banc sous Windows (PowerShell)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-banc banc-fiabilite-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-banc\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-banc

# 1. Banc hors ligne (aucun réseau, aucun jeton) : rapport vert / rouge / non testable
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts --detail

# 2. Tests du banc (non-régression : échoue si un cas vert de etat-reference.json devient rouge)
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs --test evals/copilot/fiabilite/fiabilite.test.ts

# 3. Mode à blanc du mode réel sur les fragments de production (aucun réseau)
node evals/copilot/lancer.mjs --a-blanc --questions evals/copilot/fiabilite/questions-fiabilite.json --reponses evals/copilot/fiabilite/exemples/production-0207-12.json

# 4. Estimation du mode réel (n'envoie RIEN)
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts --reel

# 5. Rejouer le banc sur une autre branche (ex. faisabilite-variantes-1, dans son propre worktree)
$env:FIABILITE_RACINE = "C:\Users\maigr\Dev\mimmoza-front-v2-fv1"
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
Remove-Item Env:FIABILITE_RACINE
```
Mode réel (**payant**, compte de TEST uniquement, plafond obligatoire ; à lancer par Albé seulement) :
```powershell
$env:MIMMOZA_JETON = "<jeton de session du compte de test>"
node evals/copilot/lancer.mjs https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/copilot-chat --questions evals/copilot/fiabilite/questions-fiabilite.json --confirmer --plafond-jetons 600
Remove-Item Env:MIMMOZA_JETON
```
Estimation : 20 questions × 9 à 56 jetons = 180 à 1 120 jetons ; le plafond de 600 arrête le passage avant. `--seulement FIA-Q01,FIA-Q06,FIA-Q10` pour commencer par les trois cas de démo (≈ 30 à 170 jetons).
Dans la VM, ajouter `ESBUILD_MODULE=$HOME/work/vc/node_modules/esbuild/lib/main.js` (le `node_modules` de Windows ne porte que le binaire esbuild Windows) ; sous Windows, ne pas le poser.

## 7. Contrôles exécutés (VM, Node 22)
| Contrôle | Résultat |
|---|---|
| `banc-fiabilite.ts` sur main ca222b45 | 54 cas : 39 verts, 9 rouges, 6 non testables |
| `banc-fiabilite.ts` sur faisabilite-variantes-1 (`FIABILITE_RACINE`) | 42 verts, 9 rouges, 3 non testables ; avec `COPILOT_VARIANTES_PROGRAMME=actif` : FIA-A06, V01, U02 verts |
| `fiabilite.test.ts` | 5/5 |
| `lancer.mjs --a-blanc` sur `exemples/production-0207-12.json` | 5 réponses, 14 critères en échec, 0 question sans échec |
| `node --test evals/copilot/` (banc historique, non modifié) | 37/37 |
| Fichiers produits, tests existants, goldens | non modifiés (`git diff ca222b45 --stat` : 16 fichiers, uniquement `evals/copilot/fiabilite/**` et ce journal) |
Non fait : passage réel (interdit ici) ; relance sous Windows.

## 8. Récapitulatif pour Codex
```
BANC-FIABILITE-1 (branche banc-fiabilite-1, partie de main ca222b45) — Mimmoza, banc de fiabilité de Mimmo. Aucun code produit modifié.
Nouveau dossier evals/copilot/fiabilite/ :
- chaines.ts : rejoue HORS LIGNE les chaînes de production : faux fetch (fixtures/faux-reseau.ts, réponses Géorisques RÉELLES de
  _shared/georisques/fixtures/reel-risques4-20261204.ts et urbanisme/fixtures/reel-urba3 + corps SYNTHÉTIQUES marqués) →
  gestionnaire réel de risk-study-v1 (serve capturé par __outils__/capture-serve.mjs) / ppr-detail-v1 (Deno.serve capturé) →
  summarizeRisks, buildRiskStudyBlock, summarizePprDedicated de copilot-chat/index.ts.
- cas.ts : 54 cas (risques Paris 16e / Ascain / Lyon / Montreuil / panne, PPR « point testé », synthèse d'urbanisme, document
  exporté sans préambule, « non déclarés », consigne bancaire, formules de mensualité, libellés d'outils, trois programmes, pièges A7).
- criteres-fiabilite.ts (interdit avec consignes retirées, obligatoire, chiffre de l'outil, sansNomInterne, sansPreambule).
- banc-fiabilite.ts (rapport vert/rouge/non testable, resultats/*.json, --reel = estimation sans envoi), etat-reference.json (main),
  fiabilite.test.ts (5 tests, non-régression vert→rouge).
- questions-fiabilite.json : 20 questions du mode réel au format de evals/copilot/questions.json (lancer.mjs --questions), jamais lancées ;
  exemples/production-0207-12.json : fragments de production, tous détectés en échec à blanc.
Lancement (racine du dépôt) : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs
  --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
  (FIABILITE_RACINE=<autre arbre> pour une autre branche).
Résultats main : 39 verts, 9 rouges, 6 non testables. Défauts encore présents (non corrigés) :
 1. copilot-chat/index.ts l.10193 buildRiskStudyBlock : « Inondation : zone inondable » alors que ppri_au_point=false (contredit la consigne suivante).
 2. risk-study-v1 : Géorisques en panne → « global 100/100 » + « TRÈS FAIBLE » calculés sur 1 critère / 9 (score renormalisé sans seuil de couverture).
 3. risk-study-v1 generateInsights l.1175 : « TRÈS FAIBLE » malgré coverage partial (Paris 16e, argiles non disponibles).
 4. risk-study-v1 l.1246 : « Aucun risque majeur identifié » avec un PPRI sur la commune et des arrêtés inondation.
 5. _shared/urbanisme/risques.ts l.146 ficheRisques : « Parcelle DANS le périmètre de … » pour un test au POINT (même défaut que « formellement incluse »).
 6. _shared/conversation/formulations-bancaires.ts l.15 : « revenu … non déclaré » au masculin singulier non neutralisé (\b après « é » sans drapeau u).
 7. _shared/marche/blocEtudeMarche.ts l.26 statsCourtes : ni surface médiane ni bornes de surface relayées, consigne muette sur la tranche (extrapolation DVF possible).
 8. TOOLS de main sans comparer_trois_programmes (lot faisabilite-variantes-1 non fusionné ; interrupteur éteint) : le modèle compose les programmes.
 9. evals/copilot/criteres.ts l.457 nom_outil_visible : ne détecte ni « mission_carte » ni « synthese_urbanisme » (préfixes en dur).
Branche faisabilite-variantes-1 : V01-V03 verts ; FIA-A06 vert avec COPILOT_VARIANTES_PROGRAMME=actif.
Mode réel : 20 questions, 9 à 56 jetons chacune (180 à 1 120 au total), compte de test, --plafond-jetons obligatoire.
```
