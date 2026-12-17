# RECETTE-SITE-1 — recette « navigateur » du site (MEP 46 à 54), sans écriture en production

Date : nuit du 17 au 18/12/2026 · branche `recette-site-1` (partie de `mep-54`, fa1ab1fc) · agent RECETTE-SITE-1.

## 1. Ce qui a été fait

- Site lancé en local depuis le worktree (`npx vite --port 5174 --host 127.0.0.1`), avec un `.env.local` **non commité**
  (URL Supabase + clé anon publique), supprimé à la fin.
- Chrome sans écran (swiftshader pour le WebGL), via Python playwright. Un contexte de navigateur neuf par page :
  aucune session, aucun stockage partagé. **Aucune connexion, aucune inscription, aucune commande** : rien n'a été écrit en base.
- Pour chaque page : capture, erreurs console (`pageerror` + `console.error`), requêtes en échec (4xx/5xx, requêtes avortées),
  temps de chargement (jusqu'au réseau au repos et à la fin des écrans « Chargement… »).
- Script réutilisable : `scripts/recette/recette-site.py` (aucune dépendance nouvelle : Python 3 + playwright déjà présents).

### Limite importante de cet essai

La machine de recette **ne peut pas joindre `fwvrqngbafqdaekbdfnm.supabase.co`** (mandataire réseau : `ERR_TUNNEL_CONNECTION_FAILED`).
Toutes les lectures Supabase ont donc échoué ici (3 à 6 par page, surtout `billing_catalogue_versions?active=eq.true`
lue par `src/lib/billing/grilleActiveNavigateur.ts`). Le script les range à part (« bloquées par le réseau de la machine
de recette ») et ne les compte pas comme des erreurs du site. Conséquences :
- les pages sont vérifiées dans le cas « Supabase injoignable » : elles s'affichent toutes quand même (bon signe : pas d'écran blanc) ;
- **les tarifs affichés sur /tarifs sont ceux de la grille embarquée** (49 € / 149 € HT), pas ceux lus en base : à revérifier par Albé ;
- les réponses 4xx/5xx de Supabase (RLS, colonnes, fonctions) n'ont **pas** pu être observées : à refaire sur le poste d'Albé (§ 5).

## 2. Résultats page par page (passage complet du 17/12 à 23 h)

Captures complètes hors dépôt : `/home/claude/rec1-captures/` ; trois captures utiles dans `docs/mon-petit-promoteur/recette-site-1/`.

| Page | Statut | Erreurs (hors réseau bloqué) | Chargement | Constat | Capture |
|---|---|---|---|---|---|
| `/` (connexion + analyse express) | OK | aucune | 2,8 s | formulaires affichés | connexion-accueil.png |
| `/decouvrir` | OK | aucune | 3,1 s | | decouvrir.png |
| `/tarifs` | OK | aucune | 2,9 s | Découverte gratuit, Indépendant 49 € HT/mois (39 € annuel), Pro 149 € HT/mois (129 € annuel) — grille embarquée | tarifs.png |
| `/api` (page publique) | OK après correctif | **500 en local avant correctif** (bug 4.2) | 2,8 s | | api-publique.png |
| `/aide`, `/securite`, `/cgv`, `/cgu`, `/mentions-legales`, `/politique-confidentialite` | OK | aucune | 2,1 – 2,6 s | | aide.png … confidentialite.png |
| `/inscription` (affichage seul) | OK | aucune | 2,6 s | rien n'a été soumis | inscription-affichage-seul.png |
| `/visite/demo` (360°) | OK | aucune | 4,3 s | | visite-demo-360.png |
| `/visite/demo?vue=maquette` | **OK** | aucune | 3D en ≈ 20 s (swiftshader) | voir § 3 | maquette-demo-3d.png, -bim, -dpgf, -pro-glb |
| `/maquette-3d` | OK | aucune | 4,2 s | « Visitez votre plan en 3D », boutons Choisir un plan / Voir un exemple | maquette-3d.png |
| `/banque`, `/banque/dossier` | OK | aucune | 2,1 s | « Bientôt disponible — L'espace Banque est en préparation » | banque.png, banque-sous-page.png |
| `/page-qui-n-existe-pas` | OK | aucune | 2,0 s | vraie page 404 (« Page introuvable ») | page-inconnue-404.png |
| `/accueil`, `/mimmozia`, `/dashboard`, `/promoteur`, `/marchand-de-bien`, `/rehabilitation`, `/apporteur`, `/compte`, `/jetons`, `/abonnement` | OK | aucune | 0,7 – 1,0 s | redirection vers `/connexion?suite=<page>` | accueil-connecte.png … |
| `/admin`, `/admin/utilisateurs` | OK | aucune | 0,9 s | redirection vers `/connexion` **sans `?suite=`** (bug 4.4) | admin.png |

Aucune `pageerror` (exception JavaScript non rattrapée) et aucun `console.error` propre au site sur l'ensemble des 29 pages.

## 3. Maquette de démonstration (`/visite/demo?vue=maquette`)

- **Ce n'est pas la maquette d'Ascain.** La démo est « Maison R+1 · démonstration » (`public/visite-demo/maquette-3d.json`),
  12 pièces, 160 m² habitables. Le contrôle « total ≈ 1 599 341 € HT (COLLECTIF-1) » ne s'applique donc pas ici ;
  la maquette proposée d'Ascain ne s'ouvre qu'après une étude dans le chat (connexion requise) — à vérifier par Albé pendant sa mission.
- **Vue 3D** : canvas affiché, étages RDC / R+1, liste des pièces. OK.
- **Vue BIM** (bouton « Maquette / BIM ») : panneau « Vue BIM · chiffrage », **Total HT 238 012 €** « Estimation — à valider
  par un professionnel », 17 lots (00 Installation de chantier 13 600 €, 03 Gros œuvre 44 558 €, 07 Menuiseries ext. 41 070 €…).
  Objets recolorés par lot. OK.
- **DPGF complète** : s'ouvre ; 50 lignes chiffrées, valeur 2026-09, **Total HT 238 011,68 €**, aléas 0 %, TVA 47 602,34 €,
  TTC 285 614,02 €. Cohérent avec le panneau (238 012 € arrondi). OK.
- **Images & film pro → « Télécharger la maquette (.glb) »** (export local, rien n'est envoyé) : **OK, correctif GLB-EXPORT-1 confirmé** —
  fichier de 11,3 Mo, en-tête `glTF`, plus `maquette-complete.json` (18 455 caractères), en ≈ 65 s sur la machine de recette
  (rendu logiciel, 2 processeurs partagés ; bien plus rapide sur la carte graphique d'Albé). Résumé affiché :
  « 10,8 Mo · facade 153, cloison 84, sol 15, plafond 13, toiture 1, … ».
- Remarque d'essai : lors de deux passages, l'onglet a planté (« Target crashed ») pendant l'export ; c'était au moment où
  d'autres agents lançaient `tsc -b` et des tests (mémoire libre < 2 Go). Rejoué seul : l'export aboutit à chaque fois.
  Ce n'est pas une régression du site, mais un rappel : l'export .glb demande plusieurs centaines de Mo au navigateur.

## 4. Bugs et défauts trouvés (par gravité)

Aucun bloquant. Rien qui empêche la mission réelle d'Albé.

### 4.1 Moyen (à vérifier en production) — liens directs vers `/api/keys`, `/api/playground`, `/api/developer`, `/api/billing`

- **Cause probable** : `vercel.json`, réécriture `"/((?!api/|studio/).*)" → /index.html`. Tout chemin commençant par `api/`
  est exclu de la réécriture ; or ces quatre adresses sont des pages React (routes de `src/App.tsx` l. 561–567) et le dépôt
  n'a pas de dossier `api/` de fonctions Vercel. Un rechargement (F5) ou un lien partagé vers `/api/keys` devrait donc donner
  la 404 de Vercel. La navigation dans l'application, elle, marche (routage côté navigateur). `/api` seul n'est pas touché.
- **Non vérifié en production** (machine de recette sans accès au site en ligne) : Albé, ouvrir `https://<site>/api/keys` dans un nouvel onglet.
- **Correctif proposé** (non appliqué : touche au déploiement) :

AVANT (`vercel.json`)
```json
    { "source": "/((?!api/|studio/).*)", "destination": "/index.html" }
```
APRÈS
```json
    { "source": "/api/:page(keys|playground|developer|billing)/:reste*", "destination": "/index.html" },
    { "source": "/api/:page(keys|playground|developer|billing)", "destination": "/index.html" },
    { "source": "/((?!api/|studio/).*)", "destination": "/index.html" }
```

### 4.2 Faible (local seulement) — `/api` renvoyait 500 en développement — **CORRIGÉ** (commit séparé)

- **Cause** : `vite.config.ts` l. 22, `PAGES_API_FRONT` ne laissait au front que `/api/keys|playground|developer|billing` ;
  la page publique `/api` (lien « API » de l'en-tête et de `/decouvrir`) partait au relais du runner de Studio (port 4820)
  → `ECONNREFUSED` → 500 quand Studio ne tourne pas. Sans effet en production (Vercel sert `/api` par la réécriture).
- Correctif trivial et isolé (configuration de développement seulement), vérifié : `/api` → 200, `/api/runner/x` et `/api/` partent toujours au runner.

AVANT
```ts
/** Pages React du front rangées sous /api/ : servies par le front, jamais relayées au runner. */
const PAGES_API_FRONT = /^\/api\/(?:keys|playground|developer|billing)(?:[/?#]|$)/;
```
APRÈS
```ts
/** Pages React du front rangées sous /api (la page publique /api elle-même, puis /api/keys…) : servies par le front,
 *  jamais relayées au runner. RECETTE-SITE-1 : /api seul partait au runner (500 en local sans Studio). */
const PAGES_API_FRONT = /^\/api(?:[?#]|$)|^\/api\/(?:keys|playground|developer|billing)(?:[/?#]|$)/;
```

### 4.3 Faible (cosmétique) — un visiteur non connecté voit l'avatar « AM »

- **Cause** : `src/components/AppShell.tsx` l. 766 et l. 1047 : `{account && account.initials ? account.initials : "AM"}`.
  Tout visiteur anonyme voit des initiales « AM » à côté de « Mon compte · Connexion / inscription » (captures tarifs.png, banque.png, 404).
- **Correctif proposé** (non appliqué : changement visible, à décider par Albé) :

AVANT
```tsx
{account && account.initials ? account.initials : "AM"}
```
APRÈS
```tsx
{account && account.initials ? account.initials : <UserRound className="h-4 w-4" aria-hidden="true" />}
```
(icône `UserRound` de lucide-react, déjà utilisé dans le projet ; même remplacement aux deux endroits.)

### 4.4 Faible — `/admin` non connecté : retour à l'accueil au lieu de l'administration après connexion

- **Cause** : `src/spaces/admin/components/AdminGuard.tsx` l. 87 renvoie vers `/connexion` sans `?suite=` (alors que
  `PrivateRoute` le fait) ; `ConnexionPage` ne lit que `?suite=` (l. 179), donc après connexion Albé arrive sur `/accueil`.
- **Correctif proposé** :

AVANT
```tsx
    return <Navigate to="/connexion" replace state={{ from: location }} />;
```
APRÈS
```tsx
    const suite = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/connexion?suite=${suite}`} replace state={{ from: location }} />;
```

### 4.5 Très faible (cosmétique)

- Titre de l'onglet sur la maquette de démo : « Démonstration — visite 360° — Visite 360° · Mimmoza » (redondant, et faux en vue maquette).
  Cause : `src/pages/visite/VisitePage.tsx` l. 94 ajoute « — Visite 360° » au titre du manifeste, qui le contient déjà
  (`public/visite-demo/manifest.json` : « Démonstration — visite 360° »). Proposé : manifeste → « Démonstration » ; et en vue maquette,
  suffixe « Maquette 3D · Mimmoza ».
- Le bandeau cookies (« J'ai compris ») recouvre le bas des panneaux « Vue BIM » et « Images & film pro » (bouton
  « Télécharger la maquette (.glb) » masqué tant qu'on n'a pas cliqué « J'ai compris »). Une fois accepté, il ne revient pas.
- Page `/` : dans la carte « Connexion à votre espace Pro », le sous-titre et les textes d'exemple des champs (« vous@exemple.com »,
  « Votre mot de passe ») sont presque invisibles sur le fond violet (contraste faible).
- La table `billing_catalogue_versions` est lue deux fois par page en développement (double effet du mode strict de React ; une fois en production).

## 5. Relancer la recette (poste d'Albé, Windows / PowerShell)

Sur le poste d'Albé, Supabase est joignable : le script verra alors aussi les vraies erreurs 4xx/5xx de la base.

```powershell
cd <dossier du dépôt mimmoza-front-v2>
# 1) dans une première fenêtre : le site en local
npx vite --port 5174 --host 127.0.0.1
# 2) dans une seconde fenêtre. Prérequis une seule fois si absents : pip install playwright ; python -m playwright install chromium
#    (le script trouve seul Chrome dans C:\Program Files\Google\Chrome\Application\chrome.exe ; sinon il prend le Chromium de playwright)
python scripts\recette\recette-site.py --base http://127.0.0.1:5174 --captures $env:TEMP\recette-captures
# ou contre le site en ligne, en lecture seule :
python scripts\recette\recette-site.py --base https://<adresse-du-site> --captures $env:TEMP\recette-captures-prod
```

Options : `--seulement maquette-demo,tarifs` (cas choisis), `--visible` (navigateur visible), `--chrome <chemin de chrome.exe>`.
Sortie : tableau Markdown à l'écran, `resultats.json` et captures dans le dossier `--captures`. Code de sortie 1 si une page est KO.

## 6. Fichiers

- `scripts/recette/recette-site.py` (nouveau)
- `docs/mon-petit-promoteur/RECETTE-SITE-1.md` (ce journal)
- `docs/mon-petit-promoteur/recette-site-1/maquette-demo-bim.jpg`, `maquette-demo-dpgf.jpg`, `maquette-demo-pro-glb.jpg`
- `vite.config.ts` (commit séparé, correctif 4.2, développement seulement)

Tests : aucun test existant modifié ; aucun golden touché ; aucune fonction Supabase modifiée (rien à déployer) ; aucun interrupteur.
