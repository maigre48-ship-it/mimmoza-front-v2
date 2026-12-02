// supabase/functions/copilot-chat/agent/orch3-dispositif.test.ts
// ORCH-3 défaut 7 — get_dispositif_fiscal (index.ts) : pour le Denormandie (réduction d'impôt), plus de « demande la TMI » ;
// le champ impot_a_absorber dit ce qui compte (un impôt annuel au moins égal à la réduction). Jeanbrun : inchangé.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('../index.ts'); } finally { D.serve = servir; }
const appeler = (input: Record<string, unknown>) => index.toolDispositifFiscal(input, {});
const DENORMANDIE = { dispositif: 'denormandie', prix_acquisition: 150_000, travaux: 60_000, surface_m2: 55, zone: 'B1', loyer_mensuel: 650 };

Deno.test('ORCH-3 — Denormandie sans TMI : la TMI n’est pas réclamée, l’impôt à absorber est donné', async () => {
  const r = await appeler(DENORMANDIE);
  na.equal(r.status, 'ok'); na.equal(r.data.statut, 'calcul');
  na.equal(r.data.tmi_utile, false);
  na.doesNotMatch(String(r.data.avertissement_tmi), /demande-la/);
  const a = r.data.impot_a_absorber;
  na.equal(a.reduction_annuelle_eur, Math.round(r.data.resultat.avantageAnnuelEur));
  na.equal(a.verdict, 'non_verifie'); na.match(a.question_utile, /impôt sur le revenu annuel/);
});

Deno.test('ORCH-3 — Denormandie avec impôt annuel : part absorbée et part perdue calculées par le code', async () => {
  const r = await appeler({ ...DENORMANDIE, impot_revenu_annuel: 1000 });
  const a = r.data.impot_a_absorber;
  na.equal(a.impot_annuel_fourni_eur, 1000);
  na.equal(a.absorbee_eur, Math.min(1000, a.reduction_annuelle_eur));
  na.equal(a.perdue_eur, Math.max(0, a.reduction_annuelle_eur - 1000));
});

Deno.test('ORCH-3 — Jeanbrun (amortissement) : la TMI reste demandée, comme avant', async () => {
  const r = await appeler({ dispositif: 'jeanbrun_neuf', prix_acquisition: 250_000, surface_m2: 60, zone: 'B1', loyer_mensuel: 800 });
  na.equal(r.data.tmi_utile, true); na.match(String(r.data.avertissement_tmi), /30 % retenu par défaut.*demande-la/s);
  na.equal(r.data.impot_a_absorber, null);
});

Deno.test('ORCH-3 — schéma et prompt : TMI « sans effet » sur une réduction, impot_revenu_annuel déclaré', () => {
  const def = index.TOOLS.find((t: { name: string }) => t.name === 'get_dispositif_fiscal');
  na.match(def.input_schema.properties.tmi.description, /SANS EFFET sur une réduction d'impôt/);
  na.ok(def.input_schema.properties.impot_revenu_annuel);
  const p = index.buildSystemPrompt({ vertical: 'promoteur', route: '/mimmozia' }, 'advanced');
  na.match(p, /Pour une RÉDUCTION d'impôt, ne demande JAMAIS la TMI/);
});
