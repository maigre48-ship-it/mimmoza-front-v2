// MISSION-CARTE-3 — modules DOCUMENTS M17 (dossier banque) et M18 (brochure) de la mission à la carte.
// Deux états prouvés :
//   · FERMÉ (grille active 2026-12-a, celle qui est en production) : jamais cochables, jamais dans un devis, jamais
//     réservés ni débités, jamais proposés par le chat ; sortie de l'outil inchangée ;
//   · OUVERT (grille candidate 2026-12-b, NON active) : exécution réelle de bout en bout sur les moteurs existants et des
//     sorties d'outils FICTIVES (mêmes jeux que mission-carte-reel.test.ts), débit au livrable, échec = remboursement.
// Aucune donnée réelle, aucun réseau, aucune base, aucun modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-carte-documents.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type BlocConfigurateurMission, type BlocGrilleLivrables, type Bloc } from '../../_shared/conversation/blocs.ts';
import { PACKS_MISSION, VERSION_GRILLE, type CodeModule } from '../../_shared/billing/catalogue.ts';
import { calculerDevisMission, type DevisMission } from '../../_shared/billing/mission.ts';
import { VERSION_GRILLE_B, grilleB, modulesGrilleB } from '../../_shared/billing/grille-2026-12-b.ts';
import { basculerModule, blocConfigurateur, devisDeSelection, etatOffre, messageValidation, phrasePrerequis } from '../../_shared/mission-carte/configurateur.ts';
import { PanneModule, PortFacturationMemoire, executerMission, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { blocsDuRapport, PREFIXE_DOCUMENT_NAVIGATEUR_MISSION } from '../../_shared/mission-carte/recapitulatif.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { actionMissionDuMessage, executerOutilMissionCarte, OUTIL_MISSION_CARTE_DEF } from './mission-carte.ts';
import { dependancesReelles, executeursReels, modulesImpossiblesServeur, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import { MODULES_DOCUMENTS, executeursDocuments, programmeDeLaMission, projetMissionDuRapport, type ProjetMission } from './mission-carte-documents.ts';
import { PREFIXE_DOCUMENT_NAVIGATEUR } from './reponse-blocs.ts';

const T0 = Date.UTC(2026, 11, 7, 9, 0, 0);
const U = '00000000-0000-4000-8000-00000000cccc';
const ADRESSE = '1 rue FICTIVE, 64310 Ascain';
const IDU = '64065000AB0001';
const TOUS = { urbanisme: true, risques: true, dvf: true };
const AUTH = { userId: U, authHeader: 'Bearer FICTIF' };
/** Grille 2026-12-b ACTIVE (correctif d'ouverture appliqué) : tests de l'état fermé sautés, tests « APRÈS OUVERTURE » lancés. */
// Grille 2026-12-c (11/12/2026) : « ouvert » = 2026-12-b ou une grille postérieure.
const OUVERT = (VERSION_GRILLE as string) >= VERSION_GRILLE_B;
const FERME = { skip: OUVERT ? 'grille 2026-12-b active' : false };
const SI_OUVERT = { skip: OUVERT ? false : 'grille 2026-12-b pas encore active (décision d’Albé)' };

// ── Sorties d'outils FICTIVES (mêmes jeux que mission-carte-reel.test.ts) ─────────────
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
const etude = (sansNeuf = false) => construireEtudeMarche(
  grandeVilleFictive().filter((l) => !sansNeuf || !/futur d.achèvement/i.test(String((l as unknown as Record<string, unknown>).nature_mutation ?? ''))), {
    centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
    aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
  });
function outils(o: { marcheSansNeuf?: boolean; journal?: string[] } = {}): AppelerOutil {
  return async (nom, input): Promise<SortieOutilChat> => {
    o.journal?.push(nom);
    switch (nom) {
      case 'get_parcelle_depuis_adresse':
        return {
          status: 'ok', source: 'Base Adresse Nationale + API Carto cadastre (IGN) — FICTIF',
          data: {
            adresse: { libelle: ADRESSE, precision: 'housenumber', score_confiance: 96, code_insee: '64065', commune: 'Ascain (FICTIF)' },
            parcelle: { idu: IDU, code_insee: '64065', section: 'AB', numero: '0001', contenance_m2: 1200 },
            a_utiliser_ensuite: { cadastral_ref: IDU, lat: 43.35, lng: -1.62, code_insee: '64065' },
          },
        };
      case 'synthese_urbanisme': return executerSyntheseUrbanisme(input, sourcesUrba(), new Date(T0));
      case 'get_risks_georisques':
        return { status: 'ok', source: 'risk-study (FICTIF)', data: { point_origine: 'cadastre', categories: [{ nom: 'Naturels', niveau_risque: 'faible', criteres_mesures: 5, criteres_total: 6 }], faits: { seisme: { zone: 3 } } } };
      case 'get_dvf_comparables': return { status: 'ok', source: 'dvf-comparables-v1', data: { etude: etude(o.marcheSansNeuf) } };
      default: return { status: 'error', message: `outil inattendu ${nom}` };
    }
  };
}
const executerFictif = (appeler: AppelerOutil) => (nom: string, input: Record<string, unknown>, _ctx: object, _auth: typeof AUTH) => appeler(nom, input);
const blocsDe = (s: { data?: Record<string, unknown> }): Bloc[] => {
  const r = validerMessageBlocs(s.data?.mimmoza_blocs);
  assert.deepEqual(r.erreurs, []);
  return r.message!.blocs as Bloc[];
};

// ── Grille candidate (OUVERT) : devis, validation et exécution avec le moteur réel ─────
const catalogueB = (prix?: { M17?: number; M18?: number }) => {
  const g = grilleB();
  const modules = prix ? modulesGrilleB().map((m) => (m.code === 'M17' && prix.M17 !== undefined ? { ...m, prixHT: prix.M17 } : m.code === 'M18' && prix.M18 !== undefined ? { ...m, prixHT: prix.M18 } : m)) : g.modules;
  return { modules, packs: g.packs, version: g.version };
};
const devisB = (sel: CodeModule[], prix?: { M17?: number; M18?: number }) => calculerDevisMission(sel.map((code) => ({ code })), { maintenant: T0, catalogue: catalogueB(prix) });
const validationDe = (d: DevisMission, cle: string) => actionMissionDuMessage(messageValidation({
  missionId: cle, selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE,
}));
async function executerOuvert(sel: CodeModule[], o: { prix?: { M17?: number; M18?: number }; marcheSansNeuf?: boolean; journal?: string[] } = {}) {
  const d = devisB(sel, o.prix);
  const port = new PortFacturationMemoire(5000, () => T0);
  const debut = performance.now();
  const r = await executerMission({ devis: d, validation: validationDe(d, `mc3-${sel.join('')}`), executeurs: executeursReels({ appeler: outils(o), adresse: ADRESSE }), port, maintenant: T0 });
  return { d, port, r, ms: performance.now() - debut };
}
const ligne = (r: Awaited<ReturnType<typeof executerOuvert>>['r'], c: CodeModule) => r.bilan!.lignes.find((l) => l.code === c)!;

// ══ FERMÉ : grille active ═════════════════════════════════════════════════════════════

test('FERMÉ — configurateur : M17 et M18 « bientôt », non cochables, jamais présélectionnés', FERME, () => {
  for (const c of MODULES_DOCUMENTS) {
    assert.deepEqual(etatOffre(c), { etat: 'bientot', raison: 'bientôt disponible' });
    const b = basculerModule(['M01'], c, true);
    assert.deepEqual(b.selection, ['M01']);
    assert.match(b.refus!, /bientôt disponible/);
  }
  const bloc = blocConfigurateur({ missionId: 'mc-f', titre: 't', selection: ['M01', 'M17', 'M18'] });
  assert.deepEqual(bloc.selection, ['M01']);
  assert.equal(phrasePrerequis('M17'), 'Exige : Trésorerie et TRI, Étude de marché, Urbanisme et PLU, Risques', 'dépendances de la grille active inchangées');
});

test('FERMÉ — pré-vol inchangé : aucun module document ajouté aux « impossibles »', FERME, () => {
  assert.deepEqual(modulesImpossiblesServeur({ ...TOUS, urbanisme: false }).map((i) => i.code), ['M03', 'M06', 'M13']);
  assert.deepEqual(modulesImpossiblesServeur(TOUS), []);
});

test('FERMÉ — le chat ne peut pas proposer M17 / M18 : « devis » les écarte, le configurateur ne les coche pas', FERME, async () => {
  // Simulation et mode réel : même réponse.
  const sim = await executerOutilMissionCarte({ operation: 'devis', modules: ['M17', 'M18'] }, {}, { maintenant: () => T0, nouvelId: () => 'mc-s' });
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  const reel = await executerOutilMissionCarte({ operation: 'devis', modules: ['M17', 'M18'] }, {}, {
    maintenant: () => T0, nouvelId: () => 'mc-r', ...dependancesReelles({ userId: U, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: TOUS }),
  });
  for (const s of [sim, reel]) {
    const devis = s.data!.devis as { lignes: unknown[]; indisponibles: { code: string; raison: string }[]; total_jetons: number };
    assert.deepEqual(devis.lignes, []);
    assert.equal(devis.total_jetons, 0);
    assert.ok(!JSON.stringify(devis).includes('"M17"') || devis.indisponibles.some((i) => i.code === 'M17'), 'M17 jamais proposé comme ligne');
    const [conf] = blocsDe(s) as BlocConfigurateurMission[];
    assert.deepEqual(conf.selection, []);
  }
  // Le schéma de l'outil ne propose pas les packs encore fermés.
  assert.deepEqual(OUTIL_MISSION_CARTE_DEF.input_schema.properties.pack.enum, ['faisabilite', 'express']);
  assert.equal(db.missions.length, 0);
});

test('FERMÉ — une validation FORGÉE qui contient M17 n’est jamais réservée ni débitée (simulation, mode réel)', FERME, async () => {
  // Le navigateur (ou un client modifié) envoie M17 avec le total d'un devis calculé sur la grille candidate.
  const force = calculerDevisMission([{ code: 'M17' }], { maintenant: T0, catalogue: { modules: modulesGrilleB(), packs: PACKS_MISSION } });
  const v = actionMissionDuMessage(messageValidation({ missionId: 'mc-forge', selection: force.lignes.map((l) => l.code), totalJetons: force.total_jetons, versionGrille: force.version_grille, empreinteCatalogue: force.empreinte_catalogue, adresse: ADRESSE }));
  assert.ok(v);
  const port = new PortFacturationMemoire(5000, () => T0);
  const sim = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, { maintenant: () => T0, nouvelId: () => 'mc-n', port: () => port, executeurs: executeursDocuments() });
  assert.equal(sim.status, 'error');
  assert.match(sim.message!, /Module non disponible : Dossier banque/);
  assert.deepEqual(port.operations, [], 'aucune réservation, aucun débit');
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  const reel = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, {
    maintenant: () => T0, nouvelId: () => 'mc-n2', ...dependancesReelles({ userId: U, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: TOUS }),
  });
  assert.equal(reel.status, 'error');
  assert.equal(db.missions.length, 0);
  assert.equal(db.comptes.get(U), 2000);
  // Le devis serveur de cette sélection ne contient jamais M17.
  assert.ok(!devisDeSelection(v!.selection, { maintenant: T0 }).lignes.some((l) => l.code === 'M17'));
});

test('pack Faisabilité (fermé comme ouvert) : sortie INCHANGÉE : pas de projet_mission, mêmes cartes', async () => {
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  let n = 0;
  const deps = { maintenant: () => T0, nouvelId: () => `mc-i-${++n}`, ...dependancesReelles({ userId: U, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: TOUS }) };
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, deps);
  const [conf] = blocsDe(p) as BlocConfigurateurMission[];
  const d = devisDeSelection(conf.selection, { maintenant: T0 });
  const v = actionMissionDuMessage(messageValidation({ missionId: conf.missionId, selection: conf.selection as CodeModule[], totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE }));
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, deps);
  assert.equal(s.status, 'ok', s.message);
  assert.equal(s.data!.total_debite_jetons, 1190);
  assert.ok(!('projet_mission' in s.data!));
  const grille = blocsDe(s).find((b) => b.type === 'grille_livrables') as BlocGrilleLivrables;
  assert.ok(grille.livrables.every((l) => !l.id.startsWith(PREFIXE_DOCUMENT_NAVIGATEUR)), 'aucune carte de document du navigateur');
});

// ══ OUVERT : grille candidate 2026-12-b ═══════════════════════════════════════════════

test('OUVERT — dossier banque : pack Faisabilité + M17 livrés, M17 inclus (0 jeton), aucun outil ni modèle appelé par M17', async () => {
  const journal: string[] = [];
  const { d, r, port, ms } = await executerOuvert(['M17'], { journal });
  assert.equal(r.statut, 'terminee', r.journal.join('\n'));
  assert.deepEqual(r.bilan!.lignes.map((l) => `${l.code}:${l.statut}`), ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17'].map((c) => `${c}:livre`), r.journal.join('\n'));
  assert.equal(r.bilan!.totalDebite, 1190);
  assert.equal(d.total_jetons, 1190);
  assert.deepEqual(journal, ['get_parcelle_depuis_adresse', 'synthese_urbanisme', 'get_risks_georisques', 'get_dvf_comparables'], 'M17 n’appelle aucun outil');
  assert.ok(port.operations.some((o) => o.op === 'marquerVisible' && o.code === 'M17'), 'résultat montré AVANT le débit');
  const e17 = r.emissions.find((e) => e.code === 'M17')!;
  const md = JSON.stringify(e17.blocs);
  assert.match(md, /Dossier de financement — prêt/);
  assert.match(md, /64065000AB0001/);
  assert.match(md, /Pièces à fournir par vous/);
  assert.match(md, /à valider par un professionnel/);
  assert.doesNotMatch(md, /\bconforme\b/i);
  const projet = r.donneesLivrees!.M17!.projet as ProjetMission;
  assert.equal(projet.parcelle.idu, IDU);
  assert.deepEqual(projet.programme, programmeDeLaMission({ livres: new Map([['M06', { blocs: [], artefacts: [], donnees: r.donneesLivrees!.M06 }]]) as ReadonlyMap<CodeModule, ResultatModule> }));
  assert.equal(projet.programme!.logements, r.donneesLivrees!.M06!.logements, 'même programme que celui affiché par M06');
  // Blocs du chat valides au contrat ; carte « Dossier banque » = document du navigateur.
  const blocs = blocsDuRapport(d, r, { fictif: false, missionId: 'mc3-M17' });
  const msg = validerMessageBlocs({ version: 1, blocs });
  assert.deepEqual(msg.erreurs, []);
  const carte = (blocs.find((b) => b.type === 'grille_livrables') as BlocGrilleLivrables).livrables.find((l) => l.type === 'dossier_banque')!;
  assert.equal(carte.id, `${PREFIXE_DOCUMENT_NAVIGATEUR}dossier_banque:mc3-M17`);
  assert.equal(carte.format, 'PDF / Word');
  console.log(`MESURE dossier banque (mission complète, moteurs réels sur jeux fictifs, hors réseau) : ${ms.toFixed(1)} ms`);
});

test('OUVERT — brochure : M01, M03, M06, M18 livrés (770 jetons), projet_mission transmis au site', async () => {
  const { r } = await executerOuvert(['M18']);
  assert.deepEqual(r.bilan!.lignes.map((l) => `${l.code}:${l.statut}`), ['M01:livre', 'M03:livre', 'M06:livre', 'M18:livre'], r.journal.join('\n'));
  assert.equal(r.bilan!.totalDebite, 770);
  assert.match(JSON.stringify(r.emissions.find((e) => e.code === 'M18')!.blocs), /Brochure commerciale — prête/);
  const pm = projetMissionDuRapport(r.donneesLivrees)!;
  assert.deepEqual(pm.documents, ['brochure']);
  assert.equal(pm.parcelle.commune, 'Ascain (FICTIF)');
  assert.equal(projetMissionDuRapport({}), null);
});

test('OUVERT — échec en amont : bilan non calculé (pas de vente de neuf) → M13 remboursé, M17 retiré et REMBOURSÉ (variante payante 49 €)', async () => {
  const { r } = await executerOuvert(['M17'], { prix: { M17: 49 }, marcheSansNeuf: true });
  assert.equal(ligne(r, 'M13').statut, 'rembourse');
  assert.equal(ligne(r, 'M17').statut, 'retire');
  assert.equal(ligne(r, 'M17').jetonsRembourses, 490);
  assert.equal(ligne(r, 'M17').jetonsDebites, 0);
  assert.ok(!r.emissions.some((e) => e.code === 'M17'), 'rien du dossier n’est montré');
  assert.equal(projetMissionDuRapport(r.donneesLivrees), null);
});

test('OUVERT — panne du module lui-même AVANT affichage → remboursé ; résultat montré puis panne → dû (règle d’Albé)', async () => {
  const d = devisB(['M17'], { M17: 49 });
  for (const [cas, attendu] of [['avant', { statut: 'rembourse', debite: 0, rembourse: 490 }], ['apres', { statut: 'echec', debite: 490, rembourse: 0 }]] as const) {
    const port = new PortFacturationMemoire(5000, () => T0);
    const ex = executeursReels({ appeler: outils(), adresse: ADRESSE, extensions: {
      M17: async (c) => { if (cas === 'apres') await c.montrerPartiel([{ type: 'texte', markdown: 'début', resume: 'début' }]); throw new PanneModule('panne'); },
    } });
    const r = await executerMission({ devis: d, validation: validationDe(d, `mc3-p-${cas}`), executeurs: ex, port, maintenant: T0 });
    const l = ligne(r, 'M17');
    assert.deepEqual({ statut: l.statut, debite: l.jetonsDebites, rembourse: l.jetonsRembourses }, attendu, cas);
  }
});

test('OUVERT — exécutant M17 appelé sans une rubrique exigée (risques absents) → panne AVANT tout affichage', async () => {
  const { r } = await executerOuvert(['M17']);
  const livres = new Map(Object.entries(r.donneesLivrees!).map(([k, v]) => [k, { blocs: [{ type: 'texte', markdown: 'x', resume: 'x' }], artefacts: ['a'], donnees: v }])) as unknown as Map<CodeModule, ResultatModule>;
  livres.delete('M04');
  const montres: unknown[] = [];
  await assert.rejects(executeursDocuments().M17!({ ligne: r.bilan as never, livres, montrerPartiel: async (b) => { montres.push(b); } }), /risques non livré/);
  assert.deepEqual(montres, []);
});

test('MESURE du coût réel : M17 et M18 seuls (assemblage), 200 exécutions, aucun outil ni modèle', async () => {
  const { r } = await executerOuvert(['M17']);
  const livres = new Map(r.emissions.filter((e) => !e.partiel).map((e) => [e.code, { blocs: e.blocs, artefacts: ['a'], donnees: r.donneesLivrees![e.code] }])) as unknown as Map<CodeModule, ResultatModule>;
  for (const code of ['M17', 'M18'] as const) {
    livres.delete(code);
    const ex = executeursDocuments()[code]!;
    const debut = performance.now();
    for (let i = 0; i < 200; i++) await ex({ ligne: r.bilan as never, livres, montrerPartiel: () => Promise.resolve() });
    const ms = (performance.now() - debut) / 200;
    assert.ok(ms < 50, `${code} : ${ms} ms`);
    console.log(`MESURE ${code} seul : ${ms.toFixed(3)} ms par exécution (0 jeton de modèle, 0 appel d’outil)`);
  }
});

test('APRÈS OUVERTURE — outil RÉEL de bout en bout : M17 cochable (« Exige : … »), devis, validation, débit, projet_mission', SI_OUVERT, async () => {
  assert.deepEqual(etatOffre('M17'), { etat: 'disponible', raison: null });
  assert.equal(phrasePrerequis('M17'), 'Exige : Bilan promoteur, Étude de marché, Urbanisme et PLU, Risques · Conseillé : Trésorerie et TRI');
  assert.deepEqual(basculerModule([], 'M17', true).selection, ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17']);
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  let n = 0;
  const deps = { maintenant: () => T0, nouvelId: () => `mc-o-${++n}`, ...dependancesReelles({ userId: U, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: TOUS }) };
  const p = await executerOutilMissionCarte({ operation: 'devis', modules: ['M17'] }, {}, deps);
  const [conf] = blocsDe(p) as BlocConfigurateurMission[];
  assert.deepEqual(conf.selection, ['M17']);
  const sel = basculerModule([], 'M17', true).selection;
  const d = devisDeSelection(sel, { maintenant: T0 });
  assert.equal(d.version_grille, VERSION_GRILLE);
  const v = actionMissionDuMessage(messageValidation({ missionId: 'mc-o', selection: sel, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE }));
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, deps);
  assert.equal(s.status, 'ok', s.message);
  assert.equal(s.data!.total_debite_jetons, d.total_jetons);
  assert.equal(db.comptes.get(U), 2000 - d.total_jetons);
  assert.equal((s.data!.projet_mission as ProjetMission).parcelle.idu, IDU);
  assert.ok(blocsDe(s).some((b) => b.type === 'grille_livrables' && b.livrables.some((l) => l.type === 'dossier_banque')));
  assert.deepEqual(modulesImpossiblesServeur({ ...TOUS, dvf: false }).map((i) => i.code), ['M05', 'M17'], 'pré-vol : M17 impossible si le marché l’est');
});

test('cohérence : préfixe des cartes de documents identique à celui du chat', () => {
  assert.equal(PREFIXE_DOCUMENT_NAVIGATEUR_MISSION, PREFIXE_DOCUMENT_NAVIGATEUR);
});
