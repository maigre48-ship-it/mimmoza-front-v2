// BIM-04 — outil de l'agent `bim_cout_travaux` (supabase/functions/copilot-chat/agent/bim-travaux.ts, module pur) :
// arguments, refus motivés, commandes du pont validées, ouverture de la maquette avec lots, lecture des prix CSV.
import assert from 'node:assert/strict';
import test from 'node:test';
import { executerOutilBimTravaux, OUTIL_BIM_TRAVAUX_DEF } from '../../../supabase/functions/copilot-chat/agent/bim-travaux.ts';
import { actionDepuisDemande, bimPertinent, commandeBim, lirePrixCsv, lotsDepuisTexte, validerReglagesBim } from './commandesBim.ts';
import { entreeCatalogue, validerCommandeChat } from '../../spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts';

const env = (texteRecu = '') => ({ texteRecu, maintenant: () => 1_000 });
type Data = { carte: string; commande?: { id: string; params: Record<string, unknown> }; bim: { action: string; lots?: string[] }; emis_le: number };

test('déclaration : nom, actions et argument lots', () => {
  assert.equal(OUTIL_BIM_TRAVAUX_DEF.name, 'bim_cout_travaux');
  const p = OUTIL_BIM_TRAVAUX_DEF.input_schema.properties as Record<string, { enum?: string[] }>;
  // BIM-16 (règle changée : 6 actions ajoutées pour tout piloter par le chat).
  assert.deepEqual(p.action!.enum, ['maquette-ifc', 'chiffrer-lots', 'chiffrer-dpgf', 'appliquer-prix', 'telecharger-dpgf', 'telecharger-ifc', 'voir-maquette', 'controle-pmr', 'plans', 'prix-ouvrage', 'structure', 'regenerer', 'contexte-reel']);
  assert.ok('lots' in p);
});

test('catalogue du pont : 4 commandes BIM ajoutées, validées par le pont', () => {
  for (const id of ['bim-maquette-ifc', 'bim-chiffrer', 'bim-appliquer-prix', 'bim-telecharger']) assert.ok(entreeCatalogue(id), id);
  assert.equal(validerCommandeChat('bim-chiffrer', { niveau: 'apd' }).ok, false);
  assert.equal(validerCommandeChat('bim-telecharger', {}).ok, false);
});

test('chiffrer par corps d’état avec réglages → commande bim-chiffrer niveau lot', () => {
  const r = executerOutilBimTravaux({ action: 'chiffrer-lots', departement: '64', aleas_pct: 5, tva_pct: 10 }, env());
  assert.equal(r.status, 'ok');
  const d = r.data as unknown as Data;
  assert.equal(d.carte, 'commande-studio');
  assert.deepEqual(d.commande, { id: 'bim-chiffrer', params: { niveau: 'lot', departement: '64', aleas: 5, tva: 10 } });
  assert.match(r.message!, /Ne cite AUCUN montant/);
  assert.equal(d.emis_le, 1_000);
});

test('actions déduites de la phrase reçue (sans IA)', () => {
  const act = (t: string) => (executerOutilBimTravaux({}, env(t)).data as unknown as Data | undefined)?.commande;
  assert.deepEqual(act('Fais-moi la DPGF détaillée'), { id: 'bim-chiffrer', params: { niveau: 'dpgf' } });
  assert.deepEqual(act('Combien coûtent les travaux ?'), { id: 'bim-chiffrer', params: { niveau: 'lot' } });
  assert.deepEqual(act('Produis la maquette BIM'), { id: 'bim-maquette-ifc', params: {} });
  assert.deepEqual(act('Télécharge la DPGF Excel'), { id: 'bim-telecharger', params: { fichier: 'dpgf-xlsx' } });
  assert.deepEqual(act('Télécharge l’IFC'), { id: 'bim-telecharger', params: { fichier: 'ifc' } });
  assert.deepEqual(act('Applique mes prix'), { id: 'bim-appliquer-prix', params: {} });
  assert.equal(actionDepuisDemande('bonjour'), null);
});

test('refus motivés : action inconnue, geste incompris, département, aléas, TVA, CSV illisible — rien n’est envoyé', () => {
  const refus = (input: Record<string, unknown>, t = '') => { const r = executerOutilBimTravaux(input, env(t)); assert.equal(r.status, 'error'); assert.equal(r.data, undefined); return r.message!; };
  assert.match(refus({ action: 'demolir' }), /inconnue/);
  assert.match(refus({}, 'bonjour'), /non compris/);
  assert.match(refus({ action: 'chiffrer-lots', departement: 'Paris' }), /département/);
  assert.match(refus({ action: 'chiffrer-lots', aleas_pct: 45 }), /aléas.*0 à 20/);
  assert.match(refus({ action: 'chiffrer-dpgf', tva_pct: 19.6 }), /TVA/);
  assert.match(refus({ action: 'appliquer-prix', prix_csv: 'voile;litre;12' }), /unité/);
  assert.match(refus({ action: 'voir-maquette' }, 'montre la maquette'), /Quel lot/);
});

test('« montre-moi le gros œuvre sur la maquette » → ouverture de la visionneuse avec le lot 03 (aucune commande au Studio)', () => {
  const r = executerOutilBimTravaux({}, env('Montre-moi le gros œuvre sur la maquette'));
  assert.equal(r.status, 'ok');
  const d = r.data as unknown as Data;
  assert.equal(d.carte, 'bim-maquette');
  assert.deepEqual(d.bim, { action: 'voir-maquette', lots: ['03'] });
  assert.equal(d.commande, undefined);
  assert.deepEqual((executerOutilBimTravaux({ action: 'voir-maquette', lots: ['6', 'lot 07'] }, env()).data as unknown as Data).bim.lots, ['06', '07']);
});

test('pertinence du tour et lots cités', () => {
  assert.equal(bimPertinent(['chiffre-moi le coût des travaux']), true);
  assert.equal(bimPertinent(['je veux la DPGF']), true);
  assert.equal(bimPertinent(['montre-moi les façades sur la maquette']), true);
  assert.equal(bimPertinent(['quel temps fait-il ?']), false);
  assert.deepEqual(lotsDepuisTexte('le gros oeuvre et les menuiseries extérieures'), ['03', '07']);
  assert.deepEqual(lotsDepuisTexte('lots 3 et 14'), ['03', '14']);
  assert.deepEqual(lotsDepuisTexte(['17']), ['17']);
});

test('prix CSV : en-tête, séparateurs, virgule décimale ; refus à la première ligne fausse', () => {
  const r = lirePrixCsv('ouvrage;unité;prix\nvoile-beton-ext-20;m2;185,50\nchape;m²;32\n');
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.valeur.lignes.length, 2); assert.equal(r.valeur.csv, 'voile-beton-ext-20;m2;185.5\nchape;m2;32'); }
  assert.equal(lirePrixCsv('').ok, false);
  const doublon = lirePrixCsv('a;m2;1\na;m2;2');
  assert.equal(doublon.ok, false);
  assert.equal(validerReglagesBim({ departement: '2a' }).ok, true);
  assert.equal(commandeBim('voir-maquette').ok, false);
});
