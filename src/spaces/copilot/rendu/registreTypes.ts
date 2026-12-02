// src/spaces/copilot/rendu/registreTypes.ts
// =============================================================================
// UI-2 — Registre FERMÉ : type de bloc → nom du composant React qui le rend (et fichier).
// `RegistreBlocs.tsx` est typé contre cette table (aucun type sans composant, aucun composant hors table) ;
// `rendu.test.ts` vérifie que chaque composant existe et qu'aucun rendu n'exécute de code venu du modèle.
// =============================================================================
import type { TypeBloc } from '../../../../supabase/functions/_shared/conversation/blocs.ts';

export type TypeRendu = TypeBloc | 'bloc_invalide';

export const COMPOSANT_PAR_TYPE: Readonly<Record<TypeRendu, { readonly composant: string; readonly fichier: string }>> = {
  texte: { composant: 'BlocTexteRendu', fichier: 'composants/BlocTexteRendu.tsx' },
  galerie_variantes: { composant: 'GalerieVariantes', fichier: 'composants/GalerieVariantes.tsx' },
  grille_livrables: { composant: 'GrilleLivrables', fichier: 'composants/GrilleLivrables.tsx' },
  synthese_financiere: { composant: 'SyntheseFinanciere', fichier: 'composants/SyntheseFinanciere.tsx' },
  etude_marche: { composant: 'EtudeMarche', fichier: 'composants/EtudeMarche.tsx' },
  galerie_images: { composant: 'GalerieImages', fichier: 'composants/GalerieImages.tsx' },
  liste_documents: { composant: 'ListeDocuments', fichier: 'composants/ListeDocuments.tsx' },
  progression_taches: { composant: 'ProgressionTaches', fichier: 'composants/ProgressionTaches.tsx' },
  apercu_plan: { composant: 'ApercuPlan', fichier: 'composants/ApercuPlan.tsx' },
  apercu_bim: { composant: 'ApercuBim', fichier: 'composants/ApercuBim.tsx' },
  video: { composant: 'CarteVideo', fichier: 'composants/CarteVideo.tsx' },
  visite_virtuelle: { composant: 'CarteVisite', fichier: 'composants/CarteVisite.tsx' },
  action: { composant: 'BlocActions', fichier: 'composants/BlocActions.tsx' },
  configurateur_mission: { composant: 'ConfigurateurMission', fichier: 'composants/ConfigurateurMission.tsx' },
  contraintes_reglementaires: { composant: 'ContraintesReglementaires', fichier: 'composants/ContraintesReglementaires.tsx' },
  bloc_invalide: { composant: 'BlocInvalideRendu', fichier: 'composants/BlocInvalideRendu.tsx' },
};
