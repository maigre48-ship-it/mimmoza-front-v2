// PARCOURS-INTEGRATION-2 — pont et exécutant moteur « dossier projet » avec les valeurs chiffrées LUES (interrupteur
// COPILOT_URBA_CHIFFRES) : entrée `dossier-projet` (champs du contrat programme-mission v1 seulement), contrôle du gabarit
// RETOURNÉ par le moteur, alertes jointes au résultat de mission (M07) et au second bilan.
// Sorties RÉELLES de l'essai PARCOURS-COMPLET-1 (Ascain AP0350, repli ECLN) ; `chiffres` RÉELS du rejeu d'Ascain
// (fixtures/parcours-integration-2) ; gabarit du moteur RECONSTITUÉ du journal PARCOURS-MOTEUR-1 (R+1, 42,5 × 14 m,
// hauteur MESURÉE 7,44 m) ; DPGF par lot SYNTHÉTIQUE (marquée, comme parcoursIntegration.test.ts).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/parcoursIntegration2.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../billing/catalogue.ts';
import type { ContexteExecution, ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { validerMessageBlocs } from '../conversation/blocs.ts';
import { controleGabaritMoteur, demandeDossierProjetDepuisMission, urbanismeChiffresPourMoteur, type SortiesMission } from '../projet/pontMission.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Tables } from './__outils__/tablesFictives.ts';
import { identiteDeMission } from './identite.ts';
import { executeurDossierProjet } from './dossierMoteur.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
const A = '00000000-0000-4000-8000-0000000000aa';
const M = '00000000-0000-4000-8000-00000000a002';
const CONV = '00000000-0000-4000-8000-00000000c002';
const PROJET = '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c5e';
const T0 = Date.UTC(2026, 11, 9, 12, 0, 0);
const ALLUME = (k: string) => ({ COPILOT_MISSION_ASYNC: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_URBA_CHIFFRES: 'actif' } as Record<string, string>)[k];
const SANS_CHIFFRES = (k: string) => (k === 'COPILOT_URBA_CHIFFRES' ? undefined : ALLUME(k));
const RE_CONFORME = /\bconformes?\b/i;

/** Sorties d'Ascain + `chiffres` lus (M03 avec l'interrupteur) ; `hauteurEnveloppe` : hauteur calculée de l'enveloppe. */
function sorties(o: { hauteurEnveloppe?: number } = {}): SortiesMission {
  const d = JSON.parse(JSON.stringify(ECLN.donnees)) as Record<string, Record<string, unknown>>;
  d.M03 = { ...d.M03, chiffres: URBA.synthese.chiffres, ...(o.hauteurEnveloppe !== undefined ? { hauteur_max_m: o.hauteurEnveloppe } : {}) };
  return { ...ECLN, donnees: d } as SortiesMission;
}
const livres = (s: SortiesMission, blocM03: boolean): Map<CodeModule, ResultatModule> => new Map(s.lignes.filter((l) => l.statut === 'livre')
  .map((l) => [l.code as CodeModule, { blocs: l.code === 'M03' && blocM03 ? [URBA.bloc as never] : [], artefacts: [], donnees: (s.donnees as Record<string, Record<string, unknown>>)[l.code] ?? {} }]));
const ctx = (s: SortiesMission, blocM03 = true): ContexteExecution => ({ ligne: { code: 'M07' } as never, livres: livres(s, blocM03), montrerPartiel: () => Promise.resolve() } as unknown as ContexteExecution);

function monde() {
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: 'mc-ascain-2' }, etat: {} }], moteur_jobs: [], agent_conceptions: [] };
  const base = nouvelleBase();
  const tf = clientFictif(t);
  const fc = fauxClient(base, A);
  const db = { rpc: tf.rpc, from: (n: string) => (['projects', 'projet_versions', 'projet_jalons'].includes(n) ? fc.from(n) : tf.from(n)) } as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: 'mc-ascain-2' } as never });
  return { t, base, db, identite };
}

/** Résultat du moteur : gabarit Ascain (journal PARCOURS-MOTEUR-1) + DPGF par lot SYNTHÉTIQUE (test). */
function resultatMoteur() {
  const total = 2048570;
  const brut = Array.from({ length: 18 }, (_, i) => Math.round((total * (i + 1)) / 171));
  brut[17] += total - brut.reduce((s, x) => s + x, 0);
  const parLot = brut.map((m, i) => ({ lot: String(i + 1).padStart(2, '0'), libelle: `Lot ${String(i + 1).padStart(2, '0')} (SYNTHÉTIQUE, test)`, montantHT: m }));
  return {
    statut: 'termine', message: 'Dossier projet (test).',
    donnees: {
      maquette: { sdpM2: 1190, shabM2: 944.95, logements: 16 },
      chiffrage: { niveau: 'dpgf', totalHT: total, totalTTC: null, aleasHT: 102429, aleasTaux: 5, totalAvecAleasHT: total + 102429, parLot, nonChiffres: [], precision: '±15 %' },
      dossierProjet: {
        contrat: 'mimmoza.moteur.dossier-projet', version: 1, empreinteEntree: 'entree:test', resume: 'Dossier projet : test, R+1.',
        gabarit: { contrat: 'mimmozia.gabarit-studio', version: 1, volumes: [{ nom: 'Immeuble', type: 'collectif', niveaux: 2, etages: 1, longueurM: 42.5, largeurM: 14, empriseM2: 595, sdpM2: 1190, hauteurIndicativeM: 7.44 }], commandes: [], programme: {} },
        hypotheses: [], controles: [], maquette: { sdpM2: 1190, logementsEstimes: 16, hauteurM: 7.44 }, logements: { explication: [] },
      },
    },
  };
}

test('pont : entrée dossier-projet avec les valeurs LUES (hauteur 7 m UC 10, retrait 3 m minimum du prospect) — clés du contrat seulement ; sans option : entrée d’avant', () => {
  const avant = demandeDossierProjetDepuisMission(sorties());
  const apres = demandeDossierProjetDepuisMission(sorties(), { chiffres: true });
  assert.ok(avant.ok && apres.ok);
  if (!avant.ok || !apres.ok) return;
  const ea = avant.demande.params.entree as Record<string, Record<string, unknown>>;
  assert.deepEqual(ea.urbanisme, { zone: 'UC', statut: 'a_verifier_professionnel', emprise_max_m2: 595, sdp_brute_m2: 1190, surface_terrain_m2: 1487, niveaux: 2 }, 'sans option : identique à PARCOURS-INTEGRATION-1');
  assert.deepEqual(avant, demandeDossierProjetDepuisMission(ECLN), 'chiffres présents mais option absente : rien ne change');
  const e = apres.demande.params.entree as Record<string, Record<string, unknown>>;
  for (const k of Object.keys(e.urbanisme)) assert.ok(['zone', 'statut', 'niveaux', 'emprise_max_m2', 'hauteur_max_m', 'sdp_brute_m2', 'surface_terrain_m2', 'reculs'].includes(k), k);
  assert.deepEqual(e.urbanisme, { zone: 'UC', statut: 'a_verifier_professionnel', emprise_max_m2: 595, sdp_brute_m2: 1190, surface_terrain_m2: 1487, niveaux: 2, hauteur_max_m: 7, reculs: { limites_m: 3 } });
  assert.ok(apres.notes.some((n) => /7 m.*LUE \(Article UC 10, p\. 28\)/.test(n)));
  assert.ok(apres.notes.some((n) => /limites séparatives 3 m \(minimum du prospect « \(H - 3\) »/.test(n)));
  // Enveloppe avec sa hauteur CALCULÉE (6 m, prospect au retrait minimal) : elle est gardée, la valeur lue est dite.
  const h6 = demandeDossierProjetDepuisMission(sorties({ hauteurEnveloppe: 6 }), { chiffres: true });
  assert.ok(h6.ok);
  if (!h6.ok) return;
  assert.equal((h6.demande.params.entree as Record<string, Record<string, unknown>>).urbanisme.hauteur_max_m, 6);
  assert.ok(h6.notes.some((n) => /6 m de l’enveloppe M03.*7 m \(Article UC 10, p\. 28\)/.test(n)));
  // Sans `chiffres` dans M03 : rien.
  assert.equal(urbanismeChiffresPourMoteur(ECLN), null);
});

test('contrôle du gabarit retourné par le moteur (Ascain) : hauteur 7,44 m > 7 m et prospect 4,44 m > 3 m → dépassements à vérifier ; jamais corrigé', () => {
  const r = controleGabaritMoteur(sorties(), resultatMoteur())!;
  assert.match(r.objet, /R\+1, 42,5 × 14 m, 7,44 m mesurés sur la maquette/);
  const dep = r.controle.alertes.filter((a) => a.nature === 'depassement_a_verifier').map((a) => a.champ).sort();
  assert.deepEqual(dep, ['emprise_max_pct', 'hauteur_max_m', 'recul_limites_m']);
  assert.equal(r.controle.alertes.find((a) => a.champ === 'recul_limites_m')!.valeur_reglement, 4.44);
  assert.ok(!RE_CONFORME.test(JSON.stringify(r.controle)));
  assert.equal(controleGabaritMoteur(ECLN, resultatMoteur()), null, 'sans chiffres : aucun contrôle');
});

test('bout en bout (interrupteur allumé) : entrée enfilée avec les valeurs lues ; M07 et second bilan portent les alertes ; blocs validés', async () => {
  const w = monde();
  const s = sorties();
  const ex = executeurDossierProjet({ db: w.db, identite: w.identite, lire: ALLUME, horloge: () => T0, nouvelUuid: () => PROJET });
  const { travailId } = await ex.enfiler(ctx(s), 'mission:mc-ascain-2:M07');
  const job = w.t.moteur_jobs[0];
  const entree = (job.params as { entree: { urbanisme: Record<string, unknown> } }).entree;
  assert.equal(entree.urbanisme.hauteur_max_m, 7);
  assert.deepEqual(entree.urbanisme.reculs, { limites_m: 3 });
  job.statut = 'termine';
  job.resultat = resultatMoteur();
  const etat = await ex.lire(travailId);
  const r = await ex.finaliser(etat!.resultat!, ctx(s));
  assert.deepEqual(r.blocs.map((b) => b.type), ['synthese_financiere', 'texte', 'action', 'contraintes_reglementaires']);
  const v = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(r.blocs)) });
  assert.ok(v.ok && v.message!.blocs.every((b) => b.type !== 'bloc_invalide'), JSON.stringify(v.erreurs));
  assert.ok((r.blocs[0] as { avertissements: string[] }).avertissements.some((x) => /Gabarit du moteur : 3 dépassement\(s\) à vérifier par un professionnel/.test(x)));
  const md = (r.blocs[1] as { markdown: string }).markdown;
  assert.match(md, /Contrôle — Gabarit du service moteur/);
  assert.match(md, /7,44 m mesurés > 7 m/);
  assert.match(md, /3 m < 4,44 m/);
  const cg = (r.donnees as { controle_gabarit: { depassements: number } }).controle_gabarit;
  assert.equal(cg.depassements, 3);
  assert.equal((r.donnees as { second_bilan: { retenu: boolean } }).second_bilan.retenu, false);
  assert.ok(!RE_CONFORME.test(JSON.stringify(r.blocs)));
});

test('bout en bout (interrupteur éteint) : entrée, blocs et données de M07 IDENTIQUES à ceux d’avant (aucun contrôle)', async () => {
  const run = async (lire: (k: string) => string | undefined, s: SortiesMission) => {
    const w = monde();
    const ex = executeurDossierProjet({ db: w.db, identite: w.identite, lire, horloge: () => T0, nouvelUuid: () => PROJET });
    const { travailId } = await ex.enfiler(ctx(s, false), 'mission:mc-ascain-2:M07');
    const job = w.t.moteur_jobs[0];
    const params = JSON.parse(JSON.stringify(job.params));
    job.statut = 'termine';
    job.resultat = resultatMoteur();
    const etat = await ex.lire(travailId);
    return { params, r: await ex.finaliser(etat!.resultat!, ctx(s, false)) };
  };
  const off = await run(SANS_CHIFFRES, sorties());
  const avant = await run(SANS_CHIFFRES, ECLN);
  assert.deepEqual(off.params, avant.params);
  assert.deepEqual(off.r, avant.r);
  assert.deepEqual(off.r.blocs.map((b) => b.type), ['synthese_financiere', 'texte', 'action']);
  assert.equal('controle_gabarit' in (off.r.donnees as object), false);
});
