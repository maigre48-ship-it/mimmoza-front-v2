// supabase/functions/copilot-chat/integration-13-snapshot-inondation.test.ts — INTEGRATION-13 (07/12/2026)
// Bloc « Géorisques » du contexte prédictif de la parcelle (buildPredictiveSnapshotBlock). Le booléen
// `predictive_snapshot.georisques.inondation` est calculé par le site (buildPredictiveSnapshotForCopilot) depuis l'étude
// risk-study enregistrée : vrai = `zone_inondable` OU `ppri`, c'est-à-dire un PPRI et/ou des arrêtés CatNat inondation
// sur la COMMUNE ; faux = niveau « nul » (ni PPRI ni arrêté sur la commune). Ce n'est jamais un fait de la parcelle :
// le bloc ne doit plus écrire « Zone inondable : OUI ⚠️ » ni « Zone inondable : non ».
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

const bloc = (inondation: boolean | null): string =>
  String(index.buildPredictiveSnapshotBlock({ georisques: { nb_risques: 3, inondation, sismique: 1, radon: 1 } }));
const ligneInondation = (b: string) => b.split('\n').find((l) => /inondation|inondable/i.test(l)) ?? '';
const horsCitations = (t: string) => t.replace(/«[^«»]*»/g, '«»');

Deno.test('snapshot, booléen vrai (PPRI et/ou arrêtés sur la commune) → donnée communale, jamais « Zone inondable : OUI »', () => {
  const b = bloc(true);
  na.ok(!/Zone inondable : OUI/.test(b), b);
  const l = ligneInondation(b);
  na.equal(l, '- Inondation : donnée communale — PPRI et/ou arrêté(s) CatNat inondation recensé(s) sur la commune ; exposition de la parcelle non déterminée — à vérifier (ne pas écrire « la parcelle est en zone inondable »)');
  na.ok(!/zone inondable/i.test(horsCitations(l)), l);
});

Deno.test('snapshot, booléen faux (ni PPRI ni arrêté sur la commune) → jamais « Zone inondable : non » ni « hors zone » affirmé', () => {
  const b = bloc(false);
  na.ok(!/Zone inondable : non/.test(b), b);
  const l = ligneInondation(b);
  na.equal(l, '- Inondation : donnée communale — aucun PPRI ni arrêté CatNat inondation recensé sur la commune ; exposition de la parcelle non déterminée (ne pas écrire « hors zone inondable »)');
  na.ok(!/hors zone/i.test(horsCitations(l)), l);
});

Deno.test('snapshot, booléen absent → aucune ligne inondation ; autres lignes Géorisques inchangées', () => {
  const b = bloc(null);
  na.equal(ligneInondation(b), '');
  na.match(b, /### Géorisques \[source: risk-study\]/);
  na.match(b, /- Risques identifiés : 3/);
  na.match(b, /- Zone sismique : 1/);
  na.match(b, /- Radon classe : 1/);
});

Deno.test('snapshot : aucun mot banni ni nom interne dans les lignes inondation', () => {
  for (const v of [true, false]) {
    const l = ligneInondation(bloc(v));
    na.ok(!/\bconformes?\b|\bformellement\b/i.test(l), l);
    na.ok(!/[a-z]+_[a-z_]+/.test(l), l);
  }
});
