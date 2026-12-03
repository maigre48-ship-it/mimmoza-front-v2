// supabase/functions/copilot-chat/agent/commande-image-allume.test.ts
// INTEGRATION-7 — interrupteur COPILOT_COMMANDE_IMAGES ALLUMÉ : l'outil commander_image est dans TOOLS (3 modes) et dans
// le registre avec SES métadonnées (META_INTERRUPTEURS, version suffixée), jamais les valeurs prudentes par défaut.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { META_INTERRUPTEURS } from '../../_shared/registre/meta-copilot.ts';

Deno.test('COPILOT_COMMANDE_IMAGES=actif — outil présent, métadonnées propres, confirmation en deux temps', async () => {
  Deno.env.set('COPILOT_COMMANDE_IMAGES', 'actif');
  const D = Deno as any;
  const servir = D.serve;
  D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
  let index: any;
  try { index = await import('../index.ts'); } finally { D.serve = servir; Deno.env.delete('COPILOT_COMMANDE_IMAGES'); }
  na.equal(index.TOOLS.filter((t: { name: string }) => t.name === 'commander_image').length, 1);
  for (const m of ['quick', 'advanced', 'report']) na.ok(index.toolsForMode(m).some((t: { name: string }) => t.name === 'commander_image'), m);
  const d = index.REGISTRE.obtenir('commander_image');
  na.ok(d && META_INTERRUPTEURS.commander_image);
  na.equal(d.confirmation, 'outil-deux-temps');
  na.equal(d.risque, 'eleve');
  na.match(d.version, /\+commander_image$/);
  na.match(index.REGISTRE.version, /commander_image/);
});
