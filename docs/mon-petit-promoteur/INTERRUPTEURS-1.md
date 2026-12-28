# INTERRUPTEURS-1 — un seul secret `COPILOT_INTERRUPTEURS` pour les interrupteurs

Branche `interrupteurs-1` (depuis `mep-37-essai` 7c6ab82e = production du 15/12 13 h 35). Aucun push, aucun déploiement,
aucune écriture Supabase : ce document donne les commandes à lancer par Albé.

## 1. Problème et règle

Supabase limite un projet à 100 secrets ; le projet est plein (`secrets set` refusé). 28 secrets sont des interrupteurs
`COPILOT_*` / `DVF_*` à « actif ». Ils sont désormais regroupables dans **un seul** secret :

```
COPILOT_INTERRUPTEURS = NOM1,NOM2, NOM3=valeur, …      (virgules ; espaces et retours à la ligne tolérés)
```

Valeur effective de tout interrupteur lu par le code (`_shared/config/interrupteurs.ts`) :

1. le secret **individuel** s'il est défini (il l'emporte TOUJOURS : rien ne change tant qu'il existe) ;
2. sinon `actif` si le nom figure seul dans la liste ;
3. sinon la valeur après `=` (`NOM=valeur`) ;
4. sinon `undefined` (éteint, comme avant).

Précisions : première occurrence d'un nom retenue ; éléments vides ou mal formés ignorés ; la liste ne fournit
**jamais** une clé / un secret / un jeton / une URL (noms finissant par `KEY`, `KEYS`, `SECRET`, `TOKEN`, `PASSWORD`,
`JWT`, `_URL`, `_URI`, ou commençant par `SUPABASE_`) ; texte analysé une fois puis gardé en cache tant qu'il ne change pas.

## 2. Mise en œuvre (pourquoi ainsi)

- Module `supabase/functions/_shared/config/interrupteurs.ts` : `valeurInterrupteur(lire, nom)` (sémantique ci-dessus,
  la liste est lue **avec le même lecteur**), `avecInterrupteurs(lire)`, `lireEnv(nom)` (Deno.env + liste),
  `analyserInterrupteurs(texte)`.
- Les lecteurs `(k) => Deno.env.get(k)` d'`index.ts` sont figés par une quinzaine de tests de câblage (lignes
  `forcerDocument`, `missionCarteActive((k) => Deno.env.get(k))`, `≤ 8 lignes citant mission_carte`, etc.). Ils sont
  donc **laissés tels quels** : c'est la fonction d'interrupteur de chaque module qui compare désormais
  `valeurInterrupteur(lire, NOM)` au lieu de `lire(NOM)` (≈ 70 points, ~55 fichiers). Tout lecteur reçu (Deno.env ou
  lecteur fictif de test) profite ainsi de la liste.
- Exceptions : `_shared/mission-carte/configurateur.ts` (missionCarteActive, corps figé par un test) et
  `_shared/billing/grille-m07.ts` (missionM07Active) restent **inchangés** — les tests de grille les recopient seuls
  dans un dossier temporaire, ils ne peuvent pas importer un module de plus. Le code de production importe leur version
  enrichie depuis `_shared/config/interrupteurs-figes.ts` (index.ts, mission-carte.ts, face-unique.ts,
  commande-module.ts, document-mission.ts, mission-m07.ts, mission-images.ts, mission-film.ts, dossierMoteur.ts : seul
  le chemin d'import change). `mimmoBim17Actif` (index.ts, corps figé) prend `lireEnv` comme lecteur par défaut.
- Lectures littérales remplacées par `lireEnv('…')` : `index.ts` (COPILOT_REGISTRE_VALIDATION, COPILOT_USAGE_COUTS,
  COPILOT_AGENT_THINKING), `market-study-investisseur-v1` et `market-study-promoteur-v1` (COPILOT_ETUDE_MARCHE_SEGMENTS ×3
  chacune), `plu-reglement-v1` (COPILOT_URBA_CHIFFRES, _RNU, _LECTURE_ELARGIE, _MIXITE).
- `Deno.env.set` au démarrage (alternative) **non retenu** : aucune preuve trouvée qu'il soit autorisé dans le runtime
  Supabase Edge ; la solution par module n'en a pas besoin.
- Aucun test existant ni golden modifié.

Tests ajoutés (`_shared/config/interrupteurs.test.ts`, 11) : sémantique (priorité du secret individuel, espaces,
`NOM=valeur`, absent, garde-fous, cache) ; **chaque** fonction d'interrupteur (≈ 65) s'allume par la seule liste et
reste éteinte sans rien ; deux tests statiques sur tout `supabase/functions` : (a) plus aucun
`Deno.env.get('COPILOT_…'|'DVF_…')` d'interrupteur hors du module, (b) tout appel `lecteur(INTERRUPTEUR_…|'COPILOT_…')`
passe par `valeurInterrupteur` / `lireEnv` (3 exceptions documentées ci-dessus) ; (c) aucun import de production des
versions « secret seul » de missionCarteActive / missionM07Active. Vérifié : les deux tests statiques
échouent si l'on remet l'ancien `rnu.ts` / `plu-reglement-v1/index.ts`.

Liste blanche des NON-interrupteurs (restent des secrets individuels, la liste ne les fournit pas / n'est pas lue pour
eux) : `COPILOT_FN_*` (slugs), `COPILOT_MODEL_*`, `COPILOT_INTERNAL_SECRET` et tout `*_SECRET`
(dont `COPILOT_MISSION_FOND_SECRET`), délais `*_MS` / `*TIMEOUT*` (`COPILOT_DEADLINE_MS`, `COPILOT_RESERVE_SYNTHESE_MS`,
`COPILOT_FN_TIMEOUT_MS`), plafonds `COPILOT_AGENT_MAX_*`, clés et URL.

Hors périmètre (ne PAS mettre dans la liste, ils ne la lisent pas) : `PROJET_CORE_ACCEPTER_V2`,
`IMPORT_PLANS_SERVICE_MOTEUR`, `IMPORT_PLANS_SCANS_VERS_MOTEUR`, `RENDU_EXECUTEUR`, `RENDU_COMMANDES_ESSAI`,
`RELECTURE_TUILES_ACTIVE`, `STUDIO_AI_ENABLED`.

## 3. Liste exhaustive des interrupteurs

Fonctions Edge = fonctions dont le code (fermeture des imports) lit l'interrupteur. État = production au 15/12 13 h 42.

| Interrupteur | Fonction(s) Edge | Valeur attendue | État / bascule |
|---|---|---|---|
| `COPILOT_AGENT_THINKING` | `copilot-chat` | `adaptive` | éteint |
| `COPILOT_BILAN_DUREES` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `COPILOT_BILAN_HYPOTHESES_COUT` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `COPILOT_BILAN_MARCHAND` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `COPILOT_CADASTRE_CACHE` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_CADASTRE_RELANCE` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_CHAINE_RENDUS` | `copilot-chat` | `actif` | éteint |
| `COPILOT_CHAT_FAISA_2` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `COPILOT_COMMANDE_IMAGES` | `copilot-chat` | `actif` | éteint |
| `COPILOT_ETUDE_MARCHE_NEUF_CARREZ` | `market-study-investisseur-v1`, `market-study-promoteur-v1` | `actif` | allumé (secret individuel) |
| `COPILOT_ETUDE_MARCHE_NEUF_ECLN` | `market-study-investisseur-v1`, `market-study-promoteur-v1` | `actif` | allumé (secret individuel) |
| `COPILOT_ETUDE_MARCHE_PERIODE` | `market-study-investisseur-v1`, `market-study-promoteur-v1` | `actif` | allumé (secret individuel) |
| `COPILOT_ETUDE_MARCHE_SEGMENTS` | `copilot-chat`, `market-study-investisseur-v1`, `market-study-promoteur-v1` | `actif` | allumé (secret individuel) |
| `COPILOT_FAISA_ASSIETTE` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_FAISA_GARDE_EMPRISE` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_FAISA_VARIANTES_2` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `COPILOT_FICHE_RELECTURE_DOCUMENT` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_FILM_QUALITE_EXIGEE` | `copilot-chat` | `actif` | éteint |
| `COPILOT_GARDE_CHIFFRES` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_GARDE_CHIFFRES_LIBELLE` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_INSEE_ARRONDISSEMENT` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_LECTURE_REPONSES` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `COPILOT_LOGEMENTS_UNIQUE` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_M01_COMMUNE_GARDEE` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `COPILOT_M07_LIVRABLES_ACHETES` | `copilot-chat` | `actif` | éteint |
| `COPILOT_M07_VERSION_ATELIER` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MAQUETTE_3D` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MAQUETTE_AU_PROGRAMME` | `copilot-chat` (lu par M07 ; `mission-plans-v1` et le site dessinent selon le champ `programme.shab_cible_m2` reçu) | `actif` | éteint — MAQUETTE-PROGRAMME-1 (28/12/2026), à poser dans la liste `COPILOT_INTERRUPTEURS` APRÈS le déploiement du site et de `mission-plans-v1` |
| `COPILOT_MIMMO_BIM17` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_MISSION_ARRET_DEPENDANTS` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_ASYNC` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_CARTE` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_MISSION_FACE_UNIQUE` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `COPILOT_MISSION_FILM` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_IMAGES` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_M06_QUESTION` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_M07` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_M08` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_M09` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_M12` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_M13_CHIFFRAGE` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_MOTEUR_DOSSIER` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_MULTI_PARCELLES` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_PLAFOND_SAISI` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_PONT_PROJET` | `copilot-chat` | `actif` | éteint |
| `COPILOT_MISSION_REPLI_ECLN` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_PROMPT_CACHE` | `copilot-chat` | `desactive` (coupe ; allumé par défaut) | éteint |
| `COPILOT_REGISTRE_VALIDATION` | `copilot-chat` | `bloquante` | éteint |
| `COPILOT_REPONSE_BLOCS` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_ROUTAGE` | `copilot-chat` | `par-tache` | éteint |
| `COPILOT_SECOND_BILAN_PRIX_M13` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `COPILOT_SURFACE_TERRAIN_UNIQUE` | `copilot-chat` (lu par M19 ; `mission-plans-v1` applique le champ `permis.surface_terrain` reçu) | `actif` | éteint — SURFACE-TERRAIN-1 (28/12/2026), à poser dans la liste `COPILOT_INTERRUPTEURS` |
| `COPILOT_SYNTHESE_URBANISME` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_URBA_CHIFFRES` | `copilot-chat`, `plu-reglement-v1` | `actif` | allumé (secret individuel) |
| `COPILOT_URBA_FICHE_RELECTURE` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_URBA_LECTURE_ELARGIE` | `plu-reglement-v1` | `actif` | allumé (secret individuel) |
| `COPILOT_URBA_MIXITE` | `copilot-chat`, `plu-reglement-v1` | `actif` | allumé (secret individuel) |
| `COPILOT_URBA_RNU` | `copilot-chat`, `gpu-parcelle-v1`, `plu-reglement-v1` | `actif` | allumé (secret individuel) |
| `COPILOT_URBA_RUPTURES` | `copilot-chat`, `plu-reglement-v1` | `actif` | allumé (secret individuel) |
| `COPILOT_USAGE_COUTS` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_VARIANTES_CHOIX_SANS_BILAN` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `COPILOT_VARIANTES_MIXITE_ECARTEE_DITE` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `COPILOT_VARIANTES_PRIX_NEUF_STRICT` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_VARIANTES_PROGRAMME` | `copilot-chat` | `actif` | allumé (secret individuel) |
| `COPILOT_VARIANTES_PROGRAMME_OFFRE` | `copilot-chat` | `mission` (sinon « chat », défaut D-A) | à poser `=chat` (= défaut D-A, voir § 4) |
| `COPILOT_VARIANTE_MISSION` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `COPILOT_VARIANTE_RETENUE` | `copilot-chat` | `actif` | **à allumer** (liste) |
| `DVF_ARRONDISSEMENT_FOURNI` | `dvf-comparables-v1` | `actif` | allumé (secret individuel) |

Dépendances à garder en tête (vérifiées dans le code, toutes satisfaites par la liste proposée) :
`COPILOT_MISSION_FACE_UNIQUE` exige `COPILOT_MISSION_CARTE` ; `COPILOT_VARIANTE_RETENUE` exige `COPILOT_VARIANTES_PROGRAMME` ;
`COPILOT_VARIANTE_MISSION` exige les deux précédents ; `COPILOT_GARDE_CHIFFRES_LIBELLE` exige `COPILOT_GARDE_CHIFFRES` ;
`COPILOT_ETUDE_MARCHE_NEUF_*` exigent `COPILOT_ETUDE_MARCHE_SEGMENTS`.

## 4. Point à trancher : `COPILOT_VARIANTES_PROGRAMME_OFFRE`

Ce n'est PAS un interrupteur « actif » : le code ne connaît que la valeur exacte `mission` ; toute autre valeur (ou
l'absence) donne `chat`, **défaut voulu par la décision D-A d'Albé du 11/12** (variantes gratuites dans le chat).
Le mettre seul dans la liste vaudrait `actif` = `chat` (sans effet). La liste ci-dessous pose donc explicitement
`COPILOT_VARIANTES_PROGRAMME_OFFRE=chat` (identique au défaut, documente l'intention). Pour basculer l'offre en
« mission » (bilans réservés à la mission), remplacer par `COPILOT_VARIANTES_PROGRAMME_OFFRE=mission` — décision d'Albé.

## 5. Fonctions à redéployer (6)

Fermeture `node /tmp/fermeture2.mjs /home/claude/m34 <git diff --name-only mep-37-essai interrupteurs-1>` ;
`verify_jwt` de `supabase/config.toml` (lu par la CLI au déploiement) :

| Fonction | verify_jwt | Interrupteurs lus |
|---|---|---|
| `copilot-chat` | false | presque tous (voir § 3) |
| `plu-reglement-v1` | false | URBA_CHIFFRES, URBA_RNU, URBA_LECTURE_ELARGIE, URBA_MIXITE, URBA_RUPTURES |
| `gpu-parcelle-v1` | true | URBA_RNU (secteur de carte communale) |
| `market-study-investisseur-v1` | true | ETUDE_MARCHE_SEGMENTS, _PERIODE, _NEUF_CARREZ, _NEUF_ECLN |
| `market-study-promoteur-v1` | true | idem |
| `dvf-comparables-v1` | false | DVF_ARRONDISSEMENT_FOURNI |

Aucune autre fonction ne lit d'interrupteur (le test statique couvre tout `supabase/functions` ; les autres lisent
seulement `COPILOT_FN_*` / `COPILOT_MODEL_*`). Les missions de fond passent par `copilot-chat`. **Les 6 doivent être
déployées AVANT l'étape 3** (sinon une fonction non redéployée perdrait ses interrupteurs au `unset`).

## 6. Plan de bascule (PowerShell, Albé)

Aucune place libre nécessaire : on libère une place (étape 2) juste avant de poser la liste.

### 6.0 Paramètres (à coller en premier, dans la MÊME fenêtre PowerShell pour toutes les étapes)

```powershell
cd C:\Users\maigr\Dev\<dossier-du-depot>   # dépôt sur la branche interrupteurs-1 (ou sa fusion MEP)
git log --oneline -1                       # doit montrer le commit INTERRUPTEURS-1 (ou la MEP qui le contient)
$ProjectRef = 'fwvrqngbafqdaekbdfnm'
# Interrupteurs individuels ALLUMÉS en production (liste du 15/12 13 h 42) — à ajuster si la liste a changé :
$Allumes = @(
  'COPILOT_CADASTRE_CACHE','COPILOT_CADASTRE_RELANCE','COPILOT_ETUDE_MARCHE_NEUF_CARREZ','COPILOT_ETUDE_MARCHE_NEUF_ECLN',
  'COPILOT_ETUDE_MARCHE_PERIODE','COPILOT_ETUDE_MARCHE_SEGMENTS','COPILOT_FAISA_ASSIETTE','COPILOT_FAISA_GARDE_EMPRISE',
  'COPILOT_FICHE_RELECTURE_DOCUMENT','COPILOT_GARDE_CHIFFRES','COPILOT_GARDE_CHIFFRES_LIBELLE','COPILOT_INSEE_ARRONDISSEMENT',
  'COPILOT_LOGEMENTS_UNIQUE','COPILOT_MIMMO_BIM17','COPILOT_MISSION_CARTE','COPILOT_MISSION_REPLI_ECLN','COPILOT_REPONSE_BLOCS',
  'COPILOT_SYNTHESE_URBANISME','COPILOT_URBA_CHIFFRES','COPILOT_URBA_FICHE_RELECTURE','COPILOT_URBA_LECTURE_ELARGIE',
  'COPILOT_URBA_MIXITE','COPILOT_URBA_RNU','COPILOT_URBA_RUPTURES','COPILOT_USAGE_COUTS','COPILOT_VARIANTES_PRIX_NEUF_STRICT',
  'COPILOT_VARIANTES_PROGRAMME','DVF_ARRONDISSEMENT_FOURNI'
)
# À allumer en plus (3 nouveaux + vague 3) ; NOM=valeur pour une valeur autre que « actif » :
$Nouveaux = @(
  'COPILOT_CHAT_FAISA_2','COPILOT_M01_COMMUNE_GARDEE','COPILOT_MISSION_FACE_UNIQUE',
  'COPILOT_BILAN_DUREES','COPILOT_BILAN_HYPOTHESES_COUT','COPILOT_BILAN_MARCHAND','COPILOT_VARIANTES_PROGRAMME_OFFRE=chat',
  'COPILOT_VARIANTES_CHOIX_SANS_BILAN','COPILOT_VARIANTES_MIXITE_ECARTEE_DITE','COPILOT_VARIANTE_MISSION',
  'COPILOT_VARIANTE_RETENUE','COPILOT_SECOND_BILAN_PRIX_M13','COPILOT_LECTURE_REPONSES','COPILOT_FAISA_VARIANTES_2'
)
$Premier = 'COPILOT_URBA_LECTURE_ELARGIE'   # libéré en premier : lu à chaque requête par plu-reglement-v1 seul, effet mineur
$Liste = ($Allumes + $Nouveaux) -join ','
$Liste.Length                                # ≈ 1 200 caractères
```

### 6.1 Contrôle préalable : les 28 valent bien « actif »

La CLI n'affiche que l'empreinte SHA-256 de chaque valeur ; celle de `actif` est
`92b2bce8d39c3daf7dad8b073f55bae00494266108d592969ed175e04c3da808`.

```powershell
npx supabase secrets list --project-ref $ProjectRef | Select-String -Pattern ($Allumes -join '|')
```
Chaque ligne doit finir par `92b2bce8…c3da808`. Si une ligne diffère, NE PAS continuer pour cet interrupteur : le
mettre dans la liste sous la forme `NOM=<sa valeur>` (ou le garder en secret individuel et le retirer de `$Allumes`).

### 6.2 Étape 1 — déployer le nouveau code (liste absente : tout est lu comme avant)

```powershell
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref $ProjectRef --yes }
npx supabase functions deploy plu-reglement-v1 --project-ref $ProjectRef --yes
npx supabase functions deploy gpu-parcelle-v1 --project-ref $ProjectRef --yes
npx supabase functions deploy market-study-investisseur-v1 --project-ref $ProjectRef --yes
npx supabase functions deploy market-study-promoteur-v1 --project-ref $ProjectRef --yes
npx supabase functions deploy dvf-comparables-v1 --project-ref $ProjectRef --yes
```
Vérification : un message simple dans le chat répond normalement (rien ne doit changer à ce stade).

### 6.3 Étape 2 — libérer une place et poser la liste (une seule commande)

```powershell
npx supabase secrets unset $Premier --project-ref $ProjectRef --yes; if ($LASTEXITCODE -eq 0) { npx supabase secrets set "COPILOT_INTERRUPTEURS=$Liste" --project-ref $ProjectRef }
npx supabase secrets list --project-ref $ProjectRef | Select-String 'COPILOT_INTERRUPTEURS|COPILOT_URBA_LECTURE_ELARGIE'
```
Attendu : `COPILOT_INTERRUPTEURS` présent, `COPILOT_URBA_LECTURE_ELARGIE` absent (100 secrets). Trou de quelques secondes
sur la seule lecture élargie de `plu-reglement-v1`. À partir d'ici les 3 nouveaux + la vague 3 sont ALLUMÉS.
Si `set` échoue : `npx supabase secrets set "$Premier=actif" --project-ref $ProjectRef` (remet l'état d'avant).

### 6.4 Étape 3 — retirer les 27 autres secrets individuels (après les 6 déploiements de l'étape 1 !)

```powershell
$Reste = $Allumes | Where-Object { $_ -ne $Premier }
$Reste.Count                                  # 27
npx supabase secrets unset @Reste --project-ref $ProjectRef --yes
npx supabase secrets list --project-ref $ProjectRef | Select-String -Pattern ($Allumes -join '|')   # plus rien
```
Attendu : 73 secrets, 27 places libres. Vérifications : chat (message simple, une étude de faisabilité), une étude
de marché, une lecture PLU.

### 6.5 Retour arrière

- Après l'étape 2 ou 3 : reposer les individuels (places libres après l'étape 3) puis retirer la liste :
  `npx supabase secrets set @($Allumes | ForEach-Object { "$_=actif" }) --project-ref $ProjectRef` puis
  `npx supabase secrets unset COPILOT_INTERRUPTEURS --project-ref $ProjectRef --yes`.
- Éteindre UN interrupteur ensuite : le retirer de `$Nouveaux`/`$Allumes`, recalculer `$Liste`, relancer
  `npx supabase secrets set "COPILOT_INTERRUPTEURS=$Liste" --project-ref $ProjectRef` (ou poser `NOM=desactive` en secret
  individuel, qui l'emporte sur la liste).
- Code : redéployer les 6 fonctions depuis `mep-37-essai` (7c6ab82e) — seulement si les secrets individuels sont
  reposés (l'ancien code ne lit pas la liste).

## 7. Vérifications (vs `mep-37-essai`)

| Contrôle | mep-37-essai | interrupteurs-1 |
|---|---|---|
| `npx tsc -b` | 0 erreur | 0 erreur |
| tsc index (`tsconfig.index.json`) | 0 erreur | 0 erreur |
| `vite build` (`NODE_OPTIONS=--max-old-space-size=6144`) | OK | OK |
| `npm test` | 2 508 / 2 492 verts / 0 rouge | 2 508 / 2 492 / 0 (identique) |
| tests fonctions | 3 021 verts / 17 rouges connus | **3 032 verts** (+11 nouveaux) / 17 rouges, les mêmes (16 Deno-only + mep-28-interactions daté) |
| taille `copilot-chat` (`preparer-deploiement`) | 3 741 762 o | **3 748 028 o** (+6 266 ; plafond 4 000 000) |

Note : une première version modifiait `configurateur.ts` et `grille-m07.ts` ; elle faisait échouer 2 tests de
`grille-2026-12-h.test.ts` (recopie isolée des fichiers). Corrigé par `interrupteurs-figes.ts` (§ 2), sans toucher au test.
