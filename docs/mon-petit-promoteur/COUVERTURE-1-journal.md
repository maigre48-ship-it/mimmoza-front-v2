# COUVERTURE-1 — page de couverture du dossier de financement (journal)

Dates : 04/12/2026 (début), interrompu par la limite d'usage, repris et terminé le 07/12/2026.
Branche `couverture-1`, créée depuis `main` (3011492e). Clone de travail VM `~/work/front-couverture` (clone `--shared`
de `~/work/front` avec lecture partielle : `public/textures/` et `supabase/scripts/` non extraits, car le disque de la VM
était plein — sans effet sur la branche). Rien poussé, rien déployé, aucune migration, aucun secret, aucun paquet
installé. `supabase/functions/copilot-chat/` n'est PAS modifié. Les images originales d'Albé ne sont pas modifiées.

## 1. Ce qui est livré

Demande d'Albé : « Pour le dossier banque il faut aussi une page de couverture avec ces images si on n'a pas fait de
visuel du projet. »

- Le **dossier de financement** (PDF et Word) commence désormais par une **page de couverture** :
  « DOSSIER DE FINANCEMENT », nom du projet, adresse (saisie par l'utilisateur, sinon « non renseignée »), commune
  (département), référence cadastrale (seulement si connue), « Édition du JJ/MM/AAAA », « Établi avec Mimmoza ».
  **Aucun prix, aucun chiffre clé** sur la couverture (ce n'était pas la convention du dossier).
- **Image de couverture** :
  1. le projet a un **vrai visuel** (image d'un bloc `galerie_images` / `galerie_variantes` = fichier réel du projet,
     ex. rendu du Studio) → il est utilisé, avec sa légende habituelle : « Rendu du projet — non contractuel » (rendu)
     ou « Image d'inspiration — non contractuelle » (si le projet n'a qu'une image d'inspiration). Un rendu passe
     toujours avant une image d'inspiration ;
  2. sinon → **illustration générique** choisie automatiquement selon le programme, avec la mention discrète mais
     lisible **« Illustration — ne représente pas le projet »** (étiquette blanche en bas à droite de l'image dans le PDF ;
     ligne en italique sous l'image dans le Word) ;
  3. le vrai visuel ne peut pas être lu au moment de l'export (stockage indisponible) → repli sur l'illustration
     générique, **avec** la mention ; aucune illustration lisible → couverture typographique sans image ni mention.
- La **brochure** est inchangée (elle a déjà sa couverture typographique violette / rendu du projet).
- **Écran** : le dossier banque n'a pas d'aperçu à l'écran (seulement les boutons de téléchargement de
  `DocumentsProjet.tsx`) ; rien à modifier côté écran.

### Choix automatique de l'illustration (déterministe, `choisirIllustration`)

Textes lus : nom du projet (`DonneesProjet.titre`), titre du bilan, et éventuellement un texte de programme saisi.
Nombres lus : nombre de logements du programme du bilan, nombre de niveaux de l'enveloppe du règlement lu. Premier critère
rempli, dans cet ordre :

| Ordre | Indice (sans accents, sans casse) | Illustration |
|---|---|---|
| 1 | haussmannien, immeuble de ville / ancien / existant, bâti ancien, réhabilitation, rénovation, restructuration, reconversion, transformation, surélévation | immeuble de ville (`couverture-immeuble-ville.jpg`) |
| 2 | mitoyen(nes), maisons de ville / accolées / en bande / groupées / jumelées | maisons mitoyennes |
| 3 | lotissement, lots à bâtir, maison(s) individuelle(s), pavillon, maison(s) | maisons individuelles à tuiles |
| 4 | résidence, îlot, plusieurs bâtiments, « 2 à 9 / deux à six bâtiments », « bâtiments A et B » | résidence en U avec jardin |
| 5 | collectif (mot collectif / immeuble / appartements / logements, ou programme de plus d'un logement au bilan) : « petit collectif », « R+0 à R+2 », ou règlement limité à 3 niveaux | petit collectif à toitures végétalisées |
| 5 bis | collectif, autres cas | collectif à balcons |
| 6 | inconnu (aucun indice) | collectif à balcons |

Point à décider par Albé : selon sa règle, le mot « résidence » donne la résidence en U ; or beaucoup de programmes
collectifs d'un seul bâtiment s'appellent « Résidence … ». Changer la règle = déplacer `RE_RESIDENCE` après le collectif
dans `couverture.ts` (une ligne) et adapter le test correspondant.

### Choix par l'utilisateur

Il n'existe **pas encore** d'option simple pour le dossier banque (le formulaire « Compléter la brochure » ne sert qu'à la
brochure ; son champ **Adresse** est en revanche repris sur la couverture du dossier). Le module est prêt :
`couvertureDossierBanque(d, edite, { illustration: 'maisons_mitoyennes' })` remplace le choix automatique (jamais le vrai
visuel du projet). Option proposée (non faite) : dans `DocumentsProjet.tsx`, une petite liste « Image de couverture du
dossier : automatique / immeuble de ville / collectif à balcons / petit collectif / résidence / maisons mitoyennes /
maisons individuelles », enregistrée dans le `localStorage` comme les compléments de la brochure, transmise à
`exporterDossierProjet` puis à `couvertureDossierBanque`.

## 2. Images (dossier public du site)

Optimisées avec Pillow 12.3 (déjà présent dans la VM), sans redimensionnement (1055 × 1491), JPEG qualité 86, 4:4:4, non
progressif (jsPDF et docx), dans `public/illustrations/couverture/` :

| Original (Albé, `_mimmoza-agents/couverture-brochure/`) | Fichier | Taille |
|---|---|---|
| Maquette blanche et prévisionnels bleu gris.png | `couverture-collectif-balcons.jpg` | 219 Ko |
| Maquette d'immeuble et dossier financier.png | `couverture-immeuble-ville.jpg` | 223 Ko |
| Maquette immobilière et dossier financier-2.png | `couverture-maisons-mitoyennes.jpg` | 242 Ko |
| Maquette immobilière et dossier financier.png | `couverture-petit-collectif-vegetalise.jpg` | 229 Ko |
| Maquette résidentielle et dossier financier-1.png | `couverture-residence-jardin.jpg` | 247 Ko |
| Maquette résidentielle et plan de financement.png | `couverture-maisons-individuelles.jpg` | 293 Ko |

Contenu vérifié en regardant chaque image (planche contact).

## 3. Fichiers

Nouveaux : `src/spaces/copilot/rendu/export/couverture.ts` (module pur : choix, modèle, textes),
`couverturePdf.ts` (dessin jsPDF), `couvertureWord.ts` (section docx), `couverture.test.ts` (9 tests), les 6 JPEG, ce
journal. Modifiés (insertion minimale, pour faciliter la fusion avec `chat-qualite-1`) :

**`documentExport.ts`** — AVANT :
```ts
import { dateFr, grouper } from './etudeMarcheDocument.ts';
…
  readonly nomFichier: string;
}
```
APRÈS :
```ts
import { dateFr, grouper } from './etudeMarcheDocument.ts';
import type { CouvertureDocument } from './couverture.ts';
…
  readonly nomFichier: string;
  /** COUVERTURE-1 : page de couverture (dossier de financement) ; absente = pas de couverture. */
  readonly couverture?: CouvertureDocument;
}
```

**`dossierBanque.ts`** (2 lignes ajoutées) — AVANT :
```ts
import { documentDepuisBloc } from './etudeMarcheDocument.ts';
…
    nomFichier: `dossier-financement-${nomFichierSur(titreProjet)}-${editeLe.slice(0, 10)}`,
  };
```
APRÈS :
```ts
import { documentDepuisBloc } from './etudeMarcheDocument.ts';
import { couvertureDossierBanque } from './couverture.ts';
…
    nomFichier: `dossier-financement-${nomFichierSur(titreProjet)}-${editeLe.slice(0, 10)}`,
    couverture: couvertureDossierBanque(d, editeLe),
  };
```

**`documentExportPdf.ts`** — AVANT :
```ts
import type { DocumentExport, ImageResolue } from './documentExport.ts';
…
  // En-tête
…
  for (let p = 1; p <= total; p++) {
```
APRÈS :
```ts
import type { DocumentExport, ImageResolue } from './documentExport.ts';
import { ID_IMAGE_COUVERTURE } from './couverture.ts';
import { dessinerCouverturePdf } from './couverturePdf.ts';
…
  // COUVERTURE-1 : page de couverture (dossier de financement), puis le corps commence page 2.
  if (d.couverture) { dessinerCouverturePdf(doc, d.couverture, images.get(ID_IMAGE_COUVERTURE)); doc.addPage(); }

  // En-tête
…
  for (let p = d.couverture ? 2 : 1; p <= total; p++) {
```

**`documentExportWord.ts`** — AVANT :
```ts
    sections: [{
```
APRÈS (+ 2 imports `ID_IMAGE_COUVERTURE`, `sectionCouvertureWord`) :
```ts
    sections: [...(d.couverture ? [sectionCouvertureWord(d.couverture, images.get(ID_IMAGE_COUVERTURE))] : []), {
```

**`exporterDossierProjet.ts`** — AVANT :
```ts
async function lireImage(media: RefMedia): Promise<ImageResolue | null> {
  const url = await resoudreMediaSupabase(media);
  if (!url) return null;
  try {
…
  const d = nature === 'dossier_banque' ? dossierBanqueDepuisProjet(donnees, edite) : brochureDepuisProjet(donnees, edite, complements);
  const images = await imagesDu(d);
```
APRÈS :
```ts
async function lireImage(media: RefMedia): Promise<ImageResolue | null> {
  const url = await resoudreMediaSupabase(media);
  return url ? lireImageUrl(url) : null;
}

/** COUVERTURE-1 : même lecture pour une URL déjà connue (illustration générique du dossier public du site). */
async function lireImageUrl(url: string): Promise<ImageResolue | null> {
  try {
…
  let d = nature === 'dossier_banque' ? dossierBanqueDepuisProjet(donnees, edite) : brochureDepuisProjet(donnees, edite, complements);
  const images = await imagesDu(d);
  // COUVERTURE-1 : visuel réel du projet, sinon (ou s'il est illisible) illustration générique AVEC sa mention.
  if (d.couverture) {
    let c = couvertureDossierBanque(donnees, edite, { adresse: complements.adresse });
    let img = c.image.source === 'projet' ? await lireImage(c.image.media) : null;
    if (!img) { c = couvertureSansVisuel(c); img = c.image.source === 'illustration' ? await lireImageUrl(c.image.chemin) : null; }
    if (img) images.set(ID_IMAGE_COUVERTURE, img);
    d = { ...d, couverture: c };
  }
```
(+ import `couvertureDossierBanque, couvertureSansVisuel, ID_IMAGE_COUVERTURE`).

Fusion avec `chat-qualite-1` : seuls points communs possibles = l'import et la ligne `couverture:` de `dossierBanque.ts`
(conflit trivial si l'autre branche touche les mêmes lignes : garder les deux).

## 4. Tests exécutés (VM, 07/12/2026)

`couverture.test.ts` — **9 / 9** :
1. choix : 16 libellés → chaque type (ville ×4, mitoyennes ×3, individuelles ×3, résidence ×2, petit collectif ×2,
   collectif ×2) ;
2. logements du bilan et niveaux du règlement ; inconnu → collectif à balcons ; niveaux seuls sans collectif → inconnu ;
   maison > logements ; réhabilitation > tout ;
3. déterministe (deux appels → résultat identique), indices relus, texte saisi, choix utilisateur pour les 6 clés ;
4. vrai visuel préféré (même si un choix d'illustration est donné), rendu avant inspiration, légende habituelle, jamais
   la mention générique ; repli `couvertureSansVisuel` → illustration AVEC la mention ;
5. illustration générique : mention exacte ; 6 fichiers JPEG existants, ≤ 300 Ko, noms ASCII ;
6. textes : titre, nom, adresse, commune (64), référence cadastrale si connue, date, « Établi avec Mimmoza » ; aucun
   « € », « % », « m² », « marge », « prix », « chiffre d'affaires » ;
7. dossier banque : couverture = page 1 du PDF (une page de plus, texte « DOSSIER DE FINANCEMENT », mention, image,
   pas de pied de page « 1 / n », pied « 2 / n ») et tête du Word (mention, image `word/media/`, avant « 1. Synthèse ») ;
   brochure sans couverture de dossier ;
8. vrai visuel : « Rendu du projet » dans le PDF et le Word, jamais « Illustration » ; Word sans image → couverture
   typographique sans mention ;
9. export navigateur : lecture du visuel, repli, illustration, adresse saisie (lecture du source).
Contre-épreuve : en supprimant l'écriture de la mention dans `couverturePdf.ts`, les tests 7 et 8 échouent (vérifié,
fichier rétabli).

Non-régression : `dossierBanque.test.ts` + `brochure.test.ts` + `couverture.test.ts` : **27 / 27**.
Front complet (les 222 fichiers de `npm test`, lancés par lots dans la VM car un seul appel est limité à ~2 min) :
**1571 réussis, 0 échec**, 1 test ignoré (déjà ignoré dans `main`). Quatre fichiers sont lents dans la VM
(`conceptionLogique` 144 s, `chiffrageBilanChat` 133 s, `rapportExport` 154 s, `responseExport` 72 s) : tous verts.
Aucun test existant modifié.

tsc ciblé (`tsconfig.app.json` + `noUnusedLocals`, `noUnusedParameters`, types `node`, sur les 4 nouveaux fichiers, les
5 fichiers modifiés, `dossierBanque.test.ts` et `DocumentsProjet.tsx`) : **rc 0, 0 erreur** (configuration temporaire
retirée). ESLint : non exécuté (VM lente) — à lancer sous Windows.

## 5. Aperçus à regarder

`C:\Users\maigr\Dev\_mimmoza-agents\apercus-couverture-dossier\` (projets FICTIFS, dossier complet de 7 pages, couverture
en page 1) :
- `couverture-1-immeuble-de-ville.pdf` / `.docx` / `-page1-1.png` — « Réhabilitation d'un immeuble de ville » →
  illustration haussmannienne + mention ; `-page2-2.png` = 1re page intérieure ;
- `couverture-2-maisons-mitoyennes.pdf` / `.docx` / `-page1-1.png` / `-word-page1-1.png` (Word converti par LibreOffice)
  — « Quatre maisons mitoyennes » → maisons mitoyennes + mention ;
- `couverture-3-vrai-visuel-simule.pdf` / `.docx` / `-page1-1.png` — « Résidence des Tilleuls » AVEC un visuel du projet
  simulé (image d'essai paysage dessinée pour l'occasion, marquée « RENDU SIMULÉ POUR ESSAI ») → visuel montré entier,
  légende « Rendu du projet — non contractuel », pas de mention d'illustration.

Non vérifié : l'export réel dans un navigateur (lecture de l'illustration depuis `/illustrations/couverture/…` et du visuel
depuis le stockage) — à essayer par Albé après fusion.

## 6. Vérifier sous Windows (PowerShell)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline main..couverture-1
git diff --stat main couverture-1
git worktree add ..\mimmoza-couverture-verif couverture-1
cd ..\mimmoza-couverture-verif
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/couverture.test.ts src/spaces/copilot/rendu/export/dossierBanque.test.ts src/spaces/copilot/rendu/export/brochure.test.ts
npm test
npx tsc -p tsconfig.app.json --noEmit
Start-Process "C:\Users\maigr\Dev\_mimmoza-agents\apercus-couverture-dossier\couverture-1-immeuble-de-ville.pdf"
cd ..\mimmoza-front-v2
git worktree remove ..\mimmoza-couverture-verif
```

## 7. Mise en ligne

Rien n'est en ligne. À fusionner dans la prochaine intégration (avec `chat-qualite-1` : voir § 3), puis construction et
déploiement habituels du site (Vercel). Aucune fonction Supabase, aucune migration.

## 8. Récapitulatif pour Codex

```
Projet Mimmoza (front React/Vite, dépôt mimmoza-front-v2). Branche locale `couverture-1` (depuis main 3011492e), 4 commits,
non poussée. Objet : page de couverture du DOSSIER DE FINANCEMENT (dossier banque) en PDF (jsPDF) et Word (docx).
- Nouveaux : src/spaces/copilot/rendu/export/couverture.ts (pur : choisirIllustration, indicesProgramme,
  couvertureDossierBanque, couvertureSansVisuel, visuelDuProjet, textesCouverture), couverturePdf.ts
  (dessinerCouverturePdf), couvertureWord.ts (sectionCouvertureWord), couverture.test.ts (9 tests) ;
  public/illustrations/couverture/couverture-{immeuble-ville,collectif-balcons,petit-collectif-vegetalise,
  residence-jardin,maisons-mitoyennes,maisons-individuelles}.jpg (≤ 300 Ko).
- Modifiés (insertion minimale) : documentExport.ts (champ optionnel `couverture`), dossierBanque.ts (ligne
  `couverture: couvertureDossierBanque(d, editeLe)`), documentExportPdf.ts (couverture page 1, pied de page dès la page 2),
  documentExportWord.ts (section de couverture en tête), exporterDossierProjet.ts (lecture du visuel du projet, sinon de
  l'illustration ; adresse saisie dans « Compléter la brochure » reprise).
- Règles : vrai visuel du projet d'abord (rendu > inspiration), légende « Rendu du projet — non contractuel » ; sinon
  illustration générique choisie de façon déterministe (ville/ancien/réhab → haussmannien ; mitoyennes ; maisons
  individuelles/lotissement ; résidence/plusieurs bâtiments → U ; petit collectif ou R+2 max → végétalisé ; collectif ou
  inconnu → balcons) AVEC la mention « Illustration — ne représente pas le projet ». Aucun chiffre sur la couverture.
- Tests : couverture 9/9 ; dossierBanque+brochure+couverture 27/27 ; front complet 1571 réussis, 0 échec ; tsc ciblé 0.
- À décider : « résidence » dans un nom de programme → résidence en U (règle d'Albé appliquée telle quelle) ; option
  d'interface pour choisir l'image (non faite, décrite § 1 du journal).
- Brochure et supabase/functions/copilot-chat/ non touchés.
```
