# BIM — coordination des lots (29/11/2026)

Demande d'Albé : « l'utilisateur dans Mimmoza doit pouvoir faire TOUT le projet, de l'étude de marché au film 3D et au
BIM pour le coût travaux ; hyper complet ». Choix validés le 29/11 : chiffrage en DEUX niveaux sur la même base (par
corps d'état ±15 % puis DPGF détaillée par ouvrage ±5-10 %) ; prix = grille Mimmoza documentée + prix de l'utilisateur ;
livrables : DPGF/chiffrage Excel relié au bilan, IFC plus complet (structure, réseaux simplifiés, classification),
tout piloté depuis le chat, visionneuse IFC dans le site.

Contrat commun : `src/core/bim/chiffrage/contrat.ts` (copie IDENTIQUE côté site : `mimmoza-front-v2/src/lib/bim/contratChiffrage.ts`).

## Base existante (ne pas casser)
- `src/core/bim/ifc4/**` : IFC 4 de conception (R6) — niveaux, murs à couches, dalles, toiture, ouvertures, escaliers,
  garde-corps, IfcSpace / IfcZone, Qto_* / Pset_*, géoréférencement Lambert-93 ; validation ; import aller-retour.
- `src/core/bim/metreV2.ts` (contrat `mimmoza-metre` v2) + `canalMetre.ts` ↔ site `bilan-promoteur/metreStudio.ts`,
  `canalMetreStudio.ts`, `studioBimBridge.ts` ; `bilanBridge.ts` (ratio unique 1 850 €/m² SDP aujourd'hui).
- Tests : tests/bimIfc4Conception, bimIfcExport, bimInventory, bimBilanBridge, metreV2R4, vis26cMetreIfc, ifcSansNomsInternes.

## Lots et fichiers attribués
| Lot | Dépôt | Écrit dans |
|---|---|---|
| BIM-01 Quantitatif par ouvrage | studio | `src/core/bim/quantitatif/**`, `tests/bim01*.test.ts`, `docs/bim/BIM-01-journal.md` |
| BIM-02 Prix, chiffrage, DPGF Excel | studio | `src/core/bim/prix/**`, `src/core/bim/chiffrage/**` (sauf contrat.ts), `tests/bim02*.test.ts`, `docs/bim/BIM-02-journal.md` |
| BIM-03 IFC enrichi | studio | `src/core/bim/ifc4/**`, `tests/bim03*.test.ts`, `docs/bim/BIM-03-journal.md` |
| BIM-04 Bilan, chat, Espace 3D | site | `src/lib/bim/**`, `src/spaces/promoteur/bilan-promoteur/**` (ajouts), `src/spaces/copilot/studio3d/bim/**`, `supabase/functions/copilot-chat/agent/bim*.ts`, tests, `docs/bim/BIM-04-journal.md` (dépôt site) |
| BIM-05 Visionneuse IFC | site | `src/spaces/copilot/studio3d/visionneuseIfc/**`, tests, `docs/bim/BIM-05-journal.md` (dépôt site) |

Contrat → personne ne le modifie ; un besoin = une demande écrite dans son journal (section « Demande de contrat »).
Dépendances : BIM-02 et BIM-03 consomment la FORME du `Quantitatif` (contrat) — ils écrivent avec un quantitatif d'essai
conforme au contrat, sans attendre BIM-01. BIM-04 et BIM-05 consomment `Chiffrage` et l'IFC par le contrat.
Fichiers modifiés par une autre session (NE PAS réécrire ; ajout additif seulement si indispensable, diff préservé et
signalé) : site `src/lib/variantes/*`, `src/spaces/copilot/studio3d/vis83Chat.ts`,
`src/spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts`, `pontParcoursStudio.ts`,
`supabase/functions/copilot-chat/agent/studio-commandes.ts`, `variantes-configurateur.ts` ; studio
`assets/photorealisme*.json`. Fichiers des lots CTX d'aujourd'hui (non commités) : ne pas toucher.

---
## VAGUE 2 (29/11/2026, soir) — « on fait sauter toutes les limites » + plans qualité architecte

Demande d'Albé : un super outil BIM, sans les limites listées par la vague 1, qui donne aussi des PLANS QUALITÉ ARCHITECTE.
Vague 1 faite (non commitée) : BIM-01 quantitatif, BIM-02 prix/chiffrage/Excel, BIM-03 IFC enrichi, BIM-04 bilan/chat/écran,
BIM-05 visionneuse, BIM-06 lots techniques. Journaux : docs/bim/BIM-0x-journal.md (studio) et dépôt site.

| Lot | Dépôt | Limite levée | Écrit dans |
|---|---|---|---|
| BIM-07 Structure, sous-sols, enveloppe | studio | pas de poteaux/poutres ; sous-sol, parking, fondations spéciales non couverts ; composition des murs supposée ; côté rue non transmis à l'IFC ; positions gaine/local technique | `src/core/bim/structure/**`, `src/core/bim/ifc4/**` (SEUL lot de la vague à éditer ifc4), `src/core/bim/lotsTechniques/**`, tests `bim07*`, journal |
| BIM-08 Plans intérieurs complets | studio | le plan généré ne remplit pas le bâtiment (14 logements contre 28) → lots intérieurs en ratios | `src/core/architecture/housingLayout.ts` et moteur de distribution (ciblé), tests `bim08*`, journal |
| BIM-09 Plans qualité architecte | studio | plans tirés de la MÊME maquette que le BIM : masse, niveaux, coupes, façades, toiture, structure, fluides par lot, nomenclatures, PDF/DXF | `src/core/plansArchitecte/**`, `src/core/dessin/**`, `src/core/plansModele/**`, `src/ui/plans/**`, tests `bim09*`, journal |
| BIM-10 Livrables et parcours (site + pont) | site + studio (pont d'écoute seul) | fichiers IFC/Excel/plans non joints au chat ni stockés ; étape BIM absente du parcours ; visionneuse figée pendant la lecture, unités mm | site `src/lib/bim/**`, `src/spaces/copilot/studio3d/bim/**`, `visionneuseIfc/**`, `parcours.ts` (ciblé), migration NON appliquée ; studio `src/ui/**/pontCommandesEcoute.ts` (ciblé) |
| BIM-11 Prix sourcés | studio | grille estimée sans source externe | `src/core/bim/prix/**`, tests `bim02*`, journal BIM-02 |

Fichiers gelés pour cette vague (un agent de la vague 1 y finit un branchement) : `src/core/bim/quantitatif/**`,
`src/ui/bim/**`, `tests/bim01*`, `tests/bimCommandes*`. Un besoin dans ces fichiers = section « Demandes au quantitatif »
du journal du lot ; le coordinateur transmet.
