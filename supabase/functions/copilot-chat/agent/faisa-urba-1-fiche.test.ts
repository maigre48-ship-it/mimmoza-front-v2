// supabase/functions/copilot-chat/agent/faisa-urba-1-fiche.test.ts
// FAISA-URBA-1 (U8) — fiche de relecture professionnelle de la synthèse d'urbanisme (COPILOT_URBA_FICHE_RELECTURE,
// ÉTEINT par défaut). Synthèses RÉELLES figées (rejeu hors ligne,
// fixtures parcours-integration-2 : Lyon 3e EM0156, Ascain AP0350). Aucun réseau, aucun modèle, aucune dépense.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/faisa-urba-1-fiche.test.ts
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { executeursReels, ficheRelectureActif } from './mission-carte-reels.ts';
import { ficheRelecture, lienPage } from '../../_shared/urbanisme/ficheRelecture.ts';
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


Deno.test('interrupteur fiche : seule la valeur exacte « actif » allume ; absent = éteint', () => {
  na.equal(ficheRelectureActif(() => undefined), false);
  na.equal(ficheRelectureActif(() => 'oui'), false);
  na.equal(ficheRelectureActif((k) => (k === 'COPILOT_URBA_FICHE_RELECTURE' ? 'actif' : undefined)), true);
});

Deno.test('fiche (Lyon 3e, RÉEL) : hauteur et emprise non lues → bloquantes ; hauteur au plan → lien vers la carte du Géoportail', () => {
  const s = LYON();
  const f = ficheRelecture(s);
  na.deepEqual(f.bloquants, ['Hauteur maximale ou nombre de niveaux', 'Emprise au sol maximale']);
  const h = f.points.find((p) => p.categorie === 'non_resolu' && p.sujet === 'Hauteur maximale')!;
  na.equal(h.bloquant_chiffrage, true);
  na.equal(h.lien, obj(s.document).lien_carte_gpu);
  const e = f.points.find((p) => p.categorie === 'non_resolu' && p.sujet === 'Emprise au sol maximale')!;
  na.equal(e.bloquant_chiffrage, true);
  na.equal(e.lien, `${obj(s.document).url_reglement}#page=410`);
  // Règles lues : article, page, lien direct, case de visa vide.
  const r1 = f.points.find((p) => p.id === 'R1')!;
  na.equal(r1.retenu, '0 m (à l’alignement)'); na.match(r1.source ?? '', /p\. 405/); na.match(r1.lien ?? '', /#page=405$/);
  na.match(f.markdown, /\| R1 \|.*\| ☐ \|/);
  na.match(f.markdown, /Bloque le chiffrage/);
  // Le PPRI non vérifié n'est listé qu'une fois (points non résolus), pas répété dans les risques.
  na.equal(f.points.filter((p) => /^Plan de prévention du risque inondation \(PPRI\)/.test(p.sujet)).length, 1);
});

Deno.test('fiche (Ascain, RÉEL) : hauteur et emprise lues → aucun bloquant, chaque règle reste à valider', () => {
  const f = ficheRelecture(ASCAIN());
  na.deepEqual(f.bloquants, []);
  na.match(f.markdown, /Hauteur \(ou niveaux\) et emprise lues/);
  const h = f.points.find((p) => p.categorie === 'regle' && /^Hauteur maximale/.test(p.sujet))!;
  na.match(h.retenu ?? '', /^7 m/);
  na.ok(f.points.filter((p) => p.categorie === 'regle').every((p) => p.a_verifier.length > 10));
  na.ok(f.points.some((p) => p.categorie === 'enveloppe' && /1188 m² de surface de plancher BRUTE/.test(p.retenu ?? '')));
});

Deno.test('fiche : honnêteté — mention « à valider par un professionnel », jamais « conforme », tableau Markdown sans « | » parasite', () => {
  for (const s of [LYON(), ASCAIN()]) {
    const f = ficheRelecture(s);
    na.match(f.markdown, /à valider par un professionnel/);
    na.match(f.markdown, /ne déclare aucune conformité/);
    na.doesNotMatch(f.markdown.replace(/ne déclare aucune conformité/g, ''), RE_CONFORME);
    for (const ligne of f.markdown.split('\n').filter((l) => /^\| [RNEKD]\d/.test(l))) na.equal(ligne.split(' | ').length, 6, ligne);
  }
});

Deno.test('fiche : synthèse vide ou inattendue → fiche minimale, sans exception ni valeur inventée', () => {
  const f = ficheRelecture(null);
  na.deepEqual(f.bloquants, ['Hauteur maximale ou nombre de niveaux', 'Emprise au sol maximale']);
  na.equal(f.points.length, 1); na.equal(f.points[0].categorie, 'document');
  na.equal(lienPage(null, 3), null); na.equal(lienPage('https://x/r.pdf#page=2', 7), 'https://x/r.pdf#page=7');
});

Deno.test('M03 éteint : aucun bloc ni champ de fiche (sortie d’avant) ; allumé : bloc fiche + résumé dans les données', async () => {
  const s = LYON();
  const livres = new Map([['M01', m01(s)]]);
  const eteint = await executeursReels(options(s, { ficheRelecture: false })).M03!(ctx(livres as never));
  const defaut = await executeursReels(options(s)).M03!(ctx(livres as never));
  na.deepEqual(defaut, eteint, 'interrupteur absent de l’environnement = éteint');
  na.doesNotMatch(md(eteint), /Fiche de relecture/);
  na.equal((eteint.donnees as Obj).fiche_relecture, undefined);
  const allume = await executeursReels(options(s, { ficheRelecture: true })).M03!(ctx(livres as never));
  na.equal(allume.blocs.length, eteint.blocs.length + 1);
  na.match(md(allume), /### Fiche de relecture — synthèse d’urbanisme 69383000EM0156, LYON/);
  const fr = (allume.donnees as Obj).fiche_relecture as Obj;
  na.deepEqual(fr.bloquants, ['Hauteur maximale ou nombre de niveaux', 'Emprise au sol maximale']);
  // Le reste des données est identique à la sortie éteinte.
  const { fiche_relecture: _f, ...reste } = allume.donnees as Obj;
  na.deepEqual(reste, eteint.donnees);
});
