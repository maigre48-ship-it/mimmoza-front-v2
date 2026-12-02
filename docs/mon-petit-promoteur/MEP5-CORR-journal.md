# MEP5-CORR — correctifs issus de l'essai réel du 02/12/2026 (parcelle 64065000AI0001, Ascain)

Branche `mep5-corr` (partie de `mpp-integration-5` 9956df70), fusionnée en avance rapide dans `mpp-integration-5`. Rien n'a été déployé.

## Défauts constatés dans les journaux de production
1. `get_ppr_detail` a reçu `{commune:"Ascain", lat:43.3486, lng:-1.6603}` : des coordonnées écrites par le modèle, à environ 3 km de la parcelle (lon −1,6214). La réponse affirmait pourtant un « périmètre parcellaire confirmé par test géométrique ».
2. La synthèse appelait le PPR sans point (« point : non fourni »).
3. Le PPRI a deux dates : 26/03/1997 dans GASPAR, 06/02/2014 dans le règlement du PLU. Rien ne le signalait.
4. Le modèle a écrit « avis conforme de l'ABF pour toute autorisation dans les abords », ce qui est trop absolu.
5. La carte « Cartes par thème » restait sans centre après une synthèse ou une question sur les risques.

## Correctifs (AVANT → APRÈS)
- `copilot-chat/index.ts` : nouvelle fonction `pointVerifie(input, ctx)`. Elle prend le centre cadastral de l'IDU (entrée ou contexte), ou la parcelle ouverte à l'écran ; sinon elle ne renvoie aucun point.
  - `toolPprDetail` : `num(input.lat) ?? ref.lat` → `pv?.lat`.
  - `toolRisksGeorisques` : `ref.lat / ref.lng` → `pv?.lat / pv?.lon`.
  - Sans point vérifié, le résultat porte `point_origine: 'aucun_point_verifie'` et la consigne « résultat à la commune, ne parle pas de test au point ».
  - Avec un point vérifié, le résultat contient `data.localisation`, ce qui permet à la carte de se centrer.
  - La synthèse passe `cadastral_ref` à `toolPprDetail`, qui teste donc désormais au centre cadastral (corrige le défaut 2).
- `_shared/urbanisme/risques.ts` (exécuté dans `plu-reglement-v1`, action « synthese ») :
  - `datesDuTexte` lit les dates écrites « 06/02/2014 » et « 6 février 2014 ». Si les dates de GASPAR et du règlement diffèrent, la synthèse ajoute « ⚠ Dates différentes … aucune des deux dates n'est retenue d'office ».
  - `phraseAbf` remplace « Le projet relève de l'avis de l'architecte des Bâtiments de France. » par une règle exacte : l'accord de l'ABF est requis dans un PDA, ou sans PDA à moins de 500 m ET en covisibilité ; un site inscrit appelle un avis simple (accord pour une démolition) ; un site classé, une autorisation spéciale. Le mot « conforme » reste banni de la synthèse (`rejeu.test.ts`).
- `src/spaces/copilot/maps/thematicMapModel.ts` : `synthese_urbanisme` est ajouté à `isGeoCall` (la synthèse renvoie déjà `data.parcelle` avec lat/lon). La carte utilise toujours uniquement les coordonnées des résultats, jamais celles du modèle.

## Tests (VM)
- Nouveaux : `copilot-chat/agent/mep5-point-verifie.test.ts` 5/5 ; `risques.test.ts` 6/6 (+3) ; `thematicMapModel.test.ts` 7/7 (+1).
- Suite serveur complète, 196 fichiers : 1 463 réussis, 16 échecs, tous liés à l'environnement (les mêmes qu'à l'intégration 5), aucun nouvel échec.
- `_shared/urbanisme/*` : 16 fichiers verts, dont `rejeu`.
- tsc `index.ts` : 0 erreur. `copilot-chat` compacté : 3 744 900 o.

## Déploiement (accord d'Albé)
`plu-reglement-v1` (dates PPRI, ABF), puis `copilot-chat` (point vérifié, localisation). Le front (carte) part avec la fusion dans `main`.
Essai : « Fais-moi la synthèse d'urbanisme complète de la parcelle AI 0001 à Ascain » (mode Avancé). Attendu :
- `ppr-detail-v1` interrogé avec « point : interrogé » ;
- la ligne PPRI signale l'écart de dates ;
- la carte se centre sur AI 0001.

Limite connue : un point GPS donné par l'utilisateur sans parcelle ne sert plus au test PPR. La réponse est alors donnée à la commune, et le chat le dit.
