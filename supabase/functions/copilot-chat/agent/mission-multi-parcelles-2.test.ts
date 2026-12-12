// supabase/functions/copilot-chat/agent/mission-multi-parcelles-2.test.ts
// MULTI-PARCELLES-2 — suite de la mission sur plusieurs parcelles (interrupteur COPILOT_MISSION_MULTI_PARCELLES) :
// zonage lu AVANT le devis, risques (M04) lus sur chaque parcelle, références mêlées, récapitulatif en simulation,
// bâti / prescriptions / servitudes par parcelle. Sans réseau ni base ni modèle : cadastre FICTIF (commune 99101,
// __fixtures__/unite-fonciere-fictive.ts ; une section « ZX » fictive ajoutée ici), synthèse d'urbanisme par le VRAI
// moteur sur les jeux fictifs URBA, fiches de risques FICTIVES, port en mémoire / fausse base.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-multi-parcelles-2.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs } from '../../_shared/conversation/blocs.ts';
import { devisDeSelection, messageValidation } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission } from '../../_shared/mission-carte/execution.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import { GEO_COMMUNES, type Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import { LAT0, LON0, PARCELLES_FICTIVES, cadastreFictif, idu } from '../../_shared/mission-carte/__fixtures__/unite-fonciere-fictive.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, pagesAscainUC, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { actionMissionDuMessage, executerOutilMissionCarte, recapParcellesSimulation } from './mission-carte.ts';
import { dependancesReelles, executeursReels, recapParcellesAvantDevis, resoudreUniteFonciere, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import type { BatiParcelle } from './mission-carte-saisie.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';

const T0 = Date.UTC(2026, 11, 12, 9, 0, 0);
const U = '00000000-0000-4000-8000-00000000dddd';
const TOUS = { urbanisme: true, risques: true, dvf: true };
const FAISA: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'];
const AUTH = { userId: U, authHeader: 'Bearer FICTIF' };
const DEUX = `${idu(1)}, ${idu(2)}`;
const TROIS = `${idu(1)}, ${idu(2)} et ${idu(3)}`;
const SEPAREES = `${idu(1)}, ${idu(2)} et ${idu(4)}`;

interface Opts {
  journal?: string[];
  /** Zone du PLU par IDU (défaut UC) ; null = service en panne. */
  zones?: Record<string, string | null>;
  multi?: boolean;
  /** Fiche de risques FICTIVE par IDU (défaut : « Naturels faible ») ; null = Géorisques en panne pour cette parcelle. */
  risques?: Record<string, SortieOutilChat | null>;
  /** Prescriptions / servitudes FICTIVES des AUTRES parcelles (par IDU) ; absent : sources « par point » non branchées. */
  contraintes?: Record<string, { prescriptions?: string[]; servitudes?: Array<Record<string, unknown>> }>;
  /** synthese_urbanisme éteint sur le serveur. */
  urbanismeEteint?: boolean;
}
const ficheRisques = (cats: [string, string][], faits: Record<string, unknown> = { seisme: { zone: 3 } }): SortieOutilChat => ({ status: 'ok', source: 'risk-study (FICTIF)', data: { point_origine: 'cadastre', categories: cats.map(([nom, niveau_risque]) => ({ nom, niveau_risque, criteres_mesures: 5, criteres_total: 6 })), faits } });

/** Sources d'urbanisme FICTIVES ; chaque lecture est notée dans le journal (« src:… »). */
function sourcesUrba(iduPoint: string, o: Opts): SourcesUrbanisme {
  const note = (x: string) => o.journal?.push(`src:${x}`);
  return {
    point: () => { note('point'); return Promise.resolve({ lat: LAT0, lon: LON0, idu: iduPoint }); },
    zonage: () => Promise.resolve(FICTIF.zonage('UC', '99101_PLU_FICTIF')),
    prescriptions: () => Promise.resolve(FICTIF.prescriptions(['Espace boisé classé (FICTIF)'])),
    reglement: () => { note('reglement'); return Promise.resolve(FICTIF.reglementLu(texteMarque(pagesAscainUC()), { zone: 'UC', idurba: '99101_PLU_FICTIF', du_type: 'PLU', date: '2017-07-12', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/r.pdf' })); },
    servitudes: () => Promise.resolve(FICTIF.servitudes([])),
    risques: () => Promise.resolve(FICTIF.risques({ argiles: { niveau_alea: 'Faible' } })),
    ppr: () => Promise.resolve(FICTIF.ppr([])),
    monuments: () => Promise.resolve(FICTIF.monuments(false, null)),
    zonageAuPoint: (_lat, _lon, i) => { note(`zone:${i}`); const z = o.zones && i in o.zones ? o.zones[i] : 'UC'; return z === null ? Promise.reject(new Error('GPU en panne (FICTIF)')) : Promise.resolve(FICTIF.zonage(z, '99101_PLU_FICTIF')); },
    ...(o.contraintes ? {
      prescriptionsAuPoint: (_lat: number, _lon: number, i: string) => { note(`prescriptions:${i}`); return Promise.resolve(FICTIF.prescriptions(o.contraintes![i]?.prescriptions ?? [])); },
      servitudesAuPoint: (_lat: number, _lon: number, i: string) => { note(`servitudes:${i}`); return i in o.contraintes! ? Promise.resolve(FICTIF.servitudes(o.contraintes![i].servitudes ?? [])) : Promise.reject(new Error('SUP en panne (FICTIF)')); },
    } : {}),
    parcelle: (i) => { note(`contour:${i}`); return Promise.resolve(i && PARCELLES_FICTIVES[i] ? { surface_m2: PARCELLES_FICTIVES[i].contenance, geometrie: PARCELLES_FICTIVES[i].geometrie } : null) as ReturnType<SourcesUrbanisme['parcelle']>; },
    synthetiser: (e) => { note('synthese'); const synthese = construireSynthese(e); return Promise.resolve({ synthese, bloc: blocContraintes(synthese) }); },
  };
}
const etude = () => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
  aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
});

/** Outils du chat FICTIFS (les quatre de la liste blanche des missions, aucun autre). */
function outils(o: Opts = {}): AppelerOutil {
  return async (nom, input): Promise<SortieOutilChat> => {
    o.journal?.push(`${nom}:${JSON.stringify(input)}`);
    switch (nom) {
      case 'get_parcelle_depuis_adresse': return { status: 'not_found', source: 'Base Adresse Nationale', message: 'Adresse introuvable (FICTIF).' };
      case 'synthese_urbanisme':
        if (o.urbanismeEteint) return { status: 'error', message: 'Outil inconnu : synthese_urbanisme (FICTIF)' };
        return executerSyntheseUrbanisme(input, sourcesUrba(String(input.cadastral_ref), o), new Date(T0), { multiParcelles: o.multi ?? true });
      case 'get_risks_georisques': {
        const i = String(input.cadastral_ref);
        if (o.risques && i in o.risques) return o.risques[i] ?? { status: 'error', message: 'Géorisques en panne (FICTIF)' };
        return ficheRisques([['Naturels', 'faible']]);
      }
      case 'get_dvf_comparables': return { status: 'ok', source: 'dvf-comparables-v1', data: { etude: etude() } };
      default: return { status: 'error', message: `outil inattendu ${nom}` };
    }
  };
}
const valider = (sel: CodeModule[], cle: string, adresse: string) => {
  const d = devisDeSelection(sel, { maintenant: T0 });
  return actionMissionDuMessage(messageValidation({ missionId: cle, selection: sel, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse }));
};
async function mission(adresse: string, o: Opts & { multiParcelles?: boolean; lireBati?: (idu: string) => Promise<BatiParcelle | null>; chercher?: Chercher } = {}) {
  const port = new PortFacturationMemoire(5000, () => T0);
  const d = devisDeSelection(FAISA, { maintenant: T0 });
  const r = await executerMission({
    devis: d, validation: valider(FAISA, 'mp2-1', adresse), port, maintenant: T0,
    executeurs: executeursReels({ appeler: outils(o), adresse, chercherCadastre: o.chercher ?? cadastreFictif(), multiParcelles: o.multiParcelles ?? true, urbaChiffres: false, m06Question: false, plafondSaisi: false, ...(o.lireBati ? { lireBati: o.lireBati } : {}) }),
  });
  const donnees = (c: string) => (r.donneesLivrees?.[c as CodeModule] ?? {}) as Record<string, unknown>;
  const textes = r.emissions.flatMap((e) => e.blocs).map((b) => (b.type === 'texte' ? b.markdown : JSON.stringify(b))).join('\n');
  return { r, donnees, textes, statut: (c: string) => r.bilan!.lignes.find((l) => l.code === c)!.statut, raison: (c: string) => r.bilan!.lignes.find((l) => l.code === c)!.raison ?? '' };
}
const blocsDe = (s: { data?: Record<string, unknown> }) => { const r = validerMessageBlocs(s.data?.mimmoza_blocs); assert.deepEqual(r.erreurs, []); return r.message!.blocs; };
const md = (s: { data?: Record<string, unknown> }) => (blocsDe(s)[0] as unknown as { markdown: string }).markdown;
let n = 0;
const depsReelles = (o: Opts & { multiParcelles?: boolean } = {}, db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 })) => ({
  db, deps: { maintenant: () => T0, nouvelId: () => `mp2-reel-${++n}`, ...dependancesReelles({ userId: U, admin: () => db, executer: (nom: string, i: Record<string, unknown>) => outils(o)(nom, i), auth: AUTH, ctx: {}, services: TOUS, chercherCadastre: cadastreFictif(), multiParcelles: o.multiParcelles ?? true }) },
});

// ── ÉTEINT ───────────────────────────────────────────────────────────────────

test('ÉTEINT : `lecture: zones_parcelles` ignoré par la synthèse ; M04 lit UNE parcelle ; simulation sans récapitulatif', async () => {
  const sans = await executerSyntheseUrbanisme({ cadastral_ref: idu(1) }, sourcesUrba(idu(1), {}), new Date(T0), { multiParcelles: false });
  const avec = await executerSyntheseUrbanisme({ cadastral_ref: idu(1), parcelles_unite: [idu(1), idu(2)], lecture: 'zones_parcelles' }, sourcesUrba(idu(1), { contraintes: {} }), new Date(T0), { multiParcelles: false });
  assert.deepEqual(avec, sans, 'sortie d’avant, synthèse complète');
  const journal: string[] = [];
  const m = await mission(DEUX, { journal, multiParcelles: false, multi: false });
  assert.equal(m.statut('M04'), 'livre', m.r.journal.join('\n'));
  assert.equal(journal.filter((j) => j.startsWith('get_risks_georisques')).length, 1, 'une seule lecture Géorisques');
  assert.match(m.textes, /Mesure au point cadastral de la parcelle `99101000ZY0001`/);
  assert.doesNotMatch(m.textes, /Risques \(Géorisques\) — \d+ parcelles/);
  assert.equal(m.donnees('M04').parcelles_lues, undefined);
  // Simulation (sans `reel`) : interrupteur éteint → exactement la sortie sans l'option.
  const ctx = { maintenant: () => T0, nouvelId: () => 'mp2-sim-eteint' };
  const defaut = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, ctx);
  const eteint = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, { ...ctx, multiParcelles: false });
  assert.deepEqual(eteint, defaut);
  assert.deepEqual(blocsDe(defaut).map((b) => b.type), ['configurateur_mission']);
  // Mode réel éteint : pas de récapitulatif, donc aucune lecture de zone avant le devis.
  const j2: string[] = [];
  const { deps } = depsReelles({ journal: j2, multiParcelles: false });
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, deps);
  assert.deepEqual(blocsDe(p).map((b) => b.type), ['configurateur_mission']);
  assert.deepEqual(j2, [], 'aucun outil appelé au configurateur');
  assert.equal(p.data!.unite_fonciere, undefined);
});

// ── 1. Zonage avant le devis ─────────────────────────────────────────────────

test('AVANT LE DEVIS, même zone : la zone de chaque parcelle est dans le récapitulatif ; lecture légère (aucun règlement lu, aucune synthèse) ; devis inchangé', async () => {
  const journal: string[] = [];
  const { deps, db } = depsReelles({ journal });
  const avant = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, depsReelles({ multiParcelles: false }).deps);
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, deps);
  assert.equal(p.status, 'ok', p.message);
  assert.deepEqual(blocsDe(p).map((b) => b.type), ['texte', 'configurateur_mission']);
  assert.match(md(p), /Zonage du PLU — lu avant le devis\*\* \(Géoportail de l’urbanisme, consulté le 12\/12\/2026\)/);
  assert.match(md(p), /\| `99101000ZY0001` \(référence\) \| UC \| 99101_PLU_FICTIF \|/);
  assert.match(md(p), /\| `99101000ZY0002` \| UC \| 99101_PLU_FICTIF \|/);
  assert.match(md(p), /Les 2 parcelles sont dans la même zone \(\*\*UC\*\*\)/);
  assert.doesNotMatch(md(p), /À choisir AVANT de valider/);
  assert.doesNotMatch(md(p), /\bconforme\b/i);
  // Un seul outil, déjà admis en mission ; lecture légère : contours + zones, ni règlement, ni synthèse, ni point.
  assert.deepEqual(journal.filter((j) => !j.startsWith('src:')).map((j) => j.split(':')[0]), ['synthese_urbanisme']);
  assert.ok(journal[0].includes('"lecture":"zones_parcelles"'), journal[0]);
  assert.deepEqual(journal.filter((j) => j.startsWith('src:')).sort(), [`src:contour:${idu(1)}`, `src:contour:${idu(2)}`, `src:zone:${idu(1)}`, `src:zone:${idu(2)}`]);
  assert.deepEqual(p.data!.devis, avant.data!.devis, 'devis identique : aucun prix changé');
  const uf = p.data!.unite_fonciere as { zonage: { cas: string; groupes: { zone: string; parcelles: string[] }[] }; reference: string };
  assert.equal(uf.zonage.cas, 'une_zone');
  assert.equal(uf.reference, idu(1));
  assert.match(p.message!, /Zonage lu avant le devis : toutes les parcelles sont en zone UC/);
  assert.equal(db.missions.length, 0, 'rien n’est réservé au configurateur');
});

test('AVANT LE DEVIS, à cheval sur DEUX zones : dit avant de payer, parcelles de chaque zone, les deux choix ; rien de réservé ; puis « continuer » → calcul sur la référence', async () => {
  const o: Opts = { zones: { [idu(2)]: 'N' } };
  const { deps, db } = depsReelles(o);
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: TROIS }, {}, deps);
  assert.match(md(p), /Unité à cheval sur 2 zones du PLU\*\* : UC — `99101000ZY0001`, `99101000ZY0003` ; N — `99101000ZY0002`/);
  assert.match(md(p), /À choisir AVANT de valider \(rien n’est débité avant votre validation\)/);
  assert.match(md(p), /Traiter séparément\*\* : une mission par zone — zone UC : 99101000ZY0001, 99101000ZY0003 ; zone N : 99101000ZY0002/);
  assert.match(md(p), /Continuer sur la parcelle de référence\*\* `99101000ZY0001` \(zone UC\)/);
  assert.match(md(p), /à valider par un professionnel/);
  assert.match(md(p), /aucune règle de répartition/);
  assert.doesNotMatch(md(p), /calculés sur l’ensemble si toutes les parcelles/, 'la promesse conditionnelle d’avant n’est plus affichée');
  assert.match(p.message!, /À CHEVAL SUR 2 ZONES/);
  assert.match(p.message!, /ne valide rien à sa place/);
  assert.equal((p.data!.unite_fonciere as { zonage: { cas: string } }).zonage.cas, 'plusieurs_zones');
  assert.equal(db.missions.length, 0, 'rien n’est réservé ni débité avant le choix');
  // Choix 2 (« continuer ») : le client valide ce devis → M03 confirme, calcul sur la parcelle de référence seule.
  const m = await mission(TROIS, o);
  assert.equal((m.donnees('M03').unite_fonciere as Record<string, unknown>).appliquee, false);
  assert.match(m.textes, /Unité foncière à cheval sur plusieurs zones du PLU/);
  assert.equal(m.donnees('M03').surface_terrain_m2, 1200);
});

test('AVANT LE DEVIS : zone non lue pour une parcelle, zonage indisponible, parcelles non contiguës — dit tel quel, jamais supposé', async () => {
  const partiel = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, depsReelles({ zones: { [idu(2)]: null } }).deps);
  assert.match(md(partiel), /\| `99101000ZY0002` \| non lue \| — \|/);
  assert.match(md(partiel), /Zone \*\*non lue\*\* pour `99101000ZY0002` : elle n’est jamais supposée identique/);
  assert.match(partiel.message!, /NON LU pour 99101000ZY0002/);
  const eteint = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, depsReelles({ urbanismeEteint: true }).deps);
  assert.match(md(eteint), /Zonage du PLU — NON lu avant le devis/);
  assert.match(md(eteint), /Synthèse d’urbanisme indisponible sur ce serveur : la zone de chaque parcelle sera lue par le module Urbanisme, APRÈS la validation/);
  assert.match(eteint.message!, /n’a PAS pu être lu avant le devis/);
  assert.match(eteint.message!, /zonage sera vérifié parcelle par parcelle par le module Urbanisme/);
  // Outil allumé mais interrupteur éteint côté outil (réponse d'une autre forme) : « non lu », pas d'erreur.
  const autre = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, depsReelles({ multi: false }).deps);
  assert.match(md(autre), /Lecture du zonage par parcelle non disponible sur ce serveur/);
  // Non contiguës : les zones sont lues quand même, les deux choix d'avant restent.
  const sep = await executerOutilMissionCarte({ operation: 'proposer', adresse: SEPAREES }, {}, depsReelles().deps);
  assert.match(md(sep), /NON contiguës/);
  assert.match(md(sep), /\| `99101000ZY0004` \| UC \|/);
  assert.match(md(sep), /même zone \(\*\*UC\*\*\), mais elles ne forment pas un seul tenant exploitable/);
  assert.match(md(sep), /Deux façons de continuer/);
  assert.match(sep.message!, /traiter séparément/);
  // Liste illisible : rien n'est lu au zonage.
  const j: string[] = [];
  const ko = await executerOutilMissionCarte({ operation: 'proposer', adresse: `${idu(1)}, ${idu(9)}` }, {}, depsReelles({ journal: j }).deps);
  assert.match(md(ko), /à corriger/);
  assert.deepEqual(j, []);
});

test('lecture légère des zones (outil) : liste refusée → erreur sans lecture ; contour absent → « non lue »', async () => {
  const j: string[] = [];
  const ko = await executerSyntheseUrbanisme({ parcelles_unite: [idu(1)], lecture: 'zones_parcelles' }, sourcesUrba(idu(1), { journal: j }), new Date(T0), { multiParcelles: true });
  assert.equal(ko.status, 'error');
  assert.deepEqual(j, []);
  const r = await executerSyntheseUrbanisme({ parcelles_unite: [idu(1), idu(8)], lecture: 'zones_parcelles' }, sourcesUrba(idu(1), {}), new Date(T0), { multiParcelles: true });
  assert.equal(r.status, 'ok');
  assert.deepEqual((r.data!.zones as { idu: string; zone: string | null; lu: boolean }[]).map((z) => `${z.idu}:${z.zone}:${z.lu}`), [`${idu(1)}:UC:true`, `${idu(8)}:null:false`]);
  assert.equal(r.data!.motif_non_lu, 'contour cadastral indisponible');
  assert.equal(r.data!.enveloppe, undefined, 'aucune synthèse, aucune enveloppe');
});

// ── 2. Risques sur chaque parcelle ───────────────────────────────────────────

test('M04 : une lecture Géorisques par parcelle, union ; un risque présent sur UNE parcelle est dit avec la parcelle ; prix du module inchangé', async () => {
  const journal: string[] = [];
  const une = await mission(idu(1));
  const m = await mission(TROIS, { journal, risques: { [idu(2)]: ficheRisques([['Naturels', 'faible'], ['Technologiques', 'moyen']], { seisme: { zone: 3 }, inondation: { alea: 'fort (FICTIF)' } }) } });
  assert.equal(m.statut('M04'), 'livre', m.r.journal.join('\n'));
  const lus = journal.filter((j) => j.startsWith('get_risks_georisques')).map((j) => JSON.parse(j.slice('get_risks_georisques:'.length)) as Record<string, unknown>);
  assert.deepEqual(lus.map((x) => x.cadastral_ref).sort(), [idu(1), idu(2), idu(3)]);
  assert.ok(lus.every((x) => typeof x.lat === 'number' && typeof x.lng === 'number' && x.code_insee === '99101'), 'chaque lecture au centre de SA parcelle');
  assert.equal(new Set(lus.map((x) => `${x.lat},${x.lng}`)).size, 3);
  assert.match(m.textes, /### Risques \(Géorisques\) — 3 parcelles/);
  assert.match(m.textes, /\| Naturels \| faible \| 5 \/ 6 \| les 3 parcelles \|/);
  assert.match(m.textes, /\| Technologiques \| moyen \| 5 \/ 6 \| \*\*`99101000ZY0002` seulement\*\* \|/);
  assert.match(m.textes, /- inondation : alea = fort \(FICTIF\) — \*\*`99101000ZY0002` seulement\*\*/);
  assert.match(m.textes, /- seisme : zone = 3 — les 3 parcelles/);
  assert.match(m.textes, /un risque relevé sur une seule parcelle concerne tout projet qui s’étend sur elle/);
  assert.deepEqual(m.donnees('M04').parcelles_lues, [idu(1), idu(2), idu(3)]);
  assert.deepEqual([...new Set(journal.filter((j) => !j.startsWith('src:')).map((j) => j.split(':')[0]))].sort(), ['get_dvf_comparables', 'get_risks_georisques', 'synthese_urbanisme'], 'aucun outil nouveau');
  // Prix : la ligne M04 et le total sont ceux d'une mission d'une parcelle.
  const prix = (x: typeof m) => x.r.bilan!.lignes.find((l) => l.code === 'M04')!;
  assert.deepEqual({ ...prix(m), raison: undefined }, { ...prix(une), raison: undefined });
  assert.equal(m.r.bilan!.totalDebite, une.r.bilan!.totalDebite);
  assert.doesNotMatch(m.textes, /\bconforme\b/i);
});

test('M04 : parcelles NON contiguës lues aussi ; une AUTRE parcelle en panne → livré avec « NON lus » ; la référence en panne → remboursé', async () => {
  const sep = await mission(SEPAREES);
  assert.deepEqual(sep.donnees('M04').parcelles_lues, [idu(1), idu(2), idu(4)]);
  const m = await mission(DEUX, { risques: { [idu(2)]: null } });
  assert.equal(m.statut('M04'), 'livre');
  assert.match(m.textes, /\*\*Risques NON lus\*\* : `99101000ZY0002` \(Géorisques en panne \(FICTIF\)\)/);
  assert.match(m.textes, /ni « sûre » ni « risquée »/);
  assert.deepEqual(m.donnees('M04').parcelles_non_lues, [idu(2)]);
  const k = await mission(DEUX, { risques: { [idu(1)]: null } });
  assert.equal(k.statut('M04'), 'rembourse');
  assert.match(k.raison('M04'), /Géorisques en panne/);
});

// ── 3. Références mêlées ─────────────────────────────────────────────────────

/** Cadastre FICTIF étendu : une parcelle « ZX 0002 » fictive (contour de ZY0002) et la commune fictive « Villefictive ». */
function cadastreMele(): Chercher {
  const base = cadastreFictif();
  return (url) => {
    const u = new URL(url);
    if (url.startsWith(GEO_COMMUNES)) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([{ code: '99101', nom: 'Villefictive', codesPostaux: ['99100'], codeDepartement: '99' }]) });
    if (u.searchParams.get('section') === 'ZX' && Number(u.searchParams.get('numero')) === 2) {
      const p = PARCELLES_FICTIVES[idu(2)];
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: p.geometrie, properties: { idu: '99101000ZX0002', contenance: p.contenance, nom_com: 'Villefictive (FICTIF)', section: 'ZX', numero: '0002', com_abs: '000', code_insee: '99101' } }] }) });
    }
    return base(url);
  };
}

test('références mêlées (« ZY 1 et ZX 2 à Villefictive ») : lues comme une liste, unité d’un seul tenant', async () => {
  const r = await resoudreUniteFonciere('ZY 1 et ZX 2 à Villefictive', cadastreMele());
  assert.ok(r && r.ok, JSON.stringify(r));
  assert.deepEqual(r.parcelles.map((p) => p.idu), [idu(1), '99101000ZX0002']);
  assert.equal(r.unite.contigue, true);
  assert.equal(r.unite.surface_totale_m2, 2100);
  const recap = await recapParcellesAvantDevis('parcelles ZY 1, 3 et ZX 2 à Villefictive', cadastreMele());
  assert.match((recap!.bloc as { markdown: string }).markdown, /Parcelles choisies \(3\)/);
  // Une référence de la liste introuvable : dit, rien n'est choisi à la place.
  const ko = await resoudreUniteFonciere('ZY 1 et ZX 7 à Villefictive', cadastreMele());
  assert.ok(ko && !ko.ok);
  assert.match((ko as { message: string }).message, /parcelle n° 2 de la liste non résolue/);
});

// ── 4. Simulation ────────────────────────────────────────────────────────────

test('SIMULATION : récapitulatif avant le devis — local (références lues, rien de vérifié) ou injecté (cadastre et zonage fictifs)', async () => {
  const ctx = { maintenant: () => T0, nouvelId: () => 'mp2-sim' };
  const sans = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, ctx);
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, { ...ctx, multiParcelles: true });
  assert.deepEqual(blocsDe(p).map((b) => b.type), ['texte', 'configurateur_mission']);
  assert.match(md(p), /Parcelles désignées \(2\) — SIMULATION/);
  assert.match(md(p), /`99101000ZY0001`/);
  assert.match(md(p), /ne sont PAS vérifiées/);
  assert.doesNotMatch(md(p), /un seul tenant d’après|m² \(somme/, 'aucune contenance ni contiguïté affirmée');
  assert.match(p.message!, /SIMULATION : ni le cadastre ni le zonage ne sont lus/);
  assert.deepEqual(p.data!.devis, sans.data!.devis, 'devis fictif identique');
  assert.equal(p.data!.simulation, true);
  // Une seule référence ou une adresse : configurateur d'avant.
  const une = await executerOutilMissionCarte({ operation: 'proposer', adresse: idu(1) }, {}, { ...ctx, multiParcelles: true });
  assert.deepEqual(blocsDe(une).map((b) => b.type), ['configurateur_mission']);
  assert.equal(recapParcellesSimulation('12 rue FICTIVE, 64310 Ascain'), null);
  assert.match((recapParcellesSimulation('AI 2 et AK 14 à Ascain')!.bloc as { markdown: string }).markdown, /`section AI n° 2 à ascain`/);
  // Récapitulatif injecté (démonstration) : le même qu'en mission réelle, zonage compris.
  const inj = await executerOutilMissionCarte({ operation: 'proposer', adresse: DEUX }, {}, { ...ctx, recapParcelles: (t: string) => recapParcellesAvantDevis(t, cadastreFictif(), outils({ zones: { [idu(2)]: 'N' } })) });
  assert.match(md(inj), /Parcelles choisies \(2\)/);
  assert.match(md(inj), /Unité à cheval sur 2 zones du PLU/);
  assert.equal((inj.data!.unite_fonciere as { zonage: { cas: string } }).zonage.cas, 'plusieurs_zones');
  assert.deepEqual(inj.data!.devis, sans.data!.devis);
});

// ── 5. Bâti, prescriptions et servitudes sur chaque parcelle ─────────────────

test('terrain bâti : une AUTRE parcelle bâtie suffit — drapeau pour l’unité, parcelle nommée, emprise sommée avec sa source', async () => {
  const lireBati = (i: string): Promise<BatiParcelle | null> => Promise.resolve(
    i === idu(1) ? { surfaceParcelleM2: 1200, empriseBatieM2: 0, tauxOccupation: 0, source: 'cadastre (FICTIF)' }
      : i === idu(2) ? { surfaceParcelleM2: 900, empriseBatieM2: 240, tauxOccupation: 0.27, source: 'cadastre (FICTIF)' } : null);
  const m = await mission(TROIS, { lireBati });
  const d = m.donnees('M01');
  assert.equal(d.terrain_bati, true);
  assert.deepEqual(d.parcelles_baties, [idu(2)]);
  assert.deepEqual(d.bati_non_verifie, [idu(3)]);
  assert.equal((d.bati as BatiParcelle).empriseBatieM2, 240);
  assert.match((d.bati as BatiParcelle).source, /somme des emprises lues sur les 2 parcelles vérifiées de l’unité ; parcelle\(s\) bâtie\(s\) : 99101000ZY0002/);
  assert.match(m.textes, /- Bâti existant `99101000ZY0001` : aucun bâtiment cadastré sur la parcelle/);
  assert.match(m.textes, /- Bâti existant `99101000ZY0002` : emprise bâtie 240 m² \(27 % de la parcelle\) — \*\*terrain déjà construit\*\*/);
  assert.match(m.textes, /- Bâti existant `99101000ZY0003` : non vérifié/);
  assert.match(m.textes, /\*\*Terrain déjà construit\*\* : `99101000ZY0002` — le drapeau « terrain bâti » vaut pour toute l’unité/);
  assert.equal(m.donnees('M06').terrain_bati, true, 'le programme est un plafond théorique');
  assert.match(m.textes, /Programme et faisabilité — terrain bâti — plafond théorique/);
  // Aucune parcelle bâtie : drapeau faux, comme pour une parcelle.
  const nu = await mission(DEUX, { lireBati: () => Promise.resolve({ surfaceParcelleM2: 1000, empriseBatieM2: 0, tauxOccupation: 0, source: 'cadastre (FICTIF)' }) });
  assert.equal(nu.donnees('M01').terrain_bati, false);
  assert.equal(nu.donnees('M01').parcelles_baties, undefined);
});

test('prescriptions et servitudes : lues au centre de chaque parcelle ; une ligne hors parcelle de référence est signalée (non reprise dans l’enveloppe)', async () => {
  const journal: string[] = [];
  const m = await mission(TROIS, { journal, contraintes: { [idu(2)]: { prescriptions: ['Espace boisé classé (FICTIF)', 'Emplacement réservé n° 4 (FICTIF)'], servitudes: [{ categorie: 'AC1', nom: 'Église (FICTIF) — abords' }] } } });
  assert.equal(m.statut('M03'), 'livre', m.r.journal.join('\n'));
  assert.deepEqual(journal.filter((j) => /^src:(prescriptions|servitudes):/.test(j)).sort(), [`src:prescriptions:${idu(2)}`, `src:prescriptions:${idu(3)}`, `src:servitudes:${idu(2)}`, `src:servitudes:${idu(3)}`], 'la parcelle de référence n’est pas relue');
  assert.match(m.textes, /### Prescriptions et servitudes — lues sur chacune des 3 parcelles/);
  assert.match(m.textes, /\| Prescription \(PLU\) \| Espace boisé classé \(FICTIF\) \| \*\*`99101000ZY0001`, `99101000ZY0002` seulement\*\* \|/);
  assert.match(m.textes, /\| Prescription \(PLU\) \| Emplacement réservé n° 4 \(FICTIF\) \| \*\*`99101000ZY0002` seulement\*\* \|/);
  assert.match(m.textes, /\| Servitude \(SUP\) \| AC1 — Église \(FICTIF\) — abords \| \*\*`99101000ZY0002` seulement\*\* \|/);
  assert.match(m.textes, /2 lignes relevées hors de la parcelle de référence/);
  assert.match(m.textes, /\*\*Non lu\*\* : `99101000ZY0003` \(servitudes\) — ni présent ni absent/);
  assert.match(m.textes, /Prescriptions et servitudes : relevées sur chaque parcelle \(tableau ci-dessous\)/);
  assert.equal((m.donnees('M03').unite_fonciere as Record<string, unknown>).appliquee, true, 'l’unité reste calculée sur l’ensemble');
  // Sources « par point » non branchées : texte de MULTI-PARCELLES-1, rien de lu en plus.
  const sans = await mission(TROIS);
  assert.match(sans.textes, /Restent lus sur la seule parcelle de référence `99101000ZY0001` : prescriptions, servitudes/);
  assert.doesNotMatch(sans.textes, /Prescriptions et servitudes — lues sur chacune/);
});
