// supabase/functions/copilot-chat/agent/fiche-document-1.test.ts
// FICHE-DOCUMENT-1 — fiche de relecture : résumé dans le fil + document à télécharger (COPILOT_FICHE_RELECTURE_DOCUMENT,
// ÉTEINT par défaut). Côté serveur, l'interrupteur ne fait QUE marquer le bloc de la fiche (identifiant) : même texte,
// mêmes données. Synthèses RÉELLES figées (Lyon 3e EM0156, Ascain AP0350), rejeu hors ligne, aucun réseau.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/fiche-document-1.test.ts
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { executeursReels, ficheRelectureDocumentActif, INTERRUPTEUR_FICHE_RELECTURE_DOCUMENT } from './mission-carte-reels.ts';
import { ID_BLOC_FICHE_DOCUMENT, VERSION_FICHE_RELECTURE } from '../../_shared/urbanisme/ficheRelecture.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { validerBloc } from '../../_shared/conversation/blocs.ts';
import type { ContexteExecution, ResultatModule } from '../../_shared/mission-carte/execution.ts';

type Obj = Record<string, unknown>;
const ICI = dirname(fileURLToPath(import.meta.url));
const synthese = (nom: string): Obj => (JSON.parse(readFileSync(join(ICI, '../../_shared/urbanisme/fixtures/parcours-integration-2', nom), 'utf8')) as { synthese: Obj }).synthese;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const appeler = (s: Obj) => async (nom: string) => nom === 'synthese_urbanisme'
  ? { status: 'ok', source: 'fixture', data: { ...s, summary: s.message_statut, bloc_affichage: blocContraintes(s as never) } }
  : { status: 'error', source: 'test', message: `outil ${nom} non rejoué` };
const m01 = (s: Obj): ResultatModule => ({ blocs: [], artefacts: [], donnees: { idu: obj(s.parcelle).idu, lat: 45.76, lng: 4.86, code_insee: '69383', contenance_m2: obj(s.parcelle).surface_m2, commune: 'LYON', adresse: 'essai' } });
const ctx = (s: Obj): ContexteExecution =>
  ({ ligne: { code: 'M03' }, livres: new Map([['M01', m01(s)]]), montrerPartiel: async () => {} }) as unknown as ContexteExecution;
const options = (s: Obj, o: Obj = {}) => ({ appeler: appeler(s) as never, adresse: 'essai', urbaChiffres: false, plafondSaisi: false, m06Question: false, ...o });
const m03 = (s: Obj, o: Obj) => executeursReels(options(s, o)).M03!(ctx(s));
const CAS: [string, () => Obj][] = [['Lyon 3e EM0156', () => synthese('synthese-lyon-EM0156.json')], ['Ascain AP0350', () => synthese('synthese-ascain-AP0350.json')]];

Deno.test('interrupteur document : seule la valeur exacte « actif » allume ; absent = éteint', () => {
  na.equal(INTERRUPTEUR_FICHE_RELECTURE_DOCUMENT, 'COPILOT_FICHE_RELECTURE_DOCUMENT');
  na.equal(ficheRelectureDocumentActif(() => undefined), false);
  na.equal(ficheRelectureDocumentActif(() => 'oui'), false);
  na.equal(ficheRelectureDocumentActif(() => 'ACTIF'), false);
  na.equal(ficheRelectureDocumentActif((k) => (k === 'COPILOT_FICHE_RELECTURE_DOCUMENT' ? 'actif' : undefined)), true);
  na.equal(ID_BLOC_FICHE_DOCUMENT, `${VERSION_FICHE_RELECTURE}-document`);
});

Deno.test('éteint = identique : interrupteur absent ou éteint → sortie de M03 strictement identique (fiche allumée ou non)', async () => {
  for (const [nom, s] of CAS) {
    for (const fiche of [false, true]) {
      const avant = await m03(s(), { ficheRelecture: fiche });
      na.deepEqual(await m03(s(), { ficheRelecture: fiche, ficheDocument: false }), avant, `${nom}, fiche ${fiche}`);
      // Aucun bloc ne porte l'identifiant du document.
      na.ok(avant.blocs.every((b) => (b as unknown as Obj).id !== ID_BLOC_FICHE_DOCUMENT), nom);
    }
  }
});

Deno.test('document allumé SANS la fiche : aucun effet (pas de fiche, pas d’identifiant)', async () => {
  for (const [nom, s] of CAS) na.deepEqual(await m03(s(), { ficheRelecture: false, ficheDocument: true }), await m03(s(), { ficheRelecture: false }), nom);
});

Deno.test('allumé : MÊME texte de fiche, seul l’identifiant est ajouté ; données et autres blocs inchangés ; bloc valide', async () => {
  for (const [nom, s] of CAS) {
    const avant = await m03(s(), { ficheRelecture: true });
    const apres = await m03(s(), { ficheRelecture: true, ficheDocument: true });
    na.deepEqual(apres.donnees, avant.donnees, nom);
    na.deepEqual(apres.artefacts, avant.artefacts, nom);
    na.equal(apres.blocs.length, avant.blocs.length, nom);
    const marques = apres.blocs.map((b, i) => [i, b] as const).filter(([, b]) => (b as unknown as Obj).id === ID_BLOC_FICHE_DOCUMENT);
    na.equal(marques.length, 1, nom);
    const [i, bloc] = marques[0];
    const { id: _id, ...sansId } = bloc as unknown as Obj;
    na.deepEqual(sansId, avant.blocs[i], `${nom} : le bloc marqué = le bloc d'avant + identifiant`);
    na.match(String((bloc as unknown as Obj).markdown), /^### Fiche de relecture — synthèse d’urbanisme/);
    apres.blocs.forEach((b, j) => { if (j !== i) na.deepEqual(b, avant.blocs[j]); });
    // Le validateur de blocs du chat accepte l'identifiant (il garde `id`).
    const v = validerBloc(bloc);
    na.equal(v.erreur, null, nom);
    na.equal((v.bloc as unknown as Obj).id, ID_BLOC_FICHE_DOCUMENT, nom);
  }
});
