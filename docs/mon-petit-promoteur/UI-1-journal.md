# UI-1 « design system et structure » — journal (Phase 1 du cahier « Mon petit promoteur »)

Date : 01/12/2026. Agent UI-1. Rien n'est poussé, rien n'est déployé, aucun paquet installé, aucune donnée lue en base.

| Dépôt | Worktree | Branche | Base |
|---|---|---|---|
| Site `mimmoza-front-v2` | `C:\Users\maigr\Dev\mimmoza-front-v2-ui1` | `ui-design` | `mpp-integration` 79c25a89 |

Dossier principal et autres worktrees **non touchés**. Seuls ont été créés : `.git/worktrees/mimmoza-front-v2-ui1/` et le
verrou déplacé `mimmoza-front-v2\.git\stale-ui1-index-lock-1` (§ 9).

## 0. Fil de l'eau (UTC)

- 13:12 Lecture : cahier de la refonte (28 §), contexte § 9, `AUDIT-site.md` § 1.2 et § 11, `ARCHITECTURE_CIBLE.md` § 11,
  `INTEGRATION-journal.md` (méthode worktree / plomberie git). Les audits sont dans
  `mimmozia-studio\docs\mon-petit-promoteur\audit\` (et non dans `mimmozia-studio-integ`).
- 13:13 Worktree créé : `git worktree add --no-checkout -b ui-design … mpp-integration`, `.git` du worktree en chemin
  relatif (`../mimmoza-front-v2/.git/worktrees/mimmoza-front-v2-ui1`, comme `-integ`), `read-tree HEAD`,
  `checkout-index` par lots de 400, puis 60, puis `-z` (noms accentués). 3 278 fichiers, 0 manquant. Worktree `locked`.
  `node_modules` : lien symbolique de la VM vers `../mimmoza-front-v2/node_modules` (jonction Windows à recréer, § 7).
- 13:20 Un `update-index --refresh` coupé à 42 s a laissé `index.lock` : déplacé en
  `mimmoza-front-v2\.git\stale-ui1-index-lock-1` (rm interdit). Chaque fichier modifié a été contrôlé
  (`git hash-object` = `HEAD:`) avant édition.
- 13:25 Consigne complémentaire d'Albé (« Je n'aime pas avoir 2 interfaces différentes ») : intégrée au § 2.
- 13:30-14:10 Audit (§ 1). 14:10-15:20 Jetons, workspace, barre de saisie, colonne, en-tête, CSS.
- 15:20-15:55 Tests, tsc par morceaux, ESLint (avant / après), corrections (§ 6). COORDINATION-UI.md complété.
- 16:00 Journal, commit par plomberie (§ 8).

## 1. Audit des composants du chat

Principe suivi : rien de métier ne disparaît ; ce qui quitte l'écran reste atteignable depuis le chat, un menu discret
ou le workspace.

| Élément (fichier) | Constat | Décision | Ce qui a été fait |
|---|---|---|---|
| Page `/mimmozia` (`MimmozIAPage.tsx`, 1 179 l., `MimmozIAPage.css` 732 l.) | Deux états (accueil / conversation). Halos violets, fond `#f5f6fb`, conversation dans un cadre « fenêtre » ombré ; 3 couches de CSS empilées (sombre « Jarvis », puis claire). | **Refactoriser** (style), conserver la logique | Feuilles `theme/mpp-tokens.css` + `theme/mpp-chat.css` chargées après l'existant ; fond blanc, conversation centrée 1 040 px, plus de cadre ni d'ombre. |
| `CopilotChat.tsx` (455 l.) | Barre « Mimmo — Atelier 3D » façon Windows ; **panneau « Espace 3D » ouvert par défaut** (`'ouvert'` si rien en mémoire, et mémorisé d'une visite à l'autre) ; bandeau « Suivi de projet » permanent au-dessus du fil. | **Refactoriser** | Panneau = **workspace fermé par défaut** (store `ouvrirWorkspace`), ouvert à droite / agrandi / plein écran, « Conversation » et Échap pour revenir ; « Suivi » ouvre le suivi dans le workspace. |
| Colonne « Mimmo » (`MimmozIASidebar.tsx`, `.css`) | Thème **sombre** `#0f0f11`, 288 px, rétractable (64 px) ; Agent (missions), Projets, Récentes, Paramètres ; aucun document. | **Simplifier** (style) + **créer** la section documents | Bleu ciel translucide (`#DCECF8` à 78 % + flou), 264 px ; section « Documents du projet » (données réelles) ; entrée « Mode expert : Studio 3D » dans Paramètres ; libellés accessibles. |
| Barre de saisie conversation (`CopilotInput.tsx`) | Styles en ligne violets ; trombone « image ou PDF » ; micro grisé même s'il n'existe pas ; pas de glisser-déposer ; pastilles minimales. | **Refactoriser** | Champ arrondi, pièces jointes en **petites cartes** (icône, nom, type · poids ou détail, retrait), **glisser-déposer**, **plans DXF**, micro seulement s'il existe, envoi / **arrêt**. Classes + jetons. |
| Barre de saisie accueil (`MimmozIAPage`) | Bouton « Prévisualisation 3D » en plus du trombone et du micro. | **Simplifier** | Glisser-déposer + DXF ; bouton 3D retiré de la barre (l'action reste : bandeau « Projet en 3D » → « Ouvrir l'atelier 3D »). |
| Bouton « Voir en 3D (Studio dans cette page) » au-dessus de la saisie | Ouvrait le Studio dans **un autre onglet**. | **Refactoriser** | Ouvre le **workspace** du chat sur le projet. |
| Bouton « Studio 3D » de l'en-tête (`BoutonStudio3D`, `AppShell`) | Lien vers une seconde interface (Studio, nouveau projet vierge), sur ordinateur et mobile. | **Déplacer** | Retiré de l'en-tête ; « Mode expert : Studio 3D » dans Paramètres de la colonne. |
| En-tête : onglets métier (Investissement, Promotion, Réhabilitation…) + Analyse rapide / Veille / API (`AppShell`) | Deux lignes de menus visibles en permanence au-dessus du chat. | **Simplifier** sur `/mimmozia` seulement | Bouton discret « Modules » qui les déplie (§ 4). Toutes les autres pages inchangées. |
| Exports PDF / Excel / Word / PowerPoint sous **chaque** réponse (`CopilotMessage`, fichier de UI-2) | Une ligne de 4 boutons + « Exporter » sous chaque message. | **Simplifier** (CSS seule) | Révélés au survol ou au clavier (focus), toujours visibles au toucher. Aucun changement de comportement. |
| Bulles (`CopilotMessage`) | Utilisateur : bulle violette bordée ; réponses sans classe. | **Refactoriser** (classes seules) | Utilisateur : bloc gris clair `#F5F6F7` arrondi 18 px ; réponses sur fond blanc, 15,5 px. |
| `FollowupPanel` (Suivi de projet) | Bandeau dépliable en permanence au-dessus du fil. | **Déplacer** | Dans le workspace (bouton « Suivi »), déplié d'office (`ouvertParDefaut`). Inchangé dans le tiroir global. |
| Orbe compacte | Réserve une gouttière de 108 px à gauche du fil. | **Simplifier** | Plus de gouttière ; orbe gardée en bas à gauche sur grand écran (≥ 1 280 px), masquée en dessous. |
| Accueil : bandeau « MIMMOZA STUDIO · 3D » (dégradé violet), 6 actions rapides à liserés de 6 couleurs | Dégradé omniprésent, badges colorés. | **Simplifier** | Bandeau sur surface grise, titre « Projet en 3D » ; cartes sobres à un seul accent. Mêmes actions. |
| `copilotTheme.ts` (jetons TS du tiroir) | Violet. | **Conserver** pour l'instant | Non modifié (le tiroir global est hors périmètre) ; les nouveaux composants lisent `--mpp-*`. |
| `ConversationRenderer`, rendus riches, `ArtifactRegistry` | — | **UI-2** | Non touchés. |

### Ce qu'on ne peut faire QUE dans le Studio aujourd'hui (consigne d'Albé)

Source : `FEATURE-MAPPING-studio.md`, `AUDIT-site.md` § 11, code de `StudioIntegre.tsx`. Le Studio reste joignable par
« Mode expert : Studio 3D » et par les actions du dossier de projet (« Valider et préparer dans Studio »).

1. **Exécution des commandes de géométrie et de BIM** (catalogue de 175 commandes, `executant = 'studio-onglet'`) :
   créer / dimensionner un bâtiment, niveaux, étages, noyaux, ascenseurs, balcons, terrasses, attique, toitures,
   parkings, éléments paysagers, retouches ciblées. Sans onglet Studio ouvert, le chat met la commande « en attente ».
2. **Édition directe en 3D** (dessin libre VIS-25, déplacement d'objets, aménagement intérieur, végétation : cibles
   `studio-batiment`, `studio-interieur`, `studio-exterieur` du parcours).
3. **Lecture de plan** (DXF, PDF, images ; OCR, échelle, murs, ouvertures, cotes) et **photo calée** : le site garde le
   fichier et le transmet au Studio (LOT F5 / G6) ; la lecture elle-même tourne dans le Studio.
4. **Export IFC 4** (`mimmoza.studio.ifc4`), export DXF, import IFC / DXF / maillages (VIS-81).
5. **Scène 3D avec relief** (terrain mesuré envoyé au Studio) et contrôles géométriques (collisions, réparation).
6. **Nouveau projet 3D vierge** sans conversation (ancien bouton d'en-tête).
7. Préparation des scènes de rendu (paquet Unreal / Blender) ; les rendus eux-mêmes passent par `studio_jobs`.

Pour une seule interface, l'étape suivante est d'**embarquer le Studio dans le workspace** (cadre même origine,
l'ancien mode R2) : la poignée de main de `StudioIntegre` parle déjà à une `Window` ; il suffit de lui donner
`iframe.contentWindow` au lieu de `window.open(...)`. Non fait ici : c'est le cœur du pont Studio (agent 4) et cela
demande un essai réel avec le Studio chargé (relief, IFC, accusés du parcours). Proposé à la coordination.

## 2. Choix

- **Workspace** : l'ancien « Espace 3D » devient l'espace de travail du chat, même style, sans en-tête « Studio 3D ».
  Fermé au chargement et à chaque changement de conversation ; la préférence de **largeur** (côté / agrandi) est
  reprise de l'ancienne clé `mzia.atelier3d.fenetre`, jamais l'ouverture. L'état « réduit en bande » disparaît (fermer
  puis rouvrir rend la même chose, le contenu reste monté : rien n'est perdu).
- **Onglets du haut (Investissement, Promotion, Réhabilitation, Analyse rapide, Veille, API)** — proposition retenue :
  sur `/mimmozia` seulement, un bouton discret « Modules » (icône grille, libellé dès 1 024 px) déplie les deux lignes
  existantes sous l'en-tête (volet flottant, Échap ou changement de page pour fermer). Justification : (a) le chat est le
  point d'entrée, les modules sont des destinations occasionnelles ; (b) aucune page ne disparaît et la navigation
  reste la même partout ailleurs (pas de réapprentissage) ; (c) l'en-tête passe de 3 lignes à 1, la conversation gagne
  ≈ 4 rem de hauteur ; (d) mobile : inchangé, les modules étaient déjà dans le tiroir de navigation. Alternatives écartées :
  déplacer les modules dans la colonne (la colonne est réservée aux projets, conversations et documents du cahier) ;
  les supprimer de l'en-tête partout (trop de changement pour les pages métier hors périmètre UI-1).
- **Palette et marque** : le violet du logo reste l'identité (logo, orbe, pastille « projet en attente ») ; toute
  l'interface d'action passe au bleu Mimmoza `#24577D`. Le bleu ciel `#DCECF8` de la colonne fait le lien entre les deux.
  `#777C82` (cahier) est remplacé par `#6B7177` : 4,2:1 sur blanc ne passe pas le seuil AA de 4,5:1.
- **Documents du projet (colonne)** : seulement des données réelles — les travaux Studio de la conversation active
  (`studio_jobs` via `listerTravaux` : images, films, visites, avec leur statut). Les bilans, études, plans et
  maquettes BIM y entreront quand le Project Core exposera `projet_artefacts` (agents 3 et 5).
- **Plans DXF en pièce jointe** : acceptés (sélecteur, glisser-déposer) en voie « locale » : jamais envoyés au modèle ni
  au serveur, routés vers la lecture de plan existante (LOT G6). Sur l'accueil c'était déjà la règle (`indicePlanJoint`),
  mais `modeEnvoi` refusait le DXF : il ne pouvait pas être joint. Dans la conversation, seule la présence d'un DXF
  active ce routage (les PDF et images gardent leur voie actuelle). L'analyse des plans (autre agent) se branchera là.

## 3. Jetons de design (`src/spaces/copilot/theme/mpp-tokens.css`)

| Jeton | Valeur | Contraste sur blanc |
|---|---|---|
| `--mpp-fond` / `--mpp-surface` / `--mpp-surface-2` | `#FFFFFF` / `#F5F6F7` / `#EEF0F2` | — |
| `--mpp-ciel` / translucide / actif | `#DCECF8` / `rgb(220 236 248 / .78)` / `#C9E0F2` | — |
| `--mpp-texte` | `#202428` | 15,6:1 |
| `--mpp-texte-2` | `#6B7177` | 4,9:1 (4,6:1 sur `#F5F6F7`) |
| `--mpp-texte-2-ciel` | `#565C62` | ≥ 4,5:1 sur le bleu ciel |
| `--mpp-bord` / `--mpp-bord-fort` | `#E7E9EC` / `#D5D9DE` | — |
| `--mpp-bleu` (+ survol, doux) | `#24577D` (`#1C4766`, `#E8F1F8`) | 7,7:1 ; blanc sur bleu 7,7:1 |
| `--mpp-marque` | `#6D5DFC` (identité seulement) | — |
| `--mpp-vert` / `--mpp-orange` / `--mpp-rouge` | `#087C3E` / `#9A5B00` / `#B42318` | 5,3 / 5,4 / 6,6:1 |
| Tailles | conversation 15,5 px ; composants 17 px ; secondaire 13,5 px ; sections 22 px ; chiffres 30 px | — |
| Rayons | 12 / 14 / 18 px, pilule | — |
| Ombres | `0 1px 2px …/.04, 0 1px 3px …/.05` ; flottante `0 8px 24px …/.08` | — |
| Structure | colonne 264 px (rail 64) ; conversation 1 040 px max ; workspace `clamp(380px, 42vw, 720px)` | — |

## 4. Blocs AVANT → APRÈS (principaux)

**Workspace fermé par défaut** — `src/spaces/copilot/components/CopilotChat.tsx`

AVANT
```tsx
function lireEtatFenetre3D(): EtatFenetre3D {
  try {
    const valeur = window.localStorage.getItem(CLE_FENETRE_3D);
    return ETATS_FENETRE_3D.includes(valeur as EtatFenetre3D) ? valeur as EtatFenetre3D : 'ouvert';
  } catch {
    return 'ouvert';
  }
}
…
  const [fenetre3D, setFenetre3D] = useState<EtatFenetre3D>(lireEtatFenetre3D);
```
APRÈS
```tsx
  // UI-1 : état du workspace (fermé par défaut à chaque chargement et à chaque conversation).
  const workspace = useWorkspaceStore((s) => s.affichage);
  const demandeWorkspace = useWorkspaceStore((s) => s.demande);
  …
  // Nouvelle conversation (ou autre conversation) : le workspace repart fermé.
  useEffect(() => { fermerWorkspace(); }, [currentConversationId]);
```

**En-tête du panneau** — même fichier

AVANT
```tsx
<div className="mzia-fen__titre">Espace 3D<small>Dossier du projet</small></div>
…
<BoutonFenetre libelle="Réduire sur le côté" onClick={() => changerFenetre3D('reduit')}><GlypheReduire /></BoutonFenetre>
```
APRÈS
```tsx
<button type="button" className="mzia-fen__outil mpp-workspace__retour" onClick={fermerWorkspace}
  title="Revenir à la conversation (Échap en plein écran)" aria-label="Revenir à la conversation">
  <ArrowLeft size={15} /><span>Conversation</span>
</button>
<div className="mzia-fen__titre">{titreWorkspace}</div>
… agrandir (moitié) · plein écran · fermer
```

**Bouton « Studio 3D » de l'en-tête** — `src/components/AppShell.tsx`

AVANT
```tsx
              {/* Studio 3D : nouveau projet vierge, sans passer par une conversation. */}
              <BoutonStudio3D />
```
APRÈS
```tsx
              {estChat && (
                <button type="button" className="mpp-modules__bouton" aria-expanded={modulesOuverts}
                  aria-controls="mpp-modules" onClick={() => setModulesOuvertsSur(modulesOuverts ? null : clePage)} …>
                  <LayoutGrid size={15} aria-hidden="true" />
                  <span className="hidden lg:inline">Modules</span>
                </button>
              )}
```
(et `<BoutonStudio3D compact />` retiré de l'en-tête mobile ; lignes 2 et 3 enveloppées dans
`<div id="mpp-modules" hidden={estChat && !modulesOuverts}>`).

**Mode expert** — `src/spaces/copilot/MimmozIASidebar.tsx` (panneau Paramètres)

AVANT
```tsx
      <a className="mzia-settings__link" href="/compte" title="Paramètres du compte">
        <LogOut size={14} /> Paramètres du compte
      </a>
```
APRÈS
```tsx
      <a className="mzia-settings__link" href="/compte" title="Paramètres du compte">
        <LogOut size={14} /> Paramètres du compte
      </a>
      <BoutonStudio3D variante="expert" />
```

**Plans DXF** — `src/spaces/copilot/pieces-jointes/piecesJointesLogique.ts`

AVANT
```ts
const ACCEPT_BASE = 'image/png,image/jpeg,image/gif,image/webp,application/pdf';
…
export type ModeEnvoi = 'inline' | 'stockage';
```
APRÈS
```ts
const ACCEPT_BASE = 'image/png,image/jpeg,image/gif,image/webp,application/pdf,.dxf,application/dxf,image/vnd.dxf';
…
export type ModeEnvoi = 'inline' | 'stockage' | 'local';
export const TAILLE_MAX_PLAN_DXF = 20 * 1024 * 1024;
export function estPlanDxf(f: { name?: string; type?: string }): boolean { … }
// modeEnvoi : DXF ≤ 20 Mo → { ok: true, mode: 'local' }
```

**Bulles** — `src/spaces/copilot/components/CopilotMessage.tsx` (fichier de UI-2 : classes seulement)

AVANT
```tsx
      <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '10px 0' }}>
        <div style={{
…
    <div style={{ margin: '10px 0' }}>
```
APRÈS
```tsx
      <div className="copilot-message copilot-message--utilisateur" style={{ display: 'flex', justifyContent: 'flex-end', margin: '10px 0' }}>
        <div className="copilot-message__bulle" style={{
…
    <div className="copilot-message copilot-message--assistant" style={{ margin: '10px 0' }}>
```

**Barre de saisie** — `CopilotInput.tsx` réécrit (fichier complet dans le commit) : cartes de pièces jointes,
glisser-déposer (`onDragEnter/Over/Leave/Drop` sur toute la barre), `<label>` pour le champ, micro seulement si
`dictationSupported`, `Square` (arrêt) / `ArrowUp` (envoi), styles dans `CopilotInput.css`. Le hook est déstructuré
(la règle `react-hooks/refs` signalait 9 erreurs AVANT, 0 APRÈS).

Autres changements : `FollowupPanel` (prop `ouvertParDefaut`), `televersement.ts` (voie `local` pour le DXF, garde
`!estPlanDxf` avant la préparation photo), `MimmozIAPage.tsx` (`routerPlanJoint` extrait de `startWith` et partagé avec
`intercepterConversation`, glisser-déposer de l'accueil, libellés accessibles, bouton 3D de la saisie → workspace,
bandeau « Projet en 3D »), `BoutonStudio3D.tsx` (`variante="expert"`).

Fichiers créés : `theme/mpp-tokens.css`, `theme/mpp-chat.css`, `components/CopilotInput.css`,
`workspace/workspaceLogique.ts` (+ test), `workspace/workspace.store.ts`, `sidebar/DocumentsConversation.tsx`,
`e2e/ui1-captures.spec.ts`, `e2e/ui1-captures.mobile.spec.ts`, `e2e/ui1-outils.ts`.

## 5. Responsive et accessibilité

- **Ordinateur** : colonne 264 px (rail 64), conversation 1 040 px centrée, workspace à droite (42 vw, 380-720 px) ou
  moitié d'écran, ou plein écran.
- **Tablette (≤ 900 px)** : tout workspace ouvert passe en plein écran (retour : « Conversation ») ; la colonne reste
  rétractable jusqu'à 860 px, puis tiroir.
- **Smartphone (≤ 860 / 640 px)** : colonne en tiroir (bouton « menu », Échap, voile), saisie 16 px (pas de zoom iOS),
  cibles de 44 px (outils, retrait d'une pièce, documents), exports toujours visibles (pas de survol au toucher).
- **Clavier** : focus visible bleu sur toute la page et la colonne ; Échap ferme le volet Modules, sort du plein écran
  du workspace, ferme le tiroir mobile ; exports révélés au focus (`:focus-within`).
- **Libellés** : `aria-label` sur trombone, micro (état `aria-pressed`), envoi, arrêt, retrait de pièce, recherche,
  rail ; `aria-expanded`/`aria-controls` sur « Modules » et sur le repli de la colonne ; workspace `role="region"`
  nommé ; `<label>` (masqué) du champ de saisie.
- **Contrastes** : § 3 (tous ≥ 4,5:1 pour le texte).
- **`prefers-reduced-motion`** : transitions des jetons à 0 ms, plus de pulsation du micro, ni d'animation de la colonne,
  du workspace ou des exports.

## 6. Tests (commandes exactes, VM)

| Contrôle | Commande | Résultat |
|---|---|---|
| Nouveaux tests | `node --test src/spaces/copilot/workspace/workspaceLogique.test.ts src/spaces/copilot/pieces-jointes/piecesJointesLogique.test.ts` | **12/12** |
| Tests du copilot qui lisent les fichiers touchés | `cd src/spaces/copilot && node --test studio3d/missionPreparation3D.test.ts studio3d/vis21UneSeuleAction.test.ts studio3d/vis33CatalogueSelectionnable.test.ts studio3d/vis45ChatUnique.test.ts studio3d/vis30InterieurParcours.test.ts studio3d/vis20ParcoursChat.test.ts pieces-jointes/piecesJointesLogique.test.ts pieces-jointes/televersementTus.test.ts workspace/workspaceLogique.test.ts studio3d/planLuChat.test.ts studio3d/bim/bimChat.test.ts` | **86 réussis / 91**, 1 ignoré (jsdom absent), **4 échecs d'environnement** : « You installed esbuild for another platform » (le `node_modules` est celui de Windows) — tests de rendu par esbuild de `ParcoursGuide` et `PageCatalogueExterieur`, que je n'ai pas modifiés. À relancer sous Windows (§ 7). |
| tsc par morceaux (`_to_delete/ui1/tsc/tsconfig.ui1-{a..e}.json`, `extends tsconfig.app.json`) | `node node_modules/typescript/bin/tsc -p _to_delete/ui1/tsc/tsconfig.ui1-X.json` | a, b, c, d, e : **rc 0** (c relancé après la dernière modification de `CopilotChat.tsx` : rc 0 en 41 s). Témoin : un fichier volontairement faux donne bien rc 2. |
| ESLint (config du dépôt ; paquets ESLint recopiés dans la VM, sans téléchargement) | sur les 15 fichiers touchés, AVANT (`git show HEAD:`) et APRÈS | **38 → 29 problèmes** ; aucune erreur nouvelle ; −9 `react-hooks/refs` dans `CopilotInput.tsx`. Fichiers créés et `e2e/ui1-*` : 0. |
| `npm test` complet | non lancé dans la VM (appels coupés à 60-100 s ; esbuild Windows) | à lancer sous Windows (§ 7) |

Tests existants modifiés : **un seul fichier**, `piecesJointesLogique.test.ts` — **ajout** d'un test (DXF en voie
locale, plafond 20 Mo, `.dxf` dans le sélecteur), car la règle a changé (le DXF était refusé). Aucune assertion
existante modifiée.

## 7. Vérification visuelle et commandes PowerShell

**Je n'ai pas pu faire de capture réelle** : la VM ne peut ni lancer Vite (esbuild compilé pour Windows), ni ouvrir un
navigateur, et le computer-use est exclu. J'ai écrit un script Playwright qui se connecte avec un compte de test,
ouvre `/mimmozia`, **n'envoie aucun message**, et produit 7 captures par format (ordinateur 1 440×900, tablette
1 024×768) et 4 sur smartphone (390×844), avec des contrôles : pas de bouton « Studio 3D » dans l'en-tête, « Modules »
s'ouvre et se ferme à Échap, workspace caché par défaut, ouverture, plein écran, retour, colonne repliée.

```powershell
# 0) Jonction node_modules (le lien créé par la VM est illisible sous Windows)
cmd /c rmdir C:\Users\maigr\Dev\mimmoza-front-v2-ui1\node_modules
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-ui1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
git worktree repair C:\Users\maigr\Dev\mimmoza-front-v2-ui1
git worktree unlock C:\Users\maigr\Dev\mimmoza-front-v2-ui1

# 1) Site local (fenêtre 1)
cd C:\Users\maigr\Dev\mimmoza-front-v2-ui1
npm run dev

# 2) Captures (fenêtre 2) — compte de TEST existant
cd C:\Users\maigr\Dev\mimmoza-front-v2-ui1
New-Item -ItemType Directory -Force docs\mon-petit-promoteur\captures-ui1 | Out-Null
$env:E2E_EMAIL = "compte-de-test@exemple.fr"; $env:E2E_PASSWORD = "…"
npx playwright test e2e/ui1-captures.spec.ts e2e/ui1-captures.mobile.spec.ts
explorer docs\mon-petit-promoteur\captures-ui1

# 3) Tests
npm test
node --test src/spaces/copilot/workspace/workspaceLogique.test.ts src/spaces/copilot/pieces-jointes/piecesJointesLogique.test.ts
cd src\spaces\copilot; node --test studio3d/vis21UneSeuleAction.test.ts studio3d/vis20ParcoursChat.test.ts studio3d/vis30InterieurParcours.test.ts studio3d/vis33CatalogueSelectionnable.test.ts; cd ..\..\..
npx tsc -p tsconfig.app.json --noEmit
npx eslint src/components/AppShell.tsx src/spaces/copilot/components/CopilotChat.tsx src/spaces/copilot/components/CopilotInput.tsx src/spaces/copilot/MimmozIAPage.tsx src/spaces/copilot/MimmozIASidebar.tsx
```

**Comparaison avec le cahier (à confirmer sur les captures)** : fond blanc, colonne bleu ciel translucide rétractable
(§ 4 A) ; conversation centrée ≤ 1 100 px, blocs gris pour l'utilisateur, réponses sans bulle (§ 4 B) ; workspace
fermé par défaut, à droite ou plein écran, retour immédiat (§ 4 C, § 23) ; barre de saisie simple avec cartes de
pièces jointes, glisser-déposer, micro, envoi, arrêt (§ 15) ; rayons 12-18 px, ombres discrètes, plus de dégradé
violet (§ 3) ; menus métier repliés (§ 23). Restent hors UI-1 : rendus riches (UI-2), vues bilan / document du
workspace, Studio embarqué dans le workspace (§ 1).

## 8. Commit

Plomberie (VM) : `git update-index --add` des fichiers, `write-tree`, `commit-tree -p HEAD`, `update-ref
refs/heads/ui-design`. Identité : celle des commits du site, « Albé ». Hors commit : `_to_delete/ui1/` (configs tsc).

## 9. Restes et points ouverts

- Studio embarqué dans le workspace (cadre même origine) : à décider avec l'agent 4 (§ 1).
- Vues du workspace pour `bilan`, `etude-marche`, `variantes`, `document` : à enregistrer par UI-2 / agent 4
  (`enregistrerVueWorkspace`) ; d'ici là, repli lisible.
- Documents de la colonne : brancher `projet_artefacts` quand le Project Core l'expose.
- Le tiroir global (`CopilotRoot` / `CopilotDrawer`) garde `copilotTheme.ts` violet ; sa barre de saisie a le nouveau
  style. Un DXF y est retiré avec un message (pas de lecture de plan hors de la page Mimmo).
- Les anciennes feuilles (`MimmozIAPage.css`, `MimmozIASidebar.css`, `CopilotFenetres.css`) sont surchargées, pas
  épurées : à nettoyer une fois la refonte validée à l'écran.
- `CopilotMessage.tsx` : trois classes ajoutées (UI-2 prévenu dans `COORDINATION-UI.md`).
- Verrou déplacé : `mimmoza-front-v2\.git\stale-ui1-index-lock-1`. Le worktree est `locked` (sans effet).

## 10. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza « Mon petit promoteur », refonte de l'interface du chat, Phase 1 (agent UI-1 : design system et structure).
Dépôt site C:\Users\maigr\Dev\mimmoza-front-v2, worktree C:\Users\maigr\Dev\mimmoza-front-v2-ui1, branche ui-design
(partie de mpp-integration 79c25a89). Rien poussé ni déployé. Journal : docs/mon-petit-promoteur/UI-1-journal.md.

FAIT
1. Jetons de design : src/spaces/copilot/theme/mpp-tokens.css (variables --mpp-* : fond #FFF, surface #F5F6F7, ciel #DCECF8,
   bleu #24577D, texte #202428 / #6B7177, bordures #E7E9EC, vert #087C3E, orange #9A5B00, rouge #B42318 ; tailles 15,5 / 17 /
   13,5 / 22 / 30 px ; rayons 12-18 px ; colonne 264 px ; conversation 1 040 px). Violet = identité (logo, orbe) seulement.
2. Refonte visuelle de /mimmozia : src/spaces/copilot/theme/mpp-chat.css (chargée après les anciennes feuilles, qu'elle surcharge).
3. Workspace (ancien « Espace 3D ») FERMÉ par défaut : src/spaces/copilot/workspace/workspace.store.ts
   ouvrirWorkspace({ type, projetId?, livrableId?, conversationId?, affichage? }) / fermerWorkspace() /
   changerAffichageWorkspace('ferme'|'cote'|'large'|'plein') / enregistrerVueWorkspace(type, Composant).
   Types : projet3d, terrain, bim, plan, images, film, visite (dossier de projet existant), suivi (FollowupPanel),
   bilan, etude-marche, variantes, document (vue à enregistrer, sinon repli lisible). Logique pure testée : workspaceLogique.ts.
4. CopilotChat.tsx : barre « Mimmo » épurée, boutons « Suivi » et « Espace de travail », workspace à droite / moitié / plein
   écran, « Conversation » et Échap pour revenir ; le bandeau Suivi de projet va dans le workspace.
5. CopilotInput.tsx (+ CopilotInput.css) : barre de saisie simple, pièces jointes en cartes, glisser-déposer, plans DXF,
   micro si disponible, envoi / arrêt.
6. Plans DXF : piecesJointesLogique.ts (estPlanDxf, mode 'local', 20 Mo), televersement.ts, MimmozIAPage.tsx
   (routerPlanJoint partagé accueil + conversation) : jamais envoyés au modèle, routés vers la lecture de plan (LOT G6).
7. Colonne : bleu ciel translucide 264 px, section « Documents du projet » (studio_jobs réels de la conversation,
   clic → workspace), « Mode expert : Studio 3D » dans Paramètres (BoutonStudio3D variante="expert").
8. En-tête (AppShell) : bouton « Studio 3D » retiré ; sur /mimmozia, onglets métier et outils repliés derrière « Modules ».
9. CopilotMessage.tsx (fichier UI-2) : classes copilot-message--utilisateur / copilot-message__bulle / copilot-message--assistant
   seulement ; exports révélés au survol / focus par CSS.
10. e2e/ui1-captures.spec.ts + ui1-captures.mobile.spec.ts + ui1-outils.ts : captures Playwright (aucun message envoyé).

TESTS : 12/12 nouveaux ; 86/91 copilot touchés (4 échecs = esbuild Windows dans la VM, 1 ignoré) ; tsc par morceaux rc 0 ;
ESLint 38 → 29 problèmes sur les fichiers touchés, 0 nouveau. Captures NON faites (pas de navigateur dans la VM) : à lancer.

À FAIRE : lancer les captures et npm test sous Windows ; embarquer le Studio dans le workspace (iframe même origine,
StudioIntegre) avec l'agent 4 ; vues bilan/document du workspace (UI-2) ; documents projet_artefacts dans la colonne ;
épurer les anciennes feuilles CSS après validation.
```

## 11. Complément après le retour de UI-2 (commit 2 sur `ui-design`)

Demande de la coordination : écouter l'événement `mimmoza:workspace:ouvrir` de UI-2 et définir les jetons qu'il lit.

- **Événement** : `CopilotChat.tsx` écoute `mimmoza:workspace:ouvrir` sur `window` (page Mimmo seulement). Le
  `detail` de UI-2 (`{ genre, id, titre, projetId?, typeLivrable?, media?, visiteId? }`) est traduit par la fonction
  pure `typeDepuisCibleUi2` (`workspaceLogique.ts`), puis passé tel quel à la vue (`demande.cible`).
  `preventDefault()` est appelé **seulement si le workspace montre vraiment la cible** (`workspacePrendCible`) :
  une vue est enregistrée pour ce type, ou c'est une maquette BIM ou des plans (dossier du projet). Pour une image, un
  film, une visite, un bilan ou un document sans vue enregistrée, le composant de UI-2 garde son repli (plein écran,
  visionneuse IFC, `/visite/<id>`), plus juste qu'un workspace qui dirait « pas encore ».

AVANT (`CopilotChat.tsx`)
```tsx
  // Nouvelle conversation (ou autre conversation) : le workspace repart fermé.
  useEffect(() => { fermerWorkspace(); }, [currentConversationId]);
```
APRÈS
```tsx
  // Nouvelle conversation (ou autre conversation) : le workspace repart fermé.
  useEffect(() => { fermerWorkspace(); }, [currentConversationId]);
  // UI-2 : … `mimmoza:workspace:ouvrir` (annulable) …
  useEffect(() => {
    if (!showStudioDraft) return;
    const surOuvrir = (e: Event) => {
      const d = (e as CustomEvent<Record<string, unknown> | null>).detail;
      if (!d || typeof d !== 'object') return;
      const type = typeDepuisCibleUi2(d.genre, d.typeLivrable);
      if (!workspacePrendCible(type, type !== null && vueWorkspace(type) !== null) || !type) return;
      const ok = ouvrirWorkspace({ type, conversationId: currentConversationId ?? null, cible: d,
        projetId: typeof d.projetId === 'string' ? d.projetId : null, livrableId: typeof d.id === 'string' ? d.id : null });
      if (ok) { e.preventDefault(); setPleinEcran(false); }
    };
    window.addEventListener(EVENEMENT_OUVRIR_WORKSPACE, surOuvrir);
    return () => window.removeEventListener(EVENEMENT_OUVRIR_WORKSPACE, surOuvrir);
  }, [showStudioDraft, currentConversationId]);
```

- **Jetons** : `mpp-tokens.css` définit aussi les noms lus par `rendu.css` de UI-2, en alias des miens :
  `--mpp-bleu-ciel`, `--mpp-accent` (= `--mpp-bleu`), `--mpp-accent-2/3/4` (`#5B8DB8`, `#9DBEDB`, `#C9DCEC`, valeurs de
  UI-2), `--mpp-texte-secondaire`, `--mpp-bordure`, `--mpp-rayon-petit`, `--mpp-espace` (14 px), `--mpp-taille-texte`,
  `--mpp-taille-titre-composant`. Les noms déjà communs (`--mpp-fond`, `--mpp-surface`, `--mpp-texte`, `--mpp-vert`,
  `--mpp-orange`, `--mpp-rouge`, `--mpp-rayon`, `--mpp-ombre`, `--mpp-taille-secondaire`, `--mpp-taille-chiffre`) prennent
  mes valeurs : orange `#9A5B00` (5,4:1) au lieu du défaut `#A15C07`, texte secondaire `#6B7177`, conversation 15,5 px,
  chiffres 30 px.
- **COORDINATION-UI.md** : seulement un ajout (section « UI-1 — suite »). La section de UI-2 est intacte (vérifié).
- **Tests** : `node --test src/spaces/copilot/workspace/workspaceLogique.test.ts` → **5/5** (1 test ajouté) ;
  tsc morceaux a et c → rc 0 ; ESLint : toujours 29 problèmes (38 avant), aucun nouveau ; tests qui lisent
  `CopilotChat.tsx` (`missionPreparation3D`, `vis21`, `vis30`, `vis33`) : 39 réussis, 1 ignoré, 3 échecs esbuild de la VM
  (les mêmes qu'au § 6).
- **Fusion avec `ui-composants`** : les deux branches touchent `CopilotMessage.tsx` (UI-1 : 3 `className` seulement).
  En cas de conflit, garder la version de UI-2 et y remettre les trois classes du § 4.

Ajout au récapitulatif pour Codex :
```text
11. Workspace ↔ UI-2 : CopilotChat écoute `mimmoza:workspace:ouvrir` (détail de UI-2 : genre, id, projetId, typeLivrable…),
    le traduit (typeDepuisCibleUi2) et appelle preventDefault() seulement s'il montre vraiment la cible (vue enregistrée,
    ou BIM / plans dans le dossier) ; sinon le repli de UI-2 s'applique. La cible est transmise à la vue (demande.cible).
12. mpp-tokens.css définit aussi les alias lus par rendu.css de UI-2 (--mpp-accent, --mpp-bleu-ciel, --mpp-accent-2/3/4,
    --mpp-texte-secondaire, --mpp-bordure, --mpp-rayon-petit, --mpp-espace, --mpp-taille-texte, --mpp-taille-titre-composant).
```
