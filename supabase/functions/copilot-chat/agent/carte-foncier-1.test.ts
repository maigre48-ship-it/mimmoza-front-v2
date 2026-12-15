// supabase/functions/copilot-chat/agent/carte-foncier-1.test.ts
// CARTE-FONCIER-1 — prix d'acquisition du foncier dans la mission à la carte (interrupteur COPILOT_CARTE_PRIX_FONCIER).
// Constat de production du 15/12 (15:28) : « Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à Ascain, 12 logements
// R+2, prix du foncier 100 000 € » → configurateur SANS champ pour ce prix ; M13 ne pouvait pas le comparer à la charge
// foncière admissible. Sans réseau, base ni modèle : sorties d'outils FICTIVES (mêmes jeux que mission-carte-documents),
// moteur de bilan réel, base de facturation fictive.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/carte-foncier-1.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { validerMessageBlocs, type Bloc, type BlocConfigurateurMission, type BlocSyntheseFinanciere } from '../../_shared/conversation/blocs.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { basculerModule, devisDeSelection, eurosGroupes, lireValidation, messageValidation, prixFoncierNet } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission } from '../../_shared/mission-carte/execution.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { arrondirBilan, entreesDepuisProgramme, type EntreesProgramme } from '../../_shared/finance/bilan/programme.ts';
import { calculerBilanUnique } from '../../_shared/finance/bilan/moteur.ts';
import { chargeFonciereMaximale } from '../../_shared/finance/bilan/inversion.ts';
import { OUTIL_MISSION_CARTE_DEF, actionMissionDuMessage, executerOutilMissionCarte, outilsMissionCarte } from './mission-carte.ts';
import {
  bilanProgrammeAuPrixSaisi, comparaisonPrixFoncier, dependancesReelles, executeursReels, prealablesReels, type AppelerOutil, type SortieOutilChat,
} from './mission-carte-reels.ts';
import { projetMissionDuRapport } from './mission-carte-documents.ts';
import {
  CHAMP_PRIX_FONCIER_SAISI, CONSIGNE_CARTE_PRIX_FONCIER, INTERRUPTEUR_CARTE_PRIX_FONCIER, cartePrixFoncierActif, consigneFoncierCarteDuTour,
  prixFoncierPrerempli,
} from './carte-prix-foncier.ts';
import { donneesProjetDepuisConversation, type MessageProjet } from '../../../../src/spaces/copilot/rendu/export/donneesProjet.ts';
import { dossierBanqueDepuisProjet } from '../../../../src/spaces/copilot/rendu/export/dossierBanque.ts';
import { textesDuDocument } from '../../../../src/spaces/copilot/rendu/export/documentExport.ts';
import { ONGLETS, construireClasseurBilanTresorerie } from '../../../../src/spaces/copilot/rendu/export/bilanTresorerieExcel.ts';

const MESSAGE = 'Fais-moi une faisabilité sur l\'assiette AI0001+AI0002 à Ascain, 12 logements R+2, prix du foncier 100 000 €';
const TERRAIN = 'Ascain, parcelles AI0001 et AI0002';
const T0 = Date.UTC(2026, 11, 15, 15, 28, 0);
const U = '00000000-0000-4000-8000-00000000f00c';
const IDU = '64065000AI0002';
const TOUS = { urbanisme: true, risques: true, dvf: true };
const AUTH = { userId: U, authHeader: 'Bearer FICTIF' };
const FAISA: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'];
const SEUL_CARTE = (k: string) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined);
const AVEC_FONCIER = (k: string) => (k === 'COPILOT_MISSION_CARTE' || k === INTERRUPTEUR_CARTE_PRIX_FONCIER ? 'actif' : undefined);

// ── Sorties d'outils FICTIVES (jeux de mission-carte-documents.test.ts) ─────────────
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
    parcelle: () => Promise.resolve({ surface_m2: 2349, geometrie: rectangle(43.35, -1.62, 60, 39) }),
    synthetiser: (e) => { const synthese = construireSynthese(e); return Promise.resolve({ synthese, bloc: blocContraintes(synthese) }); },
  };
}
const etude = () => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
  aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
});
function outils(journal: string[] = []): AppelerOutil {
  return async (nom, input): Promise<SortieOutilChat> => {
    journal.push(nom);
    switch (nom) {
      case 'get_parcelle_depuis_adresse':
        return {
          status: 'ok', source: 'Base Adresse Nationale + API Carto cadastre (IGN) — FICTIF',
          data: {
            adresse: { libelle: 'Ascain (FICTIF)', precision: 'municipality', score_confiance: 90, code_insee: '64065', commune: 'Ascain' },
            parcelle: { idu: IDU, code_insee: '64065', section: 'AI', numero: '0002', contenance_m2: 2349 },
            a_utiliser_ensuite: { cadastral_ref: IDU, lat: 43.35, lng: -1.62, code_insee: '64065' },
          },
        };
      case 'synthese_urbanisme': return executerSyntheseUrbanisme(input, sourcesUrba(), new Date(T0));
      case 'get_risks_georisques':
        return { status: 'ok', source: 'risk-study (FICTIF)', data: { point_origine: 'cadastre', categories: [{ nom: 'Naturels', niveau_risque: 'faible', criteres_mesures: 5, criteres_total: 6 }], faits: { seisme: { zone: 3 } } } };
      case 'get_dvf_comparables': return { status: 'ok', source: 'dvf-comparables-v1', data: { etude: etude() } };
      default: return { status: 'error', message: `outil inattendu ${nom}` };
    }
  };
}
const executerFictif = (appeler: AppelerOutil) => (nom: string, input: Record<string, unknown>, _ctx: object, _auth: typeof AUTH) => appeler(nom, input);
/** Le cadastre n'est jamais interrogé ici (commune gardée éteinte) : tout appel réseau échoue. */
const sansReseau = () => Promise.reject(new Error('réseau interdit dans ce test'));
const blocsDe = (s: { data?: Record<string, unknown> }): Bloc[] => {
  const r = validerMessageBlocs(JSON.parse(JSON.stringify(s.data?.mimmoza_blocs)));
  assert.deepEqual(r.erreurs, []);
  return r.message!.blocs as Bloc[];
};
const deps = (prixFoncier: boolean, n = { i: 0 }) => {
  const db = new BaseFictive({ soldes: { [U]: 5000 }, maintenant: () => T0 });
  return {
    db,
    d: {
      maintenant: () => T0, nouvelId: () => `mc-cf1-${++n.i}`, prixFoncier,
      ...dependancesReelles({ userId: U, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: TOUS, chercherCadastre: sansReseau }),
    },
  };
};
/** prealablesReels lit l'interrupteur dans l'environnement (défaut de dependancesReelles) : posé le temps d'un test. */
async function avecEnv<T>(actif: boolean, f: () => Promise<T>): Promise<T> {
  const avant = process.env[INTERRUPTEUR_CARTE_PRIX_FONCIER];
  if (actif) process.env[INTERRUPTEUR_CARTE_PRIX_FONCIER] = 'actif'; else delete process.env[INTERRUPTEUR_CARTE_PRIX_FONCIER];
  try { return await f(); } finally { if (avant === undefined) delete process.env[INTERRUPTEUR_CARTE_PRIX_FONCIER]; else process.env[INTERRUPTEUR_CARTE_PRIX_FONCIER] = avant; }
}

// ── 1. Interrupteur et schéma ───────────────────────────────────────────────────

test('interrupteur : seule la valeur « actif » allume ; la liste COPILOT_INTERRUPTEURS suffit ; le secret individuel l’emporte', () => {
  assert.equal(cartePrixFoncierActif(() => undefined), false);
  assert.equal(cartePrixFoncierActif((k) => (k === INTERRUPTEUR_CARTE_PRIX_FONCIER ? 'oui' : undefined)), false);
  assert.equal(cartePrixFoncierActif((k) => (k === INTERRUPTEUR_CARTE_PRIX_FONCIER ? 'actif' : undefined)), true);
  assert.equal(cartePrixFoncierActif((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_MISSION_CARTE, COPILOT_CARTE_PRIX_FONCIER' : undefined)), true);
  assert.equal(cartePrixFoncierActif((k) => (k === INTERRUPTEUR_CARTE_PRIX_FONCIER ? 'desactive' : k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_CARTE_PRIX_FONCIER' : undefined)), false);
});

test('schéma de mission_carte : éteint = MÊME objet qu’avant ; allumé = `prix_acquisition_eur` en plus et rien d’autre', () => {
  const [eteint] = outilsMissionCarte(SEUL_CARTE);
  assert.equal(eteint, OUTIL_MISSION_CARTE_DEF, 'éteint : définition d’avant (goldens inchangés)');
  const [allume] = outilsMissionCarte(AVEC_FONCIER);
  assert.deepEqual(Object.keys(allume.input_schema.properties).sort(), [...Object.keys(OUTIL_MISSION_CARTE_DEF.input_schema.properties), 'prix_acquisition_eur'].sort());
  assert.equal((allume.input_schema.properties as Record<string, { type: string }>).prix_acquisition_eur.type, 'number');
  assert.deepEqual({ ...allume, input_schema: { ...allume.input_schema, properties: OUTIL_MISSION_CARTE_DEF.input_schema.properties } }, OUTIL_MISSION_CARTE_DEF);
});

// ── 2. Lecteur du prix cité ─────────────────────────────────────────────────────

test('prix prérempli : lu dans le message exact (lecteur de FAISA-ASSIETTE), sinon le paramètre du modèle ; jamais inventé', () => {
  assert.deepEqual(prixFoncierPrerempli({}, MESSAGE), { valeurEur: 100000, origine: 'message' });
  assert.deepEqual(prixFoncierPrerempli({ prix_acquisition_eur: 90000 }, MESSAGE), { valeurEur: 100000, origine: 'message' }, 'le texte de l’utilisateur prime');
  assert.deepEqual(prixFoncierPrerempli({ prix_acquisition_eur: 100000 }, 'Lance la mission à la carte sur AI0002 à Ascain'), { valeurEur: 100000, origine: 'outil' });
  assert.deepEqual(prixFoncierPrerempli({}, 'Fais-moi une faisabilité sur AI0002 à Ascain, 12 logements R+2'), { valeurEur: null, origine: null });
  assert.deepEqual(prixFoncierPrerempli({ prix_acquisition_eur: 12 }, ''), { valeurEur: null, origine: null }, 'hors bornes : ignoré');
  assert.deepEqual(prixFoncierPrerempli({}, '100 000 € pour le terrain, assiette AI0001+AI0002 à Ascain'), { valeurEur: 100000, origine: 'message' });
  for (const [v, a] of [['100 000', 100000], ['100000 €', 100000], ['100 000 € HT', 100000], ['1.250.000', 1250000], [250000, 250000], ['', undefined], ['abc', undefined], ['999', undefined], ['100 k€', undefined]] as const) {
    assert.equal(prixFoncierNet(v), a, String(v));
  }
});

// ── 3. Rejeu du message exact ───────────────────────────────────────────────────

test('REJEU ÉTEINT : message exact → configurateur d’avant (aucun champ, aucune note), sortie identique avec ou sans le message', async () => {
  await avecEnv(false, async () => {
    const a = deps(false), b = deps(false);
    const s1 = await executerOutilMissionCarte({ operation: 'proposer', adresse: TERRAIN, prix_acquisition_eur: 100000 }, { message_utilisateur: MESSAGE }, a.d);
    const s2 = await executerOutilMissionCarte({ operation: 'proposer', adresse: TERRAIN }, {}, b.d);
    assert.equal(s1.status, 'ok', s1.message);
    assert.equal(JSON.stringify(s1), JSON.stringify(s2), 'éteint : le message et le paramètre ne sont pas lus');
    const conf = blocsDe(s1).find((x) => x.type === 'configurateur_mission') as BlocConfigurateurMission;
    assert.equal('prixFoncier' in conf, false);
    assert.doesNotMatch(s1.message ?? '', /foncier/i);
    // Validation sans prix : message de validation d'avant, à l'identique (aucune clé, aucune phrase).
    const d = devisDeSelection(conf.selection, { maintenant: T0 });
    const msg = messageValidation({ missionId: conf.missionId, selection: conf.selection as CodeModule[], totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: TERRAIN });
    assert.doesNotMatch(msg, /prix_acquisition_eur|Prix d’acquisition/);
  });
});

test('REJEU ALLUMÉ : message exact → champ prérempli à 100 000 € HT, transmis à la validation, présent dans l’entrée de M13', async () => {
  await avecEnv(true, async () => {
    const { d, db } = deps(true);
    const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: TERRAIN }, { message_utilisateur: MESSAGE }, d);
    assert.equal(p.status, 'ok', p.message);
    const conf = blocsDe(p).find((x) => x.type === 'configurateur_mission') as BlocConfigurateurMission;
    assert.deepEqual(conf.prixFoncier, { valeurEur: 100000, origine: 'message' });
    assert.match(p.message!, /Prix d’acquisition du foncier : 100 000 € HT, PRÉREMPLI dans le configurateur/);
    assert.match(p.message!, /jamais « à saisir à la validation »/);
    assert.equal(db.missions.length, 0, 'rien de réservé avant la validation');
    // Site : la confirmation montre « 100 000 » ; l'utilisateur confirme sans y toucher.
    const champ = eurosGroupes(conf.prixFoncier!.valeurEur!);
    assert.equal(champ, '100 000');
    const dv = devisDeSelection(conf.selection, { maintenant: T0 });
    const msg = messageValidation({
      missionId: conf.missionId, selection: conf.selection as CodeModule[], totalJetons: dv.total_jetons, versionGrille: dv.version_grille,
      empreinteCatalogue: dv.empreinte_catalogue, adresse: conf.adresse ?? TERRAIN, prixAcquisitionEur: prixFoncierNet(champ),
    }, 'p-cf1');
    assert.match(msg, /Prix d’acquisition du foncier : 100 000 € HT\./);
    const v = actionMissionDuMessage(msg)!;
    assert.equal(v.prixAcquisitionEur, 100000);
    assert.deepEqual(lireValidation(msg), v);
    // Validation → mission exécutée ; le bilan M13 prend 100 000 € comme foncier.
    const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, d);
    assert.equal(s.status, 'ok', s.message);
    const m13 = (s.data!.modules as { code: string; statut: string }[]).find((l) => l.code === 'M13');
    assert.equal(m13?.statut, 'livre', JSON.stringify(s.data!.modules));
    const bilan = blocsDe(s).find((b) => b.type === 'synthese_financiere') as BlocSyntheseFinanciere;
    assert.match(bilan.titre, /prix d’acquisition saisi, comparé à la charge foncière admissible/);
    assert.match(bilan.avertissements![0], /^Foncier retenu : 100 000 € HT, prix d’acquisition saisi par l’utilisateur ; prix saisi (inférieur|SUPÉRIEUR) de [\d ]+ € HT à la charge foncière admissible \([\d ]+ € HT, marge cible [\d,]+ % du CA HT\)/);
    assert.match(bilan.avertissements![0], /marge réelle à ce prix : -?[\d ]+ € HT, soit -?[\d,]+ % du CA HT\.$/);
    assert.ok(bilan.repartitionCouts.some((r) => r.montant.valeur === 100000 || /terrain|foncier/i.test(r.libelle)), 'poste foncier présent');
    const textes = blocsDe(s).filter((b) => b.type === 'texte').map((b) => (b as { markdown: string }).markdown).join('\n');
    assert.match(textes, /### Prix d’acquisition comparé à la charge foncière admissible/);
    assert.match(textes, /\| Prix d’acquisition du foncier \| 100 000 € \| saisi par l’utilisateur \(configurateur de la mission\) \|/);
    assert.match(textes, /\| Écart \(admissible − prix saisi\) \| [+−][\d ]+ € \|/);
    assert.ok(!/\bconforme\b/i.test(JSON.stringify(bilan) + textes), 'jamais « conforme » dans le bilan');
  });
});

test('REJEU ALLUMÉ, champ vidé à la confirmation : rien de transmis, bilan à rebours d’avant', async () => {
  await avecEnv(true, async () => {
    const { d } = deps(true);
    const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: TERRAIN }, { message_utilisateur: MESSAGE }, d);
    const conf = blocsDe(p).find((x) => x.type === 'configurateur_mission') as BlocConfigurateurMission;
    const dv = devisDeSelection(conf.selection, { maintenant: T0 });
    const msg = messageValidation({ missionId: conf.missionId, selection: conf.selection as CodeModule[], totalJetons: dv.total_jetons, versionGrille: dv.version_grille, empreinteCatalogue: dv.empreinte_catalogue, adresse: TERRAIN, prixAcquisitionEur: prixFoncierNet('') });
    const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: actionMissionDuMessage(msg) }, d);
    const bilan = blocsDe(s).find((b) => b.type === 'synthese_financiere') as BlocSyntheseFinanciere;
    assert.equal(bilan.titre, 'Bilan promoteur à rebours (charge foncière admissible)');
    assert.match(bilan.avertissements![0], /^Charge foncière admissible : /);
  });
});

// ── 4. M13 : entrée et sortie ───────────────────────────────────────────────────

async function executerM13(saisies: Record<string, unknown> | undefined, prixFoncier: boolean, sel: CodeModule[] = FAISA) {
  const d = devisDeSelection(sel, { maintenant: T0 });
  const v = actionMissionDuMessage(messageValidation({ missionId: 'mc-cf1-m13', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: TERRAIN }))!;
  const appeler = outils();
  return await executerMission({
    devis: d, validation: v, executeurs: executeursReels({ appeler, adresse: TERRAIN }), port: new PortFacturationMemoire(5000, () => T0), maintenant: T0,
    prealables: prealablesReels(appeler, { prixFoncier }), ...(saisies ? { saisies } : {}),
  });
}

test('M13 avec prix saisi : foncier = 100 000 € dans le bilan ; charge foncière admissible et écart dans les données', async () => {
  const r = await executerM13({ [CHAMP_PRIX_FONCIER_SAISI]: 100000 }, true);
  const m13 = r.donneesLivrees!.M13 as Record<string, unknown>;
  const pa = m13.prix_acquisition_foncier as Record<string, number | string>;
  assert.equal(pa.valeur_eur, 100000);
  assert.equal(pa.source, 'saisi par l’utilisateur (configurateur de la mission)');
  assert.equal(pa.charge_fonciere_admissible_eur, m13.charge_fonciere_admissible_eur, 'la charge foncière admissible reste celle du bilan à rebours');
  assert.equal(pa.ecart_eur, Math.round((m13.charge_fonciere_admissible_eur as number) - 100000));
  // Bilan transmis (dossier banque, Excel) : foncier = prix saisi, provenance « utilisateur », source dite.
  const bp = m13.bilan_programme as { data: Record<string, unknown> };
  const fon = (bp.data.hypotheses_detail as { cle: string; valeur: number; provenance: string; source: string }[]).find((h) => h.cle === 'foncierEur')!;
  assert.deepEqual([fon.valeur, fon.provenance], [100000, 'utilisateur']);
  assert.match(fon.source, /saisi par l’utilisateur/);
  assert.equal(bp.data.resultat_eur, pa.resultat_eur);
});

test('M13 sans prix saisi : interrupteur allumé ou éteint, MÊME résultat qu’avant (aucune clé, bilan à rebours)', async () => {
  const allume = await executerM13(undefined, true);
  const eteint = await executerM13(undefined, false);
  assert.equal(JSON.stringify(allume.donneesLivrees!.M13), JSON.stringify(eteint.donneesLivrees!.M13));
  assert.equal('prix_acquisition_foncier' in (eteint.donneesLivrees!.M13 as object), false);
  // Éteint, une saisie forgée n'est pas lue (le préalable d'avant ne la rend pas à M13).
  const forge = await executerM13({ [CHAMP_PRIX_FONCIER_SAISI]: 100000 }, false);
  assert.equal(JSON.stringify(forge.donneesLivrees!.M13), JSON.stringify(eteint.donneesLivrees!.M13));
});

// ── 5. Bilan avec prix → écart affiché (calcul pur) ─────────────────────────────

const P: EntreesProgramme = {
  titre: 'Bilan — 64065000AI0002 (FICTIF)', sdpM2: 1200, prixVenteEurM2: 5200, foncierEur: null,
  taxeAmenagement: { ileDeFrance: false }, provenances: { prixVenteEurM2: 'etude' }, sources: { prixVenteEurM2: 'médiane DVF FICTIVE' },
};
function bilans(prix: number) {
  const r = entreesDepuisProgramme(P);
  const inv = chargeFonciereMaximale(r.entrees);
  const x = inv.chargeFonciereMax!;
  const bPa = arrondirBilan(calculerBilanUnique({ ...r.entrees, foncier: { ...r.entrees.foncier, prixEur: prix } }));
  return { x, bPa, marge: inv.margeCiblePctCa };
}

test('bilan M13 avec prix : écart affiché (sous et au-dessus de la charge admissible), marge réelle à ce prix', () => {
  const { x, bPa, marge } = bilans(100000);
  assert.ok(x > 100000, `charge admissible FICTIVE ${x}`);
  const c = comparaisonPrixFoncier(100000, x, marge, bPa, false);
  assert.equal(c.donnees.ecart_eur, Math.round(x - 100000));
  assert.ok(c.donnees.resultat_eur > 0);
  assert.match(c.avertissement, new RegExp(`prix saisi inférieur de ${eurosGroupes(x - 100000)} € HT à la charge foncière admissible \\(${eurosGroupes(x)} € HT`));
  assert.match(c.markdown, new RegExp(`\\| Écart \\(admissible − prix saisi\\) \\| \\+${eurosGroupes(x - 100000)} € \\| marge de négociation`));
  assert.ok(c.avertissement.length <= 300, `${c.avertissement.length} caractères`);
  const haut = bilans(x + 50000);
  const h = comparaisonPrixFoncier(x + 50000, x, haut.marge, haut.bPa, false);
  assert.equal(h.donnees.ecart_eur, -50000);
  assert.match(h.avertissement, /prix saisi SUPÉRIEUR de 50 000 € HT à la charge foncière admissible/);
  assert.match(h.markdown, /\| −50 000 € \| dépassement : la marge cible n’est pas atteinte à ce prix \|/);
  assert.ok(h.donnees.marge_sur_ca_pct < marge, 'au-dessus de l’admissible : marge réelle sous la marge cible');
});

test('bilan transmis au prix saisi : mêmes montants que M13 sinon rien ; dossier banque et Excel portent la ligne foncier et sa source', async () => {
  const { x, bPa, marge } = bilans(100000);
  assert.equal(bilanProgrammeAuPrixSaisi(P, 100000, x, marge, { ...bPa, resultat_eur: bPa.resultat_eur + 1 }), null, 'jamais deux bilans différents');
  const bilan = bilanProgrammeAuPrixSaisi(P, 100000, x, marge, bPa)!;
  const projet = { version: 1, parcelle: { idu: IDU, commune: 'Ascain (FICTIF)', insee: '64065', surfaceM2: 2349 }, adresse: null, programme: null, documents: ['dossier_banque'] };
  const pm = projetMissionDuRapport({ M17: { projet }, M13: { bilan_programme: bilan } });
  const conv: MessageProjet[] = [
    { role: 'user', text: MESSAGE },
    { role: 'assistant', text: 'Mission exécutée.', status: 'complete', createdAt: '2026-12-15T15:40:00Z', toolCalls: [{ id: 'tc1', name: 'mission_carte', status: 'success', output: { status: 'ok', source: 'mission-carte', data: { kind: 'mission_carte_v1', operation: 'valider', simulation: false, mimmoza_blocs: { version: 1, blocs: [] }, projet_mission: pm } } }] },
  ];
  const donnees = donneesProjetDepuisConversation(conv);
  const h = donnees.bilan!.hypotheses.find((x) => x.cle === 'foncierEur')!;
  assert.deepEqual([h.valeur, h.provenance], [100000, 'utilisateur']);
  const texte = textesDuDocument(dossierBanqueDepuisProjet(donnees, '2026-12-15')).join('\n');
  assert.match(texte, /Prix d’acquisition du terrain/);
  assert.match(texte, /saisi par l’utilisateur/);
  const r = construireClasseurBilanTresorerie(donnees, '2026-12-15');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await r.classeur.xlsx.writeBuffer() as ArrayBuffer);
  const lignes: string[][] = [];
  wb.getWorksheet(ONGLETS.hypotheses)!.eachRow((row) => lignes.push((row.values as unknown[]).slice(1).map((v) => String(v ?? ''))));
  const ligne = lignes.find((l) => l[0] === 'Prix d’acquisition du terrain');
  assert.ok(ligne, 'ligne foncier dans l’onglet des hypothèses');
  assert.match(ligne![1], /^100[  ]?000/);
  assert.equal(ligne![2], 'donnée du porteur de projet');
  assert.match(ligne![3], /saisi par l’utilisateur/);
});

test('dossier banque M17 : ligne « Foncier » avec la valeur et sa source quand un prix est saisi ; sans prix, ligne d’avant', async () => {
  const sel = basculerModule(FAISA, 'M17', true).selection as CodeModule[];
  const avec = await executerM13({ [CHAMP_PRIX_FONCIER_SAISI]: 100000 }, true, sel);
  const sans = await executerM13(undefined, true, sel);
  for (const r of [avec, sans]) assert.equal(r.bilan!.lignes.find((l) => l.code === 'M17')?.statut, 'livre', r.journal.join('\n'));
  const t = (r: typeof avec) => JSON.stringify(r);
  assert.match(t(avec), /\| Foncier \| 100 000 € HT — prix d’acquisition saisi par l’utilisateur ; charge foncière admissible [\d ]+ € HT, écart -?[\d ]+ € \| .* — saisie de l’utilisateur \|/);
  assert.doesNotMatch(t(sans), /\| Foncier \|/);
  assert.match(t(sans), /\| Bilan à rebours \|/);
});

// ── 6. Texte du chat : consigne du tour ─────────────────────────────────────────

test('consigne du tour : seulement allumé ET configurateur offert ; gabarit jamais affirmé de mémoire', () => {
  const tour = [{ name: 'mission_carte' }, { name: 'get_parcel_summary' }];
  assert.equal(consigneFoncierCarteDuTour(tour, SEUL_CARTE), null);
  assert.equal(consigneFoncierCarteDuTour([{ name: 'get_parcel_summary' }], AVEC_FONCIER), null);
  const c = consigneFoncierCarteDuTour(tour, AVEC_FONCIER)!;
  assert.equal(c, CONSIGNE_CARTE_PRIX_FONCIER);
  assert.match(c, /programme envisagé \(ex\. 12 logements R\+2\), gabarit recalculé par M06 selon le PLU/);
  assert.match(c, /N’affirme aucun gabarit/);
  assert.match(c, /Ne dis jamais qu’il est « à saisir à la validation »/);
  // index.ts : consigne ajoutée au TOUR (variable `system` du tour), jamais au prompt de base.
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(index, /const consigneFoncierCarte = consigneFoncierCarteDuTour\(toolsDuTour, \(k\) => Deno\.env\.get\(k\)\);\n  if \(consigneFoncierCarte\) system = `\$\{system\}\\n\\n\$\{consigneFoncierCarte\}`;/);
});
