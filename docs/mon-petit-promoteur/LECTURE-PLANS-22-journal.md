# LECTURE-PLANS-22 — mise en production de la lecture côté site (écart n° 10 de AUDIT-LECTURE-2)

Branche `lecture-plans-22`, créée depuis `mpp-integration-17` (ab40fb50). Rien n'est poussé ni déployé.
Périmètre touché : `supabase/functions/import-plans-v1/**` (hors paquet `importPlans.mjs`, non régénéré), envoi d'un plan joint côté site (`pieces-jointes/piecesJointesLogique.ts`, `pieces-jointes/televersement.ts`, `plans-navigateur/lecturePlanPiece.ts`) et deux fichiers de tests NOUVEAUX. Rien dans `copilot-chat/**`, `_shared/finance/**`, les migrations, `package*.json`, ni dans la relecture (LP-16).

## 1. Décision d'Albé (09/12, 10 h 30)

« On fait ce qui coûte le moins. » Le DWG ne sera pas lu (pas de LibreDWG). Le message affiché pour un DWG demande un export DXF ou PDF vectoriel depuis le logiciel de l'architecte, et ne conseille jamais l'IFC. C'est appliqué ici (§ 4).

## 2. Limite des 4 pages : cause mesurée

La limite qui casse est le **temps CPU** de l'edge. Les limites Supabase sont 2 s de CPU par requête (attente réseau exclue), 256 Mo de mémoire et 150 s de temps réel en offre gratuite. Ce n'est **pas la taille du corps** de l'appel : il ne porte que des chemins, et le fichier est téléchargé par la fonction.

Mesures faites le 09/12 sur la VM chargée (charge entre 4,3 et 5), avec Node 22, le paquet versionné et pdf.js 6.2.108 :

| Fichier (FICTIF, généré par Mimmoza) | Pages lues | CPU | Temps réel | Mémoire du processus |
|---|---|---|---|---|
| dossier résidence (`c2-plans-archi-3`, 17 p., 694 Ko de dessin) | 1 page, de chacune des 17 | 0,17 à 0,51 s | 0,06 à 0,27 s | 106 à 163 Mo |
| idem | p. 13, 14, 15 (plans RDC, R+1, R+2) | 2,05 s | 1,04 s | 156 Mo |
| idem | p. 2, 3, 4 | 2,37 s | 0,99 s | 161 Mo |
| idem | p. 14, 16, 17, 6 (les plus lourdes) | 2,36 s | 1,35 s | 155 Mo |
| maison hexagonale (`c2-plans-archi-4`, 13 p., 414 Ko) | p. 1 à 4 | 1,61 s | 1,03 s | 148 Mo |
| idem | les 13 pages | 3,09 s | 2,07 s | 159 Mo |
| relevé des titres seul (texte, aucune analyse) | 13 p. / 17 p. | 0,60 s / 0,80 s | 0,54 s / 0,65 s | — |

Le CPU de Node compte aussi le ramasse-miettes en tâche de fond, donc ces chiffres sont pessimistes. Conclusions :
- **4 pages lues par appel**, c'est le plafond (environ 2 s CPU). Il reste à 4 (`MAX_PAGES_LUES_PAR_APPEL`).
- Lire un dossier entier dans un seul appel est impossible en edge (3,1 s pour 13 pages). Ce serait aussi **faux** : l'audit montre 8 niveaux au lieu de 3, parce que façades, coupes et toitures sont lues comme des niveaux.
- Lire les bonnes pages est **juste**. P. 13 à 15 de la résidence donnent 3 niveaux, 72 murs et 61 pièces. Le dossier entier en donne 8.
- La mémoire n'est pas la limite (moins de 165 Mo pour tout le processus Node).

## 3. Dossier multi-pages : AVANT → APRÈS

AVANT (`handler.ts`) :
```ts
export const MAX_PAGES_PDF_PAR_APPEL = 4;
…
      if (pagesPdf > MAX_PAGES_PDF_PAR_APPEL) {
        return refus(422, 'trop_de_pages', `Au plus ${MAX_PAGES_PDF_PAR_APPEL} pages de PDF par analyse (${pagesPdf} pages reçues au moins) : joignez seulement les pages des plans de niveaux, en plusieurs fois si besoin.`);
```
APRÈS (`handler.ts` + nouveau module pur `dossierPdf.ts`) :
- `MAX_PAGES_PDF_PAR_APPEL = MAX_PAGES_DOSSIER = 20`. Un dossier jusqu'à **20 pages** est accepté, parce que le paquet du Studio ne lit jamais au-delà (`maxPages: 20`) et que le site traite déjà plus de 20 pages comme un document (`PAGES_MAX_PLANCHE`). Au-delà, refus 422 `trop_de_pages`, qui dit la raison.
- Nouvelle entrée `pages` : 1 à 4 numéros distincts, de 1 à 20, pour **un seul PDF joint**.
- **Dossier de 5 à 20 pages sans `pages`** : réponse 200 `partial` avec un **sommaire**. Rien n'est lu ni enregistré. Les titres sont relevés page par page (textes du fichier, rien d'inventé), avec la nature probable de chaque page (plan de niveau, plan de masse, toiture, coupe, façade, inconnue) et les pages proposées (un plan par niveau, 4 au plus). Le message dit pourquoi, et quoi faire : relancer avec `pages` ou joindre un PDF qui ne contient que ces pages. Exemple de rendu (test) : « Dossier PDF « … » de 6 pages : au plus 4 pages sont lues par lecture (limite de calcul du serveur). Rien n'est encore lu ni enregistré. Pages qui semblent être des plans de niveaux (d'après leurs titres) : p. 3 (« PLAN DU REZ-DE-CHAUSSEE »), p. 5 (« PLAN DU R+1 »). Pages non proposées : plan de masse : p. 1 ; toiture : p. 6 ; coupe : p. 4 ; façade : p. 2. … »
- **Avec `pages`** : le paquet ne voit que ces pages (`pdfjsRestreint`, une vue de pdf.js où la page i est la page `pages[i-1]`). Le message commence par « Pages lues : 3, 5 sur 6 ; pages non lues : 1–2, 4, 6 (non demandées). » `data.pages_pdf` donne `lues`, `ignorees` (avec la raison) et la correspondance entre les « p.1 » du diagnostic et les pages du PDF. Les pages sans dessin restent écartées par le paquet, comme avant, avec sa ligne de diagnostic.
- Orientation (edge ou service moteur) pour les pages demandées : le poids du dessin est **estimé au prorata** des pages (dessin du fichier × pages lues / pages totales), parce que le paquet ne mesure que le fichier entier. Exemple : la résidence, 694 Ko × 3/17 ≈ 122 Ko, est lue en edge. Une planche d'une seule page lourde reste lourde.
- Plusieurs PDF qui totalisent plus de 4 pages : refus 422 `trop_de_pages`, avec « joignez un seul PDF (les pages des plans de niveaux vous seront proposées) ».
- Dossier de 4 pages ou moins : inchangé (lu en entier).
- Le classement par titres est **provisoire**. Il ne sert qu'à proposer des pages et n'entre pas dans la lecture. Il attend la reconnaissance du type de feuille du Studio (LP-12).

## 4. Formats DWG / IFC : AVANT → APRÈS

AVANT :
- Le paquet (`diagnosticDwg`) dit : « … Demandez à l'architecte un export DXF (« Enregistrer sous… DXF ») ou, mieux, IFC ; un PDF vectoriel issu du logiciel convient aussi. ». Il propose aussi le choix « Je dépose un IFC » et la ligne « LibreDWG en service moteur, à valider ».
- L'edge refuse `.ifc` avec « format non lu par l'import de plans : x.ifc ».
- Le site affiche « format non pris en charge (images PNG, JPEG, GIF, WebP, PDF ou plan DXF / DWG) » et, sur la pastille d'un DWG, « Plan DWG · examiné par Mimmo… ».

APRÈS :
- Le paquet n'est pas régénéré. `corrigerConseilsFormat` remplace le conseil dans le message, la carte et les questions par « Exportez-le en DXF (« Enregistrer sous… DXF ») ou en PDF vectoriel depuis le logiciel de l'architecte : le DWG n'est pas lu par Mimmoza. ». Le choix « Je dépose un IFC » est retiré. La ligne LibreDWG devient « Aucune conversion automatique : le DWG n'est pas lu (décision du 09/12/2026) ; un export DXF ou PDF vectoriel est nécessaire. ». Le test vérifie que le paquet copié contient toujours l'ancien texte : la correction devient inutile quand le Studio le corrige.
- Edge, `.ifc` : « … Un IFC n'est pas lu par la lecture de plans du chat : exportez depuis le logiciel les plans de niveaux en PDF vectoriel issu du logiciel de dessin (pas un scan) ou DXF (ASCII). ». Autres extensions : formats lus + « un DWG n'est pas lu (exportez-le en DXF ou en PDF vectoriel) ».
- Site, `.ifc` : « l'IFC n'est pas lu dans le chat. Exportez les plans de niveaux en PDF vectoriel ou en DXF depuis le logiciel. » Autre format : « … plan DXF ; un DWG est accepté mais pas lu : exportez-le en DXF ou en PDF vectoriel ». Pastille DWG : « Plan DWG · non lu par Mimmoza (seule sa version est identifiée) : exportez-le en DXF ou en PDF vectoriel ».

## 5. Gros plans (F2, F3 : 35 et 37,5 Mo) : chemin réel et correction

Chemin réel à ab40fb50 :
1. Site : `estCandidatLecture` (PDF de plus de 512 Ko, 20 pages au plus) → `choisirVoie`. Si l'appareil est capable (Worker, mémoire, durée estimée ≤ 180 s), la lecture se fait dans le navigateur et seul le résultat `<chemin>.lecture-plan.json` est déposé. L'edge le revalide. **C'est la seule voie qui aboutit aujourd'hui.**
2. Sinon, la pastille dit « Planche lourde : le plan sera lu par le service de calcul de Mimmoza ». C'est **faux** tant que le service n'est pas installé (MEP-15, constat du 08/12).
3. Edge : un PDF de plus de 10 Mo (taille lue dans les métadonnées, pas de téléchargement), ou de plus de 512 Ko de dessin, est mis dans la file `moteur_jobs`. Réponse : « EN FILE … aucun délai n'est garanti ». **Le travail attend sans fin** : c'est l'échec silencieux. Taille maximale acceptée par la fonction : 25 Mo par fichier (`TAILLE_MAX_FICHIER`, 413 au-delà si le service moteur est absent). Le site accepte 50 Mo par pièce jointe.

APRÈS :
- Edge : nouvelle dépendance `moteurEnService`. `index.ts` la lit dans l'option `IMPORT_PLANS_SERVICE_MOTEUR=actif`, **qui n'est pas posée**. Sans elle, une planche lourde reçoit le refus **422 `planche_lourde`** : « Plan trop lourd pour une lecture sur le serveur (PDF de 35 Mo) et le service de calcul de Mimmoza n'est pas en service : rien n'est lu ni mis en attente. Ce plan peut être lu sur votre appareil : rejoignez-le depuis un ordinateur avec Chrome ou Edge (la lecture se fait à l'envoi de la pièce jointe). Sinon, exportez un PDF par niveau sans images (moins de 10 Mo) ou un DXF. » Rien n'est téléchargé, rien n'est mis en file. La lecture faite dans le navigateur reste prioritaire et revalidée, sans changement. Si la dépendance est absente (tests existants), le comportement d'avant est gardé.
- Site : `lirePlanPourPiece` reçoit `serviceMoteur`. `televersement.ts` le passe depuis `serviceMoteurPlansSite()`, c'est-à-dire `VITE_SERVICE_MOTEUR_PLANS=actif`, **non posé**. Sans service, la pastille ne promet plus rien : « Planche lourde non lue sur cet appareil (raison) : le serveur de Mimmoza ne peut pas la lire non plus pour l'instant (service de calcul pas encore en service). Rejoignez-la depuis un ordinateur avec Chrome ou Edge, ou exportez un PDF par niveau sans images (moins de 10 Mo) ou un DXF. » Même chose après une annulation, un échec ou un dépôt du résultat raté.

## 6. Tests

NOUVEAUX :
- `supabase/functions/import-plans-v1/tests/lecture-plans-22.test.ts` : **8/8**. Couvre les bornes et la validation de `pages` ; le classement et la proposition ; le sommaire d'un PDF FICTIF de 6 pages généré dans le test, puis la lecture des pages 3 et 5 avec le **vrai pdf.js et le vrai paquet** (le paquet ne voit que 2 pages, dans l'ordre) ; une page hors du PDF (400) ; plusieurs PDF (422) ; 4 pages lues comme avant ; `pdfjsRestreint` ; le DWG sans IFC, avec le vrai paquet ; le refus de l'IFC ; une planche de 35 Mo sans service (422, aucun téléchargement, file jamais appelée) ; un dessin lourd (422) ; le prorata.
- `src/spaces/copilot/plans-navigateur/lecturePlans22.test.ts` : **3/3**. Couvre l'interrupteur, les messages sans service, et les formats IFC et DWG.

Commandes (racine du dépôt) :
```
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/import-plans-v1/tests/lecture-plans-22.test.ts
node --experimental-transform-types --no-warnings --test src/spaces/copilot/plans-navigateur/lecturePlans22.test.ts
```
Tests EXISTANTS relancés **sans modification** (aucune assertion ni golden touché), tous verts : import-plans (3), import-plans-moteur (4), import-plans-corrections (3), integration7-corrections-navigateur (2), lecture-navigateur (7), copilot-chat `outil-analyser-plan` (6) et `lecture-reponses` (7), piecesJointesLogique (8), lecturePlanNavigateur (6), reponsesPlan (7), capaciteAppareil (7).
Note : `import-plans.test.ts` vérifie `trop_de_pages` à `MAX_PAGES_PDF_PAR_APPEL + 1` pages. La constante vaut désormais 20, donc l'assertion porte sur 21 pages et passe sans modification. Le titre du test parle encore de « plus de 4 pages ».
tsc : `tsconfig.app.json` sur `piecesJointesLogique.ts`, `televersement.ts` et `lecturePlanPiece.ts` : 0 erreur. `handler.ts` et `dossierPdf.ts` (strict, résolution bundler) : 0 erreur.
Taille de la fonction : `node scripts/taille-fonction.mjs import-plans-v1 --max 4000000` → 15 fichiers, **3,273 Mo** (code 0).

## 7. Limites

- **Les 2 s CPU n'ont pas été mesurées en edge réel**, seulement sur la VM (pessimiste). Une sélection de 4 pages très chargées peut dépasser la limite (2,36 s mesurées sur la VM). L'edge rendrait alors une erreur 546 `WORKER_LIMIT`, que l'outil affiche comme « Plan non lu : HTTP 546 ». À vérifier par l'essai du § 9. Si cela arrive, passer `MAX_PAGES_LUES_PAR_APPEL` à 3.
- Le prorata du dessin est une estimation : une page beaucoup plus lourde que la moyenne n'est pas repérée.
- Le classement par titres est simple (mots-clés) : un dossier sans titres lisibles ne reçoit aucune proposition, et le message le dit. Les titres en image (scan) ne sont pas lus.
- Les **corrections de la relecture** (LP-16) sur un dossier lu par pages devront renvoyer les mêmes `pages`. Sinon, l'appel retombe sur le sommaire et rien n'est enregistré : c'est sûr, mais il faut le raccorder.
- La lecture faite dans le navigateur lit toujours le PDF entier (20 pages au plus) et n'est pas reprise quand `pages` est donné.
- La file moteur reçoit `pages` dans ses paramètres, mais le service moteur, une fois installé, devra en tenir compte.
- Le titre du bouton « Annuler la lecture » de `MimmozIAPage.tsx` dit encore « il sera lu par le service de calcul de Mimmoza ». Non touché : c'est un gros fichier partagé.

## 8. Décisions pour Albé

1. Garder 4 pages lues par appel (mesure) ou passer à 3 par prudence avant l'essai en edge réel.
2. Poser `IMPORT_PLANS_SERVICE_MOTEUR=actif` (secret de l'edge) et `VITE_SERVICE_MOTEUR_PLANS=actif` (site) **seulement** le jour où le service moteur traite vraiment la file. Jusque-là, refus clair.
3. Accord pour régénérer les goldens de copilot-chat quand l'autre conversation raccordera `pages` (§ 10).

## 9. Déploiement : À LANCER PAR ALBÉ (PowerShell, depuis `C:\Users\maigr\Dev\mimmoza-front-v2`, branche fusionnée)

Fonction à redéployer : **`import-plans-v1`** (handler, index, nouveau `dossierPdf.ts`). Aucune migration ni aucun secret obligatoire. `relire-plan-v1` et `copilot-chat` ne sont pas concernées par ce lot.
```powershell
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Site : le build habituel (Vercel) porte les messages du § 4 et du § 5.

Essai après déploiement :
1. Dans le chat, joindre `C:\Users\maigr\Dev\_mimmoza-agents\c2-plans-archi-4\exemples\maison-hexagonale.pdf` (13 pages, 414 Ko). Attendu : le sommaire, sans refus `trop_de_pages`.
2. Appeler la fonction avec `"pages": [2, 3]` (pour la maison) via l'outil une fois raccordé, ou par un appel direct. Attendu : « Pages lues : 2, 3 sur 13 … ». Vérifier dans les journaux Supabase (Edge Functions → import-plans-v1) qu'il n'y a pas de `WORKER_LIMIT`. Refaire avec 4 pages de `c2-plans-archi-3\exemples\plans-residence-dessinee.pdf` (`[13, 14, 15]`).
3. Joindre un `.ifc` : refus avec le conseil PDF vectoriel ou DXF. Joindre un `.dwg` : aucune mention d'IFC.
4. Joindre F2 (`plans-test\Kaufman&Broad_Panneaux de présentation - A0-4.pdf`, 35 Mo) depuis un navigateur sans Worker, ou en mode « service-moteur ». Attendu : la pastille et l'outil disent clairement qu'il n'est pas lu, sans travail « en file ». Depuis Chrome sur un PC : la lecture sur l'appareil doit aboutir, comme avant.

## 10. À raccorder (autre conversation : copilot-chat, MEP 15 à 17)

Dans `supabase/functions/copilot-chat/agent/outil-analyser-plan.ts` (description et schéma de l'outil, puis goldens `__golden__/*/registre.json` et `_shared/registre/registre.json`, **avec l'accord d'Albé**) :
- Propriété à ajouter au schéma :
  `pages: { type: 'array', minItems: 1, maxItems: 4, uniqueItems: true, items: { type: 'integer', minimum: 1, maximum: 20 }, description: 'Pages à lire d’un PDF joint SEUL (4 au plus), choisies d’après le sommaire rendu par un appel précédent pour un dossier de plus de 4 pages.' }`
  Le corps est déjà relayé tel quel (`{ ...input }`) : rien d'autre à changer dans l'appel.
- Description : remplacer « (DXF, ou PDF issu d'un logiciel de dessin ; un DWG ou un scan reçoit un diagnostic et la question utile) » par « (DXF, ou PDF vectoriel issu d'un logiciel de dessin, 20 pages au plus dont 4 lues par appel ; un DWG n'est pas lu : il reçoit un diagnostic et la demande d'un export DXF ou PDF ; l'IFC n'est pas lu) ».
- Consigne n° 16, à ajouter : « DOSSIER PDF (rubrique dossier_pdf) : rien n'est lu ; présente les pages proposées et demande confirmation, puis rappelle analyser_plan avec `pages` (4 au plus, plans de niveaux seulement, jamais façades, coupes ni toitures). Dis les pages lues et non lues (rubrique pages_pdf). PLANCHE LOURDE refusée (code planche_lourde) : répète la raison et les solutions telles quelles, sans promettre de lecture. »
- Relecture (LP-16) : renvoyer `pages` avec les corrections d'un dossier lu par pages.

## 11. Récapitulatif pour Codex

```
Contexte : Mimmoza (site mimmoza-front-v2). Lot LECTURE-PLANS-22, branche lecture-plans-22 (depuis mpp-integration-17 ab40fb50), non poussée, non déployée.
But : lecture des plans joints au chat en production. Dossier PDF multi-pages, formats DWG/IFC exacts, gros plans sans échec silencieux.
Fait :
- supabase/functions/import-plans-v1/dossierPdf.ts (nouveau, pur) : MAX_PAGES_LUES_PAR_APPEL=4 (CPU edge 2 s mesuré : 3 pages de plan ≈ 2,0 s CPU sur VM, 13 pages 3,1 s), MAX_PAGES_DOSSIER=20 (le paquet ne lit pas au-delà), classerPage / pagesProposees / sommaireDossier (titres relevés, rien d'inventé), comptePages, pdfjsRestreint (le paquet ne voit que les pages demandées), dessinAuProrata, messageFormatNonLu, corrigerConseilsFormat (retire le conseil IFC du paquet pour un DWG), messagePlancheLourdeSansService.
- handler.ts : entrée `pages` (1 à 4, PDF seul) ; dossier de 5 à 20 pages sans pages → 200 partial « sommaire » (rien lu) ; avec pages → lecture de ces pages + « Pages lues / non lues » + data.pages_pdf ; plus de 20 pages ou plusieurs PDF > 4 pages → 422 trop_de_pages explicite ; moteurEnService=false → planche lourde = 422 planche_lourde (ni téléchargement ni file) ; MAX_PAGES_PDF_PAR_APPEL vaut 20.
- index.ts : moteurEnService = IMPORT_PLANS_SERVICE_MOTEUR === 'actif' (non posé) ; textesPagesPdf via unpdf.
- Site : piecesJointesLogique (IFC refusé avec le conseil PDF vectoriel / DXF ; DWG « accepté mais pas lu »), televersement (pastille DWG, serviceMoteur passé), lecturePlanPiece (serviceMoteur + serviceMoteurPlansSite = VITE_SERVICE_MOTEUR_PLANS === 'actif' ; sans service : pas de fausse promesse).
- Décision d'Albé 09/12 : DWG non lu (pas de LibreDWG), jamais de conseil IFC.
Tests nouveaux : import-plans-v1/tests/lecture-plans-22.test.ts (8/8), src/spaces/copilot/plans-navigateur/lecturePlans22.test.ts (3/3). Existants inchangés, tous verts. tsc 0 erreur. Taille import-plans-v1 3,273 Mo.
Déployer (Albé) : node scripts/taille-fonction.mjs import-plans-v1 --max 4000000 ; puis npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
À raccorder (copilot-chat, autre conversation) : propriété `pages` dans le schéma d'analyser_plan, description (DWG non lu, IFC non lu, 20 pages / 4 lues), consigne n° 16 (dossier_pdf, planche_lourde), goldens avec l'accord d'Albé ; relecture : renvoyer `pages`.
Limites : 2 s CPU non vérifiées en edge réel (essai prévu, sinon passer à 3 pages) ; prorata du dessin approximatif ; classement par titres provisoire (attend LP-12).
```
