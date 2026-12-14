// supabase/functions/copilot-chat/agent/foncier-renvois-1.test.ts
// FONCIER-RENVOIS-1 (14/12/2026) — « tout doit être géré par le chat » : aucun texte montré au client ni aucune consigne
// envoyée au modèle ne renvoie plus vers les anciennes pages (Foncier, Marché, Bilan, Synthèse).
// Lecture des SOURCES (lignes de commentaire ignorées) : chaque chaîne restante serait vue par le client ou par le modèle.
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/** Renvoi vers une ancienne page (pas les onglets d'un fichier Excel, écrits « onglet « Bilan » »). */
export const RENVOI_ANCIENNE_PAGE =
  /(?<!\p{L})(page|onglet|espace) (Foncier|March[ée]|Bilan|Synth[èe]se)(?!\p{L})|ouvrez la page|rendez-vous (dans|sur) la page/iu;

const RACINE = new URL('../../../../', import.meta.url);

/** Fichiers nettoyés par FONCIER-RENVOIS-1. */
const FICHIERS = [
  'supabase/functions/copilot-chat/index.ts',
  'src/spaces/copilot/agent/rapport/bilanExcelMoteurUnique.ts',
];

/**
 * Renvois encore présents en attendant la validation d'Albé (commit « À VALIDER PAR ALBÉ » : descriptions d'outils
 * suivies par les goldens). Vide une fois ce commit appliqué.
 */
const EN_ATTENTE_DE_VALIDATION: readonly string[] = [
  "le parser PLU de Mimmoza, le règlement étant importé manuellement sur la page Foncier. ",
  "règlement au chat ou l'importer sur la page Foncier pour les obtenir. ",
  "get_parcel_plu (règlement importé sur la page Foncier). N'invente jamais une règle chiffrée à ",
  "Utilise le moteur financier partagé avec la page Bilan.",
];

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
