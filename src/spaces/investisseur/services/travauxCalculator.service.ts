// src/spaces/investisseur/services/travauxCalculator.service.ts
// MARCHAND-BILAN-1 : ADAPTATEUR. Le calcul du simulateur de travaux vit désormais dans
// supabase/functions/_shared/finance/marchand/travaux/simulateur.ts, appelé aussi par le bilan marchand.
export {
  computeComplexityCoef,
  computeDefaultBufferPct,
  computeTravauxSimulation,
} from "../../../../supabase/functions/_shared/finance/marchand/travaux/simulateur.ts";
