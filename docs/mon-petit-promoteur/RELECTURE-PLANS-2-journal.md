# RELECTURE-PLANS-2 — corrections de la relecture écrites dans le projet, page par niveau, mémoire serveur, essai réel (journal, 03/12/2026)

Branche site `relecture-plans-2`, partie de `relecture-plans-1` (1c75bdb4). Branche Studio `relecture-plans-studio-1`
(commit `d398e3c`, parent `mpp-integration-5` 498db3d). Rien n'a été poussé, déployé ni appliqué ; aucune migration
appliquée ; aucun appel réel à Anthropic ni à Supabase (la VM n'y a pas accès) ; aucun secret modifié.
`copilot-chat` n'est PAS modifié (goldens non concernés). Studio : `analyser.ts` et `lecturePlan/reconnaissance.ts`
(chantier `lecture-plans-4` d'un autre agent) NON modifiés.

## 1. Ce qui change, limite par limite

### Limite 1 — les corrections acceptées sont écrites dans une NOUVELLE version du projet

Chemin retenu (le seul qui reconstruit la maquette et le ProjectGraph v2 sans rien inventer) :

```
Carte « plan reconnu » (id de chaque pièce, page de chaque niveau)            ← Studio apercu.ts (donneesCarte)
  └─ RelecturePlan : l'utilisateur ACCEPTE / REFUSE chaque proposition
       └─ bouton « Enregistrer les corrections validées dans le projet (n) »   ← rien sans clic
            POST import-plans-v1 { mêmes pieces_jointes, adresse, reponses que la lecture, conversation_id,
                                   corrections[], relecture{modele, date, relectureId} }
            + en-tête  x-mimmoza-relecture: validee   (le chat, qui relaie l'entrée du modèle, ne pose jamais d'en-tête :
                                                        une « correction » venue du modèle est IGNORÉE et journalisée)
              └─ handler : relit le plan (mêmes fichiers, mêmes réponses → mêmes identifiants)
                   └─ module du Studio executerAnalyserPlan(… corrections) → appliquerCorrections(plan)   ← NOUVEAU
                        → versModeleBatiment → versProjectGraph (révision du précédent)
                   └─ projet-core-v1 : NOUVELLE version (origine « utilisateur », libellé « Plan corrigé après
                      relecture : … », note « Corrigé par l’utilisateur après relecture Sonnet : n corrections… ») ;
                      les versions précédentes restent.
```

Règles de `appliquerCorrections` (Studio, `src/core/importPlans/corrections.ts`, pur, l'entrée n'est jamais modifiée) :

| Correction acceptée | Effet sur le plan reconnu | Géométrie |
|---|---|---|
| nom | `nom` = nouveau nom, nature `lu`, source « corrigé par l’utilisateur après relecture Sonnet (écrit sur le plan : « … ») » | inchangée |
| surface écrite | `surfaceEcrite` et `surfaceRetenue` = surface vue (nature `lu`, même source) | `surface` (mesurée) et `contour` INCHANGÉS ; écart > max(0,5 m², 10 %) → incertitude « contour à vérifier » |
| pièce manquante | pièce `<niveau>/ajoutee-k`, `contour: null`, nom et surface écrite seulement | aucune géométrie inventée : `surface` = null, nature `hypothese` ; incertitude « contour non reconnu (à vérifier) » |
| pièce en trop | pièce retirée du niveau, incertitude mineure qui le dit | sommes du niveau recalculées |
| contour douteux | rien n'est recalculé | incertitude importante « contour à vérifier » |

Garde-fous : niveau et pièce désignés par leurs IDENTIFIANTS ; `nomAttendu` (nom lu au moment de la relecture) vérifié —
une pièce relue autrement est refusée ; une correction par pièce ; surface 0,5–5 000 m² ; nom ≤ 120 caractères ; plan
non lu → tout refusé ; refus rendus avec leur raison. Si AUCUNE correction ne s'applique : rien n'est enregistré
(« aucune correction applicable à la lecture actuelle du plan »). Le plan corrigé porte `corrections` (provenance,
modèle, date, id de relecture, liste appliquée) qui va dans l'extension `x-mpp-import-plans` du ProjectGraph, et la
note de révision le dit. Planche lourde (lue par le service moteur) : 422 `corrections_planche_lourde` (pas encore
possible, dit tel quel). Carte plus ancienne sans identifiants : bouton absent, phrase qui le dit ; le message au chat
(RELECTURE-PLANS-1) reste disponible dans tous les cas.

Pourquoi pas par le chat (`analyser_plan`) : le modèle devrait recopier des identifiants et des valeurs ; l'utilisateur
ne validerait plus lui-même ce qui est écrit. `corrections` n'est donc PAS dans le schéma vu par le modèle
(`OUTIL_ANALYSER_PLAN` inchangé, `outil-analyser-plan.test.ts` 6/6) et `copilot-chat` n'est pas touché.

### Limite 2 — page du PDF de chaque niveau

`NiveauReconnu.page` est le RANG de la vue lue (pages sans dessin écartées, planche découpée en vues par ses cadres) :
ce n'est pas toujours la page du PDF (mesuré : planche à 3 vues sur UNE page → niveaux de rang 1 et 3). Sans toucher
`analyser.ts`, la page du document est retrouvée sur l'origine des TEXTES des pièces du niveau (« PDF p3 texte 12 »,
posée par `lecturePlan/pdf.ts`) : `pageDocumentDuNiveau` (Studio `apercu.ts`) ; null si le niveau n'a aucun texte de PDF
ou si ses textes viennent de pages différentes (rien n'est deviné). La carte porte `niveaux[].page`. Côté site,
`pageDuNiveau` utilise cette page quand elle existe dans le fichier, sinon l'ancienne correspondance par rang.
Limite connue : pour une carte de PLUSIEURS fichiers, la page est « dans le fichier d'où vient le niveau » ; ces cartes
n'ont de toute façon pas de relecture (aucune pièce jointe unique, comme dans RELECTURE-PLANS-1).

### Limite 3 — mémoire serveur de la relecture

Migration ÉCRITE, NON appliquée : `supabase/migrations/20261203100000_plan_relectures.sql` ; retour arrière :
`supabase/migrations_rollback/20261203100000_plan_relectures_rollback.sql`.

- Table `public.plan_relectures` : `user_id`, `piece_jointe` (doit commencer par `<user_id>/`), `page`, `niveau_id`,
  `empreinte_plan` (SHA-256 hex de { version, page, résumé validé }), `conversation_id`, `appel_id`, `version`,
  `relecture` (propositions validées), `decisions`, `application` (résultat de l'écriture dans le projet),
  `cout_jetons`, `cout_jetons_reserves`, `cout_eur_ht`, `jetons_entree`, `jetons_sortie`, `modele`, `cree_le`, `maj_le` ;
  contraintes de forme et de taille ; UNIQUE (user_id, piece_jointe, page, empreinte_plan).
- RLS activée. SELECT : propriétaire (`user_id = auth.uid()`). UPDATE : propriétaire, colonnes `decisions` et
  `application` SEULEMENT (droits par colonne). INSERT : service_role seulement (Edge relire-plan-v1 : un client ne
  peut fabriquer ni relecture ni coût). Aucun droit pour anon (`revoke all … from public, anon, authenticated`),
  aucune suppression côté client. Fonction du déclencheur `maj_le` : SECURITY INVOKER, `search_path` fixé,
  EXECUTE retiré à public, anon, authenticated.
- relire-plan-v1 : entrée facultative `piece_jointe` (contrôlée : dossier de l'appelant, sinon 400) et `appel_id`.
  AVANT toute réservation : même pièce jointe + même page + même empreinte déjà relues par cet utilisateur →
  relecture mémorisée rendue, `deja_relue: true`, `debit_jetons: 0`, aucun appel au modèle (la même page n'est jamais
  refacturée). Après règlement : ligne enregistrée. Table absente / erreur : la relecture marche comme avant,
  `memoire: null` (journal « mémoire indisponible »). Réponse enrichie : `debit_jetons`, `deja_relue`, `memoire`.
- Site : avant tout lancement, la ligne de (appel de lecture, niveau) est cherchée sur le serveur (autre appareil) ;
  décisions et résultat de l'écriture y sont recopiés ; la mémoire locale reste le repli (et suffit sans la table).
- Course connue : deux appareils relisant la MÊME page au même instant paient chacun (la seconde insertion échoue sur
  l'unicité, la relecture est quand même rendue). Réserver une ligne avant l'appel le corrigerait ; jugé inutile ici.
- Syntaxe vérifiée par le PARSEUR de PostgreSQL (pglast 8.9 = libpg_query, installé dans /tmp de la VM, hors dépôt) :
  19 instructions + 2 (retour arrière) analysées sans erreur. NON exécutée sur une base (pas de PostgreSQL dans la VM).

### Limite 4 — essai réel préparé (non exécuté)

`scripts/essai-relecture-plans.mjs` (Node ≥ 18, aucune dépendance) :
1. refus SANS compte (sans jeton, puis clé publique seule) : 401 attendu ;
2. connexion du compte d'essai, solde lu (`credit_accounts`, RLS propriétaire) ;
3. 402 sur un compte de test VIDE si ses identifiants sont fournis (solde inchangé) ; sinon « non vérifié » et la
   marche à suivre (aucun compte de test vide connu dans le dépôt) ;
4. avec `--confirmer-depense` seulement : UN appel réel sur une image PNG FICTIVE dessinée par le script (1000 × 700,
   trois pièces, étiquettes « SEJOUR 24,70 M2 », « CHAMBRE 11,20 M2 », « CUISINE 8,40 M2 » ; le résumé fictif porte
   deux écarts volontaires : Séjour 24,10 et « Cuisne ») ; vérifie coût ≤ plafond et solde avant − après = débit annoncé ;
5. si la mémoire du serveur répond : même appel relancé → `deja_relue`, débit 0, solde inchangé (sinon pas de 2e appel).
Vérifié dans la VM : l'image produite est un PNG valide (PIL : 1000 × 700, niveaux de gris), acceptée par
`validerEntreeRelecture` ; plafond calculé : 2 jetons (Sonnet 4.6). Coût attendu : 1 à 2 jetons (0,10 à 0,20 € HT).

## 2. Fichiers

Site — nouveaux :
- `supabase/migrations/20261203100000_plan_relectures.sql`, `supabase/migrations_rollback/20261203100000_plan_relectures_rollback.sql`
- `supabase/functions/import-plans-v1/tests/import-plans-corrections.test.ts` (3 tests, paquet réel, DXF FICTIF)
- `supabase/functions/relire-plan-v1/tests/relire-plan-memoire.test.ts` (3 tests)
- `src/spaces/copilot/rendu/relecturePlan2.test.ts` (7 tests), `src/spaces/copilot/rendu/composants/RelecturePlan2.test.ts` (3 tests)
- `scripts/essai-relecture-plans.mjs`, ce journal

Site — modifiés : `cartePlan.ts`, `relecturePlan.ts`, `relecturePlanClient.ts`, `composants/RelecturePlan.tsx`,
`components/CopilotMessage.tsx`, `_shared/plans/relecture.ts`, `relire-plan-v1/handler.ts`, `relire-plan-v1/index.ts`,
`import-plans-v1/handler.ts`, copie `_shared/importPlans/importPlans.mjs` (paquet régénéré) et
`docs/copies-studio/EMPREINTES.json`.

Studio (`relecture-plans-studio-1`) — nouveau `src/core/importPlans/corrections.ts`, `tests/importPlans/relecturePlans2.test.ts`
(8 tests) ; modifiés `types.ts`, `apercu.ts`, `outilChat.ts`, `versProjectGraph.ts`, `index.ts`,
`paquets/importPlans/importPlans.mjs` (régénéré). `LICENCES-TIERS.txt` inchangé.

Copies Studio → site : le paquet a été reconstruit avec l'esbuild Linux 0.21.5 (même version, mêmes options que
`scripts/paquet-import-plans.mjs`) ; contrôle préalable : les sources inchangées redonnent EXACTEMENT le paquet versionné
(sha256 `f1ad390a…`, 2 929 196 octets). Nouveau paquet : sha256 `98afb23d…`, 2 942 445 octets. Copie faite par
`scripts/synchroniser-copies-site.mjs` (1 écrit, 0 écart, puis `--verifier` : 0 écart) ; `commitStudio` de
`EMPREINTES.json` posé à la main sur `d398e3ca…` (la copie VM du Studio n'a pas de `.git`, le script écrivait `null`).
À RESYNCHRONISER quand `lecture-plans-4` (analyser.ts, reconnaissance.ts) sera fusionné : régénérer le paquet depuis la
fusion, puis relancer la synchronisation (commandes § 6).

## 3. Blocs AVANT → APRÈS (fichiers existants)

`src/spaces/copilot/rendu/cartePlan.ts` — AVANT :
```ts
export interface PieceCarte { readonly nom: string | null; readonly surface: number | null; readonly nature: NatureValeur | null; readonly isolee: boolean }
export interface NiveauCarte {
  readonly id: string; readonly libelle: string; readonly murs: number; readonly ouvertures: number;
…
      pieces.push({ nom: txt(p['nom'], 120), surface: nb(p['surface']), nature: nature(p['nature']), isolee: p['isolee'] === true });
…
      pieces, svg: svgSur(n['svg']),
```
APRÈS :
```ts
export interface PieceCarte {
  readonly nom: string | null; readonly surface: number | null; readonly nature: NatureValeur | null; readonly isolee: boolean;
  /** RELECTURE-PLANS-2 : identifiant de la pièce dans la lecture (…) ; absent des cartes plus anciennes. */
  readonly id?: string | null;
}
export interface NiveauCarte {
  readonly id: string; readonly libelle: string; readonly murs: number; readonly ouvertures: number;
  /** RELECTURE-PLANS-2 : page du document (PDF) d'où vient le niveau ; null ou absente si elle n'est pas connue. */
  readonly page?: number | null;
…
      const id = txt(p['id'], 160);
      pieces.push({ nom: txt(p['nom'], 120), surface: nb(p['surface']), nature: nature(p['nature']), isolee: p['isolee'] === true, ...(id ? { id } : {}) });
…
      pieces, svg: svgSur(n['svg']),
      ...(typeof n['page'] === 'number' && Number.isInteger(n['page']) && n['page'] >= 1 && n['page'] <= 500 ? { page: n['page'] } : {}),
```

`src/spaces/copilot/components/CopilotMessage.tsx` — AVANT :
```tsx
  const sourcesRelecture = useMemo(() => (rendus.plans.length ? sourcesRelecturePlans(message.toolCalls, message.createdAt, Date.now()) : []), […]);
```
APRÈS :
```tsx
  // RELECTURE-PLANS-2 : avec l'entrée de la lecture (mêmes fichiers et réponses) pour écrire les corrections dans le projet.
  const sourcesRelecture = useMemo(() => (rendus.plans.length ? sourcesRelecturePlans(message.toolCalls, message.createdAt, Date.now(), { avecEntree: true }) : []), […]);
```

`src/spaces/copilot/rendu/relecturePlan.ts` — AVANT :
```ts
export interface SourceRelecture { …; readonly recent: boolean; }
…
export function sourcesRelecturePlans(toolCalls, creeLe, maintenantMs): (SourceRelecture | null)[] {
…
    out.push(s && tc.id ? { ...s, appelId: tc.id, recent } : null);
…
export function planResumeDeNiveau(carte: CartePlan, niveau: NiveauCarte): PlanResume {
  return { …, pieces: niveau.pieces.slice(0, 80).map((p, k) => ({ id: `p${k + 1}`, … })), … };
}
…
export type ResultatRelecture = | { readonly ok: true; readonly relecture: RelectureValidee; readonly cout: CoutRelecture } | …;
…
export interface RelectureMemorisee { readonly page: number; readonly relecture: RelectureValidee; readonly cout: CoutRelecture; readonly decisions: Decisions; readonly envoye: boolean }
```
APRÈS :
```ts
export interface SourceRelecture { …; readonly recent: boolean; readonly entree?: EntreeLecture; }
export function entreeLecture(input: unknown): EntreeLecture | null { … }      // pieces_jointes, adresse, reponses relus sans confiance
…
export function sourcesRelecturePlans(toolCalls, creeLe, maintenantMs, options: { readonly avecEntree?: boolean } = {}) {
…
    const entree = options.avecEntree ? entreeLecture(tc.input) : null;
    out.push(s && tc.id ? { ...s, appelId: tc.id, recent, ...(entree ? { entree } : {}) } : null);
…
export function identifiantsStables(niveau: NiveauCarte): boolean { … }        // ids présents, uniques, ≤ 80 caractères
export function planResumeDeNiveau(carte, niveau): PlanResume {
  const stables = identifiantsStables(niveau);
  … id: stables ? p.id as string : `p${k + 1}`, …
}
export function pageDuNiveau(niveau, indexNiveau, nbPages, nbNiveaux) { … }   // page de la carte, sinon pageParDefaut
export function correctionsPourProjet(niveau, r, d): CorrectionProjet[] { … } // acceptées seulement ; [] sans ids stables
export function lireReponseApplication(statut, corps, maintenantIso): ResultatApplication { … }
export function corpsApplication(entree, corrections, o): Record<string, unknown> { … }
…
export type ResultatRelecture = | { readonly ok: true; …; readonly serveur?: InfosServeur } | …;
export interface RelectureMemorisee { …; readonly serveurId?; readonly dejaRelue?; readonly modele?; readonly date?; readonly application?: ApplicationProjet | null }
export function decisionsSures(v: unknown): Decisions { … }
export function depuisLigneServeur(v: unknown): RelectureMemorisee | null { … }  // ligne de plan_relectures
```
(`pageParDefaut`, `messageCorrectionsValidees`, `lireMemoire`/`ecrireMemoire` : signatures inchangées ; `lireMemoire`
relit en plus les champs facultatifs.)

`src/spaces/copilot/rendu/relecturePlanClient.ts` — AVANT :
```ts
export interface DemandeRelecture { readonly imagePngBase64: string; readonly plan: PlanResume; readonly page: number | null; readonly conversationId?: string | null }
… body: JSON.stringify({ image_png_base64: d.imagePngBase64, plan: d.plan, page: d.page, ...(d.conversationId ? { conversation_id: d.conversationId } : {}) }),
```
APRÈS :
```ts
export interface DemandeRelecture { …; readonly pieceJointe?: string | null; readonly appelId?: string | null }
… body: JSON.stringify({ …, ...(d.pieceJointe ? { piece_jointe: d.pieceJointe } : {}), ...(d.appelId ? { appel_id: d.appelId } : {}) }),
export async function lireMemoireServeur(appelId, niveauId): Promise<RelectureMemorisee | null>       // null si table absente
export async function ecrireDecisionsServeur(id, decisions): Promise<boolean>
export async function ecrireApplicationServeur(id, application): Promise<boolean>
export async function appliquerCorrectionsAuProjet(entree, corrections, o): Promise<ResultatApplication> // import-plans-v1 + x-mimmoza-relecture: validee
```

`src/spaces/copilot/rendu/composants/RelecturePlan.tsx` — AVANT :
```tsx
        page = pageChoisie ?? pageParDefaut(indexNiveau, n, carte.niveaux.length).page;
…
      const r = await appelerRelecture({ imagePngBase64: image.base64, plan: planResumeDeNiveau(carte, niveau), page, conversationId });
      const m: RelectureMemorisee = { page: page ?? 1, relecture: r.relecture, cout: r.cout, decisions: {}, envoye: false };
…
  useEffect(() => {
    if (phase.etat === 'attente' && source.recent && niveau.pieces.length > 0 && !LANCEES.has(cle)) void lancer();
  }, […]);
…
      {phase.etat === 'termine' && <Revue m={phase.m} majDecision={majDecision} envoyer={…} />}
```
APRÈS :
```tsx
        page = pageChoisie ?? pageDuNiveau(niveau, indexNiveau, n, carte.niveaux.length).page;
…
      const r = await appelerRelecture({ …, pieceJointe: source.chemin, appelId: source.appelId });
      const m: RelectureMemorisee = { …, decisions: sv?.dejaRelue ? sv.decisions : {}, serveurId, dejaRelue, modele, date };
…
  // mémoire du SERVEUR consultée d'abord (lireMemoireServeur) ; puis, seulement si rien n'est trouvé et le plan est récent :
  useEffect(() => {
    if (serveurVu && phase.etat === 'attente' && source.recent && niveau.pieces.length > 0 && !LANCEES.has(cle)) void lancer();
  }, […]);
  // décisions recopiées au serveur ; verrouillées après envoi OU après enregistrement dans le projet
  // enregistrerDansProjet : correctionsPourProjet → appliquerCorrectionsAuProjet → résultat gardé (local + serveur)
…
      {phase.etat === 'termine' && <Revue m={…} majDecision={…} envoyer={…} enregistrer={…} aEnregistrer={n} corrigeables={…} enregistrement={…} />}
      // Revue : bouton « Enregistrer les corrections validées dans le projet (n) », message du résultat (version n ou
      // raison), « relecture déjà faite, retrouvée sans nouveau débit », phrase pour une carte sans identifiants ;
      // le bouton « Envoyer les corrections validées (n) » de RELECTURE-PLANS-1 est conservé.
```

`supabase/functions/_shared/plans/relecture.ts` — AVANT :
```ts
/** Nombre de propositions à valider par l'utilisateur. */
```
APRÈS :
```ts
export async function empreinteRelecture(e: Pick<EntreeRelecture, 'plan' | 'page'>): Promise<string> { … }  // SHA-256 { v, page, plan }
export const lireAppelId = (v: unknown): string | null => …;                                                // /^[A-Za-z0-9_-]{1,200}$/
/** Nombre de propositions à valider par l'utilisateur. */
```

`supabase/functions/relire-plan-v1/handler.ts` — AVANT :
```ts
//   POST { image_png_base64, plan, page?, conversation_id? }
…
  if (entree.plan.pieces.length === 0) return refus(400, 'requete_invalide', 'Aucune pièce lue sur ce niveau : rien à relire.');

  // Conversation : rattachée à la réservation seulement si elle appartient à l'appelant.
…
  const corpsReponse: ReponseRelecture = { ok: true, relecture: valide.relecture, cout: { … } };
```
APRÈS :
```ts
//   POST { image_png_base64, plan, page?, conversation_id?, piece_jointe?, appel_id? }
…
  if (entree.plan.pieces.length === 0) return refus(…);
  // RELECTURE-PLANS-2 : piece_jointe (validerCheminPieceJointe : dossier de l'appelant, sinon 400), appel_id.
  // Si mémoire + pièce jointe + page : empreinteRelecture → d.memoire.chercher → trouvée : 200 { relecture mémorisée,
  //   cout (de la 1re fois), debit_jetons: 0, deja_relue: true, memoire } SANS réservation ni appel au modèle.
  // Conversation : rattachée à la réservation seulement si elle appartient à l'appelant.
…
  // 5. d.memoire.enregistrer({ … }) après règlement (erreur → memoire: null, relecture rendue quand même)
  const corpsReponse: ReponseRelecture = { ok: true, relecture: valide.relecture, cout: { … }, debit_jetons: jetons, deja_relue: false, memoire };
```
+ types `LigneRelecture`, `NouvelleRelecture`, `MemoireRelectures`, port `DependancesRelecture.memoire?`.

`supabase/functions/relire-plan-v1/index.ts` — AVANT :
```ts
import { CORS, traiterRelecture, type ResultatReservation } from './handler.ts';
…
      conversationDeLAppelant: async (id) => {
```
APRÈS :
```ts
import { CORS, traiterRelecture, type LigneRelecture, type ResultatReservation } from './handler.ts';
…
      memoire: {
        chercher: async ({ pieceJointe, page, empreinte }) => { … admin.from('plan_relectures').select(…).eq('user_id', userId)… },
        enregistrer: async (r) => { … admin.from('plan_relectures').insert({ user_id: userId, … }).select('id, cree_le').single() … },
      },
      conversationDeLAppelant: async (id) => {
```

`supabase/functions/import-plans-v1/handler.ts` — AVANT :
```ts
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
…
export interface EntreeImport { pieces_jointes: string[]; adresse?: string; reponses?: Obj; enregistrer?: boolean; conversation_id?: string }
export function lireEntree(corps: unknown, userId: string): …
…
  const e = lireEntree(corps, d.userId);
…
  if (versMoteur && d.moteur) {
…
    { pieces_jointes: entree.pieces_jointes, …, ...(entree.enregistrer === false ? { enregistrer: false } : {}) },
…
    const corpsVersion = {
      ...(courante ? { parentN: Number(courante['n']) } : {}),
      graphe: doc, origine: 'import', libelle: `Plan importé : ${…}`.slice(0, 200),
      note: precedentV2 || !courante ? null : 'Première version ProjectGraph v2 du projet, …',
    };
```
APRÈS :
```ts
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-mimmoza-relecture',
…
export interface EntreeImport { …; corrections?: unknown[]; relecture?: Obj }
export const ENTETE_RELECTURE = 'x-mimmoza-relecture';
export const MAX_CORRECTIONS = 200;
export function lireEntree(corps: unknown, userId: string, o: { correctionsAutorisees?: boolean } = {}): …  // corrections : 1 à 200 objets ; sans l'en-tête → ignorées
…
  const e = lireEntree(corps, d.userId, { correctionsAutorisees: req.headers.get(ENTETE_RELECTURE) === 'validee' });
  if (e.correctionsIgnorees) console.warn('[import-plans-v1] corrections reçues sans validation de l’utilisateur : ignorées');
  const corrige = Boolean(entree.corrections?.length);
…
  if (versMoteur && corrige) return refus(422, 'corrections_planche_lourde', '…');
  if (versMoteur && d.moteur) {
…
    { …, ...(corrige ? { corrections: entree.corrections, relecture: entree.relecture ?? {} } : {}) },
…
    // raison « aucune correction applicable à la lecture actuelle du plan : rien n’est enregistré »
    const corpsVersion = {
      ...(courante ? { parentN: Number(courante['n']) } : {}),
      graphe: doc,
      origine: corrige ? 'utilisateur' : 'import',
      libelle: (corrige ? `Plan corrigé après relecture : ${fichier}` : `Plan importé : ${fichier}`).slice(0, 200),
      note: corrige ? `Corrigé par l’utilisateur après relecture Sonnet : ${nbCorr} correction(s) validée(s) pièce par pièce.…` : noteV1,
    };
```

Studio `src/core/importPlans/apercu.ts` — AVANT :
```ts
      id: n.id, libelle: n.libelle, index: n.index, hauteurSousPlafond: …
      pieces: n.pieces.map((p) => ({ nom: p.nom.valeur, surface: p.surfaceRetenue.valeur, nature: p.surfaceRetenue.nature, isolee: p.contour !== null })),
```
APRÈS :
```ts
export function pageDocumentDuNiveau(n: NiveauReconnu): number | null { … /\bPDF p(\d{1,4}) texte \d+/ … }
      id: n.id, libelle: n.libelle, page: pageDocumentDuNiveau(n), index: n.index, hauteurSousPlafond: …
      pieces: n.pieces.map((p) => ({ id: p.id, nom: p.nom.valeur, surface: …, nature: …, isolee: p.contour !== null })),
```

Studio `src/core/importPlans/outilChat.ts` — AVANT :
```ts
export async function executerAnalyserPlan(entree: { pieces_jointes: readonly string[]; adresse?: string; reponses?: ReponsesUtilisateur; enregistrer?: boolean }, d: DependancesOutil) {
…
  const plan = await analyserPlan(fichiers, o);
  const carte = donneesCarte(plan, { svg: false });
…
    data: { plan: carte, bloc: blocPlan(plan), modele: m.modele, hypotheses: m.hypotheses, avertissements: av, graphe, enregistre: graphe !== null },
```
APRÈS :
```ts
export async function executerAnalyserPlan(entree: { …; corrections?: readonly unknown[]; relecture?: OrigineCorrections }, d: DependancesOutil) {
…
  const lu = await analyserPlan(fichiers, o);
  let plan = lu;
  if (entree.corrections?.length) {
    corr = appliquerCorrections(lu, entree.corrections, entree.relecture ?? {});
    plan = corr.plan;
    if (!corr.appliquees.length) return { status: 'partial', …, message: 'Aucune correction n’a pu être appliquée : … Rien n’est enregistré.', data: { …, enregistre: false, corrections } };
  }
  const carte = donneesCarte(plan, { svg: false });
…
    data: { …, enregistre: graphe !== null, ...(resumeCorr ? { corrections: resumeCorr } : {}) },
```

Studio `src/core/importPlans/versProjectGraph.ts` — AVANT :
```ts
      incertitudes: plan.incertitudes, questions: plan.questions,
…
    const w = await ecrireRevision(prec, g, o.maintenant, { note: `import de plan : ${plan.fichier.nom}`.slice(0, 4000), author: AUTEUR });
```
APRÈS :
```ts
      incertitudes: plan.incertitudes, questions: plan.questions,
      ...(plan.corrections ? { corrections: plan.corrections } : {}),
…
    const w = await ecrireRevision(prec, g, o.maintenant, { note: `${plan.corrections ? `import de plan corrigé par l’utilisateur après relecture Sonnet (${n} correction(s))` : 'import de plan'} : ${plan.fichier.nom}`…, author: AUTEUR });
```

Studio `types.ts` : ajout de `PlanReconnu.corrections?` (provenance, modèle, date, relectureId, appliquées).
Studio `index.ts` : exports `pageDocumentDuNiveau`, `appliquerCorrections`, `lireCorrection`, `normaliserNom`,
`GENRES_CORRECTION`, `MAX_CORRECTIONS`, `PROVENANCE_CORRECTION` et leurs types.

## 4. Tests exécutés (VM Linux, Node 22.23.5, 03/12/2026)

Serveur (`node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <f>`) :
```
supabase/functions/_shared/plans/relecture.test.ts                          12/12
supabase/functions/relire-plan-v1/tests/relire-plan.test.ts                  7/7
supabase/functions/relire-plan-v1/tests/relire-plan-memoire.test.ts          3/3  (NOUVEAU)
supabase/functions/import-plans-v1/tests/import-plans.test.ts                3/3
supabase/functions/import-plans-v1/tests/import-plans-moteur.test.ts         4/4
supabase/functions/import-plans-v1/tests/import-plans-corrections.test.ts    3/3  (NOUVEAU : version 3 « utilisateur », provenance, surface mesurée et contour identiques à la v2)
supabase/functions/copilot-chat/agent/outil-analyser-plan.test.ts            6/6  (schéma du modèle inchangé)
supabase/functions/projet-core-v1/tests/projet-core.test.ts                 13/13
```
Site (`node --import ./scripts/crochets-tests.mjs --test <f>` ; `.tsx` avec `ESBUILD_MODULE=$HOME/work/vc/node_modules/esbuild/lib/main.js`) :
```
src/spaces/copilot/rendu/relecturePlan.test.ts               6/6
src/spaces/copilot/rendu/relecturePlan2.test.ts              7/7  (NOUVEAU)
src/spaces/copilot/rendu/integration2.test.ts                6/6
src/spaces/copilot/rendu/rendu.test.ts                      19/19
src/lib/copiesStudio/copiesStudio.test.ts                    3/3  (empreintes du nouveau paquet)
src/spaces/copilot/rendu/composants/RelecturePlan.test.ts    2/2
src/spaces/copilot/rendu/composants/RelecturePlan2.test.ts   3/3  (NOUVEAU)
```
Studio (copie VM, vitest 2.1.9, `vitest run --root <copie>`) :
```
tests/importPlans/relecturePlans2.test.ts        8/8  (NOUVEAU ; dont planche à 3 vues : niveaux de rang 1 et 3 → page 1 et 1)
tests/importPlans/lecturePlans2.test.ts         14/14
tests/importPlans/lecturePlans3.test.ts          7/7
tests/importPlans/importPlansLecteur.test.ts + importPlansReconnaissance.test.ts   10 + 5
tests/importPlans/importPlansAllerRetour.test.ts 8/8
```
tsc : site (tsconfig.app.json restreint à CopilotMessage.tsx, CartePlanReconnu.tsx, RelecturePlan.tsx, relecturePlan.ts,
relecturePlanClient.ts, rendrePagePlan.ts, cartePlan.ts et leurs imports) : **0 erreur** ; serveur (strict ES2022 :
relecture.ts, relire-plan-v1/handler.ts, import-plans-v1/handler.ts) : **0 erreur** (0 avant aussi) ; Studio (config
stricte du Studio, `importPlans/index.ts` + nouveau test) : **0 erreur** (la seule erreur avant/après venait d'un
fichier d'asset absent de la copie VM, extrait ensuite). `index.ts` Deno non vérifiés (pas de Deno dans la VM).
Taille de déploiement : relire-plan-v1 0,129 Mo ; import-plans-v1 3,155 Mo (< 4 Mo).
Tests existants modifiés : **aucun**. Non testé : rendu pdf.js réel, appels réels, migration exécutée sur une base,
moteur `tests/moteur/moteurAnalysePlan` (non relancé).

## 5. Ce qui reste

- Appliquer la migration, déployer `relire-plan-v1` ET `import-plans-v1` (nouveau paquet + en-tête), déployer le site.
- Lancer l'essai réel (§ 6) ; créer si possible un compte de test à 0 jeton pour le 402.
- Corrections d'une planche lourde (service moteur) : refusées honnêtement (422) ; il faudrait que le travail moteur
  garde le PlanReconnu ou accepte des corrections.
- Enregistrement dans le projet seulement si la conversation est rattachée à un projet ET si ProjectGraph v2 est accepté
  (`PROJET_CORE_ACCEPTER_V2`) — sinon la raison est affichée, comme pour l'import.
- Resynchroniser le paquet après fusion de `lecture-plans-4` (le Studio régénère, le site recopie).
- Course de deux appareils sur la même page au même instant (double débit possible, rare).
- Hors commit dans la VM : copies de travail `$HOME/work/studio-relecture`, `$HOME/work/mimmozia-studio/node_modules`
  (sous-ensemble de paquets npm pour reconstruire le paquet), worktree de comparaison `$HOME/work/front-rp2-base`.

## 6. Commandes PowerShell (Albé, dans l'ordre)

```powershell
# ── 0. Récupérer les branches et vérifier ──
cd C:\Users\maigr\Dev\mimmoza-front-v2
git checkout relecture-plans-2
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/plans/relecture.test.ts supabase/functions/relire-plan-v1/tests/relire-plan.test.ts supabase/functions/relire-plan-v1/tests/relire-plan-memoire.test.ts supabase/functions/import-plans-v1/tests/import-plans.test.ts supabase/functions/import-plans-v1/tests/import-plans-corrections.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/relecturePlan.test.ts src/spaces/copilot/rendu/relecturePlan2.test.ts src/spaces/copilot/rendu/composants/RelecturePlan.test.ts src/spaces/copilot/rendu/composants/RelecturePlan2.test.ts src/lib/copiesStudio/copiesStudio.test.ts
node scripts/taille-fonction.mjs relire-plan-v1
node scripts/taille-fonction.mjs import-plans-v1

# ── 1. Migration (éditeur SQL, comme les autres lots ; JAMAIS supabase db push) ──
Get-Content supabase\migrations\20261203100000_plan_relectures.sql -Raw | Set-Clipboard
Read-Host "Coller dans l'éditeur SQL Supabase, exécuter, vérifier « Success », puis Entrée"
# Vérification (éditeur SQL) — attendu : t | 2 | f
#   select (select relrowsecurity from pg_class where oid = 'public.plan_relectures'::regclass),
#          (select count(*) from pg_policies where tablename = 'plan_relectures'),
#          has_table_privilege('anon', 'public.plan_relectures', 'select');
# Retour arrière si besoin : même méthode avec supabase\migrations_rollback\20261203100000_plan_relectures_rollback.sql

# ── 2. Déploiement des deux fonctions (aucun nouveau secret) ──
npx supabase functions deploy relire-plan-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm

# ── 3. Essai réel (compte d'essai ; mots de passe dans la SESSION seulement) ──
$env:SUPABASE_URL = "https://fwvrqngbafqdaekbdfnm.supabase.co"
$env:SUPABASE_ANON_KEY = Read-Host "Clé PUBLIQUE (anon / publishable)"
$env:MIMMOZA_ESSAI_EMAIL = Read-Host "E-mail du compte d'essai"
$s = Read-Host "Mot de passe du compte d'essai" -AsSecureString
$env:MIMMOZA_ESSAI_MOT_DE_PASSE = [Net.NetworkCredential]::new('', $s).Password
# Facultatif (402) : compte de test à 0 jeton
# $env:MIMMOZA_ESSAI_VIDE_EMAIL = Read-Host "E-mail du compte vide"
# $v = Read-Host "Mot de passe du compte vide" -AsSecureString ; $env:MIMMOZA_ESSAI_VIDE_MOT_DE_PASSE = [Net.NetworkCredential]::new('', $v).Password
node scripts\essai-relecture-plans.mjs                       # étapes 1 à 3, aucune dépense
node scripts\essai-relecture-plans.mjs --confirmer-depense   # + appel réel (1 à 2 jetons) et, si la table existe, relance sans débit
Remove-Item Env:MIMMOZA_ESSAI_MOT_DE_PASSE, Env:MIMMOZA_ESSAI_VIDE_MOT_DE_PASSE -ErrorAction SilentlyContinue

# ── 4. Studio : vérifier la branche et resynchroniser après lecture-plans-4 ──
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -2 relecture-plans-studio-1
# (dans un worktree de la branche, après fusion de lecture-plans-4)
npx vitest run tests/importPlans/relecturePlans2.test.ts tests/importPlans/lecturePlans2.test.ts tests/importPlans/lecturePlans3.test.ts tests/importPlans/importPlansAllerRetour.test.ts
node scripts\paquet-import-plans.mjs
node scripts\paquet-import-plans.mjs --verifier
node scripts\synchroniser-copies-site.mjs ..\mimmoza-front-v2
node scripts\synchroniser-copies-site.mjs ..\mimmoza-front-v2 --verifier
```

## Récapitulatif pour Codex

```
Contexte : Mimmoza (SaaS PropTech, React/Vite + Supabase Edge Functions Deno) et MimmozIA Studio (module pur
src/core/importPlans, empaqueté en paquets/importPlans/importPlans.mjs, copié dans le site
supabase/functions/_shared/importPlans/ par scripts/synchroniser-copies-site.mjs). Lot RELECTURE-PLANS-2, suite de
RELECTURE-PLANS-1 (relecture visuelle par Sonnet des plans importés, débitée en jetons, corrections validées pièce par
pièce par l'utilisateur, jamais appliquées en silence).

Branches : site « relecture-plans-2 » (parent relecture-plans-1 1c75bdb4) ; Studio « relecture-plans-studio-1 »
(d398e3c, parent mpp-integration-5). Rien de déployé ; migration écrite, NON appliquée.

1. Corrections écrites dans le projet. Studio src/core/importPlans/corrections.ts : appliquerCorrections(plan,
   corrections, {modele,date,relectureId}) → nouveau PlanReconnu ; genres nom | surface_ecrite | piece_manquante |
   piece_en_trop | contour_douteux ; provenance « corrigé par l’utilisateur après relecture Sonnet (écrit sur le plan :
   « … ») » en nature 'lu' ; surface MESURÉE et contour jamais modifiés (écart → incertitude « contour à vérifier ») ;
   pièce manquante sans contour (surface null 'hypothese') ; refus motivés (nomAttendu, niveau/pièce inconnus, doublon).
   executerAnalyserPlan accepte corrections/relecture (hors schéma vu par le modèle) ; versProjectGraph met
   plan.corrections dans extensions['x-mpp-import-plans'] et dans la note de révision.
   Site : import-plans-v1 lit `corrections` seulement avec l'en-tête x-mimmoza-relecture: validee (sinon ignorées),
   relit le plan, applique, enregistre une NOUVELLE version via projet-core-v1 (origine 'utilisateur', libellé « Plan
   corrigé après relecture : … », note de provenance) ; 422 corrections_planche_lourde pour une planche du service
   moteur. RelecturePlan.tsx : bouton « Enregistrer les corrections validées dans le projet (n) » ;
   relecturePlan.ts : identifiantsStables, correctionsPourProjet, corpsApplication, lireReponseApplication ;
   relecturePlanClient.ts : appliquerCorrectionsAuProjet. copilot-chat NON modifié.
2. Page par niveau : Studio apercu.ts pageDocumentDuNiveau (origine des textes « PDF pN texte k » ; null si inconnue
   ou contradictoire) → carte niveaux[].page ; carte pieces[].id. Site cartePlan.ts lit id/page ; pageDuNiveau.
3. Mémoire serveur : supabase/migrations/20261203100000_plan_relectures.sql (+ migrations_rollback/…_rollback.sql) :
   table plan_relectures, RLS, select/update(decisions, application) propriétaire, insert service_role, rien pour anon,
   UNIQUE(user_id, piece_jointe, page, empreinte_plan). relire-plan-v1 : piece_jointe/appel_id, empreinteRelecture,
   relecture déjà faite rendue sans réservation (deja_relue, debit_jetons 0), enregistrement après règlement, table
   absente → memoire null. Site : lireMemoireServeur avant tout lancement, décisions recopiées, mémoire locale en repli.
4. Essai réel : scripts/essai-relecture-plans.mjs (401 sans compte, 402 compte vide, appel réel sur PNG FICTIF généré
   avec --confirmer-depense, débit = solde avant − après, relance sans débit si mémoire).
Tests : serveur 12+7+3+3+4+3+6+13, site 6+7+6+19+3+2+3, Studio relecturePlans2 8 + non-régression importPlans 44 ;
tsc 0 erreur sur les fichiers touchés. Paquet : sha256 98afb23d…, 2 942 445 octets (EMPREINTES.json à jour).
Déploiement : migration (éditeur SQL), puis npx supabase functions deploy relire-plan-v1 et import-plans-v1
--project-ref fwvrqngbafqdaekbdfnm. À resynchroniser après fusion de lecture-plans-4 (analyser.ts, reconnaissance.ts).
```
