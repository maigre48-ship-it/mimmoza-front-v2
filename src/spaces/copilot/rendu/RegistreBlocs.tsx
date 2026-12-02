// src/spaces/copilot/rendu/RegistreBlocs.tsx
// =============================================================================
// UI-2 — REGISTRE FERMÉ des composants autorisés (cahier § 17) : un type de bloc du contrat → un composant React
// écrit à la main. Aucun code produit par le modèle n'est exécuté : le modèle choisit un type, le registre rend.
// Exhaustivité vérifiée à la compilation (type mappé) et par rendu.test.ts (registreTypes.ts).
// =============================================================================
import type { ComponentType } from 'react';
import type { BlocAffiche } from '@shared/conversation/blocs';
import type { TypeRendu } from './registreTypes';
import { BlocTexteRendu } from './composants/BlocTexteRendu';
import { GalerieVariantes } from './composants/GalerieVariantes';
import { GrilleLivrables } from './composants/GrilleLivrables';
import { SyntheseFinanciere } from './composants/SyntheseFinanciere';
import { EtudeMarche } from './composants/EtudeMarche';
import { GalerieImages } from './composants/GalerieImages';
import { ListeDocuments } from './composants/ListeDocuments';
import { ProgressionTaches } from './composants/ProgressionTaches';
import { ApercuPlan } from './composants/ApercuPlan';
import { ApercuBim } from './composants/ApercuBim';
import { CarteVideo } from './composants/CarteVideo';
import { CarteVisite } from './composants/CarteVisite';
import { BlocActions } from './composants/BlocActions';
import { ConfigurateurMission } from './composants/ConfigurateurMission';
import { ContraintesReglementaires } from './composants/ContraintesReglementaires';
import { BlocInvalideRendu } from './composants/BlocInvalideRendu';

type Registre = { readonly [K in TypeRendu]: ComponentType<{ bloc: Extract<BlocAffiche, { type: K }> }> };

const REGISTRE: Registre = {
  texte: BlocTexteRendu,
  galerie_variantes: GalerieVariantes,
  grille_livrables: GrilleLivrables,
  synthese_financiere: SyntheseFinanciere,
  etude_marche: EtudeMarche,
  galerie_images: GalerieImages,
  liste_documents: ListeDocuments,
  progression_taches: ProgressionTaches,
  apercu_plan: ApercuPlan,
  apercu_bim: ApercuBim,
  video: CarteVideo,
  visite_virtuelle: CarteVisite,
  action: BlocActions,
  configurateur_mission: ConfigurateurMission,
  contraintes_reglementaires: ContraintesReglementaires,
  bloc_invalide: BlocInvalideRendu,
};

/** Rend un bloc DÉJÀ VALIDÉ. Un type hors registre (impossible après validation) donne le repli lisible. */
export function RenduBloc({ bloc }: { bloc: BlocAffiche }) {
  const Composant = (REGISTRE as Record<string, ComponentType<{ bloc: BlocAffiche }> | undefined>)[bloc.type];
  if (!Composant) return <BlocInvalideRendu bloc={{ type: 'bloc_invalide', typeOrigine: String(bloc.type), raison: 'type hors registre' }} />;
  return <Composant bloc={bloc} />;
}
