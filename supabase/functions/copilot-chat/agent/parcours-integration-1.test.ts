// PARCOURS-INTEGRATION-1 — raccordements 2 a (outil mission_carte en tâche de fond), 2 d (code INSEE d'arrondissement :
// chat ordinaire et dvf-comparables-v1) et 2 e (Lyon : plafond « emprise × niveaux », logements « au plus »), chacun
// derrière son interrupteur ÉTEINT par défaut (éteint : identique, vérifié). Aucune base, aucun réseau.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/parcours-integration-1.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import type { ContexteExecution, ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { codeInseeParcelle } from '../../_shared/geo/inseeArrondissement.ts';
import { arrondissementFourni } from '../../dvf-comparables-v1/handler.ts';
import { nouveauPoint } from '../../_shared/mission-file/point.ts';
import type { IssueFond } from '../../_shared/mission-file/fond.ts';
import { executeursReels } from './mission-carte-reels.ts';
import { executerOutilMissionCarte, type ModeReelMissionCarte } from './mission-carte.ts';

const T0 = Date.UTC(2026, 11, 9, 12, 0, 0);
const on = (k: string) => (v: string) => (x: string) => (x === k ? v : undefined);

test('2 d — get_parcelle_depuis_adresse : 69123 + IDU 69383… → 69383 si COPILOT_INSEE_ARRONDISSEMENT=actif ; éteint : inchangé', () => {
  const allume = on('COPILOT_INSEE_ARRONDISSEMENT')('actif');
  const eteint = () => undefined;
  assert.equal(codeInseeParcelle('69123', '69383000AB0012', eteint), '69123');
  assert.equal(codeInseeParcelle('69123', '69383000AB0012', allume), '69383');
  assert.equal(codeInseeParcelle('75056', '75105000AB0001', allume), '75105');
  assert.equal(codeInseeParcelle('13055', '13208000AB0001', allume), '13208');
  assert.equal(codeInseeParcelle('75056', '69383000AB0012', allume), '75056', 'préfixe d’une autre ville : rien deviné');
  assert.equal(codeInseeParcelle('64065', '64065000AP0350', allume), '64065', 'commune ordinaire inchangée');
  assert.equal(codeInseeParcelle(null, null, allume), null);
});

test('2 d — dvf-comparables-v1 : arrondissement lu dans parcel_id si DVF_ARRONDISSEMENT_FOURNI=actif ; éteint : null (cas actuel)', () => {
  const allume = on('DVF_ARRONDISSEMENT_FOURNI')('actif');
  assert.equal(arrondissementFourni('69123', '69383000AB0012', () => undefined), null);
  assert.equal(arrondissementFourni('69123', '69383000AB0012', allume), '69383');
  assert.equal(arrondissementFourni('75056', '75120000AB0001', allume), '75120');
  assert.equal(arrondissementFourni('75056', '75121000AB0001', allume), null, 'hors plage');
  assert.equal(arrondissementFourni('69383', '69383000AB0012', allume), null, 'code déjà d’arrondissement : chemin existant inchangé');
  assert.equal(arrondissementFourni('64065', '64065000AP0350', allume), null);
});

function ctxM06(): ContexteExecution {
  const livres = new Map<CodeModule, ResultatModule>([
    ['M01', { blocs: [], artefacts: [], donnees: { idu: '69383000AB0012', lat: null, lng: null, code_insee: '69383' } }],
    ['M03', { blocs: [], artefacts: [], donnees: { zone: 'UCe3', sdp_brute_m2: null, emprise_max_m2: 300, niveaux: null, hauteur_max_m: null, limites: [], manquants: [] } }],
  ]);
  return {
    ligne: { code: 'M06' } as never, livres, montrerPartiel: () => Promise.resolve(),
    prealable: { programme_saisi: { sdp_m2: 1200, emprise_m2: 300, niveaux: 4, hauteur_m: 12, lu: 'R+3, soit 4 niveau(x)', source: 'hauteur saisie par l’utilisateur' } },
  } as unknown as ContexteExecution;
}

test('2 e — Lyon, hauteur saisie : plafond « emprise × niveaux », « au plus N logements » (interrupteur) ; éteint : texte d’avant', async () => {
  const appeler = () => Promise.resolve({ status: 'ok' });
  const avant = await executeursReels({ appeler, adresse: null, plafondSaisi: false }).M06!(ctxM06());
  const md0 = (avant.blocs[0] as { markdown: string }).markdown;
  assert.match(md0, /### Programme et faisabilité — plafond théorique/);
  assert.doesNotMatch(md0, /au plus/);
  assert.equal((avant.donnees as Record<string, unknown>).logements_au_plus, undefined);
  const apres = await executeursReels({ appeler, adresse: null, plafondSaisi: true }).M06!(ctxM06());
  const md = (apres.blocs[0] as { markdown: string; resume: string }).markdown;
  const n = (apres.donnees as Record<string, number>).logements;
  assert.match(md, /Plafond théorique d’emprise × niveaux — hauteur saisie, ce n’est pas un programme/);
  assert.match(md, new RegExp(`\\| Logements \\| au plus ${n} \\|`));
  assert.match(md, new RegExp(`\\*\\*au plus ${n} logements\\*\\*`));
  assert.match((apres.blocs[0] as { resume: string }).resume, /pas un programme/);
  assert.equal((apres.donnees as Record<string, unknown>).logements_au_plus, n);
  // Défaut (interrupteur COPILOT_MISSION_PLAFOND_SAISI absent) : comportement d'avant.
  const defaut = await executeursReels({ appeler, adresse: null }).M06!(ctxM06());
  assert.deepEqual(defaut, avant);
});

const SEL: CodeModule[] = ['M01', 'M03'];
const validation = (): ValidationMission => {
  const d = devisDeSelection(SEL, { maintenant: T0 });
  return { missionId: 'mc-test-fond', selection: SEL, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: '1 rue FICTIVE, 69003 Lyon' };
};

test('2 a — outil mission_carte « valider » : avec reel.fond, sortie « EN TÂCHE DE FOND » ; sans, exécution synchrone d’avant', async () => {
  const v = validation();
  const devis = devisDeSelection(SEL, { maintenant: T0 });
  const lances: unknown[] = [];
  const issue: IssueFond = {
    rapport: { statut: 'a_suivre', journal: ['tranche 1'] } as never,
    point: nouveauPoint({ cleMission: v.missionId, adresse: v.adresse ?? null, devis, maintenant: T0 }),
    etats: [{ code: 'M01', libelle: 'Identification', etat: 'fait', detail: null, progression: null, jetonsDebites: 90, jetonsRembourses: 0 }, { code: 'M03', libelle: 'Urbanisme', etat: 'attente_moteur', detail: 'en attente du moteur', progression: null, jetonsDebites: 0, jetonsRembourses: 0 }],
    blocs: [{ type: 'texte', markdown: 'avancement' }],
  };
  const reel = {
    userId: '00000000-0000-4000-8000-0000000000aa', lireSolde: () => Promise.resolve(5000), impossibles: [],
    creerPort: () => { throw new Error('port synchrone : jamais appelé en tâche de fond'); },
    executeurs: () => ({}),
    fond: { lancer: (vv: ValidationMission, dd: unknown, s: unknown) => { lances.push([vv.missionId, (dd as { total_jetons: number }).total_jetons, s]); return Promise.resolve(issue); }, reprendre: () => Promise.resolve(null) },
  } as unknown as ModeReelMissionCarte;
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, { reel, maintenant: () => T0 });
  assert.equal(s.status, 'ok');
  assert.match(String(s.message), /EN TÂCHE DE FOND/);
  assert.match(String(s.message), /M03/);
  assert.equal((s.data as Record<string, unknown>).en_fond, true);
  assert.deepEqual(lances, [[v.missionId, devis.total_jetons, {}]]);
  // Sans `fond` : le port synchrone est créé (comportement d'avant).
  const sansFond = { ...reel, fond: undefined } as unknown as ModeReelMissionCarte;
  await assert.rejects(executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, { reel: sansFond, maintenant: () => T0 }), /port synchrone/);
});
