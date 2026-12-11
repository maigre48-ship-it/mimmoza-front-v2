// supabase/functions/_shared/mission-file/pontM07Atelier.test.ts
// =============================================================================
// PONT-M07-ATELIER-1 (décision D-FPA-4) — à la finalisation de M07, la maquette du moteur (projet Studio `.mstudio.json`
// du résultat `dossier-projet` v2) devient une version de l'Atelier 3D (origine « generation ») dans la conception fille
// de la mission ; interrupteur COPILOT_M07_VERSION_ATELIER (éteint : rien ne change).
// Données : chaîne Ascain AP0350 de missionM07.test.ts (sorties réelles figées) ; moteur SIMULÉ = sortie réelle figée de
// PARCOURS-MOTEUR-1 (contrat v1) + champ `studio` RÉEL du moteur pont-m07-atelier-studio-1 (métriques, conformité, règles,
// résumé : __fixtures__/pont-m07-atelier-1) dont le TEXTE `.mstudio.json` est remplacé par un petit projet Studio SIMULÉ
// (le vrai pèse 2,16 Mo ; empreinte et taille recalculées sur le texte simulé). Stockage et trigger des versions :
// EN MÉMOIRE (mêmes règles que la migration 20261031 : n = dernier + 1, sinon 23505). Aucun réseau, base ni modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/pontM07Atelier.test.ts
// =============================================================================
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../billing/catalogue.ts';
import { grilleM07 } from '../billing/grille-m07.ts';
import { devisDeSelection, type ValidationMission } from '../mission-carte/configurateur.ts';
import { PortFacturationMemoire, type ContexteExecution, type Executeurs, type ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import type { Bloc } from '../conversation/blocs.ts';
import type { SortiesMission } from '../projet/pontMission.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Journal, type Tables } from './__outils__/tablesFictives.ts';
import { identiteDeMission } from './identite.ts';
import { executeurDossierProjet } from './dossierMoteur.ts';
import { lirePoint, nouveauPoint, type PointMission } from './point.ts';
import { lirePont } from './pontProjet.ts';
import { avancerTranche, type DepotPoint } from './tranche.ts';
import { BUCKET_CONCEPTION, INTERRUPTEUR_M07_VERSION_ATELIER, projetStudioDuResultat } from './pontAtelier.ts';
import { modeleDuProprietaire } from '../rendu/fileStudioServeur.ts';
import { prealableM07 } from '../../copilot-chat/agent/mission-m07.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
const MOTEUR_FIGE = JSON.parse(readFileSync(new URL('./__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const STUDIO_REEL = (JSON.parse(readFileSync(new URL('./__fixtures__/pont-m07-atelier-1/studio-ascain-sans-texte.json', import.meta.url), 'utf8')) as { studio: Record<string, unknown> }).studio;
const A = '00000000-0000-4000-8000-0000000000aa';
const M = '00000000-0000-4000-8000-00000000a7a7';
const CONV = '00000000-0000-4000-8000-00000000c7a7';
const PROJET = '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2b7a7a';
const CLE = 'mc-ascain-pont-m07-atelier';
const ADRESSE = 'Parcelle 64065000AP0350, Ascain (essai PARCOURS-COMPLET-1)';
const T0 = Date.UTC(2026, 11, 11, 14, 0, 0);
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'];
const BASE: Record<string, string> = {
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1',
  COPILOT_URBA_CHIFFRES: 'actif', COPILOT_MISSION_FOND_SECRET: 'x'.repeat(40),
};
const lireAvec = (pont: string | undefined) => (k: string) => (k === INTERRUPTEUR_M07_VERSION_ATELIER ? pont : BASE[k]);
const sha = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex');

/** Petit projet Studio SIMULÉ (racine `app` du format) ; le vrai texte du moteur pèse 2,16 Mo. */
const TEXTE_SIMULE = JSON.stringify({ app: 'mimmozia-studio', version: 5, nom: 'Immeuble — 16 logements R+1 (projet SIMULÉ pour le test)' });
/** Résultat du moteur en contrat v2 : sortie figée v1 + `studio` réel (texte simulé, empreinte et taille recalculées). */
function resultatV2(o: { texte?: string; sha256?: string } = {}): Record<string, unknown> {
  const r = JSON.parse(JSON.stringify(MOTEUR_FIGE)) as { donnees: { dossierProjet: Record<string, unknown> } };
  const texte = o.texte ?? TEXTE_SIMULE;
  r.donnees.dossierProjet = { ...r.donnees.dossierProjet, version: 2, studio: { ...STUDIO_REEL, texte, octets: Buffer.byteLength(texte, 'utf8'), sha256: o.sha256 ?? sha(texte) } };
  return r as unknown as Record<string, unknown>;
}

/** Base en mémoire : tables (faux client du dossier), Project Core, stockage, trigger des versions (migration 20261031). */
function monde(o: { couperPontApresVersion?: boolean } = {}) {
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: {} }], moteur_jobs: [], agent_conceptions: [], agent_conception_versions: [] };
  const journal: Journal = { appels: [] };
  const base = nouvelleBase();
  const tf = clientFictif(t, journal);
  const fc = fauxClient(base, A);
  const objets = new Map<string, string>();
  let coupure = o.couperPontApresVersion === true;
  const refus = (error: { code: string; message: string }) => {
    const q: Record<string, unknown> = {};
    for (const k of ['select', 'single', 'maybeSingle', 'eq', 'limit']) q[k] = () => q;
    q.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: null, error }).then(ok);
    return q;
  };
  const db = {
    rpc: tf.rpc,
    from: (n: string) => {
      if (['projects', 'projet_versions', 'projet_jalons'].includes(n)) return fc.from(n);
      const q = tf.from(n) as Record<string, unknown>;
      if (n === 'agent_conception_versions') {
        const inserer = q.insert as (v: Record<string, unknown>) => unknown;
        q.insert = (v: Record<string, unknown>) => {
          // Trigger _agent_conception_versions_proteger / _apres : propriétaire, n = dernier + 1, version_courante.
          const c = t.agent_conceptions.find((x) => x.id === v.conception_id);
          if (!c || c.user_id !== v.user_id) return refus({ code: '42501', message: 'Conception introuvable.' });
          const dernier = Math.max(0, ...t.agent_conception_versions.filter((x) => x.conception_id === v.conception_id).map((x) => Number(x.n)));
          if (v.n !== dernier + 1) return refus({ code: '23505', message: `Numéro de version attendu : ${dernier + 1}` });
          const ref = String(v.modele_ref);
          assert.match(ref, new RegExp(`^${A}/${String(v.conception_id)}/modele-v${String(v.n)}(-[a-f0-9]{8})?\\.mstudio\\.json$`), 'contrainte modele_ref_check');
          assert.ok(['generation', 'modification_clic', 'modification_texte', 'plan_relu'].includes(String(v.origine)), 'contrainte origine');
          c.version_courante = Math.max(Number(c.version_courante ?? 0), Number(v.n));
          return inserer({ ...v, cree_le: new Date(T0 + Number(v.n)).toISOString() });
        };
      }
      if (n === 'agent_missions' && coupure && t.agent_conception_versions.length > 0) {
        // Coupure SIMULÉE entre l'insertion de la version et l'écriture du pont (une fois).
        const maj = q.update as (v: Record<string, unknown>) => unknown;
        q.update = (v: Record<string, unknown>) => { if (JSON.stringify(v).includes('versionAtelier')) { coupure = false; throw new Error('coupure simulée du serveur'); } return maj(v); };
      }
      return q;
    },
    storage: {
      from: (seau: string) => ({
        upload: async (chemin: string, corps: Blob, opt: { upsert: boolean }) => {
          journal.appels.push(`storage.${seau}.upload`);
          const cle = `${seau}/${chemin}`;
          if (objets.has(cle) && !opt.upsert) return { error: { statusCode: '409', message: 'The resource already exists' } };
          objets.set(cle, await corps.text());
          return { error: null };
        },
      }),
    },
  } as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE } as never });
  return { t, db, identite, objets, journal };
}

function rejeu(): Executeurs {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const ex: Executeurs = {};
  for (const code of ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'] as CodeModule[]) {
    ex[code] = () => Promise.resolve({
      blocs: code === 'M03' ? [URBA.bloc as unknown as Bloc] : [{ type: 'texte', markdown: `Sortie réelle figée de l’essai PARCOURS-COMPLET-1 — ${code}` } as Bloc],
      artefacts: [`fixture:parcours-complet-1:${code}`],
      donnees: code === 'M03' ? { ...d.M03, chiffres: URBA.synthese.chiffres } : (d[code] ?? {}),
    } satisfies ResultatModule);
  }
  return ex;
}

class DepotMemoire implements DepotPoint {
  json: string | null = null;
  lire(): Promise<PointMission | null> { return Promise.resolve(this.json ? lirePoint({ mission_file: JSON.parse(this.json) }) : null); }
  ecrire(json: string): Promise<void> { this.json = json; return Promise.resolve(); }
}

/** Chaîne Ascain en tâche de fond : tranche 1 (dépôt du travail), le moteur SIMULÉ finit, tranche 2 (finalisation), tranche 3. */
async function chaine(o: { pont: string | undefined; resultat: Record<string, unknown> | null; statut?: 'termine' | 'echec' }) {
  const w = monde();
  let now = T0;
  const horloge = () => now;
  const devis = devisDeSelection(SEL, { maintenant: T0, grille: grilleM07() });
  const validation: ValidationMission = { missionId: CLE, selection: SEL, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(5000, horloge);
  const depot = new DepotMemoire();
  const long = executeurDossierProjet({ db: w.db, identite: w.identite, lire: lireAvec(o.pont), horloge, nouvelUuid: () => PROJET });
  const commun = { port, depot, executeurs: rejeu(), longs: { M07: long }, prealables: { M07: prealableM07 }, horloge, budgetMs: 3_600_000 };
  const r1 = await avancerTranche({ ...commun, point: nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T0 }), lancement: { validation } });
  assert.equal(r1.rapport.statut, 'a_suivre', r1.point.journal.join('\n'));
  const job = w.t.moteur_jobs[0];
  job.statut = o.statut ?? 'termine';
  if (o.statut === 'echec') job.erreur = 'Le chiffrage n’a pas abouti (panne SIMULÉE du moteur).';
  job.resultat = o.resultat ? JSON.parse(JSON.stringify(o.resultat)) : null;
  now = T0 + 120_000;
  const r2 = await avancerTranche({ ...commun, point: (await depot.lire())! });
  const p2 = (await depot.lire())!;
  now = T0 + 240_000;
  await avancerTranche({ ...commun, point: (await depot.lire())! }); // tranche de plus (reprise en double) : rien ne change
  return { w, port, r2, p2, p3: (await depot.lire())!, pont: await lirePont(w.db, w.identite) };
}

/**
 * Lecture du devis de M15 / M14 SIMULÉE : MÊMES requêtes que `listerVersionsAtelier` (branche film-pont-atelier-1,
 * cbd1031d, _shared/mission-file/versionsAtelier.ts, l. 62–92), absente de la base de cette branche (raccord : journal § 5).
 */
async function listerVersionsAtelierSimule(db: ClientMissionCarte, userId: string, conversationId: string) {
  const m = await db.from('agent_missions').select('id').eq('user_id', userId).eq('conversation_id', conversationId).limit(100);
  const missions = ((m.data ?? []) as { id: string }[]).map((x) => x.id);
  // `.neq('statut', 'archive')` du vrai code : filtré ici après lecture (le faux client n'a pas `neq`).
  const [parMission, parOrigine] = await Promise.all([
    db.from('agent_conceptions').select('id, idu, commune, statut').eq('user_id', userId).in('mission_id', missions).limit(50),
    db.from('agent_conceptions').select('id, idu, commune, statut').eq('user_id', userId).in('mission_origine_id', missions).limit(50),
  ]);
  const conceptions = new Set(([...(parMission.data ?? []), ...(parOrigine.data ?? [])] as { id: string; statut?: string }[]).filter((c) => c.statut !== 'archive').map((c) => c.id));
  const v = await db.from('agent_conception_versions').select('conception_id, n, modele_ref, cree_le, resume').eq('user_id', userId)
    .in('conception_id', [...conceptions]).order('cree_le', { ascending: false }).limit(20); // `.not('modele_ref', 'is', null)` : filtré ci-dessous
  return ((v.data ?? []) as { conception_id: string; n: number; modele_ref: string; resume: string }[])
    .filter((l) => l.modele_ref !== null && conceptions.has(l.conception_id) && modeleDuProprietaire(l.modele_ref, userId));
}

test('allumé : M07 finalisé → UNE version de l’Atelier (origine « generation ») dans la conception fille, fichier dans le dossier du propriétaire, lue comme par listerVersionsAtelier', async () => {
  const x = await chaine({ pont: 'actif', resultat: resultatV2() });
  assert.equal(x.r2.rapport.statut, 'terminee');
  assert.equal(x.port.etat('M07')?.statut, 'livre');
  const t = x.w.t;
  assert.equal(t.agent_conceptions.length, 1, 'conception fille de la mission');
  const c = t.agent_conceptions[0];
  assert.equal(c.mission_origine_id, M);
  assert.equal(t.agent_conception_versions.length, 1, 'une seule version, même après une tranche de plus');
  const v = t.agent_conception_versions[0];
  const suffixe = sha(TEXTE_SIMULE).slice(0, 8);
  assert.equal(v.modele_ref, `${A}/${c.id}/modele-v1-${suffixe}.mstudio.json`);
  assert.equal(v.n, 1);
  assert.equal(v.user_id, A);
  assert.equal(v.origine, 'generation');
  assert.equal(v.bilan, null, 'aucun bilan recopié');
  assert.deepEqual(v.metriques, STUDIO_REEL.metriques, 'métriques du Studio, relues sans changement');
  assert.deepEqual(v.conformite, STUDIO_REEL.conformite);
  assert.equal(v.resume, STUDIO_REEL.resume);
  assert.equal(c.version_courante, 1);
  // Fichier déposé = texte EXACT du moteur, dans le seau de l'Atelier.
  assert.deepEqual([...x.w.objets.keys()], [`${BUCKET_CONCEPTION}/${String(v.modele_ref)}`]);
  assert.equal(x.w.objets.get(`${BUCKET_CONCEPTION}/${String(v.modele_ref)}`), TEXTE_SIMULE);
  // Pont et données de M07.
  assert.deepEqual(x.pont.versionAtelier, { conceptionId: c.id, n: 1, modeleRef: v.modele_ref, sha256: sha(TEXTE_SIMULE) });
  const d = x.p3.modules.M07!.resultat!.donnees as Record<string, unknown>;
  assert.deepEqual(d.version_atelier, { conception_id: c.id, n: 1, modele_ref: v.modele_ref, origine: 'generation', sha256: sha(TEXTE_SIMULE) });
  // Lecture du devis de M15 / M14 (requêtes de listerVersionsAtelier) : la version est proposée.
  const lues = await listerVersionsAtelierSimule(x.w.db, A, CONV);
  assert.deepEqual(lues.map((l) => `${l.conception_id}#${l.n}`), [`${String(c.id)}#1`]);
  assert.ok(modeleDuProprietaire(v.modele_ref, A), 'chemin accepté par le worker du film (portStudioServeur)');
});

test('reprise : finalisation rejouée (point non sauvé) et coupure entre l’insertion et le pont → toujours UNE version, même fichier', async () => {
  for (const couper of [false, true]) {
    const w = monde({ couperPontApresVersion: couper });
    const d = ECLN.donnees as Record<string, Record<string, unknown>>;
    const livres = new Map<CodeModule, ResultatModule>((['M01', 'M03', 'M04', 'M05', 'M06', 'M13'] as CodeModule[]).map((k) => [k, { blocs: [], artefacts: [`fixture:${k}`], donnees: d[k] ?? {} }]));
    const long = executeurDossierProjet({ db: w.db, identite: w.identite, lire: lireAvec('actif'), horloge: () => T0, nouvelUuid: () => PROJET });
    const c = { livres } as unknown as ContexteExecution;
    const r1 = await long.finaliser(resultatV2(), c);
    const r2 = await long.finaliser(resultatV2(), c);
    const r3 = await long.finaliser(resultatV2(), c);
    assert.equal(w.t.agent_conception_versions.length, 1, `une seule version (coupure : ${couper})`);
    assert.equal(w.objets.size, 1);
    const attendu = { conception_id: w.t.agent_conceptions[0].id, n: 1, modele_ref: w.t.agent_conception_versions[0].modele_ref, origine: 'generation', sha256: sha(TEXTE_SIMULE) };
    if (couper) {
      // 1re finalisation : version insérée, pont non écrit (coupure) → refus noté ; la suivante REPREND la version.
      assert.match(String((r1.donnees as Record<string, unknown>).version_atelier_refus), /coupure simulée/);
    } else assert.deepEqual((r1.donnees as Record<string, unknown>).version_atelier, attendu);
    assert.deepEqual((r2.donnees as Record<string, unknown>).version_atelier, attendu);
    assert.deepEqual((r3.donnees as Record<string, unknown>).version_atelier, attendu);
    assert.equal((await lirePont(w.db, w.identite)).versionAtelier?.n, 1);
  }
});

test('pas d’écriture : moteur en échec ; résultat sans projet Studio (contrat v1) ; projet à l’empreinte fausse (refus dit)', async () => {
  // Moteur en échec : M07 non livré, aucune version, aucun dépôt.
  const ko = await chaine({ pont: 'actif', resultat: null, statut: 'echec' });
  assert.notEqual(ko.port.etat('M07')?.statut, 'livre');
  assert.equal(ko.w.t.agent_conception_versions.length, 0);
  assert.equal(ko.w.objets.size, 0);
  assert.equal(ko.pont.versionAtelier ?? null, null);
  // Contrat v1 (sortie figée de PARCOURS-MOTEUR-1) : allumé = éteint, à l'octet près, rien d'écrit.
  const v1on = await chaine({ pont: 'actif', resultat: MOTEUR_FIGE });
  const v1off = await chaine({ pont: undefined, resultat: MOTEUR_FIGE });
  assert.equal(v1on.w.t.agent_conception_versions.length, 0);
  assert.equal(v1on.w.objets.size, 0);
  assert.equal(JSON.stringify(v1on.p3.modules.M07), JSON.stringify(v1off.p3.modules.M07));
  assert.equal(JSON.stringify(v1on.p3.emissions), JSON.stringify(v1off.p3.emissions));
  assert.ok(!v1on.w.journal.appels.some((a) => a.startsWith('agent_conception_versions') || a.startsWith('storage')));
  // Empreinte fausse : rien d'écrit, raison dite dans les données de M07 et dans le pont ; M07 reste livré.
  const faux = await chaine({ pont: 'actif', resultat: resultatV2({ sha256: 'f'.repeat(64) }) });
  assert.equal(faux.port.etat('M07')?.statut, 'livre');
  assert.equal(faux.w.t.agent_conception_versions.length, 0);
  assert.equal(faux.w.objets.size, 0);
  assert.equal((faux.p3.modules.M07!.resultat!.donnees as Record<string, unknown>).version_atelier_refus, 'projet Studio : empreinte SHA-256 fausse');
  assert.equal(faux.pont.versionAtelierRefus, 'projet Studio : empreinte SHA-256 fausse');
});

test('éteint : projet Studio présent IGNORÉ — M07, émissions et opérations identiques au résultat v1, aucune lecture ni écriture', async () => {
  const off2 = await chaine({ pont: undefined, resultat: resultatV2() });
  const off1 = await chaine({ pont: undefined, resultat: MOTEUR_FIGE });
  assert.equal(JSON.stringify(off2.p3.modules.M07), JSON.stringify(off1.p3.modules.M07));
  assert.equal(JSON.stringify(off2.p3.emissions), JSON.stringify(off1.p3.emissions));
  assert.equal(JSON.stringify(off2.port.operations), JSON.stringify(off1.port.operations));
  assert.equal(off2.w.t.agent_conception_versions.length, 0);
  assert.ok(!off2.w.journal.appels.some((a) => a.startsWith('agent_conception_versions') || a.startsWith('storage')));
  assert.equal(off2.pont.versionAtelier ?? null, null);
  // Valeur exacte seulement : « oui », « 1 », « Actif » n'allument pas.
  for (const v of ['oui', '1', 'Actif', '']) {
    const x = await chaine({ pont: v, resultat: resultatV2() });
    assert.equal(x.w.t.agent_conception_versions.length, 0, v);
  }
});

test('lecture du projet Studio (pur) : contrat v2 exigé, empreinte, taille, racine « mimmozia-studio », métriques relues', async () => {
  const ok = await projetStudioDuResultat(resultatV2());
  assert.ok('projet' in ok);
  assert.deepEqual(ok.projet.metriques, STUDIO_REEL.metriques);
  assert.equal(ok.projet.conformite.length, 9);
  assert.deepEqual(await projetStudioDuResultat(MOTEUR_FIGE), { absent: 'résultat du moteur sans projet Studio (contrat de résultat version 1)' });
  const autre = JSON.stringify({ app: 'autre' });
  assert.deepEqual(await projetStudioDuResultat(resultatV2({ texte: autre })), { absent: 'projet Studio : ce n’est pas un projet Mimmoza Studio' });
  const r = resultatV2() as { donnees: { dossierProjet: { studio: Record<string, unknown> } } };
  r.donnees.dossierProjet.studio.octets = 1;
  assert.deepEqual(await projetStudioDuResultat(r), { absent: 'projet Studio : taille annoncée fausse' });
  const r2 = resultatV2() as { donnees: { dossierProjet: { studio: Record<string, unknown> } } };
  r2.donnees.dossierProjet.studio.metriques = { sdp_m2: 1190 };
  assert.deepEqual(await projetStudioDuResultat(r2), { absent: 'projet Studio : métriques illisibles' });
});
