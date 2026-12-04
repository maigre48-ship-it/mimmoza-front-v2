# IMAGES-4 — Verrou de vente des images 4K avant la mise en production n° 8 (03/12/2026)

Branche site **`images-4`**, créée depuis `mpp-integration-8` (ec696e94), avance rapide de celle-ci (aucune autre
branche modifiée). Rien n'a été poussé, déployé, migré ni posé (aucun secret, aucun appel réel).

## 1. Problème

En production (MEP-7), `commande-image-v1` est déployée, `RENDU_DEVIS_SECRET` est posé, et le chat ne propose la
commande que si `COPILOT_COMMANDE_IMAGES=actif` (éteint). Mais la branche `mpp-integration-8` ajoute dans l'Espace 3D le
bouton « Commander en 4K » (`CarteCommandeImage.tsx`), et `commande-image-v1` ignorait le statut « bientôt » du module
M14 de la grille MC-0 : après la MEP-8, **tout utilisateur** aurait pu commander une image 4K à 1 490 jetons la vue, alors
qu'Albé n'a pas décidé d'ouvrir la vente (et que le rendu dépend de son PC allumé).

Constat annexe : la fonction **déjà en production** (MEP-7) n'a pas de verrou non plus ; seul l'absence de bouton et
l'interrupteur du chat éteint la protègent (un appel direct avec un JWT valide serait accepté). Le déploiement de
l'étape 3 du plan n° 8 (avec IMAGES-4) ferme ce trou.

## 2. Conception retenue (la plus simple et la plus sûre)

- **Source de vérité du statut « bientôt »** : la même que le configurateur de mission (`_shared/mission-carte/
  configurateur.ts`) et le devis de mission (`_shared/billing/mission.ts`) : `moduleMission('M14').statutOffre` dans
  `_shared/billing/catalogue.ts` (grille `2026-12-a`), dont la table `billing_catalogue` (MC-0) est le miroir testé
  (`catalogue-table.test.ts`). Aujourd'hui : `'bientot'`. Aucune lecture en base, aucun nouvel interrupteur à oublier :
  ouvrir la vente à tous = passer M14 à `'disponible'` dans la grille (décision de prix d'Albé, procédure MC-0).
- **Liste d'essai** : secret `RENDU_COMMANDES_ESSAI` = uuid séparés par virgules / points-virgules / espaces ; toute
  entrée non-uuid est ignorée ; absent ou vide → personne. La comparaison ignore la casse.
- **Fermée par défaut** : ni M14 disponible, ni compte d'essai → fermée (module absent du catalogue → fermée aussi).
- **Où** : nouveau module pur `_shared/rendu/venteImages.ts` (règles) + `traiterCommandeImageVerrouillee` dans
  `commande-image-v1/handler.ts`, seul appelé par `index.ts` (un test le vérifie dans le texte de `index.ts`).
  - `capacites` fermée → `200 { ok: true, etape: 'capacites', ouverte: false, raison, capacites: null }` ; ouverte →
    réponse d'avant + `ouverte: true`.
  - `devis` / `confirmer` fermée → `403 { ok: false, code: 'vente_fermee', message }`, **avant** toute lecture de la
    source et toute réservation. Un devis signé pendant l'essai ne peut plus être confirmé si le compte est retiré.
  - `suivre` / `annuler` restent permis : une commande déjà passée doit pouvoir être suivie, réglée ou remboursée.
- Pourquoi un point d'entrée distinct plutôt qu'un verrou dans `etablirDevis` / `confirmerCommande` : les suites
  existantes (commande, handler, integration8-capacites) appellent ces fonctions sans verrou et devaient rester vertes
  sans modification ; le cœur `traiterCommandeImage` reste donc tel quel (tests), et la fonction déployée passe
  obligatoirement par le verrou.
- **Chat** : l'outil `commander_image` (`copilot-chat/agent/commande-image.ts`) n'importe pas le cœur, il **appelle la
  fonction `commande-image-v1` par HTTP** avec le JWT de l'utilisateur : il passe donc par le même verrou. Le refus
  (403, message « … bientôt disponible. Aucun jeton n'a été réservé. ») est relayé tel quel (`status: 'error'`). Aucun
  changement nécessaire dans `supabase/functions/copilot-chat/` (non modifié). Amélioration possible, plus tard, côté
  agent du chat : lire `capacites.ouverte` pour ne pas même proposer l'outil quand la vente est fermée.
- **Site** : le panneau de l'Espace 3D demande l'état de la vente (`commandeImage.vente()`, action « capacites ») et
  n'affiche **aucun** bouton « Commander en 4K » (visionneuse et historique) tant que le serveur n'a pas dit
  `ouverte: true` (inconnu, réseau, ancienne fonction → fermé). La carte, si elle est ouverte et que le serveur dit
  fermé, affiche « Bientôt disponible » + la raison, sans formulaire ni bouton de commande (seul « Fermer ») ; une
  commande déjà passée reste suivie.
- Textes utilisateur : « La commande d’images 4K pour la commercialisation sera bientôt disponible. » ; refus : « La
  commande d’images 4K n’est pas encore ouverte : elle sera bientôt disponible. Aucun jeton n’a été réservé. »

## 3. Changements (AVANT → APRÈS)

### 3.1 `supabase/functions/_shared/rendu/venteImages.ts` (NOUVEAU)
AVANT : n'existait pas.
APRÈS (extrait) :
```ts
export function statutModuleImage(): StatutOffre | null {
  return moduleMission(CODE_MODULE_IMAGE)?.statutOffre ?? null;
}
export function lireComptesEssai(brut: string | undefined | null): string[] { /* uuid seulement, minuscules, sans doublon */ }
export function etatVente(userId: string, v: VerrouVente): EtatVente {
  const statut = v.statutModule === undefined ? statutModuleImage() : v.statutModule;
  if (statut === 'disponible') return { ouverte: true, raison: null };
  const id = typeof userId === 'string' ? userId.toLowerCase() : '';
  if (estUuid(id) && Array.isArray(v.comptesEssai) && v.comptesEssai.some((c) => typeof c === 'string' && c.toLowerCase() === id)) {
    return { ouverte: true, raison: null };
  }
  return { ouverte: false, raison: RAISON_VENTE_FERMEE };
}
```

### 3.2 `supabase/functions/commande-image-v1/handler.ts`
AVANT :
```ts
export async function traiterCommandeImage(req: Request, userId: string, d: DependancesCommande): Promise<Response> {
  if (req.method !== 'POST') return repondre({ statutHttp: 405, … });
  let corps: Record<string, unknown>;
  try { … corps = JSON.parse(brut) … } catch { return repondre({ statutHttp: 400, … 'json_invalide' … }); }
  switch (corps['action']) { … }
}
```
APRÈS :
```ts
async function lireCorps(req: Request) { /* mêmes 405 / 400 qu'avant */ }

/** Cœur SANS verrou de vente (tests du parcours) ; la fonction déployée passe par traiterCommandeImageVerrouillee. */
export async function traiterCommandeImage(req, userId, d) {
  const l = await lireCorps(req);
  return l.ok ? await router(l.corps, userId, d) : l.reponse;
}

export async function traiterCommandeImageVerrouillee(req, userId, d, verrou: VerrouVente) {
  const l = await lireCorps(req);
  if (!l.ok) return l.reponse;
  const vente = etatVente(userId, verrou);
  const action = l.corps['action'];
  if (action === 'capacites') {
    if (!vente.ouverte) return repondre({ statutHttp: 200, corps: { ok: true, etape: 'capacites', ouverte: false, raison: vente.raison, capacites: null } });
    const r = lireCapacites(d);
    return repondre({ statutHttp: r.statutHttp, corps: { ...r.corps, ouverte: true } });
  }
  if ((action === 'devis' || action === 'confirmer') && !vente.ouverte) {
    return repondre({ statutHttp: 403, corps: { ok: false, code: 'vente_fermee', message: MESSAGE_VENTE_FERMEE } });
  }
  return await router(l.corps, userId, d);
}

async function router(corps, userId, d) { switch (corps['action']) { /* inchangé */ } }
```

### 3.3 `supabase/functions/commande-image-v1/index.ts`
AVANT :
```ts
import { CORS, repondre, traiterCommandeImage } from './handler.ts';
…
    return await traiterCommandeImage(req, data.user.id, {
      …
      maintenant: () => Date.now(),
    });
```
APRÈS :
```ts
import { CORS, repondre, traiterCommandeImageVerrouillee } from './handler.ts';
import { lireComptesEssai } from '../_shared/rendu/venteImages.ts';
…
    return await traiterCommandeImageVerrouillee(req, data.user.id, {
      …
      maintenant: () => Date.now(),
    }, { comptesEssai: lireComptesEssai(env('RENDU_COMMANDES_ESSAI')) }); // IMAGES-4 : statut M14 lu dans le catalogue
```
(+ `RENDU_COMMANDES_ESSAI` dans l'en-tête « SECRETS LUS ».) Taille mesurée : 11 fichiers, 0,195 Mo (avant 0,189 Mo).

### 3.4 `src/lib/studio/commandeImageLogique.ts`
AVANT : le client n'avait que `capacites()` (vues / ambiances).
APRÈS : ajout de
```ts
export interface EtatVenteImages { ouverte: boolean; raison: string | null; capacites: CapacitesCommande | null }
export function lireVente(c: unknown): EtatVenteImages | null { /* ok: true ET ouverte booléen, sinon null (inconnu) */ }
// dans clientCommandeImage :
    async vente(): Promise<EtatVenteImages | null> {
      return lireVente(await appeler(invoke, { action: 'capacites' }));
    },
```
`capacites()` est inchangée.

### 3.5 `src/spaces/copilot/studio3d/FilmVisitePanel.tsx`
AVANT :
```tsx
  const [commandeSource, setCommandeSource] = useState<TravailStudio | null>(null);
…
          {(() => { const t = travaux.find(x => x.id === visionneuse.id); return t && peutCommanderImage(t)
…
        onRelancer={indispo ? undefined : relancer} relance={relance} onCommanderImage={indispo ? undefined : setCommandeSource}
```
APRÈS :
```tsx
  const [commandeSource, setCommandeSource] = useState<TravailStudio | null>(null);
  // IMAGES-4 — « Commander en 4K » n'apparaît que si le serveur dit la vente OUVERTE pour ce compte (sinon : rien).
  const [venteOuverte, setVenteOuverte] = useState(false);
  useEffect(() => {
    let vivant = true;
    void commandeImage.vente().then((v) => { if (vivant) setVenteOuverte(v?.ouverte === true); }).catch(() => { /* inconnu : fermé */ });
    return () => { vivant = false; };
  }, []);
…
          {(() => { const t = travaux.find(x => x.id === visionneuse.id); return t && venteOuverte && peutCommanderImage(t)
…
        onRelancer={indispo ? undefined : relancer} relance={relance} onCommanderImage={indispo || !venteOuverte ? undefined : setCommandeSource}
```

### 3.6 `src/spaces/copilot/studio3d/CarteCommandeImage.tsx`
a) État de la vente et correctif ESLint `react-hooks/set-state-in-effect` (ancienne ligne 98).
AVANT :
```tsx
  const [occupe, setOccupe] = useState<Occupation>(null);
…
  useEffect(() => {
    if (initial?.etat) return;
    const id = commandeMemorisee(stockage, source.id);
    if (!id) return;
    setOccupe('suivre');
    void client.suivre(id).then((r) => {
```
APRÈS :
```tsx
  // IMAGES-4 : null = inconnu (formulaire d'avant ; le serveur tranche) ; ouverte: false = « Bientôt disponible ».
  const [vente, setVente] = useState<EtatVenteImages | null>(initial?.vente ?? null);
  // Réouverture d'une commande mémorisée : « suivre » dès le premier rendu (au lieu d'un setState dans l'effet).
  const [occupe, setOccupe] = useState<Occupation>(() => (!initial?.etat && commandeMemorisee(stockage, source.id) ? 'suivre' : null));
…
  useEffect(() => {
    if (initial?.etat) return;
    const id = commandeMemorisee(stockage, source.id);
    if (!id) return; // « suivre » : état de départ de `occupe` (même condition)
    void client.suivre(id).then((r) => {
```
Même condition, même valeur : la carte est montée avec `key={source.id}` et `stockage` / `client` sont stables, donc
l'état « suivre » est simplement posé un rendu plus tôt (plus de rendu en cascade).

b) Lecture de la vente à l'ouverture.
AVANT :
```tsx
  useEffect(() => {
    if (initial?.etat || initial?.capacites !== undefined || typeof client.capacites !== 'function') return;
    void client.capacites().then(appliquerCapacites).catch(() => { /* … */ });
  }, [client, initial?.etat, initial?.capacites, appliquerCapacites]);
```
APRÈS :
```tsx
  useEffect(() => {
    if (initial?.etat || initial?.capacites !== undefined || initial?.vente !== undefined) return;
    if (typeof client.vente === 'function') {
      void client.vente().then((v) => {
        if (!monte.current || !v) return;
        setVente(v);
        appliquerCapacites(v.capacites);
      }).catch(() => { /* inconnu : le serveur tranche */ });
      return;
    }
    if (typeof client.capacites !== 'function') return;
    void client.capacites().then(appliquerCapacites).catch(() => { /* … */ });
  }, [client, initial?.etat, initial?.capacites, initial?.vente, appliquerCapacites]);
```
c) Rendu.
AVANT :
```tsx
    {/* ── 1-3. Choix, devis, confirmation (avant toute commande) ── */}
    {!etat && <>
```
APRÈS :
```tsx
    {/* ── IMAGES-4 : vente fermée → aucun formulaire, aucun bouton de commande ── */}
    {!etat && vente?.ouverte === false && <div className="mzia-commande__ferme" role="status">
      <p><b>Bientôt disponible</b></p>
      <p>{vente.raison}</p>
    </div>}

    {/* ── 1-3. Choix, devis, confirmation (avant toute commande) ── */}
    {!etat && vente?.ouverte !== false && <>
```

### 3.7 `docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-8.md`
Ajouts : en-tête IMAGES-4 ; étape 0.0 (avance rapide `mpp-integration-8` ← `images-4`) ; test `images4-verrou-vente`
dans 0.2 (attendu 9) ; correctif `:98` retiré des remarques connues ; **étape 3.0** (uuid par requête SQL en lecture
seule, `npx supabase secrets set "RENDU_COMMANDES_ESSAI=<uuid>" --project-ref fwvrqngbafqdaekbdfnm --yes`, retour
arrière `secrets unset`) ; comportement attendu après déploiement ; étape 7.0 (autre compte : aucun bouton) ; retour
arrière du secret ; restes.

## 4. Tests (exécutés dans la VM, 03/12/2026)

Nouveaux (échouent sur l'ancien code : exports `traiterCommandeImageVerrouillee`, `venteImages.ts`, `lireVente`
absents — vérifié en retirant les changements : `ERR_MODULE_NOT_FOUND` / `does not provide an export named 'lireVente'`) :

| Fichier | Résultat | Couvre |
|---|---|---|
| `supabase/functions/commande-image-v1/tests/images4-verrou-vente.test.ts` | **9/9** | M14 « bientôt » → fermé par défaut ; secret illisible → personne ; fermé : `capacites` ouverte:false + raison, devis/confirmer 403 sans lecture ni réservation ; M14 ouvert → devis + commande ; compte d'essai ouvert, autre compte refusé ; devis d'essai non confirmable après retrait (0 réservation, 0 soumission) ; suivre permis ; outil `commander_image` du chat refusé par le même verrou ; `index.ts` passe par le verrou |
| `src/spaces/copilot/studio3d/images4VenteFermee.test.ts` | **7/7** | `lireVente` prudente ; `client.vente()` ; carte fermée : « Bientôt disponible », un seul bouton (« Fermer ») ; carte ouverte inchangée ; commande passée suivie ; reprise « suivre » au premier rendu ; panneau : bouton seulement vente ouverte |

Suites existantes, NON modifiées, vertes : `_shared/rendu/tests/commande` 12/12, `depotSupabase` 1/1,
`renouvellementDepot` 7/7, `runpodCommande` 3/3, `commande-image-v1/tests/handler` 2/2, `integration8-capacites` 3/3,
`commande-image-depot-v1/tests/handler` 2/2, `copilot-chat/agent/commande-image` 7/7, `commande-image-allume` 1/1,
`billing/mission` 21/21, `catalogue-table` 10/10, `tarifsFonctionnalites` 4/4 ; front `images2CommandeImage` 4/4,
`integration8CapacitesCommande` 5/5, `commandeImageLogique` 2/2, `commandeImageParcours` 5/5.

Front complet (`src/**/*.test.ts` hors vitest + `middleware.test.ts`) : **212 fichiers, 1 525 réussis, 0 échec**,
7 `skip` préexistants (`conceptionLogique`, `chiffrageBilanChat`, `rapportExport`, `responseExport` coupés à 60 s en
parallèle, relancés seuls : 12, 3, 10, 9 réussis).

tsc ciblé (configurations temporaires hors dépôt) :
- serveur (options d'IMAGES-1) : `commande-image-v1/index.ts`, `commande-image-depot-v1/index.ts`, les 3 tests de
  `commande-image-v1`, `commande`, `runpodCommande`, `depotSupabase`, `renouvellementDepot` → **0 erreur** ;
- front (`tsconfig.app.json` + types `node` + `vite/client`) : `CarteCommandeImage.tsx`, `FilmVisitePanel.tsx`,
  `HistoriqueRendus.tsx`, `commandeImageParcours.ts`, `commandeImageLogique.ts`, `commandeImage.ts` + 5 tests → **0 erreur**.

ESLint : `CarteCommandeImage.tsx`, `commandeImageLogique.ts`, `images4VenteFermee.test.ts` → 0 problème (l'ancienne
carte : `98:5 react-hooks/set-state-in-effect`). `FilmVisitePanel.tsx` : 6 erreurs **préexistantes**, identiques avant
et après (lignes décalées de 7), aucune sur les lignes ajoutées.

Non exécuté ici : ESLint complet, tsc complet du site (plan n° 8, étape 0.3, sous Windows).

## 5. Retour arrière

- Avant fusion : ne pas appliquer l'étape 0.0 du plan (ou `git branch -f mpp-integration-8 ec696e94`).
- Après déploiement : `npx supabase secrets unset RENDU_COMMANDES_ESSAI --project-ref fwvrqngbafqdaekbdfnm --yes`
  referme la vente pour tous sans redéployer. Revenir au code sans verrou (déconseillé : vente ouverte à tous) =
  redéployer `commande-image-v1` depuis `ec696e94`.
- Site : `git revert` des deux commits IMAGES-4 (le bouton redevient visible pour tous : à éviter tant que la vente
  n'est pas ouverte).

## 6. Récapitulatif pour Codex

```
CONTEXTE — Mimmoza (SaaS PropTech, site React/Vite + fonctions Supabase Edge en Deno). Branche site « images-4 »,
avance rapide de « mpp-integration-8 » (ec696e94). Rien n'est poussé, déployé ni posé.

PROBLÈME — La MEP-8 ajoute le bouton « Commander en 4K » (Espace 3D) et la fonction commande-image-v1 ignorait le
statut « bientôt » du module M14 (Perspective photoréaliste, grille MC-0) : tout utilisateur aurait pu commander des
images 4K (1 490 jetons la vue) avant qu'Albé ouvre la vente.

CORRECTIF — Verrou serveur, vente FERMÉE par défaut :
- supabase/functions/_shared/rendu/venteImages.ts (nouveau, pur) : etatVente(userId, { comptesEssai, statutModule? })
  ouvert si moduleMission('M14').statutOffre === 'disponible' (catalogue _shared/billing/catalogue.ts, même source que
  le configurateur et le devis de mission) OU si userId figure dans le secret RENDU_COMMANDES_ESSAI (uuid séparés par
  virgules ; lireComptesEssai ignore tout non-uuid). Sinon fermé, raison en français.
- supabase/functions/commande-image-v1/handler.ts : traiterCommandeImageVerrouillee(req, userId, d, verrou) ;
  capacites → ouverte:false + raison (ou réponse d'avant + ouverte:true) ; devis/confirmer fermés → 403 vente_fermee
  avant toute lecture/réservation ; suivre/annuler permis. traiterCommandeImage = cœur sans verrou (tests existants).
- commande-image-v1/index.ts appelle UNIQUEMENT la version verrouillée (test textuel).
- Chat : l'outil commander_image appelle commande-image-v1 en HTTP → même verrou ; copilot-chat non modifié.
- Site : commandeImageLogique.ts (lireVente, client.vente()) ; FilmVisitePanel.tsx n'affiche « Commander en 4K » que si
  le serveur dit ouverte:true ; CarteCommandeImage.tsx affiche « Bientôt disponible » sans formulaire si fermé, et
  corrige ESLint set-state-in-effect (occupe = 'suivre' en état initial, même condition).

TESTS — nouveaux : commande-image-v1/tests/images4-verrou-vente.test.ts (9), src/spaces/copilot/studio3d/
images4VenteFermee.test.ts (7) ; suites existantes inchangées et vertes ; front complet 212 fichiers 1 525 OK 0 échec ;
tsc ciblé serveur et front 0.
Serveur : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <fichier>
Front : node --import ./scripts/crochets-tests.mjs --test <fichier>

MISE EN PRODUCTION — PLAN-MISE-EN-PRODUCTION-8.md : étape 0.0 (git fetch . images-4:mpp-integration-8), étape 3.0
(uuid du compte d'Albé : select id, email, created_at from auth.users where lower(email) = lower('…'); puis
npx supabase secrets set "RENDU_COMMANDES_ESSAI=<uuid>" --project-ref fwvrqngbafqdaekbdfnm --yes), puis déploiement de
commande-image-v1. Ouvrir à tous plus tard = M14 → 'disponible' dans catalogue.ts (+ miroir SQL MC-0) puis redéployer.
Retour arrière : npx supabase secrets unset RENDU_COMMANDES_ESSAI --project-ref fwvrqngbafqdaekbdfnm --yes.
```
