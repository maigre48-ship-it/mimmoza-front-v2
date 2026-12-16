// src/spaces/copilot/rendu/controleCoutBilan.test.ts
// CHIFFRAGE-2 — encart « Contrôle du coût des travaux » de la carte du bilan du tchat et exports de la réponse.
//   · lecture (controleCoutBilan.ts) sur des sorties RÉELLES du moteur, calculées ici (opération FICTIVE) ;
//   · interrupteur du site éteint, ou `controle_cout` absent / illisible → carte et export IDENTIQUES à avant ;
//   · verdict en tête, alerte écrite en toutes lettres, mention « à valider par un économiste » toujours présente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { calculerBilanProgramme } from '../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { MENTION_CONTROLE } from '../../../../supabase/functions/_shared/finance/controleCoutTravaux.ts';
import {
  INTERRUPTEUR_CONTROLE_COUT_SITE, LIBELLE_VERDICT, MENTION_CONTROLE_SITE, TITRE_CONTROLE_COUT,
  controleCoutSiteActif, lireControleCoutBilan, tableauxControleCoutBilan,
} from './controleCoutBilan.ts';
import { buildResponseReport } from '../exports/responseExportModel.ts';

const { CopilotFinancialCard } = await import('../components/CopilotFinancialCard.tsx');

/** Opération FICTIVE : R+4, zone A, 16 places en sous-sol, coût non donné (défaut du moteur 1 850 €/m²). */
const E = { titre: 'Résidence d’essai (FICTIF)', sdp_m2: 1190, prix_vente_m2_eur: 4804, foncier_eur: 400_000, niveaux: 5, zone_abc: 'A', places_sous_sol: 16 };
type Sortie = { status: string; data: Record<string, unknown> };
const figer = (v: unknown) => JSON.parse(JSON.stringify(v)) as Sortie;
const SANS = figer(calculerBilanProgramme(E, null, {}));
const SOUS = figer(calculerBilanProgramme(E, null, { controleCout: true }));
const DANS = figer(calculerBilanProgramme({ ...E, cout_travaux_eur_m2_sdp: 2600 }, null, { controleCout: true }));
const COMPTE = figer(calculerBilanProgramme(E, null, { controleCout: true, sousSol: true }));
const carte = (output: unknown, actif?: boolean) => renderToStaticMarkup(createElement(CopilotFinancialCard as never, { call: { id: 'tc', name: 'calculer_bilan_financier', status: 'success', output }, onSend: () => undefined, ...(actif === undefined ? {} : { controleCoutActif: actif }) } as never));
const sansBalises = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const reponse = (output: unknown) => ({ id: 'm1', role: 'assistant', text: 'Bilan (opération fictive).', createdAt: '2026-12-16T10:00:00Z', status: 'complete', toolCalls: [{ id: 'tc', name: 'calculer_bilan_financier', status: 'success', output }] });
const rapport = (output: unknown, controleCout?: boolean) => buildResponseReport({ question: 'Bilan ?', response: reponse(output) as never, ...(controleCout === undefined ? {} : { controleCout }) }, '2026-12-16T10:05:00Z');
const sansControle = (s: Sortie): Sortie => { const { controle_cout: _c, ...data } = s.data; return { ...s, data }; };

test('interrupteur du site : seule la valeur exacte « actif » allume ; éteint par défaut', () => {
  assert.equal(INTERRUPTEUR_CONTROLE_COUT_SITE, 'VITE_CHIFFRAGE_CONTROLE');
  for (const env of [undefined, null, {}, { VITE_CHIFFRAGE_CONTROLE: 'oui' }, { VITE_CHIFFRAGE_CONTROLE: 'ACTIF' }, { VITE_CHIFFRAGE_CONTROLE: true }]) assert.equal(controleCoutSiteActif(env as never), false);
  assert.equal(controleCoutSiteActif({ VITE_CHIFFRAGE_CONTROLE: 'actif' }), true);
});

test('mention du site contenue dans celle du moteur', () => {
  assert.ok(MENTION_CONTROLE.includes(MENTION_CONTROLE_SITE));
});

test('absent ou illisible → null (carte d’avant)', () => {
  assert.equal(lireControleCoutBilan(SANS.data), null);
  for (const v of [undefined, null, 'x', 3, [], {}]) assert.equal(lireControleCoutBilan(v), null);
  const c = SOUS.data.controle_cout as Record<string, unknown>;
  const ref = c.reference as Record<string, unknown>;
  for (const k of [null, 'x', {}, { ...c, verdict: 'inconnu' }, { ...c, verdict: 'toString' }, { ...c, reference: null }, { ...c, reference: { ...ref, bas_eur_m2_sdp: 'x' } },
    { ...c, reference: { ...ref, bas_eur_m2_sdp: 9999 } }, { ...c, cout_retenu_eur_m2_sdp: Number.NaN }]) {
    assert.equal(lireControleCoutBilan({ ...SOUS.data, controle_cout: k }), null, JSON.stringify(k).slice(0, 80));
  }
});

test('sous la fourchette : ATTENTION en tête, fourchette, marges rejouées, sous-sol NON compté, mention', () => {
  const a = lireControleCoutBilan(SOUS.data)!;
  assert.equal(a.verdict, 'sous_fourchette');
  assert.equal(a.alerte, true);
  assert.match(a.titreVerdict, /^ATTENTION/);
  assert.match(a.phraseVerdict!, /^ATTENTION — coût des travaux SOUS la fourchette/);
  assert.deepEqual(a.fourchette.map((l) => l.cle), ['retenu', 'bas', 'centre', 'haut']);
  const ref = (SOUS.data.controle_cout as { reference: Record<string, number> }).reference;
  assert.deepEqual(a.fourchette.slice(1).map((l) => l.nombre), [ref.bas_eur_m2_sdp, ref.central_eur_m2_sdp, ref.haut_eur_m2_sdp]);
  assert.match(a.fourchette[3].detail!, /zone A\b/);
  assert.deepEqual(a.marges.map((l) => l.cle), ['actuelle', 'au_central', 'au_haut', 'avec_sous_sol']);
  assert.equal(a.marges[0].nombre, SOUS.data.marge_sur_ca_pct);
  assert.ok(a.sousSol && a.sousSolNonCompte);
  assert.match(a.sousSol.libelle, /16 places\) — NON compté au bilan/);
  assert.equal(a.sousSol.nombre, 400_000);
  assert.equal(a.ventilation.length >= 4, true);
  assert.equal(a.ventilation[0].nature, 'répartition type (estimée)');
  assert.ok(a.totalVentilation && a.totalVentilation.nombre! > 0);
  assert.equal(a.mention, MENTION_CONTROLE);
});

test('dans la fourchette : pas d’alerte, pas de marge au centre (coût au-dessus du centre)', () => {
  const a = lireControleCoutBilan(DANS.data)!;
  assert.equal(a.verdict, 'dans_fourchette');
  assert.equal(a.alerte, false);
  assert.equal(a.titreVerdict, LIBELLE_VERDICT.dans_fourchette);
  assert.ok(!a.marges.some((m) => m.cle === 'au_central'));
});

test('sous-sol compté au bilan (COPILOT_CHIFFRAGE_SOUS_SOL) : ligne « compté au bilan », plus d’alerte sous-sol', () => {
  const a = lireControleCoutBilan(COMPTE.data)!;
  assert.ok(a.sousSol);
  assert.equal(a.sousSolNonCompte, false);
  assert.match(a.sousSol.libelle, /16 places\) — compté au bilan/);
  assert.equal(a.sousSol.nombre, 400_000);
  assert.ok(a.ventilation.some((v) => v.libelle === 'Stationnements' && v.montantEur === 400_000));
});

test('carte : site éteint (défaut hors Vite) ou contrôle absent → carte identique à celle d’avant', () => {
  const avant = carte(sansControle(SOUS));
  assert.equal(carte(SOUS), avant, 'interrupteur du site éteint par défaut');
  assert.equal(carte(SOUS, false), avant);
  assert.equal(carte(sansControle(SOUS), true), avant, 'allumé sans controle_cout');
  assert.ok(!avant.includes('controle-cout'));
});

test('carte allumée : encart avant « Coût des travaux », verdict en tête, alerte rouge ET écrite', () => {
  const h = carte(SOUS, true);
  assert.ok(h.includes('data-encart="controle-cout"'));
  assert.ok(h.includes('data-verdict="sous_fourchette"'));
  assert.ok(h.includes('role="alert"'));
  assert.ok(h.includes('rgb(220 38 38)'));
  const t = sansBalises(h);
  const i = t.indexOf(TITRE_CONTROLE_COUT);
  assert.ok(i > 0);
  assert.ok(t.indexOf('ATTENTION', i) > i);
  assert.ok(t.includes('Fourchette de référence — centre'));
  assert.ok(t.includes('Marge si coût au centre de la fourchette'));
  assert.ok(t.includes('NON compté au bilan'));
  assert.ok(t.includes('Ventilation du coût de construction'));
  assert.ok(t.includes('à valider par un économiste de la construction'));
  const d = carte(DANS, true);
  assert.ok(!d.includes('role="alert"'));
});

test('exports : rien d’ajouté site éteint ; tableaux et mention ajoutés site allumé', () => {
  const eteint = rapport(SOUS), avant = rapport(sansControle(SOUS)), allume = rapport(SOUS, true);
  assert.deepEqual(eteint, avant);
  const s = allume.sections.find((x) => x.title === 'Résidence d’essai (FICTIF)')!;
  const titres = s.tables.map((t) => t.title);
  assert.ok(titres.includes(TITRE_CONTROLE_COUT));
  assert.ok(titres.includes(`${TITRE_CONTROLE_COUT} — ventilation`));
  assert.ok(s.notes.some((n) => n.startsWith('Contrôle du coût des travaux : ATTENTION') && n.includes('à valider par un économiste')));
  const t = tableauxControleCoutBilan(lireControleCoutBilan(SOUS.data)!);
  assert.equal(t[0].rows[0][0], 'Verdict');
  assert.equal(t[0].rows.at(-1)![0], 'Mention');
});
