# IMAGES-1 — Commander une image de commercialisation (devis en jetons, réservation, file de rendu, règlement au réel)

Date : 03/12/2026. Branche du site : `images-1` (partie de `mpp-integration-5`). Aucune modification du Studio
(aucune branche `images-1` côté Studio : rien n'y était nécessaire pour ce lot).

Contraintes tenues : aucune dépense, aucun compte créé, aucun appel réel à RunPod, BFL, Anthropic ou Supabase ;
pas de push, pas de déploiement ; migration ÉCRITE, NON APPLIQUÉE (avec retour arrière) ; aucun secret ; aucun paquet
installé dans un dépôt ; `supabase/functions/copilot-chat/` non modifié ; aucun test existant modifié.

---

## 1. État des lieux (lu dans le code le 03/12/2026)

Les documents du Projet claude.ai (`FEUILLE-DE-ROUTE-visuels-pro.md`, `VISUELS-PRO-phase0-etat-reel-2026-12-02.md`,
`DEFAUTS-UX-parcours-images-2026-12-02.md`, `diagnostic-visuels-3d-2026-11-18.md`) n'étaient PAS lisibles depuis cette
session (pas d'accès aux documents du Projet). L'état ci-dessous vient du code seul.

**Ce qui existe**

| Élément | Où | État |
|---|---|---|
| File de rendu `studio_jobs` (film, visite, image) | migrations `20261026_studio_jobs`, `20261102120000_studio_jobs_image`, `20261119120000_studio_image_livraison` | en service ; worker du PC d'Albé (Unreal) ; plafond 2 travaux actifs |
| Devis + confirmation de rendu dans le chat (`studio_lancer_rendu`) | `copilot-chat/agent/studio.ts` | jeton HMAC, accord exigé ; **« Aucun jeton débité pour ce rendu : les rendus ne sont pas facturés aujourd'hui »** (l. 2918) |
| Livraison commerciale (mention incrustée, formats, ZIP) | worker `livraison/`, Studio `src/core/delivery/commercial/` | en service ; mention par défaut « Illustration non contractuelle à caractère d'ambiance » |
| Colonnes M6 `reservation_id`, `cout_estime_jetons`, `cout_reel_jetons` sur `studio_jobs` | `20261201100300_projet_m6_jobs.sql` | écrites ; l'en-tête dit « débit des rendus » hors périmètre (T1.6) |
| Réservation / règlement / remboursement des jetons | `copilot_reserve_credits`, `copilot_settle_credits` (borné au solde), `copilot_refund_credits` ; modèle `agent_mission_reserver` / `agent_mission_regler` | en service (chat, missions) |
| Grille MC-0 | `_shared/billing/catalogue.ts` | M14 « Perspective photoréaliste » 149 € HT la vue, 590 € les 5 (statut « bientôt ») |
| Retouche IA | `rendu-travaux-v1` (gpt-image-1, masque), `facade-ai-render` | OpenAI, débit après livraison ; **aucun code BFL** |
| RunPod | Studio : `server/renderProviders/runpod.mjs` (runner local, inactif), `cloud-render-worker/` (Blender, « construit et testé, pas déployé ») | aucun lien avec la file `studio_jobs` ni avec les jetons |

**Ce qui manque (avant ce lot)** : aucun rendu n'est payé ; pas de devis en jetons pour une image ; pas de réservation
ni de remboursement en cas d'échec ; pas d'interface d'exécutant (PC d'Albé / GPU loué) ; pas de règlement au nombre
de vues réellement livrées ; pas de légende « non contractuel » imposée à la livraison commandée.

## 2. Lot choisi : (1) le parcours de commande de bout en bout, côté serveur et site

Raison : c'est le maillon manquant entre la machine de rendu (qui marche) et la vente (qui n'existe pas). Les défauts
UX (lot 2) n'ont pas pu être lus (document du Projet inaccessible) ; la retouche BFL (lot 3) suppose ce parcours.

## 3. Architecture

```
Navigateur / chat                  Fonction commande-image-v1 (JWT utilisateur vérifié)             Base (Supabase)
─────────────────                  ──────────────────────────────────────────────────              ───────────────
devis {source, vues, ambiance} ──► etablirDevis : vues/ambiance validées, aperçu TERMINÉ du compte
                                   relu (RLS), prix = catalogue M14 → jetons, jeton signé HMAC 24 h
                              ◄──  devis (rien réservé)
confirmer {jeton_devis}       ──► confirmerCommande : signature, compte, grille, prix RECALCULÉ,
                                   expiration ; exécutant disponible ?
                                   rendu_commande_reserver (service_role) ─────────────────────────► copilot_reserve_credits
                                                                                                      + ligne rendu_commandes
                                                                                                      (1 transaction, idempotente)
                                   ExecuteurRendu.soumettre ──┬─ ExecuteurPcAlbe → insert studio_jobs (JWT utilisateur)
                                                              │        └─► worker du PC d'Albé (Unreal), inchangé
                                                              └─ ExecuteurRunPod (inactif sans clé) → /run, /status, /cancel
                                   échec de soumission → travail arrêté + rendu_commande_regler(0) ─► copilot_refund_credits
suivre {commande_id}          ──► suivreCommande : état réel de l'exécutant ; en file / en cours → rien
                                   fin → calculerReglement (vues livrées, paliers, ≤ réserve)
                                   rendu_commande_regler ──────────────────────────────────────────► settle (différence rendue)
                                                                                                      ou refund (rien livré)
                              ◄──  livraison : texte markdown, images (URL signées 7 j), légende
                                   « Rendu du projet — non contractuel », nature (synthèse / photomontage)
annuler {commande_id}         ──► avant soumission → remboursé ; après → arrêt demandé, réglé au suivi
```

Fichiers (tous nouveaux sauf `supabase/config.toml`) :

| Fichier | Rôle |
|---|---|
| `supabase/functions/_shared/rendu/commandeImage.ts` | règles PURES : prix (catalogue M14), hypothèses de coût, devis signé, options du travail, règlement, message de livraison |
| `supabase/functions/_shared/rendu/executeurs.ts` | interface `ExecuteurRendu` ; `ExecuteurPcAlbe` (file `studio_jobs`) ; `ExecuteurRunPod` (prêt, inactif sans clé) ; `choisirExecuteur` |
| `supabase/functions/_shared/rendu/commande.ts` | parcours : `etablirDevis`, `confirmerCommande`, `suivreCommande`, `annulerCommande` (ports injectés) |
| `supabase/functions/_shared/rendu/depotSupabase.ts` | ports Supabase (client utilisateur pour la RLS ; service_role seulement pour les 3 RPC) |
| `supabase/functions/commande-image-v1/handler.ts`, `index.ts` | routage HTTP ; lecture des secrets (noms seulement) |
| `supabase/migrations/20261203120000_images1_rendu_commandes.sql` (+ `_rollback.sql`) | table `rendu_commandes`, RPC `rendu_commande_reserver` / `_soumise` / `_regler` — NON APPLIQUÉE |
| `src/lib/studio/commandeImageLogique.ts`, `commandeImage.ts` | client du site (transport injecté ; liaison Supabase) |
| tests : `_shared/rendu/tests/commande.test.ts`, `commande-image-v1/tests/handler.test.ts`, `src/lib/studio/commandeImageLogique.test.ts`, `supabase/tests/rendu_commandes.test.sql` + `rendu_commandes_lancer.sh` | voir § 6 |

Règles tenues :
- **Devis AVANT** : rien n'est réservé au devis ; le prix ne vient jamais du client (recalculé à la confirmation ; un
  devis signé avec un autre prix est refusé).
- **« Photoréaliste ou rien »** : la commande reprend la FICHE (maquette 3D) d'une image « aperçu » TERMINÉE du compte ;
  aucune image n'est jamais produite autrement que par la machine de rendu. Chaque image porte la légende incrustée
  « Rendu du projet — non contractuel » (option `livraison.mention`, ≤ 120 caractères, acceptée par la base et le
  worker) et la livraison dit « Image de synthèse… ce n'est pas une photographie » ; un photomontage (fond photo) est
  dit comme tel.
- **Règlement au coût réel** : seules les vues livrées sont débitées (paliers M14), jamais plus que la réserve ; rien
  de livré (échec, annulation, terminé sans image) → remboursement intégral ; règlement idempotent.
- **Sécurité** : chemins d'images acceptés seulement sous `<user_id>/` (jamais d'URL signée sur le fichier d'autrui) ;
  la clé RunPod ne voyage que dans l'en-tête `Authorization` ; RPC fermées aux clients (vérifié en SQL).

## 4. Coûts estimés par image (hypothèses, jamais facturées au client)

Sources lues le 03/12/2026 : runpod.io/serverless/gpu-pricing (4090 PRO 24 Go : 1,34 $/h ; L40S 48 Go : 1,89 $/h ;
facturation à la seconde du démarrage du worker à son arrêt, docs.runpod.io/serverless/pricing) ; bfl.ai/pricing
(FLUX.1 Fill [pro] : 0,05 $ l'image). Taux 0,95 €/$ (celui du chat). Durées = HYPOTHÈSES à mesurer (l'aperçu 1600 px
prend ≈ 7 min par vue sur le PC d'Albé d'après la migration du 02/11 ; 4K estimée à 30 min).

| Commande | Prix client (catalogue) | RunPod 4090 PRO (3 min démarrage + 30 min/vue) | PC d'Albé (électricité, ordre de grandeur) | Retouche BFL au pire cas (3 essais/vue) |
|---|---|---|---|---|
| 1 vue 4K | 1 490 jetons = 149 € HT | ≈ 0,70 € | ≈ 0,15 € | ≈ 0,14 € |
| 3 vues | 4 470 jetons = 447 € HT | ≈ 2,07 € | ≈ 0,45 € | ≈ 0,43 € |
| 5 vues | 5 900 jetons = 590 € HT | ≈ 3,25 € | ≈ 0,75 € | ≈ 0,71 € |

Calcul : `coutEstimeEur()` dans `commandeImage.ts` (stocké en `rendu_commandes.cout_estime_eur`) ; le coût réel RunPod
est estimé depuis `executionTime` de `/status` (stocké en `cout_reel_eur`, à rapprocher de la facture RunPod : le
démarrage à froid n'y est pas compté).

## 5. Blocs AVANT → APRÈS

`supabase/config.toml` (seul fichier existant modifié) :

AVANT
```toml
[functions.cadastre-parcelles-bbox-v1]
...
[functions.contexte-commune-v1]
```
APRÈS
```toml
[functions.cadastre-parcelles-bbox-v1]
...
[functions.commande-image-v1]
# IMAGES-1 : commande d'images de commercialisation (devis, réservation de jetons, règlement). JWT de l'utilisateur exigé
# (et revérifié par auth.getUser()).
verify_jwt = true

[functions.contexte-commune-v1]
```

Nouveaux fichiers (AVANT : absents). Extraits qui font foi :

```ts
// _shared/rendu/executeurs.ts
export interface ExecuteurRendu {
  readonly nom: NomExecuteur;                  // 'pc_albe' | 'runpod'
  disponibilite(): Disponibilite;              // RunPod sans RUNPOD_API_KEY / RUNPOD_ENDPOINT_ID → { ok: false }
  soumettre(t: TravailRendu): Promise<{ ref: string }>;
  etat(ref: string, userId: string): Promise<EtatExecution>;
  annuler(ref: string, userId: string): Promise<void>;
}
```
```ts
// _shared/rendu/commandeImage.ts
export const LEGENDE_RENDU = 'Rendu du projet — non contractuel';
export const jetonsPourVues = (n: number): number => jetonsDepuisEur(prixVuesHT(n));   // M14, paliers
export function calculerReglement(p) // livree avec k vues → min(réserve, prix de k vues) ; sinon 0
```
```sql
-- 20261203120000_images1_rendu_commandes.sql
rendu_commande_reserver(...)  -- copilot_reserve_credits + insert, 1 transaction, idempotente, plafond 2, verrou par compte
rendu_commande_soumise(id, ref)
rendu_commande_regler(id, statut, jetons, resultat, erreur, cout_reel_eur)  -- settle ou refund, idempotente
```

## 6. Tests exécutés (03/12/2026, VM Linux et conteneur de travail)

| Commande | Résultat |
|---|---|
| `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/commande.test.ts` | **12/12** |
| `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/commande-image-v1/tests/handler.test.ts` | **2/2** |
| `ESBUILD_MODULE=$HOME/work/vc/node_modules/esbuild/lib/main.js node --import ./scripts/crochets-tests.mjs --test src/lib/studio/commandeImageLogique.test.ts` | **2/2** |
| `bash supabase/tests/rendu_commandes_lancer.sh` (PostgreSQL 16 jetable, bouchon MC-0b des fonctions de facturation de production) | migration ×2 OK ; scénarios « IMAGES1 SQL : OK » ; retour arrière REFUSÉ tant qu'une commande n'est pas réglée ; retour arrière ×2 OK |
| Non-régression : `_shared/billing/mission.test.ts`, `tarifsFonctionnalites.test.ts`, `catalogue-table.test.ts`, `_shared/auth/appelant.test.ts` | 21/21, 4/4, 10/10, 7/7 |
| tsc (configuration hors dépôt, options de `__outils__/tsc/tsconfig.index.json`, types `node`) sur `commande-image-v1/index.ts` + les deux tests serveur | **0 erreur** |
| tsc front (`tsconfig.app.json`, types `vite/client` retirés pour le contrôle) sur `commandeImage.ts` + test | 0 erreur dans les fichiers du lot ; 2 erreurs dues seulement au contrôle (`import.meta.env` de `supabaseClient.ts`) |

Couvert : prix et paliers ; devis signé (autre compte, autre secret, falsifié, expiré, prix falsifié) ; vues « bientôt »
et ambiance de nuit refusées ; source d'autrui ou non terminée refusée ; parcours PC d'Albé complet (fiche reprise,
qualité finale, légende, 2 vues sur 3 livrées → 2 980 jetons, 1 490 rendus, idempotence, double confirmation) ;
échec → remboursé ; photomontage dit ; solde insuffisant ; plafond ; file pleine → remboursé ; travail parti mais
commande non marquée → travail annulé et remboursé ; annulation ; commande orpheline remboursée après 10 min ;
RunPod sans clé → aucun appel et repli dit ; RunPod SIMULÉ (`fetch` factice : /run, /status, /cancel ; clé jamais dans
le corps ; chemin hors du dossier du client ignoré ; coût réel 0,6365 € pour 1 800 s) ; droits SQL (client : lecture
de ses commandes seulement, aucune écriture, aucune RPC).

## 7. Le jour du lancement : activer (PowerShell, depuis `C:\Users\maigr\Dev\mimmoza-front-v2`)

**a. Base** — appliquer la migration (préproduction d'abord) dans l'éditeur SQL de Supabase :
```powershell
Get-Content -Raw supabase\migrations\20261203120000_images1_rendu_commandes.sql | Set-Clipboard
```
(coller dans l'éditeur SQL, Run). Retour arrière : même commande avec `..._rollback.sql`.

**b. Secret de signature des devis** (obligatoire ; sans lui la fonction répond « pas encore ouverte ») :
```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
npx supabase secrets set RENDU_DEVIS_SECRET=([Convert]::ToBase64String($b)) --project-ref fwvrqngbafqdaekbdfnm
```

**c. Déployer la fonction** :
```powershell
npx supabase functions deploy commande-image-v1 --project-ref fwvrqngbafqdaekbdfnm
```
Sans autre secret, les commandes partent sur le PC d'Albé (worker actuel). Aucune dépense.

**d. RunPod (dépense)** — seulement quand l'endpoint existe (voir § 8) : compte RunPod, crédit prépayé (montant à
choisir ; la limite par défaut est 80 $/h selon la documentation RunPod), endpoint serverless, puis :
```powershell
npx supabase secrets set RUNPOD_API_KEY=<clé> RUNPOD_ENDPOINT_ID=<id> RENDU_EXECUTEUR=runpod --project-ref fwvrqngbafqdaekbdfnm
# facultatif : prix réel du GPU choisi, en $/s (défaut 1,34 $/h ÷ 3600)
npx supabase secrets set RUNPOD_USD_PAR_SECONDE=0.000372 --project-ref fwvrqngbafqdaekbdfnm
```
Retour au PC d'Albé : `npx supabase secrets unset RENDU_EXECUTEUR --project-ref fwvrqngbafqdaekbdfnm`.

**e. BFL (dépense)** — la clé `BFL_API_KEY` est sur le PC d'Albé ; NON utilisée par ce lot (retouche = lot 3). Le jour
venu : `npx supabase secrets set BFL_API_KEY=<clé> --project-ref fwvrqngbafqdaekbdfnm` (ou côté worker si la retouche
y est faite). Coût : 0,05 $ par appel FLUX.1 Fill [pro].

**f. Ouvrir l'offre** : passer M14 de « bientôt » à « disponible » dans `_shared/billing/catalogue.ts` (nouvelle
`VERSION_GRILLE` + migration du catalogue, procédure MC-0) — décision d'Albé.

## 8. Ce qui reste

1. **Endpoint RunPod** : le Studio a un worker Blender (`cloud-render-worker/`, « construit et testé, pas déployé »)
   mais son contrat d'entrée (`mode: scene|script`, image en base64) n'est pas celui d'`ExecuteurRunPod`
   (`{ commande_id, source_travail_id, user_id, options }` → images déposées dans `studio-rendus/<user>/<commande>/`).
   Il faut un gestionnaire d'adaptation (lecture de la fiche avec SES secrets, compilation ArchViz, rendu par vue,
   dépôt, sortie `{ images: [{ vue, chemin }], vues_non_produites }`). Unreal sur GPU loué (livrables vendus) : à
   étudier (image Linux/Windows, licences) ; Blender sur RunPod reste « aperçus / secours ».
2. **Branchement dans le chat** (`copilot-chat/` non modifié, autre agent) — point d'extension :
   - devis : dans `studio.ts`, pour une image en qualité finale « de commercialisation », appeler
     `etablirDevis(userId, { sourceTravailId, vues, ambiance, conversationId }, deps)` de `_shared/rendu/commande.ts`
     (ou la fonction `commande-image-v1`, action `devis`) au lieu de la ligne « Aucun jeton débité » ;
   - confirmation : `confirmerCommande(userId, jeton_devis, deps)` ; suivi (`studio_etat_rendu`) :
     `suivreCommande` → afficher `livraison.texte` (markdown, images légendées) dans la conversation ;
   - `deps` : `portCommandesSupabase(clientUtilisateur, clientAdmin)` + exécutants comme dans `commande-image-v1/index.ts`.
3. **Balayage des commandes orphelines** (réservées, jamais soumises, que personne ne suit) : aujourd'hui remboursées
   au premier suivi après 10 min ; une tâche planifiée (cron) les rembourserait sans suivi.
4. **Interface** : carte de devis / suivi sur `src/lib/studio/commandeImage.ts` (client prêt, aucun composant).
5. **Défauts UX** (`DEFAUTS-UX-parcours-images-2026-12-02.md`, non lu ici) et **retouche BFL encadrée** (masque qui
   protège la géométrie, contrôle des contours avant/après) : lots suivants.
6. Mesurer les vraies durées 4K (PC et GPU loué) pour remplacer les hypothèses du § 4.

---

## Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS PropTech, site React/Vite + Supabase Edge Functions Deno). Lot IMAGES-1 du 03/12/2026,
branche `images-1` du dépôt mimmoza-front-v2 (partie de `mpp-integration-5`). Rien n'est déployé ni appliqué.

BUT : vendre des images de commercialisation en jetons. Parcours : devis (rien réservé) → confirmation (réservation
des jetons + commande, une transaction) → rendu par un exécutant → règlement au coût réel (vues livrées seulement,
borné à la réserve ; rien livré = remboursé) → livraison légendée « Rendu du projet — non contractuel ».

FICHIERS NOUVEAUX :
- supabase/functions/_shared/rendu/commandeImage.ts : prix = catalogue MC-0 module M14 (1 vue 1490 jetons, 5 vues
  5900), devis signé HMAC (secret RENDU_DEVIS_SECRET, 24 h, prix recalculé), options du travail (fiche de l'aperçu
  reprise, qualite 'finale', livraison.mention = légende), calculerReglement, messageLivraison.
- supabase/functions/_shared/rendu/executeurs.ts : interface ExecuteurRendu ; ExecuteurPcAlbe (insert studio_jobs
  type 'image' avec le JWT utilisateur → worker Unreal du PC d'Albé, inchangé) ; ExecuteurRunPod (inactif sans
  RUNPOD_API_KEY + RUNPOD_ENDPOINT_ID ; /run, /status, /cancel ; images acceptées seulement sous <user_id>/) ;
  choisirExecuteur (RENDU_EXECUTEUR=runpod, sinon PC).
- supabase/functions/_shared/rendu/commande.ts : etablirDevis, confirmerCommande, suivreCommande, annulerCommande.
- supabase/functions/_shared/rendu/depotSupabase.ts : client utilisateur (RLS) + service_role pour 3 RPC seulement.
- supabase/functions/commande-image-v1/{index.ts,handler.ts} : POST {action: devis|confirmer|suivre|annuler}.
- supabase/migrations/20261203120000_images1_rendu_commandes.sql (+ _rollback.sql) : table rendu_commandes (RLS
  lecture propriétaire, aucune écriture client), RPC rendu_commande_reserver / _soumise / _regler (service_role),
  appuyées sur copilot_reserve_credits / copilot_settle_credits / copilot_refund_credits. NON APPLIQUÉE.
- src/lib/studio/commandeImageLogique.ts + commandeImage.ts : client du site.
- tests : supabase/functions/_shared/rendu/tests/commande.test.ts (12), commande-image-v1/tests/handler.test.ts (2),
  src/lib/studio/commandeImageLogique.test.ts (2), supabase/tests/rendu_commandes.test.sql + rendu_commandes_lancer.sh.
FICHIER MODIFIÉ : supabase/config.toml ([functions.commande-image-v1] verify_jwt = true).
NON MODIFIÉ : supabase/functions/copilot-chat/ (le chat dit encore « rendus non facturés » ; branchement décrit au
journal docs/mon-petit-promoteur/IMAGES-1-journal.md § 8.2).

LANCER LES TESTS (racine du dépôt) :
  node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/commande.test.ts
  node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/commande-image-v1/tests/handler.test.ts
  node --import ./scripts/crochets-tests.mjs --test src/lib/studio/commandeImageLogique.test.ts
  bash supabase/tests/rendu_commandes_lancer.sh   (PostgreSQL local jetable)

ACTIVER (PowerShell) : appliquer la migration (éditeur SQL) ; npx supabase secrets set RENDU_DEVIS_SECRET=<32 octets
aléatoires en base64> ; npx supabase functions deploy commande-image-v1 --project-ref fwvrqngbafqdaekbdfnm. RunPod
seulement après création de l'endpoint (RUNPOD_API_KEY, RUNPOD_ENDPOINT_ID, RENDU_EXECUTEUR=runpod).

RESTE : endpoint RunPod au contrat d'ExecuteurRunPod (adapter cloud-render-worker du Studio) ; branchement chat ;
cron des commandes orphelines ; interface ; défauts UX ; retouche BFL encadrée ; mesures réelles des durées 4K.
```
