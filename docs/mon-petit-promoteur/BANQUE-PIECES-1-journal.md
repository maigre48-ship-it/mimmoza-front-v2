# BANQUE-PIECES-1 — Pièces du dossier banque déclarées par l'utilisateur

Branche `banque-pieces-1`, partie de `mpp-integration-15` (a61e9c5b). Site seulement : Studio non touché, aucune
migration, aucun serveur, aucune dépense, aucun déploiement, pas de push. Aucun test existant modifié.

## 1. Ce qui manquait

Le dossier de financement (`rendu/export/dossierBanque.ts`) écrivait toujours « non renseigné » pour ce que Mimmoza ne
produit pas : maîtrise foncière, permis (dépôt, obtention, affichage, recours), pré-commercialisation, garantie
financière d'achèvement (GFA), porteur et références, contact, date de démarrage, apport en fonds propres, crédit
sollicité. Sans ces informations, un banquier ne peut pas instruire le dossier.

## 2. Ce qui est fait

- **`rendu/export/piecesDeclarees.ts`** (nouveau, module pur). Il contient :
  - le type `PiecesDeclarees`, où tout est facultatif ;
  - **10 pièces** : maîtrise foncière ; permis de construire ; affichage et délais de recours ; pré-commercialisation ;
    GFA ; porteur et références ; contact ; date de démarrage ; apport ; crédit sollicité ;
  - la validation : dates AAAA-MM-JJ réelles, montants ≥ 0, entiers, pourcentages de 0 à 100, choix connus. **Une valeur
    invalide n'est pas enregistrée** et l'erreur est affichée ;
  - `incoherences()`, qui **signale sans corriger**, par exemple : obtention avant dépôt, affichage avant obtention, date
    limite du compromis avant sa signature, démarrage avant obtention, 0 réservation avec un montant, GFA obtenue sans
    garant, somme des parts de la SCCV ≠ 100 % ;
  - `completude()`, qui produit le texte « N pièces sur 10 renseignées », la liste des pièces manquantes et des détails ;
  - la date de déclaration de chaque pièce (`declareLe`) ;
  - le stockage **par conversation dans le navigateur** (clé `mimmoza.banque.pieces.v1:<id du 1er message>`, même règle
    que le choix d'illustration de l'intégration 11). La lecture du stockage ne fait pas confiance à son contenu ;
  - le calcul **indicatif** des délais de recours et de retrait (§ 4) ;
  - `complementsAvecContactDeclare()` pour la brochure.
- **Porteur et références** (décision d'Albé du 08/12) :
  - raison sociale, forme et années d'activité de la société ;
  - dirigeants ;
  - SCCV dédiée : nom, associés et parts ;
  - état des opérations : nom, commune, logements, CA, année de livraison, statut réalisé / en cours / projeté ;
  - garanties proposées, en cases à cocher : hypothèque ou promesse d'hypothèque, nantissement des parts de SCCV,
    caution des dirigeants, autre. Tout est déclaratif.
- **`rendu/export/dossierBanquePieces.ts`** (nouveau, pur) : place les pièces dans le dossier.
  - **Annexe A — Maîtrise foncière, autorisations et commercialisation** : chaque valeur porte « déclaré par
    l'utilisateur le JJ/MM/AAAA — justificatif à joindre ». Elle contient aussi :
    - la date indicative de fin des délais de recours et de retrait ;
    - le taux de pré-commercialisation calculé, comparé au seuil de vigilance Mimmoza ;
    - l'apport et le crédit sollicité dans un tableau « montants DÉCLARÉS », jamais additionnés ni comparés aux montants
      du moteur ;
    - un encadré des incohérences.
  - **Annexe B — Porteur et références** : tableaux société / SCCV, associés et état des opérations, avec un décompte
    calculé (réalisées / en cours / projetées) et les garanties proposées (« déclaratives, non constituées à ce stade »).
  - **Section 12** : elle ne liste plus que ce qui manque vraiment, y compris les détails des pièces incomplètes, puis
    « Justificatifs à joindre ».
- **`components/PiecesBanque.tsx`** (nouveau) : formulaire sobre en français.
  - Il affiche l'état « N pièces sur 10 renseignées » et la phrase « Aucune pièce n'est obligatoire… Ces informations
    restent dans ce navigateur. »
  - Il signale les incohérences et calcule la date indicative de recours en direct.
  - Il propose des lignes à ajouter pour les associés et les opérations, et des cases pour les garanties.
- **`DocumentsProjet.tsx`** : nouveau bouton « Compléter le dossier banque (N/10) » qui ouvre le formulaire ; les
  pièces sont gardées par conversation.
- **`exporterDossierProjet.ts`** : relit les pièces de la conversation au moment de l'export et les passe au dossier.
  La brochure n'en reprend **que le contact**, et seulement si elle n'a pas déjà le sien.
- **`dossierBanque.ts`** : modification minimale. Le constructeur reçoit un 3e paramètre facultatif
  `options: OptionsDossierBanque = { dateDemarrage?, pieces? }`, et seule la section 12 change. Les annexes sont ajoutées
  APRÈS la section 12. **Sans pièce, la sortie est identique octet pour octet** : comparaison JSON avec le fichier de
  a61e9c5b sur 3 projets, et test 1.

## 3. Fichiers existants modifiés (AVANT → APRÈS)

### `src/spaces/copilot/rendu/export/dossierBanque.ts`
AVANT (imports) :
```ts
import { couvertureDossierBanque } from './couverture.ts';
import type { BilanProjet, DonneesProjet, HypotheseBilan } from './donneesProjet.ts';
```
APRÈS :
```ts
import { couvertureDossierBanque } from './couverture.ts';
import { justificatifsAJoindre, manquesAvecPieces, piecesEffectives, sectionPiecesDeclarees, sectionPorteur } from './dossierBanquePieces.ts';
import { aucunePiece, type PiecesDeclarees } from './piecesDeclarees.ts';
import type { BilanProjet, DonneesProjet, HypotheseBilan } from './donneesProjet.ts';
```
AVANT (signature) :
```ts
export function dossierBanqueDepuisProjet(d: DonneesProjet, editeLe: string): DocumentExport {
```
APRÈS :
```ts
/** BANQUE-PIECES-1 — options facultatives du constructeur (sans options : sortie strictement identique à avant). … */
export interface OptionsDossierBanque { readonly dateDemarrage?: string | null; readonly pieces?: PiecesDeclarees | null }

export function dossierBanqueDepuisProjet(d: DonneesProjet, editeLe: string, options: OptionsDossierBanque = {}): DocumentExport {
```
AVANT (section 12) :
```ts
  const tousManques = [...manques, ...PIECES_BANCAIRES_NON_PRODUITES];
  sections.push({ titre: '12. Données manquantes', elements: [{ type: 'puces', items: tousManques }] });
```
APRÈS :
```ts
  // BANQUE-PIECES-1 : sans pièce déclarée, exactement comme avant ; sinon seul ce qui manque encore, puis les justificatifs.
  const pieces = piecesEffectives(options.pieces, options.dateDemarrage);
  const sansPieces = aucunePiece(pieces);
  const tousManques = sansPieces ? [...manques, ...PIECES_BANCAIRES_NON_PRODUITES] : manquesAvecPieces(manques, PIECES_BANCAIRES_NON_PRODUITES, pieces);
  const justificatifs = sansPieces ? [] : justificatifsAJoindre(pieces);
  sections.push({ titre: '12. Données manquantes', elements: [{ type: 'puces', items: tousManques },
    ...(justificatifs.length ? [{ type: 'paragraphe', ton: 'fort', texte: 'Justificatifs à joindre pour les pièces déclarées par l’utilisateur (annexes A et B) :' } as const, { type: 'puces', items: justificatifs } as const] : [])] });
  if (!sansPieces) for (const annexe of [sectionPiecesDeclarees(pieces, { caTtc: complet?.caTtc ?? null }), sectionPorteur(pieces)]) if (annexe) sections.push(annexe);
```

### `src/spaces/copilot/rendu/export/exporterDossierProjet.ts`
AVANT :
```ts
import { donneesProjetDepuisConversation, type MessageProjet } from './donneesProjet';
…
/** Image du projet → JPEG ou PNG …
…
export async function exporterDossierProjet(nature: NatureDocumentProjet, format: 'pdf' | 'docx', messages: readonly MessageProjet[], complements: ComplementsBrochure = {}, options: OptionsExportDossier = {}): Promise<DocumentExport> {
  const donnees = donneesProjetDepuisConversation(messages);
  const edite = new Date().toISOString().slice(0, 10);
  let d = nature === 'dossier_banque' ? dossierBanqueDepuisProjet(donnees, edite) : brochureDepuisProjet(donnees, edite, complements);
```
APRÈS :
```ts
import { donneesProjetDepuisConversation, type MessageProjet } from './donneesProjet';
import { clePiecesConversation, complementsAvecContactDeclare, lirePiecesStockees } from './piecesDeclarees';
…
/** BANQUE-PIECES-1 : stockage du navigateur, null s'il est indisponible (navigation privée stricte, hors navigateur). */
const stockageNavigateur = (): Storage | null => { try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; } };

/** Image du projet → JPEG ou PNG …
…
export async function exporterDossierProjet(nature: NatureDocumentProjet, format: 'pdf' | 'docx', messages: readonly MessageProjet[], complementsSaisis: ComplementsBrochure = {}, options: OptionsExportDossier = {}): Promise<DocumentExport> {
  const donnees = donneesProjetDepuisConversation(messages);
  const edite = new Date().toISOString().slice(0, 10);
  // BANQUE-PIECES-1 : pièces déclarées de CETTE conversation (stockage du navigateur, écrit par « Compléter le dossier
  // banque ») ; la brochure n'en reprend que le contact, et seulement si elle n'a pas déjà le sien.
  const pieces = lirePiecesStockees(stockageNavigateur(), clePiecesConversation(messages));
  const complements = complementsAvecContactDeclare(complementsSaisis, pieces);
  let d = nature === 'dossier_banque' ? dossierBanqueDepuisProjet(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null }) : brochureDepuisProjet(donnees, edite, complements);
```
La suite de la fonction est inchangée. La ligne `couvertureDossierBanque(donnees, edite, { adresse: complements.adresse,
illustration: options.illustration ?? null })`, contrôlée par integration11Couverture.test.ts, est gardée à l'identique.

### `src/spaces/copilot/components/DocumentsProjet.tsx`
AVANT (en-tête et imports) :
```tsx
// (dit à l'écran). Choix gardé dans le navigateur, par conversation.
import { Download } from 'lucide-react';
…
} from '../rendu/export/couverture';
```
APRÈS :
```tsx
// (dit à l'écran). Choix gardé dans le navigateur, par conversation.
// BANQUE-PIECES-1 — « Compléter le dossier banque » ouvre le formulaire des pièces que Mimmoza ne produit pas
// (PiecesBanque.tsx), avec l'état de complétude ; pièces gardées dans le navigateur, par conversation, et relues par
// l'export du dossier. Aucune pièce n'est obligatoire.
import { Download } from 'lucide-react';
…
} from '../rendu/export/couverture';
import { clePiecesConversation, completude, complementsAvecContactDeclare, ecrirePiecesStockees, lirePiecesStockees, type PiecesDeclarees } from '../rendu/export/piecesDeclarees';
import { PiecesBanque } from './PiecesBanque';
```
AVANT :
```tsx
const cleIllustration = (messages: readonly MessageProjet[]) => `mimmoza.couverture.illustration.v1:${…}`;
function lireIllustration(cle: string): ChoixIllustrationCouverture {
```
APRÈS :
```tsx
const cleIllustration = (messages: readonly MessageProjet[]) => `mimmoza.couverture.illustration.v1:${…}`;
const stockageNavigateur = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
function lireIllustration(cle: string): ChoixIllustrationCouverture {
```
AVANT :
```tsx
  const complements = useMemo(() => complementsDepuisSaisie(saisie), [saisie]);
  const recap = useMemo(() => recapitulatifBrochure(modeleBrochure(donnees, new Date().toISOString().slice(0, 10), complements)), [donnees, complements]);
```
APRÈS :
```tsx
  const complements = useMemo(() => complementsDepuisSaisie(saisie), [saisie]);
  // BANQUE-PIECES-1 : pièces du dossier banque de cette conversation ; le récapitulatif de la brochure tient compte du
  // contact déclaré, seule pièce que la brochure peut reprendre (comme à l'export).
  const clePieces = useMemo(() => clePiecesConversation(messages), [messages]);
  const [pieces, setPieces] = useState<PiecesDeclarees>(() => lirePiecesStockees(stockageNavigateur(), clePieces));
  useEffect(() => { setPieces(lirePiecesStockees(stockageNavigateur(), clePieces)); }, [clePieces]);
  const [formulairePieces, setFormulairePieces] = useState(false);
  const etatPieces = useMemo(() => completude(pieces), [pieces]);
  const recap = useMemo(() => recapitulatifBrochure(modeleBrochure(donnees, new Date().toISOString().slice(0, 10), complementsAvecContactDeclare(complements, pieces))), [donnees, complements, pieces]);
```
AVANT :
```tsx
  if (!exploitable) return null;
  const choisirIllustrationDossier = …
```
APRÈS :
```tsx
  if (!exploitable) return null;
  const modifierPieces = (p: PiecesDeclarees) => {
    setPieces(p);
    ecrirePiecesStockees(stockageNavigateur(), clePieces, p); // stockage indisponible : pièces gardées pour la session seulement
  };
  const choisirIllustrationDossier = …
```
AVANT :
```tsx
      <button type="button" onClick={() => setFormulaire((v) => !v)} aria-expanded={formulaire}>Compléter la brochure</button>
      {info && <span role="status" style={{ flexBasis: '100%' }}>{info}</span>}
```
APRÈS :
```tsx
      <button type="button" onClick={() => setFormulairePieces((v) => !v)} aria-expanded={formulairePieces}
        title={`Pièces du dossier banque déclarées : ${etatPieces.texte}`}>Compléter le dossier banque ({etatPieces.renseignees}/{etatPieces.total})</button>
      <button type="button" onClick={() => setFormulaire((v) => !v)} aria-expanded={formulaire}>Compléter la brochure</button>
      {info && <span role="status" style={{ flexBasis: '100%' }}>{info}</span>}
      {formulairePieces && <PiecesBanque key={clePieces} pieces={pieces} onChange={modifierPieces} aujourdhui={new Date().toISOString().slice(0, 10)} />}
```

## 4. Calculs faits par le code (l'IA n'en fait aucun)

- **Délais de recours et de retrait.** Ils sont calculés à partir des dates DÉCLARÉES et toujours écrits « date
  indicative de fin des délais de recours et de retrait — attestation de non-recours à joindre » ; le mot « purgé »
  n'est jamais écrit.
  - Fin du recours des tiers = début d'affichage + 2 mois.
  - Fin du retrait = obtention + 3 mois.
  - La date indicative est la plus tardive des deux, et seulement si les deux dates sont connues. Fin de mois ramenée
    (30/11 + 3 mois = 28/02).
  - Références (vérifiées le 08/12/2026) :
    - art. R. 600-2 C. urb. (2 mois à compter du premier jour d'une période continue de deux mois d'affichage), cité par
      service-public.gouv.fr (fiche F1988) ;
    - art. L. 424-5 C. urb. (retrait dans les 3 mois), d'après la fiche 4 du ministère de la Transition écologique
      (« Modifications des délais de recours contre les autorisations »), qui précise qu'il n'est pas modifié ;
    - art. L. 600-12-2 C. urb., créé par l'art. 26, 7° de la loi n° 2025-1129 du 26/11/2025 : recours gracieux ou
      hiérarchique d'un mois, qui ne proroge plus le délai contentieux. Texte lu sur Légifrance
      (`jorf/article_jo/JORFARTI000052858018`) ; entrée en vigueur au 28/11/2025 selon la fiche 4.
  - Les pages `codes/section_lc` de Légifrance pour R. 600-2 et L. 424-5 n'ont pas été lues directement : ces deux
    articles sont cités via service-public.gouv.fr et la fiche 4.
  - Limites écrites dans le dossier : affichage interrompu, jours fériés et délais francs non pris en compte ; seule
    l'attestation fait foi.
- **Taux de pré-commercialisation** = montant des réservations déclaré ÷ CA TTC du bilan complet du moteur × 100, à une
  décimale.
  - Il est comparé à `SEUIL_PRECOMMERCIALISATION_PCT = 40`, défini dans `dossierBanquePieces.ts` (« seuil de vigilance
    Mimmoza », décision d'Albé du 08/12/2026 ; jamais présenté comme une norme bancaire).
  - **Même nom que la constante de BANQUE-TRESORERIE-1 (réglage `SEUILS_COMITE`) : à la fusion, n'en garder qu'une et
    importer celle-là dans dossierBanquePieces.ts.**
  - Sans bilan complet, le taux est « non calculé ». Une part déclarée qui s'écarte de plus d'un point du taux calculé
    est signalée.
- Le décompte des opérations (réalisées, en cours, projetées) est fait sur l'état déclaré.

## 5. Tests (VM Linux ; sous Windows, ne pas poser ESBUILD_MODULE)

Préfixe VM : `TMPDIR=/tmp/banque-pieces-1-tmp ESBUILD_MODULE=/tmp/banque-pieces-1-esb/node_modules/esbuild/lib/main.js`.
Le `node_modules` Windows ne contient que le binaire esbuild Windows ; un esbuild 0.28.2 Linux a été installé dans /tmp,
puis supprimé.

| Commande | Résultat |
|---|---|
| `node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banquePieces1.test.ts` (NOUVEAU) | 12/12 |
| `… --test src/spaces/copilot/rendu/export/dossierBanque.test.ts` | 8/8 (non modifié) |
| `… --test src/spaces/copilot/rendu/export/integration11Couverture.test.ts` | 6/6 (non modifié) |
| `… --test src/spaces/copilot/rendu/export/missionCarte3.test.ts` | 4/4 (non modifié) |
| `… --test src/spaces/copilot/rendu/export/brochure.test.ts` | 10/10 (non modifié) |
| `… --test src/spaces/copilot/rendu/export/couverture.test.ts` | 9/9 (non modifié) |
| tsc `tsconfig.app.json` restreint aux fichiers du lot (piecesDeclarees, dossierBanquePieces, dossierBanque, exporterDossierProjet, PiecesBanque, DocumentsProjet) | 0 erreur |
| Comparaison JSON dossier a61e9c5b ↔ branche, sans pièce (3 projets) | identique |

banquePieces1.test.ts couvre :
- sans pièce : sortie identique ;
- toutes les pièces : sections 1 à 11 identiques, annexes A et B, section 12 réduite, PDF et Word ;
- pièces partielles et `dateDemarrage` passée par le constructeur ;
- validation ;
- incohérences signalées ;
- stockage séparé par conversation ;
- brochure : seuls des textes de contact apparaissent en plus ;
- complétude ;
- écran et câblage ;
- délais de recours ;
- taux de pré-commercialisation et seuil ;
- porteur et références.

Capture : le formulaire a été rendu (renderToStaticMarkup, puis Chrome sans interface) et la capture a été vérifiée
visuellement. Elle n'est pas versionnée.

## 6. Limites

- Le stockage est fait dans le navigateur seul (décision d'Albé) : changer de navigateur ou d'appareil fait perdre les
  pièces. Si le stockage est indisponible, le formulaire garde les pièces pour la session mais l'export ne les relit pas.
- Le libellé existant `PIECES_BANCAIRES_NON_PRODUITES[1]` (« … affichage, purge des recours ») reste écrit quand le
  permis n'est pas déclaré : il est verrouillé par missionCarte3.test.ts, qui le compare à la liste du chat (M17,
  copilot-chat interdit ici). La phase « Purge des recours » du planning du moteur (section 9) vient aussi d'ailleurs.
- La date indicative de recours n'est pas reportée dans la section 9 « Planning » (section de BANQUE-TRESORERIE-1).
- Annexes ajoutées APRÈS la section 12, sans numéro, pour ne pas renuméroter les sections 11 et 12 pendant que
  BANQUE-TRESORERIE-1 ajoute « Plan de financement ».
- Le taux de pré-commercialisation n'est affiché que dans le dossier, pas dans le formulaire (le formulaire n'a pas le
  bilan à disposition).

## 7. Décisions pour Albé

1. À la fusion avec BANQUE-TRESORERIE-1, choisir la numérotation finale : annexes A et B ou sections numérotées ; la
   section 11 « Points de vigilance » pourrait reprendre l'alerte de pré-commercialisation.
2. Remplacer « purge des recours » dans la liste partagée chat / site (M17), côté copilot-chat, par « délais de recours
   et de retrait » ?
3. Garder ou retirer le champ « part du CA déclarée », puisque le taux est désormais calculé.

## 8. Récapitulatif pour Codex

```
Contexte : Mimmoza, dépôt mimmoza-front-v2, branche banque-pieces-1 (depuis mpp-integration-15 = a61e9c5b).
But : le dossier de financement (src/spaces/copilot/rendu/export/dossierBanque.ts) intègre les pièces que Mimmoza
ne produit pas, DÉCLARÉES par l'utilisateur dans un formulaire « Compléter le dossier banque », stockées dans le
navigateur (localStorage) par conversation : clé mimmoza.banque.pieces.v1:<id du 1er message>. Pas de serveur.
Nouveaux fichiers :
- rendu/export/piecesDeclarees.ts (pur) : type PiecesDeclarees, 10 pièces, validation (dates ISO, montants >= 0,
  % 0-100 ; valeur invalide non enregistrée), incoherences() (signalées, jamais corrigées), completude()
  (« N pièces sur 10 renseignées »), stockage par conversation, porteur (société, SCCV et associés, dirigeants,
  état des opérations, garanties proposées), delaisRecours() (affichage + 2 mois R600-2 ; obtention + 3 mois
  L424-5 ; L600-12-2 / loi 2025-1129 cité), complementsAvecContactDeclare() (brochure : contact seul).
- rendu/export/dossierBanquePieces.ts (pur) : Annexe A (foncier, permis, recours, pré-commercialisation avec taux
  calculé = réservé / CA TTC du bilan, comparé à SEUIL_PRECOMMERCIALISATION_PCT = 40, GFA, contact, démarrage,
  apport et crédit DÉCLARÉS à part), Annexe B « Porteur et références », section 12 réduite + justificatifs.
- components/PiecesBanque.tsx : formulaire ; ouvert depuis DocumentsProjet.tsx.
- rendu/export/banquePieces1.test.ts : 12 tests.
Fichiers modifiés : dossierBanque.ts (3e paramètre facultatif options { dateDemarrage?, pieces? } ; seule la section 12
change ; annexes ajoutées après ; sans pièce, sortie identique), exporterDossierProjet.ts (relit les pièces du
stockage), DocumentsProjet.tsx (bouton + formulaire).
Règles : jamais de donnée inventée ; mention « déclaré par l'utilisateur le JJ/MM/AAAA — justificatif à joindre » ;
jamais « purgé », jamais « conforme » ; les montants déclarés ne sont jamais additionnés aux montants du moteur.
Fusion avec BANQUE-TRESORERIE-1 : même paramètre dateDemarrage ; même constante SEUIL_PRECOMMERCIALISATION_PCT
(la garder une seule fois, dans SEUILS_COMITE) ; ne pas renuméroter les sections sans décision d'Albé.
Tests : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banquePieces1.test.ts
(+ dossierBanque, integration11Couverture, missionCarte3, brochure, couverture : tous verts, non modifiés).
```
