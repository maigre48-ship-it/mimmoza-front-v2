// supabase/functions/_shared/marche/segmentsDvf.test.ts — MARCHE-ETUDE-NEUF-1
// Segments neuf / ancien × appartements / maisons de l'étude de marché (vue `dvf`). Données : extrait RÉEL d'Ascain et
// jeu FICTIF de la grande ville (fixtures existantes), passés par la forme de la vue `dvf`. Aucun réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// deno-lint-ignore-file no-explicit-any
import test from 'node:test';
import assert from 'node:assert/strict';
import { NATURE_ANCIEN, NATURE_VEFA, SEUILS } from './etudeMarche.ts';
import { NATURE_ANCIEN_DVF, NATURE_VEFA_DVF, segmenterVentesDvf, VERSION_SEGMENTS_DVF } from './segmentsDvf.ts';
import { SEUIL_VENTES_TYPE } from './typeProjetDvf.ts';
import { extraitReel } from './__fixtures__/dvf-reel.ts';
import { grandeVilleFictive } from './__fixtures__/dvf-fictif.ts';
import { filtreFonction, versVueDvf } from './__fixtures__/vue-dvf.ts';

const ascain = () => versVueDvf(extraitReel('ascain-64065-extrait.csv')).filter(filtreFonction);
const gv = () => versVueDvf(grandeVilleFictive()).filter(filtreFonction);
const medianeTousBiens = (l: { prix_m2: number | null }[]) => {
  const v = l.map((x) => x.prix_m2 as number).sort((a, b) => a - b); const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

test('natures et seuil recopiés = ceux du moteur et de MARCHE-TYPE-1', () => {
  assert.equal(NATURE_ANCIEN_DVF, NATURE_ANCIEN);
  assert.equal(NATURE_VEFA_DVF, NATURE_VEFA);
  assert.equal(SEUIL_VENTES_TYPE, SEUILS.robuste);
});

test('Ascain RÉEL : aucune VEFA avec prix au m² dans la vue → neuf « insuffisant », sans médiane ni quartiles', () => {
  const lignes = ascain();
  const s = segmenterVentesDvf(lignes, { perimetreLibelle: 'commune 64065', periodeLibelle: '24 derniers mois' })!;
  assert.equal(s.version, VERSION_SEGMENTS_DVF);
  for (const t of ['Appartement', 'Maison'] as const) {
    assert.equal(s.parType.neuf[t].transactions, 0, t);
    assert.equal(s.parType.neuf[t].statut, 'insuffisant');
    assert.equal(s.parType.neuf[t].mediane, null);
    assert.equal(s.parType.neuf[t].fourchette, null);
  }
  // L'ancien porte ses propres effectifs ; la somme des segments + exclusions retombe sur les lignes lues.
  const a = s.parType.ancien;
  assert.ok(a.Appartement.transactions + a.Maison.transactions > 0);
  const e = s.exclusions;
  assert.equal(a.Appartement.transactions + a.Maison.transactions + e.nature_non_retenue + e.hors_type + e.sans_prix
    + e.doublons_lignes + e.lignes_ventes_groupees, lignes.length);
  // Une médiane publiée ⇔ au moins 10 ventes.
  for (const seg of ['neuf', 'ancien'] as const) for (const t of ['Appartement', 'Maison'] as const) {
    const x = s.parType[seg][t];
    assert.equal(x.mediane !== null, x.transactions >= 10, `${seg}/${t}`);
    if (x.mediane !== null) assert.ok(x.fourchette && x.fourchette.bas <= x.mediane && x.mediane <= x.fourchette.haut);
  }
  assert.equal(s.perimetre.libelle, 'commune 64065');
  assert.ok(s.periode.du && s.periode.au && s.periode.du <= s.periode.au);
  assert.ok(s.limites.some((l) => /VEFA déclarées sans surface/.test(l)));
});

test('Ascain RÉEL : la médiane tous biens n’est égale à aucune médiane de segment publiée (elle mêle les types)', () => {
  const lignes = ascain();
  const s = segmenterVentesDvf(lignes)!;
  const tous = Math.round(medianeTousBiens(lignes));
  const publiees = (['neuf', 'ancien'] as const).flatMap((k) => (['Appartement', 'Maison'] as const).map((t) => s.parType[k][t].mediane)).filter((x) => x !== null);
  assert.ok(publiees.length >= 1);
  assert.ok(!publiees.includes(tous), `${tous} ∈ ${publiees}`);
});

test('grande ville FICTIVE : appartements neufs (VEFA avec surface) ≥ 10 → médiane et quartiles ; ventes groupées écartées, doublons fusionnés', () => {
  const s = segmenterVentesDvf(gv())!;
  const n = s.parType.neuf.Appartement;
  assert.equal(n.statut, 'ok');
  assert.ok(n.transactions >= 10);
  assert.ok(n.mediane! > 5000 && n.mediane! < 6200, String(n.mediane)); // jeu fictif : VEFA autour de 5 600 €/m²
  assert.equal(s.parType.neuf.Maison.statut, 'insuffisant');
  assert.equal(s.exclusions.vente_groupee, 12); // 12 mutations fictives de 2 appartements pour une seule valeur
  assert.ok(s.exclusions.doublons_lignes >= 1);
  assert.ok(s.exclusions.nature_non_retenue >= 5); // adjudications
});

test('sans colonne nature_mutation (interrupteur éteint côté requête) → null, rien n’est deviné', () => {
  const sansNature = ascain().map(({ nature_mutation: _n, ...r }) => r);
  assert.equal(segmenterVentesDvf(sansNature as any), null);
});

test('9 ventes d’un segment → « insuffisant », aucune médiane indicative', () => {
  const lignes = Array.from({ length: 9 }, (_, i) => ({ nature_mutation: NATURE_VEFA_DVF, type_local: 'Appartement', date_mutation: `2025-0${1 + (i % 9)}-10`, valeur_fonciere: 300000 + i, surface_reelle_bati: 60, commune: 'X', prix_m2: 5000 + i * 10 }));
  const s = segmenterVentesDvf(lignes)!;
  assert.deepEqual({ ...s.parType.neuf.Appartement }, { transactions: 9, statut: 'insuffisant', mediane: null, fourchette: null, du: '2025-01-10', au: '2025-09-10' });
  const dix = segmenterVentesDvf([...lignes, { ...lignes[0], valeur_fonciere: 1, date_mutation: '2025-10-01', prix_m2: 5200 }])!;
  assert.equal(dix.parType.neuf.Appartement.statut, 'ok');
  assert.equal(dix.parType.neuf.Appartement.mediane, 5045);
});
