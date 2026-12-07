// supabase/functions/_shared/finance/marchand/mod.ts — point d'entrée du bilan MARCHAND DE BIENS (MARCHAND-BILAN-1).
// Edge : import { calculerBilanMarchand } from '../_shared/finance/marchand/mod.ts'
// Front : import { calculerBilanMarchand } from '@shared/finance/marchand/mod' (ou chemin relatif en .ts)
export { calculerBilanMarchand, prixAchatCible, lignesExportMarchand } from './bilan.ts';
export type { EntreesMarchand, ResultatMarchand, ResultatPrixCible, LotRevente, TravauxMarchand, DevisTravaux, FinancementMarchand, RegimeAcquisition, Poste, HypotheseMarchand, Tri } from './bilan.ts';
export { REGLES_MARCHAND, tvaSurMarge, tvaIncluse, regimeTvaRevente } from './regles.ts';
export type { RegleFiscale, NatureBien, RegimeTvaRevente } from './regles.ts';
export { computeTravauxSimulation, computeComplexityCoef, computeDefaultBufferPct } from './travaux/simulateur.ts';
export { TRAVAUX_PRICING_V1 } from './travaux/bareme.ts';
export type * from './travaux/types.ts';
export { CHAT_BILAN_MARCHAND_SCHEMA, executerBilanMarchandTchat, entreesDepuisTchat } from './chat.ts';
