// supabase/functions/copilot-chat/agent/mission-multi-parcelles-ui-2.test.ts
// MULTI-PARCELLES-UI-2 — récapitulatif d'avant devis en présentation LISIBLE et choix explicite porté par le
// configurateur (interrupteur COPILOT_MISSION_MULTI_PARCELLES). Sans réseau ni base ni modèle : cadastre FICTIF
// (commune 99101, __fixtures__/unite-fonciere-fictive.ts), zonage FICTIF rendu par un faux outil synthese_urbanisme.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-multi-parcelles-ui-2.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { validerMessageBlocs, type BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import { cadastreFictif, idu } from '../../_shared/mission-carte/__fixtures__/unite-fonciere-fictive.ts';
import { lireReferencesCadastrales as lecteurUnite } from '../../_shared/mission-carte/unite-fonciere.ts';
import { lireReferencesCadastrales } from '../../_shared/mission-carte/references-cadastrales.ts';
import { demandeDuGroupe, enumerer, markdownRecapACorriger, nomsCourts } from '../../_shared/mission-carte/unite-recap-lisible.ts';
import { executerOutilMissionCarte } from './mission-carte.ts';
import { dependancesReelles, recapParcellesAvantDevis, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';

const T0 = Date.UTC(2026, 11, 12, 9, 0, 0);
const U = '00000000-0000-4000-8000-00000000eeee';
const TOUS = { urbanisme: true, risques: true, dvf: true };
const AUTH = { userId: U, authHeader: 'Bearer FICTIF' };
const TROIS = `${idu(1)}, ${idu(2)} et ${idu(3)}`;
const SEPAREES = `${idu(1)}, ${idu(2)} et ${idu(4)}`;

/** Faux outil du chat : seule la lecture légère du zonage répond (zone FICTIVE par parcelle, UC par défaut ; null = non lue). */
function outils(zones: Record<string, string | null> = {}, journal: string[] = [], panne = false): AppelerOutil {
  return (nom, input): Promise<SortieOutilChat> => {
    journal.push(nom);
    if (nom !== 'synthese_urbanisme' || input.lecture !== 'zones_parcelles') return Promise.resolve({ status: 'error', message: `outil inattendu ${nom}` });
    if (panne) return Promise.resolve({ status: 'error', message: 'GPU en panne (FICTIF)' });
    return Promise.resolve({ status: 'ok', data: {
      kind: 'zones_parcelles_v1', date_consultation: '2026-12-12T09:00:00Z',
      zones: (input.parcelles_unite as string[]).map((i) => ({ idu: i, zone: i in zones ? zones[i] : 'UC', document: '99101_PLU_FICTIF', lu: !(i in zones) || zones[i] !== null })),
    } });
  };
}
let n = 0;
const deps = (o: { zones?: Record<string, string | null>; lisible?: boolean; multi?: boolean } = {}, db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 })) => ({
  db, deps: { maintenant: () => T0, nouvelId: () => `mpu2-${++n}`, ...dependancesReelles({
    userId: U, admin: () => db, executer: (nom: string, i: Record<string, unknown>) => outils(o.zones)(nom, i), auth: AUTH, ctx: {}, services: TOUS,
    chercherCadastre: cadastreFictif(), multiParcelles: o.multi ?? true, ...(o.lisible === false ? {} : { recapLisible: true }),
  }) },
});
const blocsDe = (s: { data?: Record<string, unknown> }) => { const r = validerMessageBlocs(s.data?.mimmoza_blocs); assert.deepEqual(r.erreurs, []); return r.message!.blocs; };
const md = (s: { data?: Record<string, unknown> }) => (blocsDe(s)[0] as unknown as { markdown: string }).markdown;
const conf = (s: { data?: Record<string, unknown> }) => blocsDe(s).find((b) => b.type === 'configurateur_mission') as unknown as BlocConfigurateurMission;
const fois = (t: string, motif: string) => t.split(motif).length - 1;
/** Aucune barre verticale hors des lignes de tableau. */
const sansBarreDansLesPhrases = (t: string) => t.split('\n').filter((l) => !l.trim().startsWith('|')).every((l) => !l.includes('|'));

// ── ÉTEINT ───────────────────────────────────────────────────────────────────

test('ÉTEINT : `recapLisible` sans effet — un seul bloc (configurateur), sans `choixUnite`, aucun outil appelé', async () => {
  const journal: string[] = [];
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  const d = { maintenant: () => T0, nouvelId: () => 'mpu2-eteint', ...dependancesReelles({ userId: U, admin: () => db, executer: (nom: string, i: Record<string, unknown>) => outils({ [idu(2)]: 'N' }, journal)(nom, i), auth: AUTH, ctx: {}, services: TOUS, chercherCadastre: cadastreFictif(), multiParcelles: false, recapLisible: true }) };
  const sans = { maintenant: () => T0, nouvelId: () => 'mpu2-eteint', ...dependancesReelles({ userId: U, admin: () => db, executer: (nom: string, i: Record<string, unknown>) => outils({}, journal)(nom, i), auth: AUTH, ctx: {}, services: TOUS, chercherCadastre: cadastreFictif(), multiParcelles: false }) };
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: TROIS }, {}, d);
  const avant = await executerOutilMissionCarte({ operation: 'proposer', adresse: TROIS }, {}, sans);
  assert.deepEqual(blocsDe(p).map((b) => b.type), ['configurateur_mission']);
  assert.deepEqual(p, avant, 'sortie identique à celle d’avant, octet pour octet');
  assert.equal('choixUnite' in conf(p), false);
  assert.deepEqual(journal, []);
});

test('SANS `recapLisible` (interrupteur allumé) : le texte de MULTI-PARCELLES-2 reste produit à l’identique', async () => {
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: TROIS }, {}, deps({ zones: { [idu(2)]: 'N' }, lisible: false }).deps);
  assert.match(md(p), /### Parcelles choisies \(3\)/);
  assert.match(md(p), /Unité à cheval sur 2 zones du PLU\*\* : UC — `99101000ZY0001`, `99101000ZY0003` ; N — `99101000ZY0002`/);
  const direct = await recapParcellesAvantDevis(TROIS, cadastreFictif(), outils({ [idu(2)]: 'N' }));
  assert.equal((direct!.bloc as { markdown: string }).markdown, md(p));
});

// ── Récapitulatif lisible ────────────────────────────────────────────────────

test('LISIBLE, un seul tenant et une zone : un tableau étroit, identifiant complet écrit une seule fois, aucun « | » dans les phrases, aucun choix', async () => {
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: TROIS }, {}, deps().deps);
  const t = md(p);
  assert.match(t, /^### Vos 3 parcelles\n\| Parcelle \| Surface \| Zone du PLU \|\n\|---\|---\|---\|\n\| \*\*ZY 1\*\* \(référence\) \| 1 200 m² \| UC \|\n\| \*\*ZY 2\*\* \| 900 m² \| UC \|\n\| \*\*ZY 3\*\* \| 600 m² \| UC \|\n/);
  for (const i of [1, 2, 3]) assert.equal(fois(t, idu(i)), 1, `${idu(i)} écrit une seule fois`);
  assert.match(t, /\*\*Identifiants cadastraux\*\*\n- ZY 1 : `99101000ZY0001`\n- ZY 2 : `99101000ZY0002`\n- ZY 3 : `99101000ZY0003`/);
  assert.ok(sansBarreDansLesPhrases(t));
  assert.equal(fois(t, '\n|---'), 1, 'un seul tableau');
  assert.ok(t.split('\n').filter((l) => l.startsWith('|')).every((l) => l.length <= 60), 'lignes de tableau courtes (téléphone)');
  assert.match(t, /- Commune : Villefictive \(FICTIF\)/);
  assert.match(t, /- Surface totale : \*\*2 700 m²\*\* \(somme des surfaces cadastrales\)/);
  assert.match(t, /\*\*un seul tenant\*\* d’après les contours du cadastre \(limite commune mesurée : ZY 1 et ZY 2, 30 m ; ZY 2 et ZY 3, 30 m\)/);
  assert.match(t, /zone lue au centre de chaque parcelle, au Géoportail de l’urbanisme, le 12\/12\/2026 \(document 99101_PLU_FICTIF\)/);
  assert.match(t, /Les 3 parcelles sont dans la même zone \(\*\*UC\*\*\) : l’urbanisme, le programme et le bilan seront calculés sur l’ensemble/);
  assert.match(t, /ZY 1 et ZY 3 ne se touchent que par un point/);
  assert.match(t, /même propriétaire .* à valider par un professionnel/);
  assert.match(t, /chaque module est compté une fois/);
  assert.equal(fois(t, 'Source :'), 1);
  assert.doesNotMatch(t, /Votre choix avant de valider/);
  assert.doesNotMatch(t, /\bconforme\b|INSEE|API Carto cadastre \(IGN, PCI\)/i);
  assert.equal('choixUnite' in conf(p), false, 'aucun choix : configurateur d’avant');
  // Le message au modèle et les données de l'outil ne changent pas avec la présentation.
  const ancien = await executerOutilMissionCarte({ operation: 'proposer', adresse: TROIS }, {}, deps({ lisible: false }).deps);
  assert.equal(p.message, ancien.message);
  assert.deepEqual(p.data!.unite_fonciere, ancien.data!.unite_fonciere);
  assert.deepEqual(p.data!.devis, ancien.data!.devis, 'devis identique : aucun prix changé');
});

test('LISIBLE, à cheval sur DEUX zones : zones en liste, choix dit une fois, `choixUnite` posé sur le configurateur ; rien de réservé', async () => {
  const { deps: d, db } = deps({ zones: { [idu(2)]: 'N' } });
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: TROIS }, {}, d);
  const t = md(p);
  assert.match(t, /\| \*\*ZY 2\*\* \| 900 m² \| N \|/);
  assert.match(t, /\*\*Unité à cheval sur 2 zones du PLU\*\*\n- Zone UC : ZY 1 et ZY 3\n- Zone N : ZY 2\nMimmoza n’applique aucune règle de répartition entre zones/);
  assert.match(t, /\*\*Votre choix avant de valider\*\* \(rien n’est débité avant votre validation\)/);
  assert.match(t, /- \*\*Traiter séparément\*\* : une mission par zone\./);
  assert.match(t, /- \*\*Continuer sur la parcelle de référence ZY 1\*\* \(zone UC\) : .* réserve « à valider par un professionnel »/);
  assert.equal(fois(t, 'Traiter séparément'), 1);
  for (const i of [1, 2, 3]) assert.equal(fois(t, idu(i)), 1);
  assert.ok(sansBarreDansLesPhrases(t));
  assert.doesNotMatch(t, /seront calculés sur l’ensemble|\bconforme\b/i);
  assert.deepEqual(conf(p).choixUnite, {
    motif: 'plusieurs_zones', reference: { idu: idu(1), nom: 'ZY 1' }, zoneReference: 'UC',
    groupes: [{ libelle: 'Zone UC', parcelles: [{ idu: idu(1), nom: 'ZY 1' }, { idu: idu(3), nom: 'ZY 3' }] }, { libelle: 'Zone N', parcelles: [{ idu: idu(2), nom: 'ZY 2' }] }],
  });
  assert.equal(conf(p).adresse, TROIS, 'le devis affiché reste celui de toutes les parcelles');
  assert.match(p.message!, /À CHEVAL SUR 2 ZONES/);
  assert.equal(db.missions.length, 0, 'rien n’est réservé ni débité avant le choix');
  // Le choix est posé aussi sans la présentation lisible (il ne dépend que du constat).
  const ancien = await executerOutilMissionCarte({ operation: 'proposer', adresse: TROIS }, {}, deps({ zones: { [idu(2)]: 'N' }, lisible: false }).deps);
  assert.deepEqual(conf(ancien).choixUnite, conf(p).choixUnite);
});

test('LISIBLE, parcelles NON contiguës : terrains écrits en toutes lettres (ni « | » ni « + »), choix par terrain', async () => {
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: SEPAREES }, {}, deps().deps);
  const t = md(p);
  assert.match(t, /\*\*parcelles NON contiguës\*\* — 2 terrains séparés \(terrain 1 : ZY 1 et ZY 2 ; terrain 2 : ZY 4\), distance minimale mesurée : 20 m\./);
  assert.match(t, /même zone \(\*\*UC\*\*\), mais elles ne forment pas un seul terrain exploitable/);
  assert.match(t, /- \*\*Traiter séparément\*\* : une mission par terrain d’un seul tenant\./);
  assert.ok(sansBarreDansLesPhrases(t));
  assert.doesNotMatch(t, / \+ /);
  assert.equal(fois(t, idu(4)), 1);
  const c = conf(p).choixUnite!;
  assert.equal(c.motif, 'non_contigues');
  assert.deepEqual(c.groupes.map((g) => [g.libelle, g.parcelles.map((x) => x.nom).join(',')]), [['Terrain 1', 'ZY 1,ZY 2'], ['Terrain 2', 'ZY 4']]);
});

test('LISIBLE, zone non lue / zonage en panne / parcelle introuvable : dit tel quel, jamais supposé ; pas de choix imposé sans constat', async () => {
  const partiel = await executerOutilMissionCarte({ operation: 'proposer', adresse: TROIS }, {}, deps({ zones: { [idu(2)]: null } }).deps);
  assert.match(md(partiel), /\| \*\*ZY 2\*\* \| 900 m² \| non lue \|/);
  assert.match(md(partiel), /Zone \*\*non lue\*\* pour ZY 2 : elle n’est jamais supposée identique/);
  assert.doesNotMatch(md(partiel), /dans la même zone/);
  assert.equal('choixUnite' in conf(partiel), false);
  const panne = await recapParcellesAvantDevis(TROIS, cadastreFictif(), outils({}, [], true), { lisible: true });
  const tp = (panne!.bloc as { markdown: string }).markdown;
  assert.match(tp, /Zonage du PLU : \*\*non lu avant le devis\*\* \(synthèse d’urbanisme indisponible sur ce serveur\)/);
  assert.match(tp, /^\| Parcelle \| Surface \|$/m, 'pas de colonne « zone » quand rien n’a été lu');
  assert.equal(panne!.choix, undefined);
  const ko = await executerOutilMissionCarte({ operation: 'proposer', adresse: `${idu(1)}, ${idu(9)}` }, {}, deps().deps);
  assert.match(md(ko), /### Une parcelle est à corriger/);
  assert.match(md(ko), /parcelle n° 2 de la liste non résolue : aucune parcelle 99101000ZY0009 au cadastre : vérifiez la section, le numéro et la commune\./);
  assert.equal(fois(md(ko), 'API Carto'), 1, 'source dite une fois');
  assert.equal('choixUnite' in conf(ko), false);
  assert.equal(markdownRecapACorriger('motif sans source').includes('motif sans source.'), true);
});

test('contenance non publiée : la surface du contour est donnée comme telle ; noms courts jamais ambigus', async () => {
  const r = await recapParcellesAvantDevis(`${idu(2)}, ${idu(6)}`, cadastreFictif(), outils(), { lisible: true });
  const t = (r!.bloc as { markdown: string }).markdown;
  assert.match(t, /\| \*\*ZY 6\*\* \| non publiée \(contour : 300 m²\) \| UC \|/);
  assert.match(t, /indicative : la surface cadastrale d’au moins une parcelle n’est pas publiée/);
  assert.deepEqual([...nomsCourts(['99101000ZY0001', '991010000A0012', '99102000ZY0001']).values()], ['99101000ZY0001', 'A 12', '99102000ZY0001']);
  assert.equal(enumerer(['a', 'b', 'c']), 'a, b et c');
});

// ── Demande pré-remplie d'un groupe, relue par le serveur ────────────────────

test('« Traiter séparément » : la demande d’un groupe est relue par le lecteur du serveur (mêmes parcelles, même ordre)', () => {
  const d2 = demandeDuGroupe([idu(1), idu(3)]);
  assert.match(d2, /mission à la carte \(dossier complet\)/);
  assert.deepEqual(lireReferencesCadastrales(d2).map((r) => (r.forme === 'idu' ? r.idu : '?')), [idu(1), idu(3)]);
  const d1 = demandeDuGroupe([idu(2)]);
  assert.deepEqual(lireReferencesCadastrales(d1).map((r) => (r.forme === 'idu' ? r.idu : '?')), [idu(2)]);
  assert.equal(demandeDuGroupe([]), '');
  assert.ok(d2.length < 200 && demandeDuGroupe(Array.from({ length: 8 }, (_, i) => idu(i + 1))).length < 400);
});

// ── Contrat des blocs ────────────────────────────────────────────────────────

test('contrat : `choixUnite` validé strictement (identifiant mal formé, doublon, clé inconnue refusés) ; absent : bloc d’avant', () => {
  const base = { type: 'configurateur_mission', missionId: 'mc-x', titre: 'T', selection: ['M01'], versionGrille: '2026-12-c', empreinteCatalogue: '0123abcd' };
  const v = (choixUnite: unknown) => validerMessageBlocs({ version: 1, blocs: [{ ...base, choixUnite }] });
  const bon = { motif: 'plusieurs_zones', reference: { idu: idu(1), nom: 'ZY 1' }, groupes: [{ libelle: 'Zone UC', parcelles: [{ idu: idu(1), nom: 'ZY 1' }] }, { libelle: 'Zone N', parcelles: [{ idu: idu(2), nom: 'ZY 2' }] }] };
  assert.deepEqual(v(bon).erreurs, []);
  assert.equal(v({ ...bon, motif: 'autre' }).erreurs.length, 1);
  assert.equal(v({ ...bon, reference: { idu: 'ZY 1', nom: 'ZY 1' } }).erreurs.length, 1);
  assert.equal(v({ ...bon, groupes: [bon.groupes[0], bon.groupes[0]] }).erreurs.length, 1);
  assert.equal(v({ ...bon, regle: 'x' }).erreurs.length, 1);
  assert.deepEqual(validerMessageBlocs({ version: 1, blocs: [base] }).erreurs, []);
});

// ── Branchement ──────────────────────────────────────────────────────────────

test('branchement : index.ts demande la présentation lisible ; le lecteur partagé est le même que celui de l’unité ; aucun appel d’outil ajouté', () => {
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  assert.match(index, /\n {4}recapLisible: true,\n {2}\}\), \{\n {4}admin: getAdmin, lire:/);
  assert.equal(lecteurUnite, lireReferencesCadastrales, 'unite-fonciere.ts ré-exporte le lecteur déplacé');
  const partage = readFileSync(new URL('../../_shared/mission-carte/references-cadastrales.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(partage, /\bDeno\b(?!`)/, 'module pur, assemblable dans le site');
  const lisible = readFileSync(new URL('../../_shared/mission-carte/unite-recap-lisible.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(lisible, /fetch\(|Deno\./);
});
