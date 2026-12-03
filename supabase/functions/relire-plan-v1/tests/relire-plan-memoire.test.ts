// supabase/functions/relire-plan-v1/tests/relire-plan-memoire.test.ts
// RELECTURE-PLANS-2 — mémoire du serveur de relire-plan-v1 (table plan_relectures SIMULÉE en mémoire) : la même page
// d'un même fichier, lue de la même façon, n'est JAMAIS refacturée ; une autre page l'est ; la table absente ne bloque
// rien ; une pièce jointe hors du dossier de l'appelant est refusée. Anthropic et jetons simulés. Données FICTIVES.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des réponses JSON */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { traiterRelecture, type DependancesRelecture, type LigneRelecture, type MemoireRelectures, type NouvelleRelecture, type ResultatReservation } from '../handler.ts';
import { debitRelecture, empreinteRelecture, NOM_OUTIL_REPONSE, validerEntreeRelecture } from '../../_shared/plans/relecture.ts';
import { pngFactice, PLAN } from '../../_shared/plans/relecture.fixtures.ts';

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const AUTRE = '0a0a0a0a-0000-4000-8000-000000000099';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const MODELE = 'claude-sonnet-4-6';
const PJ = `${UID}/${CONV}/20261203-100000-rdc.pdf`;
const corps = (o: Record<string, unknown> = {}) => ({ image_png_base64: pngFactice(1568, 1109), plan: PLAN, page: 1, conversation_id: CONV, piece_jointe: PJ, appel_id: 'toolu_01Fictif', ...o });
const requete = (c: unknown) => new Request('http://local/relire-plan-v1', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c) });
const SORTIE = { lisible: true, pieces: [{ piece_id: 'p1', verdict: 'surface_a_corriger', valeur_vue: '24,70', texte_lu: 'Séjour 24,70 m²', justification: 'Étiquette au centre.' }], remarque: null };

/** Table plan_relectures simulée : unicité (utilisateur, pièce jointe, page, empreinte), comme la migration. */
function tableSimulee(o: { absente?: boolean } = {}) {
  const lignes: (NouvelleRelecture & { id: string; cree_le: string; decisions: unknown; application: unknown })[] = [];
  const memoire: MemoireRelectures = {
    chercher: async ({ pieceJointe, page, empreinte }) => {
      if (o.absente) throw new Error('relation "public.plan_relectures" does not exist');
      const l = lignes.find((x) => x.pieceJointe === pieceJointe && x.page === page && x.empreinte === empreinte);
      return l ? { id: l.id, page: l.page, relecture: l.relecture, decisions: l.decisions, application: l.application, cout_jetons: l.coutJetons, cout_jetons_reserves: l.coutJetonsReserves, cout_eur_ht: String(l.coutEurHT), modele: l.modele, cree_le: l.cree_le } as LigneRelecture : null;
    },
    enregistrer: async (r) => {
      if (o.absente) throw new Error('relation "public.plan_relectures" does not exist');
      if (lignes.some((x) => x.pieceJointe === r.pieceJointe && x.page === r.page && x.empreinte === r.empreinte)) throw new Error('duplicate key');
      const l = { ...r, id: `0e0e0e0e-0000-4000-8000-00000000000${lignes.length + 1}`, cree_le: '2026-12-03T10:00:00Z', decisions: { p1: 'accepte' }, application: null };
      lignes.push(l);
      return { id: l.id, cree_le: l.cree_le };
    },
  };
  return { memoire, lignes };
}

function banc(solde: number, memoire: MemoireRelectures | null) {
  const etat = { solde, appels: 0, journal: [] as string[] };
  const d: DependancesRelecture = {
    userId: UID, modele: MODELE, memoire,
    reserver: async ({ montant }): Promise<ResultatReservation> => {
      etat.journal.push(`reserver:${montant}`);
      if (etat.solde < montant) return { ok: false, code: 'solde_insuffisant', solde: etat.solde };
      etat.solde -= montant;
      return { ok: true, reservationId: `r${etat.journal.length}`, solde: etat.solde };
    },
    regler: async ({ montant }) => { etat.journal.push(`regler:${montant}`); etat.solde += 3 - montant; },
    rembourser: async () => { etat.journal.push('rembourser'); },
    appelerAnthropic: async () => { etat.appels += 1; return { status: 200, json: { content: [{ type: 'tool_use', name: NOM_OUTIL_REPONSE, input: SORTIE }], usage: { input_tokens: 4200, output_tokens: 350 } } }; },
    conversationDeLAppelant: async (id) => id === CONV,
  };
  return { d, etat };
}

Deno.test('mémoire : 1re relecture payée et enregistrée ; la même page relue ensuite est rendue SANS débit ni appel', async () => {
  const t = tableSimulee();
  const { d, etat } = banc(50, t.memoire);
  const r1: any = await (await traiterRelecture(requete(corps()), d)).json();
  const reel = debitRelecture(MODELE, 4200, 350);
  na.equal(r1.ok, true);
  na.equal(r1.deja_relue, false);
  na.equal(r1.debit_jetons, reel);
  na.equal(r1.memoire.id, t.lignes[0]!.id);
  na.equal(t.lignes.length, 1);
  const l = t.lignes[0]!;
  na.equal(l.pieceJointe, PJ); na.equal(l.page, 1); na.equal(l.niveauId, 'n0'); na.equal(l.appelId, 'toolu_01Fictif'); na.equal(l.conversationId, CONV);
  na.equal(l.coutJetons, reel); na.equal(l.modele, MODELE); na.match(l.empreinte, /^[0-9a-f]{64}$/);
  const v = validerEntreeRelecture(corps());
  if (!v.ok) throw new Error(v.message);
  na.equal(l.empreinte, await empreinteRelecture(v.entree));
  const soldeApres = etat.solde;

  // Même page, même lecture (autre appareil) : relecture mémorisée, aucune réservation, aucun appel au modèle.
  const r2: any = await (await traiterRelecture(requete(corps({ appel_id: 'toolu_autre' })), d)).json();
  na.equal(r2.ok, true);
  na.equal(r2.deja_relue, true);
  na.equal(r2.debit_jetons, 0);
  na.equal(r2.cout.jetons, reel, 'coût de la première relecture rappelé');
  na.deepEqual(r2.memoire.decisions, { p1: 'accepte' });
  na.deepEqual(r2.relecture, r1.relecture);
  na.equal(etat.appels, 1);
  na.equal(etat.solde, soldeApres);
  na.deepEqual(etat.journal.filter((x) => x.startsWith('reserver')).length, 1);

  // Autre page du même fichier : nouvelle relecture, nouveau débit.
  const r3: any = await (await traiterRelecture(requete(corps({ page: 2 })), d)).json();
  na.equal(r3.deja_relue, false);
  na.equal(etat.appels, 2);
  na.equal(t.lignes.length, 2);
});

Deno.test('mémoire indisponible (table absente) : la relecture marche comme avant, memoire null', async () => {
  const t = tableSimulee({ absente: true });
  const { d, etat } = banc(50, t.memoire);
  const r: any = await (await traiterRelecture(requete(corps()), d)).json();
  na.equal(r.ok, true);
  na.equal(r.memoire, null);
  na.equal(r.deja_relue, false);
  na.equal(etat.appels, 1);
  // Sans pièce jointe : pas de mémoire, comportement de RELECTURE-PLANS-1.
  const { d: d2 } = banc(50, tableSimulee().memoire);
  const sans: any = await (await traiterRelecture(requete(corps({ piece_jointe: undefined })), d2)).json();
  na.equal(sans.ok, true);
  na.equal(sans.memoire, null);
});

Deno.test('pièce jointe hors du dossier de l’appelant ou appel_id invalide', async () => {
  const { d, etat } = banc(50, tableSimulee().memoire);
  const r = await traiterRelecture(requete(corps({ piece_jointe: `${AUTRE}/${CONV}/20261203-100000-rdc.pdf` })), d);
  na.equal(r.status, 400);
  na.equal(etat.appels, 0);
  na.deepEqual(etat.journal, []);
  const t = tableSimulee();
  const b = banc(50, t.memoire);
  const ok: any = await (await traiterRelecture(requete(corps({ appel_id: 'a b;drop' })), b.d)).json();
  na.equal(ok.ok, true);
  na.equal(t.lignes[0]!.appelId, null, 'appel_id invalide ignoré');
});
