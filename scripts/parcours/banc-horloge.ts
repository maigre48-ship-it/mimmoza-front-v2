// scripts/parcours/banc-horloge.ts — PARCOURS-BANC-1 : horloge FIXE du banc (09/12/2026 10:00 UTC), posée avant tout
// autre import. Le moteur DVF (dvf-comparables-v1) choisit les millésimes à lire d'après « aujourd'hui » : sans horloge
// fixe, le score changerait avec la date du jour. `new Date(x)` (avec argument) n'est pas touché.
export const INSTANT_BANC = Date.UTC(2026, 11, 9, 10, 0, 0);
const DateOrigine = Date;
if (!(globalThis as { __horlogeBanc?: boolean }).__horlogeBanc) {
  class DateBanc extends DateOrigine {
    constructor(...a: unknown[]) {
      if (a.length) super(...(a as [string | number])); else super(INSTANT_BANC);
    }
    static now(): number { return INSTANT_BANC; }
  }
  (globalThis as { Date: DateConstructor }).Date = DateBanc as unknown as DateConstructor;
  (globalThis as { __horlogeBanc?: boolean }).__horlogeBanc = true;
}
