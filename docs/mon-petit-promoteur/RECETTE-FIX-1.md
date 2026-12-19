# RECETTE-FIX-1 — correctifs des bugs relevés par RECETTE-SITE-1

Date : 19/12/2026 · branche `recette-fix-1` (partie de `mep-59`, 61cd179f) · agent RECETTE-FIX-1.
Périmètre : site seulement (`src/`, `vercel.json`). Aucune fonction Supabase, aucune migration, aucun interrupteur.
Source : `docs/mon-petit-promoteur/RECETTE-SITE-1.md`, § 4.

## Bugs pris / laissés

| § | Bug | Décision |
|---|---|---|
| 4.1 | `vercel.json` : `/api/keys`, `/api/playground`, `/api/developer`, `/api/billing` non réécrites vers `index.html` (F5 ou lien partagé → 404 Vercel) | **Corrigé** |
| 4.2 | `/api` en 500 en développement | Déjà corrigé par RECETTE-SITE-1 (vite.config.ts) — vérifié, rien à faire |
| 4.3 | Avatar « AM » codé en dur | **Corrigé** |
| 4.4 | AdminGuard sans `?suite=` | **Corrigé** |
| 4.5a | Titre d'onglet « Démonstration — visite 360° — Visite 360° · Mimmoza », faux en vue maquette | **Corrigé** (petit, sans effet ailleurs) |
| 4.5b | Bandeau cookies qui recouvre le bas des panneaux BIM / Images & film pro | Laissé : choix de mise en page (décaler les panneaux ou le bandeau), à décider par Albé |
| 4.5c | Contraste faible des textes d'exemple de la carte « Connexion à votre espace Pro » | Laissé : retouche de charte graphique, à valider visuellement par Albé |
| 4.5d | `billing_catalogue_versions` lue deux fois en développement | Laissé : effet du mode strict de React en développement seulement (une lecture en production), pas un bug |

## 4.1 — vercel.json

**Vérification en production : impossible d'ici.** `https://mimmoza.vercel.app` est refusé par le mandataire réseau de la machine
(curl : 403 du mandataire) et WebFetch refuse `/api/*` (robots.txt : `Disallow: /api/`). `/tarifs` répond bien la page du site.
L'analyse reste celle du dépôt : il n'y a **aucun dossier `api/`** de fonctions Vercel, et la réécriture SPA exclut tout `api/…`,
donc `/api/keys` rechargée tombe sur la 404 de Vercel. À contrôler par Albé après mise en production (commande en fin de journal).

Correctif : une réécriture ajoutée **après** la règle SPA (Vercel applique la première qui correspond ; la règle SPA reste la
première vers `index.html`, ce que lit `vis31CatalogueMatieres.test.ts`). Seules les quatre pages React sont visées ;
`/api/`, `/api/runner/…` et tout autre `/api/*` restent non réécrits (comme avant). Source en groupe d'expression régulière
(`(?:…)` non capturants, forme acceptée par path-to-regexp comme la règle existante).

AVANT
```json
    { "source": "/((?!api/|studio/).*)", "destination": "/index.html" }
```
APRÈS
```json
    { "source": "/((?!api/|studio/).*)", "destination": "/index.html" },
    { "source": "/(api/(?:keys|playground|developer|billing)(?:/.*)?)", "destination": "/index.html" }
```

## 4.3 — Avatar de l'en-tête (`src/components/AppShell.tsx`, deux endroits : barre du haut et tiroir mobile)

Nouveau module pur `src/lib/auth/initialesCompte.ts` : nom complet (premier + dernier mot, « Jean-Pierre Dupont » → JD),
sinon partie locale de l'e-mail découpée sur `. _ - +` (« albe.maigre@… » → AM ; avant : « AL »), sinon `null`.
Visiteur non connecté ou compte sans rien d'exploitable : icône neutre `UserRound` (lucide-react, déjà utilisé).

AVANT
```tsx
function buildInitials(fullName: string | undefined, email: string | undefined): string {
  const trimmed = (fullName ?? "").trim();
  if (trimmed) {
    const parts  = trimmed.split(/\s+/).filter(Boolean);
    const first  = parts[0] ? parts[0][0] : "";
    const second = parts[1] ? parts[1][0] : "";
    const initials = (first + second).toUpperCase();
    if (initials) return initials;
  }
  return (email ?? "M").trim().slice(0, 2).toUpperCase();
}
…
{account && account.initials ? account.initials : "AM"}
```
APRÈS
```tsx
// RECETTE-FIX-1 : initiales du compte connecté (nom, sinon e-mail) ; undefined = icône neutre, plus de « AM » codé en dur.
function buildInitials(fullName: string | undefined, email: string | undefined): string | undefined {
  return initialesCompte(fullName, email) ?? undefined;
}
…
{account && account.isAuthenticated && account.initials ? account.initials : <UserRound className="h-4 w-4" aria-hidden="true" />}
```
(+ `UserRound` dans l'import lucide-react, + `import { initialesCompte } from "@/lib/auth/initialesCompte";`)

## 4.4 — AdminGuard (`src/spaces/admin/components/AdminGuard.tsx`)

Nouveau module `src/lib/auth/redirectionConnexion.ts` (`cheminConnexionAvecSuite`), même forme que `PrivateRoute`
(laissé tel quel). `ConnexionPage` lit `?suite=` via `suiteInterne` et y navigue après connexion.

AVANT
```tsx
    return <Navigate to="/connexion" replace state={{ from: location }} />;
```
APRÈS
```tsx
    // RECETTE-FIX-1 : ?suite= pour revenir à la page d'administration demandée après connexion (comme PrivateRoute).
    return <Navigate to={cheminConnexionAvecSuite(location)} replace state={{ from: location }} />;
```

## 4.5a — Titre de l'onglet de la visite (`src/pages/visite/VisitePage.tsx`)

Nouveau module `src/pages/visite/titreOnglet.ts` (`titreOngletVisite`). Le manifeste de démo n'est pas modifié (lu par `manifeste.test.ts`).
Résultat : « Démonstration — Visite 360° · Mimmoza » ; en `?vue=maquette` : « Démonstration — Maquette 3D · Mimmoza ».

AVANT
```tsx
  useEffect(() => {
    const precedent = document.title;
    document.title = etat.type === "pret" ? `${etat.manifeste.titre} — Visite 360° · Mimmoza` : "Visite 360° · Mimmoza";
    return () => { document.title = precedent; };
  }, [etat]);
```
APRÈS
```tsx
  const vue = recherche.get("vue");
  useEffect(() => {
    const precedent = document.title;
    // RECETTE-FIX-1 : plus de « — visite 360° — Visite 360° », et « Maquette 3D » en vue maquette.
    document.title = titreOngletVisite(etat.type === "pret" ? etat.manifeste.titre : null, vue);
    return () => { document.title = precedent; };
  }, [etat, vue]);
```

## Tests

Nouveau : `src/lib/auth/recetteFix1.test.ts` (7 tests) — réécritures Vercel simulées dans l'ordre (pages /api/* → index.html,
SPA et Studio inchangés, autres /api/* non réécrits, cohérence avec App.tsx et vite.config.ts) ; initiales ; absence de « AM »
dans AppShell ; ?suite= de l'AdminGuard (encodage, décodage, acceptation par ConnexionPage) ; titre d'onglet.
Aucun test existant modifié, aucun golden touché.

## À vérifier par Albé après mise en production (PowerShell)

```powershell
foreach ($p in '/api/keys','/api/playground','/api/developer','/api/billing','/tarifs') {
  $r = Invoke-WebRequest -Uri "https://mimmoza.vercel.app$p" -SkipHttpErrorCheck
  "{0,-18} {1}  {2}" -f $p, $r.StatusCode, ([regex]::Match($r.Content,'<title>(.*?)</title>').Groups[1].Value)
}
```
Attendu : 200 et le titre « Mimmoza — analyse foncière… » pour les cinq (avant correctif : 404 pour les quatre /api/*).

## Contrôles

- `npm test` : 2777 tests / 2761 réussis / 0 échec / 16 ignorés (base mep-59 : 2770 / 2754 / 0 ; +7 nouveaux).
- `npx tsc -b` : 0 erreur.
- `npx vite build` : OK (1 min 46 s), dist supprimé.
- Rien à déployer côté Supabase ; le correctif `vercel.json` part avec le prochain déploiement Vercel du site.
