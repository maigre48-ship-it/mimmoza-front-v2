# ANALYSE-RAPIDE-SERVEUR-1 — le remboursement de l'analyse rapide décidé par le serveur — 18/12/2026 (nuit)

Branche `analyse-rapide-serveur-1` (depuis `mep-54` = `fa1ab1fc`). Base de production `fwvrqngbafqdaekbdfnm` lue en
**lecture seule** (SELECT, journaux). **Rien n'a été appliqué, déployé ni poussé.** `copilot-chat` : non concerné, non touché.
Origine : SECU-AUDIT-2, point I3.

## 0. Résumé pour Albé

| | |
|---|---|
| Problème | Le **navigateur** décide du remboursement d'une analyse rapide (`refund_quick_analysis`) : un compte peut lancer l'analyse, obtenir le résultat, puis se faire rembourser → jusqu'à 10 analyses gratuites / 24 h. Reproduit au banc. |
| Correction | C'est désormais **la fonction serveur `valuation-engine`** (celle qui calcule l'analyse) qui clôt le ticket : réussite → « terminé », échec → remboursement. Le navigateur n'envoie plus que son ticket. Ensuite `refund_quick_analysis` est **fermée au navigateur**. |
| Effet réel aujourd'hui | **Aucun ticket d'analyse rapide n'a encore été créé en production** (0 ticket, 0 remboursement, quota gratuit jamais consommé ; 27 débits « quick_analysis » de l'ancien chemin, le dernier le 31/08/2026). Faille ouverte mais jamais exploitée ; bascule sans risque pour des clients. |
| En plus | Le site ne réserve plus l'analyse si l'adresse est introuvable (plus besoin de rembourser ce cas). |
| Reste ouvert (option) | Tant que `ANALYSE_RAPIDE_TICKET_OBLIGATOIRE` n'est pas allumé, on peut **appeler `valuation-engine` directement sans payer** (la « caisse » est dans le navigateur). Interrupteur prêt, à allumer en dernier. `get_dvf_comps_v1` / `get_dvf_estimate_v3` restent appelables directement (hors lot). |
| Décision | Appliquer dans l'ordre du § 6 (migration 1 → fonction → site → migration 2 → éventuellement ticket obligatoire). |

## 1. Cartographie (lecture seule, 17-18/12/2026)

### 1.1 Base
| Objet | Définition (production) | ACL |
|---|---|---|
| `consume_free_quick_analysis()` | DEFINER ; `auth.uid()` ; quota mensuel selon `formule_active` (3 / 100 / 300 / 1 000) ; +1 dans `free_quick_analysis_usage` ; crée un ticket `gratuit` | postgres, authenticated, service_role |
| `debit_quick_analysis(text)` | DEFINER ; 10 jetons (0 pour un administrateur, ticket `admin`) ; `credit_transactions` « quick_analysis » ; ticket `jetons` | idem |
| `refund_quick_analysis(uuid)` | DEFINER ; ticket de `auth.uid()`, `en_cours`, < 15 min, < 10 remboursements / 24 h → rend le quota ou les jetons (+ ligne « quick_analysis_refund ») ; ticket → `rembourse` | idem (**c'est la faille**) |
| `confirm_quick_analysis(uuid)` | ticket → `termine` (ne fait de tort qu'à soi-même) | idem |
| `quick_analysis_tickets` | id, user_id, source ∈ {gratuit, jetons, admin}, montant ≥ 0, statut ∈ {en_cours, termine, rembourse}, libelle, created_at, closed_at ; RLS : lecture de ses tickets seulement ; aucune politique d'écriture | anon / authenticated arwdxtm (sans effet sans politique) |
| Appels réels | 0 ticket ; 0 ligne `free_quick_analysis_usage` ; 27 `credit_transactions` « quick_analysis » (ancien repli `spend_credits`, dernier 31/08/2026) ; journaux 24 h : aucun appel `refund_quick_analysis` | |
| Appelants SQL | aucune fonction de la base n'appelle `refund_quick_analysis` | |

### 1.2 Code
- Site : `src/spaces/shared/pages/quick-analysis/QuickAnalysisPage.tsx` (`handleRun`) → `reserverAnalyseRapide` (consume / debit)
  → `run()` de `useValuationEngine.ts` (géocodage api-adresse dans le navigateur, DVF / SmartScore / risques / PLU / Sitadel,
  puis **`valuation-engine`**) → `confirmerAnalyseRapide` ou **`rembourserAnalyseRapide`** (`analyseRapideQuota.ts:121`).
- Fonction `valuation-engine` : calcul pur (aucune base), `verify_jwt = true`, appelée aussi par `api-gateway` avec la clé
  de service. **L'analyse rapide ne passe pas par `copilot-chat`.**
- Échecs possibles : adresse introuvable (navigateur, avant le moteur) ; `valuation-engine` 400 (entrée invalide) / 500.

## 2. Conception
1. Nouvelle fonction **`cloturer_analyse_rapide_serveur(p_ticket, p_user, p_reussi)`** (DEFINER, **service_role seul**) :
   réussite → `termine` ; échec → remboursement avec **les mêmes règles** que `refund_quick_analysis` (15 min, 10 / 24 h).
   Réponse `{statut, rembourse, raison}` ; ticket inconnu / d'un autre compte / déjà clos → aucune écriture.
2. `valuation-engine` : si le corps porte `ticketAnalyseRapide` et que l'appelant est un **compte connecté vérifié par
   GoTrue** (jamais un identifiant lu dans le corps), il calcule puis appelle la fonction ci-dessus avec la clé de service.
   La réponse porte `analyseRapide`. Clé de service (api-gateway) : jamais concernée.
3. Site : réserve **après** le géocodage, passe le ticket au moteur, lit la décision du serveur, n'appelle plus ni
   `refund_quick_analysis` ni `confirm_quick_analysis`.
4. Migration 2 : `revoke execute on refund_quick_analysis from authenticated` (service_role seul).
5. Option : `ANALYSE_RAPIDE_TICKET_OBLIGATOIRE` — un compte (ou la clé anon) doit présenter un ticket `en_cours` à lui,
   **consommé** à la réussite ; sinon 401 / 402 (503 si la base ne répond pas : ticket intact, on peut réessayer).

Cas non couvert (documenté) : si le réseau tombe entre la réservation et la réponse du moteur, le ticket reste `en_cours`
et n'est pas remboursé (le serveur n'a rien constaté). Aujourd'hui l'ancien code ne le remboursait pas non plus si
l'onglet était fermé.

## 3. Changements — AVANT / APRÈS

### 3.1 `supabase/functions/valuation-engine/index.ts`
AVANT (en tête, avant `// TYPES`) : rien. APRÈS :
```ts
import { traiterAnalyseRapide } from './analyseRapide.ts';
```
AVANT (fin du fichier) :
```ts
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const input = (await req.json()) as MimmozaValuationInput;
    const err = validateInput(input);
    if (err) return json({ error: err }, 400);
    const result = computeMimmozaValuation(input);
    return json(result, 200);
  } catch (e) {
    return json({ error: 'Erreur moteur de valorisation', detail: String(e) }, 500);
  }
});
```
APRÈS :
```ts
/** Traitement historique (validation + moteur) : 200 / 400 / 500, corps inchangés. */
function evaluer(brut: unknown): { status: number; body: unknown } {
  try {
    const input = brut as MimmozaValuationInput;
    const err = validateInput(input);
    if (err) return { status: 400, body: { error: err } };
    return { status: 200, body: computeMimmozaValuation(input) };
  } catch (e) {
    return { status: 500, body: { error: 'Erreur moteur de valorisation', detail: String(e) } };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  let input: unknown;
  try {
    input = await req.json();
  } catch (e) {
    return json({ error: 'Erreur moteur de valorisation', detail: String(e) }, 500);
  }
  // ANALYSE-RAPIDE-SERVEUR-1 : interrupteurs éteints → evaluer(input) tel quel.
  const r = await traiterAnalyseRapide(req, input, evaluer);
  return json(r.body, r.status);
});
```
Nouveau fichier `supabase/functions/valuation-engine/analyseRapide.ts` (`traiterAnalyseRapide`, `cloturerTicket` : appel
PostgREST `rpc/cloturer_analyse_rapide_serveur` avec la clé de service, délai 8 s, jamais d'exception).

### 3.2 `src/spaces/shared/pages/quick-analysis/useValuationEngine.ts`
AVANT : `const run = useCallback(async (input: EngineInput): Promise<boolean> => {`
APRÈS : `const run = useCallback(async (input: EngineInput, options?: OptionsRun): Promise<boolean> => {`
(+ type `OptionsRun { avantMoteur?, surCloture? }`, import de `analyseRapideServeur`.)

APRÈS le bloc de géocodage (`… return false; }`), AJOUT :
```ts
    if (options?.avantMoteur) {
      // Réservation APRÈS le géocodage : une adresse introuvable ne consomme rien.
      const reservation = await options.avantMoteur();
      if (!reservation.continuer) {
        setState(INITIAL);
        return false;
      }
      ticketAnalyseRapide = reservation.ticket;
    }
```
AVANT :
```ts
      const { data, error } = await supabase.functions.invoke("valuation-engine", {
        body: payload,
      });

      if (error) throw new Error(error.message);
```
APRÈS :
```ts
      const { data, error } = await supabase.functions.invoke("valuation-engine", {
        body: options?.avantMoteur && ticketAnalyseRapide
          ? { ...payload, ticketAnalyseRapide }
          : payload,
      });

      if (options?.surCloture) {
        // Le serveur a clos (réussite) ou remboursé (échec) le ticket : on relaie sa décision.
        const cloture = lireClotureServeur(error ? await corpsErreurFonction(error) : data);
        if (cloture) options.surCloture(cloture);
      }
      if (error) throw new Error(error.message);
```
Sans `options` (interrupteur éteint) : même corps envoyé, même parcours.

### 3.3 `src/spaces/shared/pages/quick-analysis/QuickAnalysisPage.tsx`
- Le bloc `const input: EngineInput = { address: form.address, … resaleTarget: undefined };` est **extrait tel quel** dans
  `function construireEntree(form: FormState): EngineInput` ; AVANT `const input: EngineInput = { … };` → APRÈS
  `const input: EngineInput = construireEntree(form);`.
- AVANT `const reservation = await reserverAnalyseRapide(…)`, AJOUT de la branche (interrupteur allumé) :
```tsx
    if (REMBOURSEMENT_SERVEUR_ACTIF) {
      let reservationServeur: ReservationAnalyse | null = null;
      let cloture: ClotureServeur | null = null;
      const reussiServeur = await run(construireEntree(form), {
        avantMoteur: async () => {
          const r = await reserverAnalyseRapide(`Analyse rapide${form.address ? ` : ${form.address}` : ""}`);
          reservationServeur = r;
          if (!r.ok) return { continuer: false, ticket: null };
          if (r.source === "gratuit" && r.gratuitesRestantes != null) {
            setInfoQuota(`Analyse offerte — il vous reste ${r.gratuitesRestantes} analyse(s) gratuite(s) ce mois-ci.`);
          }
          return { continuer: true, ticket: r.ticket };
        },
        surCloture: (c) => { cloture = c; },
      });
      … (même traitement qu'avant des refus NOT_AUTHENTICATED / NO_TOKENS ; message « ne vous a pas été décomptée » /
         « vos jetons ont été recrédités » si le SERVEUR a remboursé)
      return;
    }
```
  (fichier en CRLF : fins de ligne conservées.)

### 3.4 `src/lib/billing/analyseRapideQuota.ts`
Début de `rembourserAnalyseRapide` : AJOUT `if (REMBOURSEMENT_SERVEUR_ACTIF) return false;` ; début de
`confirmerAnalyseRapide` : AJOUT `if (REMBOURSEMENT_SERVEUR_ACTIF) return;` (défense : plus aucun appel navigateur).
Nouveau `src/lib/billing/analyseRapideServeur.ts` (interrupteur, `lireClotureServeur`, `corpsErreurFonction`).

### 3.5 Migrations (`supabase/migrations_a_decider/`, UN bloc DO chacune)
| # | Fichier | Change | Gardes | Contrôle + sonde | Vérification AVANT (prod 18/12) → APRÈS |
|---|---|---|---|---|---|
| 1 | `20261218110000_analyse_rapide_serveur_1_cloture.sql` | crée `cloturer_analyse_rapide_serveur` (DEFINER, service_role seul) | 4 tables, 7 colonnes, `refund_quick_analysis` présente, fonction absente | DEFINER, ni anon ni authenticated ni PUBLIC ; sonde : authenticated refusé, service_role → `TICKET_INCONNU` | `AVANT (non appliquée) \| f \| f \| f \| f \| f` → `APRÈS (appliquée) \| t \| t \| f \| f \| t` |
| 2 | `20261218110100_analyse_rapide_serveur_2_fermer_remboursement.sql` | `revoke execute on refund_quick_analysis(uuid) from authenticated, anon, public` | migration 1 appliquée et service_role seul ; authenticated a encore EXECUTE | consume / debit toujours ouvertes ; sonde : **appel authenticated refusé** | `AVANT (non appliquée) \| t \| f \| t \| f` → `APRÈS (appliquée) \| f \| f \| t \| t` |

Retours : 2 rend EXECUTE à authenticated ; 1 supprime la fonction (**refusé tant que 2 est appliquée**, sinon plus
personne ne pourrait rembourser). Les deux vérifications AVANT ont été lancées en production le 18/12 : conformes.

## 4. Tests
| Commande | Résultat |
|---|---|
| `npm test` | **2685 / 2669 / 0** (base 2676 / 2660 / 0 + 9 : `src/lib/billing/analyseRapideServeur.test.ts`) |
| `npx tsc -b` | **0 erreur** |
| `node --experimental-transform-types … --test supabase/functions/valuation-engine/analyseRapide.test.ts _shared/auth/appelant.test.ts _shared/auth/securite-nettoyage-1.test.ts _shared/config/interrupteurs.test.ts api-gateway/index.test.ts` | **62 / 62** (11 nouveaux) |
| `bash supabase/migrations_a_decider/essai/essai-analyse-rapide-serveur-1.sh` (PostgreSQL 16 jetable) | **TOUT EST PASSÉ** |
| `node scripts/preparer-deploiement.mjs valuation-engine` | `copie 4 fichiers, 26939 octets` |
| `npx vite build` | voir § 8 |

Tests de la fonction (11) : éteint = **même objet rendu, aucun appel réseau** (même avec un ticket, même avec une valeur
« oui ») ; la liste `COPILOT_INTERRUPTEURS` allume ; réussite → `p_reussi = true`, clé de service, compte = celui du JWT
(jamais `userId` du corps) ; échec → remboursement, statut 400 conservé ; sans ticket / ticket mal formé / clé anon / clé
de service → calcul comme avant ; ticket déjà clos → résultat rendu quand même (non obligatoire) ; obligatoire : 401 / 402,
moteur non appelé, **ticket déjà utilisé → 402 sans résultat** (ce test a trouvé un vrai défaut, corrigé : un ticket
déjà `termine` renvoyait `statut = termine` et aurait pu resservir), 503 si la base ne répond pas ; clé de service exemptée ;
câblage `index.ts` + `verify_jwt = true` inchangé.

Banc (`essai-analyse-rapide-serveur-1.sh`, socle `analyse-rapide-serveur-1-socle.sql` = définitions et ACL de production,
migrations jouées par `prod_postgres` non superutilisateur) :
- vérifications AVANT identiques à la production ; **faille reproduite** (le navigateur se rend une analyse réussie) ;
- gardes : 2 avant 1 refusée, retours sans migration refusés, rejouées refusées, retour 1 refusé tant que 2 est appliquée ;
- 1 : navigateur et anon refusés sur la nouvelle fonction ; serveur : ticket d'un autre compte → `TICKET_INCONNU`, échec →
  quota rendu / jetons recrédités + ligne `quick_analysis_refund`, réussite → `termine` puis plus aucun remboursement (ni
  serveur ni navigateur), > 15 min → `DELAI_DEPASSE` (une réussite tardive se clôt), 11e remboursement / 24 h refusé ;
  **entre 1 et 2, l'ancien site rembourse toujours** (aucune coupure) ;
- 2 : **PREUVE : appel navigateur (`authenticated`) à `refund_quick_analysis` → `permission denied` (42501)**, le ticket reste
  `en_cours` et le quota consommé ; le serveur rembourse ; consume / debit toujours possibles ; anon refusé ;
- retours dans l'ordre inverse → état de production ; fichiers **CRLF** : mêmes résultats ;
- sonde intégrée : si service_role ne peut pas appeler la fonction, la migration 1 est annulée en entier.

## 5. Interrupteurs (tous éteints)
| Où | Nom | Effet allumé (`actif`) |
|---|---|---|
| serveur `valuation-engine` | `ANALYSE_RAPIDE_CLOTURE_SERVEUR` | ticket fourni par un compte → clôture / remboursement par le serveur |
| serveur `valuation-engine` | `ANALYSE_RAPIDE_TICKET_OBLIGATOIRE` | (implique le précédent) appel sans ticket valide → 401 / 402 : plus d'analyse sans payer |
| site (Vercel) | `VITE_ANALYSE_RAPIDE_REMBOURSEMENT_SERVEUR` | réservation après géocodage, ticket envoyé au serveur, plus aucun appel navigateur au remboursement |

## 6. Ordre de bascule (ne bloque jamais un remboursement légitime)
1. **Migration 1** (ajoute seulement une fonction) — vérification avant / après.
2. **Déployer `valuation-engine`** (verify_jwt **true**, inchangé), puis ajouter `ANALYSE_RAPIDE_CLOTURE_SERVEUR` à
   `COPILOT_INTERRUPTEURS`. L'ancien site n'envoie pas de ticket → rien ne change pour lui.
3. **Site** : variable Vercel `VITE_ANALYSE_RAPIDE_REMBOURSEMENT_SERVEUR = actif` + déploiement. Essai : une analyse sur
   une adresse valide (le compteur d'analyses gratuites baisse de 1 et ne remonte pas), une adresse fantaisiste (rien n'est
   décompté).
4. **Migration 2** (ferme `refund_quick_analysis` au navigateur). Appliquée avant l'étape 3, elle bloquerait les
   remboursements de l'ancien site.
5. (Option, quelques jours après) ajouter `ANALYSE_RAPIDE_TICKET_OBLIGATOIRE` : plus d'appel direct gratuit au moteur.
   Jamais avant l'étape 3 (l'ancien site n'envoie pas de ticket → 402).

Retour arrière : dans l'ordre inverse (retirer `ANALYSE_RAPIDE_TICKET_OBLIGATOIRE`, retour de la migration 2, éteindre la
variable du site, éteindre `ANALYSE_RAPIDE_CLOTURE_SERVEUR`, retour de la migration 1).

## 7. Ce que verra Albé
Rien de visible tant que les interrupteurs sont éteints. Allumés : même page, mêmes messages ; une adresse introuvable ne
consomme plus d'analyse ; « L'analyse a échoué : … recrédités » n'apparaît que si le serveur a réellement remboursé.

## 8. Remarques
- `npx vite build` : tué par manque de mémoire de la machine de travail (8 Go partagés avec les autres agents de nuit),
  pendant « rendering chunks » (après « 4385 modules transformed », donc aucune erreur de compilation) ; `tsc -b` = 0 erreur.
  À relancer sur le poste.
- `confirm_quick_analysis` reste ouverte (clore son propre ticket ne nuit qu'à soi-même) ; peut être fermée plus tard.
- Hors lot : `get_dvf_comps_v1` / `get_dvf_estimate_v3` appelables directement par un compte connecté (SECU-AUDIT-2).
