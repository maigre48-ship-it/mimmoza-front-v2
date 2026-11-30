// BIM-05 — contrôle préalable des fichiers (refus motivés).
import assert from 'node:assert/strict';
import test from 'node:test';
import { diagnostiquerIfc, TAILLE_MAX_OCTETS } from './diagnostic.ts';

const o = (s: string) => new Uint8Array(Buffer.from(s, 'latin1'));
const entete = (schema: string) => `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\nFILE_NAME('a.ifc','2026-01-01',('A'),('B'),'pre','Revit 2025','');\nFILE_SCHEMA(('${schema}'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n`;

test('accepte IFC 2x3, IFC 4 et IFC 4.3 et lit le logiciel d’origine', () => {
  for (const [s, f] of [['IFC2X3', 'IFC2X3'], ['IFC4', 'IFC4'], ['IFC4X3_ADD2', 'IFC4X3'], ['IFC4_ADD2_TC1', 'IFC4']] as const) {
    const d = diagnostiquerIfc(o(entete(s)));
    assert.equal(d.ok, true, s);
    if (d.ok) { assert.equal(d.famille, f); assert.equal(d.logiciel, 'Revit 2025'); assert.equal(d.lourd, false); }
  }
  assert.equal(diagnostiquerIfc(new Uint8Array([0xef, 0xbb, 0xbf, ...o(entete('IFC4'))])).ok, true, 'BOM UTF-8 toléré');
});

test('refus motivés : vide, non IFC, ZIP, XML, schéma inconnu ou absent', () => {
  const motif = (b: Uint8Array) => { const d = diagnostiquerIfc(b); return d.ok ? 'ok' : d.motif; };
  assert.equal(motif(new Uint8Array()), 'vide');
  assert.equal(motif(o('%PDF-1.7 ...')), 'non-ifc');
  assert.equal(motif(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])), 'ifc-zip');
  assert.equal(motif(o('<?xml version="1.0"?><ifcXML/>')), 'ifc-xml');
  assert.equal(motif(o(entete('IFC2X2_FINAL'))), 'schema');
  assert.equal(motif(o('ISO-10303-21;\nHEADER;\nENDSEC;')), 'schema');
  const d = diagnostiquerIfc(o(entete('IFC2X2_FINAL')));
  assert.ok(!d.ok && /IFC2X2_FINAL/.test(d.message) && /IFC 4/.test(d.message), 'le message dit le schéma refusé et quoi faire');
});

test('refus « trop gros » sans lire le contenu', () => {
  const faux = { length: TAILLE_MAX_OCTETS + 1 } as unknown as Uint8Array;
  const d = diagnostiquerIfc(faux);
  assert.ok(!d.ok && d.motif === 'trop-gros' && /Mo/.test(d.message));
});
