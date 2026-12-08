// src/spaces/investisseur/services/travauxPricing.config.ts
// MARCHAND-BILAN-1 : ADAPTATEUR. Le barème du simulateur de travaux vit désormais dans
// supabase/functions/_shared/finance/marchand/travaux/bareme.ts (même barème pour le site, le tchat et le bilan marchand).
export { TRAVAUX_PRICING_V1 } from "../../../../supabase/functions/_shared/finance/marchand/travaux/bareme.ts";
