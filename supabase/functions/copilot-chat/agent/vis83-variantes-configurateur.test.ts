/* eslint-disable @typescript-eslint/no-explicit-any -- test : lecture libre des sorties JSON des outils (assertions sur des champs imbriqués) */
// VIS-83 — outils `variantes_facade` et `configurateur_lot` : phrase → commande du pont validée (carte commande-studio),
// pertinence du tour. Non branchés dans index.ts (branchement décrit dans le rapport VIS-83).
// deno test --no-lock --no-check --node-modules-dir=none -A supabase/functions/copilot-chat/agent/vis83-variantes-configurateur.test.ts
import * as na from 'node:assert/strict';
const assert = (v: unknown, m?: string) => na.ok(v, m);
const assertEquals = (a: unknown, b: unknown) => na.deepStrictEqual(a, b);
import {
  configurateurPertinent, executerOutilConfigurateurLot, executerOutilVariantesFacade, variantesPertinentes, OUTIL_CONFIGURATEUR_LOT_DEF, OUTIL_VARIANTES_FACADE_DEF,
} from './variantes-configurateur.ts';
import { CATALOGUE_COMMANDES_CHAT } from '../../../../src/spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts';

const T = 1_795_900_000_000;
const env = (texteRecu: string) => ({ texteRecu, maintenant: () => T });

Deno.test('variantes_facade : « bois et zinc et néo-basque côte à côte » → commande validée, styles lus', () => {
  const r = executerOutilVariantesFacade({}, env('montre-moi la façade en bois et zinc et en néo-basque côte à côte'));
  assertEquals(r.status, 'ok');
  const d = r.data as Record<string, any>;
  assertEquals(d.carte, 'commande-studio');
  assertEquals(d.commande.id, 'variantes-facade');
  assertEquals(d.commande.params.action, 'comparer');
  assertEquals(d.variantes_facade.styles, ['contemporain_bois_zinc', 'neo_basque']);
  assertEquals(d.emis_le, T);
  assert(r.message.includes('A · contemporain bois et zinc, B · néo-basque'));
});

Deno.test('variantes_facade : « je retiens la B » → action retenir, variante B ; sans lettre : question', () => {
  const r = executerOutilVariantesFacade({}, env('ok je retiens la B'));
  assertEquals((r.data as any).commande.params, { action: 'retenir', demande: 'ok je retiens la B', variante: 'B' });
  assert(r.message.includes('prochain rendu Unreal'));
  assertEquals(executerOutilVariantesFacade({ action: 'retenir' }, env('je retiens celle-là')).status, 'error');
  assertEquals(executerOutilVariantesFacade({ mode: 'diagonale' }, env('x')).status, 'ok'); // mode inconnu ignoré
});

Deno.test('configurateur_lot : finitions du A305, action déduite de la phrase', () => {
  const r = executerOutilConfigurateurLot({ sol: 'parquet foncé', cuisine: 'chêne' }, env('pour le A305 : parquet foncé et cuisine chêne'));
  const d = r.data as Record<string, any>;
  assertEquals(d.commande.id, 'configurateur-lot');
  assertEquals(d.commande.params.lot, 'A305');
  assertEquals(d.commande.params.action, 'choisir');
  assertEquals(d.configurateur_lot.choix, { sol: 'parquet foncé', cuisine: 'chêne' });
  assertEquals((executerOutilConfigurateurLot({}, env('la fiche PDF des finitions du a305')).data as any).commande.params.action, 'pdf');
  const img = executerOutilConfigurateurLot({}, env("l'image du logement A305 avec ces finitions"));
  assertEquals((img.data as any).commande.params.action, 'image');
  assert(img.message.includes('interieur-images'));
  assertEquals(executerOutilConfigurateurLot({}, env('parquet foncé')).status, 'error');
});

Deno.test('pertinence du tour et définitions', () => {
  assert(variantesPertinentes(['montre-moi la façade en bois et zinc et en néo-basque côte à côte']));
  assert(variantesPertinentes(['je retiens la B']));
  assert(!variantesPertinentes(['ajoute une fenêtre au 2e']));
  assert(configurateurPertinent(['pour le A305 : parquet foncé et cuisine chêne']));
  assert(!configurateurPertinent(['montre-moi les T3 libres']));
  for (const d of [OUTIL_VARIANTES_FACADE_DEF, OUTIL_CONFIGURATEUR_LOT_DEF]) assert(d.description.length > 200);
  for (const id of ['variantes-facade', 'configurateur-lot']) assertEquals(CATALOGUE_COMMANDES_CHAT.find((e) => e.id === id)?.contrat, 'VIS-83');
});
