// supabase/functions/copilot-chat/agent/integration4-dispositif.test.ts
// INTEGRATION-4 — B1 et B2 (QUALITE-1 § 4) : get_dispositif_fiscal.
//   B1 : les retours portaient `ok: true` sans `status` → l'orchestrateur (output.status === 'ok') affichait l'outil en échec.
//   B2 : num() rend undefined, jamais null → « prix absent » et « TMI par défaut » n'étaient jamais détectés.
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

Deno.test('INTEGRATION-4 B1 — chaque branche de get_dispositif_fiscal renvoie status « ok » (plus de clé ok)', async () => {
  const cas: Array<[Record<string, unknown>, string]> = [
    [{}, 'liste'],
    [{ dispositif: 'pinel' }, 'dispositif_clos'],
    [{ dispositif: 'dispositif_imaginaire' }, 'dispositif_inconnu'],
    [{ dispositif: 'denormandie' }, 'explication'],
    [{ dispositif: 'denormandie', prix_acquisition: 200_000, travaux: 80_000, surface_m2: 60, zone: 'B1', loyer_mensuel: 700 }, 'calcul'],
  ];
  for (const [entree, statut] of cas) {
    const r = await appeler(entree);
    na.equal(r.status, 'ok', `${statut} : status`);
    na.equal('ok' in r, false, `${statut} : plus de clé « ok »`);
    na.equal(r.data.statut, statut);
  }
});

Deno.test('INTEGRATION-4 B2 — prix absent → mode explication (et non un calcul sur un prix undefined)', async () => {
  for (const prix of [undefined, 'pas un nombre', 0, -5]) {
    const r = await appeler({ dispositif: 'jeanbrun_neuf', prix_acquisition: prix });
    na.equal(r.data.statut, 'explication', `prix ${String(prix)}`);
    na.equal(r.data.resultat, undefined);
  }
});

Deno.test('INTEGRATION-4 B2 — TMI absente → 30 % par défaut SIGNALÉ ; TMI fournie → non signalé', async () => {
  const base = { dispositif: 'denormandie', prix_acquisition: 200_000, travaux: 80_000, surface_m2: 60, zone: 'B1', loyer_mensuel: 700 };
  const sans = await appeler(base);
  na.equal(sans.data.statut, 'calcul');
  na.equal(sans.data.tmi_par_defaut, true);
  na.match(String(sans.data.avertissement_tmi), /30 % retenu par défaut/);
  const avec = await appeler({ ...base, tmi: 41 });
  na.equal(avec.data.tmi_par_defaut, false);
  na.equal(avec.data.avertissement_tmi, null);
  const texte = await appeler({ ...base, tmi: '11' });
  na.equal(texte.data.tmi_par_defaut, false, 'TMI en texte acceptée par num()');
});
