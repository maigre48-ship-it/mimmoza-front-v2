# RELECTURE-PLANS-1 — relecture visuelle des plans importés par Sonnet (journal, 03/12/2026)

Branche `relecture-plans-1`, partie de `mpp-integration-5` (c1f5803f). Rien n'a été poussé, déployé ni appliqué.
Aucun appel réel à Anthropic : tous les tests simulent le modèle. `copilot-chat` n'est PAS modifié ; le Studio non plus.

## 1. Décision mise en œuvre (Albé, 03/12)

- Chaque plan importé est relu par Sonnet, débité en jetons comme le reste (1 jeton = 0,10 € HT, coût réel, solde jamais négatif).
- La relecture regarde l'IMAGE de la page et le résultat de la lecture automatique, et propose des corrections pièce par pièce.
- L'utilisateur VALIDE chaque correction (Accepter / Refuser) : rien n'est appliqué en silence.
- L'image est rendue dans le NAVIGATEUR (pdf.js → canvas → PNG, côté long 1568 px), pas sur un serveur.

## 2. Architecture

```
Chat (CopilotMessage)
  └─ carte « plan reconnu » (CartePlanReconnu, sortie mimmoza_plan de analyser_plan)
       └─ RelecturePlan (nouveau, chargé à la demande)
            1. télécharge la pièce jointe (stockage copilot-pieces-jointes, règle « propriétaire »)
            2. pdf.js : page du niveau → canvas → PNG (côté long 1568 px) ; image PNG/JPEG → PNG réduit
            3. POST relire-plan-v1 { image_png_base64, plan (résumé du niveau), page, conversation_id }
            4. affiche le coût et les propositions ; Accepter / Refuser ; « Envoyer les corrections validées »
               → un message lisible dans le chat (seul effet ; aucune écriture silencieuse)
Edge relire-plan-v1 (nouvelle)
  index.ts  : appelant UTILISATEUR exigé (verify_jwt + identifierAppelant(['utilisateur']) : clé anon refusée),
              RPC jetons avec la clé de service (comme copilot-chat), fetch Anthropic (ANTHROPIC_API_KEY)
  handler.ts: validation → plafond AVANT l'appel → réservation → appel Sonnet → validation stricte →
              règlement au coût réel (ou remboursement intégral si rien d'exploitable)
_shared/plans/relecture.ts (module PUR, partagé serveur / site)
  validation de l'entrée (PNG lu dans l'en-tête IHDR, côté long ≤ 1568, côté court ≥ 200, ≤ 5 Mo base64, ≤ 80 pièces),
  demande (consigne stricte + outil forcé `rendre_relecture` + schéma JSON), validation de la réponse, coût et plafond.
```

### Garde-fous contre l'invention (validerReponse)

| Verdict | Exigé, sinon la proposition est REJETÉE |
|---|---|
| `ok` | pièce connue du résumé |
| `nom_a_corriger` | pièce connue, nom vu, texte lu recopié de l'image qui CONTIENT ce nom, différent du nom lu, justification |
| `surface_a_corriger` | pièce connue, surface 0,5–5 000 m², présente telle quelle dans le texte lu, différente de la surface écrite lue, justification |
| `piece_manquante` | nom vu présent dans le texte lu, pas déjà dans le résumé ; surface facultative, présente dans le texte lu |
| `piece_en_trop`, `contour_douteux` | pièce connue, justification de 12 caractères au moins |

Pièce inconnue, citée deux fois, verdict inconnu : rejetés. Pièce non citée : « non relue » (jamais « ok » par défaut).
Image déclarée illisible : aucune proposition. Réponse sans sortie d'outil ou mal formée : `ok: false` → remboursement.

### Facturation

Mécanisme existant du chat : `copilot_reserve_credits` → `copilot_settle_credits` (borné au solde depuis le 04/11) /
`copilot_refund_credits`, exécutables par `service_role` seulement. L'utilisateur débité est celui du JWT vérifié.

1. Plafond AVANT l'appel : entrée estimée au plus haut (texte ÷ 3 + schéma + image largeur × hauteur ÷ 750 sans plafond
   + 500) et sortie maximale 4 096 → `debitRelecture` (même formule que le chat : tarif du modèle réel × 0,95 × 3 ÷ 0,10,
   plancher 1 jeton). Au-delà de 20 jetons : refus 413 sans appel.
2. Réservation du plafond : si le solde ne le couvre pas → 402 « Solde insuffisant… », AUCUN appel au modèle.
3. Échec réseau, statut d'erreur, réponse inexploitable → remboursement intégral, 502 « Aucun jeton n'a été débité ».
4. Sinon règlement au coût RÉEL (`usage` : entrée + cache + sortie), borné au plafond annoncé ; la différence est rendue.
   `p_message_id` = null (aucun message de chat n'est créé) ; `metadata.source = 'relire-plan-v1'`.

### Coût estimé par page (hypothèses)

Image 1568 × 1109 (A3/A4 paysage) ; résumé de 15 pièces ≈ 1 500 jetons de texte ; sortie ≈ 150 + 60 jetons par pièce.
L'API réduit d'elle-même une image au-delà d'environ 1,15 mégapixel (≈ 1 600 jetons) sur les modèles actuels ;
le plafond ne compte PAS cette réduction (prudence).

| Cas | Modèle | Plafond réservé | Débit typique | Coût fournisseur typique |
|---|---|---|---|---|
| 3 pièces | Sonnet 4.6 (3 / 15 $) | 3 jetons (0,30 €) | 1 jeton (0,10 €) | ≈ 0,012 € |
| 15 pièces | Sonnet 4.6 | 3 jetons | 1 jeton | ≈ 0,024 € |
| 40 pièces | Sonnet 4.6 | 3 jetons | 2 jetons (0,20 €) | ≈ 0,048 € |
| 15 pièces | Sonnet 5.5 (2 / 10 $) | 2 jetons | 1 jeton | ≈ 0,016 € |

(Calculé avec `plafondRelecture` / `debitRelecture` de la branche ; le coût fournisseur est une estimation.)

### Relecture « systématique » côté site

- Lancée SANS clic pour un plan lu il y a moins de 15 minutes (message récent), une fois par niveau et par onglet.
- En relisant l'historique : bouton « Faire relire ce plan » (pour ne pas refacturer une conversation rouverte).
- Résultat gardé dans le stockage local du navigateur (clé `mimmoza.relecture-plan.v1:<appel>:<niveau>`, décisions comprises).
- PDF de plusieurs pages : page = rang du niveau (certaine si 1 page ou autant de pages que de niveaux) ; « Relire une autre
  page (nouveau débit) » au clic. DXF / DWG : pas d'image, pas de relecture.

## 3. Fichiers

Nouveaux :
- `supabase/functions/_shared/plans/relecture.ts` — module pur.
- `supabase/functions/_shared/plans/relecture.fixtures.ts` — plan et PNG FICTIFS des tests.
- `supabase/functions/_shared/plans/relecture.test.ts` — 12 tests.
- `supabase/functions/relire-plan-v1/handler.ts`, `index.ts`, `tests/relire-plan.test.ts` (7 tests, Anthropic simulé).
- `src/spaces/copilot/rendu/relecturePlan.ts` — logique pure du site (+ `relecturePlan.test.ts`, 6 tests).
- `src/spaces/copilot/rendu/rendrePagePlan.ts` — pdf.js → canvas → PNG, image → PNG, téléchargement de la pièce jointe.
- `src/spaces/copilot/rendu/relecturePlanClient.ts` — appel de relire-plan-v1 avec la session.
- `src/spaces/copilot/rendu/composants/RelecturePlan.tsx` (+ `RelecturePlan.test.ts`, 2 tests de rendu serveur React).

### Fichiers existants modifiés (AVANT → APRÈS)

`supabase/config.toml` — AVANT :
```toml
[functions.recherche-contacts-mairies-v1]
verify_jwt = true

[functions.rendu-travaux-v1]
```
APRÈS :
```toml
[functions.recherche-contacts-mairies-v1]
verify_jwt = true

[functions.relire-plan-v1]
# RELECTURE-PLANS-1 : relecture visuelle d'un plan importé par Sonnet, débitée en jetons. JWT de l'utilisateur exigé
# (et revérifié dans le code : _shared/auth/appelant.ts, la clé anon est refusée).
verify_jwt = true

[functions.rendu-travaux-v1]
```

`src/spaces/copilot/components/CopilotMessage.tsx` — AVANT :
```tsx
import { extraireRendus, texteBulleUtilisateur } from '../rendu/extraction';
…
  const rendus = useMemo(() => extraireRendus(message), [message]);
…
        <CartesPlan cartes={rendus.plans} envoyer={onSend} />
```
APRÈS :
```tsx
import { extraireRendus, texteBulleUtilisateur } from '../rendu/extraction';
import { sourcesRelecturePlans } from '../rendu/relecturePlan';
…
  const rendus = useMemo(() => extraireRendus(message), [message]);
  // RELECTURE-PLANS-1 : pièce jointe relisible de chaque carte « plan reconnu » (relecture visuelle, validée pièce par pièce).
  const sourcesRelecture = useMemo(() => (rendus.plans.length ? sourcesRelecturePlans(message.toolCalls, message.createdAt, Date.now()) : []), [rendus.plans.length, message.toolCalls, message.createdAt]);
…
        <CartesPlan cartes={rendus.plans} envoyer={onSend} sources={sourcesRelecture} conversationId={conversationId} />
```

`src/spaces/copilot/rendu/composants/CartePlanReconnu.tsx` — AVANT :
```tsx
import { useState } from 'react';
…
import { TitreBloc } from './communs';
import '../rendu.css';

const STATUT: …
export function CartePlanReconnu({ carte, envoyer }: { carte: CartePlan; envoyer?: (texte: string) => void }) {
…
            </ul>
          )}
        </>
      )}
…
export function CartesPlan({ cartes, envoyer }: { cartes: readonly CartePlan[]; envoyer?: (texte: string) => void }) {
  return <div className="mzr">{cartes.map((c, k) => <CartePlanReconnu key={k} carte={c} envoyer={envoyer} />)}</div>;
}
```
APRÈS :
```tsx
import { lazy, Suspense, useState } from 'react';
…
import { TitreBloc } from './communs';
import type { SourceRelecture } from '../relecturePlan';
import '../rendu.css';

// RELECTURE-PLANS-1 : revue de la relecture visuelle, chargée seulement si le plan joint est relisible (PDF, image).
const RelecturePlan = lazy(() => import('./RelecturePlan'));

const STATUT: …
export function CartePlanReconnu({ carte, envoyer, source, conversationId }: { carte: CartePlan; envoyer?: (texte: string) => void; source?: SourceRelecture | null; conversationId?: string | null }) {
…
            </ul>
          )}
          {source && (
            <Suspense fallback={null}>
              <RelecturePlan key={`${source.appelId}:${niveau.id}`} carte={carte} niveau={niveau} indexNiveau={i} source={source} conversationId={conversationId} envoyer={envoyer} />
            </Suspense>
          )}
        </>
      )}
…
export function CartesPlan({ cartes, envoyer, sources, conversationId }: {
  cartes: readonly CartePlan[]; envoyer?: (texte: string) => void;
  /** RELECTURE-PLANS-1 : pièce jointe relisible de chaque carte (même ordre ; null : pas de relecture, ex. DXF). */
  sources?: readonly (SourceRelecture | null)[]; conversationId?: string | null;
}) {
  return <div className="mzr">{cartes.map((c, k) => <CartePlanReconnu key={k} carte={c} envoyer={envoyer} source={sources?.[k] ?? null} conversationId={conversationId} />)}</div>;
}
```

## 4. Tests exécutés (VM Linux, Node, 03/12/2026)

```
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/plans/relecture.test.ts          → 12/12
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/relire-plan-v1/tests/relire-plan.test.ts  → 7/7
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/relecturePlan.test.ts                                                                                         → 6/6
ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/composants/RelecturePlan.test.ts                                     → 2/2
Non-régression : supabase/functions/import-plans-v1/tests/import-plans.test.ts 3/3 ; src/spaces/copilot/rendu/integration2.test.ts 6/6 ; rendu.test.ts 19/19
```
tsc (config de tsconfig.app.json restreinte à CopilotMessage.tsx, CartePlanReconnu.tsx, RelecturePlan.tsx,
relecturePlan.ts, relecturePlanClient.ts, rendrePagePlan.ts et leurs imports) : 0 erreur. Module serveur et handler
(strict, ES2022) : 0 erreur. `index.ts` (Deno, imports https:) non vérifié par tsc — pas de Deno dans la VM.
Taille de déploiement (`node scripts/taille-fonction.mjs relire-plan-v1`) : 6 fichiers, 78 415 octets (0,08 Mo).
Non testé : rendu pdf.js réel dans un navigateur, appel réel à Anthropic, RPC réelles.

## 5. Déploiement (à lancer par Albé, NON exécuté)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git checkout relecture-plans-1
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/plans/relecture.test.ts supabase/functions/relire-plan-v1/tests/relire-plan.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/relecturePlan.test.ts src/spaces/copilot/rendu/composants/RelecturePlan.test.ts
node scripts/taille-fonction.mjs relire-plan-v1
npx supabase functions deploy relire-plan-v1 --project-ref fwvrqngbafqdaekbdfnm
```
Aucun nouveau secret : `ANTHROPIC_API_KEY` existe ; `COPILOT_MODEL_SONNET` facultatif (sinon `ANTHROPIC_MODEL`, puis
`claude-sonnet-4-6`). Aucune migration. Le site part avec le déploiement habituel du front.

## 6. Ce qui reste

- Les corrections acceptées partent en MESSAGE au chat : le paquet du Studio (`analyser_plan`, champ `reponses`) n'accepte
  pas encore de corrections par pièce ; les écrire dans la version du projet demande un lot côté Studio (identifiants de
  pièce dans `donneesCarte`, page du niveau, réponse `corrections`).
- La carte n'a pas le numéro de page du niveau : correspondance par rang (sûre pour 1 page ou autant de pages que de niveaux).
- Mémoire du résultat locale au navigateur : sur un autre appareil, la relecture est proposée par bouton (pas relancée seule).
  Une table `plan_relectures` (non écrite ici) permettrait de la retrouver partout.
- Essai réel à faire : un PDF vectoriel de test et une image, avec un compte rechargé (coût attendu 1 à 2 jetons par page).

## Récapitulatif pour Codex

```
Contexte : Mimmoza (SaaS PropTech, React/Vite + Supabase Edge Functions Deno). Branche git « relecture-plans-1 »
(partie de mpp-integration-5, c1f5803f). Lot RELECTURE-PLANS-1 : chaque plan importé dans le chat est relu
visuellement par Sonnet ; coût débité en jetons (1 jeton = 0,10 € HT, coût réel, solde jamais négatif) ; corrections
proposées pièce par pièce, validées par l'utilisateur (jamais appliquées en silence) ; image rendue dans le navigateur.

Fichiers :
- supabase/functions/_shared/plans/relecture.ts : module PUR. validerEntreeRelecture (PNG base64 lu via IHDR, côté long
  ≤ 1568 px, ≤ 5 Mo, plan résumé ≤ 80 pièces), construireDemande (image + résumé JSON, consigne « ne jamais inventer »,
  outil forcé rendre_relecture avec SCHEMA_REPONSE), validerReponse (verdicts ok | nom_a_corriger | surface_a_corriger |
  piece_manquante | piece_en_trop | contour_douteux ; nom/surface proposés DOIVENT figurer dans texte_lu recopié de
  l'image ; pièce inconnue/doublon/sans justification rejetés ; pièce non citée = non_relue), debitRelecture (même
  formule que le chat : tauxDebit(modèle) × USD_VERS_EUR × MARGE_CHAT ÷ JETON_VALEUR_EUR, min 1), plafondRelecture
  (entrée estimée haute + 4096 sortie ; > 20 jetons = refus), resumerNiveauPlanReconnu (PlanReconnu du Studio).
- supabase/functions/relire-plan-v1/handler.ts + index.ts : POST { image_png_base64, plan, page?, conversation_id? }.
  Auth : verify_jwt=true + identifierAppelant(req, ['utilisateur']) (anon refusé). Plafond → RPC copilot_reserve_credits
  (402 si solde insuffisant, pas d'appel) → Anthropic (modèle Deno.env COPILOT_MODEL_SONNET ?? modelesDesPaliers().sonnet,
  clé ANTHROPIC_API_KEY) → validation → copilot_settle_credits au coût réel (borné au plafond, p_message_id null) ou
  copilot_refund_credits si échec / réponse inexploitable (502). Réponse : { ok, relecture, cout{jetons, jetons_reserves,
  eur_ht, jetons_entree, jetons_sortie, modele} }. Entrée ajoutée dans supabase/config.toml.
- src/spaces/copilot/rendu/relecturePlan.ts (pur) : sourcesRelecturePlans (pièce jointe de chaque carte, alignée sur
  cartesPlanDesOutils, « recent » si message < 15 min), planResumeDeNiveau, pageParDefaut, dimensionsCible, decider /
  correctionsAcceptees / messageCorrectionsValidees, lireReponseRelecture, mémoire locale.
- src/spaces/copilot/rendu/rendrePagePlan.ts (pdf.js → canvas → PNG 1568 px), relecturePlanClient.ts (fetch avec la
  session), composants/RelecturePlan.tsx (lancement auto si récent, sinon bouton ; coût ; Accepter/Refuser ; envoi d'un
  message avec les seules corrections acceptées). Branché dans CartePlanReconnu.tsx (prop source) et CopilotMessage.tsx.
Tests : relecture.test.ts 12, relire-plan.test.ts 7 (Anthropic simulé), relecturePlan.test.ts 6, RelecturePlan.test.ts 2.
copilot-chat non modifié. Rien de déployé. Déploiement : npx supabase functions deploy relire-plan-v1 --project-ref fwvrqngbafqdaekbdfnm
Reste : appliquer les corrections acceptées à la version du projet (lot Studio), page du niveau dans la carte,
mémoire serveur des relectures, essai réel.
```
