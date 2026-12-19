# ORDRE-M12-M13-1 — M12a passe avant M13 quand il est coché, et M13 prend son total

Branche `ordre-m12-m13-1` (depuis `mep-59`, 61cd179f). Aucun push, aucun déploiement, aucune écriture en base.
Interrupteur **COPILOT_MISSION_M13_DEPUIS_M12A** (nouveau, ÉTEINT par défaut ; seule la valeur `actif` allume, lu aussi dans
`COPILOT_INTERRUPTEURS`).

## 1. Constat (production, lecture seule)

Mission `9274d7fc` (18/12/2026 14:58 UTC, Ascain, AI 1 + AI 2, 12 logements, 875 m² de SDP, foncier saisi 100 000 € HT,
marge cible 10 %), table `agent_mission_modules` :

| ordre | module | niveau | depend_de |
|---|---|---|---|
| 5 | M07 | 3 | M03, M06 |
| **6** | **M13** Bilan promoteur | 3 | M06 |
| 8-9 | M08, M09 | 4 | M07 |
| **10** | **M12a** Chiffrage par corps d'état | 4 | M07 |
| 11 | M12b DPGF | 4 | M07 |
| 12-13 | M13b, M17 | 4 | M13 (…) |

M13 a donc pris le barème (2 169,96 €/m² SDP, « collectif R+2 ») alors que M12a était acheté dans la même mission.

## 2. Cause

- L'ordre d'exécution est l'`ordre` des lignes du devis (`executerLignes` trie par `ordre`), lui-même = tri par **niveau
  topologique** puis rang du catalogue (`calculerDevisMission`, étape 5, `_shared/billing/mission.ts`).
- Le niveau ne compte que les amonts « requis » (`amontsRequis`) : dépendances **obligatoires**, et substituables
  seulement si l'option `amontComplet` les désigne. **Aucun appelant ne passe `amontComplet`** : la dépendance
  substituable `M13 → M12a (ratio)` n'a jamais compté. M13 (M06 + 1 = niveau 3) passait donc avant M12a (M07 + 1 = 4).
- M13 sait déjà lire un M12a livré (CHIFFRAGE-1, cas a, interrupteur `COPILOT_MISSION_M13_CHIFFRAGE`), mais seulement
  si M12a est livré AVANT lui — ce qui n'arrivait jamais.

## 3. Correction (interrupteur allumé ; éteint = code d'avant, à l'identique)

1. **Devis** (`calculerDevisMission`, option `ordreSubstituables`) : une dépendance substituable PRÉSENTE dans le devis
   (cochée) compte pour le niveau et l'ordre. Elle n'entre PAS dans `depend_de` : pas de cascade de remboursement, pas de
   refus « amont non livré » côté base (`mission_module_demarrer` lit `depend_de`). Prix, packs, total, empreinte :
   inchangés (testé). Production : `M12a` (4) → `M13` (5) → `M13b`, `M17` (6) ; `M12b` reste au niveau 4 (il ne sert
   pas à M13).
2. **Exécution** (`executerLignes`) : une dépendance d'ordre « en attente » (question à l'utilisateur) ou « à suivre »
   (travail long au service moteur, mission de fond) retient aussi M13 ; une dépendance d'ordre réglée sans livraison
   (panne) est transmise au module (`substituablesNonLivres` du contexte, absent sinon).
3. **M13** lit **M12a seul** (`coutDepuisChiffrage` sans M12b) : total HT = Σ lots (contrôle à 1 €), lots passés au moteur
   unique de bilan (`travauxParLot`), source « chiffrage par corps d'état de la mission (M12a : …) », écart mesuré contre
   le **barème** que M13 aurait pris (même préalable), plus contre le ratio par défaut du moteur.
4. **Repli** : M12a en panne (ou livré inutilisable) → barème comme avant, et un avertissement le dit :
   « Coût des travaux : le chiffrage par corps d'état (M12a) commandé dans cette mission est non livré (raison) — le bilan
   retombe sur le barème Mimmoza (ratio €/m² de SDP). » + donnée `cout_travaux_repli`.
5. **M13b / M17** : rien à changer. M13 range dans `entrees_tresorerie` les MÊMES entrées que son bilan (`entreesMx`,
   lots compris) ; M13b rejoue le bilan à l'euro (contrôle CA / coût / résultat) ; M17 lit le bloc de M13. Testé.

### Double compte (périmètre « travaux seuls »)

- M12a (maquette proposée comme service moteur) = **travaux par lot, hors aléas, sans honoraires** : les honoraires (MOE
  10 %, BET 3 %, DO 2 %) restent calculés par le bilan en % de la base — comptés une fois.
- **VRD (lot 01) et aménagements extérieurs (lot 18)** : quand le chiffrage les porte, le moteur unique **neutralise** les
  pourcentages par défaut (6 % et 3 %) (`moteur.ts`, `neutre(...)`) ; s'ils manquent au chiffrage, les % restent. Dit
  dans le texte de M13 (`noteVrdExterieursDpgf`).
- **Aléas** : non compris dans le total de M12a ; pris au taux de M12a (`aleas_ht / total`) s'il le donne, sinon défaut [H].
- Le barème n'est **jamais** ajouté ni moyenné : une seule source de coût (le bloc ne cite plus le barème comme coût retenu).

## 4. AVANT / APRÈS du bilan — cas Ascain de production rejoué

Entrées de production (M13B-FONCIER-1) : 875,29 m² SDP, 744 m² SHAB, 12 logements, prix ECLN 4 804 €/m² TTC, foncier
saisi 100 000 € HT, marge cible 10 %, barème 2 169,96 €/m² SDP. M12a **SYNTHÉTIQUE** (12 lots, 2 000 000 € HT hors
aléas = 2 285 €/m² SDP, dont 145 000 € de VRD + extérieurs ; aléas 60 000 € = 3 %).

| | AVANT (production, ordre 6 / 10) | APRÈS (M12a avant M13) |
|---|---|---|
| Base travaux | ratio 1 899 344 € (875,29 × 2 169,96) | Σ 12 lots 2 000 000 € |
| VRD / extérieurs | +113 961 € (6 %) +56 980 € (3 %) | 0 € (neutralisés : lots 01 et 18) |
| Aléas | 56 980 € (3 % [H]) | 60 000 € (taux de M12a) |
| **Coût des travaux** | **2 127 265 €** | **2 060 000 €** |
| CA HT | 2 978 480 € | 2 978 480 € |
| Coût total (foncier 100 000 € compris) | 2 792 871 € | 2 740 233 € |
| **Marge** | **185 609 € (6,23 %)** | **238 247 € (8 %)** |
| Charge foncière admissible (marge 10 %) | 0 € (inatteignable) | 43 145 € |
| Besoin de trésorerie max (M13b) | 510 261 € | 504 427 € |
| M17 « Bilan au prix saisi » | coût 2 792 871 €, marge 185 609 € | coût 2 740 233 €, marge 238 247 € |

Texte ajouté à M13 (APRÈS) : « Coût des travaux : chiffrage par corps d'état (M12a) 2 000 000 € HT hors aléas, soit
2 285 €/m² SDP, à la place du ratio de 2 170 €/m² SDP (1 899 344 €) : écart +100 656 € (+5,3 %). » ; « Charge foncière
admissible au ratio : 0 € ; avec le chiffrage : 43 145 € (+43 145 €). » ; tableau « Coût des travaux : source et écart ».

M12a en panne : bilan AVANT à l'euro (2 792 871 / 185 609) + la phrase de repli.

## 5. Interrupteur — pourquoi il en faut un

Le changement modifie un résultat existant (ordre des lignes du devis enregistré en base, bilan de M13 quand M12a est
coché) : il est derrière **COPILOT_MISSION_M13_DEPUIS_M12A**, éteint. Éteint : `ordreSubstituables` absent → devis,
exécution et M13 identiques à l'octet (aucun test existant modifié, aucun golden touché). Sans M12a dans la mission, même
allumé : devis et bilan identiques (testé). Il est **indépendant** de `COPILOT_MISSION_M13_CHIFFRAGE` (CHIFFRAGE-1) :
allumé seul, M13 lit M12a ; le « bilan recalculé à la livraison de M12a » (cas b) ne se déclenche plus puisque M13 n'est
plus livré avant M12a.

Missions déjà réservées avant l'allumage : leur ordre est relu en base (inchangé) ; elles se terminent comme avant.

## 6. Tests

- Nouveau : `supabase/functions/copilot-chat/agent/ordre-m12-m13-1.test.ts` (8 tests) : interrupteur ; devis éteint =
  ordre de production, allumé = M12a → M13 → M13b/M17, rien d'autre ne change ; devis sans M12a identique ; AVANT/APRÈS
  Ascain avec M13 / M13b / M17 réels ; panne de M12a → barème dit ; M12a inutilisable → barème dit ; sans M12a :
  M13 / M13b / M17 identiques allumé ou éteint ; M12a en attente → M13 attend.
- Ciblés (billing, mission-carte, mission-file, M13 / M13b / M17, chiffrage, mission-carte*, fond…) : 451 tests, 0 échec.
- `npm test` : 2770 / 2754 / 0 (= base) ; `npx tsc -b` : 0 erreur. Pas de `vite build` (aucun fichier de src/ modifié ; les modules partagés lus par le site ne gagnent que des options facultatives, vérifiées par tsc).
- Taille : `copilot-chat : sources 361 fichiers, 7908746 octets -> copie 334 fichiers, 3967757 octets` (+2 928 octets).

## 7. Ce que verra Albé (interrupteur allumé)

- Au devis : même total ; la liste des modules montre M12a avant le bilan.
- Dans la mission : « Chiffrage par corps d'état » livré, puis « Bilan promoteur » qui le reprend (source, écart avec le
  barème, VRD sans double compte), puis trésorerie et dossier banque sur ce bilan.
- Si M12a tombe en panne : bilan au barème comme aujourd'hui, avec une phrase qui le dit ; M12a remboursé.

## 8. Décisions pour Albé

1. Allumer `COPILOT_MISSION_M13_DEPUIS_M12A` (ajouter le nom à `COPILOT_INTERRUPTEURS`) après déploiement de copilot-chat.
2. M12a en panne mais M12b (même DPGF) livré : M13 reste au **barème** (choix strict : M12b n'est pas une dépendance
   de M13 au catalogue). Le prendre en secours serait un petit lot si souhaité.
3. Le chiffrage tiré de la maquette proposée est une estimation au barème (±20 %) : il remplace le barème au m² ; la
   mention « estimation à valider par un économiste » reste. Libellé de colonne existant « Ratio (défaut du bilan) »
   dans le tableau d'écart : il désigne désormais le barème écarté (texte CHIFFRAGE-1 non modifié).
4. Constat annexe (non traité ici, déjà corrigé dans mep-59 par M13B-FONCIER-1) : le 18/12, M13b a été remboursé
   (« entrées du bilan de M13 non transmises ») car la charge admissible était 0 €.
