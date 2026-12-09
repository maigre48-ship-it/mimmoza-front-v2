// supabase/functions/copilot-chat/agent/banque-declenchement-1-phase2.test.ts
// BANQUE-DECLENCHEMENT-1, phase 2 (essai réel du 09/12/2026, Saint-Cloud) — prix du neuf « élargir puis demander »,
// mission EN ATTENTE puis REPRISE (M13 puis M17), terrain déjà bâti. Données FICTIVES (fixtures des tests MISSION-CARTE-2),
// faux client Supabase (baseFictive.ts), aucun réseau, aucun modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/banque-declenchement-1-phase2.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs } from '../../_shared/conversation/blocs.ts';
import { devisDeSelection, basculerModule, selectionDuPack } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, SaisieRequise, executerMission, reprendreMission, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { PortFacturationSupabase } from '../../_shared/mission-carte/port-supabase.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import { blocsDuRapport } from '../../_shared/mission-carte/recapitulatif.ts';
import { SEUILS, construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { executeursReels, prealablesReels, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import {
  CHAMP_PRIX_SAISI, MIN_VENTES_NEUF_MISSION, PALIERS_NEUF, lireBatiParcelle, lirePrixSaisi, prealableM13, repriseDuTour, terrainBati,
  type BatiParcelle,
} from './mission-carte-saisie.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { LigneDevis } from '../../_shared/billing/mission.ts';

const T0 = Date.UTC(2026, 11, 9, 8, 30, 0);
const U = '00000000-0000-4000-8000-00000000cccc';
const ADRESSE = '1 rue FICTIVE, 64310 Ascain';
const IDU = '64065000AB0001';

function sourcesUrba(): SourcesUrbanisme {
  return {
    point: () => Promise.resolve({ lat: 43.35, lon: -1.62, idu: IDU }),
    zonage: () => Promise.resolve(FICTIF.zonage('UC', '64065_PLU_20170712')),
    prescriptions: () => Promise.resolve(FICTIF.prescriptions([])),
    reglement: () => Promise.resolve(FICTIF.reglementLu(texteMarque(pagesAscainUC()), { zone: 'UC', idurba: '64065_PLU_20170712', du_type: 'PLU', date: '2017-07-12', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/r.pdf' })),
    servitudes: () => Promise.resolve(FICTIF.servitudes([])),
    risques: () => Promise.resolve(FICTIF.risques({ argiles: { niveau_alea: 'Faible' } })),
    ppr: () => Promise.resolve(FICTIF.ppr([])),
    monuments: () => Promise.resolve(FICTIF.monuments(false, null)),
    parcelle: () => Promise.resolve({ surface_m2: 1200, geometrie: rectangle(43.35, -1.62, 40, 30) }),
    synthetiser: (e) => { const synthese = construireSynthese(e); return Promise.resolve({ synthese, bloc: blocContraintes(synthese) }); },
  };
}
const etude = (sansNeuf: boolean) => construireEtudeMarche(
  grandeVilleFictive().filter((l) => !sansNeuf || !/futur d.achèvement/i.test(String((l as unknown as Record<string, unknown>).nature_mutation ?? ''))), {
    centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
    aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
  });

/** Outils FICTIFS. `neufAuPalier` : index du palier (0, 1, 2) dont l'étude contient des ventes neuves ; null : aucune. */
function outils(o: { neufAuPalier: number | null; journal: string[] }): AppelerOutil {
  return async (nom, input): Promise<SortieOutilChat> => {
    o.journal.push(`${nom}:${JSON.stringify(input)}`);
    switch (nom) {
      case 'get_parcelle_depuis_adresse':
        return {
          status: 'ok', source: 'FICTIF',
          data: {
            adresse: { libelle: ADRESSE, precision: 'housenumber', score_confiance: 96, code_insee: '64065', commune: 'Ascain (FICTIF)' },
            parcelle: { idu: IDU, code_insee: '64065', section: 'AB', numero: '0001', contenance_m2: 1200 },
            a_utiliser_ensuite: { cadastral_ref: IDU, lat: 43.35, lng: -1.62, code_insee: '64065' },
          },
        };
      case 'synthese_urbanisme': return executerSyntheseUrbanisme(input, sourcesUrba(), new Date(T0));
      case 'get_risks_georisques':
        return { status: 'ok', source: 'FICTIF', data: { point_origine: 'cadastre', categories: [{ nom: 'Naturels', niveau_risque: 'faible', criteres_mesures: 5, criteres_total: 6 }], faits: { inondation: { zone_inondable: false, ppri: null }, seisme: { zone: 3 } } } };
      case 'get_dvf_comparables': {
        const palier = input.rayon_m === undefined ? 0 : PALIERS_NEUF.findIndex((p) => p.rayon_m === input.rayon_m && p.horizon_months === input.horizon_months);
        return { status: 'ok', source: 'dvf-comparables-v1', data: { etude: etude(o.neufAuPalier !== palier) } };
      }
      default: return { status: 'error', message: `outil inattendu ${nom}` };
    }
  };
}
const selectionBanque = (): CodeModule[] => basculerModule(selectionDuPack('faisabilite'), 'M17', true).selection as CodeModule[];
const validation = (sel: CodeModule[]) => {
  const d = devisDeSelection(sel, { maintenant: T0 });
  return { devis: d, v: { missionId: 'mc-fictif-p2', selection: sel, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE } };
};
const appelsDvf = (j: string[]) => j.filter((x) => x.startsWith('get_dvf_comparables'));

// ── Seuil et paliers ─────────────────────────────────────────────────────────

test('seuil du neuf = celui de l’étude de marché (SEUILS.mediane), paliers 2 km/24 mois → 5 km/36 mois → commune/60 mois', () => {
  assert.equal(MIN_VENTES_NEUF_MISSION, SEUILS.mediane);
  assert.deepEqual(PALIERS_NEUF.map((p) => [p.rayon_m, p.horizon_months]), [[2000, 24], [5000, 36], [50000, 60]]);
});

test('préalable M13 : pas de neuf sur l’étude M05 → palier 5 km / 36 mois retenu (médiane TTC de l’étude, périmètre dit)', async () => {
  const journal: string[] = [];
  const appeler = outils({ neufAuPalier: 1, journal });
  // M05 réel (sans neuf), pour que le préalable lise son bloc.
  const ex = executeursReels({ appeler, adresse: ADRESSE });
  const livres = new Map<CodeModule, ResultatModule>();
  livres.set('M01', await ex.M01!({ ligne: {} as LigneDevis, livres, montrerPartiel: async () => {} }));
  livres.set('M05', await ex.M05!({ ligne: {} as LigneDevis, livres, montrerPartiel: async () => {} }));
  const r = await prealableM13({ appeler })({ ligne: { code: 'M13' } as LigneDevis, livres, saisies: {} });
  const prix = (r as { prix: { prixEurM2: number; base: string; provenance: string; perimetre: string; ventes: number } }).prix;
  assert.equal(prix.base, 'TTC');
  assert.equal(prix.provenance, 'etude');
  assert.equal(prix.perimetre, '5 km, 36 mois');
  assert.ok(prix.ventes >= MIN_VENTES_NEUF_MISSION);
  assert.ok(appelsDvf(journal).some((x) => x.includes('"rayon_m":5000') && x.includes('"horizon_months":36')));
});

test('préalable M13 : toujours insuffisant après élargissement → SaisieRequise (prix HT demandé), jamais l’ancien', async () => {
  const journal: string[] = [];
  const appeler = outils({ neufAuPalier: null, journal });
  const ex = executeursReels({ appeler, adresse: ADRESSE });
  const livres = new Map<CodeModule, ResultatModule>();
  livres.set('M01', await ex.M01!({ ligne: {} as LigneDevis, livres, montrerPartiel: async () => {} }));
  await assert.rejects(prealableM13({ appeler })({ ligne: { code: 'M13' } as LigneDevis, livres, saisies: {} }), (e: unknown) => {
    assert.ok(e instanceof SaisieRequise);
    assert.equal(e.demande.champ, CHAMP_PRIX_SAISI);
    assert.match(e.demande.question, /prix de vente HT au m²/);
    assert.match(e.demande.explication, /2 km, 24 mois.*5 km, 36 mois.*commune entière, 60 mois/);
    assert.match(e.demande.explication, /Aucun prix n’est estimé à partir de l’ancien/);
    return true;
  });
  assert.equal(appelsDvf(journal).length, 3, 'trois paliers interrogés (M05 absent)');
});

test('préalable M13 : prix saisi par l’utilisateur → HT, provenance « utilisateur », aucun appel DVF', async () => {
  const journal: string[] = [];
  const r = await prealableM13({ appeler: outils({ neufAuPalier: null, journal }) })({ ligne: { code: 'M13' } as LigneDevis, livres: new Map(), saisies: { [CHAMP_PRIX_SAISI]: 7500 } });
  assert.deepEqual((r as { prix: { prixEurM2: number; base: string; provenance: string } }).prix.prixEurM2, 7500);
  assert.equal((r as { prix: { base: string } }).prix.base, 'HT');
  assert.equal(journal.length, 0);
});

test('prix lu dans la réponse : « 7 500 € HT/m² », « 7500 €/m2 » ; TTC, code postal ou nombre nu refusés', () => {
  assert.equal(lirePrixSaisi('7 500 € HT/m²'), 7500);
  assert.equal(lirePrixSaisi('Mettons 7500 €/m2 HT'), 7500);
  assert.equal(lirePrixSaisi('environ 6 900 euros HT le m²'), 6900);
  assert.equal(lirePrixSaisi('7 500 € TTC/m²'), null);
  assert.equal(lirePrixSaisi('92210 Saint-Cloud'), null);
  assert.equal(lirePrixSaisi('7500'), null);
  assert.equal(lirePrixSaisi('```mimmoza-action\n{"prix":"7500 €"}\n```'), null);
});

test('reprise au tour : seulement interrupteur allumé, outil offert, et (phase 3) mission en attente du prix lue en base', async () => {
  // Phase 3 (décision d'Albé) : plus de déduction depuis le texte précédent de Mimmo ; la mission en attente est lue en base.
  const p = { message: '7 500 € HT/m²', outilsDisponibles: ['mission_carte'], lireAttente: () => Promise.resolve({ champ: CHAMP_PRIX_SAISI }) };
  const ALLUME = (k: string) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined);
  assert.deepEqual(await repriseDuTour({ ...p, lire: ALLUME }), { champ: CHAMP_PRIX_SAISI, valeur: 7500, origine: 'chat' });
  assert.equal(await repriseDuTour({ ...p, lire: () => undefined }), null);
  assert.equal(await repriseDuTour({ ...p, outilsDisponibles: [], lire: ALLUME }), null);
  assert.equal(await repriseDuTour({ ...p, lireAttente: () => Promise.resolve(null), lire: ALLUME }), null);
});

// ── Mission en attente puis reprise (port réel sur faux client Supabase) ─────────────────────────────────────

test('mission dossier banque sans prix du neuf : ATTENTE (M13, M17 non démarrés, rien remboursé), puis REPRISE avec le prix HT → M13 et M17 livrés', async () => {
  const db = new BaseFictive({ soldes: { [U]: 5000 }, maintenant: () => T0 });
  const journal: string[] = [];
  const appeler = outils({ neufAuPalier: null, journal });
  const { devis, v } = validation(selectionBanque());
  assert.equal(devis.total_jetons, 1190);
  const port = new PortFacturationSupabase(db as never, { userId: U, cleMission: v.missionId, objectif: 'test', adresse: ADRESSE, horloge: () => T0 });
  const r1 = await executerMission({ devis, validation: v, executeurs: executeursReels({ appeler, adresse: ADRESSE }), prealables: prealablesReels(appeler), port, maintenant: T0 });
  assert.equal(r1.statut, 'en_attente_saisie', r1.journal.join('\n'));
  assert.deepEqual(r1.enAttente, ['M13', 'M17']);
  const mission = db.missions[0];
  assert.equal(mission.statut, 'attente_utilisateur');
  assert.match(String(mission.question_en_attente), /prix de vente HT/);
  const mod = (c: string) => db.modules.find((m) => m.module_code === c)!;
  for (const c of ['M13', 'M17']) {
    assert.ok(['devis', 'en_attente'].includes(String(mod(c).statut)), `${c} non démarré (${String(mod(c).statut)})`);
    assert.equal(mod(c).demarre_le ?? null, null);
    assert.equal(Number(mod(c).jetons_rembourses ?? 0), 0, `${c} non remboursé`);
  }
  assert.ok(!db.appels.includes('rpc:mission_carte_cloturer'), 'mission non close');
  // Carte de la mission : question et modules en attente, blocs valides.
  const blocs = blocsDuRapport(devis, r1, { fictif: false, missionId: v.missionId });
  const vb = validerMessageBlocs({ version: 1, blocs });
  assert.equal(vb.ok, true, JSON.stringify(vb.erreurs));
  const texte = JSON.stringify(blocs);
  assert.match(texte, /Mission en attente de votre réponse/);
  assert.match(texte, /attente_utilisateur/);

  // Reprise : la réponse « 7 500 € HT/m² » (lue par le serveur).
  const rattache = await PortFacturationSupabase.rattacher(db as never, { userId: U, horloge: () => T0 + 60_000 });
  assert.ok(rattache);
  assert.equal(db.missions[0].statut, 'en_cours');
  const livres = new Map(Object.entries(rattache!.reprise.livres as Record<string, ResultatModule>)) as Map<CodeModule, ResultatModule>;
  assert.deepEqual([...livres.keys()].sort(), ['M01', 'M03', 'M04', 'M05', 'M06']);
  const r2 = await reprendreMission({
    devis: rattache!.reprise.devis as typeof devis, livres, executeurs: executeursReels({ appeler, adresse: ADRESSE }), prealables: prealablesReels(appeler),
    port: rattache!.port, maintenant: T0 + 60_000, saisies: { [CHAMP_PRIX_SAISI]: 7500 },
  });
  assert.equal(r2.statut, 'terminee', r2.journal.join('\n'));
  assert.equal(mod('M13').statut, 'livre');
  assert.equal(mod('M17').statut, 'livre');
  assert.equal(String(db.missions.find((m) => m.type === 'mission_carte')!.statut), 'terminee', 'mission close après la reprise');
  assert.match(JSON.stringify(r2.emissions), /saisi par l’utilisateur/);
  // Seconde reprise (double envoi) : plus rien n'attend.
  assert.equal(await PortFacturationSupabase.rattacher(db as never, { userId: U }), null);
});

test('neuf trouvé au palier commune entière : aucune attente, M13 et M17 livrés dans le même tour', async () => {
  const journal: string[] = [];
  const appeler = outils({ neufAuPalier: 2, journal });
  const { devis, v } = validation(selectionBanque());
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({ devis, validation: v, executeurs: executeursReels({ appeler, adresse: ADRESSE }), prealables: prealablesReels(appeler), port, maintenant: T0 });
  assert.equal(r.statut, 'terminee', r.journal.join('\n'));
  assert.equal(port.etat('M13')?.statut, 'livre');
  assert.equal(port.etat('M17')?.statut, 'livre');
  assert.match(JSON.stringify(r.emissions), /périmètre élargi : commune entière, 60 mois/);
});

test('sans préalables (comportement d’avant) : la panne du neuf rembourse M13 et retire M17', async () => {
  const appeler = outils({ neufAuPalier: null, journal: [] });
  const { devis, v } = validation(selectionBanque());
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({ devis, validation: v, executeurs: executeursReels({ appeler, adresse: ADRESSE }), port, maintenant: T0 });
  assert.equal(r.statut, 'terminee');
  assert.equal(port.etat('M13')?.statut, 'rembourse');
  assert.equal(port.etat('M17')?.statut, 'retire');
});

// ── Terrain déjà bâti ────────────────────────────────────────────────────────

const BATI_STCLOUD: BatiParcelle = { surfaceParcelleM2: 36983, empriseBatieM2: 5424, tauxOccupation: 0.1467, source: 'cadastre (FICTIF)' };

test('seuil « terrain bâti » : ≥ 200 m², ou ≥ 10 % dès 20 m² ; abri de 15 m² ou bord de contour ignorés', () => {
  assert.equal(terrainBati(BATI_STCLOUD), true);
  assert.equal(terrainBati({ surfaceParcelleM2: 800, empriseBatieM2: 90, tauxOccupation: 0.1125, source: '' }), true);
  assert.equal(terrainBati({ surfaceParcelleM2: 100000, empriseBatieM2: 250, tauxOccupation: 0.0025, source: '' }), true);
  assert.equal(terrainBati({ surfaceParcelleM2: 120, empriseBatieM2: 15, tauxOccupation: 0.125, source: '' }), false);
  assert.equal(terrainBati({ surfaceParcelleM2: 5000, empriseBatieM2: 80, tauxOccupation: 0.016, source: '' }), false);
  assert.equal(terrainBati(null), false);
});

test('lecture du bâti (vue v_parcelles_constructibilite) : ligne lue ; erreur ou absence → null', async () => {
  const db = (data: unknown, error: unknown = null) => ({ from: (t: string) => { assert.equal(t, 'v_parcelles_constructibilite'); const q = { select: () => q, eq: () => q, maybeSingle: () => Promise.resolve({ data, error }) }; return q; } });
  assert.deepEqual(await lireBatiParcelle(db({ surface_parcelle_m2: 36983, surface_batie_m2: 5424, taux_occupation_sol: 0.1467 }), IDU),
    { surfaceParcelleM2: 36983, empriseBatieM2: 5424, tauxOccupation: 0.1467, source: 'cadastre (DGFiP), bâti cadastral croisé avec la parcelle (vue v_parcelles_constructibilite)' });
  assert.equal(await lireBatiParcelle(db(null), IDU), null);
  assert.equal(await lireBatiParcelle(db(null, { message: 'x' }), IDU), null);
});

test('terrain bâti : M01 le dit, M06 « plafond théorique, ne représente pas un projet », brochure M18 non produite (0 €)', async () => {
  const appeler = outils({ neufAuPalier: 0, journal: [] });
  const sel = basculerModule(selectionDuPack('faisabilite'), 'M18', true).selection as CodeModule[];
  const { devis, v } = validation(sel);
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({
    devis, validation: v, executeurs: executeursReels({ appeler, adresse: ADRESSE, lireBati: () => Promise.resolve(BATI_STCLOUD) }), prealables: prealablesReels(appeler), port, maintenant: T0,
  });
  const texte = JSON.stringify(r.emissions);
  assert.match(texte, /terrain déjà construit/);
  assert.match(texte, /terrain bâti — plafond théorique, ne représente pas un projet/);
  assert.equal(r.donneesLivrees?.M06?.terrain_bati, true);
  assert.equal(port.etat('M18')?.statut, 'rembourse');
  assert.equal(port.etat('M18')?.jetonsDebites, 0);
  assert.match(port.etat('M18')?.raison ?? '', /terrain déjà construit/);
  assert.doesNotMatch(texte, /Brochure commerciale — prête/);
});

test('terrain non bâti : comportement d’avant (brochure produite, pas de mention)', async () => {
  const appeler = outils({ neufAuPalier: 0, journal: [] });
  const sel = basculerModule(selectionDuPack('faisabilite'), 'M18', true).selection as CodeModule[];
  const { devis, v } = validation(sel);
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({
    devis, validation: v, executeurs: executeursReels({ appeler, adresse: ADRESSE, lireBati: () => Promise.resolve({ surfaceParcelleM2: 1200, empriseBatieM2: 0, tauxOccupation: 0, source: 'x' }) }), port, maintenant: T0,
  });
  assert.equal(port.etat('M18')?.statut, 'livre');
  assert.doesNotMatch(JSON.stringify(r.emissions), /terrain déjà construit/);
});
