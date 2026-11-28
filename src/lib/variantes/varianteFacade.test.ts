// VIS-83 — variante de façade retenue (Studio) → trace « Habiller le projet » → fiche du prochain rendu Unreal ;
// lecture des styles du chat ; cartes du chat (un bouton par action) ; pont identique au Studio.
// npx tsx --test src/lib/variantes/varianteFacade.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { LISTE_BLANCHE_MATIERES } from '../../spaces/copilot/studio3d/matieresParPartie.ts';
import { habillageDesTraces } from '../studio/habillageProjet.ts';
import { CATALOGUE_COMMANDES_CHAT, validerCommandeChat } from '../../spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts';
import {
  ficheAvecVarianteRetenue, lireVarianteRetenue, matieresVarianteDesTraces, paramsTraceVariante, REFERENCES_VARIANTES_PAR_ZONE, stylesDepuisDemande, traceVarianteRetenue,
  varianteDuFichier, varianteRetenuePartagee, NOM_FICHIER_VARIANTE,
} from './varianteFacade.ts';
import { boutonsConfigurateur, boutonsVariantes, lireCarteConfigurateur, lireCarteVariantes } from './cartesVis83.ts';

const V = { format: 'mimmozia.variante-facade-retenue', v: 1, variante: 'B', style_facade: 'neo_basque', matieres: { menuiseries: 'av-aluminium-blanc', toiture: 'av-ardoise', facade: 'qm-inconnue' }, resume: 'façade néo-basque ; menuiseries aluminium blanc, toiture ardoise', empreinte_modele: 'mb1-0000abcd', le: '2026-11-28T10:00:00.000Z' };

test('les matières proposées par le Studio sont TOUTES dans la liste blanche du site (zone par zone)', () => {
  for (const [z, refs] of Object.entries(REFERENCES_VARIANTES_PAR_ZONE)) {
    for (const r of refs) assert.ok(LISTE_BLANCHE_MATIERES[z as keyof typeof LISTE_BLANCHE_MATIERES].has(r), `${z} : ${r}`);
  }
});

test('lecture défensive (fichier du compte rendu, stockage partagé)', () => {
  const v = lireVarianteRetenue(V)!;
  assert.deepEqual(v.matieres, { menuiseries: 'av-aluminium-blanc', toiture: 'av-ardoise' });
  assert.equal(lireVarianteRetenue({ ...V, style_facade: 'baroque' })!.style_facade, null);
  assert.equal(lireVarianteRetenue({ ...V, variante: 'Z' }), null);
  const octets = new TextEncoder().encode(JSON.stringify(V)).buffer;
  assert.equal(varianteDuFichier({ nom: NOM_FICHIER_VARIANTE, octets })!.variante, 'B');
  assert.equal(varianteDuFichier({ nom: 'plans.pdf', octets }), null);
  const s = { getItem: (k: string) => (k === 'mimmoza.studio.variante-facade-retenue:mzchat-1' ? JSON.stringify(V) : null) };
  assert.equal(varianteRetenuePartagee(s, 'mzchat-1')!.style_facade, 'neo_basque');
});

test('trace « Habiller le projet » : le style suit le chemin VIS-71 SANS changement serveur ; les matières vont dans la fiche', () => {
  const v = lireVarianteRetenue(V)!;
  const t = traceVarianteRetenue(v, 'msg-1');
  assert.equal(t.params.theme, 'matieres');
  assert.equal(t.params.mode, 'choisi');
  assert.equal(t.params.style_facade, 'neo_basque');
  const h = habillageDesTraces([t.params]);
  assert.deepEqual(h.styleFacade, { id: 'neo_basque', le: '2026-11-28T10:00:00.000Z' });
  assert.ok(h.themes.matieres);
  const fiche = ficheAvecVarianteRetenue({ habillage_batiments: { clauses: ['x'], balcons: null, details: { gardeCorps: 'glass', matieres: { facade: 'av-brique-rouge', toiture: 'av-tuiles-terre-cuite' } } } }, [t.params], h.styleFacade!.id);
  assert.deepEqual(fiche, { habillage_batiments: { clauses: ['x'], balcons: null, details: { gardeCorps: 'glass', style_facade: 'neo_basque', matieres: { facade: 'av-brique-rouge', toiture: 'av-ardoise', menuiseries: 'av-aluminium-blanc' } } } });
  // Un choix PLUS RÉCENT du thème Matières dans la carte (sans variante) annule les matières de la variante.
  const carte = { origine: 'mimmoza-habillage', type: 'habillage-projet', v: 1, theme: 'matieres', mode: 'choisi', resume: null, le: '2026-11-28T11:00:00.000Z' };
  assert.equal(matieresVarianteDesTraces([t.params, carte]), null);
  assert.deepEqual(ficheAvecVarianteRetenue({ a: 1 }, [carte]), { a: 1 });
  assert.ok(paramsTraceVariante(v).variante_facade);
});

test('le chat : plusieurs styles dans une phrase, dans l’ordre (même lecture que le Studio)', () => {
  assert.deepEqual(stylesDepuisDemande('montre-moi la façade en bois et zinc et en néo-basque côte à côte'), ['contemporain_bois_zinc', 'neo_basque']);
  assert.deepEqual(stylesDepuisDemande('haussmannien moderne ou béton brut ?'), ['haussmannien_moderne', 'beton_brut']);
  assert.deepEqual(stylesDepuisDemande('contemporain bois et zinc'), ['contemporain_bois_zinc']);
});

test('pont : commandes VIS-83 au catalogue (copie identique du Studio)', () => {
  for (const id of ['variantes-facade', 'configurateur-lot']) assert.equal(CATALOGUE_COMMANDES_CHAT.find((e) => e.id === id)?.contrat, 'VIS-83');
  assert.equal(validerCommandeChat('variantes-facade', { action: 'retenir', variante: 'B' }).ok, true);
  assert.equal(validerCommandeChat('configurateur-lot', { lot: 'A305', action: 'pdf' }).ok, true);
});

test('cartes du chat : un bouton par action, commandes valides', () => {
  const cv = lireCarteVariantes({ variantes_facade: { styles: ['contemporain_bois_zinc', 'neo_basque'], mode: 'cote', matieres: {} } })!;
  const bv = boutonsVariantes(cv, 'appel-1');
  assert.deepEqual(bv.map((b) => b.libelle), ['Côte à côte', 'Séparateur avant / après', 'Retenir A · contemporain bois et zinc', 'Retenir B · néo-basque']);
  assert.equal(new Set(bv.map((b) => b.cle)).size, bv.length);
  for (const b of bv) assert.equal(validerCommandeChat(b.id, b.params).ok, true, b.libelle);
  const cc = lireCarteConfigurateur({ configurateur_lot: { lot: 'A305', choix: { sol: 'parquet foncé' }, action: 'choisir' } })!;
  for (const b of boutonsConfigurateur(cc, 'appel-2')) assert.equal(validerCommandeChat(b.id, b.params).ok, true, b.libelle);
  assert.equal(lireCarteConfigurateur({ configurateur_lot: { lot: 'pas un lot' } }), null);
});
