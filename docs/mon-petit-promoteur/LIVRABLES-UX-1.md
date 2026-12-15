# LIVRABLES-UX-1 — boutons des livrables de la mission à la carte, et cohérence des chiffres (15/12/2026)

Branche `livrables-ux-1`, partie de `mep-40-essai` (9a918f9a = PRODUCTION, MEP 40). Aucun push, aucun déploiement, aucune
migration, aucune écriture Supabase (lectures SELECT seulement, projet fwvrqngbafqdaekbdfnm, 15/12 vers 18 h).

Constat d'Albé (15/12, 17:56), mission à la carte Ascain AI0001 + AI0002 (M01 M03 M04 M05 M06 M07 M13, 1 680 jetons,
5 200 € HT/m², foncier 100 000 €) : « quand je clique ça ne s'ouvre pas. J'ai plusieurs boutons mais ils sont inutiles ».

## 0. Ce que la base dit (SELECT)

| Objet | Constat |
|---|---|
| Mission `a4f9f4c4…` (`mc-115bed65…`), conversation `b7e84827…` | 7 modules livrés, 1 680 jetons débités, `rapport` = récapitulatif seulement (les blocs sont dans l'appel d'outil) |
| `copilot_tool_calls` `1dcd4dab…` (mission_carte, valider, 9,8 s) | `data.maquette_3d` PRÉSENT et bien formé (M07, proposition `m07-maquette/1`, 2 parcelles, contours MultiPolygon, 24 logements, hauteur 7 m à l'égout, emprise 40 %, recul 4 m) — la carte arrive bien au site |
| Blocs de la sortie (15) | aucun ne porte le code de son module ; « Livrables » = 7 cartes `mc-…-Mxx` |
| Synthèse d'urbanisme Ascain du 15/12 9:07 (`synthese_urbanisme`) | mixité `a_verifier`, `part_pct` null, citation p. 24 : « **à la réalisation de logements sociaux**, en application de l'article L.151-15 … » → la phrase des 60 % est coupée par le saut de page |
| Message de l'utilisateur | « Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à Ascain, **12 logements**, prix du foncier 100 000 € » (le nombre de logements n'est transmis à aucun module) |

## A. Interface (priorité, ce qu'Albé a vu) — SITE

### A2. « Ouvrir la maquette 3D » : causes

1. **Onglet figé au clic** (cause mesurée) : avec la carte RÉELLE de production, `proposerPlan` (planPropose.ts) met
   **≈ 63 s** à poser les bâtiments sur l'unité foncière (contour réuni de ≈ 60 sommets, grille de 1 m × ≈ 80 angles ×
   4 dispositions, distance au contour recalculée à chaque coin). Le calcul est synchrone : l'onglet ne répond plus,
   « ça ne s'ouvre pas ».
2. **Bouton loin du texte** : le bloc de M07 dit « Cliquez sur « Ouvrir la maquette 3D » » mais le bouton était rendu
   tout en bas de la réponse (après « Livrables » et le récapitulatif).
3. **Bouton absent de la copie d'écran d'Albé** (le texte du bouton et sa mention « Proposition indicative Mimmoza —
   2 parcelles, 24 logement(s) » n'y figurent pas) alors que la sortie le porte et que le code de MEP 40 le rend (vérifié
   avec la sortie réelle) : hypothèse la plus probable, **onglet /mimmozia ouvert avant la mise en ligne du site** (le
   serveur était à jour, le JavaScript de l'onglet ne l'était pas). Non vérifiable d'ici : **recharger la page** avant
   l'essai.

Corrections :
- `planPropose.ts` (`chercherPose`) : la distance signée au contour est 1-lipschitzienne ; une position dont un coin est
  à d < recul reste refusée pendant ⌈recul − d⌉ − 1 pas de 1 m : sautée sans calcul (même raisonnement sous la meilleure
  marge déjà trouvée). **≈ 63 s → ≈ 4 s** ; **résultat identique** (25 cas comparés octet à octet avec la version d'avant,
  dont la parcelle réelle ; 15 + 12 tests de planPropose verts).
- Bouton « Ouvrir la maquette 3D » **sous le bloc « Maquette 3D et volumétrie »** (rendu riche), plus répété en bas.
- Ouverture de la proposition extraite de MimmozIAPage (`ouvrirPropositionMission`, maquetteProposee.ts) : **test de
  bout en bout** avec la carte réelle (carte lue → événement `mimmoza:ouvrir-maquette-3d` → même chemin que l'écouteur
  → plan dessiné, meublé, gardé sur l'appareil → `/maquette-3d/<id>` relu, 16 logements placés sur 24, < 20 s).

AVANT (`planPropose.ts`, `chercherPose`) :
```ts
      for (let tx = x0; tx <= x1; tx += 1) {
        for (let ty = y0; ty <= y1; ty += 1) {
          // Coins d'abord (rapide), pourtour ensuite.
          let coins = Infinity;
          for (const r of tournes) {
            for (const c of r) coins = Math.min(coins, distanceSignee([c[0] + tx, c[1] + ty], contour));
            if (coins < recul - 1e-6) break;
          }
          if (coins < recul - 1e-6 || (meilleur && coins <= meilleur.marge + 1e-6)) continue;
```
APRÈS :
```ts
      for (let tx = x0; tx <= x1; tx += 1) {
        let sauterJusqua = -Infinity;
        for (let ty = y0; ty <= y1; ty += 1) {
          if (ty < sauterJusqua) continue;
          let coins = Infinity;
          for (const r of tournes) {
            for (const c of r) coins = Math.min(coins, distanceSignee([c[0] + tx, c[1] + ty], contour));
            if (coins < recul - 1e-6) break;
          }
          if (coins < recul - 1e-6) {
            const pas = Math.ceil(recul - 1e-6 - coins - 1e-7) - 1; // k tel que coins + k + 1e-7 < recul - 1e-6
            if (pas >= 1) sauterJusqua = ty + pas + 0.5;
            continue;
          }
          if (meilleur && coins <= meilleur.marge + 1e-6) {
            const pas = Math.ceil(meilleur.marge + 1e-6 - coins - 1e-7);
            if (pas >= 1) sauterJusqua = ty + pas - 0.5;
            continue;
          }
```

AVANT (`CopilotMessage.tsx`) :
```tsx
        <RenduRiche rendus={rendus.rendus} envoyer={onSend} preRemplir={preRemplir} />
      ...
      {cartesMaquette.length > 0 && <CopilotRenderBoundary label="Maquette 3D">
        {cartesMaquette.map((c) => <CarteMaquette3D key={c.cle} carte={c} />)}
```
APRÈS :
```tsx
        <MaquettesDuMessage.Provider value={cartesMaquette}>
        <RenduRiche rendus={rendus.rendus} envoyer={onSend} preRemplir={preRemplir} />
        </MaquettesDuMessage.Provider>
      ...
      {cartesMaquetteBas.length > 0 && <CopilotRenderBoundary label="Maquette 3D">
        {cartesMaquetteBas.map((c) => <CarteMaquette3D key={c.cle} carte={c} />)}
```
(`carteEnLigne = carteMaquetteEnLigne(rendus.rendus, cartesMaquette)` ; `cartesMaquetteBas` = les autres cartes. La 3D
préparée de `studio_preparer_3d` reste en bas, comme avant.)

AVANT (`MimmozIAPage.tsx`) :
```tsx
          const { preparerMaquetteProposee } = await import('@/spaces/visite/maquetteProposee');
          const m = preparerMaquetteProposee(entreeDepuisPropositionMission(proposition), d.panneau);
          if (!m.ok) return m.erreur;
          naviguerMaquette(m.url);
          return null;
```
APRÈS :
```tsx
          const { ouvrirPropositionMission } = await import('@/spaces/visite/maquetteProposee');
          return ouvrirPropositionMission(proposition, d.panneau, naviguerMaquette);
```

### A1. Cartes « Livrables »

Cause : un livrable de mission à la carte (`mc-<mission>-Mxx`) n'est ni un fichier ni un livrable de projet ; sur
/mimmozia aucun espace de travail ne le prend → phrase « … est affiché plus haut dans cette réponse ». Les cartes avaient
l'air de boutons sans rien faire.

Correction : chaque bloc du rendu riche est enveloppé d'un repère `data-mzr-section` (son titre). Clic sur une carte :
- **M07** (carte de maquette présente dans le message) → **ouvre la maquette 3D** (même geste que le bouton) ;
- autres modules → **défile jusqu'à la section du module dans la même réponse** et la signale 1,6 s (contour) ;
  correspondance par le titre (« Urbanisme et PLU » → « Urbanisme — … », « Bilan promoteur » → « Bilan promoteur au prix
  … ») ; section introuvable → phrase d'avant ;
- la carte DIT ce qu'elle fait : « Voir dans la réponse › », « Ouvrir la maquette 3D › », « PDF / Word : boutons sous la
  réponse » (M17 / M18) ; livrable de projet : comportement d'avant (espace de travail, orchestrateur).

AVANT (`GrilleLivrables.tsx`) :
```tsx
  const ouvrir = () => {
    if (inactif) return;
    const pris = ouvrirDansWorkspace({ genre: 'livrable', id: l.id, … });
    if (!pris) onNonOuvert(l);
  };
```
APRÈS :
```tsx
  const ouvrir = (ev: { currentTarget: HTMLElement }) => {
    if (inactif || attente) return;
    const el = ev.currentTarget;
    if (geste === 'maquette' && carteMaquette) {
      setAttente(true);
      onNote('Ouverture de la maquette 3D…');
      const prise = demanderOuvertureMaquette(carteMaquette, (m) => { setAttente(false); onNote(m); });
      if (!prise) { setAttente(false); onNote(MESSAGE_SANS_ECOUTEUR); }
      return;
    }
    if (geste === 'section') {
      if (allerALaSection(el, l.titre)) { onNote(null); return; }
      onNonOuvert(l);
      return;
    }
    const pris = ouvrirDansWorkspace({ genre: 'livrable', id: l.id, … });
    if (!pris) onNonOuvert(l);
  };
```
AVANT (`RenduRiche.tsx`, chaque bloc) :
```tsx
        <CopilotRenderBoundary key={…} label="Contenu de la réponse" fallback={…}>
          <RenduBloc bloc={b} />
        </CopilotRenderBoundary>
```
APRÈS :
```tsx
          <div key={…} className="mzr-section" {...(titre ? { [ATTRIBUT_SECTION]: titre, tabIndex: -1 } : {})}>
            <CopilotRenderBoundary label="Contenu de la réponse" fallback={…}>
              <RenduBloc bloc={b} />
            </CopilotRenderBoundary>
            {i === iMaquette && enLigne && <CopilotRenderBoundary label="Maquette 3D"><BoutonMaquette3D carte={enLigne} /></CopilotRenderBoundary>}
          </div>
```

### A3. « Détail » de « Avancement de la mission »

Vérifié : le bouton fonctionne (déplie / replie la raison), mais pour un module livré la raison est « Livrable livré et
vérifié. » — d'où l'impression d'inutilité. Ajout : **« Voir le résultat »** sur chaque étape TERMINÉE d'une mission à la
carte (défile jusqu'à la section du module, même mécanisme que A1) ; « Détail » inchangé.

AVANT (`ProgressionTaches.tsx`) :
```tsx
        {e.detail && <>
          <button type="button" className="mzr-lien mzr-lien--petit" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}>{ouvert ? 'Masquer le détail' : 'Détail'}</button>
```
APRÈS :
```tsx
        {voirResultat && <span className="mzr-etape__liens">
          <button type="button" className="mzr-lien mzr-lien--petit" onClick={(ev) => { if (!allerALaSection(ev.currentTarget, e.libelle)) setIntrouvable(true); }}>Voir le résultat</button>
        </span>}
        {introuvable && <span className="mzr-etape__detail" role="status">Le résultat de « {e.libelle} » est affiché dans cette réponse, plus bas.</span>}
        {e.detail && <>
          <button type="button" className="mzr-lien mzr-lien--petit" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}>{ouvert ? 'Masquer le détail' : 'Détail'}</button>
```

Corrections d'interface **directes** (pas d'interrupteur) : ce sont des boutons qui ne faisaient rien.

## B. Contenu — SERVEUR, derrière interrupteurs (éteints par défaut)

### B4. Mixité ignorée — `COPILOT_MIXITE_ENTRE_PAGES` (plu-reglement-v1)

Cause (relue en base) : dans le PDF publié, la phrase « Pour toute nouvelle opération … de plus de 3 logements, il devra
être consacré au minimum 60%, en nombre de logements (arrondi à l'entier supérieur), » finit la **p. 23** ; « à la
réalisation de logements sociaux, en application de l'article L.151-15 … » ouvre la **p. 24**. La lecture se fait page par
page : en p. 23 le « 60% » n'a pas de « logements sociaux » (part non reconnue), en p. 24 « logements sociaux » n'a pas de
« % » → « cités sans part minimale chiffrée reconnue ». Le cas de la réhabilitation (phrase entière en p. 24) est lu. Le
jeu de test d'Ascain (`ascain-uc-articles.json`) a la phrase d'un seul tenant : c'est pourquoi les tests passaient.

Correction (`regles.ts`, `phrasesEntrePages`) : pour la mixité, un tronçon suivi de celui de la page SUIVANTE perd ses
lignes de pied de page (« 23 », « Page 23 / 127 », « Zone UC », « … Règlement … », 3 au plus), le suivant ses lignes
d'en-tête ; si le premier finit sans ponctuation et que le second reprend par une minuscule, la fin de phrase est
rattachée à la page où elle commence (p. 23). Allumé : **60 %, dès 4 logements, arrondi supérieur, Article UC 2 p. 23**.
Texte non coupé : résultat identique à éteint (testé).

AVANT (`extraireMixite`) :
```ts
  for (const t of troncons) {
    const ph = phrases(t.texte);
    ph.forEach((phrase, i) => {
```
APRÈS :
```ts
  const phrasesPar = o.entrePages === true ? phrasesEntrePages(troncons) : troncons.map((t) => phrases(t.texte));
  troncons.forEach((t, iT) => {
    const ph = phrasesPar[iT];
    ph.forEach((phrase, i) => {
```
AVANT (`plu-reglement-v1/index.ts`) :
```ts
  if (lireEnv('COPILOT_URBA_MIXITE') === 'actif') entree = { ...entree, urbaMixite: true };
  const synthese = construireSynthese(entree);
```
APRÈS :
```ts
  if (lireEnv('COPILOT_URBA_MIXITE') === 'actif') entree = { ...entree, urbaMixite: true };
  if (lireEnv('COPILOT_MIXITE_ENTRE_PAGES') === 'actif') entree = { ...entree, urbaMixiteEntrePages: true };
  const synthese = construireSynthese(entree);
```
Effet attendu sur la mission d'Ascain (mixité lue) : M13 applique la règle existante de MIXITE-LLS-1 — 60 % des
logements en LLS → **le prix payé par le bailleur est demandé** dans le chat (jamais supposé) avant le bilan.

Et si le taux n'est vraiment pas lu : `COPILOT_MISSION_COHERENCE_1` (ci-dessous) met « tous les logements au prix du
libre » **en tête** du bilan (titre + premier avertissement « ATTENTION — … le chiffre d'affaires et la marge sont
SURESTIMÉS : indiquez la part et le prix bailleur dans le chat »), au lieu d'une phrase en bas de liste. Les deux
scénarios chiffrés ne sont pas calculés sans part connue (rien n'est supposé) — décision ci-dessous.

### B6, B7, B8 — `COPILOT_MISSION_COHERENCE_1` (copilot-chat)

Nouveau module `copilot-chat/agent/mission-coherence-1.ts` ; éteint : exécutants et préalables d'avant (mêmes objets).

- **B6 coût des travaux** : le préalable de M13 appelle `get_couts_construction` (même outil que le chat) avec
  `collectif_r2` (≤ 3 niveaux) ou `collectif_r4`, gamme standard, code INSEE et commune de M01, SDP de M06 ; M13 prend
  `cout_m2_sdp_ht` (zone ABC, indexation BT01) avec sa source (« barème Mimmoza : collectif R+2, gamme standard, zone B1,
  indexé BT01, ordre de grandeur à confirmer par devis ») ; la ligne en double « Coût des travaux (forfait tout compris)
  1850 » disparaît. Barème en panne, valeur hors bornes (500–10 000), niveaux inconnus, chiffrage par corps d'état livré
  (CHIFFRAGE-1) : défaut d'avant.
- **B7 bâti** : M01, parcelle absente de la base cadastrale du bâti → « parcelle absente de la base cadastrale du bâti —
  les bâtiments sont relevés dans la BD TOPO de l'IGN par le module Urbanisme (voir « Terrain déjà bâti » plus bas, s'il y
  en a) » au lieu de « non vérifié » seul (une seule information : celle de la BD TOPO).
- **B8 marge cible** : à côté de la charge foncière admissible : « Marge cible 18 % du CA HT : valeur par défaut du moteur
  de bilan Mimmoza [H] (pas celle de la conversation) — donnez la vôtre dans le chat pour recalculer … ».
- Avertissements du bilan : 10 au plus, la mention « à valider par un professionnel » toujours gardée en dernier.

AVANT (`mission-carte-reels.ts`, M13) :
```ts
      } else avertissementMixite = `Mixité sociale ${mx.texte} : le bilan compte TOUS les logements au prix du libre tant que la règle n’est pas vérifiée — jamais « confirmée ».`;
```
APRÈS :
```ts
      } else if (coherence) { avertissementMixite = avertissementMixiteEnTete(mx.texte); mixiteEnTete = true; }
      else avertissementMixite = `Mixité sociale ${mx.texte} : le bilan compte TOUS les logements au prix du libre tant que la règle n’est pas vérifiée — jamais « confirmée ».`;
```
AVANT (`prealablesReels`) :
```ts
  return { M06: …, M13: (o.prixFoncier ?? cartePrixFoncierActif()) ? avecPrixFoncierPrealable(m13m) : m13m };
```
APRÈS :
```ts
  const m13f = (o.prixFoncier ?? cartePrixFoncierActif()) ? avecPrixFoncierPrealable(m13m) : m13m;
  return { M06: …, M13: (o.coherence ?? coherence1Active()) ? avecCoutBaremeM13(m13f, appeler) : m13f };
```

### Ce qui reste (documenté, non codé)

- **B5 programme demandé (12 logements)** : aucun module ne reçoit le nombre de logements cité dans la conversation (le
  configurateur ne le porte pas ; M06 sort le plafond, M07 et M13 le reprennent). Proposition (lot dédié, sur le modèle
  de CARTE-FONCIER-1) : champ « Nombre de logements souhaité » prérempli depuis le message (lecteur déterministe, comme le
  prix du foncier), transmis à la validation ; M06 retient ce programme s'il tient dans l'enveloppe (SHAB = N × surface
  moyenne ≤ plafond), plafond présenté à côté ; M07 et M13 lisent le programme retenu (mécanisme `programmeRetenuDeM06`
  déjà en place pour les variantes). Site + serveur + interrupteur.
- **B8 marge cible saisissable** : même lot (champ « Marge cible (% du CA) » à côté des prix ; `margeCiblePctCa` est déjà
  accepté par le moteur, `margeCibleSource = 'saisi'` déjà dit). Reprendre celle de la conversation demande de relire les
  messages (comme les scénarios du film) : à décider.
- **B4 deux scénarios** sans part lue : non fait (il faudrait supposer une part) — la question est posée en tête.
- A2 hypothèse « onglet non rechargé » : non vérifiable d'ici.

## Tests

| Fichier | Tests | Ce qu'il vérifie |
|---|---|---|
| `src/spaces/copilot/rendu/livrablesUx1Front.test.ts` (nouveau) | 6 | sections des 7 livrables réels, défilement dans la même réponse, cartes qui disent leur geste, « Voir le résultat », placement du bouton M07, **bout en bout** avec la carte réelle (< 20 s) |
| `supabase/functions/_shared/urbanisme/mixite-entre-pages.test.ts` (nouveau) | 4 | éteint = constat de production ; allumé = 60 % lus p. 23 ; texte non coupé identique ; règles de recollage |
| `supabase/functions/copilot-chat/agent/mission-coherence-1.test.ts` (nouveau) | 6 | interrupteur ; barème (appel, lecture, panne) ; M13 2 170 €/m² vs 1 850 ; marge cible ; mixité en tête ; bâti |
| Fixture `src/spaces/copilot/rendu/__fixtures__/maquette3d-mission-ascain-2026-12-15.json` | — | `data.maquette_3d` RÉEL (SELECT du 15/12) |

Aucun test existant ni golden modifié.

| Vérification | mep-40-essai | livrables-ux-1 |
|---|---|---|
| `npx tsc -b` | 0 | 0 |
| tsc fonctions (`tsconfig.index.json`) | 0 | 0 |
| vite build (`NODE_OPTIONS=--max-old-space-size=6144`) | ok | ok (1 min 47 s) |
| `npm test` | 2 518 / 2 502 / 0 | **2 524 / 2 508 / 0** (16 ignorés) |
| Tests fonctions | 3 059 verts / 17 rouges connus | **3 069 verts / 17 rouges** (les mêmes : 16 Deno-only + mep-28-interactions daté) |
| Taille copilot-chat | 312 fichiers, 3 769 819 octets | **313 fichiers, 3 775 044 octets** (< 4 000 000) |

## Mise en ligne

- **Site changé : oui** (Vercel) — corrections d'interface directes, aucune constante nouvelle.
- **Fonctions à redéployer** : `copilot-chat` (verify_jwt = false, copie compacte `supabase/.deploiement/copilot-chat`)
  et `plu-reglement-v1` (verify_jwt = false). Sans interrupteur allumé, leur comportement est celui d'avant.
- **Interrupteurs à ajouter à `COPILOT_INTERRUPTEURS`** (après essai) : `COPILOT_MIXITE_ENTRE_PAGES` (lu par
  plu-reglement-v1 ; exige `COPILOT_URBA_MIXITE`) et `COPILOT_MISSION_COHERENCE_1` (lu par copilot-chat ; un appel de plus
  à `couts-construction-v1` par M13, gratuit). Retour arrière : retirer le nom de la liste.

## Décisions à prendre (Albé)

1. Allumer `COPILOT_MIXITE_ENTRE_PAGES` : la mission d'Ascain demandera alors le prix bailleur (60 % de LLS) au lieu de
   livrer un bilan 100 % libre.
2. Allumer `COPILOT_MISSION_COHERENCE_1` : barème au lieu de 1 850 €/m², mixité non lue en tête, marge cible sourcée.
3. Lot suivant B5 / B8 (nombre de logements souhaité et marge cible dans le configurateur) : oui / non.
4. Pour l'essai : recharger /mimmozia (Ctrl + F5) après la mise en ligne du site.

---

# LIVRABLES-UX-2 (15/12/2026, soir)

Branche `livrables-ux-2`, partie de `aa695870` (PRODUCTION MEP 41). **Site seul** ; aucun fichier serveur touché. Aucun
push, aucun déploiement, aucune écriture Supabase (SELECT seulement).

## Constat d'Albé (18:55)

Sur la mission à la carte de 17 h 52 (Ascain AI0001 + AI0002, `agent_missions` a4f9f4c4-4803-48b7-b98e-81cf2c4b03ee) :
pas de « Voir dans la réponse » sur les cartes « Livrables », pas de « Voir le résultat » sur les étapes, pas de bouton
« Ouvrir la maquette 3D » ; « Détail » ne déplie que « Livrable livré et vérifié. ».

## Données réelles relues (SELECT)

- `agent_missions` a4f9f4c4… : terminée à 16:52:42 UTC, conversation b7e84827-…
- `copilot_messages` c097c73a-… (réponse assistant, 16:53:31 UTC) : texte seul (aucun bloc ```mimmoza-blocs```).
- `copilot_tool_calls` 1dcd4dab-… (`mission_carte`, `valider`, 61 825 caractères) : `data.mimmoza_blocs` (15 blocs) ET
  `data.maquette_3d` (module M07, proposition complète) ; `data.mission_id` = **`mc-115bed65-e614-4dc1-a75a-eb6a437cb00e`**.
- Identifiants des étapes et des livrables : **`mc-115bed65-…-M01` … `-M13`**. Même forme pour les trois missions du
  15/12 (mc-51775e2b-…, mc-0bd8790c-…, mc-115bed65-…).

## Causes

1. **Piste n° 1 (préfixe « mc- ») : INFIRMÉE pour les données de production.** L'identifiant de mission porté par les
   blocs n'est pas l'UUID de `agent_missions` mais `mc-<uuid>` : `RE_MODULE_MISSION` reconnaît bien les identifiants réels
   (les tests de LIVRABLES-UX-1 utilisaient déjà l'identifiant réel mc-115bed65-…). Le risque reste réel si
   l'identifiant change de forme (UUID nu) : AVANT, un UUID nu faisait disparaître TOUS les boutons (mesuré : 0 / 0 / 0).
2. **Piste n° 2 (message rechargé) : INFIRMÉE.** `fetchMessages` relit `copilot_tool_calls.tool_output` en entier ; la
   carte `data.maquette_3d` RÉELLE est lue (`cartesMaquette3D`) et placée sous le bloc de M07. Aucun changement serveur.
3. **Cause la plus probable : le navigateur d'Albé n'exécutait pas le code de LIVRABLES-UX-1.** Mesure décisive : le
   message RÉEL, reconstruit comme après un rechargement et rendu EN ENTIER avec le code EXACT de `aa695870`, affiche
   6 « Voir dans la réponse › », 1 « Ouvrir la maquette 3D › » (carte M07), 7 « Voir le résultat » et le bouton sous le
   bloc de M07. Or `aa695870` a été validé à **18:43** (heure de Paris) : à 18:55, la construction Vercel n'était
   peut-être pas finie, ou l'onglet /mimmozia était ouvert depuis avant la mise en ligne (une application d'une page
   garde son ancien code tant qu'on ne recharge pas). **Non vérifiable d'ici** (mimmoza.fr refusé par le réseau de la
   session) : à contrôler dans Vercel (heure de fin du déploiement de aa695870) et par Ctrl + F5.
4. **Défaut réel côté produit** (demande d'Albé) : « Détail » d'une étape livrée ne proposait que « Livrable livré et
   vérifié. », sans le geste ; et l'étape M07 n'ouvrait pas la maquette.

## Corrections (site)

### `src/spaces/copilot/rendu/sectionsMission.ts`

AVANT :
```ts
const RE_MODULE_MISSION = /^mc-[0-9a-z-]+-(M\d{2}[ab]?)$/i;
```
APRÈS :
```ts
const RE_MODULE_MISSION = /^(?:mc-[0-9a-z-]+|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})-(M\d{2}[ab]?)$/i;
// + resultatDansLaReponse(id, titre, sections?) : identifiant de module OU section de même titre dans la réponse
// + estModuleMaquette(id, titre) : M07 par l'identifiant, sinon par le titre « Maquette 3D et volumétrie »
// + titresSections(rendus) : titres des sections (repères data-mzr-section) de la réponse entière
```
Même élargissement dans `livrablesMission.ts` (`estLivrableMission`, `noteLivrableMission`).

### `src/spaces/copilot/rendu/contexte.ts` + `RenduRiche.tsx`

AVANT : le contexte du rendu portait projet, version, envoi, médias, bilan retenu, maquettes.
APRÈS : + `sections` (titres des sections de la réponse entière, calculés par `RenduRiche` avec `titresSections`).
Signature d'appel de `RenduRiche` inchangée.

### `src/spaces/copilot/rendu/composants/GrilleLivrables.tsx`

AVANT :
```ts
export function gesteLivrableMission(l, maquetteDisponible) {
  const code = codeModuleMission(l.id);
  if (!code) return null;
  return code === 'M07' && maquetteDisponible ? 'maquette' : 'section';
}
```
APRÈS :
```ts
export function gesteLivrableMission(l, maquetteDisponible, sections?) {
  const parTitre = !l.versionSource && !l.apercu ? sections : undefined;   // jamais un livrable de PROJET
  if (!resultatDansLaReponse(l.id, l.titre, parTitre)) return null;
  return maquetteDisponible && estModuleMaquette(l.id, l.titre) ? 'maquette' : 'section';
}
```
Le geste ne dépend plus de la forme de l'identifiant : un livrable sans version ni aperçu dont le titre est celui d'une
section de la réponse défile jusqu'à elle. Livrables de projet (version ou aperçu) : geste d'avant (espace de travail).

### `src/spaces/copilot/rendu/composants/ProgressionTaches.tsx`

AVANT : « Voir le résultat » seulement si l'identifiant est `mc-…-Mxx` ; « Détail » déplie « Livrable livré et vérifié. »
seul ; pas de maquette.
APRÈS (`gestesEtape`, `Etape` exportés) :
- étape terminée (hors travail `v_jobs`) dont le résultat est dans la réponse (identifiant OU titre) → « Voir le résultat » ;
- M07 avec la carte de la maquette proposée dans le message → « Ouvrir la maquette 3D » à côté ;
- « Détail » déplié → « Livrable livré et vérifié. » **+ « Afficher le résultat dans la réponse › »** (+ maquette pour M07) ;
- section introuvable / page sans écouteur de maquette → phrase dans l'étape (jamais d'exception).
`rendu.css` : `.mzr-etape__liens` (boutons sur une ligne).

## Tests sur données RÉELLES

Fixture `src/spaces/copilot/rendu/__fixtures__/mission-ascain-a4f9f4c4-blocs-2026-12-15.json` (SELECT du 15/12) : blocs
« Avancement » et « Livrables » VERBATIM, 13 autres blocs réduits à leur intertitre réel ; carte `maquette_3d` RÉELLE
(fixture de LIVRABLES-UX-1). Le message est reconstruit comme `fetchMessages` après rechargement puis rendu EN ENTIER
(`extraireRendus` → `cartesMaquette3D` → `RenduRiche` → registre), sans appeler les composants à la main.

`src/spaces/copilot/rendu/livrablesUx2Front.test.ts` (7 tests) :

| Test | Vérifie |
|---|---|
| B1 | identifiants réels `mc-…` reconnus ; UUID nu de `agent_missions` aussi ; livrable de projet non |
| B2 | message rechargé : carte M07 relue dans `copilot_tool_calls`, placée sous le bloc de M07 |
| B3 | rendu entier du message réel : 6 « Voir dans la réponse › », 1 « Ouvrir la maquette 3D › », 7 « Voir le résultat », bouton sous M07 |
| B4 | mêmes boutons avec des identifiants UUID nus (AVANT : 0 / 0 / 0, mesuré sur le code de aa695870) |
| B5 | identifiant de forme inconnue : le titre de la section suffit ; sans carte de maquette, M07 défile (7 / 0) |
| B6 | « Détail » déplié : « Livrable livré et vérifié. Afficher le résultat dans la réponse › » ; M07 + « Ouvrir la maquette 3D » |
| B7 | livrable de projet (version) jamais détourné ; titre sans section → aucun geste |

Aucun test existant ni golden modifié (les 6 tests de LIVRABLES-UX-1 restent verts sans retouche).

| Vérification | aa695870 | livrables-ux-2 |
|---|---|---|
| `npx tsc -b` | 0 | 0 |
| vite build (`NODE_OPTIONS=--max-old-space-size=6144`) | ok | ok (1 min 49 s) |
| `npm test` | 2 524 / 2 508 / 0 | **2 531 / 2 515 / 0** (16 ignorés) |
| Serveur | — | non touché (ni tsc index, ni tests fonctions, ni taille copilot-chat à refaire) |

## Mise en ligne

- **Site changé : oui** (Vercel). **Aucune fonction à redéployer.**
- Après la mise en ligne : **attendre la fin du déploiement Vercel, puis Ctrl + F5 sur /mimmozia** et rouvrir la
  conversation de la mission (l'historique suffit : rien à relancer, la mission a4f9f4c4 doit montrer les boutons).
- Contrôle rapide que le navigateur a le bon code : outils de développement → Sources → rechercher « Afficher le résultat
  dans la réponse » (présent dans `RenduRiche-*.js` du nouveau site).

## Décision à prendre (Albé)

1. Ajouter un avertissement « Nouvelle version de Mimmoza disponible — recharger » quand un onglet ouvert tourne sur
   l'ancien code (cause probable du constat de 18:55) : oui / non (lot séparé, non fait ici).
