// URBA-2 — contrat `mimmoza-projet-v2` : champ FACULTATIF `enveloppe` (enveloppe réglementaire indicative issue de la
// synthèse d'urbanisme). Absent : copie identique à avant le lot. Présent : validé, borné, aller-retour sans perte.
// La synthèse est produite par les modules purs de supabase/functions/_shared/urbanisme (règles et géométrie FICTIVES).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { decoderProjet, encoderProjet, validerProjet, type EnveloppeV2, type ProjetMimmozaV2 } from './mimmozaProjetV2.ts';
import { projetTest } from './fixturesProjetV2.ts';
import { construireSynthese } from '../../../../../supabase/functions/_shared/urbanisme/synthese.ts';
import { FICTIF, rectangle } from '../../../../../supabase/functions/_shared/urbanisme/fixtures/jeux.ts';

const LAT = 43.35, LON = -1.62;
const kx = 111_320 * Math.cos((LAT * Math.PI) / 180), ky = 110_574;
const ll = (x: number, y: number) => [LON + x / kx, LAT + y / ky];
const TEXTE = '[Page 20]\nARTICLE UA 6 - Implantation par rapport aux voies et emprises publiques\nLes constructions doivent être implantées avec un recul minimum de 4 mètres par rapport à l’alignement.\n' +
  'ARTICLE UA 7 - Implantation par rapport aux limites séparatives\nLes constructions doivent être implantées en retrait d’au moins 3 mètres des limites séparatives.\n' +
  'ARTICLE UA 9 - Emprise au sol\nL’emprise au sol des constructions ne doit pas excéder 60 % de la superficie du terrain.\n' +
  'ARTICLE UA 10 - Hauteur maximale des constructions\nLa hauteur des constructions ne peut excéder 15 mètres.';

function synthese() {
  return construireSynthese({
    dateConsultation: '2026-12-02T10:00:00.000Z', point: { lat: LAT + 0.0001, lon: LON + 0.0001, idu: '99999000AA0001' },
    zonage: FICTIF.zonage('UA', '99999_PLU_20250101'), prescriptions: FICTIF.prescriptions([]),
    reglement: FICTIF.reglementLu(TEXTE, { zone: 'UA', idurba: '99999_PLU_20250101', du_type: 'PLU', date: '2025-01-01', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/x/files/r.pdf' }),
    servitudes: FICTIF.servitudes([]), risques: FICTIF.risques({}), ppr: FICTIF.ppr([]), monuments: FICTIF.monuments(false, null),
    parcelle: { surface_m2: 1200, geometrie: rectangle(LAT, LON, 40, 30) },
    complements: { troncons: { features: [{ type: 'Feature', properties: { nature: 'Route à 1 chaussée', largeur_de_chaussee: 6, nom_voie_ban_gauche: 'Rue Fictive' }, geometry: { type: 'LineString', coordinates: [ll(-30, -6), ll(80, -6)] } }] } },
  });
}

test('sans enveloppe : projet validé identique à avant le lot (aucune clé « enveloppe »)', () => {
  const lu = validerProjet(projetTest());
  assert.ok(lu.ok);
  assert.deepEqual(lu.projet, projetTest());
  assert.equal('enveloppe' in lu.projet, false);
});

test('enveloppe issue de la synthèse d’urbanisme : validée par le contrat, aller-retour sans perte', () => {
  const s = synthese();
  const e = s.enveloppe_studio as EnveloppeV2 | null;
  assert.ok(e, 'enveloppe_studio attendue');
  assert.equal(e.nature, 'estime'); assert.equal(e.indicatif, true);
  assert.equal(e.reculs.mode, 'facade_identifiee'); assert.deepEqual([e.reculs.voieM, e.reculs.limitesM], [4, 3]);
  assert.equal(e.hauteurMaxM, 15); assert.equal(e.niveauxMax, 5); assert.equal(e.empriseMaxM2, 720);   // 60 % de 1 200 m² < 782 m² (reculs)
  assert.equal(e.facade.length, 1); assert.equal(e.emprise?.type, 'Polygon');
  assert.ok(e.sources.some((x) => x.article === 'Article UA 10'));
  assert.ok(e.avertissements[0]!.includes('INDICATIVE'));
  const avec: ProjetMimmozaV2 = { ...projetTest(), enveloppe: e };
  const lu = validerProjet(JSON.parse(JSON.stringify(avec)));
  assert.ok(lu.ok, lu.ok ? '' : lu.erreur);
  assert.deepEqual(lu.projet.enveloppe, e);
  assert.deepEqual(lu.avertissements, []);
  const rt = decoderProjet(encoderProjet(lu.projet));
  assert.ok(rt.ok); assert.deepEqual(rt.projet, lu.projet);
});

test('enveloppe refusée si elle se prétend autre chose qu’indicative, ou hors bornes', () => {
  const e = synthese().enveloppe_studio!;
  for (const faux of [{ ...e, nature: 'mesure' }, { ...e, indicatif: false }, { ...e, hauteurMaxM: 900 }, { ...e, statut: 'conforme' }]) {
    const lu = validerProjet({ ...projetTest(), enveloppe: faux });
    assert.equal(lu.ok, false);
  }
});
