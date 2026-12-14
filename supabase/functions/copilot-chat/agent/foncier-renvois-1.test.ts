// supabase/functions/copilot-chat/agent/foncier-renvois-1.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
// FONCIER-RENVOIS-1 (14/12/2026) — « tout doit être géré par le chat » : aucun texte montré au client ni aucune consigne
// envoyée au modèle ne renvoie plus vers les anciennes pages (Foncier, Marché, Bilan, Synthèse).
// Lecture des SOURCES (lignes de commentaire ignorées) : chaque chaîne restante serait vue par le client ou par le modèle.
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { textesRepliZonageSeul } from './cartes-plu.ts';
import { texteVisible } from '../../../../src/spaces/copilot/results/texteVisible.ts';
import { hypotheseEnToutesLettres } from '../../../../src/spaces/copilot/utils/hypotheseLisible.ts';

/** Renvoi vers une ancienne page (pas les onglets d'un fichier Excel, écrits « onglet « Bilan » »). */
export const RENVOI_ANCIENNE_PAGE =
  /(?<!\p{L})(page|onglet|espace) (Foncier|March[ée]|Bilan|Synth[èe]se)(?!\p{L})|ouvrez la page|rendez-vous (dans|sur) la page/iu;

const RACINE = new URL('../../../../', import.meta.url);

/** Fichiers nettoyés par FONCIER-RENVOIS-1. */
const FICHIERS = [
  'supabase/functions/copilot-chat/index.ts',
  'src/spaces/copilot/agent/rapport/bilanExcelMoteurUnique.ts',
  'supabase/functions/copilot-chat/agent/cartes-plu.ts',
  'supabase/functions/copilot-chat/agent/mission-carte-reels.ts',
  'supabase/functions/copilot-chat/agent/variantes-programme.ts',
  'supabase/functions/copilot-chat/agent/variantes-sources.ts',
];

/**
 * Renvois encore présents en attendant la validation d'Albé (commit « À VALIDER PAR ALBÉ » : descriptions d'outils
 * suivies par les goldens). Vide une fois ce commit appliqué.
 */
const EN_ATTENTE_DE_VALIDATION: readonly string[] = [];

function lignesDeCode(chemin: string): { n: number; texte: string }[] {
  return readFileSync(new URL(chemin, RACINE), 'utf8').split('\n')
    .map((texte, i) => ({ n: i + 1, texte }))
    .filter(({ texte }) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(texte));
}

Deno.test('FONCIER-RENVOIS-1 : aucun renvoi vers une ancienne page dans les textes client / consignes modèle', () => {
  const trouves: string[] = [];
  for (const f of FICHIERS) {
    for (const { n, texte } of lignesDeCode(f)) {
      if (!RENVOI_ANCIENNE_PAGE.test(texte)) continue;
      if (EN_ATTENTE_DE_VALIDATION.some((t) => texte.includes(t))) continue;
      trouves.push(`${f}:${n}: ${texte.trim().slice(0, 160)}`);
    }
  }
  na.deepEqual(trouves, []);
});

Deno.test('FONCIER-RENVOIS-1 : les remplacements renvoient vers une action du chat', () => {
  const index = readFileSync(new URL('supabase/functions/copilot-chat/index.ts', RACINE), 'utf8');
  na.match(index, /Invite l'utilisateur à joindre le PDF du règlement du PLU au chat \(lecture ciblée de la zone\)/);
  na.match(index, /peut aussi donner ses montants poste par poste dans le chat/);
  na.match(index, /proposer à l'utilisateur de lire le règlement écrit de la zone dans le chat \(get_parcel_plu\)/);
});

Deno.test('FONCIER-RENVOIS-1 : le motif ne prend pas les onglets d’un classeur Excel ni la page MimmozIA', () => {
  for (const t of ['même règle que l’onglet « Bilan »', 'sur la page MimmozIA', 'onglet « Hypothèses »', 'ouvre l\'onglet PLU'])
    na.equal(RENVOI_ANCIENNE_PAGE.test(t), false, t);
  for (const t of ['importer sur la page Foncier', 'défaut de la page Bilan', 'ouvrez la page Foncier / PLU', 'l’onglet Marché'])
    na.equal(RENVOI_ANCIENNE_PAGE.test(t), true, t);
});

Deno.test('FONCIER-RENVOIS-1 : carte « Règles du PLU » (zonage seul) — note et consigne sans page Foncier', () => {
  for (const tentee of [true, false]) {
    const { note_repli, consignes } = textesRepliZonageSeul(tentee);
    na.equal(RENVOI_ANCIENNE_PAGE.test(note_repli), false, note_repli);
    na.equal(RENVOI_ANCIENNE_PAGE.test(consignes), false, consignes);
    na.match(note_repli, /joindre le PDF du règlement au chat/);
    na.match(consignes, /ne le renvoie vers aucune autre page de Mimmoza : tout se fait dans le chat/);
  }
});

Deno.test('FONCIER-RENVOIS-1 : réponses déjà enregistrées — les anciens renvois « page Foncier » ne s’affichent plus', () => {
  const anciennes = [
    "Aucun règlement de PLU n'a été importé sur la page Foncier : ces éléments se limitent au zonage opposable (code de zone, type U/AU/A/N). "
      + "Les règles chiffrées — hauteur maximale, emprise au sol, retraits, stationnement, OAP — ne sont pas disponibles ici. Pour les obtenir : "
      + "joindre le PDF du règlement au chat (lecture ciblée de la zone, jusqu'à 50 Mo) ou l'importer sur la page Foncier de Mimmoza.",
    "Aucune donnée PLU disponible : le règlement n'a pas été importé sur la page Foncier de Mimmoza, et le Géoportail de l'urbanisme ne renvoie "
      + "aucun zonage sur ce point (commune non numérisée, localisation trop imprécise, ou commune au RNU). Invite l'utilisateur à uploader le PDF du PLU.",
  ];
  for (const t of anciennes) {
    const v = texteVisible(t) ?? '';
    na.equal(RENVOI_ANCIENNE_PAGE.test(v), false, v);
    na.match(v, /Aucun|aucun règlement de PLU n'est disponible dans Mimmoza pour cette parcelle/);
  }
  na.equal(texteVisible(textesRepliZonageSeul(false).note_repli), textesRepliZonageSeul(false).note_repli, 'texte actuel : inchangé');
  const hyp = hypotheseEnToutesLettres('marge cible de 18 % du CA HT (hypothèse par défaut [H], modifiable dans la page Bilan promoteur). Marge 18 % ([H] défaut de la page Bilan).');
  na.equal(RENVOI_ANCIENNE_PAGE.test(hyp), false, hyp);
  na.match(hyp, /donnez votre marge cible dans le chat pour la changer/);
  na.match(hyp, /défaut du moteur de bilan/);
});

Deno.test('FONCIER-RENVOIS-1 : descriptions d’outils (vues par le modèle) sans page Foncier / Bilan', async () => {
  // index.ts appelle Deno.serve à l'import : neutralisé le temps de l'import (comme registre-golden.test.ts).
  // deno-lint-ignore no-explicit-any
  const D = Deno as any; const servir = D.serve;
  D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
  // deno-lint-ignore no-explicit-any
  let index: any;
  try { index = await import('../index.ts'); } finally { D.serve = servir; }
  // deno-lint-ignore no-explicit-any
  const outils: any[] = index.TOOLS;
  na.ok(Array.isArray(outils) && outils.length > 20, 'registre TOOLS lu');
  // deno-lint-ignore no-explicit-any
  for (const o of outils as any[]) na.equal(RENVOI_ANCIENNE_PAGE.test(String(o.description ?? '')), false, o.name);
});
