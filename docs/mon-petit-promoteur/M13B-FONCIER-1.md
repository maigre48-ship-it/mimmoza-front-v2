# M13B-FONCIER-1 — M13b livré quand le prix d'acquisition est saisi et la charge foncière admissible est 0 €

Date : 18/12/2026 — agent M13B-FONCIER-1 — branche `m13b-foncier-1` (base `main` f7e0be04).

## Constat de production

Mission `9274d7fc-7e73-4faa-b519-da13558f2c28` (18/12, 14:58 UTC, Ascain, 12 logements, prix d'acquisition SAISI 100 000 € HT,
marge cible 10 %) : M13 livré au prix saisi (CA 2 978 480 €, coût 2 792 871 €, marge 185 609 €, 6,23 %) ; charge foncière
admissible 0 € (marge cible inatteignable). M13b « Trésorerie et TRI » remboursé : « Panne : entrées du bilan de M13 non
transmises… ».

## Cause

Dans `m13()` (`agent/mission-carte-reels.ts`), M13 ne gardait `entrees_tresorerie` que si `!inatteignable`
(`inatteignable = charge admissible 0 € avec motif`). Avec un prix SAISI, le bilan affiché et transmis (`bilan_programme`,
dossier banque) est pourtant le bilan AU PRIX SAISI, parfaitement exploitable : la condition ne regardait que le bilan à rebours.

Le test M13B-TRESORERIE-1 du cas ff752070 passait parce qu'il construisait les données de M13 à la main
(`entreesTresorerieDeM13(...)`), sans passer par le vrai exécutant M13 ni par cette garde.

Autre hypothèse (ordre / ouverture de la grille) **écartée** par la base de production (lecture seule,
`agent_mission_modules`) : même `job_id`, grille `2026-12-n` sur toutes les lignes, M13 (ordre 6) terminé à 14:59:12,
M13b (ordre 12) démarré à 14:59:25. M13 a donc bien tourné dans la même exécution, avant M13b, interrupteur lu de la même façon.

## Correction (1 ligne)

AVANT
```ts
        // M17-RESERVE-1 (COPILOT_MISSION_M13B_TRESORERIE ; éteint : clé absente) : entrées exactes du bilan transmis, pour M13b.
        ...(tresorerie && !inatteignable ? entreesTresorerieDeM13(entreesMx, pa && bPa ? pa.valeur_eur : x, !!(pa && bPa)) : {}),
```
APRÈS
```ts
        // M17-RESERVE-1 (COPILOT_MISSION_M13B_TRESORERIE ; éteint : clé absente) : entrées exactes du bilan transmis, pour M13b.
        // M13B-FONCIER-1 : prix saisi → bilan AU PRIX SAISI transmis même si la charge admissible est 0 (avant : rien, M13b en panne).
        ...(tresorerie && (pa && bPa ? true : !inatteignable) ? entreesTresorerieDeM13(entreesMx, pa && bPa ? pa.valeur_eur : x, !!(pa && bPa)) : {}),
```

M13b reste inchangé : il rejoue le bilan avec le foncier transmis (100 000 €) et exige À L'EURO le CA, le coût et le résultat
de `bilan_programme` (bilan au prix saisi) ; sinon panne. Sans prix saisi et charge admissible 0 € : aucune entrée transmise,
aucun `bilan_programme`, panne remboursée gardée (message inchangé).

## Tests

Nouveau fichier `supabase/functions/copilot-chat/agent/m13b-foncier-1.test.ts` (3 tests) — VRAI exécutant M13 sur les entrées
de production (programme souhaité 12 logements, 875,29 m² SDP, 744 m² SHAB, ECLN 4 804 €/m² TTC, barème 2 169,96 €/m² SDP,
marge cible 10 %, prix saisi 100 000 €) :
1. M13 : admissible 0, bilan transmis 2 978 480 / 2 792 871 / 185 609 (montants de production à l'euro), `entrees_tresorerie`
   au prix saisi ; M13b livré (besoin maximal 510 261 €, TRI opération 37,2 %). **Rouge sans la correction.**
2. Sans prix saisi, admissible 0 : ni entrées ni bilan transmis, M13b en panne (remboursé).
3. Interrupteur M13b éteint : M13 ne garde rien de plus.

Aucun test existant ni golden modifié.

- `npm test` : 2756 / 2740 / 0 (base inchangée).
- `npx tsc -b` : 0 erreur.
- Taille : `copilot-chat : sources 361 fichiers, 7901189 octets -> copie 334 fichiers, 3964829 octets (3.965 Mo ; plafond 4000000)` (+15 octets).

## Interrupteurs

Aucun nouveau. Correction sous `COPILOT_MISSION_M13B_TRESORERIE` (déjà allumé en production) ; éteint : sortie identique.

## Ce que verra Albé

Une mission « prix d'acquisition saisi » dont la marge cible est inatteignable livre désormais M13b (plan de trésorerie
sur le bilan au prix saisi) au lieu de le rembourser. Fonction à déployer : `copilot-chat` (verify_jwt inchangé).
