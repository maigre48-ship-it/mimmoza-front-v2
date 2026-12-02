/* eslint-disable @typescript-eslint/no-explicit-any -- test : lecture libre des sorties JSON des outils (assertions sur des champs imbriqués) */
// VIS-84 — outil `revue_commentaires` : lecture des remarques de revue, synthèse et propositions ; pertinence du tour.
// deno test --no-lock --no-check --node-modules-dir=none -A supabase/functions/copilot-chat/agent/vis84-revue-commentaires.test.ts
import * as na from 'node:assert/strict';
const assert = (v: unknown, m?: string) => na.ok(v, m);
const assertEquals = (a: unknown, b: unknown) => na.deepStrictEqual(a, b);
const assertMatch = (s: string, re: RegExp) => na.match(s, re);
import { executerOutilRevueCommentaires, lecteurRevueSupabase, OUTIL_REVUE_COMMENTAIRES_DEF, revueCommentairesPertinente, type LectureRevue } from './revue-commentaires.ts';

const U = '00000000-0000-0000-0000-0000000000a1';
const J = '10000000-0000-0000-0000-000000000001';
const L = (id: string, texte: string, pano: string, o: Record<string, unknown> = {}) => ({
  id, job_id: J, parent_id: null, auteur_id: null, lien_id: 'l1', auteur_nom: 'Architecte', support: 'visite360' as const,
  ancrage: { type: 'panorama', panorama: pano, cap_deg: 90, inclinaison_deg: -10 }, texte, statut: 'ouvert' as const, cree_le: `2026-11-28T1${id.length}:00:00Z`, ...o,
});
const LECTURE: LectureRevue = {
  livrables: [{ id: J, type: 'visite360', conversation_id: 'conv-1', resultat: { visite_id: 'vv1' }, termine_le: '2026-11-28T08:00:00Z' }],
  lignes: [
    L('a', 'Changer la faïence de la salle de bain', 'sdb', { cree_le: '2026-11-28T10:00:00Z' }),
    L('b', 'Éclaircir le séjour', 'sejour', { cree_le: '2026-11-28T11:00:00Z' }),
    L('c', 'Le canapé est trop imposant', 'sejour', { cree_le: '2026-11-28T12:00:00Z' }),
    L('d', 'Corrigé', 'sejour', { statut: 'traite', cree_le: '2026-11-28T13:00:00Z' }),
    { ...L('r', 'Plutôt un grès clair', 'sdb'), parent_id: 'a', ancrage: {}, auteur_id: U, lien_id: null, auteur_nom: 'Promoteur', cree_le: '2026-11-28T14:00:00Z' },
  ],
  titres: { sdb: 'Salle de bain', sejour: 'Séjour' },
};

Deno.test('VIS-84 · définition de l’outil (lecture seule, tous modes)', () => {
  assertEquals(OUTIL_REVUE_COMMENTAIRES_DEF.name, 'revue_commentaires');
  assertEquals(OUTIL_REVUE_COMMENTAIRES_DEF.available_in_modes, ['quick', 'advanced', 'report']);
  assertMatch(OUTIL_REVUE_COMMENTAIRES_DEF.description, /LECTURE seule/);
});

Deno.test('VIS-84 · 3 remarques ouvertes résumées, lieux, propositions par thème ; la remarque traitée n’est pas détaillée', async () => {
  const r = await executerOutilRevueCommentaires({}, { userId: U, conversationId: 'conv-1', lire: async () => LECTURE });
  assertEquals(r.status, 'ok');
  assertMatch(r.message!, /3 remarques ouvertes : changer la faïence de la salle de bain \(Salle de bain\), éclaircir le séjour \(Séjour\), le canapé est trop imposant \(Séjour\)/);
  assertMatch(r.message!, /#1 Salle de bain, regard vers l'est — « Changer la faïence de la salle de bain » \(Architecte, relecteur, 1 réponse\(s\)\)/);
  assertMatch(r.message!, /Matériaux et finitions \(remarque 1\) → changer le matériau/);
  assertMatch(r.message!, /Lumière \(remarque 2\)/);
  assertMatch(r.message!, /Mobilier et aménagement \(remarque 3\)/);
  assert(!/Corrigé/.test(r.message!), 'traitée non détaillée');
  // deno-lint-ignore no-explicit-any
  const d = r.data as any;
  assertEquals(d.livrables[0].ouverts, 3);
  assertEquals(d.livrables[0].traites, 1);
  assertEquals(d.livrables[0].visite_id, 'vv1');
});

Deno.test('VIS-84 · statut « traité » : seules les remarques traitées ; sans compte, sans table, sans commentaire', async () => {
  const t = await executerOutilRevueCommentaires({ statut: 'traite' }, { userId: U, conversationId: null, lire: async () => LECTURE });
  assertMatch(t.message!, /1 remarque traitée : corrigé/);
  const sans = await executerOutilRevueCommentaires({}, { userId: null, conversationId: null, lire: async () => LECTURE });
  assertEquals(sans.status, 'error');
  const table = await executerOutilRevueCommentaires({}, { userId: U, conversationId: null, lire: async () => null });
  assertMatch(table.message!, /pas encore activée.*AUCUNE remarque/);
  const vide = await executerOutilRevueCommentaires({}, { userId: U, conversationId: null, lire: async () => ({ livrables: LECTURE.livrables, lignes: [] }) });
  assertMatch(vide.message!, /Aucun commentaire de revue/);
  const panne = await executerOutilRevueCommentaires({}, { userId: U, conversationId: null, lire: async () => { throw new Error('x'); } });
  assertMatch(panne.message!, /pas encore activée/);
});

Deno.test('VIS-84 · lecture service : filtrée par PROPRIÉTAIRE et livrables terminés ; table absente → null', async () => {
  const appels: string[] = [];
  const chaine = (table: string, rep: unknown) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'in', 'order', 'limit']) q[m] = (...a: unknown[]) => { appels.push(`${table}.${m}(${JSON.stringify(a)})`); return q; };
    (q as { then: unknown }).then = (ok: (v: unknown) => void) => ok(rep);
    return q;
  };
  const admin = { from: (t: string) => t === 'studio_jobs' ? chaine(t, { data: LECTURE.livrables, error: null }) : chaine(t, { data: LECTURE.lignes, error: null }) };
  const lu = await lecteurRevueSupabase(admin)!({ userId: U, jobId: null, support: null });
  assertEquals(lu?.lignes.length, 5);
  assert(appels.some((a) => a === `studio_jobs.eq(["user_id","${U}"])`), 'filtre propriétaire');
  assert(appels.some((a) => a === 'studio_jobs.eq(["statut","termine"])'));
  const sansTable = { from: (t: string) => t === 'studio_jobs' ? chaine(t, { data: LECTURE.livrables, error: null }) : chaine(t, { data: null, error: { code: '42P01' } }) };
  assertEquals(await lecteurRevueSupabase(sansTable)!({ userId: U, jobId: null, support: null }), null);
  assertEquals(lecteurRevueSupabase(null), undefined);
});

Deno.test('VIS-84 · pertinence du tour', () => {
  assert(revueCommentairesPertinente(['Qu’ont dit les clients sur la visite ?'.replace('dit', 'dit') + ' leurs remarques']));
  assert(revueCommentairesPertinente(['lis les commentaires de l’architecte']));
  assert(revueCommentairesPertinente(['quels retours sur le film ?']));
  assert(revueCommentairesPertinente(['il reste des remarques à corriger ?']));
  assert(!revueCommentairesPertinente(['fais-moi un film de 30 secondes']));
  assert(!revueCommentairesPertinente(['montre les T3 libres']));
});
