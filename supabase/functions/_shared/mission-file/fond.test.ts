// PARCOURS-ASYNC-1 — mission de fond contre le FAUX client Supabase (mission-carte/__outils__/baseFictive.ts : aucune
// base, aucun réseau) : interrupteur éteint = aucune lecture ; lancement depuis le chat puis tranches de la route
// planifiée ; tenue exclusive d'une tranche (compare-and-set) ; bail toujours reposé (le tick ne clôt pas une mission
// qui avance) ; publication unique des blocs de fin ; débit = devis, une fois par module. Exécutants SIMULÉS.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/fond.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../billing/catalogue.ts';
import { devisDeSelection, type ValidationMission } from '../mission-carte/configurateur.ts';
import type { Executeurs, ResultatModule } from '../mission-carte/execution.ts';
import { BaseFictive } from '../mission-carte/__outils__/baseFictive.ts';
import { PortFacturationSupabase, TRAVAILLEUR_MISSION_CARTE, type ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { avancerMissionsDeFond, lancerMissionDeFond, missionAsyncActive, type IssueFond } from './fond.ts';
import { CLE_POINT } from './point.ts';
import { TENUE_LIBRE, finDeTenue, prendreTenue } from './supabase.ts';
import type { EtatTravail, ExecuteurLong } from './tranche.ts';

const T0 = Date.UTC(2026, 11, 9, 10, 0, 0);
const U = '00000000-0000-4000-8000-00000000f0d0';
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M06'];
const devis = () => devisDeSelection(SEL, { maintenant: T0 });
const validation = (d = devis()): ValidationMission =>
  ({ missionId: 'mc-fond-db', selection: SEL, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: 'ADRESSE DE TEST' });
const resultat = (code: string): ResultatModule => ({ blocs: [{ type: 'texte', markdown: `Résultat de test ${code}` }], artefacts: [`test:${code}`], donnees: { code } });
const ALLUME = (k: string) => (k === 'COPILOT_MISSION_ASYNC' ? 'actif' : undefined);
const ETEINT = (_k: string) => undefined;

/** Client de test : BaseFictive + les deux filtres de la mission de fond (chemin jsonb à deux niveaux, `is null`). */
function client(db: BaseFictive): ClientMissionCarte {
  return {
    rpc: (fn, a) => db.rpc(fn, a),
    from(t: string) {
      const q = db.from(t);
      const post: Array<(l: Record<string, unknown>) => boolean> = [];
      const enveloppe: Record<string, unknown> = {
        select: () => enveloppe, order: (c: string) => { q.order(c); return enveloppe; }, limit: (n: number) => { q.limit(n); return enveloppe; },
        single: () => { q.single(); return enveloppe; }, maybeSingle: () => { q.maybeSingle(); return enveloppe; },
        update: (v: Record<string, unknown>) => { q.update(v); return enveloppe; }, insert: (v: Record<string, unknown>) => { q.insert(v); return enveloppe; },
        is: (c: string, v: unknown) => { q.eq(c, v ?? undefined); return enveloppe; },
        eq: (c: string, v: unknown) => {
          const m = /^(\w+)->(\w+)->>(\w+)$/.exec(c);
          if (m) post.push((l) => String(((l[m[1]] as Record<string, Record<string, unknown>> | undefined)?.[m[2]] ?? {})[m[3]] ?? '') === v);
          else q.eq(c, v);
          return enveloppe;
        },
        then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => q.then((r) => {
          if (post.length && Array.isArray(r.data)) return ok({ ...r, data: (r.data as Record<string, unknown>[]).filter((l) => post.every((f) => f(l))) });
          return ok(r);
        }, ko),
      };
      return enveloppe;
    },
  };
}

function fileMoteur() {
  const f = { statut: 'en_attente' as EtatTravail['statut'], enfiles: 0 };
  const long: ExecuteurLong = {
    enfiler: () => { f.enfiles += 1; return Promise.resolve({ travailId: 'travail-test' }); },
    lire: () => Promise.resolve({ statut: f.statut, resultat: f.statut === 'termine' ? { test: true } : null }),
    finaliser: () => Promise.resolve(resultat('M03')),
  };
  return { f, long };
}

test('interrupteur COPILOT_MISSION_ASYNC ÉTEINT par défaut : aucune lecture de la base, rien ne bouge', async () => {
  assert.equal(missionAsyncActive(ETEINT), false);
  assert.equal(missionAsyncActive((k) => (k === 'COPILOT_MISSION_ASYNC' ? 'oui' : undefined)), false, 'seule la valeur « actif » allume');
  const interdit = { from: () => { throw new Error('lecture interdite'); }, rpc: () => { throw new Error('appel interdit'); } } as unknown as ClientMissionCarte;
  const b = await avancerMissionsDeFond({ db: interdit, lire: ETEINT, construire: () => { throw new Error('jamais'); } });
  assert.deepEqual(b, { eteint: true, avancees: [], tenues: [], erreurs: [] });
});

test('lancement depuis le chat puis tranches planifiées : en attente du moteur, tenue exclusive, bail reposé, clôture et publication uniques', async () => {
  let t = T0;
  const h = () => t;
  const base = new BaseFictive({ soldes: { [U]: 3000 }, maintenant: h });
  const db = client(base);
  const { f, long } = fileMoteur();
  const appels: Record<string, number> = {};
  const compte = (c: string) => () => { appels[c] = (appels[c] ?? 0) + 1; return Promise.resolve(resultat(c)); };
  const executeurs: Executeurs = { M01: compte('M01'), M04: compte('M04'), M06: compte('M06') };
  const construction = { executeurs, longs: { M03: long } };
  const d = devis();

  // Chat : réservation + première tranche → M01 livré, M03 en file, M04 livré, M06 à suivre ; la main est rendue.
  const port = new PortFacturationSupabase(db, { userId: U, cleMission: 'mc-fond-db', objectif: 'Mission de test', adresse: 'ADRESSE DE TEST', horloge: h });
  const i1 = await lancerMissionDeFond({ db, port, validation: validation(d), devis: d, construction, horloge: h });
  assert.equal(i1.rapport.statut, 'a_suivre');
  const m = base.missions[0];
  assert.equal(m.statut, 'en_cours');
  assert.equal(m.worker, TENUE_LIBRE, 'tenue rendue à la route de fond');
  assert.ok(Date.parse(String(m.bail_jusqu_a)) >= t + 14 * 60_000, 'bail à +15 min : le tick ne clôt pas la mission');
  assert.equal((m.etat as Record<string, Record<string, unknown>>)[CLE_POINT].async, true);
  assert.deepEqual(i1.etats.map((e) => `${e.code}:${e.etat}`), ['M01:fait', 'M03:en_cours', 'M04:fait', 'M06:en_attente']);
  assert.equal(i1.blocs[0].type, 'progression_taches');

  // Interrupteur éteint : la route ne touche à rien.
  const n = base.appels.length;
  assert.equal((await avancerMissionsDeFond({ db, lire: ETEINT, horloge: h, construire: () => construction })).eteint, true);
  assert.equal(base.appels.length, n);

  // Route planifiée : moteur pas encore là → « en attente du moteur » ; rien de débité pour M03.
  t += 60_000;
  const publies: IssueFond[] = [];
  const publier = (_m: unknown, i: IssueFond) => { publies.push(i); return Promise.resolve(); };
  const b2 = await avancerMissionsDeFond({ db, lire: ALLUME, horloge: h, construire: () => construction, publier, porteur: 'test' });
  assert.deepEqual(b2.erreurs, []);
  assert.deepEqual(b2.avancees, [{ id: m.id, statut: 'a_suivre' }]);
  assert.equal(m.worker, TENUE_LIBRE);
  assert.ok(Date.parse(String(m.bail_jusqu_a)) > t);
  const point2 = (m.etat as Record<string, Record<string, Record<string, Record<string, unknown>>>>)[CLE_POINT];
  assert.equal((point2.modules.M03.travail as Record<string, unknown>).etat, 'attente_moteur');
  assert.equal(publies.length, 0, 'rien de publié tant que la mission avance sans question');

  // Une autre tranche tient la mission (tenue non expirée) : elle n'est pas prise une seconde fois.
  const tenue = await prendreTenue(db, { id: String(m.id), worker: String(m.worker), bail_jusqu_a: String(m.bail_jusqu_a) }, 'autre', t);
  assert.ok(tenue && tenue.startsWith('mission-file:autre:'));
  t += 10_000;
  const b3 = await avancerMissionsDeFond({ db, lire: ALLUME, horloge: h, construire: () => construction, publier });
  assert.deepEqual(b3.tenues, [m.id]);
  assert.deepEqual(b3.avancees, []);
  // … puis la tranche qui la tenait est coupée : sa tenue expire (170 s) et la mission est reprise.
  t += 200_000;
  f.statut = 'termine';
  const b4 = await avancerMissionsDeFond({ db, lire: ALLUME, horloge: h, construire: () => construction, publier });
  assert.deepEqual(b4.avancees, [{ id: m.id, statut: 'terminee' }]);
  assert.equal(m.statut, 'terminee');
  assert.equal(publies.length, 1, 'récapitulatif publié une seule fois');
  const textes = publies[0].blocs.filter((x) => x.type === 'texte').map((x) => (x as { markdown: string }).markdown).join('\n');
  for (const c of ['M01', 'M03', 'M04', 'M06']) assert.match(textes, new RegExp(`Résultat de test ${c}`));
  assert.match(textes, /Récapitulatif de la mission/);
  assert.equal(base.comptes.get(U), 3000 - d.total_jetons, 'débité = devis, une fois');
  assert.ok(base.modules.every((x) => x.statut === 'livre'));
  assert.equal(f.enfiles, 1);
  assert.deepEqual(appels, { M01: 1, M04: 1, M06: 1 });
  // Plus rien à faire : la mission close n'est plus listée.
  const b5 = await avancerMissionsDeFond({ db, lire: ALLUME, horloge: h, construire: () => construction, publier });
  assert.deepEqual([b5.avancees, b5.tenues, publies.length], [[], [], 1]);
});

test('fin de tenue : lue dans `worker` (tranche) ou déduite du bail (chat) ; inconnue sinon', () => {
  assert.equal(finDeTenue(`mission-file:abc:${T0}`, null), T0);
  assert.equal(finDeTenue(TENUE_LIBRE, null), null);
  assert.equal(finDeTenue(TRAVAILLEUR_MISSION_CARTE, new Date(T0 + 15 * 60_000).toISOString()), T0 + 170_000);
  assert.equal(finDeTenue('agent-tick', new Date(T0).toISOString()), null);
});
