# BANQUE-DECLENCHEMENT-1 — journal (09/12/2026)

Branche site `banque-declenchement-1`, partie de `mpp-integration-17` = `ab40fb50`. Trois commits :
`b48de68e` (phase 1 : déclenchement du dossier banque, Conclusion du document), `8ae0a53b` (phase 2 : prix du neuf
« élargir puis demander », terrain bâti, livrables de mission), puis ce journal.
Rien poussé, rien déployé, aucune migration, aucune écriture en base, aucun paquet installé, aucun golden régénéré,
aucun test existant modifié. Lectures en base : SELECT seulement (projet `fwvrqngbafqdaekbdfnm`). Aucune donnée
personnelle recopiée ici (l'adresse de l'essai est désignée par sa commune).

Lectures : journaux MISSION-CARTE-2 et 3 (MISSION-CARTE-1 n'existe pas dans le dépôt : le lot équivalent est CONFIG-1),
CHAT-FIABILITE-2, INTEGRATION-14, plan n° 14 (étape 7.1), BANQUE-MARCHE-NEUF-1 (branche `banque-marche-neuf-1`, en
lecture seule) ; code de `copilot-chat/index.ts` (aiguillages), `agent/mission-carte*.ts`, `agent/intention-mission.ts`,
`_shared/mission-carte/*`, `src/spaces/copilot/document/*`, `rendu/composants/GrilleLivrables.tsx`.

---

# PHASE 1 — « Prépare-moi un dossier banque pour … » n'ouvrait pas la mission

## 1. Cause, avec les preuves

Base (`copilot_messages`, `copilot_tool_calls`, après le 09/12 08:00 UTC) :

| Heure (UTC) | Message de l'utilisateur | Outils appelés | Résultat |
|---|---|---|---|
| 08:00:59 → 08:02:16 | « Prépare-moi un dossier banque pour <adresse de Saint-Cloud> » (mode report, route /mimmozia, vertical générique) | `get_parcelle_depuis_adresse`, `get_etude_parcelle`, `get_etude_marche` | rapport foncier de 20 280 caractères, puis « il me faut le prix d'acquisition, l'apport, les revenus » |
| 08:05:08 → 08:05:21 | « Lance une mission à la carte avec le dossier banque pour <même adresse> » | `get_parcelle_depuis_adresse`, `mission_carte` `{operation: proposer, pack: faisabilite}` | configurateur ouvert, grille `2026-12-b`, **sélection M01 M03 M04 M05 M06 M13 — M17 NON coché**, 1 190 jetons |

Deux causes, toutes deux côté serveur :

1. **L'outil n'était pas offert au tour.** `mission_carte` n'est ajouté aux outils du tour que si
   `missionCartePertinente` reconnaît le texte : `RE_MISSION = /\b(mission|dossier complet|pack|faisabilit[ée]|configurateur|devis|à la carte|a la carte)\b/i`.
   « dossier banque », « dossier de financement », « brochure », « plaquette » n'y sont pas. Le modèle n'avait donc
   que les outils d'étude : il a fait une étude. Ni la consigne système (prompt fixe, golden) ni la description de
   l'outil ne parlent du dossier banque ; aucun aiguillage d'intention ne le détecte (`detecterIntentionMission` ne
   vise que les demandes multi-terrains). L'interrupteur `COPILOT_MISSION_CARTE` est bien posé (preuve : l'essai de
   08:05 a ouvert le configurateur en mode réel, solde réel, `simulation: false`).
2. **Même offert, « proposer » ne sait cocher qu'un pack** (`faisabilite` | `express`, schéma de l'outil) : M17 ne
   pouvait pas être coché d'office (essai de 08:05).

Aucune condition côté site n'est en cause.

## 2. Correction (règle déterministe côté serveur, comme les autres aiguillages)

- NOUVEAU `supabase/functions/copilot-chat/agent/document-mission.ts` : `detecterDocumentMission(message)` lit le
  message REÇU (jamais un paramètre du modèle) : verbe ou tournure de demande + objet « dossier banque / bancaire / de
  financement / de prêt / de crédit / pour la banque » → M17 ; « brochure », « plaquette » (hors pack d'images VIS-16 :
  « pack plaquette », visuels, images, 3D, rendus, perspectives) → M18. Refus explicite (« sans dossier banque »),
  question générale (« qu'est-ce qu'un dossier banque ? », « comment monter… ») et message technique (validation)
  → rien. `suiteDocumentMission` : l'adresse donnée APRÈS une demande de dossier (Mimmo a demandé l'adresse) garde le
  module. `selectionDocumentMission` : M17 = pack Faisabilité + Dossier banque (1 190 jetons) ; M18 = Brochure + ses
  prérequis obligatoires M01 M03 M06 (770 jetons) ; un module non cochable ici (service absent) n'est pas ajouté et la
  raison est dite au modèle. `demandeDocumentDuTour` : point d'entrée d'index.ts ; **null si l'interrupteur est éteint
  ou si l'outil n'est pas offert dans ce mode (quick)** → comportement d'avant.
- `index.ts` (runOrchestrator), AVANT :
```ts
  let toolsDuTour = intentionMission.mission
    ? availableTools.filter((tool) => OUTILS_CADRAGE_MISSION.has(tool.name))
    : tools;
```
  APRÈS :
```ts
  const precedentUtilisateur = [...params.messages].reverse().filter((message) => message.role === 'user')[1];
  const documentMission = !intentionMission.mission && !consigneMission ? demandeDocumentDuTour({
    message: userText, messageUtilisateurPrecedent: precedentUtilisateur ? extractText(precedentUtilisateur.content) : null,
    texteAssistantPrecedent, outilsDisponibles: availableTools.map((tool) => tool.name), lire: (k) => Deno.env.get(k),
  }) : null;
  (ctx as unknown as Record<string, unknown>)[CLE_DOCUMENT_MISSION] = documentMission ? documentMission.modules : null;
  // (phase 2 : repriseMission, voir plus bas)
  let toolsDuTour = intentionMission.mission
    ? availableTools.filter((tool) => OUTILS_CADRAGE_MISSION.has(tool.name))
    : documentMission || repriseMission ? availableTools.filter((tool) => OUTILS_DOCUMENT_MISSION.has(tool.name))
    : tools;
```
  et : consigne du tour `consigneDocumentMission` (partie variable du prompt, aucun golden), premier tour IMPOSÉ
  (`toolChoice: forcerDocument ? { type: 'tool', name: OUTIL_DOCUMENT_MISSION } : forcerMission ? …`), recherche web
  coupée pour ce tour. Le module demandé est posé dans le contexte du tour (`mission_carte_document`), jamais dans
  l'entrée du modèle.
- `agent/mission-carte.ts`, opération « proposer » (simulation et réel), AVANT :
```ts
    const selection = operation === 'devis' && Array.isArray(input.modules)
      ? input.modules.filter((x): x is string => typeof x === 'string')
      : selectionDuPack(typeof input.pack === 'string' && packMission(input.pack) ? input.pack : PACK_PAR_DEFAUT);
```
  APRÈS :
```ts
    const documents = operation === 'proposer' ? documentsDuContexte(ctx.mission_carte_document) : [];
    const doc = documents.length ? selectionDocumentMission(documents, impossibles) : null;
    const selection = operation === 'devis' && Array.isArray(input.modules)
      ? input.modules.filter((x): x is string => typeof x === 'string')
      : doc ? doc.selection
      : selectionDuPack(typeof input.pack === 'string' && packMission(input.pack) ? input.pack : PACK_PAR_DEFAUT);
```
  « devis » et « valider » ignorent ce contexte (sélection de l'utilisateur seule).
- Description et schéma de l'outil **inchangés** (goldens inchangés). `missionCartePertinente` inchangée.
- Le test EXISTANT `mission-carte-interrupteur.test.ts` limite à 8 les lignes de code d'index.ts qui citent la mission
  à la carte : la logique est dans `document-mission.ts` et index.ts n'emploie que ses noms (7 lignes aujourd'hui).

## 3. « Conclusion » du document : jamais une annonce de travail

Constat reproduit sur `ab40fb50` avec la structure du message réel : la « Conclusion » du panneau document
(`construireDocumentReponse`, libellé « Conclusion » de `PanneauDocument.tsx`) ne reprend pas l'annonce quand le texte
est séparé proprement, mais elle reprend alors la liste brute du moteur sous « 5. Verdict, limites et première action »
(pas une conclusion non plus) ; l'annonce, elle, passe dès que `sansBrouillonOutils` s'arrête sur un segment qu'il ne
reconnaît pas (« Parcelle trouvée. Je passe maintenant à l'étude de marché. », « Je lance les analyses suivantes : … »,
annonce suivie de « Voici le rapport : » sur la même ligne, annonce collée à un titre « …marché.## Périmètre » qui,
en plus, faisait disparaître ce titre). Je n'ai pas pu rejouer le texte exact reçu par le navigateur pendant l'essai
(seul le texte enregistré est lisible) : la règle ci-dessous couvre tous ces cas.

`src/spaces/copilot/document/documentModele.ts` :
- NOUVEAU `conclusionSansAnnonce(md)` : retire les paragraphes de tête qui sont des annonces (reconnues par
  `estAnnonceAction`, ou faits seulement d'annonces, ou courts — ≤ 400 caractères, sans chiffre, gras ni tableau — et
  terminés par une annonce), puis les phrases d'annonce en tête du premier paragraphe ; '' s'il ne reste rien.
- `construireDocumentReponse`, AVANT :
```ts
  let conclusion = contenu(blocs[0]);
  …
    if (!conclusion && RE_CONCLUSION.test(t) && c) { conclusion = c; continue; }
```
  APRÈS :
```ts
  let conclusion = conclusionSansAnnonce(contenu(blocs[0]));
  …
  const retenir = conclusion ? -1 : blocs.findIndex((b, i) => i > 0 && RE_RETENIR.test(b.titre ?? '') && conclusionSansAnnonce(contenu(b)));
  …
    if (i === retenir) { conclusion = conclusionSansAnnonce(c); continue; }
    if (!conclusion && retenir < 0 && RE_CONCLUSION.test(t) && conclusionSansAnnonce(c)) { conclusion = conclusionSansAnnonce(c); continue; }
```
  Même règle que la bulle (`resumeChat`) : sans conclusion de tête, « Ce qu'il faut retenir » d'abord (retirée des
  sections), sinon la première section de conclusion comme avant ; s'il ne reste que des annonces, pas d'encadré.
- `RE_JONCTION_COLLEE` coupe aussi avant un titre collé (`#{1,3}\s`) : le titre n'est plus perdu.
- Les « Voici l'analyse… » restent en tête (tests CHAT-QUALITE-1 inchangés et verts).

## 4. Tests de la phase 1

| Fichier | Résultat |
|---|---|
| NOUVEAU `copilot-chat/agent/banque-declenchement-1.test.ts` | **14/14** : « Prépare-moi un dossier banque pour <adresse> » → M17 (et 4 variantes) ; « fais-moi une brochure » → M18 ; plaquette commerciale → M18, pack plaquette VIS-16 → rien ; 8 questions qui parlent de banque sans demander de dossier → rien ; validation → rien ; suite après l'adresse ; outil réel « proposer » : M17 coché, M17 à 0, **1 190 jetons** ; M18 : **770 jetons** même si le modèle passe un pack ; sans document : pack Faisabilité comme avant ; M17 impossible ici : non coché, raison dite ; « devis » ignore le contexte ; interrupteur éteint / mode quick : rien ; câblage d'index.ts |
| NOUVEAU `src/spaces/copilot/document/conclusionSansAnnonce.test.ts` | **5/5** (structure du message du 09/12 : Conclusion = « Ce qu'il faut retenir » ; annonces que l'ancien filtre laissait passer ; rien que des annonces → pas d'encadré ; comportement d'avant) |
| `documentModele.test`, `chatQualite1.test`, `chatFiabilite2.test` (existants) | verts (27/27 avec le nouveau fichier) |

---

# PHASE 2 — essai réel du 09/12 (~08:18 UTC) : M13 remboursé, M17 annulé, 813 logements sur une résidence

Relu en base (SELECT) : mission `bb9c2d18…`, 8 modules, 1 190 jetons réservés, 881 débités. M01 M03 M04 M05 M06 M18
livrés ; **M13 remboursé** (« aucune vente d'appartement NEUF dans l'étude de marché DVF ») ; **M17 retiré**
(« Dépend de M13 »). Bloc `etude_marche` de M05 : segment neuf = **3 ventes, motif « moins de 5, aucune médiane
publiée »** ; « Neuf, appartements : 3 vente(s) sur 2 km, 24 mois ». Bâti de la parcelle (vue
`v_parcelles_constructibilite`) : **8 bâtiments, 5 424 m² d'emprise sur 36 983 m² (14,7 %)** ; requête du serveur par
la vue : 11 ms (EXPLAIN ANALYZE), SELECT accordé au rôle service_role.

## 5. Prix du neuf : « élargir puis demander » (décision d'Albé)

Seuil : **5 ventes** = `SEUILS.mediane` du moteur `etudeMarche.ts` (aucune médiane publiée en dessous) = `MIN_VENTES_NEUF`
de `banque-marche-neuf-1` (lu, non modifié ; test d'égalité). Paliers : étude M05 (2 km, 24 mois) → 5 km, 36 mois →
commune entière, 60 mois (`dvf-comparables-v1` ne lit que les ventes de la commune du bien : un rayon de 50 km revient
à la commune). Toujours appartements neufs (VEFA), jamais l'ancien, jamais de coefficient.

Mécanisme réutilisé : **l'attente de l'agent autonome** (`agent_missions.statut = 'attente_utilisateur'`,
`question_en_attente`, `attente_depuis`, tick qui ne reprend une mission en attente qu'après 72 h — migration
`20261030_agent_autonome.sql` — exactement ce que fait `agent/depot.ts`). Aucune migration, grille et prix inchangés.

- `_shared/mission-carte/execution.ts` : NOUVEAU `SaisieRequise`, `Prealable`, `ParametresExecution.prealables` /
  `saisies`, `ContexteExecution.prealable`, `RapportExecution.statut = 'en_attente_saisie'` (+ `saisie`, `enAttente`),
  `PortFacturationMission.mettreEnAttente?` (facultative), `reprendreMission`. Un préalable s'exécute AVANT `demarrer`
  (aucun effet de facturation). S'il lève `SaisieRequise` : le module et ses dépendants **ne démarrent pas** (aucun
  débit, aucun remboursement), les modules indépendants continuent (M18), puis le port met la mission en attente au
  lieu de la clore ; le récapitulatif est provisoire (rien n'est rendu : la réservation reste posée). Sans préalable,
  ou sans `mettreEnAttente`, comportement d'avant (tests existants verts). Boucle, AVANT : `const ex = p.executeurs[code]; await p.port.demarrer(code);`
  APRÈS : dépendant d'un module en attente → en attente ; préalable → `SaisieRequise` = attente, autre erreur = panne
  (démarré puis échec, comme avant) ; fin : `mettreEnAttente` au lieu de `cloturer` s'il y a une attente.
- `_shared/mission-carte/port-supabase.ts` : `mettreEnAttente` (UPDATE `agent_missions` : `attente_utilisateur`,
  question, `etat.mission_carte_reprise` = devis + résultats livrés + donnée attendue, bail levé ; conditionné à
  `statut = en_cours`) ; `PortFacturationSupabase.rattacher(db, { userId })` (mission à la carte en attente la plus
  récente → `en_cours` + bail 15 min, conditionné à `attente_utilisateur` : une seule reprise ; relit les lignes).
- `_shared/mission-carte/recapitulatif.ts` : carte « Mission en attente de votre réponse » (question, constats,
  modules en attente, débité à ce stade, 72 h).
- NOUVEAU `copilot-chat/agent/mission-carte-saisie.ts` : `prealableM13` (paliers ; prix saisi HT en reprise),
  `lirePrixSaisi` (« 7 500 € HT/m² » ; TTC, code postal, nombre nu → refusés), `repriseDuTour` (interrupteur allumé,
  outil offert, message précédent de Mimmo posant la question du prix de vente HT au m², prix lu dans le message),
  consigne du tour de reprise.
- `agent/mission-carte-reels.ts` : M13 prend le prix du préalable (`basePrixVente: 'HT'`, provenance `utilisateur`
  si saisi ; périmètre élargi dit dans l'avertissement) ; `prealablesReels` ; `dependancesReelles` fournit
  `prealables` et `rattacher`.
- `agent/mission-carte.ts` : « valider » passe les préalables ; rapport en attente → sortie `en_attente: true`, consigne
  « pose la question telle quelle, n'invente aucun prix » ; **reprise** : opération « valider » sans validation mais
  avec le prix posé par le serveur (`mission_carte_reprise`) → `rattacher` → `reprendreMission` (M13 puis M17) → clôture.
- `index.ts` : `repriseMission = repriseDuTour(…)` posé dans le contexte du tour ; même chemin que la phase 1 (outil
  seul, appel imposé, consigne). Fusion d'essai avec `banque-chat-prep-1` : sans conflit.
- Site : `agentLogique.ts` `peutRepondre` exclut une mission à la carte en attente (`attendReponseDansLeChat`) ;
  `PanneauMissions.tsx` affiche « répondez dans la conversation de la mission » (le bouton « Répondre et reprendre »
  appellerait `agent_mission_repondre` : statut `en_cours` sans bail, puis clôture et remboursement par le tick).

Limites (décrites, non faites — elles demandent une migration, interdite ici) :
- les MODULES en attente restent `en_attente` (non démarrés) : la table accepte `attente_utilisateur` pour un module,
  mais aucune RPC ne l'y met ; besoin : `mission_module_attendre(p_module_id, p_question)` ;
- sans réponse sous 72 h, le tick clôt la mission : modules non démarrés remboursés (aucune perte pour l'utilisateur) ;
- la reprise n'est déclenchée que si le message précédent de Mimmo contient « prix de vente … HT … m² » (la consigne
  impose de poser la question telle quelle) ; sinon l'utilisateur doit reformuler. Un champ de saisie sur la carte (action
  `mimmoza-action` lue par le serveur) serait plus sûr : chantier de site ;
- pendant l'attente, une autre mission à la carte est refusée (index « une seule mission active ») ;
- jusqu'à 2 appels DVF de plus dans M13 (délai du module 40 s inchangé).

## 6. Terrain déjà bâti (décision d'Albé)

- Source : vue `v_parcelles_constructibilite` (`cadastre_parcelles` × `cadastre_batiments`, déjà en base) : emprise
  bâtie et taux d'occupation. **Nombre de bâtiments non lu** : la vue ne le donne pas et PostgREST ne fait pas
  l'intersection spatiale ; besoin : une RPC (migration).
- Seuil `terrainBati` : **emprise ≥ 200 m², ou ≥ 10 % de la parcelle dès 20 m²**. 20 m² : en dessous, une construction
  nouvelle relève d'une déclaration préalable (code de l'urbanisme, art. R*421-9) — abris, annexes, recouvrements de
  bord des contours ; 10 % : un pavillon de 80 m² sur 800 m² compte ; 200 m² : un immeuble sur une très grande unité
  foncière compte même sous 10 %. Saint-Cloud : 5 424 m², 14,7 % → bâti.
- M01 : ligne « Bâti existant : emprise bâtie … — terrain déjà construit » (lecture en erreur : « non vérifié », jamais
  bloquant). M06 : titre « Programme et faisabilité — **terrain bâti — plafond théorique, ne représente pas un projet** »,
  encadré « Terrain déjà construit : précisez le projet (démolition, surélévation, extension, réhabilitation…) »,
  `donnees.terrain_bati`. M18 : **pas de brochure** tirée du plafond (panne avant affichage → 0 jeton, raison dite).
  M13 : avertissement « bilan calculé sur le plafond théorique d'un terrain nu ». Message de l'outil : le chat doit
  dire « Terrain déjà construit : précisez le projet ».
- **À décider** : M17 (dossier banque) sur un terrain bâti reste produit, avec l'avertissement du bilan ; le bloquer
  comme M18 est une ligne (`brochureSurTerrainBati` appliqué à M17).

## 7. « L'espace de travail n'est pas disponible sur cette page »

Source : `src/spaces/copilot/rendu/composants/GrilleLivrables.tsx` (repli de `nonOuvert`). Les cartes de livrables
d'une mission à la carte (`<mission>-M01`, `document-navigateur:<type>:<mission>`) ne sont ni des fichiers ni des
livrables de projet : leur résultat est déjà affiché dans la réponse. Sur /mimmozia, aucun espace de travail n'écoute
`mimmoza:workspace:ouvrir` (écouteur seulement si `showStudioDraft`) et, sans projet, l'action « ouvrir_livrable »
n'est pas envoyable : la grille affichait la phrase d'erreur. Correctif simple : NOUVEAU `rendu/livrablesMission.ts`,
et dans `nonOuvert`, AVANT : `const t = messageVersOrchestrateur(…)` ; APRÈS :
```ts
    const noteMission = noteLivrableMission(l);
    if (noteMission) { setNote(noteMission); return; }
    const t = messageVersOrchestrateur(…)
```
→ « « Identification foncière et cadastre » est affiché plus haut dans cette réponse, avec les autres résultats de la
mission. » ; M17 / M18 : « se télécharge en PDF ou en Word avec les boutons « Dossier banque » et « Brochure » sous la
dernière réponse ». Non fait : faire défiler jusqu'au résultat ; vérifier le cas d'une page AVEC espace de travail
(Studio), où le type « document » est pris par l'espace de travail.

## 8. Tests de la phase 2

| Fichier | Résultat |
|---|---|
| NOUVEAU `copilot-chat/agent/banque-declenchement-1-phase2.test.ts` | **13/13** : seuil = `SEUILS.mediane`, paliers ; palier 5 km/36 mois retenu ; insuffisant partout → `SaisieRequise` (3 appels DVF, jamais l'ancien) ; prix saisi → HT, aucun appel ; lecture du prix ; `repriseDuTour` ; **bout en bout sur faux client Supabase** : attente (mission `attente_utilisateur`, M13/M17 non démarrés, 0 remboursé, pas de clôture, carte valide) puis reprise « 7 500 € HT/m² » → M13 et M17 livrés, mission close, seconde reprise refusée ; neuf trouvé au palier commune → tout livré dans le tour ; sans préalables → comportement d'avant ; seuil bâti ; lecture de la vue ; terrain bâti (M01, M06, M18 non produite à 0) ; terrain nu (brochure produite) |
| NOUVEAU `src/spaces/copilot/rendu/livrablesMission.test.ts` | **2/2** (phrase utile ; préfixe = celui du serveur ; panneau : pas de « Répondre et reprendre » pour une mission à la carte, inchangé pour les autres) |
| Site ciblé (`agentLogique`, `projet3DMission`, `briefCreatif`, `vis21UneSeuleAction`, `brochure`, `missionCarte3`, `configurateur`, `livrablesMission`) | **73/73** |

## 9. Contrôles d'ensemble (branche complète, VM, Node 22.23)

| Contrôle | Résultat |
|---|---|
| Goldens SANS régénération (`MAJ_GOLDEN` non défini) | registre **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** |
| Banc de fiabilité | **67 cas — 63 vert(s), 1 rouge(s)** (FIA-A06 seul), 0 régression |
| Suite serveur (260 fichiers, un processus par fichier, 25 s) | **1 846 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 dont conception-c9, extractionPdf, agent-action-envoyer-v1, interior-architect-v1 ×4) ; `allegement-deploiement` 4/4 et `taille-deploiement` 5/5 relancés seuls (85 s) |
| `securite-p0-bilan`, `mission-carte-interrupteur` | 7/7, 3/3 |
| tsc copilot-chat (`tsconfig.index.json`) et avec les 2 tests nouveaux | **0 erreur** |
| tsc site ciblé (fichiers modifiés + tests) | 0 erreur (projet complet > 175 s dans la VM : à relancer sous Windows) |
| Copie compacte | `preparer-deploiement` puis `--verifier` (0 écart) ; **226 fichiers, 3 294 475 octets** < 4 000 000 (`taille-fonction` code 0) |
| Fichiers des branches `banque-*` (18 branches lues) | seul recoupement : `copilot-chat/index.ts` avec `banque-chat-prep-1` (hunks distincts, fusion d'essai sans conflit). Aucun autre fichier touché |

Non exécutés : ESLint, `npm test` complet du site, essai réel.

## 10. Fonctions et éléments à redéployer

1. **`copilot-chat`** (phases 1 et 2 : déclenchement, attente / reprise, bâti).
2. **Site** (Vercel) : `documentModele.ts` (Conclusion), `GrilleLivrables.tsx` + `livrablesMission.ts`,
   `agentLogique.ts` + `PanneauMissions.tsx`.
Aucune migration. `dvf-comparables-v1` inchangée. Interrupteur `COPILOT_MISSION_CARTE` : déjà posé.

## 11. Commandes PowerShell (Albé)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -4 banque-declenchement-1
git diff --stat mpp-integration-17 banque-declenchement-1
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-bd1 banque-declenchement-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-bd1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-bd1
node --version   # 22.18 ou plus
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/banque-declenchement-1.test.ts supabase/functions/copilot-chat/agent/banque-declenchement-1-phase2.test.ts supabase/functions/copilot-chat/agent/mission-carte-reel.test.ts supabase/functions/copilot-chat/agent/mission-carte-interrupteur.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts supabase/functions/_shared/mission-carte/execution.test.ts supabase/functions/_shared/mission-carte/port-supabase.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/document/conclusionSansAnnonce.test.ts src/spaces/copilot/document/documentModele.test.ts src/spaces/copilot/document/chatQualite1.test.ts src/spaces/copilot/document/chatFiabilite2.test.ts src/spaces/copilot/rendu/livrablesMission.test.ts src/spaces/copilot/agent/agentLogique.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
npx tsc -p tsconfig.app.json --noEmit
npm test
```
Déploiement (seulement sur décision d'Albé) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-bd1
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/preparer-deploiement.mjs copilot-chat --verifier }
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
# puis le site : fusion dans la branche d'intégration et déploiement Vercel habituel
```
Essais réels (connecté, compte de test) :
1. Nouvelle conversation : « Prépare-moi un dossier banque pour <adresse réelle> » → configurateur, M17 « Dossier
   banque » coché à 0 €, total 1 190 jetons ; « fais-moi une brochure pour <adresse> » → M18, 770 jetons ;
   « Quel taux ma banque peut-elle me proposer ? » → pas de configurateur.
2. Valider la mission sur une adresse sans VEFA proche : carte « Mission en attente de votre réponse », M13 et M17
   « en attente » ; répondre « 7 500 € HT/m² » → M13 puis M17 livrés, carte « Dossier de financement — prêt ».
   Contrôle (lecture seule) : `select statut, question_en_attente, jetons_reserves, jetons_consommes from public.agent_missions where type = 'mission_carte' order by cree_le desc limit 2;`
3. Adresse d'une résidence existante : M01 « terrain déjà construit », M06 « terrain bâti — plafond théorique »,
   brochure non produite (0 jeton), le chat demande de préciser le projet.
4. Cliquer la carte « Identification foncière et cadastre » : « … est affiché plus haut dans cette réponse ».
Retour arrière : redéployer `copilot-chat` depuis un worktree de `ab40fb50` (mêmes commandes) ; site : version d'avant.
Ménage : `cmd /c rmdir ..\mimmoza-front-v2-bd1\node_modules` puis `git worktree remove ..\mimmoza-front-v2-bd1`.

## 12. Décisions restant à Albé

1. M17 sur terrain bâti : produit avec avertissement (aujourd'hui) ou bloqué comme M18.
2. Migration « attente d'un module » (`mission_module_attendre`) et RPC de lecture du bâti avec nombre de bâtiments.
3. Champ de saisie du prix sur la carte de la mission (plus sûr que la détection dans le texte).

## 13. Récapitulatif pour Codex

```text
BANQUE-DECLENCHEMENT-1 (Mimmoza, dépôt mimmoza-front-v2) — branche banque-declenchement-1 depuis mpp-integration-17
ab40fb50. Commits b48de68e (phase 1), 8ae0a53b (phase 2), journal. Rien poussé, déployé ni migré ; goldens non régénérés ;
aucun test existant modifié.
PHASE 1 — CAUSE (base, 09/12 08:02 et 08:05 UTC) : mission_carte n'était offert que si RE_MISSION (mission, pack,
  faisabilité, devis, configurateur, à la carte, dossier complet) reconnaissait le message : « dossier banque » non ; et
  « proposer » ne coche qu'un pack (M17 jamais coché, essai de 08:05).
  CORRECTIF : agent/document-mission.ts (detecterDocumentMission, suiteDocumentMission, selectionDocumentMission :
  M17 = pack Faisabilité + M17 = 1190 jetons ; M18 = M01 M03 M06 M18 = 770 ; demandeDocumentDuTour : null si
  COPILOT_MISSION_CARTE éteint ou outil absent du mode). index.ts : outil mission_carte seul, appel imposé au 1er
  tour, module posé dans le contexte du tour (mission_carte_document). mission-carte.ts : « proposer » coche le document.
  documentModele.ts : conclusionSansAnnonce ; sans conclusion de tête, « Ce qu'il faut retenir » ; titre collé gardé.
PHASE 2 — essai 09/12 08:18 : M13 remboursé (3 VEFA < 5), M17 retiré ; 813 logements sur une parcelle bâtie
  (5 424 m², 14,7 %) ; « espace de travail non disponible ».
  CORRECTIFS : execution.ts (SaisieRequise, préalables avant démarrage, statut en_attente_saisie, reprendreMission),
  port-supabase.ts (mettreEnAttente = agent_missions attente_utilisateur + etat.mission_carte_reprise ; rattacher),
  recapitulatif.ts (carte « Mission en attente de votre réponse »), agent/mission-carte-saisie.ts (prealableM13 :
  M05 2 km/24 mois → 5 km/36 mois → commune/60 mois, seuil 5 = SEUILS.mediane = MIN_VENTES_NEUF ; sinon question du
  prix HT ; lirePrixSaisi ; repriseDuTour ; bâti : v_parcelles_constructibilite, seuil ≥ 200 m² ou ≥ 10 % dès 20 m² ;
  M18 non produite sur terrain bâti), mission-carte-reels.ts (M01 bâti, M06 « terrain bâti — plafond théorique, ne
  représente pas un projet », M13 prix du préalable, HT si saisi), mission-carte.ts (attente, reprise via « valider » +
  prix lu par le serveur), index.ts (repriseMission). Site : livrablesMission.ts + GrilleLivrables.tsx (phrase utile),
  agentLogique.ts + PanneauMissions.tsx (réponse d'une mission à la carte dans la conversation).
TESTS : banque-declenchement-1 14/14, phase2 13/13, conclusionSansAnnonce 5/5, livrablesMission 2/2 ; goldens 17/11/11/4/10
  sans régénération ; banc 67 cas, 63 verts, 1 rouge (FIA-A06), 0 régression ; serveur 260 fichiers 1846 ok + 16 échecs
  d'environnement connus ; tsc copilot-chat 0 ; copie compacte 3 294 475 o < 4 Mo.
RECOUPEMENT : index.ts aussi modifié par banque-chat-prep-1 (fusion d'essai sans conflit).
À REDÉPLOYER (sur décision) : copilot-chat ; site (Vercel). Aucune migration.
LIMITES : modules en attente restent « en_attente » (pas de RPC d'attente de module) ; 72 h puis clôture et
  remboursement ; reprise détectée seulement après la question du prix HT ; nombre de bâtiments non lu ; M17 sur
  terrain bâti à décider.
```

---

# PHASE 3 — décisions d'Albé du 09/12 (terrain bâti bloquant, champ de saisie, reprise déterministe)

Commits : `662aabf5` (migration à décider + scripts SQL), `61f52194` (code et tests), puis ce journal.

## 14. Terrain bâti : M13 et M17 bloqués jusqu'à la précision du projet

- `agent/mission-carte-saisie.ts`, `prealableM13`, AVANT : prix du neuf directement. APRÈS (en tête) :
```ts
    const m06 = obj(c.livres.get('M06')?.donnees);
    if (m06.terrain_bati === true && m06.programme_confirme !== true) {
      const incomplet = typeof c.saisies[CHAMP_PROJET_BATI] === 'string' ? String(c.saisies[CHAMP_PROJET_BATI]) : null;
      throw new SaisieRequise({ code: c.ligne.code, champ: CHAMP_PROJET_BATI, question: QUESTION_PROJET_BATI, explication: explicationProjetBati(incomplet) });
    }
```
  Question : « Le terrain est déjà construit : précisez le projet — démolition-reconstruction, surélévation, extension,
  ou programme (nombre de logements ou surface de plancher) ? ». M13 ne démarre pas ; M17, qui dépend de M13, attend
  avec lui (mécanisme de la phase 2) ; **rien n'est débité ni remboursé** pour eux. M18 reste non produite (phase 2).
- Réponse : `lireProjetBati` → démolition-reconstruction (SDP du plafond, terrain nu après démolition ; avertissement
  « coût de démolition NON compté au bilan ») ; surélévation / extension AVEC surface (ou logements) créée ; programme
  saisi (logements → SDP par les défauts du moteur : 62 m² SHAB par logement, ratio SHAB/SDP 0,85). Surélévation ou
  extension SANS chiffre → la mission reste en attente, question reposée (« indiquez la surface de plancher créée »).
- Reprise (`mission-carte.ts`, `reprendreReel`) : `programmeConfirme(M06, projet)` REMPLACE le résultat de M06 (SDP du
  projet, SHAB et logements recalculés par `entreesDepuisProgramme`, le même moteur que M17 vérifie : test), puis M13
  (avec, au besoin, la question du prix du neuf : deux attentes successives, réponses gardées dans
  `etat.mission_carte_reprise.saisies`), puis M17. Avertissement du bilan : « projet confirmé par l'utilisateur : … ».
  M06 n'est pas re-débité (déjà livré) ; seul son contenu transmis en aval change.

## 15. Champ de saisie sur la carte, reprise déterministe

- Contrat (`_shared/conversation/blocs.ts`) : nouvelle action `repondre_mission` (`NOMS_ACTION`, `LIBELLES_ACTION`
  « Envoyer ma réponse »). Aucun nouveau type de bloc (le test existant des 15 types reste vert) : la carte d'attente
  (`recapitulatif.ts`) ajoute un bloc `action` existant portant `repondre_mission` { champ, saisie, question }.
- Site : `BlocActions.tsx` rend `repondre_mission` en champ de saisie (NOUVEAU `composants/ReponseMission.tsx`,
  module pur `rendu/reponseMission.ts`, style `.mzr-champ`) : prix (1 000 à 50 000 € HT/m²) ou texte du projet ; envoi
  « Ma réponse : 7 500 € HT/m² » + bloc ```mimmoza-action``` (projet de repli `mission-sans-projet`, comme la validation).
- Serveur : `repriseDuTour` (asynchrone) — AVANT : prix dans le message + texte précédent de Mimmo contenant « prix
  de vente … HT … m² ». APRÈS : (1) action `repondre_mission` du message (carte) ; (2) sinon, valeur lue dans le
  message (prix ou projet) ET mission de l'utilisateur en attente de CE champ, lue en base (`lireAttenteMission`,
  lecture faite seulement si une valeur est lue). Index.ts :
```ts
    ? await repriseDuTour({
      message: userText, outilsDisponibles: availableTools.map((tool) => tool.name), lire: (k) => Deno.env.get(k),
      lireAttente: () => lireAttenteMission(getAdmin(), auth?.userId ?? null),
    })
```
  `PortFacturationSupabase.rattacher` vérifie le champ attendu et, depuis la carte, la mission visée (`cle_mission`) :
  une carte périmée ou une réponse à une autre question ne reprend rien. Réponse illisible : « Réponse non comprise »,
  la mission reste en attente. `reponse-blocs.ts consigneAction` : consigne propre à `repondre_mission` (aucun projet
  exigé).
- Transparence : le test `banque-declenchement-1-phase2.test.ts` n° 6, écrit par CE lot en phase 2, décrivait l'ancienne
  détection (texte précédent de Mimmo) rejetée par la décision 2 ; il a été adapté à la détection déterministe. Aucun
  test d'avant ce lot n'a été modifié.

## 16. Migration À DÉCIDER : `mission_module_attendre`

Fichiers (hors de `supabase/migrations`, NON appliqués) :
`supabase/migrations_a_decider/20261209120000_bd1_mission_module_attendre.sql`, `….verification.sql`, `….rollback.sql`.
- Fonction `mission_module_attendre(p_module_id, p_question)` : service_role seulement ; mission à la carte réservée
  (`en_cours` ou `attente_utilisateur`) ; module `devis` | `en_attente` → `attente_utilisateur` (raison = question),
  idempotente ; refus pour un module démarré ou réglé. Aucun débit, aucun remboursement. `mission_module_demarrer`
  accepte déjà ce statut ; `mission_carte_cloturer` rembourse un module en attente non montré.
- Retour arrière : modules en attente → `en_attente`, puis suppression de la fonction.
- **Le code marche AVANT et APRÈS** : `mettreEnAttente` appelle la fonction pour chaque module en attente ; en cas
  d'erreur (fonction absente avant la migration), `attenteModules = 'indisponible'`, rien n'est remonté, les modules
  restent `en_attente` (phase 2). Testé des deux côtés (faux client avec et sans la fonction).
- **Exécution réelle sur PostgreSQL 16 jetable** (espace de travail cloud, jamais Supabase) :
  `bash supabase/scripts/bd1_bouchon/run.sh` (base : bouchons MC-0b et MC-3, agent_autonome, MC-0, MC-0b, grille
  2026-12-b) : fonction absente avant ; migration ×2 ; vérification (service_role oui, anon et authenticated non) ;
  `bd1_scenarios.sql` → **BD1_SCENARIOS_OK** (refus avant réservation, refus pour un client authentifié, M13 et M17 en
  attente sans débit ni remboursement, refus sur un module livré, solde inchangé pendant l'attente, reprise : M13
  débité 309, M17 0, mission close à 1 190 ; sans réponse : clôture, M13 remboursé 309, 881 consommés) ; retour
  arrière ×2 → **schéma identique à l'avant** ; re-migration OK ; `bd1_retour_donnees.sql` puis retour arrière : le
  module en attente redevient `en_attente`.
- Application (sur décision d'Albé, après le déploiement de copilot-chat) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
Copy-Item supabase\migrations_a_decider\20261209120000_bd1_mission_module_attendre.sql supabase\migrations\
npx supabase migration list --linked      # db push applique TOUTES les migrations en attente : vérifier la liste
npx supabase db push --linked
# puis, dans l'éditeur SQL : supabase\migrations_a_decider\20261209120000_bd1_mission_module_attendre.verification.sql
# retour arrière : supabase\migrations_a_decider\20261209120000_bd1_mission_module_attendre.rollback.sql (éditeur SQL)
```

## 17. Contrôles (branche complète)

| Contrôle | Résultat |
|---|---|
| NOUVEAU `copilot-chat/agent/banque-declenchement-1-phase3.test.ts` | **10/10** (lecture du projet ; programme confirmé cohérent avec M17 ; réponse de la carte ; chat déterministe et lecture en base seulement si une valeur est lue ; lecture de l'attente ; terrain bâti : M13/M17 en attente sans débit, carte avec champ, « surélévation » incomplète reposée, « 40 logements » → livrés ; bâti puis prix : deux attentes puis tout livré ; réponse illisible et mauvais champ ; port Supabase AVANT et APRÈS la migration) |
| NOUVEAU `src/spaces/copilot/rendu/reponseMission.test.ts` | **3/3** (aller-retour carte → serveur) |
| Goldens SANS régénération | registre 17/17, urbanisme 11/11, mission-carte 11/11, registre-integration 4/4, faisabilité allumée 10/10 |
| Banc de fiabilité | **67 cas — 63 vert(s), 1 rouge(s)** (FIA-A06), 0 régression |
| Suite serveur (261 fichiers) | **1 856 réussis, 16 échecs** = les 16 d'environnement connus ; `allegement-deploiement` 4/4, `taille-deploiement` 5/5 (relancés seuls) ; `blocs.test` 12/12 |
| Site ciblé (rendu, composants, documents, agentLogique ; puis tests qui importent le contrat) | 102/102 et 36/36 |
| tsc copilot-chat (+ 3 tests du lot) ; tsc site ciblé | **0 erreur** ; 0 erreur |
| Copie compacte | 226 fichiers, **3 302 762 octets** < 4 000 000 ; `--verifier` 0 écart |
| SQL (PostgreSQL 16 jetable) | BD1_SCENARIOS_OK ; retour arrière, schéma identique |
| Fichiers des branches `banque-*` | seul recoupement toujours `copilot-chat/index.ts` (`banque-chat-prep-1`) : fusion d'essai sans conflit |

## 18. À redéployer, et ordre

1. **`copilot-chat`** (phases 1 à 3).
2. **Site** (Vercel) : en plus des fichiers des phases 1 et 2, `BlocActions.tsx`, `ReponseMission.tsx`,
   `reponseMission.ts`, `rendu.css` (et le contrat partagé `_shared/conversation/blocs.ts`). Déployer le site AVANT
   ou AVEC copilot-chat : un ancien site recevant un bloc `action` `repondre_mission` le refuse au validateur
   (`bloc_invalide`, la carte texte et la réponse dans le chat restent possibles).
3. **Migration à décider** (§ 16), après copilot-chat ; facultative (sans elle, comportement de la phase 2).

Limites restantes : nombre de bâtiments non lu (RPC à écrire) ; coût de démolition non compté (à saisir par
l'utilisateur, non prévu dans la réponse) ; une surélévation est chiffrée sur la SEULE surface créée, sans
reprise du bâti existant ; la reprise vise la mission en attente la plus récente de l'utilisateur.

## 19. Récapitulatif pour Codex (phase 3)

```text
BANQUE-DECLENCHEMENT-1 PHASE 3 (Mimmoza, mimmoza-front-v2, branche banque-declenchement-1) — commits 662aabf5
(migration à décider + SQL), 61f52194 (code, tests), journal. Rien poussé, déployé ni appliqué.
1. Terrain bâti : prealableM13 lève SaisieRequise(champ projet_terrain_bati) tant que M06.programme_confirme n'est pas
   posé → M13 et M17 en attente, 0 débit. Réponse lireProjetBati (démolition-reconstruction | surélévation/extension
   + SDP ou logements | programme) ; reprendreReel remplace M06 par programmeConfirme (entreesDepuisProgramme, cohérent
   avec programmeDeLaMission de M17) puis reprend M13 (et la question du prix si besoin) et M17 ; réponses cumulées
   dans etat.mission_carte_reprise.saisies.
2. Carte : action repondre_mission (blocs.ts) dans un bloc « action » de la carte d'attente ; BlocActions.tsx →
   ReponseMission.tsx (champ, envoi encoderAction) ; reponseDeLaCarte côté serveur. Chat : repriseDuTour asynchrone et
   déterministe (valeur lue + lireAttenteMission en base) ; rattacher filtre champ et cle_mission ; réponse illisible
   → question reposée.
3. Migration à décider supabase/migrations_a_decider/20261209120000_bd1_mission_module_attendre.sql (+ .verification,
   .rollback) : mission_module_attendre (devis|en_attente → attente_utilisateur, service_role). Code compatible avant
   (erreur détectée, attenteModules='indisponible') et après. PostgreSQL 16 jetable : BD1_SCENARIOS_OK, retour arrière
   schéma identique (supabase/scripts/bd1_bouchon/run.sh).
Tests : phase3 10/10, reponseMission 3/3 ; goldens sans régénération ; banc 63/1 (FIA-A06) ; serveur 1856 ok + 16
échecs d'environnement ; tsc 0 ; copie compacte 3 302 762 o. Test de phase 2 de ce lot adapté (n° 6).
À redéployer : copilot-chat, site (contrat + carte) ; migration facultative après décision.
```
