// supabase/functions/copilot-chat/agent/faisa-garde-emprise.ts
// =============================================================
// FAISA-URBA-1 (F3 « surfaces optimistes ») — GARDE « EMPRISE NON BORNÉE PAR UNE RÈGLE LUE ».
//
// Constat (AUDIT-MODULES-1 § 1.3, écart 3 ; fixture Lyon 3e EM0156) : quand le règlement lu ne donne AUCUNE emprise au
// sol chiffrée, l'enveloppe d'urbanisme ne retient que la surface à l'intérieur des reculs — 4 662 m² sur un terrain de
// 4 696 m² (99 %) à Lyon, reculs nuls. M06 multiplie ensuite cette emprise par les niveaux : le promoteur voit une
// surface de plancher que la pleine terre, l'emprise réelle, le stationnement et les prospects réduiront fortement.
//
// Ce module est PUR. Il ne corrige AUCUN chiffre et n'invente AUCUNE règle (aucun coefficient « par défaut ») : il
// signale que l'emprise retenue n'est bornée que par les reculs, avec la part du terrain qu'elle représente, et le dit
// dans le programme. Interrupteur COPILOT_FAISA_GARDE_EMPRISE (ÉTEINT par défaut).
// =============================================================

import { valeurInterrupteur } from "../../_shared/config/interrupteurs.ts";
export const INTERRUPTEUR_GARDE_EMPRISE = 'COPILOT_FAISA_GARDE_EMPRISE';
/** SEULE la valeur exacte « actif » allume la garde. */
export function gardeEmpriseActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_GARDE_EMPRISE) === 'actif';
}

export interface GardeEmprise {
  readonly emprise_m2: number;
  readonly surface_terrain_m2: number | null;
  /** Part du terrain couverte par l'emprise retenue (%, arrondie à l'unité), ou null sans surface de terrain. */
  readonly part_terrain_pct: number | null;
  /** Règles non lues qui auraient pu borner l'emprise (« emprise au sol maximale », « pleine terre minimale »). */
  readonly regles_non_lues: readonly string[];
  readonly texte: string;
}

const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const m2 = (v: number) => `${Math.round(v).toLocaleString('fr-FR').replace(/ | /g, ' ')} m²`;

/**
 * Garde de l'emprise utilisée par M06. `donneesM03` : `donnees` livrées par M03 (emprise_max_m2, surface_terrain_m2,
 * manquants de l'enveloppe). `empriseProgrammeM2` : emprise réellement multipliée par les niveaux dans M06.
 * Renvoie null quand l'emprise est bornée par une règle lue (CES lu, emprise déclarée ou lue par ailleurs), ou quand
 * l'emprise du programme n'est pas celle de l'enveloppe. Pure.
 */
export function gardeEmprise(donneesM03: Readonly<Record<string, unknown>>, empriseProgrammeM2: number | null): GardeEmprise | null {
  const emprise = nb(donneesM03.emprise_max_m2);
  if (emprise === null || emprise <= 0 || empriseProgrammeM2 === null || Math.abs(empriseProgrammeM2 - emprise) > 0.5) return null;
  const manquants = Array.isArray(donneesM03.manquants) ? (donneesM03.manquants as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  // Seul signal fiable : l'enveloppe déclare elle-même l'emprise au sol « non prise en compte ».
  if (!manquants.some((m) => /^emprise au sol/i.test(m.trim()))) return null;
  const nonLues = ['emprise au sol maximale', ...(manquants.some((m) => /^pleine terre/i.test(m.trim())) ? ['pleine terre minimale'] : [])];
  const S = nb(donneesM03.surface_terrain_m2);
  const part = S !== null && S > 0 ? Math.round(emprise / S * 100) : null;
  const texte =
    `**Emprise non bornée par une règle lue** : l’emprise retenue (${m2(emprise)}${part !== null ? `, soit ${part} % du terrain de ${m2(S!)}` : ''}) ` +
    `n’est limitée que par les reculs ; aucune règle ${nonLues.map((r) => (/^[aeiouyhéè]/i.test(r) ? `d’${r}` : `de ${r}`)).join(' ni ')} n’a été lue dans le règlement. ` +
    'La surface de plancher ci-dessus en découle : c’est un majorant, que l’emprise au sol réelle, la pleine terre, le stationnement et les prospects réduiront. ' +
    'Faites lire ces règles par un professionnel avant tout engagement sur un prix de terrain.';
  return { emprise_m2: emprise, surface_terrain_m2: S, part_terrain_pct: part, regles_non_lues: nonLues, texte };
}
