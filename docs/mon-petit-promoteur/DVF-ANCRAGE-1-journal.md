# DVF-ANCRAGE-1 — journal (09/12/2026)

Base : `mpp-integration-18` (4c572b59). Branche : `dvf-ancrage-1`.

## Constat (production, copilot-chat v367)

Question : « Quel est le prix au m² des appartements vendus ces dernières années autour du 10 rue de Paris à Montreuil (DVF) ? »

1. Le n° 10 est inconnu de la BAN : la carte « Adresse et parcelle détectée » localise la **voie** (Rue de Paris 93100 Montreuil,
   48.85615, 2.42547, « Voie localisée · numéro non confirmé ») et la carte des thèmes s'y centre. Mais l'étude DVF dit
   « Rayon centré sur le centre de la commune (aucune parcelle ni coordonnée transmise) » et le chat « les distances ont été
   mesurées depuis le centre de la commune de Montreuil ».
2. « médiane 5 893 €/m² sur 311 ventes » en tête, « Transactions analysées 314 » dans le tableau de l'étude.

## Cause

### 1. Le point de la voie n'arrive jamais à dvf-comparables-v1

- `copilot-chat/index.ts` l. 6743-6749 (base) : `get_parcelle_depuis_adresse`, numéro inconnu → `status: 'partial'`,
  `data.adresse.{lat,lon}` = point de la voie, `parcelle: null`, aucune coordonnée « à utiliser ensuite ».
- `agent/parcelle-reference.ts` (CHAT-FIABILITE-2) ne retient qu'une parcelle **sûre** ; une adresse non confirmée annule tout
  (`tourNonConfirme`) — le point de voie est oublié.
- Le schéma de `get_dvf_comparables` (index.ts l. 3524-3537) n'a ni `lat` ni `lng` : le modèle ne peut pas le transmettre.
- `toolDvfComparables` (index.ts l. 6069-6083 base) : `pointVerifie` = null (ni parcelle ni parcelle ouverte), `ref.lat` = null
  → corps envoyé sans `lat/lon`.
- `dvf-comparables-v1/handler.ts` l. 383-390 : sans coordonnées, `geocodeCommuneCenter` → `pointSource = "commune"` → l. 334
  `centreOrigine: "centre_commune"` → `_shared/marche/etudeMarche.ts` l. 758 « Rayon centré sur le centre de la commune (aucune
  parcelle ni coordonnée transmise) » et `blocEtudeMarche.ts` `distancesMesureesDepuis` « depuis le centre de la commune ».

### 2. 311 contre 314 : deux effectifs différents sous des libellés qui se ressemblent

- `etudeMarche.ts` l. 786 : `transactions: selection.length` = **toutes** les ventes retenues (ancien + neuf, tous types restant
  après le filtre). Avec le filtre « appartements » : 311 appartements dans l'ancien + **3 appartements en VEFA** = 314.
- La médiane (et `stats.transactions_count`, handler.ts l. 351) porte sur l'**ancien du type de référence** : 311.
- `blocEtudeMarche.ts` l. 200-209 (base) : `resume` « … sur 311 ventes », `transactions: Math.round(n)` = 314, affiché par
  `src/spaces/copilot/rendu/composants/EtudeMarche.tsx` l. 79 sous « Transactions analysées » (libellé inexact).
  L'export Word/PDF disait déjà juste (« Ventes retenues (neuf et ancien) », etudeMarcheDocument.ts l. 80).

## Correction (copilot-chat + site ; dvf-comparables-v1 NON modifiée)

- `agent/parcelle-reference.ts` : `pointNonConfirmeDepuisSortie` / `pointNonConfirmeDuTour` — le point BAN d'une adresse non
  confirmée **de ce tour** est mémorisé (voie : numéro inconnu ou voie sans numéro ; adresse sans parcelle au point). Jamais
  une parcelle. Effacé par une adresse sûre suivante.
- `agent/ancrage-dvf.ts` (nouveau, pur) : ordre point vérifié > coordonnées du contexte > point non confirmé du tour (même
  commune seulement) > centre de la commune. `annoterEtudeAncrage` : si la fonction a bien pris le point
  (`centreOrigine: 'point'`), l'étude passe à `centreOrigine: 'voie'` (ou `adresse_sans_parcelle`), porte
  `perimetre.ancrage.phrase` et l'avertissement EN TÊTE : « Rayon centré sur le milieu de la voie « Rue de Paris 93100
  Montreuil » — numéro 10 non confirmé par la Base Adresse Nationale, pas de parcelle : les distances sont mesurées depuis ce
  point de la rue, pas depuis le bien. »
- `index.ts` `toolDvfComparables` : transmet ce point (`lat: pv?.lat ?? ref.lat ?? ancrage.lat`), `point_origine` =
  `voie_localisee` / `adresse_sans_parcelle` / … ; export de test `toolDvfComparables`.
- `_shared/marche/blocEtudeMarche.ts` : `distancesMesureesDepuis` dit la voie / l'adresse sans parcelle ; `compositionVentes`
  et résumé « … sur 311 ventes (DVF, …). Ventes retenues au total : 314 = 311 appartements dans l’ancien + 3 appartements dans
  le neuf (VEFA). » ; consigne au modèle : ne jamais présenter le total pour l'effectif d'une médiane.
- Site : `adaptateurs/marche.ts` `libelleVentesRetenues` (« Ventes retenues — ancien + neuf (VEFA), appartements ») et
  `EtudeMarche.tsx` (prix « … — ancien, appartements (311 ventes) », total sous son libellé exact).
- Le centre de la commune reste le dernier recours, dit comme tel (avertissement du moteur inchangé).

## Tests

Nouveaux (rouges sur la base : exports absents ; verts après) :
- `supabase/functions/copilot-chat/dvf-ancrage-1.test.ts` (7 tests, dont le cas de production rejoué de bout en bout dans
  `toolDvfComparables` avec fetch simulé : corps DVF = point de la voie, aucune parcelle, étude et composant qui le disent ;
  centre de commune sans adresse ; voie d'une autre commune ignorée ; 311/314).
- `src/spaces/copilot/rendu/dvfAncrage1.test.ts` (2 tests).

Aucun test existant modifié, aucun golden régénéré.

Vérifications :
- goldens (registre-golden, urbanisme-golden, mission-carte-golden, registre-integration, faisabilite-variantes-allume) : 53/53 ;
- banc de fiabilité : 67 cas — 63 vert(s), 1 rouge(s) (FIA-A06), 3 non testable(s) ; 0 régression(s) ;
- tsc du chat : aucune sortie ;
- taille : 3 307 431 o (intégration 18 : 3 302 762 o ; marge 4 000 000) ;
- serveur complet (264 fichiers) : 16 échecs, tous d'environnement (SQL/PGlite, PDF, interior-architect), identiques à la base ;
- front touché (rendu, export étude, carte des thèmes, dossier banque, nouveaux) : 43/43.

## À redéployer

- **copilot-chat** (Edge Function).
- **Site** (front : `EtudeMarche.tsx`, `adaptateurs/marche.ts`, et `blocEtudeMarche.ts` importé par le front).
- dvf-comparables-v1 : **rien** (non modifiée). Aucune migration.

## Essai réel après déploiement

Reposer : « Quel est le prix au m² des appartements vendus ces dernières années autour du 10 rue de Paris à Montreuil (DVF) ? »
Attendu : étude centrée sur 48.8561, 2.4255 (carte des ventes centrée sur la rue), avertissement « Rayon centré sur le milieu
de la voie « Rue de Paris 93100 Montreuil » — numéro 10 non confirmé… », aucun « centre de la commune » ; le chat ne parle
pas de « proche de votre adresse » ; le prix dit « (N ventes) » et le total « Ventes retenues — ancien + neuf (VEFA),
appartements » avec, dans le résumé, « Ventes retenues au total : T = N … dans l’ancien + V … dans le neuf (VEFA) ».
Contre-essai : « prix DVF des appartements à Montreuil » (sans adresse) → centre de la commune, dit comme tel.
