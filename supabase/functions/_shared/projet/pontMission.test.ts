// PARCOURS-PONT-1 — tests du pont mission → projet → moteur → bilan (pontMission.ts), sur les SORTIES RÉELLES de l'essai
// PARCOURS-COMPLET-1 (copiées telles quelles dans __fixtures__/parcours-complet-1 : missions d'Ascain AP0350 et AI0002,
// dont la variante « repli ECLN » — prix du neuf SIMULÉ par l'essai, dit dans la source — et résultat du service moteur
// du Studio sur Ascain : DPGF 1 934 757,23 € HT). Les seules données synthétiques (test 7) sont marquées comme telles.
// Node :  node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/projet/pontMission.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EPAISSEUR_GABARIT_M, bilanAvecDpgfMoteur, conceptionDepuisMission, controlerTotauxDpgf, entreeMoteurDossierProjet, entreesBilanMission,
  etatProjetDepuisMission, retourMoteurDepuisDonnees, type RetourMoteur, type SortiesMission,
} from './pontMission.ts';
import { empreinteGraphe, erreursSchemaV2, identifiantsEntites, rebaserGraphe, validerGraphe, type Obj } from './graphe.ts';
import { HYPOTHESES_VOLUME } from '../../../../src/spaces/copilot/studio3d/volumeParcelle.ts';

const FX = new URL('./__fixtures__/parcours-complet-1/', import.meta.url);
const lire = (f: string) => JSON.parse(readFileSync(new URL(f, FX), 'utf8'));
const ECLN: SortiesMission = lire('mission-ascain-AP0350-repli-ecln.json');
const SANS_PRIX: SortiesMission = lire('mission-ascain-AP0350.json');
const AI0002: SortiesMission = lire('mission-ascain-AI0002.json');
const MOTEUR = lire('moteur-ascain.json');
const CATALOGUE = JSON.parse(readFileSync(new URL('../../../../src/spaces/promoteur/shared/echangeStudio/catalogueCommandesStudio.json', import.meta.url), 'utf8'));
const PROJET = '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const AT = '2026-12-09T10:00:00Z';

/** Retour moteur de l'essai, lu SANS confiance comme le ferait l'orchestrateur. */
function retourEssai(): RetourMoteur {
  const r = retourMoteurDepuisDonnees({ chiffrage: MOTEUR.chiffrage, maquette: MOTEUR.maquette }, 'essai PARCOURS-COMPLET-1, moteur-ascain.json');
  assert.ok(!('erreur' in r));
  return r as RetourMoteur;
}

/** Parcourt le graphe : chaque quantité connue a une provenance dont les références existent. */
function verifierProvenances(g: Obj): number {
  const ids = identifiantsEntites(g);
  let n = 0;
  const voir = (x: unknown) => {
    if (Array.isArray(x)) { x.forEach(voir); return; }
    if (!x || typeof x !== 'object') return;
    const o = x as Obj;
    if (o['state'] === 'known') {
      n += 1;
      const p = o['provenance'] as Obj | undefined;
      assert.ok(p && typeof p['origin'] === 'string', `quantité sans provenance : ${JSON.stringify(o)}`);
      for (const k of ['sourceIds', 'assumptionIds', 'derivedFromIds'] as const) {
        for (const id of (p[k] as string[] | undefined) ?? []) assert.ok(ids.has(id), `référence ${k} inconnue : ${id}`);
      }
    }
    if (o['state'] === 'unknown') assert.ok(typeof o['reason'] === 'string' && o['reason'], 'inconnu sans raison');
    Object.values(o).forEach(voir);
  };
  voir(g);
  return n;
}

/** Validation d'une commande contre la COPIE SITE du catalogue du Studio (mêmes règles que services/moteur/src/parametres.ts). */
function validerCommande(id: string, params: Record<string, unknown>): string[] {
  const c = (CATALOGUE.commandes as Array<{ id: string; params: { properties: Record<string, Obj>; required?: string[] } }>).find((x) => x.id === id);
  if (!c) return [`commande ${id} absente`];
  const e: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    const s = c.params.properties[k];
    if (!s) { e.push(`${k} inconnu`); continue; }
    if (s['type'] === 'integer' || s['type'] === 'number') {
      if (typeof v !== 'number' || (s['type'] === 'integer' && !Number.isInteger(v))) e.push(`${k} : nombre`);
      else if ((typeof s['minimum'] === 'number' && v < s['minimum']) || (typeof s['maximum'] === 'number' && v > s['maximum'])) e.push(`${k} : bornes`);
    } else if (typeof v !== 'string') e.push(`${k} : texte`);
    else if (Array.isArray(s['enum']) && !(s['enum'] as string[]).includes(v)) e.push(`${k} : ${v} non admis`);
  }
  for (const r of c.params.required ?? []) if (params[r] === undefined) e.push(`${r} obligatoire`);
  return e;
}

test('1. Ascain AP0350 (repli ECLN) : état du projet = ProjectGraph v2 valide au schéma, chaque valeur avec sa provenance', async () => {
  const e = etatProjetDepuisMission(ECLN, { projetId: PROJET, horodatage: AT });
  assert.deepEqual(e.modulesRepris, ['M01', 'M03', 'M04', 'M05', 'M06', 'M13']);
  assert.deepEqual(erreursSchemaV2(e.graphe), []);
  const v = validerGraphe(e.graphe, { accepterV2: true });
  assert.equal(v.ok, true, JSON.stringify(v.erreurs));
  assert.equal(v.invariants, 'schema_seul');
  assert.equal(verifierProvenances(e.graphe), 22); // 1 parcelle + 4 enveloppe + 3 programme + 12 bilan + 2 résultat
  const g = e.graphe as Record<string, any>;
  // Une hypothèse par valeur par défaut, sans doublon entre M06 et M13 ; « [H] » seulement quand la source le dit.
  const asms = g.assumptions as Obj[];
  assert.equal(new Set(asms.map((a) => a['id'])).size, asms.length);
  assert.ok(!asms.some((a) => /\[H\] \[H\]/.test(String(a['statement']))));
  assert.doesNotMatch(String(asms.find((a) => a['id'] === 'asm_bilan_tvaVentePct')!['statement']), /\[H\]/);
  assert.match(String(asms.find((a) => a['id'] === 'asm_ratio_shab_sdp')!['statement']), /\[H\]/);
  // Parcelle LUE (M01).
  assert.equal(g.parcels[0].cadastralRef.idu, '64065000AP0350');
  assert.deepEqual(g.parcels[0].area, { state: 'known', value: 1487, unit: 'm2', provenance: { origin: 'source', sourceIds: ['src_mission_m01'], recordedAt: AT } });
  assert.equal(g.parcels[0].geometry.state, 'unknown');
  // Enveloppe CALCULÉE (M03), indicative, hypothèse d'interprétation rattachée.
  const env = g.derived.find((d: Obj) => d['kind'] === 'buildable-envelope');
  assert.equal(env.summary.sdpBrute.value, 1190);
  assert.equal(env.summary.empriseMax.value, 595);
  assert.deepEqual(env.summary.sdpBrute.provenance.assumptionIds, ['asm_enveloppe_m03']);
  // Programme CALCULÉ (M06) avec les hypothèses [H] du ratio et de la surface moyenne.
  const prg = g.programmes[0];
  assert.equal(prg.targets.sdp.value, 1190);
  assert.equal(prg.targets.shab.value, 1011.5);
  assert.equal(prg.targets.logements.value, 16);
  assert.deepEqual(prg.targets.logements.provenance.assumptionIds, ['asm_enveloppe_m03', 'asm_ratio_shab_sdp', 'asm_surface_moyenne_logement']);
  // Bilan : SDP calculée (M06), prix LU dans M05 (le caractère simulé du repli reste dans la source), coût des travaux = défaut [H].
  const eco = g.economicModels[0];
  assert.equal(eco.inputs.sdpM2.provenance.origin, 'derived');
  assert.equal(eco.inputs.prixVenteEurM2.value, 4804);
  assert.deepEqual(eco.inputs.prixVenteEurM2.provenance.sourceIds, ['src_mission_m05']);
  assert.match(g.sources.find((s: Obj) => s['id'] === 'src_mission_m05').note, /simulé/);
  assert.equal(eco.inputs.coutTravauxEurM2Sdp.value, 1850);
  assert.equal(eco.inputs.coutTravauxEurM2Sdp.provenance.origin, 'declared-default');
  const bil = g.derived.find((d: Obj) => d['kind'] === 'developer-balance');
  assert.equal(bil.summary.chargeFonciereAdmissible.value, 167076.33);
  assert.equal(bil.summary.resultat.value, 728887);
  // R17 (Studio) : entrées des dérivés = fermeture des dépendances non dérivées (validateur complet du Studio : voir journal).
  const entrees = (bil.inputs as Obj[]).map((i) => i['id']);
  for (const id of ['eco_mission_m13', 'prg_mission', 'src_mission_m05', 'asm_bilan_coutTravauxEurM2Sdp', 'asm_ratio_shab_sdp', 'par_64065000AP0350']) assert.ok(entrees.includes(id), `entrée manquante : ${id}`);
  assert.deepEqual((env.inputs as Obj[]).map((i) => i['id']), ['par_64065000AP0350', 'rs_mission_m03', 'src_mission_m01', 'src_mission_m03']);
  // Pur et reproductible ; réécrivable en révision 2 d'un projet existant.
  const e2 = etatProjetDepuisMission(ECLN, { projetId: PROJET, horodatage: AT });
  assert.equal(await empreinteGraphe(e.graphe), await empreinteGraphe(e2.graphe));
  const r2 = rebaserGraphe(e.graphe, e.graphe, 1, '2026-12-09T11:00:00Z', 'retour du moteur');
  assert.equal(validerGraphe(r2, { accepterV2: true }).ok, true);
  assert.ok(e.manques.some((m) => /Règles chiffrées du PLU/.test(m)));
});

test('2. Ascain AP0350 sans prix du neuf (M13 remboursé) : état valide, aucun bilan inventé', () => {
  const e = etatProjetDepuisMission(SANS_PRIX, { projetId: PROJET, horodatage: AT });
  assert.deepEqual(e.modulesRepris, ['M01', 'M03', 'M04', 'M05', 'M06']);
  assert.equal(validerGraphe(e.graphe, { accepterV2: true }).ok, true);
  const g = e.graphe as Record<string, any>;
  assert.equal(g.economicModels.length, 0);
  assert.equal(g.derived.filter((d: Obj) => d['kind'] === 'developer-balance').length, 0);
  assert.ok(e.manques.some((m) => /M13 non livré/.test(m)));
  const b = bilanAvecDpgfMoteur(SANS_PRIX, retourEssai());
  assert.equal(b.applique, false);
  assert.match((b as { raisons: readonly string[] }).raisons.join(' '), /aucun prix de vente du neuf/);
});

test('3. Ascain AI0002 (M03 non rejouable) : parcelle seule, moteur et conception refusés avec la raison', () => {
  const e = etatProjetDepuisMission(AI0002, { projetId: PROJET, horodatage: AT });
  assert.deepEqual(e.modulesRepris, ['M01', 'M05']);
  assert.equal(validerGraphe(e.graphe, { accepterV2: true }).ok, true);
  assert.equal((e.graphe as Record<string, any>).programmes.length, 0);
  const m = entreeMoteurDossierProjet(AI0002);
  assert.equal(m.ok, false);
  assert.match((m as { raisons: string[] }).raisons.join(' '), /M03 non livré/);
  assert.equal(conceptionDepuisMission(AI0002).ok, false);
});

test('4. Entrée moteur « dossier projet » d’Ascain : valide au catalogue du Studio, chaque paramètre tracé', () => {
  const m = entreeMoteurDossierProjet(ECLN);
  assert.ok(m.ok);
  if (!m.ok) return;
  assert.deepEqual(m.demande, {
    operation: 'creer-batiment',
    params: { type: 'collectif', niveaux: 1, longueur: 37, largeur: 16 },
    livrables: { chiffrage: { niveau: 'dpgf', departement: '64' }, ifc: {}, plans: {} },
  });
  assert.deepEqual(validerCommande('creer-batiment', m.demande.params), []);
  assert.deepEqual(validerCommande('bim-chiffrer', m.demande.livrables.chiffrage), []);
  assert.deepEqual(validerCommande('bim-maquette-ifc', m.demande.livrables.ifc), []);
  assert.deepEqual(validerCommande('bim-plans', m.demande.livrables.plans), []);
  // Jamais au-delà de l'emprise lue par M03 (595 m²).
  assert.ok(37 * 16 <= 595);
  // L'épaisseur [H] est celle du volume de la parcelle du site (une seule valeur).
  assert.equal(EPAISSEUR_GABARIT_M, HYPOTHESES_VOLUME.epaisseurMaxM);
  for (const k of Object.keys(m.demande.params)) assert.ok(m.trace.some((t) => t.cle === k), `paramètre non tracé : ${k}`);
  assert.equal(m.trace.find((t) => t.cle === 'largeur')!.provenance, '[H]');
});

test('5. DPGF du moteur de l’essai (1 934 757,23 € HT) → bilan de M13 recalculé, écart expliqué, une seule source', () => {
  // Parité : sans DPGF, le pont refait EXACTEMENT le bilan de M13 de la mission (essai : 167 076,33 € ; 728 887 €).
  const b = bilanAvecDpgfMoteur(ECLN, retourEssai());
  assert.equal(b.applique, true);
  if (!b.applique) return;
  assert.equal(b.avant.chargeFonciereEur, (ECLN.donnees['M13'] as Obj)['charge_fonciere_admissible_eur']);
  assert.equal(b.avant.resultatEur, (ECLN.donnees['M13'] as Obj)['resultat_eur']);
  assert.equal(b.avant.baseTravauxEur, 2201500); // 1 190 m² × 1 850 €/m² [H]
  // Après : la base travaux EST la DPGF, au centime.
  assert.equal(b.aFoncierConstant.baseTravauxEur, 1934757.23);
  assert.equal(b.apres.baseTravauxEur, 1934757.23);
  assert.equal(b.ecarts.baseTravauxEur, -266742.77);
  // Contrôle des totaux : Σ écarts des postes = écart du coût total ; CA inchangé ; marge cible tenue.
  assert.equal(b.ecartsPostes.reduce((t, e) => t + e.ecartEur, 0), b.ecarts.coutTotalAFoncierConstantEur);
  assert.equal(b.aFoncierConstant.caHtEur, b.avant.caHtEur);
  assert.equal(b.apres.margePct, 18);
  assert.equal(b.ecarts.coutTotalAFoncierConstantEur, -342555);
  assert.equal(b.apres.chargeFonciereEur, 495473.52);
  assert.equal(b.ecarts.chargeFonciereEur, 328397.19);
  // Une seule source : plus de coût au ratio, la DPGF est nommée.
  assert.ok(!b.hypothesesApres.some((h) => h.cle === 'coutTravauxEurM2Sdp'));
  assert.match(b.hypothesesApres.find((h) => h.cle === 'travauxParLot')!.source, /DPGF du service moteur/);
  assert.ok(!b.bilanApres.postes.some((p) => p.cle === 'travaux.base'));
  assert.match(b.notes[0], /REMPLACÉ/);
  assert.ok(b.notes.some((n) => /double compte possible/.test(n)));
  assert.ok(b.notes.some((n) => /16 au programme.*17 dans la maquette/.test(n)));
  assert.ok(b.notes.some((n) => /aléas/i.test(n) && /\[H\]/.test(n)));
  assert.equal(b.explication.length, 4);
  assert.match(b.explication[3], /167 076 € → 495 474 €/);
});

test('6. Lecture sans confiance du retour moteur et refus d’une DPGF nulle', () => {
  assert.ok('erreur' in retourMoteurDepuisDonnees({ maquette: MOTEUR.maquette }, 'x'));
  const r = retourEssai();
  assert.equal(r.chiffrage.totalHT, 1934757.23);
  assert.equal(r.chiffrage.aleasHT, null);
  assert.equal(r.sdpMaquetteM2, 1190);
  const nul = bilanAvecDpgfMoteur(ECLN, { ...r, chiffrage: { ...r.chiffrage, totalHT: 0 } });
  assert.equal(nul.applique, false);
});

test('7. Contrôle des totaux par lot (répartition SYNTHÉTIQUE du total réel) : écart refusé ; lots 01 et 18 neutralisent VRD et extérieurs ; aléas de la DPGF', () => {
  const r = retourEssai();
  // SYNTHÉTIQUE (test seulement) : le total réel de l'essai réparti en trois lots ; aléas 3 % du total.
  const parLot = [
    { lot: '01', libelle: 'Terrassements – VRD (synthétique)', montantHT: 100000 },
    { lot: '18', libelle: 'Aménagements extérieurs (synthétique)', montantHT: 50000 },
    { lot: '03', libelle: 'Gros œuvre (synthétique)', montantHT: 1784757.23 },
  ];
  assert.equal(controlerTotauxDpgf({ ...r.chiffrage, parLot }).ok, true);
  const faux = controlerTotauxDpgf({ ...r.chiffrage, parLot: parLot.map((l, i) => (i === 0 ? { ...l, montantHT: l.montantHT + 5 } : l)) });
  assert.equal(faux.ok, false);
  assert.equal(bilanAvecDpgfMoteur(ECLN, { ...r, chiffrage: { ...r.chiffrage, parLot: [{ ...parLot[0], montantHT: 1 }] } }).applique, false);
  const b = bilanAvecDpgfMoteur(ECLN, { ...r, chiffrage: { ...r.chiffrage, parLot, aleasHT: 58042.72 } });
  assert.equal(b.applique, true);
  if (!b.applique) return;
  assert.equal(b.apres.baseTravauxEur, 1934757.23);
  assert.ok(!b.bilanApres.postes.some((p) => p.cle === 'travaux.vrd' || p.cle === 'travaux.exterieurs'));
  assert.ok(b.notes.some((n) => /Aléas travaux : 3 %, taux de la DPGF/.test(n)));
  assert.ok(!b.notes.some((n) => /double compte/.test(n)));
});

test('8. Conception (agent_conceptions) : programme de la mission, aucune règle reconstruite', () => {
  const c = conceptionDepuisMission(ECLN);
  assert.ok(c.ok);
  if (!c.ok) return;
  assert.deepEqual(c.champs, {
    idu: '64065000AP0350', commune: 'Ascain', regles_plu: [],
    programme: { nb_logements: 16, typologies: {}, shab_cible_m2: 1011.5, sdp_cible_m2: 1190, gabarit: 'R+1', stationnement: null },
  });
  const e = entreesBilanMission(ECLN);
  assert.ok(e.ok && /SIMULÉ|simulé/.test(e.prix.source));
});
