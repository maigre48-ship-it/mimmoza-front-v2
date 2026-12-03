# CALCULS-NAVIGATEUR-1 — lecture des plans DANS LE NAVIGATEUR du client (journal)

Branche `calculs-navigateur-1` (depuis `mpp-integration-5`, c1f5803f). Date : 03/12/2026.
Principe validé par Albé : « les calculs lourds tournent sur le PC du client quand il en est capable, sinon on lui
propose le service de calcul (aujourd'hui le service moteur, plus tard une machine louée à la demande) ».
Cas traité : la LECTURE DES PLANS (planches PDF de plusieurs dizaines de Mo, DXF lourds).

Rien n'est déployé, aucune migration, aucun appel réel à Supabase ou Anthropic, aucun paquet installé dans le dépôt.
`supabase/functions/copilot-chat/` et le Studio ne sont PAS modifiés.

---

## 1. Architecture

```
Navigateur (fil principal)                         Web Worker (même onglet)                      Edge import-plans-v1
───────────────────────────                        ─────────────────────────                     ────────────────────
televersement.ts : PDF/DXF téléversé (inchangé)
  └─ lirePlanPourPiece (plans-navigateur/)
       · estCandidatLecture / choisirVoie (pré-choix)
       · lirePlanDansLeNavigateur ──── postMessage ──▶ lecturePlan.worker.ts
            progression ◀──────────────────────────── traiterMessageLecteur → lirePlanCoeur
            annulation (AbortSignal → terminate)         1. essaiCalcul (~0,1 s) + poids du dessin
                                                         2. choisirVoie (rejoué avec l'essai)
                                                         3. analyserPlan(paquet importPlans, pdf.js)
            résultat ◀───────────────────────────────    4. contrôle erreursPlanReconnu (même règle que le serveur)
       · dépôt de <chemin>.lecture-plan.json (~0,7 Mo)
                                                                         analyser_plan (copilot-chat, INCHANGÉ)
                                                                              └──▶ import-plans-v1 :
                                                                                   lectureNavigateurRecevable
                                                                                    · lit le dépôt (RLS) ou `lecture_navigateur`
                                                                                    · examinerLectureNavigateur (revalidation)
                                                                                   ├─ recevable : executerDepuisPlanReconnu
                                                                                   │   (maquette, ProjectGraph v2, carte : SERVEUR)
                                                                                   └─ sinon : voie d'avant (Edge ou service moteur)
```

Fichiers NOUVEAUX :
- `supabase/functions/_shared/plansNavigateur/contrat.ts` — contrat partagé site ↔ Edge : format `mimmoza.lecture-plan-navigateur/1`,
  suffixe `.lecture-plan.json`, plafond 4 Mo, `nomDuChemin`, validateur `erreursPlanReconnu` / `examinerLectureNavigateur`,
  `appliquerAdresse`.
- `supabase/functions/import-plans-v1/lectureNavigateur.ts` — réception (dépôt ou corps) + revalidation ; null = voie d'avant.
- `supabase/functions/import-plans-v1/suitePlanReconnu.ts` — `executerDepuisPlanReconnu` : fin de `executerAnalyserPlan` du paquet
  (après `analyserPlan`), recopiée ligne pour ligne, protégée par le test d'égalité.
- `src/spaces/copilot/plans-navigateur/capaciteAppareil.ts` — détection de capacité et choix de la voie (pur).
- `src/spaces/copilot/plans-navigateur/lecturePlanCoeur.ts` — cœur du Worker (paquet et pdf.js injectés, testable sous Node).
- `src/spaces/copilot/plans-navigateur/lecturePlan.worker.ts` — Worker (imports statiques : compatible format iife de Vite).
- `src/spaces/copilot/plans-navigateur/lecturePlanNavigateur.ts` — pilote : Worker, progression, annulation, délai (6 min).
- `src/spaces/copilot/plans-navigateur/lecturePlanPiece.ts` — branchement des pièces jointes + `corpsResultatSeul` (voie « résultat seul »).
- Tests : `capaciteAppareil.test.ts`, `lecturePlanNavigateur.test.ts`, `supabase/functions/import-plans-v1/tests/lecture-navigateur.test.ts`,
  et `tests/aidePlanArchicad.ts` (COPIE du Studio `tests/importPlans/aidePlanArchicad.ts`, plans synthétiques).

Fichiers MODIFIÉS (branchement minimal, § 6) : `import-plans-v1/handler.ts` (+25/−5), `import-plans-v1/index.ts` (+8),
`pieces-jointes/televersement.ts` (+16/−2), `MimmozIAPage.tsx` (+9/−1). Pas touchés : `CartePlanReconnu.tsx`, `CopilotMessage.tsx`
(relecture-plans-2), `copilot-chat/`.

pdf.js dans le Worker : `pdfjs-dist` du site (6.2.108), moteur d'analyse chargé DANS le Worker (`globalThis.pdfjsWorker`) : pas de
Worker imbriqué ; c'est le même mode « dans le fil » que Node (service moteur, tests).

## 2. Règles de choix navigateur / service moteur / message

`choisirVoie` (capaciteAppareil.ts), rejouée dans le Worker avec l'essai et le poids réel du dessin :

| Condition | Voie |
|---|---|
| PDF de plus de 20 pages (le paquet n'en lit que 20 : règlement, notice…) | serveur (voie d'avant) |
| PDF > 150 Mo, ou dessin connu > 25 Mo | impossible : « envoyez un plan par niveau » |
| Plan léger (PDF ≤ 10 Mo ET dessin ≤ 512 Ko ; DXF ≤ 512 Ko) | serveur (l'Edge le lit en < 2 s) |
| Pas de Web Worker | service moteur |
| `navigator.deviceMemory` connu et mémoire estimée > 25 % de la mémoire annoncée | service moteur (raison dite) |
| Mémoire inconnue (Firefox, Safari), 2 cœurs ou moins, mémoire estimée > 500 Mo | service moteur |
| Durée estimée > 180 s | service moteur |
| Sinon | NAVIGATEUR |

Estimations (prudentes, calées sur 3 planches réelles, § 3) : durée = (6 s + 0,3 s/Mo de fichier + 2 s/Mo de dessin) × (essai / 100 ms),
facteur borné ×0,25…×8 ; mémoire = 380 Mo + 4,5 × Mo de fichier.
Issue « navigateur » qui échoue, est annulée ou dépasse 6 min : la pastille le dit (« … : le plan sera lu par le service de calcul de
Mimmoza ») et la voie d'avant reste entière (le PDF est téléversé comme avant). Le service moteur indisponible : message déjà dit par
import-plans-v1 (« file indisponible », « en file », « dépend du PC »). La machine louée (RunPod) n'est pas faite (§ 9).

## 3. Mesures (VM Linux 2 cœurs, Node 22.23, paquet importPlans du site, pdf.js 6.2.108 du site — mesures seulement)

Planches de tiers lues depuis `plans-test/` sans copie ; seuls des temps, mémoires et comptes sont notés.

| Planche | Fichier | Dessin | Lecture complète (Node) | dont pdf.js | Pic mémoire | Résultat JSON | Suite serveur |
|---|---|---|---|---|---|---|---|
| A0-4 (1 niveau, 530 murs, 140 pièces) | 33,5 Mo | 1,9 Mo | 13,8 à 29 s (5 passages) | 8 à 14 s | 0,50 à 0,56 Go (processus) | 687 Ko (51× moins que le PDF) | validation 10 ms + suite 22 à 63 ms |
| A0-5 (planche sans niveau reconnu) | 35,8 Mo | 3,0 Mo | 10,8 à 13,5 s | 6,4 s | 0,42 à 0,48 Go | 11 Ko | 2 ms |
| masse A1 (153 murs, 55 pièces) | 6,5 Mo | 3,9 Mo | 8,0 s | 5,1 s | 0,41 Go | 219 Ko | 46 ms |

- Chemin navigateur COMPLET simulé sous Node (corps du Worker `traiterMessageLecteur` : essai, choix, lecture, contrôle) sur A0-4 :
  essai 140 ms, voie « navigateur », estimation 27,8 s pour 13,8 s mesurées (prudente ×2), étapes : essai 0 s → ouverture 1,9 s
  (le calcul du poids des images d'un PDF de 35 Mo coûte ~1,8 s) → dessin 4,0 s → reconnaissance 10,5 s → fin 13,8 s.
- pdf.js 6.2.108 (site) et 6.3.289 (Studio, service moteur) donnent le MÊME `PlanReconnu` sur A0-4 (empreinte SHA-256 du JSON identique).
- Worker regroupé seul avec Vite 5.4 de la VM (le site utilise Vite 7 ; format iife des workers, minifié) : 2,56 Mo, 0,77 Mo compressé (gzip), chargé seulement à la lecture d'un plan lourd.

**Estimation pour un vrai navigateur (non mesurée ici : à vérifier, § 8).** Chrome / Edge : même moteur V8 que Node, pdf.js dans le même
mode (« dans le fil » du Worker) → temps du même ordre que la VM sur un PC équivalent ; sur un portable récent natif (4 à 8 cœurs) on
attend 8 à 25 s pour A0-4. Firefox / Safari : moteurs JS différents, écart plausible ×1 à ×2 (non mesuré). Mémoire du Worker :
tas JS mesuré 0,16 à 0,24 Go + tampons du PDF (~0,1 Go) → 0,3 à 0,5 Go, plus ~70 Mo passagers dans le fil principal (fichier lu puis
copie transférée). Inconnues réelles : décodage des images de la planche par pdf.js dans le navigateur (modules wasm non fournis →
repli JS, avertissement possible), limites mémoire des onglets mobiles.

## 4. Preuve d'égalité des résultats

`supabase/functions/import-plans-v1/tests/lecture-navigateur.test.ts` (7 tests, tous verts) — plan SYNTHÉTIQUE « export Archicad »
(`planNiveauArchicad({ ailes: 1, graine: 11 })`, 9 513 traits, 26 pièces, 39 ouvertures), même paquet, même pdf.js :
1. voie SERVEUR (import-plans-v1 télécharge et lit le PDF) contre voie NAVIGATEUR (cœur du Worker → JSON → dépôt → import-plans-v1
   revalide et calcule la suite) : réponses IDENTIQUES (`deepEqual`), carte et SVG identiques octet pour octet, version ProjectGraph v2
   enregistrée identique — seuls les identifiants aléatoires (uuid) sont remplacés par leur rang d'apparition, et deux différences
   voulues sont ôtées : la phrase d'origine en tête du message et `data.lecture_navigateur`. Le serveur n'a PAS téléchargé le PDF.
2. avec ADRESSE dans l'appel : identique à une lecture serveur avec adresse (`appliquerAdresse`).
3. avec RÉPONSES : identique si la lecture navigateur a été faite avec les mêmes réponses ; sinon voie d'avant (le serveur relit).
4. planche LOURDE (> 10 Mo) : sans dépôt → travail mis en file du service moteur (inchangé) ; avec dépôt → ni téléchargement ni moteur.
5. voie « résultat seul » (`corpsResultatSeul`, PDF jamais téléversé) : plan lu, version enregistrée, rien téléchargé.
6. SÉCURITÉ (§ 5).
7. `appliquerAdresse` neutre sans adresse.

## 5. Sécurité

- Le résultat client n'est JAMAIS cru sur parole : forme revalidée (`erreursPlanReconnu` : version du contrat, énumérations, nombres
  finis, coordonnées ≤ 10⁷, textes ≤ 20 000 caractères, tableaux bornés, profondeur ≤ 16, clés `__proto__`/`constructor`/`prototype`
  refusées, JSON ≤ 4 Mo) ; liaison au fichier : chemin identique, nom = celui que le serveur donnerait, format = extension, taille =
  taille dans le stockage quand le fichier y est ; options : réponses de l'appel identiques. Tout refus → voie d'avant + journal
  (raison seule, jamais de contenu).
- Le serveur RECALCULE tout ce qui en découle (maquette, graphe, carte et SVG échappé) avec SES données (projet, version précédente,
  horloge) ; projet-core-v1 revalide la version (schéma, invariants, option v2) ; chemins et lectures sous la RLS de l'utilisateur
  (jamais la clé de service) ; chemin d'un autre utilisateur refusé avant toute lecture (`validerCheminPieceJointe`).
- Facturation et droits : la lecture d'un plan ne débite aucun jeton ; le budget de copilot-chat (`acquerirBudget`) est inchangé ;
  aucune décision de droits ou de facture ne lit ce résultat. Un résultat forgé ne peut toucher que les projets de son auteur
  (comme un plan dessiné faux) ; ses textes vont au modèle comme ceux que l'utilisateur tape lui-même.
- Testé : autre fichier, autre nom, autre taille, autres réponses, nature de mur piégée (`"><script>`), coordonnée en texte, version
  inconnue, texte de 30 000 caractères, clé `__proto__`, JSON trop gros → tous refusés, le serveur relit le PDF ; nom de pièce
  `<script>` accepté comme texte mais échappé dans le SVG recalculé (`svgSur`) ; chemin d'un autre utilisateur → 400.

## 6. Changements AVANT → APRÈS (blocs existants)

### `supabase/functions/import-plans-v1/handler.ts`
AVANT
```ts
  const entree = e.entree;

  // 1. Fichiers (RLS) + plafonds (taille) ; une planche lourde part au service moteur (intégration MPP 3).
  const fichiers = new Map<string, Uint8Array>();
  let versMoteur: string | null = null;
  if (d.moteur && d.taille) {
```
APRÈS
```ts
  const entree = e.entree;
  // CALCULS-NAVIGATEUR-1 : plan déjà lu sur l'appareil du client (dépôt à côté de la pièce jointe, ou `lecture_navigateur`
  // du corps) — revalidé, jamais cru sur parole ; sinon (absent, refusé, autres réponses) la voie habituelle reprend.
  const lu: LectureNavigateur | null = await lectureNavigateurRecevable(corps, entree, d);

  // 1. Fichiers (RLS) + plafonds (taille) ; une planche lourde part au service moteur (intégration MPP 3).
  const fichiers = new Map<string, Uint8Array>();
  let versMoteur: string | null = null;
  if (!lu && d.moteur && d.taille) {
```
AVANT `if (!versMoteur) {` (téléchargement) et `if (!versMoteur && d.moteur && d.module.orientationAnalyse) {`
APRÈS `if (!lu && !versMoteur) {` et `if (!lu && !versMoteur && d.moteur && d.module.orientationAnalyse) {`

AVANT
```ts
  let viaMoteur: Obj | null = null;
  if (versMoteur && d.moteur) {
```
APRÈS
```ts
  let viaMoteur: Obj | null = null;
  if (lu) {
    // CALCULS-NAVIGATEUR-1 : rien n'est téléchargé ni lu ici ; la suite (maquette, graphe, carte) est calculée PAR LE SERVEUR.
    const maintenant = (d.maintenant ?? (() => new Date()))().toISOString();
    r = await executerDepuisPlanReconnu(appliquerAdresse(lu.plan, entree.adresse), { ...(entree.reponses ? { reponses: entree.reponses } : {}), ...(entree.enregistrer === false ? { enregistrer: false } : {}) }, {
      maintenant: () => maintenant,
      projet: projet ? { nom: String(projet['name'] ?? 'Projet'), id: String(projet['id']) } : null,
      precedent: precedentV2,
    }, d.module as unknown as ModuleSuitePlan);
  } else if (versMoteur && d.moteur) {
```
AVANT `  if (viaMoteur) data['service_moteur'] = viaMoteur;`
APRÈS
```ts
  if (viaMoteur) data['service_moteur'] = viaMoteur;
  if (lu) data['lecture_navigateur'] = { duree_ms: lu.lecteur.dureeMs, pdfjs: lu.lecteur.pdfjs };
```
AVANT ``const message = `${viaMoteur ? 'Plan lu par le service moteur (planche lourde). ' : ''}…``
APRÈS ``const message = `${viaMoteur ? 'Plan lu par le service moteur (planche lourde). ' : lu ? 'Plan lu sur l’appareil de l’utilisateur (planche lue dans son navigateur, résultat revalidé par le serveur). ' : ''}…``
Plus : 3 imports et la dépendance facultative `lireLectureNavigateur?(chemin)` dans `DependancesImport`.

### `supabase/functions/import-plans-v1/index.ts`
AVANT
```ts
      moteur: portMoteurSupabase(client as unknown as ClientMoteur),
    });
```
APRÈS
```ts
      moteur: portMoteurSupabase(client as unknown as ClientMoteur),
      // CALCULS-NAVIGATEUR-1 : plan lu dans le navigateur, déposé à côté de la pièce jointe (même bucket, même RLS).
      lireLectureNavigateur: async (chemin) => {
        const { data: f, error: e } = await client.storage.from(BUCKET_PIECES_JOINTES).download(cheminLectureNavigateur(chemin));
        if (e || !f || f.size > TAILLE_MAX_LECTURE_NAVIGATEUR) return null;
        return new Uint8Array(await f.arrayBuffer());
      },
    });
```

### `src/spaces/copilot/pieces-jointes/televersement.ts`
AVANT `p: { conversationId: string | null; niveau: NiveauModele; surEtape?: (texte: string) => void },`
APRÈS `p: { conversationId: string | null; niveau: NiveauModele; surEtape?: (texte: string) => void; signal?: AbortSignal },`

AVANT (PDF)
```ts
        piece.detail = resumePiece({ nbPages: pages?.length ?? null, estimation, scanne });
```
APRÈS
```ts
        piece.detail = resumePiece({ nbPages: pages?.length ?? null, estimation, scanne });
        // CALCULS-NAVIGATEUR-1 : planche lourde lue sur cet appareil quand il en est capable (résultat seul déposé).
        if (!scanne) {
          const lu = await lirePlanPourPiece({ fichier: file, type: file.type, chemin, pages: pages?.length ?? null, signal: p.signal, surEtape: p.surEtape, deposer: (c, b) => televerser(c, b, 'application/json') });
          if (lu.detail) piece.detail = `${piece.detail} · ${lu.detail}`;
        }
```
AVANT (DXF) `detail: cheminPlan ? 'Plan DXF · lu par Mimmo (…)' : 'Plan DXF · lu dans cet onglet seulement, …',`
APRÈS : `const lu = cheminPlan ? await lirePlanPourPiece({ fichier: file, type: TYPE_DXF, chemin: cheminPlan, … }) : null;` avant
`acceptees.push`, et `detail: (…même texte…) + (lu?.detail ? ` · ${lu.detail}` : ''),`. Plus l'import et 3 lignes d'en-tête.

### `src/spaces/copilot/MimmozIAPage.tsx`
AVANT
```tsx
      const { acceptees, erreur } = await preparerPiecesJointes(liste, attachments, {
        conversationId: st.currentConversationId, niveau: st.tier, surEtape: setPreparationPj,
      });
```
APRÈS
```tsx
      const annulation = new AbortController();
      annulationPjRef.current = annulation;
      const { acceptees, erreur } = await preparerPiecesJointes(liste, attachments, {
        conversationId: st.currentConversationId, niveau: st.tier, surEtape: setPreparationPj, signal: annulation.signal,
      });
```
AVANT `{preparationPj && <span className="mzia-chip__name" role="status">{preparationPj}</span>}`
APRÈS
```tsx
                  {preparationPj && <span className="mzia-chip__name" role="status">{preparationPj}</span>}
                  {preparationPj && /^Plan « /.test(preparationPj) && (
                    <button type="button" className="mzia-chip" onClick={() => annulationPjRef.current?.abort()}
                      title="Arrêter la lecture du plan sur cet appareil (il sera lu par le service de calcul de Mimmoza)">Annuler la lecture</button>
                  )}
```
Plus `const annulationPjRef = useRef<AbortController | null>(null);` et `annulationPjRef.current = null;` dans le `finally`.

## 7. Tests exécutés (VM, résultats réels)

Racine du site :
```
ESBUILD_MODULE=$HOME/work/vc/node_modules/esbuild/lib/main.js node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/plans-navigateur/capaciteAppareil.test.ts src/spaces/copilot/plans-navigateur/lecturePlanNavigateur.test.ts      → 13/13
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/import-plans-v1/tests/lecture-navigateur.test.ts      → 7/7 (14 s)
… --test supabase/functions/import-plans-v1/tests/import-plans.test.ts                → 3/3 (inchangé)
… --test supabase/functions/import-plans-v1/tests/import-plans-moteur.test.ts         → 4/4 (inchangé)
… --test supabase/functions/copilot-chat/agent/outil-analyser-plan.test.ts            → 6/6 (inchangé)
ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/pieces-jointes/piecesJointesLogique.test.ts src/spaces/copilot/pieces-jointes/televersementTus.test.ts   → 12/12
```
tsc : `tsc -p` d'une config ÉTROITE (tsconfig.app.json, include = `plans-navigateur` + `pieces-jointes`, skipLibCheck) → 0 erreur.
Le `tsc -p tsconfig.app.json --noEmit` COMPLET n'a pas pu finir dans la VM (montage lent, coupure à ~95 s) : MimmozIAPage.tsx n'est
donc vérifié que par relecture (3 lignes typées simples) → à lancer par Albé (§ 8). Aucun test existant modifié.
Sous Linux, pdf.js 6.2 du site exige `DOMMatrix` au chargement (module natif de canvas absent) : le test pose un `DOMMatrix` neutre
s'il manque (rien sous Windows).

## 8. Essais à faire par Albé dans un VRAI navigateur (PowerShell)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git switch calculs-navigateur-1
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/plans-navigateur/capaciteAppareil.test.ts src/spaces/copilot/plans-navigateur/lecturePlanNavigateur.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/import-plans-v1/tests/lecture-navigateur.test.ts
npx tsc -p tsconfig.app.json --noEmit
npm run dev
```
Puis, dans Chrome ou Edge (http://localhost:5173, connecté), page MimmozIA :
1. Joindre la planche A0-4 (PDF de 33,5 Mo) : la ligne d'état passe par « Plan « … » : Lecture du dessin… », puis
   « Reconnaissance … — NN % (estimé), NN s » ; le bouton « Annuler la lecture » apparaît. L'onglet doit rester fluide (défiler, taper).
2. À la fin, survoler la pastille : « Plan lu sur cet appareil en N s (seul le résultat, ~690 Ko, est envoyé à Mimmoza) ».
   Noter N et, dans les outils de développement (F12) → onglet « Mémoire » / gestionnaire des tâches du navigateur (Maj+Échap),
   le pic de mémoire du Worker. Onglet « Réseau » : un envoi `….pdf.lecture-plan.json` d'environ 690 Ko.
3. Recommencer et cliquer « Annuler la lecture » : la pastille dit « Lecture sur cet appareil annulée : le plan sera lu par le service
   de calcul de Mimmoza ».
4. Même essai dans Firefox (mémoire de l'appareil non exposée : la règle « cœurs » s'applique).
5. Console (F12) : relever tout avertissement de pdf.js sur les images ou les modules wasm.
L'Edge `import-plans-v1` en production n'a PAS encore cette version (aucun déploiement ici) : tant qu'elle n'est pas déployée, le
dépôt `.lecture-plan.json` est ignoré par le serveur (il reprend le service moteur, comme avant) — rien ne casse.

## 9. Ce qui reste

- Déploiement de `import-plans-v1` (dépend de `relecture-plans-2`, qui touche le même fichier : fusion à faire par l'intégrateur ;
  mes changements du handler sont des conditions `!lu &&` et une branche `if (lu)` ajoutée, faciles à reporter).
- RÉPONSES de l'utilisateur (deuxième appel d'analyser_plan avec `reponses`) : la lecture faite au dépôt l'a été SANS réponses → le
  serveur reprend la voie d'avant (service moteur pour une planche lourde). À faire : relire dans le navigateur avec les réponses
  (le fichier est encore dans l'onglet) quand la carte du plan envoie des réponses — branchement dans CartePlanReconnu / copilot-chat
  (autres agents).
- Voie « résultat seul » dans le CHAT (ne pas téléverser le PDF du tout) : le serveur l'accepte déjà (`lecture_navigateur`), mais
  copilot-chat lit aussi les PDF joints comme documents (texte) et a besoin du chemin : il faudrait une pièce « plan lu sur l'appareil »
  reconnue par `notePlansJoints` et écartée de `preparerDocumentsDuTour` (changement copilot-chat, autre agent).
- Machine louée à la demande (RunPod) quand l'appareil n'est pas capable et que le PC moteur est éteint.
- Mesures dans de vrais navigateurs (§ 8) puis recalage de `SECONDES_*`, `MEMOIRE_*`, `ESSAI_REF_MS` (capaciteAppareil.ts).
- Calcul du poids des images (~1,8 s pour 35 Mo) fait deux fois (Worker puis paquet) : acceptable, à optimiser si besoin.

### Changement demandé au STUDIO (non fait ici : Studio en lecture seule)
1. Dans `src/core/importPlans/outilChat.ts`, découper `executerAnalyserPlan` en `analyserPlan` + une fonction EXPORTÉE
   `executerDepuisPlanReconnu(plan, entree, d)` (la suite actuelle, inchangée), et exporter
   `appliquerAdresse(plan, adresse)` (ou rendre `questionsDuPlan`/le résumé recalculables) ; régénérer le paquet
   (`node scripts/paquet-import-plans.mjs`) et le recopier (`node scripts/synchroniser-copies-site.mjs <site>`). Le site remplacera
   alors `suitePlanReconnu.ts` et `appliquerAdresse` du contrat par ces exports (le test d'égalité restera le garde-fou).
2. Ajouter `tests/importPlans/aidePlanArchicad.ts` à la liste de `synchroniser-copies-site.mjs` (cible :
   `supabase/functions/import-plans-v1/tests/aidePlanArchicad.ts`, mode « entete ») pour que la copie de test reste à jour.

---

## Récapitulatif pour Codex

**Mission CALCULS-NAVIGATEUR-1 (Mimmoza, site `mimmoza-front-v2`, branche `calculs-navigateur-1` depuis `mpp-integration-5`).**
But : lire les PLANS LOURDS (PDF de planche de 30 à 40 Mo, DXF lourds) dans le navigateur du client (Web Worker) quand l'appareil en
est capable, sinon par le service moteur (PC d'Albé), sinon message clair ; envoyer au serveur seulement le RÉSULTAT.

Ce qui existe désormais :
- Contrat partagé `supabase/functions/_shared/plansNavigateur/contrat.ts` : format `mimmoza.lecture-plan-navigateur/1`
  `{ format, chemin, options: { reponses }, plan: PlanReconnu, lecteur }`, déposé en `<chemin>.lecture-plan.json` (≤ 4 Mo) ou envoyé
  dans le corps (`lecture_navigateur`) ; validateurs `erreursPlanReconnu`, `examinerLectureNavigateur` ; `appliquerAdresse`.
- Front `src/spaces/copilot/plans-navigateur/` : `capaciteAppareil.ts` (choix : serveur / navigateur / service-moteur / impossible,
  d'après deviceMemory, cœurs, taille, poids du dessin, essai de ~0,1 s), `lecturePlanCoeur.ts` (cœur : `analyserPlan` du paquet
  importPlans, pdf.js injecté, progression), `lecturePlan.worker.ts`, `lecturePlanNavigateur.ts` (pilote : annulation, délai 6 min),
  `lecturePlanPiece.ts` (branché dans `televersement.ts` après le téléversement du PDF/DXF ; `corpsResultatSeul`).
  `MimmozIAPage.tsx` : bouton « Annuler la lecture » (AbortController passé à `preparerPiecesJointes`).
- Edge `import-plans-v1` : `lectureNavigateur.ts` lit le dépôt (RLS) ou le corps, revalide ; si recevable, `handler.ts` ne télécharge
  rien et n'appelle pas le moteur, et `suitePlanReconnu.ts` (copie de la fin de `executerAnalyserPlan`) calcule maquette, graphe v2 et
  carte côté serveur. Sinon comportement d'avant. `index.ts` fournit `lireLectureNavigateur`.
- Sécurité : forme, liaison au fichier (chemin, nom, format, taille), options identiques, plafonds ; tout ce qui en découle est
  recalculé par le serveur ; projet-core revalide ; aucune facturation ni droit ne dépend du résultat.
- Preuve : `supabase/functions/import-plans-v1/tests/lecture-navigateur.test.ts` (7 tests : égalité serveur/navigateur sur plan
  synthétique, adresse, réponses, planche lourde sans moteur, résultat seul, sécurité). Front : 13 tests. Tests existants inchangés et verts.
- Mesures (VM 2 cœurs, Node) : planche A0 de 33,5 Mo lue en 13,8 à 29 s, pic ~0,5 Go, résultat 687 Ko (51× moins que le PDF), suite
  serveur 22 à 63 ms. pdf.js 6.2.108 et 6.3.289 donnent le même résultat.
Reste : déploiement (après fusion avec relecture-plans-2), relecture navigateur avec réponses, voie « résultat seul » dans le chat
(copilot-chat), RunPod, mesures dans de vrais navigateurs, exports à ajouter au paquet du Studio (`executerDepuisPlanReconnu`,
`appliquerAdresse`).
Commandes : voir § 7 et § 8 du journal `docs/mon-petit-promoteur/CALCULS-NAVIGATEUR-1-journal.md`.
