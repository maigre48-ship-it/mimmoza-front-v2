# URBA-RNU-1 — Synthèse des règles nationales pour les communes au RNU et en carte communale

- Branche : `urba-rnu-1`, partie de `parcours-integration-2` (083e4b4f). Commit de code : `a9cd265e`. Ce journal est dans un commit séparé.
- Agent : URBA-RNU-1. Travail du 09/12/2026 (sources lues), interrompu par un redémarrage du serveur, puis repris et terminé le 10/12/2026.
- Aucun push, aucun déploiement, aucune base de données, aucun appel à l'API Anthropic ni au chat de production.
- Fichiers interdits non touchés : `_shared/mission-carte/`, la partie mission de `copilot-chat`, `_shared/urbanisme/chiffres.ts` et la classification des servitudes.

## 1. Ce que montrait le banc

Le banc PARCOURS-BANC-4 (rupture n° 3) montrait qu'aucune voie n'existait pour une commune au RNU ou en carte communale. La synthèse disait seulement « Mimmo ne se prononce pas », puis M06 tombait en panne.

Les deux fixtures réelles utilisées ici :

- **Ladapeyre 23102000AW0034** : commune au RNU. Le GPU renvoie `is_rnu = true` et aucun document. La couche `secteur-cc` au point est vide (0 objet). Surface : 4 850 m².
- **Riguepeu 323430000D0002** : carte communale `32343_CC_20161219`, en vigueur. Surface : 5 208 m².

**Constat nouveau (donnée réelle déjà collectée le 02/12, mais jamais lue par la synthèse)** : à Riguepeu, la couche `secteur-cc` du GPU renvoie au point un seul secteur.

- Libellé : **« ZN »**. TYPESECT : **« 03 »**, soit « Secteur non ouvert à la construction, sauf exceptions prévues par la loi » selon le standard CNIG.
- Les 23 sommets du contour cadastral sont dans ce secteur. Ce test porte sur les sommets ; il ne prouve pas que les arêtes y sont aussi.
- En clair, le terrain de Riguepeu est très probablement **non constructible** pour une construction neuve, sauf exceptions. Ce point reste à vérifier en mairie, sur le plan de la carte communale.

## 2. Sources lues (le 09/12/2026)

Le 09/12/2026, Légifrance refusait la lecture directe : le proxy et le site répondaient par des erreurs. Les articles ont donc été lus de deux façons :

- dans les copies conservées par l'outil de lecture web (la date de chaque copie est indiquée) ;
- dans des sources officielles qui les citent.

| Texte | Source et URL | Version, date de la copie |
|---|---|---|
| L111-3 | Légifrance https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000031210179/2023-03-12 | en vigueur depuis le 01/01/2016 (ord. 2015-1174) ; copie du 10/11/2026 |
| L111-4 (1°, 2°, 2° bis, 3°, 4°) | Légifrance https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000047303702/2023-03-12 | en vigueur depuis le 12/03/2023 (loi 2023-175, art. 78) ; copie du 28/11/2026 |
| L111-5 (CDPENAF) | Légifrance https://www.legifrance.gouv.fr/codes/id/LEGIARTI000047303696/2023-03-12 | en vigueur depuis le 12/03/2023 ; copie du 27/11/2026 |
| R111-17 | Légifrance https://www.legifrance.gouv.fr/codes/id/LEGIARTI000031721286/2020-04-06/ | en vigueur depuis le 01/01/2016 (décret 2015-1783) ; copie du 03/12/2026 |
| R111-1, R111-16, R111-17 (texte cité) | Assemblée nationale, question écrite n° 6653, réponse au JO du 31/10/2023 https://questions.assemblee-nationale.fr/dyn/16/questions/QANR5L16QE6653.pdf | copie du 30/11/2026 |
| R111-27 (extrait) | Conseil d'État, 13/03/2020, n° 427408 https://www.conseil-etat.fr/fr/arianeweb/CE/analyse/2020-03-13/427408 | copie du 08/12/2026 |
| TYPESECT (carte communale) | CNIG, standard CC v2024 rév. 2025-11 https://cnig.gouv.fr/IMG/pdf/252212_standard_cnig_cc_v2024_rev2025-11.pdf | v2025-11 |
| Carte communale (secteurs, exceptions) | https://www.collectivites-locales.gouv.fr/competences/les-cartes-communales | ancienne numérotation L124-1 à L124-4 |
| « Parties urbanisées » (doctrine, NON officielle) | 120e Congrès des notaires 2024 https://www.rapport-congresdesnotaires.fr/2024-rapport-du-120e-congres/lapplication-de-la-regle-de-la-constructibilite-limitee | — |
| R111-2 (objet, doctrine, NON officielle) | https://www.rapport-congresdesnotaires.fr/2024-rapport-du-120e-congres/appreciation-par-le-juge-des-atteintes-prohibees-par-larticle-r-111-2-du-code-de-lurbanisme | mise à jour du 31/01/2024 |

**Correction par rapport à la demande** : la limite séparative est réglée par **R111-17**, pas par R111-16.

- **R111-17** : distance à la limite au moins égale à la moitié de la différence d'altitude, jamais moins de **3 m**, sauf si le bâtiment est construit en limite.
- **R111-16** : implantation par rapport à la voie. La distance à l'alignement opposé doit être au moins égale à la différence d'altitude. Aucune valeur fixe.

**Non relu** : le texte des articles R111-3 à R111-15 et R111-18 à R111-26. Leur objet n'est **pas** affiché, pour ne rien inventer. Le module donne pour chacun « texte non relu » et un lien Légifrance (l'article lui-même quand son identifiant est connu, sinon la section RNU).

## 3. Changements (AVANT / APRÈS)

### 3.1 `supabase/functions/_shared/urbanisme/rnu.ts` (NOUVEAU, module pur)

AVANT : aucun fichier.

APRÈS :

- `INTERRUPTEUR_URBA_RNU = 'COPILOT_URBA_RNU'` et `urbaRnuActif(lire)`, qui vaut vrai seulement si la variable vaut exactement « actif ».
- `SOURCES_RNU` : les sources du tableau ci-dessus, avec URL, version, date de lecture, date de copie et le drapeau `officielle`.
- `CONSTRUCTIBILITE_LIMITEE` : L111-3, L111-4 1° à 4° (dont 2° bis), L111-5.
- `REGLES_R111` : R111-1 à R111-27.
  - R111-16 a le statut `formule_nationale`.
  - R111-17 a le statut `chiffre_national` (3 m).
  - Tous les autres ont le statut `non_chiffre_a_verifier_en_mairie`.
- `lireSecteurCarteCommunale(secteurs, interrogation)` : lit le TYPESECT et rend l'un de ces statuts :
  - 01 : ouvert à la construction ;
  - 02 : réservé aux activités ;
  - 03 : non ouvert à la construction ;
  - 99 : hors carte communale ;
  - plusieurs secteurs, type inconnu, aucun secteur renvoyé, ou non lu.
- `syntheseRnu(entree)` rend `null` hors RNU et hors carte communale. Sinon elle rend :
  - la constructibilité ;
  - les règles R111 ;
  - `hauteur` et `emprise` avec `chiffree: false` et la mention « non chiffré, à vérifier en mairie », avec leurs articles ;
  - `a_verifier_en_mairie`, où chaque point porte son article ;
  - les sources, les limites et une mention.
- `documentRnuMarkdown(s)` : section Markdown exportable.

Le module ne contient jamais « conforme », « purgé » ni « norme bancaire ». Un test le vérifie.

### 3.2 `supabase/functions/_shared/urbanisme/synthese.ts` (13 lignes ajoutées, aucune retirée)

AVANT :
```ts
import { chiffresUrbanisme, type ChiffresUrbanisme } from './chiffres.ts';
```
APRÈS :
```ts
import { chiffresUrbanisme, type ChiffresUrbanisme } from './chiffres.ts';
import { documentRnuMarkdown, syntheseRnu, type SecteurCarteCommunale, type SyntheseRnu } from './rnu.ts';
```

AVANT (fin de `SyntheseUrbanisme`) :
```ts
  chiffres?: ChiffresUrbanisme;
}
```
APRÈS :
```ts
  chiffres?: ChiffresUrbanisme;
  /** URBA-RNU-1 — … présent SEULEMENT si l'entrée porte urbaRnu = true … */
  rnu?: SyntheseRnu;
}
```

AVANT (fin de `EntreeSynthese`) :
```ts
  urbaChiffres?: boolean;
}
```
APRÈS :
```ts
  urbaChiffres?: boolean;
  /** URBA-RNU-1 — interrupteur COPILOT_URBA_RNU (ÉTEINT par défaut) … */
  urbaRnu?: boolean;
}
```

AVANT (fin de `construireSynthese`) :
```ts
    reglement_non_lu: …,
  });
  return synthese;
}
```
APRÈS :
```ts
    reglement_non_lu: …,
  });
  // URBA-RNU-1 (interrupteur COPILOT_URBA_RNU, éteint par défaut) : règles nationales ; secteur de carte communale lu au point si fourni.
  if (e.urbaRnu === true && (regime === 'rnu' || regime === 'carte_communale')) {
    const secteurs = Array.isArray(zd.secteurs_cc) ? (zd.secteurs_cc as SecteurCarteCommunale[]) : null;
    const rnu = syntheseRnu({ regime, idu: e.point.idu, commune: txt(commune.nom), date_consultation: e.dateConsultation, secteurs_cc: secteurs, interrogation_secteur: secteurs ? 'point' : null });
    if (rnu) synthese.rnu = rnu;
  }
  return synthese;
}
```

AVANT (`documentMarkdown`) :
```ts
  l.push('', '## 6. Points non résolus (à vérifier par un professionnel)', '');
```
APRÈS :
```ts
  if (s.rnu) l.push('', documentRnuMarkdown(s.rnu).trimEnd());   // URBA-RNU-1 : seulement si l'interrupteur l'a jointe
  l.push('', '## 6. Points non résolus (à vérifier par un professionnel)', '');
```

### 3.3 `supabase/functions/plu-reglement-v1/index.ts` (action `synthese`)

AVANT :
```ts
  const { urbaChiffres: _ignore, ...sansInterrupteur } = entree;
  entree = Deno.env.get('COPILOT_URBA_CHIFFRES') === 'actif' ? { ...sansInterrupteur, urbaChiffres: true } : sansInterrupteur;
```
APRÈS :
```ts
  const { urbaChiffres: _ignore, urbaRnu: _ignoreRnu, ...sansInterrupteur } = entree;
  entree = Deno.env.get('COPILOT_URBA_CHIFFRES') === 'actif' ? { ...sansInterrupteur, urbaChiffres: true } : sansInterrupteur;
  // URBA-RNU-1 : interrupteur COPILOT_URBA_RNU (ÉTEINT par défaut) lu ICI, jamais dans le corps reçu.
  if (Deno.env.get('COPILOT_URBA_RNU') === 'actif') entree = { ...entree, urbaRnu: true };
```

Interrupteur éteint, la synthèse renvoyée est identique à celle d'avant. Le test 2 le prouve sur la même fonction pure. Un `urbaRnu` envoyé dans le corps de la requête est ignoré.

### 3.4 Fixtures `supabase/functions/_shared/urbanisme/fixtures/urba-rnu-1/` (NOUVEAU)

- `ladapeyre-23102000AW0034.json` et `riguepeu-323430000D0002.json` : copiés tels quels de `parcours-banc-4` avec `git show`. Ce sont les synthèses réelles rejouées.
- `secteurs-cc-reel-20261202.json` : propriétés seules (géométries retirées) des réponses brutes `gpu-secteur-cc` de la collecte réelle du 02/12/2026, prises dans `C:\Users\maigr\Dev\_urba-reel`. Le fichier contient l'URL, la date, le statut HTTP, le SHA-256 du manifeste et le contrôle des 23 sommets du contour.

## 4. Tests

Tous les tests ont tourné sur la VM, sous Node 22.23.5.

| Contrôle | Avant (083e4b4f) | Après (a9cd265e) |
|---|---|---|
| `_shared/urbanisme/*.test.ts` | 81 / 81 | **89 / 89** (81 existants inchangés + 8 nouveaux) |
| Banc `tests/parcours` (`banc.test.ts` + `banc-elargi.test.ts`, `BANC_BRANCHE=parcours-integration-2`) | 17 / 17 | **17 / 17** |
| Banc, jeu de référence (production / interrupteurs allumés) | 46 / 54 | **46 / 54** (Ascain AI0002 61, Ascain AP0350 61, Bayonne 34, Lyon 51) |
| Banc, jeu élargi | 26 / 26 | **26 / 26** (Ladapeyre 23, Riguepeu 23, les quatre autres 26) |
| Banc avec `COPILOT_URBA_RNU=actif` | — | 46 / 54 et 26 / 26 : la mission n'appelle pas encore le module |
| tsc ciblé (strict ; `rnu.ts`, `rnu.test.ts`, `synthese.ts`, `plu-reglement-v1/index.ts`) | — | 0 erreur dans les fichiers touchés. 3 erreurs existaient déjà dans `_shared/documents/extractionPdf.ts`, fichier non touché que plu-reglement-v1 importe (types pdf.js). |

Aucune assertion existante n'a été modifiée. Aucun golden n'a été créé.

Les 8 nouveaux tests (`rnu.test.ts`) :

1. Interrupteur : il est vrai seulement pour « actif ».
2. **Interrupteur éteint, résultat identique** sur Ladapeyre, sur Riguepeu (sans secteur puis avec secteur) et sur Ascain. Le test compare l'objet entier avec `deepEqual`, puis le Markdown. Interrupteur allumé, seul le champ `rnu` s'ajoute.
3. Ladapeyre (fixture réelle du banc) :
   - L111-3, puis L111-4 de 1° à 4°, puis L111-5 ;
   - seul R111-17 porte une valeur (3 m) ; ni hauteur ni emprise ;
   - R111-2 à R111-27 sont tous présents ;
   - chaque article non chiffré figure dans « à vérifier en mairie » ;
   - aucun objet n'est inventé pour un texte non relu ;
   - aucun des mots interdits n'apparaît.
4. Riguepeu (fixture réelle) : secteur ZN, TYPESECT 03, interrogé au point, contour 23 / 23 ; L111-3 n'est pas appliqué ; les règles du RNU suivent.
5. Ladapeyre : la couche secteur-cc réelle est vide, et elle est ignorée au RNU.
6. Chaîne complète, interrupteur allumé : rejeu, `construireSynthese`, champ `rnu`, section Markdown placée avant la section 6. Sans secteur, le statut vaut « aucun secteur renvoyé ». Pour un PLU, aucun champ `rnu` n'est ajouté.
7. Lecture du secteur : les cas non lu, 01, 02, 99, mélange, type inconnu, et interrogation au point ou sur la parcelle.
8. Chaque article renvoie à une source connue et datée.

## 5. Limites

- Légifrance n'a pas été lu en direct. Les copies datent du 10/11 au 08/12/2026, et une modification publiée après ces dates n'est pas vue. Avant toute mise en production, il faut relire les articles sur Légifrance.
- Le texte de R111-3 à R111-15 et de R111-18 à R111-26 n'a pas été relu. Leur objet est donc vide. L'objet de R111-2 vient de la doctrine notariale (source non officielle) et il est signalé comme tel.
- L'article recodifié des exceptions en secteur non constructible de carte communale n'a pas été relu sur Légifrance. La page du ministère utilisée cite l'ancienne numérotation L124-x.
- Le secteur de carte communale est lu **au point**, et seulement dans le rejeu. En production, `gpu-parcelle-v1` n'interroge pas la couche `secteur-cc` : allumé en production, Riguepeu afficherait « secteur … non lu, à vérifier en mairie ». Le contrôle des 23 sommets a été fait hors module.
- La « partie urbanisée » d'une commune au RNU n'est jamais déduite : elle reste « à vérifier en mairie ».
- Aucun calcul de hauteur ni d'emprise. Même là où la largeur de voie est connue (voirie de Ladapeyre : 6,4 m et 11,9 m), aucune hauteur n'est calculée par R111-16 : les altitudes ne sont pas connues.
- Les scores du banc ne bougent pas : rien ne branche encore le module dans la mission (M06 reste en panne sur ces deux cas).

## 6. Comment brancher le module dans la mission plus tard (non fait ici)

1. **Lire le secteur en production.** Dans `gpu-parcelle-v1`, ajouter l'appel `apicarto.ign.fr/api/gpu/secteur-cc?geom=<point>`, puis l'interroger sur la géométrie de la parcelle. Renvoyer `secteurs_cc` dans `data`, avec la même forme que `zonageDepuisBrut` du rejeu, et passer `interrogation_secteur: 'parcelle'` quand c'est le cas.
2. **Allumer l'interrupteur pour la synthèse.** Le chat et l'exécutant long appellent `plu-reglement-v1` (action `synthese`). Avec `COPILOT_URBA_RNU=actif` dans les secrets de la fonction, `synthese.rnu` est rempli.
3. **Brancher la mission** (agent MISSION, fichiers interdits ici : `_shared/mission-carte/`, `copilot-chat/agent/mission-carte-reels.ts`). Au module M03/M06, quand `synthese.regime` vaut `rnu` ou `carte_communale` et que `synthese.rnu` existe :
   - **ne pas tomber en panne** ;
   - si `constructibilite.statut` vaut `non_ouvert_a_la_construction` (cas de Riguepeu), arrêter M06 avec le motif « secteur non constructible de la carte communale (ZN, TYPESECT 03) : seules des exceptions légales ; à vérifier en mairie », et proposer un certificat d'urbanisme ;
   - sinon (RNU, ou secteur 01), **poser une question à l'utilisateur** : « Le RNU ne fixe ni hauteur ni emprise. Quelle hauteur (ou combien de niveaux) et quelle emprise voulez-vous étudier ? » ; rappeler les 3 m de R111-17 et la règle de R111-16 ; donner la liste `a_verifier_en_mairie` ;
   - pour le RNU, demander aussi si le terrain est en partie urbanisée (L111-3), selon l'avis de la mairie.
4. **Afficher le Markdown.** Joindre `documentRnuMarkdown(synthese.rnu)` au livrable M03. `documentMarkdown` le fait déjà quand le champ est présent.
5. **Mesurer.** Relancer le banc élargi : on attend que Ladapeyre et Riguepeu gagnent des points sur B5 et B12 (une question posée au lieu d'une panne). Puis relever les planchers.

## 7. Commandes PowerShell (via un worktree, sans toucher au dossier principal)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-urba-rnu-1 urba-rnu-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-urba-rnu-1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-urba-rnu-1
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
# 1) Tests d'urbanisme (89 attendus)
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs --test (Get-ChildItem supabase/functions/_shared/urbanisme/*.test.ts).FullName
# 2) Banc parcours (fichiers du banc copiés depuis parcours-banc-4, NON commités)
git restore --source parcours-banc-4 --worktree -- scripts/parcours tests/parcours
$env:BANC_BRANCHE = "parcours-integration-2"
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts --jeu elargi
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts --jeu reference
Remove-Item Env:BANC_BRANCHE
# 3) Nettoyage
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove --force ..\mimmoza-front-v2-urba-rnu-1
```

## 8. Récapitulatif pour Codex

> **Mission URBA-RNU-1 (Mimmoza, dépôt `mimmoza-front-v2`, branche `urba-rnu-1` partie de `parcours-integration-2` 083e4b4f ; code en a9cd265e, journal dans le commit suivant).**
>
> **Problème** : pour une commune au RNU ou en carte communale, la synthèse d'urbanisme disait seulement « Mimmo ne se prononce pas » et la mission tombait en panne au M06. Le banc PARCOURS-BANC-4 le montre sur Ladapeyre 23102000AW0034 (RNU) et Riguepeu 323430000D0002 (carte communale).
>
> **Fait** :
> - Nouveau module pur `supabase/functions/_shared/urbanisme/rnu.ts`. Il contient :
>   - la constructibilité limitée (L111-3), ses exceptions (L111-4, 1° à 4°) et l'avis de la CDPENAF (L111-5), textes lus sur Légifrance ;
>   - la liste R111-1 à R111-27, avec l'objet seulement quand le texte a été lu ;
>   - deux seules règles nationales chiffrées : R111-16 (distance à l'alignement opposé ≥ différence d'altitude, sans valeur fixe) et R111-17 (distance aux limites ≥ moitié de la différence d'altitude, minimum 3 m, sauf construction en limite) ;
>   - hauteur et emprise : « non chiffré, à vérifier en mairie », avec leurs articles ;
>   - pour la carte communale, la lecture du secteur GPU (TYPESECT du standard CNIG : 01 ouvert, 02 activités, 03 non ouvert sauf exceptions, 99 hors carte) ;
>   - les sources (URL, version, date de lecture et de copie).
> - Dans `synthese.ts`, le champ facultatif `rnu` et une section Markdown s'ajoutent seulement si `EntreeSynthese.urbaRnu === true`.
> - `plu-reglement-v1` lit l'interrupteur `COPILOT_URBA_RNU` (« actif » seulement ; éteint par défaut) dans l'environnement, jamais dans le corps reçu.
> - Fixtures réelles dans `fixtures/urba-rnu-1/`. Le secteur de Riguepeu relevé au GPU le 02/12/2026 est « ZN », TYPESECT « 03 » : secteur **non constructible sauf exceptions**, les 23 sommets du contour sont dedans. Ladapeyre : aucun secteur, commune au RNU.
>
> **Tests** :
> - `_shared/urbanisme` : 89 / 89 (81 existants inchangés + 8 nouveaux, dont l'identité stricte interrupteur éteint) ;
> - banc `tests/parcours` : 17 / 17, scores inchangés (référence 46 / 54, élargi 26 / 26) ;
> - tsc ciblé : 0 erreur dans les fichiers touchés.
>
> **Limites** :
> - Légifrance a été lu dans des copies conservées (du 10/11 au 08/12/2026), à relire avant la production ;
> - R111-3 à R111-15 et R111-18 à R111-26 n'ont pas été relus (objet vide) ;
> - le secteur de carte communale n'est lu qu'au point et seulement dans le rejeu, car `gpu-parcelle-v1` n'interroge pas `secteur-cc` ;
> - aucun calcul de hauteur ni d'emprise.
>
> **À faire ensuite** (agent MISSION, fichiers interdits ici) :
> 1. Ajouter `secteur-cc` à `gpu-parcelle-v1`, sur la parcelle.
> 2. Au M06, si `synthese.rnu` existe :
>    - secteur 03 : arrêt motivé (« non constructible sauf exceptions, à vérifier en mairie ») ;
>    - sinon : poser une question à l'utilisateur sur la hauteur et l'emprise à étudier, en rappelant les 3 m de R111-17 et la liste `a_verifier_en_mairie`, au lieu de tomber en panne.
> 3. Relancer le banc élargi et relever les planchers.
>
> **Règles** : ne jamais écrire « conforme », « purgé » ni « norme bancaire » ; ne pas inventer de données ; chaque nouveau comportement reste derrière un interrupteur éteint par défaut.
