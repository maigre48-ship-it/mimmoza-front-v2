# TEXTES-PERMIS-1 — corrections de texte du M19 et du récapitulatif (28/12/2026)

Base : `mep-63` (be35affb, = production). Branche `textes-permis-1`. Lot de TEXTE : aucun calcul ne change (mêmes
plafonds, même ligne dessinée dans la coupe, mêmes débits / remboursements). Pas d'interrupteur : corrections d'exactitude.

## Constat (mission 82270369 du 28/12, Ascain, 17 modules)

1. Notice PC4 du M19 : « Emprise au sol : 605 m² (24,3 % du terrain) ; maximum lu au PLU : 887 m² » et « Hauteur : R+1,
   environ 5,40 m à l’égout ; maximum lu au PLU : 6 m ». Or le PLU dit 40 % (art. UC 9 → 939 m²) et 7 m (art. UC 10).
   887 m² et 6 m sont les PLAFONDS CALCULÉS par l'enveloppe de M03 (`donnees.emprise_max_m2` / `hauteur_max_m` =
   `enveloppe.emprise_max_m2` / `hauteur_max_m`, plus petite des contraintes : reculs ; prospect (H − 3) avec 3 m de recul).
   Les valeurs LUES sont dans `donnees.chiffres` de M03 (interrupteur COPILOT_URBA_CHIFFRES, allumé en production) ; la
   règle limitante est écrite dans `donnees.limites` (« La hauteur est plafonnée à 6 m par « … » »).
2. Récapitulatif (« Couverture des sources ») : « une relance réussie dans les 7 jours n’est pas refacturée » écrit alors
   que COPILOT_RELANCE_COUVERTURE est éteint (migration non appliquée). Même défaut dans la consigne au modèle
   (`noteCouvertures` : « (gratuit) » sans date). L'avis de remboursement et la raison de ligne étaient déjà conditionnés.
3. M19 : « Recours à l’architecte OBLIGATOIRE … (art. R.431-2) » répété (encadré « À signaler » puis paragraphe).

## AVANT / APRÈS (textes)

### 1. Notice PC4 (chat et PDF, `piecesPermis.ts`)
AVANT
```
Emprise au sol : 605 m² (24,3 % du terrain) ; maximum lu au PLU : 887 m²
Hauteur : R+1, environ 5,40 m à l’égout (hauteur d’étage de référence) ; maximum lu au PLU : 6 m
```
APRÈS (Ascain, valeurs lues transmises)
```
Emprise au sol : 605 m² (24,3 % du terrain) ; règle lue au PLU : 40 % du terrain, soit 939 m² (Article UC 9, p. 28) ; plafond calculé par Mimmoza : 887 m² — reculs : 5 m sur la façade sur rue (…) ; 3 m sur les autres limites
Hauteur : R+1, environ 5,40 m à l’égout (hauteur d’étage de référence) ; règle lue au PLU : 7 m (à l’égout du toit ou à l’acrotère) (Article UC 10, p. 28) ; plafond calculé par Mimmoza : 6 m — prospect sur limites séparatives « (H - 3) » avec 3 m de recul (Article UC 7, p. 27)
```
(Article, page et libellé de la règle limitante : ceux de M03 ; exemple synthétique ci-dessus.)
- valeur lue absente : `; plafond calculé par Mimmoza : 887 m² (synthèse d’urbanisme, règles combinées) ; valeur calculée, ce n’est pas la règle écrite du PLU` — jamais « lu » ;
- plafond = règle lue : `; règle lue au PLU : 7 m (Article UC 10, p. 28) — c’est aussi le plafond retenu par Mimmoza` ;
- ni l'un ni l'autre : `; maximum du PLU non lu` (inchangé).

### Coupe PC3 (PDF, `pagesPermis.ts` + `complements.ts`) — même ligne pointillée (même hauteur), libellé seul
AVANT `hauteur maximale lue au PLU : 6,00 m`
APRÈS `hauteur maximale calculée par Mimmoza : 6,00 m (règle lue au PLU : 7,00 m)` ; « lue au PLU » gardé seulement si la ligne est la valeur lue.
PC3 « Préparé par Mimmoza » : `… hauteur à l’égout et hauteur maximale du PLU` → `… et hauteur maximale retenue`.

### 2. Récapitulatif (`couverture.ts`, `texteCouvertures`)
AVANT `Règle : un module livré avec moins de 50 % de ses critères mesurés parce qu’une source était injoignable est remboursé ; une relance réussie dans les 7 jours n’est pas refacturée.`
APRÈS (relances éteintes) `Règle : … est remboursé ; relancez le module plus tard.`
APRÈS (relances en vigueur : une date de relance est posée, ou une relance gratuite consommée — ce qui n'arrive qu'avec COPILOT_RELANCE_COUVERTURE actif) : texte d'avant.
Consigne au modèle (`noteCouvertures`) : AVANT `propose de relancer le module plus tard (gratuit)` → APRÈS `propose de relancer le module plus tard (ne promets pas de relance gratuite)` ; avec date : `(gratuit jusqu’au JJ/MM)` (inchangé).
Avis de remboursement / raison de ligne : déjà conditionnés à la date de relance, inchangés.

### 3. Architecte (chat et PDF)
AVANT (chat)
```
**À signaler**
- Recours à l’architecte OBLIGATOIRE : surface de plancher approchée 1 093 m², au-delà de 150 m² (code de l’urbanisme, art. R.431-2).

**Recours à l’architecte** — Recours à l’architecte OBLIGATOIRE : surface de plancher approchée 1 093 m², … Pour une personne morale … (loi n° 77-2 du 3 janvier 1977, art. 3 et 4).
```
APRÈS (chat)
```
**Recours à l’architecte** — **OBLIGATOIRE** : surface de plancher approchée 1 093 m², au-delà de 150 m² (code de l’urbanisme, art. R.431-2). Pour une personne morale (…), le recours à l’architecte est TOUJOURS obligatoire (loi n° 77-2 du 3 janvier 1977, art. 3 et 4).
```
PDF : l'alerte n'est plus dans « À signaler avant tout » ; le paragraphe « Recours à l’architecte » passe en style « alerte » (rouge, gras) quand il est obligatoire. `donnees.permis.alertes` (compte) baisse de 1 dans ce cas.

## Fichiers
- `supabase/functions/_shared/permis/piecesPermis.ts` : `urbanisme` accepte `regle_hauteur`, `regle_emprise`, `hauteur_limitante`, `emprise_limitante` (facultatifs) ; `maximaUrbanisme` ; alerte architecte retirée.
- `supabase/functions/_shared/permis/pagesPermis.ts` : `libelle_hauteur_max` facultatif (absent : libellé d'avant).
- `supabase/functions/mission-plans-v1/complements.ts` : `lireUrbanismePermis` (lecture sans confiance), `libelleHauteurCoupe`, architecte en « alerte ».
- `supabase/functions/copilot-chat/agent/mission-m10-m19.ts` : `urbanismePermisDeM03`, `limitanteDeM03` ; paragraphe architecte sans redite.
- `supabase/functions/_shared/mission-carte/couverture.ts` : `relancesDites`, `texteCouvertures(…, relance)`, `noteCouvertures`.
- Test nouveau : `supabase/functions/copilot-chat/agent/textes-permis-1.test.ts` (7 tests, entrées Ascain synthétiques).
- Test modifié (commit séparé « À VALIDER PAR ALBÉ ») : `_shared/permis/piecesPermis.test.ts` l. 32-33 :
  AVANT `/605 m².*maximum lu au PLU : 939 m²/`, `/R\+1.*maximum lu au PLU : 7 m/`
  APRÈS `/605 m².*plafond calculé par Mimmoza : 939 m²/`, `/R\+1.*plafond calculé par Mimmoza : 7 m/`
  (l'entrée ne transmet que les plafonds : ils ne sont plus dits « lus »). Aucun golden touché.

## Compatibilité de déploiement
Champs nouveaux facultatifs des deux côtés. mission-plans-v1 seul déployé : textes « plafond calculé » sans « lu » (exacts) ;
copilot-chat seul déployé : champs ignorés par l'ancien mission-plans-v1 (texte d'avant). Déployer les deux.

## Observation (non corrigée, hors périmètre)
La notice rapporte l'emprise du plan à la surface MESURÉE sur le contour (605 m² = 24,3 % de ≈ 2 490 m²) alors que la
règle lue est appliquée par M03 à SA surface de terrain (40 % → 939 m², soit ≈ 2 348 m²). Deux surfaces de terrain
différentes dans la même ligne : à trancher par Albé (lot de calcul, pas de texte).

## Contrôles
- Tests ciblés (textes-permis-1, piecesPermis, mission-m10-m19, complements, facture-source-1, pmr-articles-1) : 33 / 33.
- `npm test` : 2812 / 2796 / 0 (= base). `npx tsc -b` : 0 erreur.
- Copies : `mission-plans-v1 : copie 40 fichiers, 328142 octets` ; `copilot-chat : copie 335 fichiers, 3626733 octets`
  (commande allégée `--noms-courts --fusion-declarations --max 3900000` ; base 3 625 355, + 1 378 octets).
