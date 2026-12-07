// C2-BIM-CHIFFRAGE-2 — saisies de l'utilisateur dans la DPGF (datées, refus expliqués, stockage, saisies orphelines).
// node --test src/lib/bim/saisiesDpgf.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { construireDpgf, type Dpgf, type LigneDpgf } from './dpgf.ts';
import { cleSaisiesDpgf, dpgfAvecSaisies, ecrireSaisiesDpgf, ligneSaisissable, lireNombreFr, lireSaisiesDpgf, saisirDpgf, type SaisiesDpgf } from './saisiesDpgf.ts';
import { chiffrageEssai } from './__fixtures__/chiffrageEssai.ts';
import type { Chiffrage, Quantitatif } from './contratChiffrage.ts';

const JOUR = '2026-12-03';
const ligne = (d: Dpgf, id: string): LigneDpgf => d.lots.flatMap((l) => l.lignes).find((l) => l.id === id)!;
const ASC = '17.ascenseur.a-renseigner-1';
const memoire = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
const pas = (r: ReturnType<typeof saisirDpgf>): string => { assert.equal(r.ok, false); return (r as { erreur: string }).erreur; };
const oui = (r: ReturnType<typeof saisirDpgf>): SaisiesDpgf => { assert.equal(r.ok, true, (r as { erreur?: string }).erreur); return (r as { saisies: SaisiesDpgf }).saisies; };

test('nombres à la française : espaces, €, virgule ; vide = case vidée ; texte refusé', () => {
  assert.deepEqual(lireNombreFr('1 250,50 €'), { ok: true, valeur: 1250.5 });
  assert.deepEqual(lireNombreFr('1 250'), { ok: true, valeur: 1250 });
  assert.deepEqual(lireNombreFr('  '), { ok: true, valeur: null });
  assert.deepEqual(lireNombreFr('-3'), { ok: true, valeur: -3 });
  assert.equal(lireNombreFr('douze').ok, false);
  assert.equal(lireNombreFr('1.234,5').ok, false);
});

test('ligne à renseigner : quantité, unité puis prix → ligne chiffrée « utilisateur », datée, total complet', () => {
  const c = chiffrageEssai();
  let d = construireDpgf(c);
  const asc = ligne(d, ASC);
  assert.equal(asc.statut, 'quantite-et-prix-a-renseigner');
  assert.ok(ligneSaisissable(asc, {}));
  let s = oui(saisirDpgf({}, asc, 'prix', '45 000 €', JOUR));
  assert.deepEqual(s[ASC], { prixUnitaireHT: 45000, le: JOUR });
  d = dpgfAvecSaisies(c, { saisies: s }).dpgf;
  assert.equal(ligne(d, ASC).montantHT, null, 'prix sans quantité ni unité : la ligne reste à renseigner');
  assert.equal(ligne(d, ASC).prixUnitaireHT, null);
  s = oui(saisirDpgf(s, ligne(d, ASC), 'quantite', '1', JOUR));
  s = oui(saisirDpgf(s, ligne(dpgfAvecSaisies(c, { saisies: s }).dpgf, ASC), 'unite', 'U', JOUR));
  d = dpgfAvecSaisies(c, { saisies: s }).dpgf;
  const l = ligne(d, ASC);
  assert.equal(l.statut, 'chiffree');
  assert.equal(l.provenancePrix, 'utilisateur');
  assert.equal(l.montantHT, 45000);
  assert.equal(l.sourcePrix, `Prix saisi par l’utilisateur dans la DPGF le ${JOUR}`);
  assert.equal(d.totalHT, 645_000);
  assert.equal(d.complet, true);
  assert.ok(ligneSaisissable(l, s), 'une ligne complétée par vous reste modifiable');
  // Vider le prix : la ligne redevient à renseigner (jamais 0).
  const s2 = oui(saisirDpgf(s, l, 'prix', '', JOUR));
  assert.equal(s2[ASC]!.prixUnitaireHT, undefined);
  const d2 = dpgfAvecSaisies(c, { saisies: s2 }).dpgf;
  assert.equal(ligne(d2, ASC).statut, 'prix-a-renseigner');
  assert.equal(ligne(d2, ASC).montantHT, null);
  assert.equal(d2.totalHT, 600_000);
  // Tout vider : la saisie disparaît.
  let s3 = oui(saisirDpgf(s2, ligne(d2, ASC), 'quantite', '', JOUR));
  s3 = oui(saisirDpgf(s3, ligne(d2, ASC), 'unite', '', JOUR));
  assert.equal(s3[ASC], undefined);
});

test('date propre à chaque saisie : elle prime sur la date générale', () => {
  const d = construireDpgf(chiffrageEssai(), { saisiesLe: '2026-12-01', saisies: { [ASC]: { prixUnitaireHT: 10, quantite: 2, unite: 'U', le: '2026-12-02' } } });
  assert.match(ligne(d, ASC).sourcePrix, /le 2026-12-02$/);
  const d2 = construireDpgf(chiffrageEssai(), { saisiesLe: '2026-12-01', saisies: { [ASC]: { prixUnitaireHT: 10, quantite: 2, unite: 'U' } } });
  assert.match(ligne(d2, ASC).sourcePrix, /le 2026-12-01$/, 'sans date propre : la date générale');
});

test('refus expliqués en français, saisies inchangées', () => {
  const c = chiffrageEssai();
  const d = construireDpgf(c);
  const asc = ligne(d, ASC);
  assert.match(pas(saisirDpgf({}, asc, 'prix', '-5', JOUR)), /ne peut pas être négatif/);
  assert.match(pas(saisirDpgf({}, asc, 'quantite', '-5', JOUR)), /ne peut pas être négative/);
  assert.match(pas(saisirDpgf({}, asc, 'prix', '0', JOUR)), /ne peut pas être nul : laissez la case vide/);
  assert.match(pas(saisirDpgf({}, asc, 'prix', 'douze', JOUR)), /n’est pas un nombre/);
  assert.match(pas(saisirDpgf({}, asc, 'prix', '20000000', JOUR)), /dépasse/);
  assert.match(pas(saisirDpgf({}, asc, 'unite', 'm4', JOUR)), /unité « m4 » inconnue/);
  assert.match(pas(saisirDpgf({}, asc, 'prix', '10', '03/12/2026')), /date/);
  const voile = ligne(d, '03.voile-ext-20.b1');
  assert.equal(ligneSaisissable(voile, {}), false);
  assert.match(pas(saisirDpgf({}, voile, 'prix', '250', JOUR)), /déjà chiffrée par le modèle : pour changer son prix, utilisez « Vos prix »/);
  // Ligne du quantitatif sans prix : quantité MESURÉE et unité du métré non modifiables ici.
  const q: Quantitatif = { format: 'mimmoza-quantitatif', version: 1, empreinteModele: c.empreinteModele, nonQuantifie: [], hypotheses: [],
    lignes: [{ id: '14.robinet.b1', lot: '14', ouvrage: 'robinet', designation: 'Robinet thermostatique', unite: 'U', quantite: 12, source: 'mesure', regle: 'compté', elements: [] }] };
  const rob = ligne(construireDpgf(c, { quantitatif: q }), '14.robinet.b1');
  assert.equal(rob.statut, 'prix-a-renseigner');
  assert.match(pas(saisirDpgf({}, rob, 'quantite', '13', JOUR)), /mesurée sur la maquette/);
  assert.match(pas(saisirDpgf({}, rob, 'unite', 'ml', JOUR)), /vient du métré/);
  const s = oui(saisirDpgf({}, rob, 'prix', '85,5', JOUR));
  const dr = construireDpgf(c, { quantitatif: q, saisies: s });
  assert.equal(ligne(dr, '14.robinet.b1').montantHT, 1026);
});

test('stockage du navigateur : aller-retour, données abîmées écartées, clé par modèle', () => {
  const st = memoire();
  assert.deepEqual(lireSaisiesDpgf(st, 'mzchat-1'), {});
  ecrireSaisiesDpgf(st, 'mzchat-1', { [ASC]: { prixUnitaireHT: 45000, quantite: 1, unite: 'U', le: JOUR } });
  assert.ok(st.m.has(cleSaisiesDpgf('mzchat-1')));
  assert.equal(cleSaisiesDpgf('mzchat-1'), 'mimmoza.bim.saisies-dpgf.v1.mzchat-1');
  assert.deepEqual(lireSaisiesDpgf(st, 'mzchat-1'), { [ASC]: { prixUnitaireHT: 45000, quantite: 1, unite: 'U', le: JOUR } });
  st.setItem(cleSaisiesDpgf('x'), JSON.stringify({ 'a b': { prixUnitaireHT: 1, le: JOUR }, ok: { prixUnitaireHT: 0, le: JOUR }, sansDate: { prixUnitaireHT: 3 }, bon: { prixUnitaireHT: 3, unite: 'zz', le: JOUR } }));
  assert.deepEqual(lireSaisiesDpgf(st, 'x'), { bon: { prixUnitaireHT: 3, le: JOUR } }, 'prix nul, identifiant invalide, sans date, unité inconnue : écartés');
  st.setItem(cleSaisiesDpgf('y'), '{pas du json');
  assert.deepEqual(lireSaisiesDpgf(st, 'y'), {});
  assert.deepEqual(lireSaisiesDpgf(null, 'z'), {});
});

test('saisies d’une version précédente du modèle : comptées à part, jamais appliquées ni à une ligne chiffrée', () => {
  const c: Chiffrage = chiffrageEssai();
  const r = dpgfAvecSaisies(c, { saisies: { 'ancienne.ligne': { prixUnitaireHT: 5, quantite: 1, unite: 'U', le: JOUR }, '03.voile-ext-20.b1': { prixUnitaireHT: 1, le: JOUR } } });
  assert.deepEqual([...r.orphelines].sort(), ['03.voile-ext-20.b1', 'ancienne.ligne']);
  assert.equal(r.dpgf.totalHT, 600_000);
  assert.equal(ligne(r.dpgf, '03.voile-ext-20.b1').prixUnitaireHT, 300);
  assert.ok(!r.dpgf.avertissements.some((a) => /Saisie ignorée/.test(a)), 'pas d’avertissement en double : les orphelines sont dites par l’écran');
});
