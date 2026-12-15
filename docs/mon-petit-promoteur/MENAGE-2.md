# MENAGE-2 — journal (15/12/2026)

Branche `menage-2`, partie de `3d29bf62` (PRODUCTION, MEP 43). Quatre lots, chacun dans son commit. Rien n'a été poussé,
déployé ni appliqué en base (lectures `SELECT` seulement sur fwvrqngbafqdaekbdfnm).

| Lot | Commit | Sujet |
|-----|--------|-------|
| 1 | `c46b1c6d` | `admin_adjust_copilot_credits` crédite le vrai solde (migrations à décider, NON appliquées) |
| 2 | `ef892b6a` | **À VALIDER PAR ALBÉ** — test daté `mep-28-interactions` « tous éteints » : horloge figée |
| 3 | `130f11db` | Stationnement UC 12 (sociaux, visiteurs, 1 place / 60 m²) derrière `COPILOT_STATIONNEMENT_LLS` |
| 4 | `fb9b731d` | Proposition « Mimmoza dessine » : bien gardée dans le compte ; mention et présentation corrigées |

---

## Lot 1 — `admin_adjust_copilot_credits`

### Cause (lue en base par `pg_get_functiondef`, 15/12)

- `admin_adjust_copilot_credits(uuid, integer, text)` (LANGUAGE sql) = `_garde_admin_uniquement()` puis
  `admin_adjust_copilot_credits__origine`, qui fait `UPDATE copilot_credits_balance …` (ou `INSERT`).
- `copilot_credits_balance` : **0 ligne** en production. Le solde réel est `credit_accounts.current_credits`
  (13 comptes) ; les mouvements sont dans `credit_transactions`.
- Conséquence : l'écran **Admin › Copilot** (`src/spaces/admin/pages/AdminCopilotPage.tsx` →
  `src/spaces/admin/services/adminCopilot.ts`, seul appelant de la RPC, dans le site comme dans les fonctions) affichait
  un « nouveau solde » sans rien changer au vrai solde, et sans trace. Le 15/12, 492 jetons ont été remboursés à la main
  (`credit_transactions` type `mission_refund`, sans `solde_avant/après`).
- Depuis l'éditeur SQL, l'appel était impossible : rôle `postgres`, `auth.uid()` nul → `FORBIDDEN_ADMIN_ONLY`.
- Constat annexe : `admin_copilot_users()` et `admin_copilot_stats()` lisent aussi `copilot_credits_balance` → la liste
  de l'écran est **vide** et le « total disponible » vaut 0.

### AVANT (production)

```sql
CREATE OR REPLACE FUNCTION public.admin_adjust_copilot_credits(p_user_id uuid, p_delta integer, p_reason text DEFAULT 'admin_adjustment'::text)
 RETURNS json LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
        select public._garde_admin_uniquement();
        select * from public.admin_adjust_copilot_credits__origine($1, $2, $3);   -- UPDATE copilot_credits_balance …
      $function$
```

### APRÈS (`supabase/migrations_a_decider/20261215180000_menage2_admin_adjust_copilot_credits.sql`)

```sql
create or replace function public.admin_adjust_copilot_credits(p_user_id uuid, p_delta integer, p_reason text default 'admin_adjustment')
returns json language plpgsql security definer set search_path to 'public' as $function$
declare
  v_editeur_sql boolean := session_user in ('postgres', 'supabase_admin')
    and coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}') = '{}';
  …
begin
  if not v_editeur_sql then perform public._garde_admin_uniquement(); end if;
  -- delta non nul, |delta| <= 100 000 ; compte créé si crédit ; FOR UPDATE ; plancher 0 (comme avant et comme l'aperçu de l'écran)
  update public.credit_accounts set current_credits = v_apres, updated_at = now() where user_id = p_user_id;
  insert into public.credit_transactions (user_id, type, amount, feature_key, description, admin_id, motif, solde_avant, solde_apres)
  values (p_user_id, 'admin_adjustment', v_delta, 'admin', …, auth.uid(), v_motif, v_avant, v_apres);
  return json_build_object('new_balance', v_apres, 'old_balance', v_avant, 'delta', v_delta, 'transaction_id', v_tx);
end $function$;
revoke all … from public, anon; grant execute … to authenticated, service_role;
```

- **Compatibilité** : même signature, même type `json`, clé `new_balance` lue par `adminAdjustCopilotCredits` (front
  inchangé). Montant inscrit = mouvement RÉEL (retrait plafonné au solde). Retrait sur solde nul : rien d'écrit,
  `delta: 0`.
- **Éditeur SQL** : sûr — une requête de l'API arrive toujours avec `session_user = authenticator` et un
  `request.jwt.claims` posé par PostgREST ; `SECURITY DEFINER` ne change pas `session_user`. Seule une connexion directe
  avec le mot de passe `postgres` (déjà tout-puissante) emprunte cette porte. Les tâches `pg_cron` (rôle postgres)
  l'emprunteraient aussi : aucune ne l'appelle.
- `admin_adjust_copilot_credits__origine` reste en place (fermée à anon/authenticated) pour le rollback ;
  `copilot_credits_balance` n'est pas touchée.
- Choix du type : `admin_adjustment` (demandé) plutôt que `admin_grant`/`admin_retrait` de `_admin_mouvement_jetons`
  (la contrainte `credit_transactions_admin_motif` ne vise que ces trois types ; le motif est quand même renseigné).

Deuxième migration, **indépendante** : `20261215180100_menage2_admin_copilot_soldes_reels.sql` — `admin_copilot_users()`
part de `credit_accounts` (solde = `current_credits`, mêmes clés json), `admin_copilot_stats().total_credits_available`
= somme de `current_credits`. Garde admin inchangée.

### Tests

PostgreSQL 16 local (base jetable, schéma réduit reproduisant les définitions de production) :
éditeur SQL +492 → 100 → 592 et ligne `admin_adjustment` (solde_avant 100, solde_apres 592, admin_id nul) ;
non-admin authentifié → `FORBIDDEN_ADMIN_ONLY` ; authenticated sans JWT → refusé ; anon → `permission denied` ;
admin −1 000 sur 592 → 0, `amount -592`, `admin_id` = l'admin ; service_role +7, motif vide → `admin_adjustment` ;
delta 0 → `INVALID_AMOUNT` ; aucune écriture dans `copilot_credits_balance`. Fichier de vérification : tout `true`,
bloc 4 → `ESSAI_OK (annulé)`. Rollback : retour à l'ancienne définition (l'éditeur SQL est de nouveau refusé).
Seconde migration : liste et total lus depuis `credit_accounts` ; vérification `true` ; rollback OK.

### À appliquer (éditeur SQL Supabase, dans cet ordre)

1. `supabase/migrations_a_decider/20261215180000_menage2_admin_adjust_copilot_credits.sql`
2. `supabase/migrations_a_decider/20261215180000_menage2_admin_adjust_copilot_credits.verification.sql` (bloc 4 seul à la fin : doit lever `ESSAI_OK`)
3. `supabase/migrations_a_decider/20261215180100_menage2_admin_copilot_soldes_reels.sql`
4. `supabase/migrations_a_decider/20261215180100_menage2_admin_copilot_soldes_reels.verification.sql`

Rollback : les fichiers `…_rollback.sql` correspondants. Exemple d'usage depuis l'éditeur :
`select public.admin_adjust_copilot_credits('<uuid>', 492, 'Remboursement mission 330b348d');`

---

## Lot 2 — test daté `mep-28-interactions` « tous éteints » (À VALIDER PAR ALBÉ)

### Cause

`market-study-promoteur-v1/index.ts` (~l. 592) borne ses ventes « récentes » avec `new Date()` − 1 an. L'empreinte
`market_study_promoteur_ascain` a été calculée le 14/12/2026 (fixture `eteint-mep27.json`, commit du 14/12 23:24 UTC) ;
le 15/12, une vente de l'extrait DVF d'Ascain change de période → sortie différente → test rouge.

### AVANT

```ts
    const actuelles = empreintes(await sortiesEteintes());
```

### APRÈS

```ts
// MENAGE-2 : horloge figée le temps d'un appel (`new Date()` sans argument et `Date.now()`), restaurée ensuite.
const HORLOGE_EMPREINTES = Date.UTC(2026, 11, 14, 10, 0, 0);
async function avecHorlogeFigee<T>(instant: number, f: () => Promise<T>): Promise<T> { … globalThis.Date = DateFigee; try { return await f(); } finally { globalThis.Date = DateOrigine; } }
…
    const actuelles = empreintes(await avecHorlogeFigee(HORLOGE_EMPREINTES, () => sortiesEteintes()));
```

Même instant que le `T0` du fichier (14/12/2026 10:00 UTC). Seul le test change ; ni la fonction ni la fixture.
Résultat : 5 verts / 0 rouge / 1 todo (avant : 1 rouge). Tests des fonctions : **16 rouges (les Deno/PGlite connus)**
au lieu de 17.

---

## Lot 3 — stationnement UC 12 (`COPILOT_STATIONNEMENT_LLS`, éteint par défaut)

### Cause

Ascain UC 12 : « une place pour 60 m² de plancher, avec un minimum de 2 places par logement ; excepté pour les logements
locatifs financés avec un prêt aidé par l'Etat pour lesquels 1 place/logt minimum est nécessaire ; et une place
supplémentaire par tranche de 3 logements destinée au stationnement visiteur dans le cadre de toute opération
d'aménagement de plus de 3 logements ». `_shared/urbanisme/regles.ts` ne lisait que `stationnement_par_logement = 2` ;
`variantes-sources.ts` n'en tirait que `places_par_logement` → variantes : 2 places pour TOUS les logements (sociaux
compris), aucun visiteur, règle des 60 m² ignorée. `calculerCapacite` savait déjà compter sociaux et visiteurs, mais
ne recevait ces valeurs que du modèle (vérifiées), jamais du règlement lu.

M06 ne calcule pas de stationnement (il porte l'enveloppe et le programme retenu) : le calcul est celui des variantes
(`comparer_trois_programmes` → `calculerTroisProgrammes` → `calculerCapacite`) ; le programme retenu passé à M06 en hérite.

### Chaîne (allumé)

`plu-reglement-v1` lit l'interrupteur (`stationnementLlsActif(lireEnv)`, secret individuel ou liste
`COPILOT_INTERRUPTEURS`) → `construireSynthese({ urbaStationnementLls })` → `extraireRegles({ lectureStationnementLls })`
ajoute `complements_stationnement` à la règle `stationnement_par_logement` (sociaux 1, visiteurs 1 pour 3 au-delà de 3,
1 place / 60 m², citations) → `copilot-chat` pose `stationnement_lls: true` dans les sources du tour →
`variantes-sources.ts` applique ces compléments LUS (tracés `lue_reglement`, valeur du modèle différente écartée) →
`capacite.ts` : seuil des visiteurs, et pour les logements libres le plus exigeant entre « 2 par logement » et
« SDP de leur part ÷ 60 » ([H] même surface moyenne par logement), sociaux au minimum lu.

### AVANT / APRÈS (extraits)

`capacite.ts`

```ts
// AVANT
      const vis = nVis && nVis > 0 ? Math.ceil(n / nVis - 1e-9) : 0;
      places = Math.ceil((n - sociaux) * ppl + sociaux * pls - 1e-9) + vis;
// APRÈS
      const seuilVis = nombre(st.visiteurs_au_dela_de_logements);
      const sousSeuilVis = seuilVis !== null && n <= seuilVis;
      const vis = nVis && nVis > 0 && !sousSeuilVis ? Math.ceil(n / nVis - 1e-9) : 0;
      const m2Place = nombre(st.une_place_pour_m2_sdp); const sdpProg = nombre(p.sdp_m2);
      const parSdp = m2Place … ? Math.ceil(sdpProg * libres / n / m2Place - 1e-9) : null;
      if (parSdp !== null && parSdp > parMin) { places = parSdp + Math.ceil(sociaux * pls - 1e-9) + vis; … }
      else { places = Math.ceil((n - sociaux) * ppl + sociaux * pls - 1e-9) + vis; … }   // = calcul d'avant si clés absentes
```

`variantes-sources.ts`

```ts
// AVANT : soc / vis seulement depuis le modèle (secondaire(...))
// APRÈS
  const cSt = s.stationnement_lls === true && rSt && stationnement ? obj(rSt.complements_stationnement) : null;
  … soc = socLu !== null ? lu('stationnement.places_par_logement_social', socLu, …) : <contrôle d'avant> ;
  … stationnement = { …, visiteurs_au_dela_de_logements, une_place_pour_m2_sdp }   // seulement si lus
```

Ascain AP0350 (60 % LLS) — places par variante : éteint 14 / 22 / 34 → allumé **12 / 19 / 29**
(ex. « 4 logement(s) libre(s) × 2 + 7 social(aux) × 1 + 4 visiteur(s) (1 pour 3 au-delà de 3 logements) = 19 places »).

### Éteint = identique à l'octet

Prouvé par `supabase/functions/copilot-chat/agent/menage-2-stationnement.test.ts` (7 tests) : extraction éteinte =
JSON identique ; synthèse sans l'option = identique, avec = seule la clé `complements_stationnement` en plus ;
variantes : synthèse portant les compléments mais interrupteur éteint = JSON identique à la sortie d'avant ;
`sourcesDeLEntree` ne reprend `stationnement_lls` que s'il vaut `true`. Les empreintes MEP 27/28 « tous éteints »
restent vertes.

### Allumage (après déploiement de copilot-chat ET plu-reglement-v1)

Ajouter `COPILOT_STATIONNEMENT_LLS` à la liste `COPILOT_INTERRUPTEURS` (ou secret individuel
`COPILOT_STATIONNEMENT_LLS=actif`). Les synthèses déjà en cache/conversation n'ont pas les compléments : effet à la
prochaine lecture du règlement.

---

## Lot 4 — proposition maquette « enregistré dans votre compte »

### Constat (code + `SELECT` en production)

Le libellé **n'est pas trompeur** : la proposition est d'abord gardée sur l'appareil (`planLocal`, 5 dernières), puis,
à l'ouverture de `/maquette-3d/<id>`, `VisiteMaquette3D` → `useSauvegardeMaquette({ cle: 'plan:<id>', garderMaquette: true })`
écrit la maquette entière + meubles + finitions + extérieur dans **`public.maquettes_3d`** (table présente en
production, RLS « propriétaire » sur SELECT/INSERT/UPDATE/DELETE). Ligne constatée : `plan:pmxp1n3gr1v1`,
« Proposition Mimmoza — Ascain, parcelles 64065000AI0001 + 64065000AI0002 », maquette 26 Ko, 362 meubles,
créée le 15/12 18:37 UTC. Sur un autre appareil, le lien `/maquette-3d/<id>` la recharge depuis le compte
(`chargerMaquetteServeur`). Aucune migration nécessaire.

Limites restantes (non corrigées, décision) : il n'existe pas de liste « Mes maquettes » — on rouvre une maquette du
compte seulement par son lien ; visiteur non connecté : tout reste local (le libellé ne s'affiche alors pas).

### Défauts trouvés et corrigés

1. La mention « Proposition indicative Mimmoza — ni plan d'architecte ni étude de capacité… » était **perdue à chaque
   réouverture** (appareil et compte) : la maquette de l'application porte `avertissementsSource`, `lireMaquette` ne
   lisait que `avertissements` (format du Studio). La ligne du 15/12 en base n'a donc plus la mention.
2. Rouverte depuis le compte, la proposition s'affichait « Votre plan en 3D » (drapeau `proposition` absent).

```ts
// modele.ts — AVANT
      ...(Array.isArray(brut["avertissements"]) && … ? { avertissementsSource: … } : {}),
// APRÈS : « avertissements » (Studio) d'abord, sinon « avertissementsSource » (maquette de l'application relue) ; idem nordSource.

// MaquettePlanPage.tsx — AVANT
        if (ms) setEtat({ type: "pret", id: planId, maquette: ms, constats: [] });
// APRÈS
        if (ms) { const rp = relirePropositionMimmoza(ms); setEtat({ type: "pret", id: planId, maquette: rp.maquette, constats: [], ...(rp.proposition ? { proposition: true } : {}) }); }
```

`relirePropositionMimmoza` (planPropose.ts) reconnaît une proposition par la mention, le fichier de proposition ou le
titre « Proposition Mimmoza — … » (lignes gardées avant ce correctif) et remet la mention. Test :
`src/lib/maquette3d/menage2Proposition.test.ts` (4 tests). Commentaires périmés corrigés (`sauvegardeServeur.ts` disait
la migration « à appliquer » ; `maquetteProposee.ts` dit maintenant où la proposition est gardée).

---

## Vérifications (comparées à 3d29bf62)

| Vérification | 3d29bf62 | menage-2 |
|---|---|---|
| `npx tsc -b` | OK | OK |
| `tsc … tsconfig.index.json --noEmit` | OK | OK |
| vite build (`NODE_OPTIONS=--max-old-space-size=6144`) | OK | OK (1 min 58) |
| `npm test` (tests / verts / rouges) | 2 535 / 2 519 / 0 | **2 539 / 2 523 / 0** (+4 lot 4) |
| tests des fonctions (verts / rouges) | 3 080 / 17 | **3 088 / 16** (+7 lot 3, +1 lot 2 ; 16 = Deno/PGlite connus) |
| taille copilot-chat (`preparer-deploiement`) | — | 3 796 023 octets (plafond 4 000 000) |
| fonctions touchées (`fermeture2`) | — | `copilot-chat`, `plu-reglement-v1` (verify_jwt = false pour les deux, inchangé) |

## Mise en ligne (PowerShell, après validation)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-chatfia
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy plu-reglement-v1 --project-ref fwvrqngbafqdaekbdfnm --no-verify-jwt --yes }
```

Site (lot 4) : déploiement habituel du front. Migrations du lot 1 : éditeur SQL (liste plus haut).

## Décisions pour Albé

1. Lot 2 : valider le test à horloge figée (commit « À VALIDER PAR ALBÉ »). Alternative : passer une horloge injectable à
   `market-study-promoteur-v1` (touche la fonction, redéploiement).
2. Lot 1 : appliquer les deux migrations ; garder ou non l'appel depuis l'éditeur SQL ; type `admin_adjustment`
   (au lieu de `admin_grant` / `admin_retrait`) ; plancher à 0 conservé.
3. Lot 3 : allumer `COPILOT_STATIONNEMENT_LLS` après essai ; « par tranche de 3 logements » compté à l'entier
   SUPÉRIEUR (prudent, comme avant) ; règle des 60 m² sur la part de SDP des logements libres ([H]).
4. Lot 4 : faut-il une liste « Mes maquettes » (lecture de `maquettes_3d` par l'utilisateur, RLS déjà en place) ?
