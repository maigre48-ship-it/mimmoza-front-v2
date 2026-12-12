// supabase/functions/copilot-chat/agent/mission-multi-parcelles.test.ts
// MULTI-PARCELLES-1 — mission à la carte sur PLUSIEURS parcelles (interrupteur COPILOT_MISSION_MULTI_PARCELLES), sans
// réseau ni base ni modèle : cadastre FICTIF (__fixtures__/unite-fonciere-fictive.ts, commune 99101), synthèse d'urbanisme
// par le VRAI moteur sur les jeux fictifs URBA (fixtures/jeux.ts), étude DVF fictive, port en mémoire / fausse base.
// Un cas sur des contours RÉELS enregistrés (cadastre-reel.json : AP0350 et AI0002 à Ascain, non contiguës).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-multi-parcelles.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { validerMessageBlocs, type BlocSyntheseFinanciere } from '../../_shared/conversation/blocs.ts';
import { devisDeSelection, messageValidation } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission } from '../../_shared/mission-carte/execution.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import { calculerUniteFonciere, decisionUnite } from '../../_shared/mission-carte/unite-fonciere.ts';
import { LAT0, LON0, PARCELLES_FICTIVES, cadastreFictif, idu } from '../../_shared/mission-carte/__fixtures__/unite-fonciere-fictive.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, pagesAscainUC, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { DESCRIPTION_ADRESSE_MULTI, OUTIL_MISSION_CARTE_DEF, actionMissionDuMessage, executerOutilMissionCarte, outilsMissionCarte } from './mission-carte.ts';
import { dependancesReelles, executeursReels, recapParcellesAvantDevis, resoudreUniteFonciere, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';

const T0 = Date.UTC(2026, 11, 12, 9, 0, 0);
const U = '00000000-0000-4000-8000-00000000cccc';
const TOUS = { urbanisme: true, risques: true, dvf: true };
const FAISA: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'];
const AUTH = { userId: U, authHeader: 'Bearer FICTIF' };
const DEUX = `${idu(1)}, ${idu(2)}`;
const SEPAREES = `${idu(1)}, ${idu(2)} et ${idu(4)}`;

/** Sources d'urbanisme FICTIVES ; le contour de chaque parcelle vient du faux cadastre (relu par IDU, comme en vrai). */
function sourcesUrba(iduPoint: string, zones?: Record<string, string | null>, journalZones?: string[]): SourcesUrbanisme {
  return {
    point: () => Promise.resolve({ lat: LAT0, lon: LON0, idu: iduPoint }),
    zonage: () => Promise.resolve(FICTIF.zonage('UC', '99101_PLU_FICTIF')),
    prescriptions: () => Promise.resolve(FICTIF.prescriptions([])),
    reglement: () => Promise.resolve(FICTIF.reglementLu(texteMarque(pagesAscainUC()), { zone: 'UC', idurba: '99101_PLU_FICTIF', du_type: 'PLU', date: '2017-07-12', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/r.pdf' })),
    servitudes: () => Promise.resolve(FICTIF.servitudes([])),
    risques: () => Promise.resolve(FICTIF.risques({ argiles: { niveau_alea: 'Faible' } })),
    ppr: () => Promise.resolve(FICTIF.ppr([])),
    monuments: () => Promise.resolve(FICTIF.monuments(false, null)),
    zonageAuPoint: (_lat, _lon, i) => { journalZones?.push(i); const z = zones && i in zones ? zones[i] : 'UC'; return z === null ? Promise.reject(new Error('GPU en panne (FICTIF)')) : Promise.resolve(FICTIF.zonage(z, '99101_PLU_FICTIF')); },
    parcelle: (i) => Promise.resolve(i && PARCELLES_FICTIVES[i] ? { surface_m2: PARCELLES_FICTIVES[i].contenance, geometrie: PARCELLES_FICTIVES[i].geometrie } : null) as ReturnType<SourcesUrbanisme['parcelle']>,
    synthetiser: (e) => { const synthese = construireSynthese(e); return Promise.resolve({ synthese, bloc: blocContraintes(synthese) }); },
  };
}
const etude = () => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
  aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
});

/** Journal des zones lues : écrit « zone:IDU » dans le journal des outils. */
const zonesLues = (journal: string[]): string[] => ({ push: (i: string) => journal.push(`zone:${i}`) }) as unknown as string[];

/** Outils du chat FICTIFS. `zones` : zone du PLU rendue par get_zonage_plu pour chaque IDU (défaut UC ; null = service en panne). */
function outils(o: { journal?: string[]; zones?: Record<string, string | null>; multi?: boolean } = {}): AppelerOutil {
  return async (nom, input): Promise<SortieOutilChat> => {
    o.journal?.push(`${nom}:${JSON.stringify(input)}`);
    switch (nom) {
      case 'get_parcelle_depuis_adresse': return { status: 'not_found', source: 'Base Adresse Nationale', message: 'Adresse introuvable (FICTIF).' };
      case 'synthese_urbanisme': return executerSyntheseUrbanisme(input, sourcesUrba(String(input.cadastral_ref), o.zones, o.journal ? zonesLues(o.journal) : undefined), new Date(T0), { multiParcelles: o.multi ?? true });
      case 'get_risks_georisques': return { status: 'ok', source: 'risk-study (FICTIF)', data: { point_origine: 'cadastre', categories: [{ nom: 'Naturels', niveau_risque: 'faible', criteres_mesures: 5, criteres_total: 6 }], faits: { seisme: { zone: 3 } } } };
      case 'get_dvf_comparables': return { status: 'ok', source: 'dvf-comparables-v1', data: { etude: etude() } };
      default: return { status: 'error', message: `outil inattendu ${nom}` };
    }
  };
}
const valider = (sel: CodeModule[], cle: string, adresse: string) => {
  const d = devisDeSelection(sel, { maintenant: T0 });
  return actionMissionDuMessage(messageValidation({ missionId: cle, selection: sel, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse }));
};
async function mission(adresse: string, o: Parameters<typeof outils>[0] & { multiParcelles?: boolean } = {}) {
  const port = new PortFacturationMemoire(5000, () => T0);
  const d = devisDeSelection(FAISA, { maintenant: T0 });
  const r = await executerMission({
    devis: d, validation: valider(FAISA, 'mp-1', adresse), port, maintenant: T0,
    executeurs: executeursReels({ appeler: outils(o), adresse, chercherCadastre: cadastreFictif(), multiParcelles: o.multiParcelles ?? true, urbaChiffres: false, m06Question: false, plafondSaisi: false }),
  });
  const donnees = (c: string) => (r.donneesLivrees?.[c as CodeModule] ?? {}) as Record<string, unknown>;
  const textes = r.emissions.flatMap((e) => e.blocs).map((b) => (b.type === 'texte' ? b.markdown : JSON.stringify(b))).join('\n');
  return { r, donnees, textes, statut: (c: string) => r.bilan!.lignes.find((l) => l.code === c)!.statut };
}

test('ÉTEINT : deux références dans le terrain → mission d’UNE parcelle comme avant (première référence), aucune trace d’unité', async () => {
  const journal: string[] = [];
  const m = await mission(DEUX, { journal, multiParcelles: false, multi: false });
  assert.equal(m.statut('M01'), 'livre', m.r.journal.join('\n'));
  assert.equal(m.donnees('M01').idu, idu(1));
  assert.equal(m.donnees('M01').unite_fonciere, undefined);
  assert.equal(m.donnees('M03').unite_fonciere, undefined);
  assert.ok(!journal.some((j) => j.startsWith('zone:')), 'aucune lecture de zone supplémentaire');
  assert.ok(!journal.some((j) => j.includes('parcelles_unite')));
  assert.doesNotMatch(m.textes, /[Uu]nité foncière de \d/);
  // Outil et dépendances : définition d'avant, pas de récapitulatif.
  const allume = (k: string) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined);
  assert.equal(outilsMissionCarte(allume)[0], OUTIL_MISSION_CARTE_DEF, 'même objet : ce que voit le modèle ne change pas');
  const deps = dependancesReelles({ userId: U, admin: () => new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 }), executer: (n: string, i: Record<string, unknown>) => outils()(n, i), auth: AUTH, ctx: {}, services: TOUS, multiParcelles: false });
  assert.equal(deps.reel!.recapParcelles, undefined);
});

test('ÉTEINT : la synthèse d’urbanisme ignore `parcelles_unite` (sortie d’avant)', async () => {
  const avec = await executerSyntheseUrbanisme({ cadastral_ref: idu(1), parcelles_unite: [idu(1), idu(2)] }, sourcesUrba(idu(1)), new Date(T0), { multiParcelles: false });
  const sans = await executerSyntheseUrbanisme({ cadastral_ref: idu(1) }, sourcesUrba(idu(1)), new Date(T0), { multiParcelles: false });
  assert.deepEqual(avec, sans);
});

test('ALLUMÉ, une seule référence ou une adresse : comportement d’une parcelle (aucune unité)', async () => {
  const m = await mission(idu(1));
  assert.equal(m.statut('M01'), 'livre');
  assert.equal(m.donnees('M01').unite_fonciere, undefined);
  assert.equal(await recapParcellesAvantDevis('12 rue FICTIVE, 64310 Ascain', cadastreFictif()), null);
  assert.equal(await recapParcellesAvantDevis(idu(1), cadastreFictif()), null);
});

test('ALLUMÉ, deux parcelles contiguës en zone UC : unité d’un seul tenant, enveloppe / programme / bilan sur l’ENSEMBLE', async () => {
  const journal: string[] = [];
  const une = await mission(idu(1));
  const m = await mission(DEUX, { journal });
  assert.deepEqual(FAISA.map((c) => `${c}:${m.statut(c)}`), FAISA.map((c) => `${c}:livre`), m.r.journal.join('\n'));
  const uf = m.donnees('M01').unite_fonciere as Record<string, unknown>;
  assert.equal(uf.verdict, 'un_seul_tenant');
  assert.equal(uf.surface_totale_m2, 2100);
  assert.equal(uf.reference, idu(1));
  assert.equal(m.donnees('M01').idu, idu(1), 'la parcelle de référence reste l’identifiant transmis');
  // Zone lue pour CHAQUE parcelle, puis synthèse demandée sur l'unité.
  assert.deepEqual(journal.filter((j) => j.startsWith('zone:')), [`zone:${idu(2)}`], 'zone lue pour l’autre parcelle (celle du point l’est déjà)');
  assert.deepEqual([...new Set(journal.map((j) => j.split(':')[0]))].filter((n) => n !== 'zone').sort(), ['get_dvf_comparables', 'get_risks_georisques', 'synthese_urbanisme'], 'aucun outil nouveau appelé par la mission');
  assert.ok(journal.some((j) => j.startsWith('synthese_urbanisme') && j.includes(`"parcelles_unite":["${idu(1)}","${idu(2)}"]`)), journal.join('\n'));
  const u3 = m.donnees('M03').unite_fonciere as Record<string, unknown>;
  assert.equal(u3.appliquee, true);
  assert.equal(m.donnees('M03').surface_terrain_m2, 2100, 'surface du terrain = somme des contenances');
  assert.equal(une.donnees('M03').surface_terrain_m2, 1200);
  assert.ok((m.donnees('M03').sdp_brute_m2 as number) > (une.donnees('M03').sdp_brute_m2 as number), 'enveloppe recalculée sur l’ensemble (pas une règle de trois)');
  assert.ok((m.donnees('M06').sdp_m2 as number) > (une.donnees('M06').sdp_m2 as number));
  assert.match(m.textes, /calculée sur \*\*l’ensemble des 2 parcelles\*\*/);
  assert.match(m.textes, /unité foncière de 2 parcelles \(référence `99101000ZY0001`\)/);
  assert.match(m.textes, /même propriétaire/);
  const bilan = m.r.emissions.flatMap((e) => e.blocs).find((b) => b.type === 'synthese_financiere') as BlocSyntheseFinanciere;
  assert.match(bilan.avertissements!.join(' '), /Unité foncière de 2 parcelles .* calcul sur l’ensemble/);
  assert.doesNotMatch(m.textes, /\bconforme\b/i);
  assert.match(m.textes, /à valider par un professionnel/);
  // Prix : le devis ne dépend pas du nombre de parcelles (aucun prix changé).
  assert.equal(m.r.bilan!.totalDebite, une.r.bilan!.totalDebite);
});

test('ALLUMÉ, unité à cheval sur DEUX zones : dit clairement, aucune règle de répartition, calcul sur la parcelle de référence seule', async () => {
  const journal: string[] = [];
  const une = await mission(idu(1));
  const m = await mission(DEUX, { journal, zones: { [idu(2)]: 'N' } });
  assert.equal(m.statut('M03'), 'livre');
  const u3 = m.donnees('M03').unite_fonciere as Record<string, unknown>;
  assert.equal(u3.appliquee, false);
  assert.match(String(u3.motif), /à cheval sur 2 zones du PLU \(UC, N\)/);
  assert.equal(m.donnees('M03').surface_terrain_m2, 1200);
  assert.equal(m.donnees('M06').sdp_m2, une.donnees('M06').sdp_m2, 'programme = celui de la parcelle de référence');
  assert.match(m.textes, /Unité foncière à cheval sur plusieurs zones du PLU/);
  assert.match(m.textes, /Traiter séparément/);
  assert.match(m.textes, /aucune règle de répartition/);
  assert.match(m.textes, /les autres parcelles ne sont pas comptées/);
});

test('ALLUMÉ, zone non lue pour une parcelle (service en panne) : unité non appliquée, jamais supposée dans la même zone', async () => {
  const m = await mission(DEUX, { zones: { [idu(2)]: null } });
  const u3 = m.donnees('M03').unite_fonciere as Record<string, unknown>;
  assert.equal(u3.appliquee, false);
  assert.match(String(u3.motif), /zone du PLU non lue pour 99101000ZY0002/);
});

test('ALLUMÉ, parcelles NON contiguës : M01 le dit, urbanisme / programme sur la parcelle de référence, deux choix proposés', async () => {
  const journal: string[] = [];
  const m = await mission(SEPAREES, { journal });
  assert.equal(m.statut('M01'), 'livre');
  const uf = m.donnees('M01').unite_fonciere as Record<string, unknown>;
  assert.equal(uf.verdict, 'non_contigues');
  assert.equal(uf.distance_min_groupes_m, 20);
  assert.ok(!journal.some((j) => j.startsWith('zone:')), 'non contiguës : aucune zone lue en plus');
  assert.equal((m.donnees('M03').unite_fonciere as Record<string, unknown>).appliquee, false);
  assert.match(m.textes, /NON contiguës/);
  assert.match(m.textes, /Traiter séparément/);
  assert.equal(m.donnees('M03').surface_terrain_m2, 1200);
});

test('ALLUMÉ, une parcelle de la liste introuvable : M01 en panne motivée (remboursé), aucune parcelle choisie à la place', async () => {
  const port = new PortFacturationMemoire(5000, () => T0);
  const adresse = `${idu(1)}, ${idu(9)}`;
  const r = await executerMission({
    devis: devisDeSelection(FAISA, { maintenant: T0 }), validation: valider(FAISA, 'mp-2', adresse), port, maintenant: T0,
    executeurs: executeursReels({ appeler: outils(), adresse, chercherCadastre: cadastreFictif(), multiParcelles: true }),
  });
  const l = r.bilan!.lignes.find((x) => x.code === 'M01')!;
  assert.equal(l.statut, 'rembourse');
  assert.match(l.raison ?? '', /parcelle n° 2 de la liste non résolue/);
  assert.equal(r.bilan!.totalDebite, 0);
});

test('décision (pure) : un seul tenant + union + une zone + un document, sinon motif', () => {
  const base = { contigue: true as boolean | null, union_faite: true };
  const z = (zone: string | null, document: string | null = 'D1', lu = true) => ({ idu: idu(1), zone, document, lu });
  assert.equal(decisionUnite(base, [z('UC'), z('UC')]).appliquer, true);
  assert.equal(decisionUnite(base, [z('UC'), z('UCa')]).cas, 'plusieurs_zones');
  assert.equal(decisionUnite(base, [z('UC'), z('UC', 'D2')]).cas, 'plusieurs_zones');
  assert.equal(decisionUnite(base, [z('UC'), z(null)]).cas, 'zone_non_lue');
  assert.equal(decisionUnite(base, [z('UC'), z('UC', 'D1', false)]).cas, 'zone_non_lue');
  assert.equal(decisionUnite(base, []).cas, 'zone_non_lue');
  assert.equal(decisionUnite({ ...base, union_faite: false }, [z('UC'), z('UC')]).cas, 'union_impossible');
  assert.equal(decisionUnite({ ...base, contigue: null }, [z('UC'), z('UC')]).cas, 'non_contigues');
  assert.equal(decisionUnite({ ...base, contigue: false }, [z('UC'), z('UC')]).cas, 'non_contigues');
});

test('synthèse d’urbanisme : contours RELUS au cadastre ; liste sans la parcelle du point, ou non contiguë → non appliquée', async () => {
  const d = async (liste: unknown) => ((await executerSyntheseUrbanisme({ cadastral_ref: idu(1), parcelles_unite: liste }, sourcesUrba(idu(1)), new Date(T0), { multiParcelles: true })).data ?? {}) as Record<string, unknown>;
  assert.equal((await d([idu(2), idu(3)])).unite_fonciere, undefined, 'la parcelle du point n’est pas dans la liste : ignorée');
  assert.equal((await d('n’importe quoi')).unite_fonciere, undefined);
  const sep = (await d([idu(1), idu(4)])).unite_fonciere as Record<string, unknown>;
  assert.equal(sep.appliquee, false);
  assert.match(String(sep.motif), /non contiguës/);
  const inconnue = (await d([idu(1), idu(8)])).unite_fonciere as Record<string, unknown>;
  assert.match(String(inconnue.motif), /contour cadastral indisponible/);
  const sansSource = { ...sourcesUrba(idu(1)), zonageAuPoint: undefined };
  const ss = ((await executerSyntheseUrbanisme({ cadastral_ref: idu(1), parcelles_unite: [idu(1), idu(2)] }, sansSource, new Date(T0), { multiParcelles: true })).data!.unite_fonciere) as Record<string, unknown>;
  assert.equal(ss.appliquee, false);
  assert.match(String(ss.motif), /zone du PLU non lue pour 99101000ZY0002/);
  const ok = await d([idu(1), idu(2), idu(3)]);
  assert.equal((ok.unite_fonciere as Record<string, unknown>).appliquee, true);
  assert.equal((ok.unite_fonciere as Record<string, unknown>).surface_m2, 2700);
  assert.equal((ok.enveloppe as Record<string, unknown>).surface_terrain_m2, 2700);
});

test('AVANT LE DEVIS : récapitulatif des parcelles puis configurateur ; prix identique à une parcelle ; la liste voyage avec la validation', async () => {
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  let n = 0;
  const deps = (multiParcelles: boolean) => ({ maintenant: () => T0, nouvelId: () => `mp-reel-${++n}`, ...dependancesReelles({ userId: U, admin: () => db, executer: (nom: string, i: Record<string, unknown>) => outils()(nom, i), auth: AUTH, ctx: {}, services: TOUS, chercherCadastre: cadastreFictif(), multiParcelles }) });
  const blocsDe = (s: { data?: Record<string, unknown> }) => { const r = validerMessageBlocs(s.data?.mimmoza_blocs); assert.deepEqual(r.erreurs, []); return r.message!.blocs; };
  const avant = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, deps(false));
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, deps(true));
  assert.equal(p.status, 'ok', p.message);
  assert.deepEqual(blocsDe(avant).map((b) => b.type), ['configurateur_mission']);
  assert.deepEqual(blocsDe(p).map((b) => b.type), ['texte', 'configurateur_mission']);
  const [recap, conf] = blocsDe(p) as unknown as [{ markdown: string }, { adresse: string; selection: string[]; missionId: string }];
  assert.match(recap.markdown, /Parcelles choisies \(2\)/);
  assert.match(recap.markdown, /2 100 m²/);
  assert.match(recap.markdown, /un seul tenant/);
  assert.match(recap.markdown, /chaque module est compté une fois/);
  assert.equal(conf.adresse, DEUX);
  assert.deepEqual((p.data!.devis as Record<string, unknown>), (avant.data!.devis as Record<string, unknown>), 'devis identique : aucun prix changé');
  assert.match(p.message!, /récapitulatif des 2 parcelles/);
  assert.equal(avant.message!.includes('récapitulatif'), false);
  // Non contiguës : le message demande de proposer les deux choix.
  const s = await executerOutilMissionCarte({ operation: 'proposer', adresse: SEPAREES }, {}, deps(true));
  assert.match(s.message!, /traiter séparément/);
  assert.match(s.message!, /à valider par un professionnel/);
  assert.match((blocsDe(s)[0] as unknown as { markdown: string }).markdown, /NON contiguës/);
  // Référence introuvable : dit avant le devis.
  const k = await executerOutilMissionCarte({ operation: 'proposer', adresse: `${idu(1)}, ${idu(9)}` }, {}, deps(true));
  assert.match((blocsDe(k)[0] as unknown as { markdown: string }).markdown, /à corriger/);
  assert.equal(db.missions.length, 0, 'rien n’est réservé au configurateur');
  // Validation : mission réelle de bout en bout sur l'unité.
  const d = devisDeSelection(conf.selection, { maintenant: T0 });
  const v = actionMissionDuMessage(messageValidation({ missionId: conf.missionId, selection: conf.selection as CodeModule[], totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: conf.adresse }));
  const fin = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, deps(true));
  assert.equal(fin.status, 'ok', fin.message);
  assert.match(JSON.stringify(fin.data), /Identification foncière — 2 parcelles/);
});

test('outil allumé : seule la description du champ « adresse » change (plusieurs références admises)', () => {
  const lire = (k: string) => (k === 'COPILOT_MISSION_CARTE' || k === 'COPILOT_MISSION_MULTI_PARCELLES' ? 'actif' : undefined);
  const [def] = outilsMissionCarte(lire);
  assert.equal(def.input_schema.properties.adresse.description, DESCRIPTION_ADRESSE_MULTI);
  assert.deepEqual({ ...def, input_schema: { ...def.input_schema, properties: { ...def.input_schema.properties, adresse: OUTIL_MISSION_CARTE_DEF.input_schema.properties.adresse } } }, OUTIL_MISSION_CARTE_DEF);
  assert.deepEqual(outilsMissionCarte((k) => (k === 'COPILOT_MISSION_MULTI_PARCELLES' ? 'actif' : undefined)), [], 'mission à la carte éteinte : aucun outil');
});

test('contours RÉELS du cadastre (Ascain AP0350 et AI0002, enregistrés) : non contiguës, distance mesurée, aucune union', async () => {
  const reel = JSON.parse(readFileSync(new URL('../../_shared/mission-carte/__fixtures__/cadastre-reel.json', import.meta.url), 'utf8')) as Record<string, { features?: { geometry: unknown; properties: Record<string, unknown> }[] }>;
  const feats = Object.values(reel).flatMap((v) => (v && typeof v === 'object' && Array.isArray(v.features) ? v.features : []));
  const par = (id: string) => feats.find((f) => f.properties.idu === id)!;
  const ids = ['64065000AP0350', '64065000AI0002'];
  const u = calculerUniteFonciere(ids.map((id) => ({ idu: id, contenance_m2: Number(par(id).properties.contenance), geometrie: par(id).geometry as never })));
  assert.equal(u.contigue, false);
  assert.equal(u.union_faite, false);
  assert.ok((u.distance_min_groupes_m ?? 0) > 50, `distance mesurée ${u.distance_min_groupes_m} m`);
  assert.equal(u.surface_totale_m2, Number(par(ids[0]).properties.contenance) + Number(par(ids[1]).properties.contenance));
  const r = await resoudreUniteFonciere('une adresse sans référence', cadastreFictif());
  assert.equal(r, null);
});
