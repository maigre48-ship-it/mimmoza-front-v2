# BIM-04 — Coût des travaux BIM dans le bilan, le chat et l'Espace 3D (journal, 29/11/2026)

Dépôt : mimmoza-front-v2. Contrat lu, NON modifié : `src/lib/bim/contratChiffrage.ts`. Aucun commit, aucun déploiement,
aucune migration (aucune n'est nécessaire), aucune requête Supabase. Copies AVANT : `_to_delete/*.avant-bim04`.

## 1. Transport Studio → site (À IMPLÉMENTER CÔTÉ STUDIO, lot BIM-02 / canal)
Même canal et mêmes règles d'origine que le métré (`src/core/bim/canalMetre.ts`) :
- BroadcastChannel `mimmoza-metre-v2`, et `postMessage(msg, location.origin)` vers opener/parent (jamais « * ») ;
- message : `{ canal: 'mimmoza-metre-v2', type: 'chiffrage', format: 'mimmoza-chiffrage', version: 1, etudeId: string|null, architectureId: string, chiffrage: Chiffrage }`
  (référence exécutable : `messageChiffrage()` dans `src/lib/bim/canalChiffrage.ts`) ;
- stockage persistant SANS expiration (valeur = le même objet sans `canal`/`type`) : `mimmoza.chiffrage.v1.etude.<etudeId>` si relié,
  `mimmoza.chiffrage.v1.modele.<architectureId>` toujours (le chat lit `modele.mzchat-<conversation>`), `mimmoza.chiffrage.v1.dernier` ;
- le site envoie à l'abonnement `{ canal: 'mimmoza-metre-v2', type: 'demande-chiffrage', etudeId, architectureId }` : le Studio réémet son chiffrage courant ;
- émettre après CHAQUE nouveau chiffrage (nouvelle empreinte). Même empreinte → le site ne fait rien.

## 2. Commandes ajoutées au pont (ADDITIF, contrat `BIM-04`)
Ajoutées à la fin de `CATALOGUE_COMMANDES_CHAT` dans `src/spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts` (aucune ligne existante touchée) :
`bim-maquette-ifc` {} · `bim-chiffrer` {niveau: lot|dpgf (requis), departement?: texte≤3, aleas?: nombre en % (0-20), tva?: nombre en % (0, 5.5, 10, 20)} ·
`bim-appliquer-prix` {prix?: CSV « ouvrage;unite;prixHT » normalisé, ≤16000} · `bim-telecharger` {fichier: dpgf-xlsx|ifc (requis)}.
Comptes rendus attendus : `fait` + fichiers (IFC `format: 'ifc'`, Excel `format: 'autre'`, mime xlsx) ; le chiffrage lui-même passe par le canal (§1).

### Lignes IDENTIQUES à ajouter côté Studio (`mimmozia-studio/src/core/echange/pontCommandesStudio.ts`, juste avant le `];` qui ferme `CATALOGUE_COMMANDES_CHAT`, après l'entrée `plaquette-generer`) — NON écrites (hors périmètre) :
```ts
  // BIM-04 — maquette BIM (IFC), chiffrage des travaux (par corps d'état ±15 %, DPGF ±5-10 %), prix de l'utilisateur, téléchargements.
  { id: 'bim-maquette-ifc', libelle: 'Produire la maquette BIM (IFC)', contrat: 'BIM-04', confirmation: false,
    quoi: 'Produit la maquette BIM du bâtiment du Studio (IFC 4 : niveaux, murs à couches, dalles, toiture, ouvertures, structure, réseaux simplifiés, classification des ouvrages) ; le compte rendu joint le fichier IFC.',
    params: {} },
  { id: 'bim-chiffrer', libelle: 'Chiffrer les travaux', contrat: 'BIM-04', confirmation: false,
    quoi: 'Chiffre les travaux à partir de la maquette : par corps d’état (niveau lot, ±15 %) ou DPGF détaillée par ouvrage (niveau dpgf, ±5-10 %), grille de prix Mimmoza documentée et prix de l’utilisateur. Le chiffrage part au bilan (canal du métré) et le compte rendu donne total HT, €/m² SDP et précision.',
    params: {
      niveau: { type: 'choix', description: 'lot : par corps d’état ; dpgf : DPGF détaillée par ouvrage', requis: true, valeurs: ['lot', 'dpgf'] },
      departement: { type: 'texte', description: 'Département du projet (2 ou 3 caractères, 2A, 2B) pour le coefficient régional', max: 3 },
      aleas: { type: 'nombre', description: 'Aléas et imprévus en % du total HT (0 à 20)' },
      tva: { type: 'nombre', description: 'Taux de TVA en % (0, 5.5, 10 ou 20)' },
    } },
  { id: 'bim-appliquer-prix', libelle: 'Appliquer mes prix', contrat: 'BIM-04', confirmation: false,
    quoi: 'Applique les prix unitaires de l’utilisateur (CSV « ouvrage;unité;prix HT ») à la place de la grille Mimmoza, puis rechiffre au même niveau. Sans CSV : réapplique les prix déjà importés.',
    params: { prix: { type: 'texte', description: 'Prix au format CSV « ouvrage;unité;prix HT », une ligne par ouvrage', max: 16000 } } },
  { id: 'bim-telecharger', libelle: 'Télécharger un livrable BIM', contrat: 'BIM-04', confirmation: false,
    quoi: 'Joint au compte rendu la DPGF / le chiffrage en Excel (dpgf-xlsx) ou la maquette IFC (ifc).',
    params: { fichier: { type: 'choix', description: 'Livrable', requis: true, valeurs: ['dpgf-xlsx', 'ifc'] } } },
```
Puis enregistrer les 4 ids dans le registre du Studio (`src/ui/commandes/registre.ts`), sinon le test Studio du catalogue échoue.
**Conséquence tant que ce n'est pas fait** : le test site `vis45ChatUnique.test.ts` « copies du protocole identiques » ÉCHOUE (il compare
les deux copies octet par octet) ; il était vert avant BIM-04 (copies vérifiées identiques avec `cmp`).

## 3. Visionneuse IFC (BIM-05) — point d'entrée
`src/spaces/copilot/studio3d/bim/MaquetteBim.tsx` est le SEUL appel de `VisionneuseIfcParesseuse` :
`source={{ url, nom }}` (IFC du dernier compte rendu du Studio, signé à la demande), `chiffrage` = chiffrage COURANT (toujours passé),
`lotsInitiaux: CodeLot[]` (clic sur un lot du tableau → `[lot]` ; « Ouvrir la maquette BIM » → `[]` ; chat « Voir les lots sur la maquette » →
lots chiffrés ; « montre-moi le gros œuvre » → `['03']`), `onFermer`.
**Demande à BIM-05** : ajouter `lotsInitiaux?: readonly CodeLot[]` à `VisionneuseIfcProps` et la RÉAPPLIQUER quand elle change (sans recharger
l'IFC). En attendant, BIM-04 passe la prop par un type élargi (cast dans MaquetteBim.tsx, à retirer ensuite) : elle est ignorée, rien ne casse.
Ouverture depuis n'importe où : `demanderOuvertureBim(conversationId, 'maquette' | 'detail', lots)` (`studio3d/bim/bimChat.ts`, événement
`mimmoza:bim-ouvrir`) → CopilotChat ouvre l'Espace 3D sur l'étape `bim`, l'écran BIM ouvre la visionneuse.

## 4. Ce qui a été fait (site)
- `src/lib/bim/lectureChiffrage.ts` : lecture sans confiance (format, version, niveau, lots/unités/sources connus, bornes, empreinte bien
  formée, cohérence Σlots = Σlignes = total HT, + aléas, TTC ; copie nettoyée) ; `doitRemplacerChiffrage` (mise à jour par empreinte).
- `src/lib/bim/canalChiffrage.ts` : transport (§1), stockage par étude/modèle, choix modèle/ratio partagé (`mimmoza.bilan.travaux-source.v1.<clé>`).
- `src/lib/bim/chiffrageVersBilan.ts` : postes par lot, aléas, TVA (info : le bilan reste HT), provenance ; priorité `sourceTravaux` ;
  `assumptionsAvecChiffrage` : MOTEUR UNIQUE computeProForma inchangé — le total HT passe par la voie « montant de travaux connu »
  (rehabMode + travauxRehabTotal, appliqués APRÈS la résolution des surfaces), aléas = taux du chiffrage, VRD+terrassement / extérieurs /
  ascenseurs ratio mis à 0 seulement si les lots 01 / 18 / 17 sont chiffrés (jamais comptés deux fois ; sinon conservés et dits).
- `src/lib/bim/useChiffrageModele.ts` (hook), `src/lib/bim/commandesBim.ts` (gestes → commandes, refus motivés, CSV de prix, lots cités).
- Bilan promoteur : `BilanPromoteurPage.tsx` (ciblé), `BandeauChiffrageTravaux.tsx` (nouveau).
- Bilan du chat : `rapport/chiffrageBilanChat.ts` (coût €/m² SDP du modèle + aléas, source dite), `rapport/travauxLotsExcel.ts` (onglet
  « Travaux par lot », lignes en formules, relié à « Hypothèses »), `bilanExcel.ts` (+8 lignes), `rapportModele.ts` (champ facultatif
  `chiffrageTravaux`), branchement dans `agent/conception/BilanVivant.tsx` (bilan en direct de l'Atelier).
- Agent : `supabase/functions/copilot-chat/agent/bim-travaux.ts` (outil `bim_cout_travaux`, actions + `lots`), branché dans `index.ts`
  comme les outils VIS-85 (import, définition, `case`, filtre vertical promoteur, proposé quand `bimPertinent`).
- Chat / Espace 3D : `studio3d/bim/` (bimChat.ts, useBimConversation.ts, CarteBimChat.tsx, EcranBimCout.tsx, MaquetteBim.tsx, SuiviBim.tsx,
  useEtapeBim.ts, Bim.css) ; branchements : `CopilotMessage.tsx` (rendu de la carte, après le texte), `CopilotChat.tsx` (ouverture de
  l'Espace 3D sur l'étape BIM), `ParcoursGuide.tsx` (onglet « BIM € » après « Volume », prop facultative `bim`), `JarvisDraftPanel.tsx`
  (étape active `bim` : seul l'écran BIM est affiché).
- Fichiers touchés HORS de la liste littérale (signalés) : `CopilotMessage.tsx`, `JarvisDraftPanel.tsx`, `BilanVivant.tsx` — quelques lignes.

## 5. Tests (exécutés)
`timeout 120 node --test <fichier>` :
- `src/lib/bim/lectureChiffrage.test.ts` 9/9 · `src/spaces/promoteur/bilan-promoteur/chiffrageBilan.test.ts` 5/5 ·
  `src/lib/bim/outilBimAgent.test.ts` 8/8 · `src/spaces/copilot/agent/rapport/chiffrageBilanChat.test.ts` 3/3 ·
  `src/spaces/copilot/studio3d/bim/bimChat.test.ts` 6/6.
- Non-régression : rapportExport, conceptionLogique, vis45ChatUnique, vis85Integration, metreStudio, vis28EcranParcours : 46/47 —
  seul échec : copie identique du pont (§2), attendu.
- Types : `npx tsc -p _to_delete/tsconfig.bim04.json` → exit 0. Lint : aucun nouveau problème (BilanPromoteurPage 26 erreurs / JarvisDraftPanel
  4 erreurs AVANT comme APRÈS, toutes préexistantes ; fichiers neufs : 0).
- Deno n'est PAS installé sur ce poste : les tests Deno de l'agent ne se lancent pas ici ; l'outil BIM est un module pur testé par node.
- `npm test` complet non lancé (> 170 s par appel ici).

## 6. Demande de contrat (clarification, aucune modification faite)
Le site lit `aleas.taux`, `tauxTVA` et `precision` comme des FRACTIONS (0,03 ; 0,2 ; 0,15). Un chiffrage en pourcents est REFUSÉ (motif dit).
L'empreinte est vérifiée en forme (`/^[A-Za-z0-9:_-]{6,100}$/`) et sert d'identité de version ; son algorithme n'est pas recalculé côté site.

## 7. À regarder à l'écran (Albé)
1. Sans chiffrage : page Bilan promoteur et bilan en direct de l'Atelier IDENTIQUES à avant (aucun bandeau vert).
2. Studio (une fois BIM-02 et les lignes §2 en place) : chiffrer → Bilan promoteur : bandeau vert « Coût des travaux : chiffrage du modèle 3D »,
   section C) TRAVAUX par lot (« Lot 03 — Gros œuvre… »), notes (précision, provenance des prix, TVA pour info). Rechiffrer : le bilan change
   seul. « Revenir au ratio » : ancien calcul ; « Utiliser le chiffrage du modèle » : retour.
3. Chat : « chiffre les travaux par corps d'état » → texte de Mimmo PUIS carte de commande + carte « Coût des travaux du modèle » (total HT,
   €/m² SDP, barres par lot, ±15 %) et 4 boutons. « montre-moi le gros œuvre sur la maquette » → l'Espace 3D s'ouvre sur l'onglet « BIM € »
   (vert olive, après « Volume ») avec la maquette et « Sélection : lots 03 — … € HT ».
4. Espace 3D, onglet « BIM € » : SEUL l'écran BIM est affiché ; tableau des lots (▸ déplie les lignes, clic sur le nom → maquette avec ce
   lot) ; réglages ; « Importer mes prix (CSV) » ; téléchargements ; mêmes montants que la carte du chat et que le bilan.
5. Export Excel du bilan en direct : onglet « Travaux par lot » ; changer un prix unitaire jaune → coût €/m² SDP de « Hypothèses » et bilan suivent.
