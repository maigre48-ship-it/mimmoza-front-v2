// supabase/functions/_shared/finance/bilan/mod.ts — point d'entrée du moteur de bilan unique (T3.5 / T3.6).
// Edge (depuis supabase/functions/<fonction>/index.ts) : calculerBilanUnique, à importer de '../_shared/finance/bilan/mod.ts'
// Front : import { calculerBilanUnique } from '@shared/finance/bilan/mod'
export * from './types.ts';
export { DEFAUTS, PAS_SENSIBILITE_DEFAUT } from './defauts.ts';
export { calculerBilanUnique, arrondi2, fmt, moisEntre, dateDuMois } from './moteur.ts';
export { chargeFonciereMaximale } from './inversion.ts';
export { sensibilite, VARIABLES_SENSIBILITE, LIBELLES_SENSIBILITE } from './sensibilite.ts';
export { van, triMensuel, annualiser } from './tri.ts';
// BILAN-2 : bilan « programme » du tchat (SDP → SHAB, TTC → HT, régime d'acquisition, TA + RAP, arrondis uniques).
export { bilanProgramme, entreesDepuisProgramme, arrondirBilan, estIleDeFrance, DEFAUTS_PROGRAMME, LIBELLES_SCENARIOS } from './programme.ts';
export type { EntreesProgramme, ResultatProgramme, HypotheseProgramme, ProgrammeCalcule, BilanArrondi, ScenarioProgramme } from './programme.ts';
// MARCHAND-BILAN-1 : bilan marchand de biens (achat, travaux au barème du simulateur + devis, division, TVA sur marge, TRI, prix d'achat cible).
export { calculerBilanMarchand, prixAchatCible, lignesExportMarchand, REGLES_MARCHAND, tvaSurMarge } from '../marchand/mod.ts';
export type { EntreesMarchand, ResultatMarchand, ResultatPrixCible } from '../marchand/mod.ts';
