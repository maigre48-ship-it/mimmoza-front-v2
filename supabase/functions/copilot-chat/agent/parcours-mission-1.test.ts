// supabase/functions/copilot-chat/agent/parcours-mission-1.test.ts
// PARCOURS-MISSION-1 (09/12/2026) — la mission à la carte va plus loin sans inventer :
//   PC-A : M01 par référence cadastrale (API Carto, réponses SIMULÉES) ;
//   PC-B : M13 — repli « moyenne départementale ECLN » (fichier SDES réel, 2026-T3) et prix HT saisi au configurateur ;
//   PC-C : M06 — hauteur / niveaux demandés quand le PLU ne les donne pas, reprise marquée « saisi par l’utilisateur ».
// Données d'outils FICTIVES (mêmes fixtures que banque-declenchement-1-phase2) ; aucun réseau, aucun modèle, aucune base.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/parcours-mission-1.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { validerMessageBlocs } from '../../_shared/conversation/blocs.ts';
import { actionValidation, devisDeSelection, basculerModule, lireValidation, messageValidation, selectionDuPack } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, SaisieRequise, executerMission, reprendreMission, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { blocsDuRapport } from '../../_shared/mission-carte/recapitulatif.ts';
import { API_CARTO_CADASTRE, type Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import { construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { DONNEES_ECLN } from '../../_shared/marche/ecln.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { executeursReels, prealablesReels, repliEclnActif, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import {
  CHAMP_HAUTEUR_SAISIE, CHAMP_PRIX_SAISI, PALIERS_NEUF, consigneRepriseMission, lireHauteurSaisie, prealableM06, prealableM13, repriseDuTour, reponseDeLaCarte,
  valeurDuChamp, type HauteurSaisie,
} from './mission-carte-saisie.ts';
import { encoderAction } from '../../_shared/conversation/blocs.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { LigneDevis } from '../../_shared/billing/mission.ts';

const T0 = Date.UTC(2026, 11, 9, 18, 0, 0);
const ADRESSE = '1 rue FICTIVE, 64310 Ascain';
const IDU = '64065000AB0001';
const REEL = JSON.parse(readFileSync(new URL('../../_shared/mission-carte/__fixtures__/cadastre-reel.json', import.meta.url), 'utf8')) as Record<string, unknown>;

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

/**
 * Outils FICTIFS. `neuf` : l'étude DVF contient des ventes neuves ; `sansHauteur` : la synthèse d'urbanisme n'a lu ni
 * hauteur ni niveaux (comme Lyon 3e, PLU-H, essai du 09/12) — enveloppe RÉÉCRITE par le test ; `insee` : commune du M01.
 */
function outils(o: { neuf: boolean; journal: string[]; sansHauteur?: boolean; insee?: string }): AppelerOutil {
  const insee = o.insee ?? '64065';
  return async (nom, input): Promise<SortieOutilChat> => {
    o.journal.push(`${nom}:${JSON.stringify(input)}`);
    switch (nom) {
      case 'get_parcelle_depuis_adresse':
        return {
          status: 'ok', source: 'FICTIF',
          data: {
            adresse: { libelle: ADRESSE, precision: 'housenumber', score_confiance: 96, code_insee: insee, commune: 'Commune (FICTIF)' },
            parcelle: { idu: IDU, code_insee: insee, section: 'AB', numero: '0001', contenance_m2: 1200 },
            a_utiliser_ensuite: { cadastral_ref: IDU, lat: 43.35, lng: -1.62, code_insee: insee },
          },
        };
      case 'synthese_urbanisme': {
        const s = await executerSyntheseUrbanisme(input, sourcesUrba(), new Date(T0));
        if (!o.sansHauteur || s.status !== 'ok') return s;
        const d = s.data as Record<string, Record<string, unknown>>;
        return { ...s, data: { ...d, enveloppe: { ...d.enveloppe, statut: 'partielle', hauteur_max_m: null, niveaux: null, surface_plancher_brute_m2: null, manquants: ['hauteur maximale (FICTIF : non lue)'] } } };
      }
      case 'get_risks_georisques':
        return { status: 'ok', source: 'FICTIF', data: { point_origine: 'cadastre', categories: [{ nom: 'Naturels', niveau_risque: 'faible', criteres_mesures: 5, criteres_total: 6 }], faits: { seisme: { zone: 3 } } } };
      case 'get_dvf_comparables':
        return { status: 'ok', source: 'dvf-comparables-v1', data: { etude: etude(!o.neuf) } };
      default: return { status: 'error', message: `outil inattendu ${nom}` };
    }
  };
}
const ligne = (code: CodeModule) => ({ code } as LigneDevis);
const selectionComplete = (): CodeModule[] => basculerModule(basculerModule(selectionDuPack('faisabilite'), 'M17', true).selection, 'M18', true).selection as CodeModule[];
const validation = (sel: CodeModule[], extra: Record<string, unknown> = {}) => {
  const d = devisDeSelection(sel, { maintenant: T0 });
  return { devis: d, v: { missionId: 'mc-pm1', selection: sel, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE, ...extra } };
};
async function livresJusqua(appeler: AppelerOutil, codes: CodeModule[], adresse = ADRESSE, chercher?: Chercher) {
  const ex = executeursReels({ appeler, adresse, ...(chercher ? { chercherCadastre: chercher } : {}) });
  const livres = new Map<CodeModule, ResultatModule>();
  for (const c of codes) livres.set(c, await ex[c]!({ ligne: ligne(c), livres, montrerPartiel: async () => {} }));
  return livres;
}
const cadastreAP0350: Chercher = (url) => {
  const u = new URL(url);
  const ok = `${u.origin}${u.pathname}` === API_CARTO_CADASTRE && u.searchParams.get('section') === 'AP';
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(ok ? REEL.ap0350_idu : { features: [] }) });
};

// ── PC-A ─────────────────────────────────────────────────────────────────────

test('PC-A : M01 par identifiant cadastral → API Carto (réponse réelle simulée), sans géocodeur ; source et avertissement dits', async () => {
  const journal: string[] = [];
  const livres = await livresJusqua(outils({ neuf: true, journal }), ['M01'], 'Fais-moi le dossier complet de la parcelle 64065000AP0350', cadastreAP0350);
  const m01 = livres.get('M01')!;
  assert.equal(m01.donnees?.idu, '64065000AP0350');
  assert.equal(m01.donnees?.contenance_m2, 1487);
  assert.equal(m01.donnees?.reference_cadastrale, true);
  assert.equal(journal.filter((x) => x.startsWith('get_parcelle_depuis_adresse')).length, 0, 'aucun appel au géocodeur');
  const md = JSON.stringify(m01.blocs);
  assert.match(md, /référence cadastrale/);
  assert.match(md, /API Carto cadastre/);
  assert.deepEqual(m01.artefacts, ['parcelle:64065000AP0350']);
});

test('PC-A : adresse postale → géocodeur comme avant ; sans accès cadastre fourni → comportement d’avant même pour un identifiant', async () => {
  const j1: string[] = [];
  await livresJusqua(outils({ neuf: true, journal: j1 }), ['M01'], ADRESSE, cadastreAP0350);
  assert.equal(j1.filter((x) => x.startsWith('get_parcelle_depuis_adresse')).length, 1);
  const j2: string[] = [];
  await livresJusqua(outils({ neuf: true, journal: j2 }), ['M01'], '64065000AP0350');
  assert.equal(j2.filter((x) => x.startsWith('get_parcelle_depuis_adresse')).length, 1, 'executeursReels sans chercherCadastre : inchangé');
});

test('PC-A : référence introuvable → M01 en panne AVANT tout affichage (remboursé), message du cadastre', async () => {
  const vide: Chercher = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ features: [] }) });
  const ex = executeursReels({ appeler: outils({ neuf: true, journal: [] }), adresse: '64065000ZZ9999', chercherCadastre: vide });
  await assert.rejects(ex.M01!({ ligne: ligne('M01'), livres: new Map(), montrerPartiel: async () => {} }), /aucune parcelle 64065000ZZ9999/);
});

// ── PC-B ─────────────────────────────────────────────────────────────────────

test('PC-B : sans vente de neuf après les 3 paliers, repli ECLN (64, collectif) : 4 804 €/m² TTC, présenté comme « moyenne départementale ECLN 2026-T3 »', async () => {
  const journal: string[] = [];
  const appeler = outils({ neuf: false, journal });
  const livres = await livresJusqua(appeler, ['M01', 'M05']);
  const r = await prealableM13({ appeler, repliEcln: true })({ ligne: ligne('M13'), livres, saisies: {} }) as { prix: Record<string, unknown>; constats: string[] };
  const attendu = DONNEES_ECLN.departements['64'].collectif.prixM2;
  assert.equal(attendu, 4804, 'valeur du fichier SDES 2026-T3');
  assert.equal(r.prix.prixEurM2, attendu);
  assert.equal(r.prix.base, 'TTC');
  assert.equal(r.prix.provenance, 'ecln');
  assert.equal(r.prix.libelle, `moyenne départementale ECLN ${DONNEES_ECLN.source.trimestre}`);
  assert.match(String(r.prix.source), /Pyrénées-Atlantiques \(64\).*170 réservation/);
  assert.equal(journal.filter((x) => x.startsWith('get_dvf_comparables')).length, 3, 'M05 + 2 paliers élargis interrogés AVANT le repli');
});

test('PC-B : repli ECLN éteint (défaut) → la mission attend le prix (comportement de banque-declenchement-1)', async () => {
  const appeler = outils({ neuf: false, journal: [] });
  const livres = await livresJusqua(appeler, ['M01', 'M05']);
  await assert.rejects(prealableM13({ appeler })({ ligne: ligne('M13'), livres, saisies: {} }), (e: unknown) => e instanceof SaisieRequise && e.demande.champ === CHAMP_PRIX_SAISI);
  assert.equal(repliEclnActif(() => undefined), false);
  assert.equal(repliEclnActif((k) => (k === 'COPILOT_MISSION_REPLI_ECLN' ? 'actif' : undefined)), true);
});

test('PC-B : département sans prix publié (Creuse 23 : aucune réservation) → aucune valeur estimée, la mission demande le prix (constat ECLN dit)', async () => {
  const appeler = outils({ neuf: false, journal: [], insee: '23102' });
  const livres = await livresJusqua(appeler, ['M01', 'M05']);
  await assert.rejects(prealableM13({ appeler, repliEcln: true })({ ligne: ligne('M13'), livres, saisies: {} }), (e: unknown) => {
    assert.ok(e instanceof SaisieRequise);
    assert.equal(e.demande.champ, CHAMP_PRIX_SAISI);
    assert.match(e.demande.explication, /Creuse \(23\).*aucune réservation/);
    return true;
  });
});

test('PC-B : mission complète avec repli ECLN → M13 livré (avertissement « moyenne départementale ECLN »), M17 et M18 livrés', async () => {
  const appeler = outils({ neuf: false, journal: [] });
  const { devis, v } = validation(selectionComplete());
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({ devis, validation: v, executeurs: executeursReels({ appeler, adresse: ADRESSE }), prealables: prealablesReels(appeler, { repliEcln: true }), port, maintenant: T0 });
  assert.equal(r.statut, 'terminee', r.journal.join('\n'));
  for (const c of ['M13', 'M17', 'M18'] as CodeModule[]) assert.equal(port.etat(c)?.statut, 'livre', `${c} : ${r.journal.join(' | ')}`);
  const texte = JSON.stringify(r.emissions);
  assert.match(texte, /moyenne départementale ECLN 2026-T3, 4804 €\/m² TTC hors parking/);
  assert.equal(r.donneesLivrees?.M13?.prix_vente_provenance, 'ecln');
  assert.match(texte, /Prix de sortie retenu.*moyenne départementale ECLN/, 'M17 reprend l’origine du prix');
});

test('PC-B : prix HT saisi au configurateur (validation) → retenu par M13 avant DVF et ECLN ; aller-retour du message de validation', async () => {
  const { devis, v } = validation(selectionComplete(), { prixVenteHtM2: 5200 });
  const msg = messageValidation(v);
  assert.match(msg, /Mon prix de vente : 5 200 € HT\/m² habitable/);
  const relu = lireValidation(msg)!;
  assert.equal(relu.prixVenteHtM2, 5200);
  assert.equal(lireValidation(messageValidation({ ...v, prixVenteHtM2: 999 }))!.prixVenteHtM2, undefined, 'hors bornes : ignoré, jamais corrigé');
  assert.equal(actionValidation({ ...v, prixVenteHtM2: undefined }).contexte?.prix_vente_ht_m2, undefined);
  const journal: string[] = [];
  const appeler = outils({ neuf: false, journal });
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({
    devis, validation: relu, executeurs: executeursReels({ appeler, adresse: ADRESSE }), prealables: prealablesReels(appeler, { repliEcln: true }), port, maintenant: T0,
    saisies: { [CHAMP_PRIX_SAISI]: relu.prixVenteHtM2 },
  });
  assert.equal(r.statut, 'terminee', r.journal.join('\n'));
  assert.equal(r.donneesLivrees?.M13?.prix_vente_provenance, 'utilisateur');
  assert.match(JSON.stringify(r.emissions), /5200 €\/m² SHAB HT, saisi par l’utilisateur/);
  assert.equal(journal.filter((x) => x.startsWith('get_dvf_comparables')).length, 1, 'seule l’étude M05 : aucun palier élargi');
});

// ── PC-C ─────────────────────────────────────────────────────────────────────

test('PC-C : lecture de la hauteur ou des niveaux (« 12 m », « 4 niveaux », « R+3 », « 3 étages ») ; m², prix et texte libre refusés', () => {
  assert.deepEqual(lireHauteurSaisie('12 m'), { hauteurM: 12, niveaux: 4, lu: '12 m, soit 4 niveau(x) de 3 m' });
  assert.equal(lireHauteurSaisie('Disons 13,5 mètres')?.niveaux, 4);
  assert.deepEqual(lireHauteurSaisie('4 niveaux'), { hauteurM: null, niveaux: 4, lu: '4 niveau(x)' });
  assert.equal(lireHauteurSaisie('R+3')?.niveaux, 4);
  assert.equal(lireHauteurSaisie('r + 5 maximum')?.niveaux, 6);
  assert.match(lireHauteurSaisie('3 étages')!.lu, /lu R\+3, soit 4 niveau/);
  for (const x of ['1200 m²', '600 m2 de SDP', '7 500 € HT/m²', 'je ne sais pas', '1 m', '250 m', '```mimmoza-action\n{"v":"12 m"}\n```']) assert.equal(lireHauteurSaisie(x), null, x);
  assert.equal((valeurDuChamp(CHAMP_HAUTEUR_SAISIE, 'R+2') as HauteurSaisie).niveaux, 3);
});

test('PC-C : préalable M06 — emprise chiffrée, hauteur non lue → SaisieRequise (question hauteur / niveaux) ; avec la réponse → programme « saisi par l’utilisateur »', async () => {
  const appeler = outils({ neuf: true, journal: [], sansHauteur: true });
  const livres = await livresJusqua(appeler, ['M01', 'M03']);
  const emprise = livres.get('M03')!.donnees!.emprise_max_m2 as number;
  assert.ok(emprise > 0);
  assert.equal(livres.get('M03')!.donnees!.hauteur_max_m, null);
  await assert.rejects(prealableM06()({ ligne: ligne('M06'), livres, saisies: {} }), (e: unknown) => {
    assert.ok(e instanceof SaisieRequise);
    assert.equal(e.demande.champ, CHAMP_HAUTEUR_SAISIE);
    assert.match(e.demande.question, /hauteur \(en mètres\) ou quel nombre de niveaux/);
    assert.match(e.demande.explication, /Aucune hauteur n’est supposée/);
    return true;
  });
  const r = await prealableM06()({ ligne: ligne('M06'), livres, saisies: { [CHAMP_HAUTEUR_SAISIE]: lireHauteurSaisie('R+3') } }) as { programme_saisi: Record<string, unknown> };
  assert.equal(r.programme_saisi.sdp_m2, Math.round(emprise * 4));
  assert.match(String(r.programme_saisi.source), /saisi par l’utilisateur/);
});

test('PC-C : préalable M06 inactif quand la SDP est calculée (Ascain) ou quand l’emprise manque', async () => {
  const livres = await livresJusqua(outils({ neuf: true, journal: [] }), ['M01', 'M03']);
  assert.equal(await prealableM06()({ ligne: ligne('M06'), livres, saisies: {} }), undefined);
  const sansEmprise = new Map(livres);
  sansEmprise.set('M03', { ...livres.get('M03')!, donnees: { ...livres.get('M03')!.donnees, sdp_brute_m2: null, emprise_max_m2: null, hauteur_max_m: null, niveaux: null } });
  assert.equal(await prealableM06()({ ligne: ligne('M06'), livres: sansEmprise, saisies: {} }), undefined, 'M06 tombe en panne comme avant');
});

test('PC-C : mission sans hauteur → ATTENTE (M06, M13, M17, M18 non démarrés, rien remboursé) puis REPRISE « R+3 » → tout livré, marqué « saisi par l’utilisateur »', async () => {
  const appeler = outils({ neuf: true, journal: [], sansHauteur: true });
  const { devis, v } = validation(selectionComplete());
  const port = new PortFacturationMemoire(5000, () => T0);
  const r1 = await executerMission({ devis, validation: v, executeurs: executeursReels({ appeler, adresse: ADRESSE }), prealables: prealablesReels(appeler), port, maintenant: T0 });
  assert.equal(r1.statut, 'en_attente_saisie', r1.journal.join('\n'));
  assert.deepEqual([...(r1.enAttente ?? [])].sort(), ['M06', 'M13', 'M17', 'M18']);
  assert.equal(r1.saisie?.champ, CHAMP_HAUTEUR_SAISIE);
  for (const c of ['M06', 'M13', 'M17', 'M18'] as CodeModule[]) assert.equal(port.etat(c)?.jetonsRembourses, 0);
  const blocs = blocsDuRapport(devis, r1, { fictif: false, missionId: v.missionId });
  const vb = validerMessageBlocs({ version: 1, blocs });
  assert.equal(vb.ok, true, JSON.stringify(vb.erreurs));
  const action = JSON.stringify(blocs.find((b) => b.type === 'action'));
  assert.match(action, /"champ":"hauteur_ou_niveaux"/);
  assert.match(action, /"exemple":"ex. 12 m ; 4 niveaux ; R\+3"/);

  const reprise = port.attente!.reprise as Record<string, unknown>;
  const livres = new Map(Object.entries(reprise.livres as Record<string, ResultatModule>)) as Map<CodeModule, ResultatModule>;
  const r2 = await reprendreMission({
    devis, livres, executeurs: executeursReels({ appeler, adresse: ADRESSE }), prealables: prealablesReels(appeler), port, maintenant: T0 + 60_000,
    saisies: { [CHAMP_HAUTEUR_SAISIE]: lireHauteurSaisie('R+3') },
  });
  assert.equal(r2.statut, 'terminee', r2.journal.join('\n'));
  for (const c of ['M06', 'M13', 'M17', 'M18'] as CodeModule[]) assert.equal(port.etat(c)?.statut, 'livre', `${c} : ${r2.journal.join(' | ')}`);
  const emprise = livres.get('M03')!.donnees!.emprise_max_m2 as number;
  assert.equal(r2.donneesLivrees?.M06?.sdp_m2, Math.round(emprise * 4));
  assert.equal(r2.donneesLivrees?.M06?.hauteur_saisie, true);
  const texte = JSON.stringify(r2.emissions);
  assert.match(texte, /Hauteur saisie par l’utilisateur\*\* : R\+3, soit 4 niveau/);
  assert.match(texte, /Programme calculé avec une hauteur saisie par l’utilisateur/);
});

test('PC-C : réponse dans le chat ou sur la carte reconnue seulement si la mission attend la hauteur ; consigne du tour adaptée', async () => {
  const ALLUME = (k: string) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined);
  const p = { message: 'On part sur R+3', outilsDisponibles: ['mission_carte'], lire: ALLUME };
  const r = await repriseDuTour({ ...p, lireAttente: () => Promise.resolve({ champ: CHAMP_HAUTEUR_SAISIE }) });
  assert.equal(r?.champ, CHAMP_HAUTEUR_SAISIE);
  assert.equal((r?.valeur as HauteurSaisie).niveaux, 4);
  assert.equal(await repriseDuTour({ ...p, lireAttente: () => Promise.resolve({ champ: CHAMP_PRIX_SAISI }) }), null, 'la mission attend un prix, pas une hauteur');
  assert.match(consigneRepriseMission(r!), /hauteur ou nombre de niveaux/);
  const carte = encoderAction({ action: 'repondre_mission', projetId: 'mission-sans-projet', objet: { type: 'mission', id: 'mc-pm1' }, contexte: { champ: CHAMP_HAUTEUR_SAISIE, valeur: '15 m' } }, 'Ma réponse : 15 m');
  const rc = reponseDeLaCarte(carte);
  assert.equal(rc?.origine, 'carte');
  assert.equal((rc?.valeur as HauteurSaisie).niveaux, 5);
  assert.deepEqual(PALIERS_NEUF.length, 3);
});

test('PC-A / Lyon : M01 par adresse dont la sortie porte la commune 69123 → code INSEE d’arrondissement 69383 transmis à M05 (DVF)', async () => {
  const journal: string[] = [];
  const base = outils({ neuf: true, journal });
  const lyon: AppelerOutil = async (nom, input) => {
    if (nom !== 'get_parcelle_depuis_adresse') return base(nom, input);
    journal.push(`${nom}:${JSON.stringify(input)}`);
    return { status: 'ok', source: 'FICTIF (forme réelle : code_insee 69123 rendu par API Carto)', data: {
      adresse: { libelle: '1 rue FICTIVE, 69003 Lyon', precision: 'housenumber', score_confiance: 90, code_insee: '69383', commune: 'Lyon' },
      parcelle: { idu: '69383000EM0156', code_insee: '69123', section: 'EM', numero: '0156', contenance_m2: 4696 },
      a_utiliser_ensuite: { cadastral_ref: '69383000EM0156', lat: 45.7605, lng: 4.859, code_insee: '69123' },
    } };
  };
  const livres = await livresJusqua(lyon, ['M01', 'M05'], '1 rue FICTIVE, 69003 Lyon');
  assert.equal(livres.get('M01')!.donnees!.code_insee, '69383');
  assert.ok(journal.some((x) => x.startsWith('get_dvf_comparables') && x.includes('"code_insee":"69383"')), journal.join('\n'));
});
