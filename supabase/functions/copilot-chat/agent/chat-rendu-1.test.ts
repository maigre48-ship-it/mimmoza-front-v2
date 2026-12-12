// supabase/functions/copilot-chat/agent/chat-rendu-1.test.ts
// CHAT-RENDU-1 (12/12/2026) — M06 avec une hauteur SAISIE : la note « > Hauteur … » s'écrit AVANT le tableau Markdown.
// Avant, elle était insérée entre l'en-tête du tableau et ses lignes : le tableau était coupé, ses lignes sortaient en
// texte brut avec leurs barres verticales. Jeu FICTIF de parcours-mission-1 (PC-C) ; aucun réseau, aucun modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/chat-rendu-1.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { devisDeSelection, basculerModule, selectionDuPack } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission, reprendreMission, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { executeursReels, prealablesReels, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import { CHAMP_HAUTEUR_SAISIE, lireHauteurSaisie } from './mission-carte-saisie.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';

const T0 = Date.UTC(2026, 11, 9, 18, 0, 0);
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
const etude = () => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
  aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
});
const appeler: AppelerOutil = async (nom, input): Promise<SortieOutilChat> => {
  switch (nom) {
    case 'get_parcelle_depuis_adresse':
      return { status: 'ok', source: 'FICTIF', data: {
        adresse: { libelle: ADRESSE, precision: 'housenumber', score_confiance: 96, code_insee: '64065', commune: 'Commune (FICTIF)' },
        parcelle: { idu: IDU, code_insee: '64065', section: 'AB', numero: '0001', contenance_m2: 1200 },
        a_utiliser_ensuite: { cadastral_ref: IDU, lat: 43.35, lng: -1.62, code_insee: '64065' } } };
    case 'synthese_urbanisme': {
      const s = await executerSyntheseUrbanisme(input, sourcesUrba(), new Date(T0));
      if (s.status !== 'ok') return s;
      const d = s.data as Record<string, Record<string, unknown>>;
      return { ...s, data: { ...d, enveloppe: { ...d.enveloppe, statut: 'partielle', hauteur_max_m: null, niveaux: null, surface_plancher_brute_m2: null, manquants: ['hauteur maximale (FICTIF : non lue)'] } } };
    }
    case 'get_risks_georisques':
      return { status: 'ok', source: 'FICTIF', data: { point_origine: 'cadastre', categories: [{ nom: 'Naturels', niveau_risque: 'faible', criteres_mesures: 5, criteres_total: 6 }], faits: { seisme: { zone: 3 } } } };
    case 'get_dvf_comparables':
      return { status: 'ok', source: 'dvf-comparables-v1', data: { etude: etude() } };
    default: return { status: 'error', message: `outil inattendu ${nom}` };
  }
};

test('CHAT-RENDU-1 : M06 avec hauteur saisie — la note précède le tableau, dont l’en-tête, le séparateur et les lignes se suivent', async () => {
  const sel = basculerModule(basculerModule(selectionDuPack('faisabilite'), 'M17', true).selection, 'M18', true).selection as CodeModule[];
  const devis = devisDeSelection(sel, { maintenant: T0 });
  const v = { missionId: 'mc-cr1', selection: sel, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(5000, () => T0);
  const r1 = await executerMission({ devis, validation: v, executeurs: executeursReels({ appeler, adresse: ADRESSE }), prealables: prealablesReels(appeler), port, maintenant: T0 });
  assert.equal(r1.statut, 'en_attente_saisie', r1.journal.join('\n'));
  const reprise = port.attente!.reprise as Record<string, unknown>;
  const livres = new Map(Object.entries(reprise.livres as Record<string, ResultatModule>)) as Map<CodeModule, ResultatModule>;
  const r2 = await reprendreMission({
    devis, livres, executeurs: executeursReels({ appeler, adresse: ADRESSE }), prealables: prealablesReels(appeler), port, maintenant: T0 + 60_000,
    saisies: { [CHAMP_HAUTEUR_SAISIE]: lireHauteurSaisie('R+3') },
  });
  assert.equal(r2.statut, 'terminee', r2.journal.join('\n'));
  const emis = (r2.emissions ?? []) as unknown as Array<{ code: string; blocs: Array<{ type: string; markdown?: string }> }>;
  const md = emis.find((e) => e.code === 'M06')!.blocs.filter((b) => b.type === 'texte').map((b) => b.markdown ?? '').join('\n');
  const lignes = md.split('\n');
  const note = lignes.findIndex((l) => l.startsWith('> **Hauteur '));
  const entete = lignes.indexOf('| Indicateur | Valeur | Formule |');
  assert.ok(note >= 0 && entete >= 0, md);
  assert.ok(note < entete, 'la note de hauteur est écrite avant le tableau');
  assert.equal(lignes[note + 1], '', 'une ligne vide sépare la note du tableau');
  assert.equal(lignes[entete + 1], '|---|---|---|');
  for (const k of [2, 3, 4]) assert.match(lignes[entete + k], /^\| .* \|$/, `ligne ${k - 1} du tableau`);
  assert.match(lignes[entete + 2], /^\| Surface de plancher brute maximale \| 800 m² \|/);
  assert.match(lignes[entete + 4], /^\| Logements \|/);
  // Aucune ligne de tableau orpheline : toute ligne « | … | » appartient au bloc qui suit l'en-tête.
  const orphelines = lignes.filter((l, i) => /^\|.*\|$/.test(l) && (i < entete || i > entete + 4));
  assert.deepEqual(orphelines, []);
});
