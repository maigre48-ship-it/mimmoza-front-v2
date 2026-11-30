# BIM-10 — Livrables BIM dans le chat, parcours et visionneuse sans limites (journal, 29-30/11/2026)

Dépôts : mimmoza-front-v2 (site) et mimmozia-studio (pont d'écoute + `src/ui/bim/commandesBim.ts`, ouvert par le coordinateur).
Aucun commit, aucune installation, aucune migration appliquée, aucune requête Supabase. Copies AVANT : `_to_delete/*.avant-bim10` (deux dépôts).

## 1. Fichiers joints au chat et conservés
**Studio** — `src/ui/preparation/pontCommandesEcoute.ts` (ciblé) : pendant une commande `bim-*`, le téléchargeur du Studio
(`src/ui/plans/telechargement.ts › definirTelechargeur`) est CAPTÉ : l'IFC et l'Excel que la commande « télécharge » partent
en pièces jointes du compte rendu (`pieceJointeBim`, octets copiés) ; `bim-chiffrer` / `bim-appliquer-prix` joignent en plus
la DPGF / le chiffrage Excel du dernier chiffrage ; la grille de référence + mes prix sont publiés (même origine) sous
`mimmoza.bim.grille-prix.v1.<architectureId>` et `…dernier` pour l'éditeur de prix du site. Téléchargeur rendu après la commande
(finally). `bim-telecharger fichier=plans` → dossier de plans (VIS-44) joint (nécessite la ligne §5, sinon le site passe par
`plans-architecte`, ce qu'il fait déjà). Rien à changer dans `src/ui/bim` pour les octets.
**Site** — bucket PRIVÉ `bim-livrables` (migration ci-dessous), chemins `<uid>/bim/<conversation>/<AAAAMMJJ-HHMMSS-empreinte>/<fichier>` :
`src/lib/bim/livrablesBim.ts` (pur), `studio3d/bim/useLivrablesBim.ts` (copie une fois de chaque IFC / xlsx / plans d'un compte
rendu RÉUSSI depuis le lien de session ou le lien signé du transfert, liste relue du stockage, lien signé 1 h au clic),
`ListeLivrablesBim.tsx` (sorte, fichier, date, taille, version/empreinte, Télécharger) dans l'écran BIM, l'écran Plans et la carte
du chat. Conversation rouverte : la dernière IFC conservée rouvre la visionneuse (`useBimConversation`). Sans migration : note, pas d'erreur.

Migration (NON appliquée) : `supabase/migrations/20261129210000_bim10_livrables_bim.sql` — PowerShell :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2; npx supabase db push
```

## 2. Parcours
`studio3d/bim/parcoursBim.ts` (pur) : BIM à faire / fait / **à refaire** (empreinte du dernier métré du même modèle
`mimmoza.metre.v2.dernier` ≠ `Chiffrage.empreinteModele` avant « + » → « Chiffrage à mettre à jour », bouton Recalculer, même
niveau) ; empreinte inconnue → rien n'est redemandé. Étape **Plans d'architecte** : faite dès qu'un dossier PDF/DXF est conservé.
Affichage : `ParcoursGuide.tsx` (onglet « Plans » après « BIM € », ↻ si à refaire ; prop `bim` de `CarteParcours`),
`EtapesBimChat.tsx` (2 étapes dans la carte du chat, 1 bouton chacune), `EcranPlansArchitecte.tsx` (écran dédié),
`useEtapeBim.ts` (+ `useEtapePlans`). Branchements hors liste, 1-3 lignes, signalés : `JarvisDraftPanel.tsx` (onglet plans, étape
active `plans`), `CopilotChat.tsx` (prop `bim` de la carte, `demanderOuvertureBim(…, 'plans')` ouvre l'onglet Plans).
`pontParcoursStudio.ts` : NON modifié (aucun besoin : les onglets BIM/Plans sont propres au site).

## 3. Visionneuse
- `analyseIfc.ts` (même code Worker / repli) + `lecteurIfc.worker.ts` (web-ifc inclus par `import.meta.glob` eager : pas d'import
  dynamique, compatible iife) ; `chargeur.ts` : Worker d'abord (progression réelle par élément, annulation = `terminate`), repli
  fil principal (lots + pauses) si le Worker échoue.
- Unités : web-ifc rend la géométrie EN MÈTRES (vérifié : IFC m / mm / pied par IfcConversionBasedUnit → mêmes bornes) ;
  `lectureIfc.ts` lit maintenant le ConversionFactor (IfcMeasureWithUnit) pour les quantités et l'élévation.
- Éléments sans structure spatiale : maillés et rangés dans « Hors structure (n) ».
- `outilsVue.ts` (pur) + `moteur3d.ts` + `VisionneuseIfc.tsx` : coupe par niveau (tranche calculée dans le repère de la scène),
  boîte de coupe (6 plans), mesure accrochée au sommet le plus proche, capture PNG avec légende des lots et montants, export CSV
  de la sélection (éléments × lignes, lots, montants, lots sans 3D), `lotsInitiaux` réappliqués quand ils changent.
- Performances mesurées (Node, vrai web-ifc 0.0.77, IFC synthétique 3,05 Mo, 40 051 instances, 8 000 éléments, 96 000 triangles) :
  ouverture 72 ms, géométrie 420 ms, structure 393 ms, fusion par matériau 25 ms → 1 maillage (rendu à la demande inchangé).
  Repli fil principal : 59 / 324 / 323 ms. Navigateur non mesuré (pas d'écran).

## 4. Mes prix et TVA
`src/lib/bim/prixUtilisateurBim.ts` (pur) + `EditeurPrixBim.tsx` : tableau ouvrage / unité / grille (fourchette) / mon prix / écart
(hors fourchette surligné), filtre, import CSV, export du bordereau, remise à zéro ; envoi par `bim-appliquer-prix` avec `#remplacer`
en tête (remplace ; seul = retour à la grille). Studio `src/ui/bim/commandesBim.ts` : `#remplacer` géré ; description TVA « 0, 5,5, 10 ou 20 ».
TVA 0 / 5,5 / 10 / 20 : même liste dans l'écran, l'outil de l'agent et la commande (testé).

## 5. Lignes à reporter (coordinateur) — `pontCommandesStudio.ts` (copies identiques site + Studio), FACULTATIF
Dans `bim-telecharger` : `valeurs: ['dpgf-xlsx', 'ifc', 'plans']`, `libelles` +`plans: 'Dossier de plans (PDF/DXF)'`, et `quoi` « … ou le dossier de plans (plans) ».
Description `bim-chiffrer.tva` : déjà « (0, 5.5, 10 ou 20) ». Rien d'autre.

## 6. Tests exécutés
Site (`timeout … node --test`) : `src/lib/bim/*.test.ts` + `visionneuseIfc/*.test.ts` + `studio3d/bim/*.test.ts` → 59/59 (dont
nouveaux `bim10Livrables.test.ts` 5, `bim10Visionneuse.test.ts` 6) ; `vis45ChatUnique`, `vis17`, `vis28` → 20/20 ;
`vis18b`, `vis20`, `vis21`, `vis30` → 36/36. `tsc` ciblé (`_to_delete/tsconfig.bim10.json`, 22 fichiers dont JarvisDraftPanel et
CopilotChat) → exit 0. ESLint : un passage a montré 8 erreurs (effet avec setState, espaces insécables BOM) → corrigées, relance
impossible (appels coupés à ~75 s) : à relancer.
Studio : `tests/bim10PontFichiers.test.ts` 4/4 (avant les deux derniers ajouts : clé `…dernier` et `#remplacer`) ; oxlint 0 sur
les 3 fichiers ; `vis45ChatUnique` et `bimCommandes` : NON finis ici (coupés) ; tsc Studio non fini.

## 7. À regarder à l'écran (Albé)
Après la migration et `npm i web-ifc@0.0.77` puis `npm run dev` :
1. Chat : « produis la maquette BIM » → compte rendu avec le fichier .ifc ; carte « Livrables BIM » : Maquette BIM (IFC), date, taille, version.
2. « fais la DPGF » → DPGF Excel jointe et listée ; recharger la page, rouvrir la conversation : la liste est toujours là, Télécharger marche.
3. Carte « Votre parcours » : deux lignes « BIM & coût des travaux » et « Plans d'architecte » avec un bouton ; Espace 3D : onglets « BIM € » puis « Plans ».
4. Modifier le bâtiment dans le Studio : l'étape BIM passe à « à mettre à jour » (↻), bouton Recalculer dans le chat et l'écran BIM.
5. Visionneuse sur un gros IFC : la barre avance et l'onglet reste réactif ; changer d'IFC pendant la lecture annule ; maquette en mm :
   mesure d'un mur ≈ sa vraie longueur en m ; « Coupe niveau », « Boîte de coupe », Mesurer (« accrochée aux sommets »), Capture (légende
   en bas), Export CSV (ouvrir dans Excel) ; groupe « Hors structure » dans l'arbre si le fichier en a.
6. Écran BIM, « Vos prix » : saisir un prix, Appliquer → rechiffrage ; Exporter mon bordereau ; Remettre à zéro → retour grille.

## 8. Risques
Worker + web-ifc dans le build Vite non vérifié (web-ifc absent du site) ; si la construction échoue, retirer le Worker reste
possible : le repli fil principal est complet. Copie des livrables dépend du lien de session (blob) : un compte rendu reçu dans un
onglet fermé avant la copie n'est pas conservé. L'empreinte du modèle n'est connue que si le Studio a publié le métré du même modèle.

## Récapitulatif pour Codex
```
BIM-10 (Mimmoza) — site mimmoza-front-v2 + Studio mimmozia-studio. Studio : src/ui/preparation/pontCommandesEcoute.ts capte
le téléchargeur (src/ui/plans/telechargement.ts) pendant les commandes bim-* et joint IFC/xlsx au compte rendu du pont ; publie la
grille de prix sous localStorage mimmoza.bim.grille-prix.v1.<architectureId>|dernier ; src/ui/bim/commandesBim.ts gère « #remplacer »
dans bim-appliquer-prix. Site : bucket privé bim-livrables (migration supabase/migrations/20261129210000_bim10_livrables_bim.sql, à
appliquer), src/lib/bim/livrablesBim.ts + studio3d/bim/useLivrablesBim.ts/ListeLivrablesBim.tsx (copie, liste, liens signés) ;
parcours : studio3d/bim/parcoursBim.ts (à faire/fait/à refaire par empreinte métré vs Chiffrage.empreinteModele ; étape Plans),
EtapesBimChat.tsx, EcranPlansArchitecte.tsx, ParcoursGuide.tsx (onglet Plans, prop bim de CarteParcours), JarvisDraftPanel.tsx et
CopilotChat.tsx (branchements) ; visionneuse : analyseIfc.ts + lecteurIfc.worker.ts (Worker, repli fil principal), outilsVue.ts
(coupe niveau, boîte, accrochage, légende capture, CSV), unités ConversionFactor, groupe « Hors structure » ; prix :
src/lib/bim/prixUtilisateurBim.ts + EditeurPrixBim.tsx. Tests node --test : bim10Livrables, bim10Visionneuse (+ non-régression verte).
```
