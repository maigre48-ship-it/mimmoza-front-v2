// supabase/functions/copilot-chat/agent/mixite-suite-2.test.ts
// MIXITE-SUITE-2 (13/12/2026) — suite de MIXITE-SUITE-1, même interrupteur COPILOT_URBA_MIXITE (ÉTEINT par défaut) :
//   1. bilan du chat : synthèse d'un tour PRÉCÉDENT reprise seulement sur la MÊME parcelle (IDU, ou ensemble d'IDU) ;
//   2. M13 : « réhabilitation / construction neuve » demandé au préalable quand la règle lue a un cas de réhabilitation et
//      que le terrain est déjà bâti ;
//   3. pannes de M13 qui font encore échouer une mission avec M17 coché (listées, tests `todo`).
// Texte RÉEL : Ascain UC 2 (`_data/ascain-uc-articles.json`). IDU et unité foncière de la parcelle voisine : FICTIFS.
// Prix, foncier et coûts : nombres de TEST. Aucun réseau, aucun modèle, aucune base réelle.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bilanAvecMixite } from './mixite-bilan.ts';
import { calculateChatBilan } from '../../_shared/finance/chatBilan.ts';
import { extraireRegles } from '../../_shared/urbanisme/regles.ts';
import { pagesAscainUC } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { iduNormalise, memesParcelles, MIXITE_PRECEDENTE_NON_REPRISE, parcellesDeLaSynthese, parcellesDuContexte } from './mixite-suite-2.ts';

const F = new URL('./__fixtures__/faisa-variantes-1/', import.meta.url);
const ASCAIN = JSON.parse(readFileSync(new URL('urbanisme-64065000AP0350.json', F), 'utf8'));
const DOC = { libelle: 'PLU Ascain', url: ASCAIN.synthese.document?.url_reglement ?? null };
const MIXITE_UC2 = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: DOC, lectureMixite: true }).mixite!;
const BILAN: any = { sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 350000, cout_travaux_eur_m2_sdp: 2100 }; // valeurs de TEST
const sources = (textes: string[] = ['Fais le bilan.']) => ({ sorties: [], textes_utilisateur: textes });
const moteur = (i: any) => calculateChatBilan(i, null, {}) as any;
const AP0350 = '64065000AP0350';
const VOISINE = '64065000AP0351'; // FICTIVE
const PREC = { ...ASCAIN.synthese, mixite: MIXITE_UC2 };
const prec = (d: any) => () => Promise.resolve(d);

// ── 1. Même parcelle ──
Deno.test('MS2-P1 — IDU normalisé ; parcelles de la synthèse (point ou unité appliquée) ; égalité d’ensembles ; contexte', () => {
  na.equal(iduNormalise(' 64065 000 ap 0350 '), AP0350);
  na.equal(iduNormalise('AP 350'), null);
  na.deepEqual(parcellesDeLaSynthese(PREC), [AP0350]);
  na.equal(parcellesDeLaSynthese({ ...PREC, parcelle: { ...PREC.parcelle, idu: null } }), null, 'parcelle non identifiée');
  const unite = (appliquee: boolean) => ({ ...PREC, unite_fonciere: { appliquee, parcelles: [VOISINE, AP0350] } });
  na.deepEqual(parcellesDeLaSynthese(unite(true)), [AP0350, VOISINE]);
  na.deepEqual(parcellesDeLaSynthese(unite(false)), [AP0350], 'unité non appliquée : la synthèse reste celle du point');
  na.equal(memesParcelles([AP0350, VOISINE], [VOISINE, '64065000ap0350']), true);
  na.equal(memesParcelles([AP0350], [AP0350, VOISINE]), false);
  na.equal(memesParcelles([AP0350], null), false);
  na.equal(memesParcelles([], []), false);
  na.deepEqual(parcellesDuContexte({ parcel: { id: 'uuid-x', cadastral_ref: '64065 000 AP 0350' } }), [AP0350]);
  na.deepEqual(parcellesDuContexte({ parcel: { id: AP0350 } }), [AP0350]);
  na.equal(parcellesDuContexte({ parcel: { id: 'uuid-x' } }), null);
  na.equal(parcellesDuContexte({}), null);
});

Deno.test('MS2-P2 — bilan : synthèse précédente reprise sur la MÊME parcelle, jamais sur une autre ni sans parcelle (dit en une phrase)', async () => {
  const meme: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources(), moteur, { precedente: prec(PREC), parcelles: ['64065 000 AP 0350'] });
  na.equal(meme.data.programme.logements_lls, 10);
  na.match(meme.data.mixite_sociale.texte, /lue au règlement lors de la synthèse précédente, Article UC 2, p\. 27/);
  for (const parcelles of [[VOISINE], null]) {
    const r: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources(), moteur, { precedente: prec(PREC), parcelles });
    na.equal(r.data.mixite_sociale.texte, `Mixité sociale : ${MIXITE_PRECEDENTE_NON_REPRISE}.`);
    na.equal(r.data.mixite_sociale.origine, 'aucune');
    na.deepEqual(r.data.programme, moteur({ ...BILAN, nombre_logements: 16 }).data.programme, 'aucune part appliquée');
    na.doesNotMatch(JSON.stringify(r), /conforme/i);
  }
  // Part passée par le modèle, non écrite par l'utilisateur : refusée comme avant, et la non-reprise est dite.
  const q: any = await bilanAvecMixite({ ...BILAN, part_lls_pct: 60 }, sources(), moteur, { precedente: prec(PREC), parcelles: [VOISINE] });
  na.equal(q.status, 'partial');
  na.match(q.data.mixite_sociale.texte, /ni écrit\(s\) par l’utilisateur — non appliqué\(s\), aucun bilan calculé dessus ; synthèse précédente sur une autre parcelle ou parcelle non identifiée : mixité non reprise\.$/);
  // Unité foncière : égalité d'ensembles.
  const pu = { ...PREC, unite_fonciere: { appliquee: true, parcelles: [AP0350, VOISINE] } };
  const u1: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources(), moteur, { precedente: prec(pu), parcelles: [VOISINE, AP0350] });
  na.equal(u1.data.programme.logements_lls, 10);
  const u2: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources(), moteur, { precedente: prec(pu), parcelles: [AP0350] });
  na.equal(u2.data.mixite_sociale.texte, `Mixité sociale : ${MIXITE_PRECEDENTE_NON_REPRISE}.`);
  // Aucune synthèse précédente avec mixité : rien n'est dit, sortie d'avant.
  na.deepEqual(await bilanAvecMixite({ ...BILAN }, sources(), moteur, { precedente: prec(null), parcelles: null }), moteur({ ...BILAN }));
  na.deepEqual(await bilanAvecMixite({ ...BILAN }, sources(), moteur, { precedente: prec(ASCAIN.synthese), parcelles: null }), moteur({ ...BILAN }), 'synthèse sans mixité');
});

Deno.test('MS2-P3 — index.ts : parcelle du bilan prise dans le contexte de la conversation, derrière le même interrupteur', () => {
  const src = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  na.match(src, /mixiteLls && tu\.name === 'calculer_bilan_financier'[\s\S]{0,700}parcelles: parcellesDuContexte\(ctx\) \}\)/);
});
