# CHAT-RISQUES-1 — le chat ne transforme plus une donnée de risques absente en absence de risque (03/12/2026)

Branche `chat-risques-1`, partie de `lecture-reponses-1` (69d888c1, qui contient mpp-integration-7). Rien n'a été poussé ni déployé.
Seul dossier de fonction touché : `supabase/functions/copilot-chat/`.

## Constat
RISQUES-3 (branche `risques-3`, c96ee7f8) rend `risk-study-v1` honnête : à Paris, Géorisques `/rga` renvoie un corps vide hors des zones d'exposition, et l'aléa argiles vaut désormais `niveau_alea: null`, `risk_level: 'inconnu'`, `disponible: false`, `detail: « Aléa retrait-gonflement des argiles : non disponible (…) — à vérifier, ce n'est pas une absence de risque. »`.
Mais le chat ne relayait que `niveau_alea` et `risk_level`, et le bloc « Étude de risques » n'écrivait la ligne argiles que si `niveau_alea != null`. L'aléa indisponible était donc **tu**, et le modèle pouvait conclure à l'absence de risque.

En relisant tout `summarizeRisks` et `buildRiskStudyBlock`, d'autres trous du même genre :
- **Radon** : ligne écrite seulement si la classe est connue, sinon tue.
- **Feux de forêt** : ligne écrite seulement si `zone_risque != null`, sinon tue.
- **GASPAR partiel** (`coverage: 'partial'` = CatNat OU PPR n'a pas répondu, sans dire lequel) :
  - « Inondation : hors zone (donnée GASPAR confirmée) » était écrit alors que la moitié de GASPAR manquait ;
  - « Arrêtés CatNat : 0 » était écrit alors que le 0 pouvait venir de la source muette.
- **PPR** : jamais écrit dans le bloc, même quand GASPAR était muet. Dans le résultat de l'outil, `ppr_count: 0` restait seul.
- **Résultat de l'outil** (`get_georisques` → `summarizeRisks`) : aucune liste des données manquantes ; le modèle devait déduire seul qu'un `null` voulait dire « non mesuré ».
- Déjà corrects avant ce lot : inondation `null`, séisme `null`, ICPE / SIS / cavités / mouvements (fonction `compte`), CatNat avec GASPAR muet.

## Correctifs (AVANT → APRÈS) — `supabase/functions/copilot-chat/index.ts`

### 1. `summarizeRisks` : faits argiles
```ts
// AVANT
argiles: {
  niveau_alea: data.argiles?.niveau_alea ?? null,
  niveau_risque: data.argiles?.risk_level ?? null,
},
// APRÈS
argiles: {
  niveau_alea: data.argiles?.niveau_alea ?? null,
  niveau_risque: data.argiles?.risk_level ?? null,
  ...(typeof data.argiles?.disponible === 'boolean'
    ? { disponible: data.argiles.disponible, detail: texteCourt(data.argiles.detail, 300) }
    : {}),
},
```
Écart volontaire avec la consigne de RISQUES-3 (`disponible: … ?? null` toujours posé) : les deux clés ne sont posées **que si risk-study les envoie**. Avec un risk-study d'avant RISQUES-3, la forme des faits est **identique** à aujourd'hui (vérifié par test).

### 2. `summarizeRisks` : liste des données non disponibles (nouvelle, seulement s'il en manque)
```ts
// AVANT
    gaspar_coverage: data.gaspar?.coverage ?? null,
  };

  // Les insights sont déjà des phrases synthétiques rédigées …
// APRÈS
    gaspar_coverage: data.gaspar?.coverage ?? null,
  };

  const manquantes = risquesNonDisponibles(out.faits as Record<string, JsonLibre>);
  if (manquantes.length > 0) {
    out.donnees_non_disponibles = {
      consigne: "Absence de donnée ≠ absence de risque : pour chacun de ces critères, écris « non disponible » ou « non mesuré » et nomme la source ; n'écris jamais « aucun », « nul », « faible », « 0 » ni « hors zone ».",
      liste: manquantes,
    };
  }

  // Les insights sont déjà des phrases synthétiques rédigées …
```
Nouvelle fonction `risquesNonDisponibles(faits)` (juste au-dessus de `summarizeRisks`, avec un petit `texteCourt`). Elle nomme :
- inondation `null`, ou « hors zone » avec GASPAR partiel ;
- séisme sans zone ;
- argiles sans niveau, avec le `detail` de RISQUES-3 s'il existe ;
- radon sans classe ;
- ICPE / SIS / cavités / mouvements muets (`inconnu`, `error`, `no_data`) ;
- feux de forêt `null` ;
- CatNat et PPR : GASPAR muet, ou GASPAR partiel avec un décompte à 0.

### 3. `buildRiskStudyBlock` : argiles et radon
```ts
// AVANT
if (f.argiles?.niveau_alea != null) faits.push(`Retrait-gonflement argiles : aléa ${f.argiles.niveau_alea}`);
if (f.radon?.classe != null) faits.push(`Radon : classe …`);
// APRÈS
if (f.argiles?.niveau_alea != null) faits.push(`Retrait-gonflement argiles : aléa ${f.argiles.niveau_alea}`);
else if (f.argiles?.disponible === false) faits.push(`Retrait-gonflement argiles : NON DISPONIBLE — ne pas écrire « aléa nul », « aucun » ni « faible » ; à vérifier sur georisques.gouv.fr. ${f.argiles.detail ?? "Géorisques n'a renvoyé aucune classe d'exposition pour ce point."}`);
else faits.push("Retrait-gonflement argiles : NON MESURÉ (aléa non renvoyé par Géorisques) — ne pas écrire « aléa nul », « aucun » ni « faible » ; à vérifier sur georisques.gouv.fr");
if (f.radon?.classe != null) faits.push(`Radon : classe …`);
else faits.push("Radon : NON MESURÉ (potentiel radon non renvoyé par Géorisques) — ne pas écrire « faible » ni « aucun »");
```
**Point à arbitrer (écart avec la consigne « si `disponible` est absent, comportement actuel »)** : avec un risk-study d'avant RISQUES-3, un `niveau_alea` null n'est plus tu. Il donne la ligne « NON MESURÉ ». Dans l'ancien risk-study, `niveau_alea: null` voulait toujours dire « pas de valeur » (erreur, HTTP hors 2xx, pas de coordonnées), jamais « aléa nul ». Taire la ligne reproduisait exactement le défaut à corriger. Rien d'autre ne change pour l'ancienne version, et aucun plantage n'est possible. Pour revenir au comportement strict, supprimer la ligne `else faits.push("Retrait-gonflement argiles : NON MESURÉ …")`.

### 4. `buildRiskStudyBlock` : inondation avec GASPAR partiel
```ts
// AVANT
if (f.inondation?.zone_inondable == null) { … non mesuré … }
else { faits.push(`Inondation : ${… 'hors zone (donnée GASPAR confirmée)'}…`); }
// APRÈS
if (f.inondation?.zone_inondable == null) { … non mesuré … }
else if (f.inondation.zone_inondable === false && f.gaspar_coverage === 'partial') {
  faits.push("Inondation : NON CONFIRMÉ (GASPAR partiel : CatNat ou PPR n'a pas répondu) — ne pas conclure « hors zone »");
} else { …inchangé… }
```

### 5. `buildRiskStudyBlock` : feux de forêt, CatNat, PPR
```ts
// AVANT
if (f.feux_foret?.zone_risque != null) faits.push(`Feux de forêt : …`);
if (f.gaspar_coverage === 'error' || f.gaspar_coverage === 'no_data') {
  faits.push("Arrêtés CatNat : NON MESURÉ (GASPAR indisponible) — ne pas écrire « 0 »");
} else if (f.catnat_count != null) {
  faits.push(`Arrêtés CatNat : ${f.catnat_count}…`);
}
// APRÈS
if (f.feux_foret?.zone_risque != null) faits.push(`Feux de forêt : …`);
else faits.push("Feux de forêt : NON MESURÉ (département non résolu) — ne pas conclure « hors zone »");
if (f.gaspar_coverage === 'error' || f.gaspar_coverage === 'no_data') {
  faits.push("Arrêtés CatNat : NON MESURÉ (GASPAR indisponible) — ne pas écrire « 0 »");
  faits.push("PPR : NON MESURÉ (GASPAR indisponible) — ne pas écrire « aucun PPR »");
} else if (f.gaspar_coverage === 'partial' && !f.catnat_count) {
  faits.push("Arrêtés CatNat : NON CONFIRMÉ (GASPAR partiel : CatNat ou PPR n'a pas répondu) — ne pas écrire « 0 » ni « aucun »");
} else if (f.catnat_count != null) {
  faits.push(`Arrêtés CatNat : ${f.catnat_count}…`);
}
if (f.gaspar_coverage === 'partial' && !f.ppr_count) {
  faits.push("PPR : NON CONFIRMÉ (GASPAR partiel : CatNat ou PPR n'a pas répondu) — ne pas écrire « aucun PPR »");
}
```

### 6. Exports de test (aucun effet sur le serveur)
```ts
// AVANT
export { summarizeDvfDedicated };
// APRÈS
export { summarizeDvfDedicated };
export { buildRiskStudyBlock, summarizeRisks };
```

**Conception** : les nouvelles phrases n'apparaissent **que** lorsqu'une donnée manque. Avec toutes les sources mesurées, le bloc et le résultat de l'outil sont identiques à avant (test 3). Aucun texte de consigne fixe (prompt système, descriptions d'outils) n'a changé : les goldens passent sans régénération. Le mot « conforme » n'apparaît dans aucune phrase ajoutée.

### 7. `supabase/functions/copilot-chat/agent/commande-image.ts` (l. 152, ESLint no-unused-vars)
```ts
// AVANT
const { ok: _ok, ...reste } = a.j;
// APRÈS
const reste: Obj = { ...a.j };
delete reste['ok'];
```
Même résultat : `data` = réponse de `commande-image-v1` sans la clé `ok`. La réponse reçue n'est pas modifiée, car on travaille sur une copie.

## Tests (VM, Node + adaptateur deno-node)
**Nouveau** `supabase/functions/copilot-chat/chat-risques-1.test.ts` : 10/10.
1. Argiles indisponibles (forme RISQUES-3, Paris) : `disponible`/`detail` relayés, `donnees_non_disponibles` ne nomme que les argiles, une seule ligne argiles « NON DISPONIBLE — ne pas écrire « aléa nul »… » avec le détail, aucun « argiles : aléa », pas de « conforme ».
2. Argiles disponibles (RISQUES-3) : ligne « aléa Exposition forte », pas de liste de données manquantes.
3. risk-study d'avant RISQUES-3, tout mesuré : faits argiles `{niveau_alea, niveau_risque}` exactement, aucune clé ajoutée, aucun « NON MESURÉ / NON DISPONIBLE / NON CONFIRMÉ » dans le bloc.
4. Avant RISQUES-3, argiles `null` : ligne « NON MESURÉ ».
5. Radon et feux de forêt muets : lignes « NON MESURÉ ».
6. GASPAR partiel à 0 : ni « Arrêtés CatNat : 0 » ni « hors zone (donnée GASPAR confirmée) » ; inondation, CatNat et PPR « NON CONFIRMÉ ».
7. GASPAR partiel avec 5 arrêtés : « Arrêtés CatNat : 5 » reste écrit, PPR « NON CONFIRMÉ ».
8. GASPAR muet : CatNat et PPR « NON MESURÉ ».
9. ICPE / SIS / cavités / mouvements muets : nommés dans la liste de l'outil.
10. commande-image « suivre » : `data` sans `ok`, réponse reçue intacte.

**Échec sur l'ancien code (vérifié)** : `index.ts` de 69d888c1, avec seulement la ligne d'export ajoutée → **8 échecs sur 10**. Les tests 3 (compatibilité) et 10 (non-régression commande-image) passent, comme attendu.

**Suites serveur complètes** (213 fichiers `supabase/functions/**/*.test.ts`, un par un) : 197 verts, **16 échecs d'environnement connus**, aucun lié à ce lot :
- unpdf : `_shared/documents/extractionPdf` ;
- `agent-action-envoyer-v1/logique` ;
- PGlite : `conception-c9` (1 test), `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04-sql`, `vis10-sql`, `vis14-sql`, `vis18b-sql`, `vis19-temoins-sql` ;
- module `interior-architect-v1/moteur/types` introuvable sous Node : 4 tests `interior-architect-v1`.

**Points vérifiés**
- **Goldens sans régénération** : `registre-golden` 17/17, `urbanisme-golden` 11/11, `mission-carte-golden` 11/11. Aucun fichier `__golden__` modifié.
- `agent/securite-p0-bilan` : 7/7, fichier inchangé.
- `_shared/urbanisme/rejeu.test.ts` (« conforme » banni) : 4/4.
- `commande-image.test.ts` 7/7, `commande-image-allume.test.ts` 1/1.
- `risk-study-v1/georisques.test.ts` 3/3, `_shared/urbanisme/risques.test.ts` 6/6.
- **tsc** `copilot-chat` (`node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json`) : **0 erreur**.
- **ESLint** `agent/commande-image.ts` : 0 problème (code de sortie 0). ESLint n'a pas été relancé sur l'ancien fichier.
- **Copie compacte** : `node scripts/preparer-deploiement.mjs copilot-chat` donne 212 fichiers, **3 804 894 octets** ; `node scripts/taille-fonction.mjs copilot-chat --max 4000000` sort avec le code 0. L'avertissement « hors racine » sur `cloture-tour.ts` existait déjà.
- `deno check` non fait (Deno absent de la VM).

## Déploiement (avec l'accord d'Albé)
Seule `copilot-chat` change. Aucun secret, aucune migration. Le chat fonctionne avec `risk-study-v1` avant et après RISQUES-3 : l'ordre de déploiement est libre, mais la ligne « NON DISPONIBLE » avec son détail n'apparaît qu'une fois `risques-3` déployée.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout chat-risques-1
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Ne redirigez pas la sortie : la CLI 3.5 peut demander une confirmation. Comme pour TAILLE-1, `preparer-deploiement` doit être lancé JUSTE AVANT le déploiement (copie compacte attendue : environ 3,805 Mo).

## Retour arrière
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout lecture-reponses-1
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Aucune donnée ni aucun cache n'est touché.

## Essai réel à faire (après déploiement de risques-3 et de chat-risques-1)
1. Chat : « Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? ». Attendu : argiles « non disponible / à vérifier sur georisques.gouv.fr », jamais « aléa nul », « aucun » ni « faible ».
2. Chat : « Et les risques naturels sur la parcelle AI 0001 à Ascain ? ». Attendu : argiles « Exposition moyenne », aucune mention « non disponible » pour les argiles.

## Récapitulatif pour Codex
```
CHAT-RISQUES-1 (branche chat-risques-1, partie de lecture-reponses-1 69d888c1) — Mimmoza, Edge Function copilot-chat.
Problème : depuis RISQUES-3, risk-study-v1 renvoie argiles {niveau_alea:null, risk_level:'inconnu', disponible:false, detail:"… non disponible …"}
quand Géorisques /rga renvoie un corps vide (Paris). Le chat taisait la ligne argiles → le modèle pouvait conclure « aucun risque ».
Correctifs dans supabase/functions/copilot-chat/index.ts :
- summarizeRisks : faits.argiles relaie disponible/detail SEULEMENT si risk-study les envoie (forme inchangée avant RISQUES-3) ;
  nouvelle clé donnees_non_disponibles {consigne, liste} posée seulement s'il manque une donnée (fonction risquesNonDisponibles :
  inondation, séisme, argiles, radon, ICPE, SIS, cavités, mouvements, feux, CatNat, PPR, GASPAR partiel).
- buildRiskStudyBlock : argiles « NON DISPONIBLE » (+detail) si disponible===false, sinon « NON MESURÉ » si niveau_alea null
  (avant : ligne tue) ; radon et feux de forêt « NON MESURÉ » (avant : tus) ; GASPAR partiel → Inondation/CatNat/PPR « NON CONFIRMÉ »
  (avant : « hors zone (donnée GASPAR confirmée) » et « CatNat : 0 ») ; GASPAR muet → PPR « NON MESURÉ ».
- export { buildRiskStudyBlock, summarizeRisks } pour les tests.
- agent/commande-image.ts l.152 : `const { ok: _ok, ...reste } = a.j` → `const reste: Obj = { ...a.j }; delete reste['ok'];` (même comportement).
Phrases ajoutées uniquement quand une donnée manque ; mot « conforme » absent. Goldens inchangés (non régénérés).
Tests : copilot-chat/chat-risques-1.test.ts 10/10 (8 échouent sur l'ancien code) ; suites serveur : seuls les 16 échecs d'environnement
connus ; goldens registre/urbanisme/mission-carte verts ; securite-p0-bilan 7/7 ; tsc copilot-chat 0 ; copie compacte 3 804 894 octets < 4 Mo.
À arbitrer : avec un risk-study d'avant RISQUES-3, argiles null écrit désormais « NON MESURÉ » (au lieu d'être tu).
Déploiement : copilot-chat seul : node scripts/preparer-deploiement.mjs copilot-chat puis
  npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes (sortie non redirigée).
```
