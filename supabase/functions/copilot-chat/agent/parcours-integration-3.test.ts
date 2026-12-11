// supabase/functions/copilot-chat/agent/parcours-integration-3.test.ts — PARCOURS-INTEGRATION-3
// Test d'intégration : l'accroche `synthese.rnu` de mission-m06-1 (arrêt de M06 pour un secteur de carte communale
// TYPESECT 03) avec le VRAI module `_shared/urbanisme/rnu.ts` (urba-rnu-1), sur la fixture RÉELLE de Riguepeu
// 323430000D0002 : dossier de la collecte réelle du 02/12/2026 (`fixtures/reel-20261202.ts`) + réponse « gpu-secteur-cc »
// relevée le même jour (`fixtures/urba-rnu-1/secteurs-cc-reel-20261202.json`, propriétés seules). Aucune valeur inventée,
// aucun réseau, aucun modèle, aucune dépense (port de facturation en mémoire du harnais de mission-m06-1).
// Interrupteurs : COPILOT_URBA_RNU et COPILOT_URBA_RUPTURES (lus par plu-reglement-v1 → urbaRnu / urbaRuptures de
// construireSynthese) ALLUMÉS ; COPILOT_MISSION_M06_QUESTION (option m06Question du harnais) allumé, sauf mention.
// Lancer (sans Deno) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CAS, ICI, rejouer, type Cas } from './__fixtures__/mission-m06-1/harnais.ts';
import { CHAMP_REGLES_DECLAREES } from './mission-carte-saisie.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { entreeDepuisDossier } from '../../_shared/urbanisme/rejeu.ts';
import { dossierRiguepeuReel } from '../../_shared/urbanisme/fixtures/reel-20261202.ts';
import type { SecteurCarteCommunale } from '../../_shared/urbanisme/rnu.ts';

const RACINE = resolve(ICI, '../../../../../..');
const AVANT = JSON.parse(readFileSync(join(ICI, 'eteint-avant.json'), 'utf8')).missions as Record<string, unknown>;
const URBA = resolve(ICI, '../../../../_shared/urbanisme/fixtures/urba-rnu-1');
const SECTEURS = JSON.parse(readFileSync(join(URBA, 'secteurs-cc-reel-20261202.json'), 'utf8'));
const secteursRiguepeu: SecteurCarteCommunale[] = SECTEURS['323430000D0002'].secteurs.map((s: Record<string, string | null>) => ({ libelle: s.libelle, libelong: s.libelong, typesect: s.typesect }));
const riguepeu = (): Cas => CAS().find((c) => c.cle === 'riguepeu-0D0002')!;
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const INTERDITS = /conforme|purgé|norme bancaire/i;
if (typeof process !== 'undefined') delete process.env.COPILOT_MISSION_M06_QUESTION;

/** Dossier réel de Riguepeu + réponse « gpu-secteur-cc » relevée le 02/12/2026 (même construction que rnu.test.ts). */
function dossierRiguepeuAvecSecteur() {
  const d = dossierRiguepeuReel();
  d.json['gpu-secteur-cc'] = { type: 'FeatureCollection', features: secteursRiguepeu.map((p) => ({ type: 'Feature', geometry: null, properties: p })) };
  (d.manifeste.reponses as Array<Record<string, unknown>>).push({ nom: 'gpu-secteur-cc', fichier: 'gpu-secteur-cc.json', erreur: null });
  return d;
}

/** Synthèse calculée par le VRAI code fusionné (construireSynthese), interrupteurs d'urbanisme allumés ou non. */
const synthese = (o: { secteur: boolean; allumes: boolean }) => json(construireSynthese({
  ...entreeDepuisDossier(o.secteur ? dossierRiguepeuAvecSecteur() : dossierRiguepeuReel()).entree,
  ...(o.allumes ? { urbaRnu: true, urbaRuptures: true } : {}),
})) as unknown as Record<string, unknown>;

type Ligne = { code: string; statut: string; raison: string | null; jetonsDebites: number };

Deno.test('PI-3 · Riguepeu 323430000D0002, interrupteurs allumés : vrai rnu.ts → secteur ZN TYPESECT 03 → M06 arrêté avec le motif, remboursé, M13 retiré', async () => {
  const s = synthese({ secteur: true, allumes: true });
  const rnu = s.rnu as { constructibilite: { statut: string; secteur: { secteurs: { libelle: string; typesect: string }[]; interrogation: string } } };
  assert(rnu, 'champ rnu joint par le vrai module');
  assertEquals(rnu.constructibilite.statut, 'non_ouvert_a_la_construction');
  assertEquals(rnu.constructibilite.secteur.secteurs[0].libelle, 'ZN');
  assertEquals(rnu.constructibilite.secteur.secteurs[0].typesect, '03');
  assertEquals(rnu.constructibilite.secteur.interrogation, 'point');

  const r = await rejouer(RACINE, riguepeu(), { question: true, synthese: () => s });
  assertEquals(r.statut, 'terminee');
  assertEquals(r.m03?.a_completer, true);
  assertEquals(r.m03?.rnu_statut, 'non_ouvert_a_la_construction');
  assertEquals(r.m03?.rnu_secteur, 'ZN, TYPESECT 03');
  const l = (r.premier.bilan as { lignes: Ligne[] }).lignes;
  const m06 = l.find((x) => x.code === 'M06')!;
  assertEquals(m06.jetonsDebites, 0);
  assert(/non ouvert à la construction \(ZN, TYPESECT 03\)/.test(String(m06.raison)) && /mairie/.test(String(m06.raison)), String(m06.raison));
  assertEquals(l.find((x) => x.code === 'M13')!.statut, 'retire');
  for (const code of ['M01', 'M03']) assertEquals(l.find((x) => x.code === code)!.statut, 'livre', code);
  assert(r.saisie === null, 'aucune question posée : arrêt motivé');
  assert(!INTERDITS.test(JSON.stringify(r.premier)), 'mots interdits');
});

Deno.test('PI-3 · Riguepeu sans réponse « secteur-cc » (cas de production actuel : gpu-parcelle-v1 ne l’interroge pas) → question de M06, pas d’arrêt', async () => {
  const s = synthese({ secteur: false, allumes: true });
  assertEquals((s.rnu as { constructibilite: { statut: string } }).constructibilite.statut, 'aucun_secteur_renvoye');
  const r = await rejouer(RACINE, riguepeu(), { question: true, synthese: () => s });
  assertEquals(r.statut, 'en_attente_saisie');
  assertEquals(r.saisie?.champ, CHAMP_REGLES_DECLAREES);
  assertEquals(r.m03?.rnu_statut, 'aucun_secteur_renvoye');
});

Deno.test('PI-3 · Riguepeu, interrupteurs d’urbanisme allumés mais COPILOT_MISSION_M06_QUESTION éteint : le champ rnu est ignoré par la mission (sortie d’avant)', async () => {
  const off = await rejouer(RACINE, riguepeu(), { question: false, synthese: () => synthese({ secteur: true, allumes: true }) });
  const base = await rejouer(RACINE, riguepeu(), { question: false });
  assertEquals(JSON.stringify(json(base.premier)), JSON.stringify(AVANT['riguepeu-0D0002']), 'fixture figée = eteint-avant');
  assert(off.m03?.rnu_statut === undefined && off.m03?.a_completer === undefined);
  assertEquals(off.statut, base.statut);
  const lignes = (x: typeof off) => (x.premier.bilan as { lignes: Ligne[] }).lignes.map((l) => [l.code, l.statut, l.jetonsDebites]);
  assertEquals(lignes(off), lignes(base));
});

Deno.test('PI-3 · Riguepeu, tous interrupteurs éteints : la synthèse du vrai code n’a ni rnu ni alertes de rupture', () => {
  const s = synthese({ secteur: true, allumes: false });
  assertEquals(s.rnu, undefined);
  assertEquals(s.alertes, undefined);
  assertEquals(JSON.stringify(s), JSON.stringify(synthese({ secteur: false, allumes: false })), 'secteur-cc ignoré éteint');
});
