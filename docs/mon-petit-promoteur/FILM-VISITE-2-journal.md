# FILM-VISITE-2 — Essai de la chaîne c2 rendu possible, pièces nues assumées (D9), vis42 analysé (D5-bis) — journal (07/12/2026)

Branches **`film-visite-2`** :
- **Studio** depuis `mpp-integration-13` (e0f81a3) : 0a792b4 (D9), ef27e1d (D5-bis), puis ce journal.
- **Site** depuis `mpp-integration-13` (ebef6aaf) : 330260faa (allumage d'essai local), puis la copie de ce journal.

Rien n'a été poussé, déployé, migré ; aucun secret lu ni posé ; aucun appel réel ; aucune dépense ; aucun rendu Unreal.
`main` et les branches existantes des deux dépôts sont inchangés. **Aucun test existant modifié** ; aucune fixture
régénérée (la régénération de `vis42-paquet-passages.json` a été refusée par le contrôle des permissions : c'est bien
une décision d'Albé, § 3.3). `supabase/functions/copilot-chat/` non touché. Interrupteur de production
`CHAINE_RENDUS_OPTIONS_ACTIVES` toujours `false` ; migration c2 toujours NON appliquée.
Travail fait dans des clones de la VM (`$HOME/work/studio-film`, `$HOME/work/front-film`), jamais dans les dossiers
montés ; le montage du Studio (extrait sur 89f96db par une autre conversation) n'a pas été touché.
Lus : PLAN-MISE-EN-PRODUCTION-10 (D1–D9), INTEGRATION-10 (en entier), INTEGRATION-11 § 4, INTEGRATION-13 §§ 1-4,
CHAINE-3 §§ 0, 1, 7, GEOMETRIE-1 §§ 6, 8, VISITE-3 §§ 0-2, 6, FILM-2 §§ 1-3, 6, SITE-CHAINE-1/2 (sommaires et § 2.3),
PLANS-ARCHI-3 (§ 7 et valeurs PMR) ; code lu pour le reste. La synthèse c2 du Projet n'est connue que par sa recopie.

## 1. Essai d'Albé rendu possible et sûr (site)

**Constat** : l'allumage n'existait que par la constante du code `CHAINE_RENDUS_OPTIONS_ACTIVES` (la changer = changer la
production, et deux tests existants exigent `false`). Ajouté : un allumage d'**essai local** qui ne peut pas s'allumer
en production.

`src/lib/studio/chaineRendus/optionsChaine.ts` — AVANT
```ts
export const CHAINE_RENDUS_OPTIONS_ACTIVES = false;
…
export function etatVersionAvantLancement(type: TypeTravail | string, versionPlans: string | null | undefined, actif: boolean = CHAINE_RENDUS_OPTIONS_ACTIVES): EtatVersionAvantLancement {
```
APRÈS
```ts
export const CHAINE_RENDUS_OPTIONS_ACTIVES = false;   // inchangée (D3 : décide seule pour la production)

export function essaiLocalChaineActif(env: EnvEssaiChaine | undefined = envVite()): boolean {
  return !!env && env.DEV === true && env.PROD !== true && env.VITE_CHAINE_RENDUS_ESSAI_LOCAL === '1';
}
export function chaineRendusOptionsActives(env: EnvEssaiChaine | undefined = envVite()): boolean {
  return CHAINE_RENDUS_OPTIONS_ACTIVES || essaiLocalChaineActif(env);
}
…
export function etatVersionAvantLancement(type: TypeTravail | string, versionPlans: string | null | undefined, actif: boolean = chaineRendusOptionsActives()): EtatVersionAvantLancement {
```
(`envVite()` lit `import.meta.env` de Vite ; hors Vite — tests `node --test`, Deno — il rend `undefined` : rien d'allumé.)

`src/lib/studio/chaineRendus/travailChaine.ts` — AVANT
```ts
import { CHAINE_RENDUS_OPTIONS_ACTIVES, avecOptionsChaine, optionsChaineRendu } from './optionsChaine.ts';
…  options: T, demande: DemandeChaine = {}, actif: boolean = CHAINE_RENDUS_OPTIONS_ACTIVES,
```
APRÈS
```ts
import { avecOptionsChaine, chaineRendusOptionsActives, optionsChaineRendu } from './optionsChaine.ts';
…  options: T, demande: DemandeChaine = {}, actif: boolean = chaineRendusOptionsActives(),
```
Pourquoi c'est sûr : il faut À LA FOIS le serveur de développement (`npm run dev` : `DEV` vrai, `PROD` faux) ET
`VITE_CHAINE_RENDUS_ESSAI_LOCAL=1` (valeur exacte) — à mettre dans `.env.development.local` (ignoré par Git, lu seulement
en mode développement). Tout `vite build` (Vercel) a `DEV` faux : rien ne s'allume, même si la variable y était posée.

**Limite importante (dite dans le guide)** : la base de production refuse encore `version_plans` / `sequence_film`
(migration c2 non appliquée, D1). Le site réessaie alors SANS ces clés (repli SITE-CHAINE-1, silencieux) : l'essai par
le site n'est donc complet que si Albé applique d'abord la migration (D1, réversible). Sinon, le guide prévoit la voie
« Studio seul » (le contrôle de version des images et du film passe par le service local du Studio, sans la base).

Guide pas à pas : `C:\Users\maigr\Dev\_mimmoza-agents\essai-chaine-c2\GUIDE.md` (PowerShell exact, contrôles attendus
à chaque étape, fiche de résultats, retour arrière).

Test nouveau `src/lib/studio/chaineRendus/filmVisite2EssaiLocal.test.ts` (5) : valeur exacte « 1 » et développement
exigés ; build de production jamais allumé ; sans essai : comportement d'avant ; avec essai : version transmise, repli
prévu, film périmé refusé ; les deux points d'entrée prennent l'allumage par défaut. **5/5 ; sur l'ancien code : échec
au chargement** (export absent, mesuré).

## 2. D9 — pièces nues dans les vues intérieures (Studio, Unreal)

**Constat** (CHAINE-3 § 7.2, vérifié dans le code) : la construction du niveau lit les pièces du dessin
(`meta_a_construire`), mais les **vues intérieures des images** (VIS-30, `image_photo.composer` et `_poser_temoin_image`)
et le **témoin du film** (`film_temoin.poser`) ne lisaient que `interieurs/interieurs.json` (`lire()`). Pour un projet
dessiné sans aménagement publié : vues intérieures refusées « logement témoin non construit ». L'aménagement existant
(témoin écrit par le worker, VIS-36/40 : meubles certifiés seulement, les autres omis et listés) primait déjà quand il
existe.

Règle posée (« photoréaliste ou rien ») — `unreal/mimmozia/interieurs_studio.py`, nouveau `meta_pour_vues(paquet)` :
1. `interieurs.json` (aménagement) → rendu **tel quel**, mode « amenagement » (ou « piece-nue » dit s'il n'a aucun meuble
   certifié : « Pièces nues : l'aménagement publié ne contient aucun meuble certifié photoréaliste… ») ;
2. sinon les pièces du dessin (`modele-interieurs.json`, même version « pd1 » que la maquette, sinon refus dit),
   **toute liste de meubles vidée**, fenêtres de façade du glb reprises comme à la construction (VIS-86) → mode
   « piece-nue », phrase dite : « Pièces nues : aucun aménagement intérieur publié pour ce projet dessiné — les vues
   intérieures montrent les pièces du plan (sols, murs, plafonds, fenêtres) sans meubles ; aucun meuble n'est ajouté
   (règle « photoréaliste ou rien »). Aménagez le logement dans le Studio pour des pièces meublées. » ;
3. sinon rien (refus comme avant, avec la raison de la traduction si elle en a une).

`unreal/mimmozia/image_photo.py` (composer) — AVANT
```python
            meta = interieurs_studio.lire(dossier_paquet) if dossier_paquet else None
            if meta is None:
                refusees += [{"id": v, "raison": "logement témoin non construit (aucune description intérieure publiée)"}
                             for v in interieures]
```
APRÈS
```python
            pour_vues = interieurs_studio.meta_pour_vues(dossier_paquet)
            meta = pour_vues["meta"]
            if pour_vues["mode"] == interieurs_studio.MODE_PIECE_NUE:
                for a in pour_vues["avertissements"][:1]:
                    if a not in avert:
                        avert.append(a)
            if meta is None:
                raison_sans = "logement témoin non construit (aucune description intérieure publiée)"
                if pour_vues["avertissements"]:
                    raison_sans += " — %s" % pour_vues["avertissements"][0]
                refusees += [{"id": v, "raison": raison_sans} for v in interieures]
```
`_poser_temoin_image` : `meta = IS.lire(racine) if racine else None` → `pour_vues = IS.meta_pour_vues(racine)` ;
`meta = pour_vues["meta"]` (+ phrase « Pièces nues » au journal).

`unreal/mimmozia/film_temoin.py` — AVANT
```python
        meta = IS.lire(paquet)
…
        if r.get("ok") and not deco_studio.habillage_autorise(meta):
            court["habillage"] = {"saute": "déco choisie par l'utilisateur (VIS-53)"}
```
APRÈS
```python
        pour_vues = IS.meta_pour_vues(paquet)
        meta, mode = pour_vues["meta"], pour_vues["mode"]
        if mode == IS.MODE_PIECE_NUE:
            journal("%s %s" % (PREFIXE, pour_vues["avertissements"][0]))
…
        court["interieur"] = mode
        refus_habillage = habillage_refuse(mode, meta)
        if r.get("ok") and refus_habillage is not None:
            court["habillage"] = {"saute": refus_habillage}
```
`habillage_refuse` (nouveau, pur) : pièce nue → « pièces nues assumées (aucun aménagement meublé publié) : aucun meuble
ajouté » — l'habillage automatique VIS-52 (canapé, tapis…) n'est **jamais** posé dans une pièce nue ; déco choisie :
VIS-53 inchangé.

Non touché (dit) : le storyboard TypeScript du film automatique (`src/core/film/auto/sourceProjet.ts`) lit toujours
`interieurs.json` ; pour un dessin sans aménagement, ce sont les caméras intérieures calculées sur les plans (FILM-2,
`completerSequence`) qui donnent les plans intérieurs. La visite 360° prend déjà les meubles (VISITE-3).

Test nouveau `unreal/tests/test_film_visite2_pieces_nues.py` (12) — fixtures SYNTHÉTIQUES existantes (CHAINE-3 maison
hexagonale, témoin VIS-56) : pièces nues dites et sans meuble, meuble jamais inventé même si la traduction en portait,
fenêtres reprises, aménagement prioritaire tel quel (33 meubles), aménagement sans meuble dit, autre version refusée,
vue « chambre » cadrée dans la pièce nue par `composer`, refus motivé par les pièces du dessin (et non plus « logement
témoin non construit »), aucun meuble dans le plan des vues, habillage refusé pour une pièce nue / inchangé sinon.
**12/12 ; sur l'ancien code : 12 en échec** (11 erreurs + 1 échec, mesuré).

## 3. D5-bis — `vis42PaquetPassages` : analyse des 3 assertions

Mesure dans la 3D publiée (maison hexagonale posée à Ascain, sonde le long de la normale du passage, pas 5 cm) : le mur
du corps (`modele-batiment/maison/c1/n0/l0`) occupe **+0,05 → +0,30 m** à partir du centre publié (côté annexe) ; le
contour du corps (nu extérieur) est à +0,30 m ; à 1,0 m de haut le trou mesure **1,84 m** de large (bande VIS-41 de
1,00 m + partie commune courte ouverte en plus, « une seule pièce ») ; le linteau est là au-dessus.

### 3.1 l. 130 (sonde du linteau à `centre − normale × 0,125`) — **TEST périmé**
Le centre d'un passage VIS-41 est, par contrat, « sur la ligne du passage, côté corps » (type `PassageVis41`), et c'est
testé tel quel par `tests/vis42CoquePassages.test.ts` l. 189 (`centre` = `[4.75, 1.5]`, vert). La géométrie est juste
(trou ouvert, linteau présent) ; la sonde vise l'ancien centre « au nu extérieur » des passages déduits. Une correction du
code (centre ramené au nu) a été essayée puis **abandonnée** : elle casse vis42CoquePassages l. 189 (test existant).
**Correction PROPOSÉE du test (NON faite, accord d'Albé requis)** — `tests/worker/vis42PaquetPassages.test.ts` l. 127 :
```ts
// AVANT
      const dedans: [number, number] = [p.centre[0] - p.normale[0] * 0.125, p.centre[1] - p.normale[1] * 0.125];
// APRÈS (milieu de l'épaisseur du mur du corps : le centre VIS-41 est côté pièce, le mur 0,05 → 0,30 m côté annexe)
      const dedans: [number, number] = [p.centre[0] + p.normale[0] * 0.175, p.centre[1] + p.normale[1] * 0.175];
```
(Vérifié sur une copie jetable non commitée : avec cette sonde et sans la comparaison de fixture, le test passe 3/3.)

### 3.2 l. 146 (« 2 passage(s) maison↔tourelle 1.84 × 2.10 m », le paquet disait 1.00) — **CODE faux, corrigé**
La coque est percée sur 1,84 m mais la description publiée du passage (avertissement de compilation, `visitContext`,
notes des plans « Passage … 1,00 m » à côté d'un trou dessiné de 1,84 m, empreinte « pd1 ») disait la seule bande.
`src/core/modele/passagesDuDessin.ts` — AVANT
```ts
          if (total <= OUVERTURE_COMPLETE_MAX_M + 1e-6) for (const sg of dedansC) coupes.push({ … nature: 'passage', passage: id });
          passages.push({ id, volumes: [corps.id, x.id], niveauCorps: nc, niveauAnnexe: nx, mode: 'baie', centre: [r3(pub.centre[0]), r3(pub.centre[1])], normale: [r3(pub.normale[0]), r3(pub.normale[1])], largeurM: r3(pub.largeurM), hauteurM: r3(pub.hauteurM), basM: r3(basM), source: 'vis41' });
```
APRÈS
```ts
          const ouvert = total <= OUVERTURE_COMPLETE_MAX_M + 1e-6;
          if (ouvert) for (const sg of dedansC) coupes.push({ … nature: 'passage', passage: id });
          // FILM-VISITE-2 (D5-bis) : largeur publiée = trou réel (bande VIS-41 ∪ partie commune ouverte).
          const vu = passageVis41Trou(pub, ouvert ? dedansC.map((sg) => [pointSurCote(sg.k, sg.u0), pointSurCote(sg.k, sg.u1)] as const) : []);
          passages.push({ id, volumes: [corps.id, x.id], niveauCorps: nc, niveauAnnexe: nx, mode: vu.mode, centre: vu.centre, normale: [r3(pub.normale[0]), r3(pub.normale[1])], largeurM: vu.largeurM, hauteurM: r3(pub.hauteurM), basM: r3(basM), source: 'vis41' });
```
`passageVis41Trou` (nouveau) : étendue le long du mur de la bande ∪ des parties communes ouvertes qui la touchent ;
centre glissé le long du mur au milieu du trou (même ligne côté corps : contrat VIS-41 inchangé) ; mode
« mur_commun_ouvert » si le trou dépasse la bande, sinon tout reste comme avant (cas « accolé » : inchangé).
**Les découpes (3D, IFC) ne changent pas.** Effet à connaître : l'**empreinte « pd1 »** d'un dessin dont le passage VIS-41
ouvre une partie commune (maison hexagonale à tourelle) change une fois (elle hache `largeurM`, `mode`, `centre`) → un
dossier de plans produit AVANT cette branche sera vu « périmé » par les rendus : refaire le dossier de plans.
Résultat : la maison hexagonale publie 1,843 m, « mur_commun_ouvert » — la **même largeur** que le passage de la fixture
d'origine (déduit) ; le centre reste côté corps, (4,155 ; 26,519) dans la scène. **Correction** de la 1re version de ce
journal : elle annonçait le point (4,406 ; 26,678) « au millimètre » ; cette mesure avait été faite sur une version
intermédiaire du code (centre ramené au nu extérieur), abandonnée ensuite (§ 3.1).
Test nouveau `tests/filmVisite2PassageAuNu.test.ts` (3) : largeur publiée = trou mesuré dans la 3D (deux poses),
même largeur que la règle déduite, notes des plans « maison ↔ tourelle, 1,84 m ». **3/3 ; ancien code : 3 échecs.**

### 3.3 l. 164 (fixture `fixtures/vis42-paquet-passages.json`) — **TEST périmé (fixture)**
Écarts mesurés avec le code corrigé : `source` « deduit » → « vis41 », normale (0,8405 ; 0,5417) → (0,8427 ; 0,5378),
`basM`/`y` du R+1 3 → 2,8 (DALLES-1, décision du 03/12). Position et largeur : identiques. **Régénération PROPOSÉE (NON
faite ; la commande a d'ailleurs été refusée par le contrôle des permissions)** :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-essai-c2
$env:VIS42_ECRIRE = "1"; npx vitest run tests/worker/vis42PaquetPassages.test.ts; Remove-Item Env:VIS42_ECRIRE
python -m unittest unreal/tests/test_vis42_passages.py
```
(après la correction 3.1). Avec 3.1 + 3.3 acceptées, `tests/worker` passe de 6 à 5 échecs connus.

## 4. Tests (VM Linux, Node 22.23.5, vitest 2.1.9 hors dépôt, Python 3.10 ; une commande coupée n'est jamais comptée)

| Suite | Résultat |
|---|---|
| Studio — nouveaux : `test_film_visite2_pieces_nues.py` 12, `filmVisite2PassageAuNu.test.ts` 3 | **15/15** ; ancien code : 15 en échec |
| Studio Python touchés : vues_interieures 21, vis30_interieur 5, chaine3_interieurs_dessin 11, interieurs_studio 23, vis36_interieur 11, vis51 9, vis53_deco 6, vis56_habitees 8, vis42_passages 7, visite360_passages 3, visite360_plan_valide 7, film2_vent 11, vis35_dessin 3 | **tous verts** (interieurs_studio et vis56 : verts une fois les JSON d'`assets/` extraits ; avant, 2 et 1 échecs d'extraction, identiques sur e0f81a3) |
| Studio vitest touchés par `passagesDuDessin` : vis42CoquePassages 10, plansArchi2Empreinte 13, dalles1 7, chaine4Branchements 8, geometrie1StudioEgalPublie 4, plansArchi1 13 (1 ignoré), plansArchi3 10, vis44 13 (1 ignoré), chaine3PiecesDessin 3, vis41 10, ifc1 15 (1 ignoré), vis81 10, visite2BatimentDessine 10, visite3PlanValide 10, film2CamerasInterieures 11, imagesPlans1 25, vis63ImmeubleVendable 10, vis59 7, importPlansAllerRetour 8, visite2Parite 4, bimChiffrage3 7, visite3Meubles 4, rendus1Transport 11 | **tous verts** |
| Studio `tests/worker` (47 fichiers, `build:server` fait hors dépôt) | 1re version : « 404 / 410 » — **compte erroné** (deux fichiers comptés deux fois) ; recompté au § 7 : 402 tests. À ce stade : les **6 échecs connus** (briefFormes, interieursImage, privatifs, vis35PoseDessin l. 206, vis39TemoinFormeLibre, vis42PaquetPassages — ce dernier désormais à la l. 130, § 3.1) ; 410 = 402 + vis28EchecFilm (8) chargé grâce au `build:server` |
| Studio tsc ciblé (vérificateur TypeScript 5.6.3 du dépôt sur `passagesDuDessin.ts` + le nouveau test, options de `tsconfig.app.json`) | **0 erreur** (contrôlé sur une erreur volontaire : détectée) |
| Site — `filmVisite2EssaiLocal` 5, `siteChaine1` 8, `siteChaine2` 7 | **20/20** |
| Site — front complet (`src/**/*.test.ts` + middleware, hors vitest : 236 fichiers) | **233 fichiers : 1 643 réussis, 0 échec** ; 3 fichiers NON conclus (coupés à 130–170 s par la charge de la VM, chacun lancé seul) : chiffrageBilanChat, rapportExport, responseExport — aucun n'importe `chaineRendus` |
| Site tsc ciblé (TypeScript 5.9.3 du site, `tsconfig.app.json`, types node + vite/client) : optionsChaine, travailChaine, le test, LigneVersionPlans.tsx, travaux.ts | **0 erreur** |
| Non exécutés | `tsc -b` complets, `npx vitest run` complet du Studio, test_vis40_rendu_dessin et test_image_photo (coupés par la charge de la VM), essais Unreal / navigateur |

## 5. Décisions restantes pour Albé (questions fermées)

- **D1 — Migration c2** : appliquez-vous `20261204120000_c2_options_chaine_rendus.sql` (éditeur SQL, réversible) AVANT
  l'essai, pour que l'essai par le site transmette vraiment la version des plans ? **Oui / Non (voie « Studio seul »)**
- **D4 — Fenêtres ajoutées au rendu** : les fenêtres ajoutées aux façades nues (6 sur la maison hexagonale) doivent-elles
  aussi figurer sur les **plans et l'IFC**, marquées « ajoutée pour l'éclairement » ? **Oui / Non (rendu et 3D seulement,
  comme aujourd'hui)** — et, si Non, faut-il proposer au client de les accepter dans son dessin ? **Oui / Non**
- **D6 — Style de façade** : quand un brief impose un style, la 3D du Studio doit-elle prendre **le même style que la
  machine de rendu** (`styleFacadeBrief`) ? **Oui / Non (le Studio garde son style ; écart possible 3D ↔ rendu)**
- **D8 — Valeurs PMR manquantes** : écrivez-vous au référentiel (`src/core/accessibilite/regles.ts`), avec leur source,
  (a) la variante de lit « 1,20 / 0,90 » (valeur du pied) ? **Oui (valeur + source) / Non**, (b) l'espace de manœuvre de
  porte DANS le logement ? **Oui / Non**, (c) hauteur ≥ 1,80 et ressaut de douche ? **Oui / Non**. Sans valeur, ces
  contrôles restent « non évalués » (rien n'est inventé).
- **D5-bis** : acceptez-vous (a) la nouvelle sonde § 3.1 ? **Oui / Non** ; (b) la régénération de la fixture § 3.3 ?
  **Oui / Non**.
- **D9** : la règle posée (aménagement s'il existe, sinon pièces nues dites, jamais de meuble inventé, pas d'habillage
  automatique dans une pièce nue) vous convient-elle ? **Oui / Non**
- Restent ouverts sans changement : D2 (commande `montrer-plan-visite` au site), D3 (constante de production), D7,
  vis35PoseDessin l. 206, transport du plan de visite Studio → site (SITE-CHAINE-2 § 2.3).

## 6. Ménage
Clones `$HOME/work/studio-film`, `$HOME/work/front-film`, fichiers de travail `$HOME/work/fv2-*` et `/tmp/fv2_*`
supprimés à la fin, après contrôle des branches renvoyées dans les deux dépôts Windows.

## 7. Suite — décisions EXPLICITES d'Albé du 07/12 (transmises par le coordinateur)

### 7.1 D5-bis — AUTORISÉ : sonde et fixture de `vis42PaquetPassages` (seules modifications de tests existants)
`tests/worker/vis42PaquetPassages.test.ts` l. 127 (commit 167a34e), **accord d'Albé du 07/12** :
```ts
// AVANT
      const dedans: [number, number] = [p.centre[0] - p.normale[0] * 0.125, p.centre[1] - p.normale[1] * 0.125];
// APRÈS
      // FILM-VISITE-2 (D5-bis, accord d'Albé du 07/12) : le centre d'un passage VIS-41 est côté pièce (contrat VIS-41) ; le mur
      // du corps est de +0,05 à +0,30 m le long de la normale → milieu de son épaisseur à +0,175 m.
      const dedans: [number, number] = [p.centre[0] + p.normale[0] * 0.175, p.centre[1] + p.normale[1] * 0.175];
```
Fixture `tests/worker/fixtures/vis42-paquet-passages.json` régénérée par `VIS42_ECRIRE=1` (commit fc27610, **accord
d'Albé du 07/12**) : passages `source` « vis41 », centre côté corps (4,155 ; 26,519), normale (0,8427 ; 0,5378),
largeur 1,843 ; R+1 à 2,80 m ; escalier de la tourelle 30 marches de 0,175 m (DALLES-1). `vis42PaquetPassages` : **3/3**.
`tests/worker` : **397 / 402, 5 échecs connus** (briefFormes, interieursImage, privatifs, vis35PoseDessin l. 206,
vis39TemoinFormeLibre).

**ARRÊT sur une conséquence (accord requis)** : `unreal/tests/test_vis42_passages.py` lit cette fixture et attend encore
les valeurs d'AVANT DALLES-1 → **3 échecs** depuis la régénération (7/7 avant) — test NON modifié. Correction proposée :
```python
# AVANT (l. 41, 47, 55)
        self.assertAlmostEqual(paquet[1]["y"] - paquet[0]["y"], 3.0, places=2)
        self.assertEqual((e["volume"], e["type"], e["marches"]), ("tourelle", "helicoidal", 32))
        self.assertTrue(any("escalier helicoidal dans tourelle : 32 marches" in l and "gabarit conforme" in l for l in lignes))
# APRÈS (hauteur d'étage 2,80 m et 30 marches, DALLES-1 décidée le 03/12)
        self.assertAlmostEqual(paquet[1]["y"] - paquet[0]["y"], 2.8, places=2)
        self.assertEqual((e["volume"], e["type"], e["marches"]), ("tourelle", "helicoidal", 30))
        self.assertTrue(any("escalier helicoidal dans tourelle : 30 marches" in l and "gabarit conforme" in l for l in lignes))
```
Si Albé refuse : `git revert fc27610` remet l'ancienne fixture (Python 7/7, `vis42PaquetPassages` échoue alors à la l. 164).

### 7.2 D9 — VALIDÉE telle quelle (aucun changement).

### 7.3 D4 — fenêtres ajoutées pour l'éclairement dans les plans 2D, l'IFC et le métré, MARQUÉES (commits 994c72d, b7394b4)
Règle : les documents lisent le **dessin + les fenêtres ajoutées** de la 3D et des rendus (`completerBaiesDuModele`,
identifiants `vis56-…`) ; les fenêtres **masquées** (VIS-79) restent sur les documents (c'est le dessin du client).
- `src/core/modele/baiesDuRendu.ts` : `dessinAvecBaiesAjoutees(m)`, `estBaieAjoutee(id)`, `ORIGINE_BAIE_AJOUTEE`
  (« ajoutée pour l'éclairement »). Texte de la pose — AVANT « … votre dessin n'est pas modifié et les plans ne les
  montrent pas … » ; APRÈS « … votre dessin n'est pas modifié ; les plans, l'IFC et le métré les montrent marquées
  « ajoutée pour l'éclairement » … ».
- `src/core/dessin/maquette.ts` : `OuvertureD.origine?: 'ajoutee-eclairement'` (champ facultatif nouveau).
- `src/core/plansModele/maquetteModele.ts` — AVANT `for (const ov of m.ouvertures) {` ; APRÈS
  `const avecAjouts = o.baiesAjoutees === false ? { modele: m, ajoutees: [] } : dessinAvecBaiesAjoutees(m); …
  for (const ov of avecAjouts.modele.ouvertures) {` + `...(estBaieAjoutee(ov.id) ? { origine: 'ajoutee-eclairement' } : {})`
  + note ; `LEGENDE_BAIES_AJOUTEES`.
- `src/core/dessin/vues/planNiveau.ts` : sur le **plan de niveau**, le mur reste plein ; la fenêtre ajoutée est figurée
  **en tirets** au droit du mur avec le repère **« F* »** (calque A-REPERES), côté pièce ; façades, coupes, IFC et 3D la
  montrent percée. `src/core/dessin/cotation/planNiveau.ts` : non cotée sur le plan de niveau. Pourquoi (mesuré) : percée
  et cotée sur le plan, elle faisait (1) passer le plan « villa_l » à une échelle sans cotes intérieures (`vis27PlansModele`)
  et (2) tomber la relecture de nos propres DXF (`importPlansAllerRetour` : contour du RDC à 16 points au lieu de 4, deux
  façades mesurées sur quatre) ; un repère de plus d'une lettre (« F. ajoutée … ») y était lu comme un nom de pièce. Avec
  les tirets et « F* » : ces suites restent vertes sans être modifiées.
- Dossier (`src/core/plansArchitecte/index.ts`) : légende « « F* » (tirets sur les plans de niveau) : fenêtre ajoutée pour
  l'éclairement … à valider ou à remplacer par vos fenêtres » dans les avertissements du dossier.
- IFC du dossier (`plansArchitecte/ifc.ts`) et export IFC du Studio (`bim/ifc4/ecriture.ts`, via `dessinPourDocuments`
  dans `BoutonExportIfc4.tsx` et la commande du registre) : chaque IfcWindow ajoutée porte
  **`Pset_Mimmoza` / `OrigineMenuiserie` = « ajoutée pour l'éclairement »**.
- Métré / DPGF (`bim/quantitatif/dessin.ts`, `accumulateur.ts`) : fenêtres (et volets) ajoutés en **lignes distinctes**
  « … — fenêtres ajoutées pour l'éclairement » (id `<lot>.<ouvrage>.<bâtiment>.<niveau>-ajoutee`, format BIM-01 respecté ;
  champ `niveau` inchangé). Les surfaces de murs restent nettes des seules baies du dessin (`bim01Quantitatif` l'exige,
  test existant) : ≈ 1,7 m² de mur par fenêtre ajoutée compté en plus, dit dans l'hypothèse de la ligne.
- **Versions pd1 : AUCUNE ne change avec D4** (empreinte calculée sur le dessin joint à la racine ; testé : version du
  dossier = version de la maquette 3D). Celles qui changent sont dues à D5-bis (§ 3.2) : dessins dont un passage VIS-41
  ouvre en plus une partie commune ≤ 2 m (maison hexagonale à tourelle des tests ; tout dessin réel de ce type, dont le
  projet d'Ascain s'il a une tourelle ou une aile enfoncée dans le corps).
Test nouveau `tests/filmVisite2FenetresAjoutees.test.ts` (5) : modèle des documents (rien retiré, ajouts = ceux de la 3D),
maquette marquée (option `baiesAjoutees: false` = avant), dossier (tirets, « F* », légende, `OrigineMenuiserie` × N,
version inchangée), métré (lignes distinctes, ids conformes, aire = aire des ajoutées), export IFC du Studio (N fenêtres
de plus, marquées, version inchangée). **5/5 ; sur l'ancien code : échec au chargement** (mesuré).
Suites relancées après D4 (vertes) : importPlans (11 fichiers, 131), vis27 18, vis26c 4, bim01Quantitatif 12, bim01Liens 5,
bim02 7, bim03 10, bim06 12, bim07 13, bim13 13, bim15 5, bimIfc4Conception 13, ifcSansNomsInternes 9, ifc1 15 (1 ignoré),
plansArchi1 13 (1 ignoré), plansArchi2 13, plansArchi3 10, vis44 13 (1 ignoré), vis35StudioDessin 16, vis56Chambres 13,
vis79 11, modeleUniqueD5 50, dessinF2 9, chaine4 8, chaine1VersionRendus 14, vis45 13, altitudeAffichage 2,
mppProjectGraphV2 8, lecturePlanD7a 29, vis59 7, vis63 10, vis81 10, vis42CoquePassages 10, geometrie1 4, filmVisite2* ;
**échecs identiques sur le code d'avant (mesurés)** : dessinD1Moteur 1, dessinD2Cotation 1, toituresF4 11,
bim09PlansArchitecte 1 (lisibilité du collectif R+4). tsc ciblé (15 fichiers, TypeScript 5.6.3 du dépôt) : **0 erreur**.

### 7.4 D1 — la migration c2 est déjà appliquée ; d'où venait mon erreur
Guide corrigé : voie complète directement, sans étape de migration, avec une requête en lecture seule
(`pg_get_functiondef(...) ilike '%version_plans%'`, idem `sequence_film`, `plan_visite`, et la contrainte `type` de
`studio_jobs`). **Pourquoi j'avais écrit que la base refusait `version_plans`** : je n'ai jamais interrogé la base (aucun
accès dans cette mission) ; j'ai repris l'état écrit dans les documents — PLAN-MISE-EN-PRODUCTION-10 (étape 1 :
« Attendu : false (migration c2 non appliquée) »), INTEGRATION-10 (« la migration c2 reste non appliquée »), la synthèse de
la mission (« migration … NON appliquée ») et le commentaire de `optionsChaine.ts` (« la base refuse aujourd'hui toute clé
d'options inconnue »). Ce n'était ni une autre fonction ni une autre contrainte : un **constat ancien** (04–07/12) repris
comme actuel, sans vérification. Le commentaire de `optionsChaine.ts` (site) est donc périmé ; il n'est pas modifié ici.

### 7.5 `test_vis42_passages.py` aligné sur DALLES-1 — **accord EXPLICITE d'Albé du 07/12** (commit 8ecb37f)
Seule modification de test existant couverte par cet accord : `unreal/tests/test_vis42_passages.py` (l. 41, 47, 55).
```python
# AVANT
        self.assertAlmostEqual(paquet[1]["y"] - paquet[0]["y"], 3.0, places=2)
        self.assertEqual((e["volume"], e["type"], e["marches"]), ("tourelle", "helicoidal", 32))
        self.assertTrue(any("escalier helicoidal dans tourelle : 32 marches" in l and "gabarit conforme" in l for l in lignes))
# APRÈS
        self.assertAlmostEqual(paquet[1]["y"] - paquet[0]["y"], 2.8, places=2)  # FILM-VISITE-2 : DALLES-1 (accord d'Albé du 07/12)
        self.assertEqual((e["volume"], e["type"], e["marches"]), ("tourelle", "helicoidal", 30))  # FILM-VISITE-2 : DALLES-1 (accord d'Albé du 07/12)
        self.assertTrue(any("escalier helicoidal dans tourelle : 30 marches" in l and "gabarit conforme" in l for l in lignes))
```
Résultats : `test_vis42_passages.py` **7/7** ; `tests/worker` **397 / 402** (47 fichiers ; les 5 échecs connus :
briefFormes, interieursImage, privatifs, vis35PoseDessin l. 206, vis39TemoinFormeLibre). L'arrêt du § 7.1 est levé.

## Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech « Mon petit promoteur »). Mission FILM-VISITE-2 (07/12/2026). Rien de poussé,
déployé, migré ; aucun secret ; aucun test existant modifié ; copilot-chat non touché.
STUDIO film-visite-2 (depuis mpp-integration-13 e0f81a3) :
  0a792b4 D9 — unreal/mimmozia/interieurs_studio.py meta_pour_vues : interieurs.json (aménagement, meubles certifiés)
    prime tel quel ; sinon pièces du dessin (modele-interieurs.json, même pd1) SANS meuble, fenêtres du glb reprises,
    phrase « Pièces nues … (règle « photoréaliste ou rien ») » ; image_photo.py (composer, _poser_temoin_image) et
    film_temoin.py l'utilisent ; habillage VIS-52 jamais posé dans une pièce nue. Test
    unreal/tests/test_film_visite2_pieces_nues.py 12/12 (12 échecs sur l'ancien code).
  ef27e1d D5-bis — src/core/modele/passagesDuDessin.ts passageVis41Trou : largeur publiée d'un passage VIS-41 = trou
    réel (bande ∪ partie commune ouverte : 1,843 m maison hexagonale, mode mur_commun_ouvert) ; découpes inchangées ;
    empreinte pd1 des dessins concernés modifiée (refaire leur dossier de plans). Test tests/filmVisite2PassageAuNu
    3/3 (3 échecs avant). vis42PaquetPassages : l.146 passe ; l.130 (sonde → centre + normale × 0,175) et l.164
    (fixture, VIS42_ECRIRE=1) = TEST périmé, corrections proposées au journal, NON faites (accord d'Albé).
SITE film-visite-2 (depuis mpp-integration-13 ebef6aaf) : 330260faa — optionsChaine.ts essaiLocalChaineActif /
  chaineRendusOptionsActives (vrai seulement si DEV vrai, PROD non vrai ET VITE_CHAINE_RENDUS_ESSAI_LOCAL=1) ;
  défauts de etatVersionAvantLancement et optionsDuTravailChaine ; CHAINE_RENDUS_OPTIONS_ACTIVES reste false.
  Test filmVisite2EssaiLocal.test.ts 5/5.
SUITE (décisions d'Albé du 07/12) — Studio 167a34e + fc27610 : sonde vis42 l.127 (+0,175) et fixture régénérée
  (accord) → tests/worker 397/402 (5 connus) ; unreal/tests/test_vis42_passages.py aligné sur DALLES-1
  (2,80 m, 30 marches ; accord d'Albé du 07/12, commit 8ecb37f) → 7/7. D9 validée. D4 994c72d + b7394b4 :
  fenêtres ajoutées (vis56-…) dans plans (tirets + « F* », mur plein, non cotées), façades/coupes/IFC (percées,
  Pset_Mimmoza.OrigineMenuiserie), métré (lignes « -ajoutee » distinctes) ; aucune pd1 ne change avec D4 ; test
  tests/filmVisite2FenetresAjoutees 5/5. D1 : migration déjà appliquée ; guide corrigé (requête de contrôle).
TESTS — Studio : nouveaux 20/20 ; Python touchés verts (test_vis42_passages 7/7) ; vitest touchés verts
  (échecs antérieurs identiques) ; tests/worker 397/402 (5 connus) ;
  tsc ciblé 0. Site : front 233/236 fichiers, 1 643 OK, 0 échec (3 fichiers lents non conclus, hors périmètre) ;
  tsc ciblé 0.
GUIDE D'ESSAI — C:\Users\maigr\Dev\_mimmoza-agents\essai-chaine-c2\GUIDE.md (Ascain : plans pd1 → 3D → image →
  plan de visite → film 30 s ; .env.development.local ; worktrees ; contrôles ; retour arrière).
À DÉCIDER (Albé) — D6 style du brief dans la 3D du Studio ; D8 valeurs
  PMR (lit 1,20/0,90, manœuvre de porte dans le logement, douche).
```
