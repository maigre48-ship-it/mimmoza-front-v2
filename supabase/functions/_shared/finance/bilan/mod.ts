// supabase/functions/_shared/finance/bilan/mod.ts — point d'entrée du moteur de bilan unique (T3.5 / T3.6).
// Edge (depuis supabase/functions/<fonction>/index.ts) : calculerBilanUnique, à importer de '../_shared/finance/bilan/mod.ts'
// Front : import { calculerBilanUnique } from '@shared/finance/bilan/mod'
export * from './types.ts';
export { DEFAUTS, PAS_SENSIBILITE_DEFAUT } from './defauts.ts';
export { calculerBilanUnique, arrondi2, fmt, moisEntre, dateDuMois } from './moteur.ts';
export { chargeFonciereMaximale } from './inversion.ts';
export { sensibilite, VARIABLES_SENSIBILITE, LIBELLES_SENSIBILITE } from './sensibilite.ts';
export { van, triMensuel, annualiser } from './tri.ts';
