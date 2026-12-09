// supabase/functions/relire-plan-v1/tests/relire-plan-v2.test.ts
// LECTURE-PLANS-16 — relire-plan-v1 v2 avec Anthropic SIMULÉ (aucun appel réseau, aucune dépense) : contrôles élargis
// rendus dans le MÊME appel ; mode tuiles REFUSÉ par défaut (décision d'Albé du 09/12) sans réservation ni appel ;
// activé : un appel par lot, réponse tuile par tuile fusionnée par le code, même facturation, même mémoire. Plan FICTIF.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des réponses */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { traiterRelecture, type DependancesRelecture, type LigneRelecture, type MemoireRelectures, type NouvelleRelecture, type ResultatReservation } from '../handler.ts';
import { debitRelecture, NOM_OUTIL_REPONSE } from '../../_shared/plans/relecture.ts';
import { grillePapier } from '../../_shared/plans/relectureTuiles.ts';
import { pngFactice, PLAN } from '../../_shared/plans/relecture.fixtures.ts';

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const PJ = `${UID}/0c0c0c0c-0000-4000-8000-000000000002/20261209-100000-planche-a0.pdf`;
const MODELE = 'claude-sonnet-4-6';
const requete = (c: unknown) => new Request('http://local/relire-plan-v1', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c) });
const reponseApi = (input: unknown, usage = { input_tokens: 9000, output_tokens: 1200 }) => ({ status: 200, json: { content: [{ type: 'tool_use', name: NOM_OUTIL_REPONSE, input }], usage } });

function banc(api: (c: any) => Promise<{ status: number; json: unknown }>, o: { tuiles?: boolean; memoire?: boolean } = {}) {
  const etat = { solde: 100, journal: [] as string[], appels: [] as any[], lignes: [] as (NouvelleRelecture & { id: string; cree_le: string })[] };
  const memoire: MemoireRelectures = {
    chercher: async ({ pieceJointe, page, empreinte }) => {
      const l = etat.lignes.find((x) => x.pieceJointe === pieceJointe && x.page === page && x.empreinte === empreinte);
      return l ? { id: l.id, page: l.page, relecture: l.relecture, decisions: {}, application: null, cout_jetons: l.coutJetons, cout_jetons_reserves: l.coutJetonsReserves, cout_eur_ht: l.coutEurHT, modele: l.modele, cree_le: l.cree_le } as LigneRelecture : null;
    },
    enregistrer: async (r) => { const l = { ...r, id: `l${etat.lignes.length + 1}`, cree_le: '2026-12-09T10:00:00Z' }; etat.lignes.push(l); return { id: l.id, cree_le: l.cree_le }; },
  };
  const d: DependancesRelecture = {
    userId: UID, modele: MODELE,
    reserver: async ({ montant }): Promise<ResultatReservation> => { etat.journal.push(`reserver:${montant}`); etat.solde -= montant; return { ok: true, reservationId: 'r1', solde: etat.solde }; },
    regler: async ({ montant }) => { etat.journal.push(`regler:${montant}`); },
    rembourser: async () => { etat.journal.push('rembourser'); },
    appelerAnthropic: async (c) => { etat.appels.push(c); return api(c); },
    ...(o.tuiles ? { tuilesActives: true } : {}),
    ...(o.memoire ? { memoire } : {}),
  };
  return { d, etat };
}

const CTRL = {
  type_feuille: { type: 'plan_de_niveau', texte_lu: 'PLAN DU REZ-DE-CHAUSSÉE', justification: 'Cartouche.' },
  niveaux: [{ nom: 'Rez-de-chaussée', texte_lu: 'PLAN DU REZ-DE-CHAUSSÉE' }],
  cotes: { presentes: true, exemple_lu: '4,20', justification: null },
  ouvertures_douteuses: [],
};

Deno.test('page entière : contrôles élargis rendus dans le MÊME appel (un seul appel, une seule image)', async () => {
  const { d, etat } = banc(async () => reponseApi({ lisible: true, pieces: [], remarque: null, controles: CTRL }, { input_tokens: 4400, output_tokens: 600 }));
  const r = await traiterRelecture(requete({ image_png_base64: pngFactice(1568, 1109), plan: PLAN, page: 1, contexte: { niveaux_carte: ['Rez-de-chaussée'], format: 'pdf' } }), d);
  const j = await r.json() as any;
  na.equal(r.status, 200, JSON.stringify(j));
  na.equal(etat.appels.length, 1);
  na.equal(etat.appels[0].messages[0].content.filter((b: any) => b.type === 'image').length, 1);
  na.equal(j.relecture.controles.feuille.type, 'plan_de_niveau');
  na.equal(j.relecture.controles.niveaux.concordance, 'concorde');
  na.deepEqual(j.relecture.controles.alertes, []);
  na.equal(j.cout.jetons, debitRelecture(MODELE, 4400, 600));
  na.equal(j.cout.jetons, 1);
});

const g = grillePapier(1189, 841)!;
const corpsTuiles = (indices: number[], numero = 1) => ({
  mode: 'tuiles', grille: { largeur_px: g.largeurPx, hauteur_px: g.hauteurPx, px_par_mm: g.pxParMm, total: g.tuiles.length }, lot: { numero, sur: 5 },
  tuiles: indices.map((i) => ({ indice: i, x: g.tuiles[i].x, y: g.tuiles[i].y, image_png_base64: pngFactice(g.tuiles[i].largeur, g.tuiles[i].hauteur) })),
  plan: PLAN, page: 1, piece_jointe: PJ, appel_id: 'toolu_01Fictif',
});

Deno.test('tuiles DÉSACTIVÉES par défaut : refus 403, aucune réservation, aucun appel au modèle', async () => {
  const { d, etat } = banc(async () => { throw new Error('ne doit pas être appelé'); });
  const r = await traiterRelecture(requete(corpsTuiles([0, 1, 2, 3])), d);
  na.equal(r.status, 403);
  na.equal(((await r.json()) as any).code, 'tuiles_desactivees');
  na.deepEqual(etat.journal, []); na.equal(etat.appels.length, 0);
});

Deno.test('tuiles activées : un appel par lot, fusion par le code, règlement au réel, lot mémorisé (jamais refacturé)', async () => {
  const sortie = { tuiles: [
    { tuile: 0, lisible: true, pieces: [{ piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '24,70', texte_lu: 'Séjour 24,70 m²', justification: 'Étiquette, tuile 0.' }], remarque: null, controles: CTRL },
    { tuile: 1, lisible: true, pieces: [{ piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '24,70', texte_lu: 'SÉJOUR 24,70 m²', justification: 'Même étiquette.' }], remarque: null, controles: { ...CTRL, cotes: { presentes: null, exemple_lu: null, justification: null } } },
  ] };
  // Le modèle simulé répond pour les DEUX premières tuiles reçues (numéros lus dans les légendes de la demande).
  const recues = (c: any) => c.messages[0].content.filter((b: any) => b.type === 'text' && /^Tuile \d+/.test(b.text)).map((b: any) => Number(/^Tuile (\d+)/.exec(b.text)![1]));
  const { d, etat } = banc(async (c) => { const n = recues(c); return reponseApi({ tuiles: sortie.tuiles.map((t, k) => ({ ...t, tuile: n[k] })) }); }, { tuiles: true, memoire: true });
  const r = await traiterRelecture(requete(corpsTuiles([0, 1, 2, 3])), d);
  const j = await r.json() as any;
  na.equal(r.status, 200, JSON.stringify(j).slice(0, 400));
  na.equal(etat.appels.length, 1);
  na.equal(etat.appels[0].messages[0].content.filter((b: any) => b.type === 'image').length, 4);
  na.equal(etat.appels[0].max_tokens, 8192);
  na.deepEqual(j.relecture.pieces.map((p: any) => p.verdict), ['surface_a_corriger', 'non_relue', 'non_relue']);
  na.deepEqual(j.relecture.tuiles, { indices: [0, 1, 2, 3], total: 20, pxParMm: 4, lot: 1, lots: 5 });
  na.equal(j.relecture.controles.cotes.etat, 'presentes');
  const reel = debitRelecture(MODELE, 9000, 1200);
  na.equal(j.debit_jetons, reel);
  na.ok(j.cout.jetons_reserves >= reel && j.cout.jetons_reserves <= 20);
  na.equal(etat.lignes.length, 1);
  // Même lot redemandé : relecture mémorisée, aucun débit ; un autre lot a une autre empreinte.
  const r2 = await traiterRelecture(requete(corpsTuiles([0, 1, 2, 3])), d);
  const j2 = await r2.json() as any;
  na.equal(j2.deja_relue, true); na.equal(j2.debit_jetons, 0); na.equal(etat.appels.length, 1);
  const r3 = await traiterRelecture(requete(corpsTuiles([4, 5, 6, 7], 2)), d);
  na.equal(r3.status, 200); na.equal(etat.appels.length, 2); na.notEqual(etat.lignes[1].empreinte, etat.lignes[0].empreinte);
});

Deno.test('tuiles activées : réponse sans tuile exploitable → remboursement intégral (502), rien débité', async () => {
  const { d, etat } = banc(async () => reponseApi({ tuiles: [{ tuile: 17, lisible: true, pieces: [] }] }), { tuiles: true });
  const r = await traiterRelecture(requete(corpsTuiles([0, 1])), d);
  na.equal(r.status, 502);
  na.equal(etat.journal.at(-1), 'rembourser');
});
