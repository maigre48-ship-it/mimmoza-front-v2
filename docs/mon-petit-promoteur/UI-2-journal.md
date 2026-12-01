# UI-2 « composants conversationnels » — journal

Programme « Mimmoza — Mon petit promoteur », refonte du chat (cahier Phase 2, §§ 5 à 19). Date : 01/12/2026.
Rien n'est poussé ni déployé ; aucun paquet installé ; aucune donnée de production lue.

| | |
|---|---|
| Worktree | `C:\Users\maigr\Dev\mimmoza-front-v2-ui2` |
| Branche | `ui-composants`, partie de `mpp-integration` `79c25a89` |
| Contrat (1er commit, seul) | `0879fa265efa4701d68db7078b94a040fe19becc` — `supabase/functions/_shared/conversation/blocs.ts` (+ `blocs.test.ts`) |

## 0. Fil de l'eau (UTC)

- 13:11 Lecture du cahier (28 §§), de `ARCHITECTURE_CIBLE.md` (§§ 7, 8, 11), de `audit/AUDIT-site.md` (studio_jobs,
  bim-livrables) et du journal d'intégration (méthode git par plomberie).
- 13:20 Worktree : `git worktree add --no-checkout -b ui-composants ../mimmoza-front-v2-ui2 mpp-integration`, fichier `.git`
  remis en chemin relatif (comme `-integ` et `-ui1`), `read-tree HEAD`, `checkout-index` par lots (appels coupés au hasard
  entre 5 et 85 s : extraction reprise jusqu'à 0 manquant ; 3 fichiers tronqués par une coupure repérés à la taille
  et réécrits par `git cat-file blob`, empreintes vérifiées). `node_modules` : lien symbolique de la VM vers
  `..\mimmoza-front-v2\node_modules` (jonction Windows à recréer, § 9).
- 13:40 Lecture du code : `CopilotMessage.tsx` (451 l.), `ChatMessage`/`ActiveToolCall`, `decouperSegments`
  (```mimmoza-chart```), moteur `_shared/finance/bilan` (`ResultatBilanUnique`, `Montant{valeur,formule,source}`),
  `calculer_bilan_financier` (`chat_bilan_vente_v1`), `get_bilan_promoteur`, `summarizeDvfDedicated` /
  `summarizeDvfFromSmartScore`, `studio_jobs` (`TravailStudio`, `ResultatImage/Film/Visite`), vue `v_jobs` (M6),
  `projet_versions` (M3), `lib/bim/livrablesBim.ts`, `studio3d/visionneuseIfc` (`VisionneuseIfcParesseuse`).
- 14:05 Contrat écrit, 12/12 (`node --test` et adaptateur Deno), tsc strict rc 0, ESLint 0 (paquets ESLint recopiés dans la
  VM : l'ESLint lu sur le montage dépasse 80 s).
- 14:33 Commit `0879fa26` (contrat seul). `COORDINATION-UI.md` (Studio) créé avec la section UI-2 (ajout `>>`).
- 14:40-15:50 Étape 2 : adaptateurs, composants, registre, page de démonstration ; 19/19 au premier passage.
- 15:52 `CopilotMessage.tsx` branché (6 points, § 3). tsc ciblé rc 0 (2 configurations), ESLint : 4 erreurs corrigées
  (échappement inutile, `setState` dans un effet, page de démo : composant et point d'entrée séparés, `window` modifié).
  Windows ne distingue pas `Demo.tsx` / `demo.tsx` : le point d'entrée s'appelle `principal.tsx` ; l'ancien `demo.tsx`
  (jamais commité) est rangé dans `_to_delete\ui2\demo.tsx.ancien` (suppression interdite).
- 16:05 Commit `153d6d70` (composants + branchement).
- 16:25 Captures : la VM n'a pas de navigateur ; la page de démonstration est assemblée par esbuild dans le conteneur
  cloud (outils déjà présents, rien installé, rien écrit dans le dépôt ; bouchons pour le client Supabase et la
  visionneuse IFC, que la démonstration n'appelle pas), puis photographiée par Chrome sans affichage (1280 px et 390 px).
  Retouches visuelles qui en découlent : actions des variantes superposées à l'image (plus de vide réservé), sur écran
  tactile visibles après sélection seulement ; « Actualiser » dans la carte du livrable ; plan ajusté à 500 px de haut
  au zoom 1 ; médias isolés (BIM, film, visite, plan) limités à 760 px de large ; millions avec 2 décimales (12,48 M€).

## 1. Le contrat (`supabase/functions/_shared/conversation/blocs.ts`, commit `0879fa26`)

Module pur, aucune dépendance (ni `URL`, ni DOM, ni Deno). Front : `@shared/conversation/blocs` ; Edge :
`../_shared/conversation/blocs.ts` ; Node : chemin relatif.

```ts
interface MessageBlocs { version: 1; projetId?: string; versionProjet?: string; blocs: Bloc[] }
type Bloc = BlocTexte | BlocGalerieVariantes | BlocGrilleLivrables | BlocSyntheseFinanciere | BlocEtudeMarche
  | BlocGalerieImages | BlocListeDocuments | BlocProgressionTaches | BlocApercuPlan | BlocApercuBim
  | BlocVideo | BlocVisiteVirtuelle | BlocAction;          // + BlocInvalide, produit par le validateur seulement
interface Chiffre { valeur: number; unite: 'EUR'|'EUR_M2'|'PCT'|'M2'|'MOIS'|'NOMBRE'; source: 'calcule'|'saisi'|'defaut'; ref: string; formule?: string }
interface RefMedia { seau: 'studio-rendus'|'bim-livrables'|'visites'; chemin: string; url?: string; largeur?: number; hauteur?: number }
interface ImageProjet { id; media: RefMedia; nature: 'rendu_fidele'|'inspiration_ia'; legende; origine: { type: 'studio_job'|'livrable'; id }; versionSource? }
interface ActionUtilisateur { action: NomAction; projetId: string; versionProjet?: string; objet: { type: TypeObjet; id: string }; contexte? }
```

Règles du validateur (`validerMessageBlocs`, `validerBloc`, `validerActionUtilisateur`) :
- clés inconnues refusées partout ; textes bornés, sans caractères de contrôle ; identifiants `[A-Za-z0-9][A-Za-z0-9_.:-/#]*` ;
- tout `Chiffre` exige `source` ET `ref` ; unités imposées par champ (marge de variante en PCT, montants en EUR…) ;
- synthèse financière : marge = CA − prix de revient (± 1 €) et taux = marge / CA (± 0,05 pt), sinon refus ;
- médias : seaux du projet seulement, chemin sans `..`, `/` initial ni `//` ; une `url` n'est admise que si c'est
  l'URL https du stockage (`/storage/v1/object/{sign|public|authenticated}/<seau>/<chemin>`) du MÊME fichier ;
- image : `nature` obligatoire ; variante : `image` explicite (`null` si aucun rendu) ; film « prêt » sans fichier et
  visite « prête » sans identifiant refusés ; aperçu de plan PNG/SVG ; maquette BIM = fichier `.ifc` ;
- étude de marché : au moins une source, chaque source avec `date` (null si inconnue) ; fourchette ordonnée ;
- enveloppe invalide → `ok: false` (le texte s'affiche seul) ; bloc invalide → `bloc_invalide` + `texteFallback`.
Transport : ```` ```mimmoza-blocs ```` dans le texte (`encoderBlocsDansTexte` / `separerBlocsDuTexte`, bloc ouvert masqué),
clé `mimmoza_blocs` d'une sortie d'outil (`blocsDeSortieOutil`) ; action : ```` ```mimmoza-action ```` (`encoderAction` /
`lireAction`).

## 2. Composants (`src/spaces/copilot/rendu/`, commit `153d6d70` puis retouches § 0)

| Type de bloc | Composant | Points clés |
|---|---|---|
| `texte` | `BlocTexteRendu` | Markdown par `markdownToSafeHtml` (convertisseur assaini existant) |
| `galerie_variantes` | `GalerieVariantes` | 3 colonnes / carrousel < 720 px, image 4:3, marge 28 px, meilleure marge unique en vert, sélection `aria-pressed`, actions au survol/focus/sélection |
| `grille_livrables` | `GrilleLivrables` | 2 colonnes (1 sous 420 px), cartes 90-120 px cliquables en entier, statut réel, progression, « Actualiser » |
| `synthese_financiere` | `SyntheseFinanciere` | 4 grands chiffres, barre + liste de répartition, moteur et date, « Bilan promoteur détaillé » |
| `etude_marche` | `EtudeMarche` | indicateurs présents seulement, courbe SVG si ≥ 3 points, comparables dépliables, sources datées, confiance |
| `galerie_images` | `GalerieImages` | grandes images, nature toujours écrite, plein écran (Échap, ←, →, focus rendu), téléchargement, Régénérer / Modifier |
| `liste_documents` | `ListeDocuments` | format, taille, statut, téléchargement signé |
| `progression_taches` | `ProgressionTaches` | étapes, « n sur N », détail dépliable, Annuler / Reprendre si `jobId` |
| `apercu_plan` | `ApercuPlan` | `<img>` PNG/SVG, niveaux, zoom, défilement, plein écran, « Ouvrir dans l'éditeur » |
| `apercu_bim` | `ApercuBim` | aperçu puis `VisionneuseIfcParesseuse` (three + web-ifc chargés au clic seulement) |
| `video` | `CarteVideo` | affiche + durée ; `<video preload="none">` créé au clic ; en production : progression, aucun bouton Lire |
| `visite_virtuelle` | `CarteVisite` | grande image, « Commencer la visite » (workspace, sinon `/visite/<id>`) |
| `action` | `BlocActions` | boutons toujours visibles |
| `bloc_invalide` | `BlocInvalideRendu` | phrase de secours lisible |

- Registre fermé : `RegistreBlocs.tsx` (type mappé exhaustif) + `registreTypes.ts` (vérifié par test). Aucun code du modèle.
- `RenduRiche.tsx` : un `CopilotRenderBoundary` par bloc ; chargé par `lazy()` seulement si le message porte des blocs.
- Workspace (UI-1) : `workspace.ts` émet `mimmoza:workspace:ouvrir` (annulable) avec `{ genre, id, titre, projetId,
  versionProjet, typeLivrable?, media?, visiteId? }`. Non pris (`preventDefault` absent) → repli : message à l'orchestrateur
  (`ouvrir_livrable`, `afficher_bilan`, `visualiser_3d`…), visionneuse dans le fil (BIM) ou page `/visite/<id>`.
- Actions : `actions.ts` — locales (ouvrir, télécharger, visite, 3D) ou message « libellé lisible + ```mimmoza-action``` » ;
  sans `projetId` dans le message, les actions vers l'orchestrateur ne sont pas affichées (rien n'est deviné).
- Médias : `medias.ts` — URL signée 1 h (`studio-rendus`, `bim-livrables`), publique (`visites`), cache ; résolution
  quand l'élément approche de l'écran (`IntersectionObserver`), `loading="lazy"`.
- Accessibilité : textes alternatifs (légende + nature), `aria-label` des cartes, `role="progressbar"`, focus visible,
  dialogue modal au clavier, `prefers-reduced-motion`.

### Jetons visuels (UI-1 non publiés au moment du travail)
Variables lues : `--mpp-fond #FFFFFF`, `--mpp-surface #F5F6F7`, `--mpp-bleu-ciel #DCECF8`, `--mpp-accent #24577D`,
`--mpp-texte #202428`, `--mpp-texte-secondaire #6B7076` (le `#777C82` du cahier est un peu clair pour 13 px sur blanc),
`--mpp-bordure #E7E9EC`, `--mpp-vert #087C3E`, `--mpp-orange #A15C07`, `--mpp-rouge #B42318`, `--mpp-rayon 14px`,
`--mpp-rayon-petit 12px`, `--mpp-ombre`, `--mpp-taille-texte 15px`, `--mpp-taille-titre-composant 17px`,
`--mpp-taille-secondaire 13px`, `--mpp-taille-chiffre 28px`, `--mpp-accent-2/3/4` (répartition). Si UI-1 choisit
d'autres noms, une seule table à changer : le haut de `rendu.css`.

### Adaptateurs (données EXISTANTES → blocs, aucun calcul financier)
| Source | Fonction | Remarques |
|---|---|---|
| Moteur unique `ResultatBilanUnique` | `syntheseDepuisBilanUnique` | marge = `margeNette`, taux = `margeSurCaPct`, coût = `prixRevientHT` (+ `totalStructure` s'il est non nul, formule écrite) ; provenance du moteur recopiée |
| `calculer_bilan_financier` (`chat_bilan_vente_v1`) | `syntheseDepuisChatBilan` | postes « saisi », totaux « calculé » ; partiel / incohérent → null (ancienne carte) |
| `get_bilan_promoteur` | `syntheseDepuisBilanEnregistre` | brouillon signalé ; convention différente (marge ≠ CA − PR) → null |
| `get_dvf_comparables` (dédiée et repli SmartScore) | `etudeMarcheDepuisDvf` | médiane sinon moyenne ; date de source = transaction la plus récente ; confiance ≥ 30 / ≥ 10 |
| `studio_jobs` | `galerieDepuisTravaux`, `videoDepuisTravail`, `visiteDepuisTravail` | rendus du Studio = `rendu_fidele` ; terminé sans fichier = indisponible |
| `v_jobs` | `progressionDepuisVJobs` | statuts normalisés M6, erreur en détail |
| `bim-livrables` | `apercuBimDepuisLivrables`, `apercuPlanDepuisLivrables`, `documentsDepuisLivrables` | |
| tout | `grilleDepuisSources` | « à actualiser » si `version_id` ≠ version courante |
| `projet_versions` | `variantesDepuisVersions` | logements = `graphe.units` (v2), sinon null ; marge seulement si un bilan réel est fourni |

## 3. Blocs AVANT → APRÈS (`src/spaces/copilot/components/CopilotMessage.tsx`)

1. Imports — AVANT
```tsx
import { useDocumentUi } from '../document/documentUi.store';
const CopilotThematicMaps = lazy(() => import('../maps/CopilotThematicMaps').then(m => ({ default: m.CopilotThematicMaps })));
```
APRÈS
```tsx
import { useDocumentUi } from '../document/documentUi.store';
// UI-2 (MPP) : réponses structurées — blocs du contrat `_shared/conversation/blocs.ts` rendus par un registre fermé.
import { extraireRendus, texteBulleUtilisateur } from '../rendu/extraction';
const CopilotThematicMaps = lazy(() => import('../maps/CopilotThematicMaps').then(m => ({ default: m.CopilotThematicMaps })));
```
2. Chargement paresseux — AVANT
```tsx
const ParcelDecisionDossier = lazy(() =>
```
APRÈS
```tsx
// UI-2 : module des composants chargé seulement pour un message qui porte des blocs (anciens messages : rien).
const RenduRiche = lazy(() => import('../rendu/RenduRiche').then((m) => ({ default: m.RenduRiche })));
const ParcelDecisionDossier = lazy(() =>
```
3. Extraction — AVANT
```tsx
  const { resume } = useCopilotStreaming();
```
APRÈS
```tsx
  const { resume } = useCopilotStreaming();
  // UI-2 : blocs validés (sorties d'outils, flux, ```mimmoza-blocs```) ; texte sans les blocs techniques.
  const rendus = useMemo(() => extraireRendus(message), [message]);
```
4. Texte visible — AVANT
```tsx
  const { visibleText, factualReport } = useMemo(() => {
    if (!dossier || message.status !== 'complete') return { visibleText: message.text, factualReport: '' };
    const match = /(^|\n)#{1,3}\s+Ce qu['’]il faut retenir\b/im.exec(message.text);
    if (!match || match.index < 100) return { visibleText: message.text, factualReport: '' };
    const splitAt = match.index + match[1].length;
    return { visibleText: message.text.slice(splitAt), factualReport: message.text.slice(0, splitAt).trim() };
  }, [dossier, message.status, message.text]);
```
APRÈS
```tsx
  const { visibleText, factualReport } = useMemo(() => {
    const texte = rendus.texteVisible;
    if (!dossier || message.status !== 'complete') return { visibleText: texte, factualReport: '' };
    const match = /(^|\n)#{1,3}\s+Ce qu['’]il faut retenir\b/im.exec(texte);
    if (!match || match.index < 100) return { visibleText: texte, factualReport: '' };
    const splitAt = match.index + match[1].length;
    return { visibleText: texte.slice(splitAt), factualReport: texte.slice(0, splitAt).trim() };
  }, [dossier, message.status, rendus.texteVisible]);
```
5. Bulle de l'utilisateur — AVANT
```tsx
    const texteVisible = blocFilm ? sansBlocScenario(blocParcours.visible) : blocParcours.visible;
…
          {blocFilm && <br />}
          {texteVisible}
```
APRÈS
```tsx
    // UI-2 : bloc ```mimmoza-action``` (action d'un composant : projet, version, objet) masqué ; une pastille le signale.
    const blocAction = texteBulleUtilisateur(blocFilm ? sansBlocScenario(blocParcours.visible) : blocParcours.visible);
    const texteVisible = blocAction.visible;
…
          {blocFilm && <br />}
          {blocAction.action && <span style={{ … }}>Action</span>}
          {blocAction.action && <br />}
          {texteVisible}
```
6. Rendu — AVANT
```tsx
      {appelsAction.length > 0 && (
        <div style={{ marginTop: 8 }}>
```
APRÈS
```tsx
      {/* UI-2 : composants métiers des réponses structurées (registre fermé, données validées). */}
      {rendus.rendus.length > 0 && <CopilotRenderBoundary label="Contenu structuré"><Suspense fallback={<div style={{ minHeight: 120 }} />}>
        <RenduRiche rendus={rendus.rendus} envoyer={onSend} />
      </Suspense></CopilotRenderBoundary>}
      {appelsAction.length > 0 && (
        <div style={{ marginTop: 8 }}>
```
Un message sans blocs suit exactement l'ancien chemin (`texteVisible === message.text`, aucun module chargé).

## 4. Tests exacts (VM Linux du PC, Node 22.23.5 ; worktree `mimmoza-front-v2-ui2`)

| Suite | Commande | Résultat |
|---|---|---|
| Contrat | `node --test supabase/functions/_shared/conversation/blocs.test.ts` | **12/12** |
| Contrat, adaptateur Deno | `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/conversation/blocs.test.ts` | **12/12** |
| Rendu (extraction, adaptateurs avec le VRAI moteur de bilan, actions, workspace, format, registre fermé, données synthétiques isolées) | `node --test src/spaces/copilot/rendu/rendu.test.ts` (pris par `npm test`) | **19/19** |
| Non-régression : tests existants qui lisent `CopilotMessage.tsx` | `node --test src/spaces/copilot/studio3d/missionPreparation3D.test.ts` / `vis45ChatUnique.test.ts` / `vis85Integration.test.ts` | **21/21, 6/6, 6/6** |
| tsc contrat (strict, lib ES2022 seule, `noUnusedLocals`) | `tsc -p tsconfig.contrat.json` (VM) | rc 0 |
| tsc rendu (config du dépôt `tsconfig.app.json` + `noUnusedLocals` ; RenduRiche, démo, adaptateurs et tout leur graphe) | `tsc -p tsconfig.rendu.json` | rc 0 |
| tsc `CopilotMessage.tsx` (config du dépôt) | `tsc -p tsconfig.message.json` | rc 0 |
| ESLint (config du dépôt, paquets recopiés dans la VM) | 33 fichiers `rendu/**` + `CopilotMessage.tsx` + contrat | 0 erreur, 0 avertissement |

Aucun test existant modifié. Non lancés : `npm test` complet (les autres suites ne lisent ni n'importent les fichiers
touchés ; un premier essai a montré des fichiers à plus de 40 s sur ce montage : 8 fichiers passés, 2 coupés, non
comptés), `deno test` réel (Deno absent), tests navigateur.

## 5. Captures (données synthétiques, dessins vectoriels générés ; aucune photo)
`docs/mon-petit-promoteur/ui2-captures/` : `ordinateur-variantes.png`, `ordinateur-variantes-selection.png`,
`ordinateur-livrables.png`, `ordinateur-bilan.png`, `ordinateur-etude-de-marche.png`, `ordinateur-perspectives.png`,
`ordinateur-galerie-plein-ecran.png`, `ordinateur-dossier-banque.png`, `ordinateur-taches.png`,
`ordinateur-plan-bim-film-visite.png`, `ordinateur-repli-bloc-refuse.png`, `mobile-variantes.png`, `mobile-livrables.png`,
`mobile-bilan.png`. Faites hors du PC (voir § 0) : police du système, sans la feuille Tailwind du site. À refaire sur le
vrai site avec les commandes du § 7.

## 6. Points ouverts
- **Agent B** : émettre `mimmoza_blocs` dans les sorties d'outils ou ```mimmoza-blocs``` dans le texte ; lire
  ```mimmoza-action``` (`lireAction`) dans le message utilisateur ; renseigner `projetId` / `versionProjet`.
- **Flux** : pour des blocs portés par un événement de flux, ajouter `blocs?: unknown` à `ChatMessage`
  (`types/copilot.types.ts`) et le remplir dans `useCopilotStreaming` (fichiers hors de mon périmètre). `extraireRendus`
  le lit déjà.
- **Exports PDF/Office** (`utils/exportCopilotPdf.ts`, hors périmètre) : un ```mimmoza-blocs``` resterait en JSON dans
  l'export ; appeler `separerBlocsDuTexte(texte).visible` avant l'export.
- **UI-1** : écouter `mimmoza:workspace:ouvrir` et appeler `preventDefault()` ; publier les jetons `--mpp-*`.
- Les variantes n'auront de marge qu'avec un bilan par version (`projet_versions` + moteur unique) : à brancher côté serveur.
- Fichiers hors commit : `_to_delete\ui2\demo.tsx.ancien` ; lien `node_modules` de la VM (jonction Windows, § 7) ;
  verrous déplacés `mimmoza-front-v2\.git\stale-ui2-HEAD-lock-*` ; objets `tmp_obj_*` laissés par git (suppression interdite).

## 7. Commandes PowerShell

```powershell
# Jonction node_modules (le lien créé par la VM n'est pas lisible sous Windows)
cmd /c rmdir C:\Users\maigr\Dev\mimmoza-front-v2-ui2\node_modules
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-ui2\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree unlock C:\Users\maigr\Dev\mimmoza-front-v2-ui2

# Tests
cd C:\Users\maigr\Dev\mimmoza-front-v2-ui2
node --test supabase/functions/_shared/conversation/blocs.test.ts src/spaces/copilot/rendu/rendu.test.ts
node --test src/spaces/copilot/studio3d/missionPreparation3D.test.ts src/spaces/copilot/studio3d/vis45ChatUnique.test.ts src/spaces/copilot/studio3d/vis85Integration.test.ts
npx eslint src/spaces/copilot/rendu src/spaces/copilot/components/CopilotMessage.tsx supabase/functions/_shared/conversation
npm test

# Page de démonstration (développement seulement) puis captures
npm run dev
Start-Process "http://localhost:5173/src/spaces/copilot/rendu/demo/index.html"
# (vérifier le port affiché par Vite ; boutons « Largeur : mobile » et « Workspace simulé » en haut de page)

# Récupération du contrat par l'agent B
git -C C:\Users\maigr\Dev\mimmoza-front-v2-<worktree de B> cherry-pick 0879fa26
```

## 8. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (React/Vite + Supabase Edge Deno). Programme « Mon petit promoteur », refonte du chat, agent UI-2
(composants conversationnels). Rien de poussé ni déployé ; aucun paquet installé.

DÉPÔT — worktree C:\Users\maigr\Dev\mimmoza-front-v2-ui2, branche ui-composants (depuis mpp-integration 79c25a89).
Commits : 0879fa26 (contrat seul), 153d6d70 (composants + branchement), puis retouches visuelles + journal + captures.

CONTRAT — supabase/functions/_shared/conversation/blocs.ts (pur, sans dépendance ; front : @shared/conversation/blocs).
Message { version: 1, projetId?, versionProjet?, blocs }. 13 blocs : texte, galerie_variantes, grille_livrables,
synthese_financiere, etude_marche, galerie_images, liste_documents, progression_taches, apercu_plan, apercu_bim, video,
visite_virtuelle, action. Validateur sans confiance : clés inconnues refusées ; tout Chiffre {valeur, unite, source
calcule|saisi|defaut, ref} ; synthèse cohérente (marge = CA − PR ± 1 €, taux = marge/CA ± 0,05) ; médias = fichiers des
seaux studio-rendus / bim-livrables / visites seulement ; images avec nature rendu_fidele | inspiration_ia ; bloc invalide
→ bloc_invalide + phrase lisible. Transport : ```mimmoza-blocs``` (texte) ou clé mimmoza_blocs (sortie d'outil).
Action : ActionUtilisateur { action, projetId, versionProjet?, objet: {type, id}, contexte? } envoyée en
« libellé lisible + ```mimmoza-action``` » (encoderAction / lireAction), bloc masqué dans la bulle.

FRONT — src/spaces/copilot/rendu/ : extraction.ts, RegistreBlocs.tsx (registre fermé, type mappé exhaustif),
RenduRiche.tsx (lazy, un CopilotRenderBoundary par bloc), composants/ (GalerieVariantes, GrilleLivrables,
SyntheseFinanciere, EtudeMarche, GalerieImages, ListeDocuments, ProgressionTaches, ApercuPlan, ApercuBim avec la
VisionneuseIfc existante chargée au clic, CarteVideo, CarteVisite, BlocActions, BlocInvalideRendu), actions.ts,
workspace.ts (événement DOM annulable « mimmoza:workspace:ouvrir » pour le workspace de UI-1, repli sinon), medias.ts
(URL signées), format.ts, rendu.css (variables --mpp-* avec défauts du cahier), adaptateurs/ (bilan : moteur unique,
calculer_bilan_financier, get_bilan_promoteur ; marché : get_dvf_comparables ; livrables : studio_jobs, v_jobs,
bim-livrables, projet_versions), demo/ (page de développement, données synthétiques, jamais routée).
CopilotMessage.tsx : extraireRendus(message) ; texte sans blocs ; RenduRiche après le texte ; pastille « Action ».
Anciens messages : inchangés.

TESTS — blocs.test.ts 12/12 (node et adaptateur Deno) ; rendu.test.ts 19/19 ; missionPreparation3D 21/21, vis45ChatUnique
6/6, vis85Integration 6/6 ; tsc ciblé rc 0 (contrat, rendu, CopilotMessage) ; ESLint 0. npm test complet non relancé.

À FAIRE — agent B : émettre les blocs et lire les actions ; ChatMessage.blocs + flux ; export PDF : retirer
```mimmoza-blocs``` ; UI-1 : écouter l'événement du workspace et publier les jetons ; bilan par version pour les marges.
```
