# BROCHURE-2 — brochure commerciale de promoteur (VEFA), PDF et Word (journal)

Date : 03/12/2026. Branche `brochure-2`, créée depuis `dossier-banque-1` (tête b2e14248), clone de travail de la VM
`~/work/front-brochure`. Rien poussé, rien déployé, aucune migration, aucun secret, aucun paquet installé (jsPDF et docx
déjà utilisés par l'étude de marché et le dossier banque), aucun appel réseau. `supabase/functions/copilot-chat/` et le
Studio ne sont PAS modifiés ; le dossier banque (`dossierBanque.ts`, `documentExportPdf.ts`, `documentExportWord.ts`) non
plus.

## 1. Ce qui change

Avant : la « brochure » était une fiche technique (tableaux, « non renseignée » partout, cadre pointillé « emplacement
prévu » quand il n'y avait pas d'image, mise en page du dossier banque).

Après : une brochure de promoteur, A4 portrait, en PDF et en Word :

1. **Couverture** — le premier « rendu du projet » (jamais une image d'inspiration) en grand (190 mm de haut, recadré),
   bandeau nuit-violet avec sur-titre « PROGRAMME NEUF · VILLEFICTIVE (64) », nom du programme, accroche ; sans rendu du
   projet : couverture typographique (dégradé indigo → nuit de la charte, cercles décoratifs abstraits, aucune image).
   Accroche construite seulement avec les faits connus : « 16 logements neufs du T2 au T4 à Villefictive. » ;
   « Environ 10 logements neufs à Villefictive. » si le nombre vient de l'estimation du moteur.
2. **Le programme** — chiffres clés en encadrés (logements, SHAB totale « env. » si ratio par défaut, typologies,
   livraison si saisie), texte aéré, « Logements vendus en VEFA ».
3. **Les logements** — typologies en CARTES (bandeau violet T2 / T3…, nombre, surfaces, « à partir de … € ») SEULEMENT si
   saisies par l'utilisateur ; sinon, prix moyen au m² seulement s'il vient de l'utilisateur (hypothèse `prixVenteEurM2`
   de provenance `utilisateur`) ; une grille de prix saisie l'emporte sur le prix moyen.
4. **Situation** (« Vivre à Villefictive ») — commune (département), adresse et quartier s'ils sont saisis ;
   « À proximité » : l'équipement le plus proche de chaque catégorie, repris de `get_equipements_proches` (BPE INSEE)
   SEULEMENT si la recherche était centrée sur la parcelle ou un point, distances à vol d'oiseau, source citée. Aucun plan
   de situation (aucune carte statique dans les données) : rien n'est dessiné.
5. **Les prestations** — seulement si saisies (deux colonnes).
6. **Galerie** — visuels réels du projet, légende + nature (« Rendu du projet — non contractuel » / « Image
   d'inspiration — non contractuelle ») ; titre « Ambiances » si toutes sont des inspirations.
7. **Contact** (« Information et vente ») si saisi, puis **Mentions légales** (contenu juridique conservé : non
   contractuel, surfaces indicatives, prix hors frais de notaire, images d'inspiration, état des risques art. L. 125-5
   C. env., VEFA art. L. 261-1 et s. CCH) et colophon « Brochure établie le … avec Mimmoza ».
8. En-tête (nom du programme) et pied de page (« … — document non contractuel », pagination) sauf sur la couverture.

**Version publique** : toute rubrique sans donnée est MASQUÉE (jamais « non renseignée », jamais d'emplacement vide).
**Récapitulatif utilisateur** (dans l'interface, sous les boutons, jamais dans le document) : « Brochure prête : les
rubriques sans information sont masquées. Pour une brochure complète, il manque l'adresse du programme, … Complétez-les
avec « Compléter la brochure », puis téléchargez-la de nouveau. » Le bouton « Compléter la brochure » ouvre un
formulaire (nom, adresse, quartier, livraison, typologies et prix une ligne par typologie, prestations, contact) ; la
saisie reste dans le navigateur (`localStorage`, clé par conversation). Un superlatif SAISI par l'utilisateur
(« exceptionnelle », « idéal »…) est signalé dans le récapitulatif, jamais réécrit en silence.

## 2. Principes de mise en page et de texte

- Charte du site : violet `#6d5dfc`, `#5b4bd6`, indigo `#4338ca`, encre `#0f172a`, gris `#5b5f78` (CSS du copilot),
  fond lavande `#f4f2ff`, nuit `#1e1b4b`. Titres Helvetica gras 21 pt, sur-titres en capitales espacées violettes, filet
  violet 16 mm ; accroche en Times italique ; corps 10,5 pt, interligne aéré ; marges 18 mm.
- Typographie française (`typoFr`) : apostrophe ’, élision « de » + voyelle (« de environ » → « d’environ »), espace
  insécable avant « : ; ! ? », entre nombre et « € m² % m km », après « L. », « art. », « n° » devant un nombre ;
  milliers « 1 020 m² » ; guillemets « » ; idempotente.
- Police du PDF : texte passé par `textePdf` en CONSERVANT l'espace insécable (U+00A0, jeu WinAnsi) — un test vérifie
  qu'aucun caractère des textes de la brochure ne disparaît ; aucun « Σ » ni symbole hors police n'est utilisé.
- Aucune donnée interne : la brochure ne lit ni marge, ni coûts, ni recettes, ni foncier, ni scénarios (test).
- Liste noire de superlatifs (`SUPERLATIFS_INTERDITS`) : exceptionnel, idéal, unique, prestigieux, luxueux, rare,
  privilégié, haut de gamme, premium, de standing, havre de paix, écrin…

## 3. Fichiers

Nouveaux :

| Fichier | Rôle |
|---|---|
| `src/spaces/copilot/rendu/export/brochurePdf.ts` | rendu PDF (jsPDF) du `ModeleBrochure` : couverture, cartes, encadrés, galerie recadrée (clip), pieds de page |
| `src/spaces/copilot/rendu/export/brochureWord.ts` | rendu Word (docx) du même modèle, même ordre (tableaux ombrés pour encadrés et cartes) |
| `src/spaces/copilot/rendu/export/brochure.test.ts` | 10 tests (§ 4) |

Modifiés (AVANT → APRÈS) :

### `src/spaces/copilot/rendu/export/brochure.ts` (réécrit)

AVANT (cœur du fichier) :
```ts
export function brochureDepuisProjet(d: DonneesProjet, editeLe: string): DocumentExport {
  ...
  const loc: string[][] = [
    ['Commune', commune ? `${commune}${d.parcelle?.insee ? ` (${d.parcelle.insee.slice(0, 2)})` : ''}` : NON_RENSEIGNE],
    ['Adresse', NON_RENSEIGNE],
    ['Terrain', d.parcelle?.surfaceM2 ? `${m2(d.parcelle.surfaceM2)} (surface cadastrale)` : NON_RENSEIGNE],
  ];
  ...
  tp.push({ type: 'tableau', tete: ['Typologie', 'Surface habitable', 'Prix indicatif'], lignes: [['Répartition T1 à T5', NON_RENSEIGNE, NON_RENSEIGNE]] });
  ...
    vis.push({ type: 'visuel', id: 'emplacement-perspective', legende: 'Emplacement prévu pour la perspective du projet (aucun visuel produit à ce jour)', media: null });
  ...
  sections.push({ titre: 'Contact', elements: [{ type: 'paragraphe', texte: 'Coordonnées du commercialisateur : non renseignées.' }] });
  ...
    mention: 'Brochure préparée avec Mimmoza à partir des données du projet. Les informations « non renseignées » sont à compléter avant toute diffusion.',
```
APRÈS (API) :
```ts
export const SUPERLATIFS_INTERDITS: readonly string[] = [ 'exceptionnel', 'idéal', 'unique', 'prestigieux', … ];
export const superlatifDans = (t: string): string | null => …;
export function typoFr(brut: string): string { … }                       // typographie française, idempotente
export interface ComplementsBrochure { nomProgramme?, adresse?, quartier?, livraison?, typologies?, prestations?, contact? }
export function typologiesDepuisTexte(texte: string): TypologieSaisie[]  // « T2 : 6 logements, 42 à 46 m², à partir de 189 000 € »
export function modeleBrochure(d: DonneesProjet, editeLe: string, c: ComplementsBrochure = {}): ModeleBrochure
export function recapitulatifBrochure(m): string | null                  // INTERFACE seulement
export function brochureDepuisProjet(d: DonneesProjet, editeLe: string, c: ComplementsBrochure = {}): DocumentExport
//   → sections présentes seulement si renseignées : Le programme, Situation, Typologies et prix, Prestations, Visuels,
//     Contact, Mentions légales ; `manques` = libellés pour l'interface ; mention = colophon (plus de « non renseignées »).
```

### `src/spaces/copilot/rendu/export/donneesProjet.ts`

AVANT :
```ts
  readonly visuels: readonly ImageProjet[];
}
```
APRÈS :
```ts
  readonly visuels: readonly ImageProjet[];
  /** BROCHURE-2 : équipements à proximité (BPE), facultatif. */
  readonly equipements?: EquipementsProjet | null;
}
```
AVANT :
```ts
export interface MessageProjet extends MessageSource {
  readonly createdAt?: string;
```
APRÈS :
```ts
export interface MessageProjet extends MessageSource {
  /** BROCHURE-2 : identifiant du message (clé locale des compléments de la brochure). */
  readonly id?: string;
  readonly createdAt?: string;
```
AVANT :
```ts
        if (b) marche = b;
      } else if (tc.name === 'calculer_bilan_financier') {
```
APRÈS :
```ts
        if (b) marche = b;
      } else if (tc.name === 'get_equipements_proches') {
        const e = equipementsDepuisSortie(tc.output);
        if (e) equipements = e;
      } else if (tc.name === 'calculer_bilan_financier') {
```
AVANT :
```ts
  return { titre, parcelle, urbanisme, urbanismeSources, urbanismeMention, marche, bilan, syntheseFinanciere: synthese, visuels: [...visuels.values()] };
```
APRÈS :
```ts
  return { titre, parcelle, urbanisme, urbanismeSources, urbanismeMention, marche, bilan, syntheseFinanciere: synthese, visuels: [...visuels.values()], equipements };
```
(+ types `EquipementProche`, `EquipementsProjet`, fonction pure `equipementsDepuisSortie` : null si erreur, vide ou
recherche au centre de la commune ; « via OpenDataSoft » retiré de la source affichée.)

### `src/spaces/copilot/rendu/export/exporterDossierProjet.ts`

AVANT :
```ts
export async function exporterDossierProjet(nature: NatureDocumentProjet, format: 'pdf' | 'docx', messages: readonly MessageProjet[]): Promise<DocumentExport> {
  const donnees = donneesProjetDepuisConversation(messages);
  const edite = new Date().toISOString().slice(0, 10);
  const d = nature === 'dossier_banque' ? dossierBanqueDepuisProjet(donnees, edite) : brochureDepuisProjet(donnees, edite);
  const images = await imagesDu(d);
  if (format === 'pdf') {
```
APRÈS :
```ts
export async function exporterDossierProjet(nature: NatureDocumentProjet, format: 'pdf' | 'docx', messages: readonly MessageProjet[], complements: ComplementsBrochure = {}): Promise<DocumentExport> {
  const donnees = donneesProjetDepuisConversation(messages);
  const edite = new Date().toISOString().slice(0, 10);
  const d = nature === 'dossier_banque' ? dossierBanqueDepuisProjet(donnees, edite) : brochureDepuisProjet(donnees, edite, complements);
  const images = await imagesDu(d);
  if (nature === 'brochure') {
    const m = modeleBrochure(donnees, edite, complements);
    if (format === 'pdf') {
      const { construirePdfBrochure } = await import('./brochurePdf');
      telecharger(construirePdfBrochure(m, images).output('blob'), `${m.nomFichier}.pdf`);
      return d;
    }
    const [{ construireWordBrochure }, { Packer }] = await Promise.all([import('./brochureWord'), import('docx')]);
    telecharger(await Packer.toBlob(construireWordBrochure(m, images)), `${m.nomFichier}.docx`);
    return d;
  }
  if (format === 'pdf') {
```

### `src/spaces/copilot/components/DocumentsProjet.tsx`

AVANT :
```tsx
export function DocumentsProjet({ messages }: { readonly messages: readonly MessageProjet[] }) {
  const exploitable = useMemo(() => projetExploitable(donneesProjetDepuisConversation(messages)), [messages]);
  ...
      const d = await exporterDossierProjet(nature, format, messages);
      if (d.manques.length) setInfo(`${LIBELLES[nature]} : ${d.manques.length} donnée(s) non renseignée(s), listées dans le document.`);
  ...
      {info && <span role="status">{info}</span>}
    </div>
```
APRÈS :
```tsx
export function DocumentsProjet({ messages }: { readonly messages: readonly MessageProjet[] }) {
  const donnees = useMemo(() => donneesProjetDepuisConversation(messages), [messages]);
  const exploitable = projetExploitable(donnees);
  const cle = useMemo(() => cleStockage(messages), [messages]);
  const [saisie, setSaisie] = useState<SaisieBrochure>(() => lireSaisie(cle));
  ...
  const complements = useMemo(() => complementsDepuisSaisie(saisie), [saisie]);
  const recap = useMemo(() => recapitulatifBrochure(modeleBrochure(donnees, new Date().toISOString().slice(0, 10), complements)), [donnees, complements]);
  ...
      const d = await exporterDossierProjet(nature, format, messages, complements);
      if (nature === 'brochure') setInfo(recap);
      else if (d.manques.length) setInfo(`${LIBELLES[nature]} : ${d.manques.length} donnée(s) non renseignée(s), listées dans le document.`);
  ...
      <button type="button" onClick={() => setFormulaire((v) => !v)} aria-expanded={formulaire}>Compléter la brochure</button>
      {info && <span role="status" style={{ flexBasis: '100%' }}>{info}</span>}
      {formulaire && (<form aria-label="Compléter la brochure" …> récapitulatif + 10 champs </form>)}
    </div>
```

### `src/spaces/copilot/rendu/export/dossierBanque.test.ts` (une attente de brochure adaptée, PAR CONCEPTION)

Le test 6 (« brochure : … ») attendait l'ANCIEN comportement que la consigne BROCHURE-2 supprime : emplacement de visuel
vide et « Prix : non renseignés » dans la brochure publique, et des espaces ordinaires là où la typographie française
impose des insécables. Les 7 autres tests du dossier banque sont inchangés (test 7 — Word de la brochure avec
emplacement — inchangé : il porte sur le rendu GÉNÉRIQUE, toujours valable).

AVANT :
```ts
test('brochure : prix fourni par l’utilisateur, visuels réels marqués, emplacement sinon, mentions légales, aucun chiffre interne', () => {
  const b = brochureDepuisProjet(complet(), EDITE);
  const t = textesDuDocument(b).join('\n');
  ...
  const v = vide.sections.find((s) => s.titre === 'Visuels')!.elements;
  assert.equal(v.length, 1);
  assert.ok(v[0].type === 'visuel' && v[0].media === null);
  assert.match(textesDuDocument(vide).join('\n'), /Prix : non renseignés/);
  assert.ok(vide.manques.some((m) => /Visuels du projet/.test(m)));
});
```
APRÈS :
```ts
test('brochure : prix fourni par l’utilisateur, visuels réels marqués, rubriques vides masquées, mentions légales, aucun chiffre interne', () => {
  const b = brochureDepuisProjet(complet(), EDITE);
  const t = textesDuDocument(b).join('\n').replace(/[\u00a0\u202f]/g, ' ');
  ...
  assert.equal(vide.sections.find((s) => s.titre === 'Visuels'), undefined);
  assert.doesNotMatch(textesDuDocument(vide).join('\n'), /non renseign/i);
  assert.ok(vide.manques.some((m) => /prix de vente/.test(m)));
  assert.ok(vide.manques.some((m) => /Visuels du projet/.test(m)));
});
```

## 4. Tests et contrôles (exécutés dans la VM)

Commande exacte (VM) :
```
ESBUILD_MODULE=$HOME/work/vc/node_modules/esbuild/lib/main.js node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/brochure.test.ts src/spaces/copilot/rendu/export/dossierBanque.test.ts
```
Résultat : **18 / 18** (brochure 10 / 10, dossier banque 8 / 8).

`brochure.test.ts` :
1. typographie : « de environ » → « d’environ », « Prix : 5200 € ; … 1020 m² ? » → insécables et milliers, guillemets,
   « L. 125-5 », « 20 % », idempotence, URL intacte ;
2. version publique COMPLÈTE (projet FICTIF + compléments) : nom, accroche, 4 chiffres clés, cartes T2 / T3 triées,
   « à partir de 189 000 € », prix moyen masqué quand une grille existe, couverture = rendu v1, galerie v2 + v3 avec
   nature, équipements triés par distance (« 150 m », « 1,2 km »), source sans « OpenDataSoft », aucun manque, ordre des
   sections, aucun « non renseigné » ni « emplacement prévu » ;
3. version publique MINIMALE : sections = Le programme, Situation, Mentions légales ; rien d'autre ; 10 manques listés
   (nom, livraison, typologies, prix, adresse, quartier, équipements, prestations, visuels, contact) ; récapitulatif
   complet, absent des textes publics ;
4. aucun chiffre financier interne (marge, coût, prix de revient, résultat, bilan, foncier, fonds propres, CA, TVA
   collectée, seuil, 900 000…) et aucun superlatif de la liste noire dans les textes écrits par Mimmoza ; superlatif
   SAISI signalé (« exceptionnelle », « idéal ») ;
5. visuels : inspiration jamais en couverture (manque « visuels »), rendu seul = couverture et galerie ;
6. équipements BPE : parcelle repris, centre de commune et erreur ignorés ;
7. saisie des typologies : seuls les éléments écrits (T2 complet, « f3 65 m2 », « Studio », ligne ignorée) ;
8. police du PDF : aucun caractère des textes de la brochure ne disparaît (`textePdfBrochure`) ;
9. PDF (≥ 4 pages complet, 2 à 3 minimal, `%PDF-`) et Word (image dans `word/media/`, titres, mentions ; minimal sans
   image ni rubrique vide) ;
10. interface : « Compléter la brochure », récapitulatif, stockage local ; export routé vers brochurePdf / brochureWord.

Non-régression : `etudeMarche.test.ts` + `rendu.test.ts` : **26 / 26**.

tsc (configuration temporaire étendant `tsconfig.app.json`, fichiers touchés + tests + `CopilotMessage.tsx`, types
`node`) : **rc 0, 0 erreur**. Avec `noUnusedLocals`/`noUnusedParameters` en plus : 0 erreur dans les fichiers touchés
(4 avertissements préexistants dans des fichiers NON touchés : `modeleBatimentChat.ts`, `SceneSvg3D.tsx`, `reprise.ts`).
Configuration temporaire retirée. ESLint : **non exécuté** (coupé à 170 s dans la VM, comme au lot précédent) — à
lancer sous Windows (§ 6).

Contrôle visuel (pages converties en PNG et REGARDÉES) : PDF complet 5 pages (couverture image, programme + cartes,
situation + prestations, galerie, contact + mentions), PDF minimal 2 pages (couverture typographique, programme +
situation + mentions) ; Word converti par LibreOffice (police Aptos absente de la VM : remplacée à l'affichage ; sous
Word elle est présente). `pdftotext` : aucun « non renseign », « marge », « coût », « bilan », « foncier »,
« exceptionnel », « idéal » dans les trois PDF.

## 5. Aperçus (VM)

Projets FICTIFS ; visuels FICTIFS générés par code (dégradés et rectangles, aucune photo) ; script
`~/tmp/brochure2/apercu.ts` (lancé depuis le dépôt : `node --import ./scripts/crochets-tests.mjs ~/tmp/brochure2/apercu.ts ~/tmp/brochure2`).

- `~/tmp/brochure2/brochure-complet.pdf`, `brochure-complet.docx`
- `~/tmp/brochure2/brochure-minimal.pdf`, `brochure-minimal.docx`
- `~/tmp/brochure2/word/brochure-complet.pdf`, `word/brochure-minimal.pdf` (Word converti par LibreOffice)
- `~/tmp/brochure2/png/pdf-complet-1..5.png`, `png/pdf-minimal-1..2.png`, `png/word-complet-1..5.png`, `png/word-minimal-1..3.png`

## 6. Commandes PowerShell pour Albé

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 brochure-2
git worktree add ..\mimmoza-front-v2-brochure brochure-2
cd ..\mimmoza-front-v2-brochure
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/brochure.test.ts src/spaces/copilot/rendu/export/dossierBanque.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/etudeMarche.test.ts src/spaces/copilot/rendu/rendu.test.ts
npx eslint src/spaces/copilot/rendu/export src/spaces/copilot/components/DocumentsProjet.tsx
npx tsc -p tsconfig.app.json --noEmit
npm run dev
```
Essai manuel : une conversation avec synthèse d'urbanisme + bilan (« bilan pour 1 200 m² de SDP, 16 logements,
5 200 €/m², terrain 900 000 € ») + « équipements à proximité » + un rendu ; sous la dernière réponse : « Brochure PDF »,
« Word » → lire le récapitulatif ; « Compléter la brochure » → saisir typologies (« T2 : 6 logements, 42 à 46 m², à partir
de 189 000 € »), adresse, contact ; télécharger de nouveau.

## 7. Ce qui reste

- **Plan de situation** : aucune carte statique n'existe dans les données de la conversation ; il faudrait une image de
  carte produite par une source du projet (ex. capture IGN / Géoplateforme côté serveur, avec attribution) pour l'ajouter
  à la page Situation. Rien n'est dessiné en attendant.
- **Prestations, typologies, prix, adresse, livraison, contact** : saisis dans le formulaire local (navigateur) ; à
  terme, les enregistrer avec le projet (table ou fichier du projet) et/ou les faire extraire par le chat (copilot-chat
  hors périmètre).
- Essai dans un vrai navigateur avec des rendus du Studio (recadrage de couverture, poids des images) ; ESLint et
  `npm test` sous Windows.
- Branchement du livrable `brochure` dans la grille du chat (voir DOSSIER-BANQUE-1 § 7).

## 8. Récapitulatif pour Codex

```
LOT BROCHURE-2 — Mimmoza (SaaS PropTech, front Vite/React, dépôt mimmoza-front-v2). Branche brochure-2 (depuis
dossier-banque-1 b2e14248). Rien poussé ni déployé ; copilot-chat, Studio et dossier banque non modifiés ; aucune dépendance.
BUT : la « Brochure » générée dans le navigateur (PDF jsPDF, Word docx) devient une brochure de PROMOTEUR (VEFA) :
couverture (premier rendu du projet en grand ; sinon couverture typographique violette sans image), programme avec
chiffres clés en encadrés, typologies en cartes, situation (commune, adresse/quartier saisis, équipements BPE si la
recherche visait la parcelle), prestations, galerie légendée (« Rendu du projet — non contractuel » / « Image
d'inspiration — non contractuelle »), contact, mentions légales (L. 125-5 C. env., L. 261-1 s. CCH). VERSION PUBLIQUE :
toute rubrique vide est MASQUÉE (jamais « non renseignée ») ; RÉCAPITULATIF des manques affiché dans l'interface
(DocumentsProjet.tsx) avec un formulaire « Compléter la brochure » (localStorage par conversation). Aucune donnée inventée
(typologies, prix, adresse, livraison, prestations, contact = saisie utilisateur ; prix moyen = hypothèse bilan de
provenance utilisateur), aucun chiffre interne (marge, coûts, bilan), aucun superlatif (liste SUPERLATIFS_INTERDITS ;
superlatif saisi = alerte). Typographie française typoFr (d’environ, insécables, 1 020 m², « »).
FICHIERS (src/spaces/copilot/) :
- rendu/export/brochure.ts (réécrit) : typoFr, SUPERLATIFS_INTERDITS, superlatifDans, ComplementsBrochure,
  typologiesDepuisTexte, modeleBrochure(d, date, complements) → ModeleBrochure, recapitulatifBrochure(m),
  brochureDepuisProjet(d, date, complements) → DocumentExport public (sections présentes seulement si renseignées).
- rendu/export/brochurePdf.ts (nouveau) : construirePdfBrochure(m, images), textePdfBrochure (garde U+00A0).
- rendu/export/brochureWord.ts (nouveau) : construireWordBrochure(m, images).
- rendu/export/donneesProjet.ts : equipements (get_equipements_proches, precision parcelle/point), MessageProjet.id.
- rendu/export/exporterDossierProjet.ts : 4e paramètre complements ; brochure → brochurePdf / brochureWord.
- components/DocumentsProjet.tsx : récapitulatif + formulaire « Compléter la brochure ».
TESTS : rendu/export/brochure.test.ts (10/10) + dossierBanque.test.ts (8/8 ; test 6 adapté PAR CONCEPTION : plus
d'emplacement vide ni de « non renseignés », insécables). Non-régression etudeMarche + rendu 26/26. tsc rc 0.
ESLint non exécuté (VM trop lente).
APERÇUS (VM) : ~/tmp/brochure2/brochure-{complet,minimal}.{pdf,docx}, ~/tmp/brochure2/png/*.png.
RESTE : plan de situation (aucune carte statique disponible), persistance serveur des compléments, essai navigateur
avec rendus réels, ESLint / npm test sous Windows, branchement du livrable brochure dans copilot-chat.
Commande test : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/brochure.test.ts src/spaces/copilot/rendu/export/dossierBanque.test.ts
```
