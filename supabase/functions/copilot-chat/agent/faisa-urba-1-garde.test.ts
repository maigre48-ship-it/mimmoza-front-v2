// supabase/functions/copilot-chat/agent/faisa-urba-1-garde.test.ts
// FAISA-URBA-1 (F3) — garde « emprise non bornée par une règle lue » dans M06 (COPILOT_FAISA_GARDE_EMPRISE, ÉTEINT par
// défaut). Synthèses RÉELLES figées (rejeu hors ligne,
// fixtures parcours-integration-2 : Lyon 3e EM0156, Ascain AP0350). Aucun réseau, aucun modèle, aucune dépense.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/faisa-urba-1-garde.test.ts
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { executeursReels } from './mission-carte-reels.ts';
import { gardeEmprise, gardeEmpriseActif } from './faisa-garde-emprise.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import type { ContexteExecution, ResultatModule } from '../../_shared/mission-carte/execution.ts';

type Obj = Record<string, unknown>;
const ICI = dirname(fileURLToPath(import.meta.url));
const synthese = (nom: string): Obj => (JSON.parse(readFileSync(join(ICI, '../../_shared/urbanisme/fixtures/parcours-integration-2', nom), 'utf8')) as { synthese: Obj }).synthese;
const LYON = () => synthese('synthese-lyon-EM0156.json');
const ASCAIN = () => synthese('synthese-ascain-AP0350.json');
const RE_CONFORME = /\b(?:est|sont|serait|semble|projet|terrain)\s+conformes?\b|\bconformes? au (?:PLU|règlement)\b/i;

const appeler = (s: Obj) => async (nom: string) => nom === 'synthese_urbanisme'
  ? { status: 'ok', source: 'fixture', data: { ...s, summary: s.message_statut, bloc_affichage: blocContraintes(s as never) } }
  : { status: 'error', source: 'test', message: `outil ${nom} non rejoué` };
const m01 = (s: Obj): ResultatModule => ({ blocs: [], artefacts: [], donnees: { idu: obj(s.parcelle).idu, lat: 45.76, lng: 4.86, code_insee: '69383', contenance_m2: obj(s.parcelle).surface_m2, commune: 'LYON', adresse: 'essai' } });
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const ctx = (livres: Map<string, ResultatModule>, prealable?: Obj): ContexteExecution =>
  ({ ligne: { code: 'M03' }, livres, montrerPartiel: async () => {}, ...(prealable ? { prealable } : {}) }) as unknown as ContexteExecution;
const md = (r: ResultatModule) => r.blocs.map((b) => String((b as Obj).markdown ?? '')).join('\n');
const options = (s: Obj, o: Obj = {}) => ({ appeler: appeler(s) as never, adresse: 'essai', urbaChiffres: false, plafondSaisi: false, m06Question: false, ...o });


Deno.test('interrupteur garde : seule la valeur exacte « actif » allume ; absent = éteint', () => {
  na.equal(gardeEmpriseActif(() => undefined), false);
  na.equal(gardeEmpriseActif(() => 'ACTIF'), false);
  na.equal(gardeEmpriseActif((k) => (k === 'COPILOT_FAISA_GARDE_EMPRISE' ? 'actif' : undefined)), true);
});

Deno.test('garde (module pur) : Lyon — emprise bornée par les seuls reculs (99 % du terrain) ; Ascain (CES lu) — rien', () => {
  const lyon = { emprise_max_m2: 4662, surface_terrain_m2: 4696, manquants: ['emprise au sol maximale', 'pleine terre minimale', 'hauteur maximale'] };
  const g = gardeEmprise(lyon, 4662)!;
  na.equal(g.part_terrain_pct, 99);
  na.deepEqual(g.regles_non_lues, ['emprise au sol maximale', 'pleine terre minimale']);
  na.match(g.texte, /4 662 m², soit 99 % du terrain de 4 696 m²/);
  na.match(g.texte, /majorant/);
  na.doesNotMatch(g.texte, RE_CONFORME);
  na.equal(gardeEmprise({ emprise_max_m2: 952, surface_terrain_m2: 2380, manquants: ['recul par rapport aux voies'] }, 952), null);
  // Emprise du programme différente de celle de l'enveloppe (CES lu par ailleurs, emprise déclarée) : pas de garde.
  na.equal(gardeEmprise(lyon, 1878), null);
  na.equal(gardeEmprise(lyon, null), null);
  na.equal(gardeEmprise({}, 100), null);
});

Deno.test('M06 (Lyon, hauteur saisie R+3) : éteint = sortie d’avant ; allumé = même chiffres + alerte et champs emprise_non_bornee', async () => {
  const s = LYON();
  const livres = new Map<string, ResultatModule>([['M01', m01(s)]]);
  const m03 = await executeursReels(options(s)).M03!(ctx(livres as never));
  livres.set('M03', m03);
  const u = m03.donnees as Obj;
  na.equal(u.emprise_max_m2, 4662);
  const prealable = { programme_saisi: { sdp_m2: Math.round(4662 * 4), emprise_m2: 4662, niveaux: 4, hauteur_m: null, lu: 'R+3', source: 'essai' } };
  const eteint = await executeursReels(options(s, { gardeEmprise: false })).M06!(ctx(livres as never, prealable));
  const defaut = await executeursReels(options(s)).M06!(ctx(livres as never, prealable));
  na.deepEqual(defaut, eteint);
  na.doesNotMatch(md(eteint), /Emprise non bornée/);
  const allume = await executeursReels(options(s, { gardeEmprise: true })).M06!(ctx(livres as never, prealable));
  na.match(md(allume), /\*\*Emprise non bornée par une règle lue\*\* : l’emprise retenue \(4 662 m², soit 99 % du terrain de 4 696 m²\)/);
  const d = allume.donnees as Obj;
  na.equal(d.emprise_non_bornee, true); na.equal(d.emprise_part_terrain_pct, 99);
  // Aucun chiffre corrigé : SDP, SHAB et logements identiques.
  for (const k of ['sdp_m2', 'shab_m2', 'logements']) na.equal(d[k], (eteint.donnees as Obj)[k], k);
  const { emprise_non_bornee: _a, emprise_part_terrain_pct: _b, emprise_regles_non_lues: _c, ...reste } = d;
  na.deepEqual(reste, eteint.donnees);
});

Deno.test('M06 (Ascain, enveloppe calculée avec CES lu) : garde allumée sans effet', async () => {
  const s = ASCAIN();
  const livres = new Map<string, ResultatModule>([['M01', m01(s)]]);
  livres.set('M03', await executeursReels(options(s)).M03!(ctx(livres as never)));
  const eteint = await executeursReels(options(s, { gardeEmprise: false })).M06!(ctx(livres as never));
  const allume = await executeursReels(options(s, { gardeEmprise: true })).M06!(ctx(livres as never));
  na.deepEqual(allume, eteint);
});
