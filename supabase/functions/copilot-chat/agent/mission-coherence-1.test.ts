// supabase/functions/copilot-chat/agent/mission-coherence-1.test.ts
// LIVRABLES-UX-1 — cohérence des livrables de la mission à la carte (interrupteur COPILOT_MISSION_COHERENCE_1), constats
// d'Albé du 15/12 (mission Ascain AI0001 + AI0002, production) : coût des travaux 1 850 €/m² « défaut » alors que le barème
// donnait 2 170 €/m² au chat (B6) ; « tout au prix du libre » rangé en bas des avertissements (B4) ; bâti « non vérifié »
// en M01 contre « 2 bâtiments BD TOPO » en M06 (B7) ; marge cible 18 % sans provenance (B8). Sorties d'outils FICTIVES,
// moteur de bilan réel, aucun réseau. Coût du barème : 2 170 €/m² = valeur relevée dans le chat d'Albé le 15/12 (TEST).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlocSyntheseFinanciere } from '../../_shared/conversation/blocs.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { ContexteExecution, ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { executeursReels, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import {
  CLE_COUT_BAREME, INTERRUPTEUR_COHERENCE_1, LIGNE_BATI_ABSENT_COHERENTE, SUFFIXE_TITRE_MIXITE, avecCoutBaremeM13, coherence1Active, lireCoutBareme,
  niveauxDuProgramme, provenanceMargeCible, typologieBareme,
} from './mission-coherence-1.ts';

const IDU = '64065000AI0002';
const sortieBareme = (cout = 2170): SortieOutilChat => ({
  status: 'ok', source: 'couts-construction-v1',
  data: { summary: 'TEST', source: 'barème', stats: { typologie: 'collectif_r2', gamme: 'standard', cout_m2_sdp_ht: cout, calcul: { zone_abc: 'B1', coefficient_indexation: 1.04, indice: 'BT01' } } },
});
const livres = (o: { mixite?: Record<string, unknown> } = {}): Map<CodeModule, ResultatModule> => new Map<CodeModule, ResultatModule>([
  ['M01', { blocs: [], artefacts: [], donnees: { idu: IDU, lat: 43.348, lng: -1.621, code_insee: '64065', contenance_m2: 2349, commune: 'Ascain', adresse: 'Ascain' } }],
  ['M03', { blocs: [], artefacts: [], donnees: { niveaux: 2, ...(o.mixite ? { mixite: o.mixite } : {}) } }],
  ['M06', { blocs: [], artefacts: [], donnees: { sdp_m2: 1774, logements: 24, niveaux: 2 } }],
]);
const MIXITE_NON_CHIFFREE = {
  cle: 'mixite_sociale', statut: 'a_verifier', part_pct: null, raison: 'logements sociaux cités sans part minimale chiffrée reconnue : à lire dans le texte',
  citation: { article: 'Article UC 2', page: 24, extrait: 'à la réalisation de logements sociaux…' }, seuil: null, arrondi: null,
};
const ctx = (l: Map<CodeModule, ResultatModule>, prealable: Record<string, unknown>): ContexteExecution => ({
  ligne: { code: 'M13' } as never, livres: l, montrerPartiel: async () => undefined, prealable,
});
const PRIX = { prix: { prixEurM2: 5200, base: 'HT', provenance: 'utilisateur', source: 'prix de vente HT au m² SHAB saisi par l’utilisateur (logements neufs)', ventes: null, perimetre: 'saisie' } };
const aucunOutil: AppelerOutil = async (nom) => ({ status: 'error', message: `outil inattendu ${nom}` });
const m13 = (coherence: boolean, mixite = false) => executeursReels({ appeler: aucunOutil, adresse: null, coherence, urbaMixite: mixite, m13Chiffrage: false, lire: () => undefined }).M13!;
const bilan = (r: ResultatModule) => r.blocs.find((b) => b.type === 'synthese_financiere') as BlocSyntheseFinanciere;
const hyp = (r: ResultatModule) => (r.blocs.find((b) => b.type === 'texte') as { markdown: string }).markdown;

test('interrupteur : « actif » seulement, liste COPILOT_INTERRUPTEURS admise', () => {
  assert.equal(coherence1Active(() => undefined), false);
  assert.equal(coherence1Active((k) => (k === INTERRUPTEUR_COHERENCE_1 ? 'actif' : undefined)), true);
  assert.equal(coherence1Active((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_MISSION_CARTE, COPILOT_MISSION_COHERENCE_1' : undefined)), true);
});

test('B6 — barème : typologie par niveaux, lecture sans confiance, préalable qui appelle get_couts_construction (commune, SDP)', async () => {
  assert.equal(typologieBareme(2), 'collectif_r2'); assert.equal(typologieBareme(3), 'collectif_r2'); assert.equal(typologieBareme(5), 'collectif_r4'); assert.equal(typologieBareme(null), null);
  assert.equal(niveauxDuProgramme(livres()), 2);
  assert.deepEqual(lireCoutBareme(sortieBareme() as never, 'collectif_r2'), { valeur: 2170, typologie: 'collectif_r2', source: 'barème Mimmoza (get_couts_construction) : collectif R+2, gamme standard, zone B1, indexé BT01, ordre de grandeur à confirmer par devis' });
  assert.equal(lireCoutBareme({ status: 'ok', data: { empty: true } }, 'collectif_r2'), null);
  assert.equal(lireCoutBareme(sortieBareme(90) as never, 'collectif_r2'), null, 'valeur hors bornes : ignorée');
  const appels: [string, Record<string, unknown>][] = [];
  const pre = await avecCoutBaremeM13(async () => ({ prix: 1 }), async (n, i) => { appels.push([n, i]); return sortieBareme(); })(ctx(livres(), {}) as never);
  assert.deepEqual(appels, [['get_couts_construction', { typologie: 'collectif_r2', gamme: 'standard', code_insee: '64065', commune: 'Ascain', surface_sdp: 1774 }]]);
  assert.equal((pre as Record<string, { valeur: number }>)[CLE_COUT_BAREME].valeur, 2170);
  assert.equal((pre as Record<string, unknown>).prix, 1, 'préalable d’origine gardé');
  const enPanne = await avecCoutBaremeM13(async () => ({ prix: 1 }), async () => { throw new Error('réseau'); })(ctx(livres(), {}) as never);
  assert.deepEqual(enPanne, { prix: 1 }, 'barème indisponible : préalable d’avant');
});

test('B6 / B8 — M13 allumé : travaux au barème (2 170 €/m², source dite) et provenance de la marge cible ; éteint : 1 850 € d’avant', async () => {
  const cb = (await avecCoutBaremeM13(async () => PRIX, async () => sortieBareme())(ctx(livres(), {}) as never))!;
  const off = await m13(false)(ctx(livres(), cb));
  const on = await m13(true)(ctx(livres(), cb));
  assert.match(hyp(off), /\| Coût des travaux \| 1850 €\/m² SDP HT \|/);
  assert.match(hyp(on), /\| Coût des travaux \| 2170 €\/m² SDP HT \| barème Mimmoza : collectif R\+2, gamme standard, zone B1/);
  assert.ok(bilan(on).avertissements!.some((a) => /^Coût des travaux : 2170 €\/m² SDP HT — barème Mimmoza/.test(a)));
  assert.ok(bilan(on).avertissements!.some((a) => /^Marge cible 18 % du CA HT : valeur par défaut du moteur de bilan Mimmoza \[H\] \(pas celle de la conversation\)/.test(a)));
  assert.ok(!bilan(off).avertissements!.some((a) => /Marge cible 18 % du CA HT : valeur par défaut/.test(a)));
  const cf = (r: ResultatModule) => (r.donnees as { charge_fonciere_admissible_eur: number }).charge_fonciere_admissible_eur;
  assert.ok(cf(on) < cf(off), 'travaux plus chers au barème : charge foncière admissible plus basse');
  assert.equal(bilan(on).avertissements!.at(-1), bilan(off).avertissements!.at(-1), 'mention « à valider par un professionnel » gardée en dernier');
  assert.ok(bilan(on).avertissements!.length <= 10);
  assert.match(provenanceMargeCible(10, 'saisi'), /^Marge cible 10 % du CA HT : valeur donnée pour cette mission\.$/);
});

test('B4 — mixité citée sans part chiffrée : allumé, dit EN TÊTE (titre et 1er avertissement) ; éteint, phrase d’avant en bas', async () => {
  const l = livres({ mixite: MIXITE_NON_CHIFFREE });
  const off = bilan(await m13(false, true)(ctx(l, PRIX)));
  const on = bilan(await m13(true, true)(ctx(l, PRIX)));
  assert.ok(!off.titre.endsWith(SUFFIXE_TITRE_MIXITE));
  assert.ok(off.avertissements!.some((a) => /le bilan compte TOUS les logements au prix du libre tant que la règle n’est pas vérifiée/.test(a)));
  assert.ok(on.titre.endsWith(SUFFIXE_TITRE_MIXITE), on.titre);
  assert.match(on.avertissements![0], /^ATTENTION — mixité sociale à vérifier \(logements sociaux cités sans part minimale chiffrée reconnue/);
  assert.match(on.avertissements![0], /SURESTIMÉS/);
  assert.equal(on.avertissements!.filter((a) => /prix du libre/.test(a)).length, 1, 'dit une seule fois');
});

test('B7 — ligne de bâti de M01 : renvoi à la BD TOPO lue par l’urbanisme, plus de « non vérifié » seul', () => {
  assert.match(LIGNE_BATI_ABSENT_COHERENTE, /^- Bâti existant : parcelle absente de la base cadastrale du bâti — les bâtiments sont relevés dans la BD TOPO/);
  assert.doesNotMatch(LIGNE_BATI_ABSENT_COHERENTE, /non vérifié/);
});

test('B6 — allumé : plus de ligne « Coût des travaux (forfait tout compris) 1850 » en double dans les hypothèses', async () => {
  const cb = (await avecCoutBaremeM13(async () => PRIX, async () => sortieBareme())(ctx(livres(), {}) as never))!;
  assert.match(hyp(await m13(false)(ctx(livres(), cb))), /Coût des travaux \(forfait tout compris\) \| 1850/);
  assert.doesNotMatch(hyp(await m13(true)(ctx(livres(), cb))), /1850/);
});
