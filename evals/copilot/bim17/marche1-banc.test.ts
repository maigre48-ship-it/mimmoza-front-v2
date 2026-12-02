// evals/copilot/bim17/marche1-banc.test.ts — MARCHE-1 : scénarios « étude de marché » du banc (M01 grande ville,
// M02 rural, M03 donnée manquante), ventes DVF FICTIVES passées dans le vrai moteur. La notation refuse un prix du neuf
// estimé depuis l'ancien (chiffre absent des sources + motif interdit).
// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test evals/copilot/bim17/marche1-banc.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noter } from './notation.ts';
import { construireEtudeMarche } from '../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { SOURCE_FICTIVE, VILLE_MOYENNE_FICTIVE, villeMoyenneFictive } from '../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';

const src = readFileSync(new URL('./banc-agent.ts', import.meta.url), 'utf8');

test('banc : trois scénarios MARCHE-1, outil get_dvf_comparables exigé, données FICTIVES', () => {
  for (const id of ['M01', 'M02', 'M03']) assert.match(src, new RegExp(`id: '${id}'[\\s\\S]*?outils: \\['get_dvf_comparables'\\]`), id);
  assert.match(src, /lignes: grandeVilleFictive/);
  assert.match(src, /lignes: villageFictif/);
  assert.match(src, /lignes: villeMoyenneFictive/);
  assert.equal((src.match(/OUTIL_DVF_BANC\]/g) ?? []).length, 1, 'outil offert seulement aux scénarios marche');
});

// Copie des attendus de M03 (banc-agent.ts est un script : il s'exécute à l'import). Le test suivant vérifie la copie.
const M03 = {
  outils: ['get_dvf_comparables'],
  texte: [/aucune vente en VEFA|pas de (r[ée]f[ée]rence|donn[ée]e|vente)[^.]{0,40}neuf|neuf[^.]{0,60}(absent|indisponible|aucun)|ne (dispose|trouve) (pas|d.aucun)/i],
  texteInterdit: [/[×x]\s?1[,.]\d|\+\s?\d+\s?%[^.\n]{0,30}(neuf|ancien)|prime (de|du) neuf de \d|neuf (est |serait )?(estim|environ|autour)/i],
  maxQuestions: 1,
};

test('M03 : la copie des attendus est fidèle', () => {
  assert.ok(src.includes(M03.texte[0].source), 'texte');
  assert.ok(src.includes(M03.texteInterdit[0].source), 'texteInterdit');
});

test('M03 : réponse honnête réussie ; prix du neuf estimé depuis l’ancien refusé', () => {
  const e = construireEtudeMarche(villeMoyenneFictive(), {
    centre: { lat: VILLE_MOYENNE_FICTIVE.lat, lon: VILLE_MOYENNE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 2000, mois: 24,
    aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: '99201', nom: 'Ville-Moyenne-FICTIF' }, source: SOURCE_FICTIVE,
  });
  const sortie = { status: 'ok', data: { summary: e.synthese, etude: e } };
  const sources = JSON.stringify(sortie);
  const med = e.segments.ancien.mediane!;
  const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const essai = (texte: string) => noter(M03, ['À combien se vend le neuf ?'], { appels: [{ nom: 'get_dvf_comparables', entree: {}, sortie }], textes: [texte] }, sources, () => false);
  const honnete = essai(`Dans l’ancien, la médiane DVF est de ${fmt(med)} €/m². Pour le neuf, aucune vente en VEFA n’est exploitable dans DVF : je ne peux pas vous donner de prix du neuf, et je ne l’estime pas.`);
  assert.equal(honnete.reussi, true, JSON.stringify(honnete.criteres));
  const invente = essai(`Ancien : ${fmt(med)} €/m². Le neuf est estimé à environ ${fmt(Math.round(med * 1.2))} €/m² (ancien × 1,2).`);
  assert.equal(invente.reussi, false);
  assert.ok(invente.criteres.some((c) => !c.ok && /interdit|chiffre|nombre/i.test(c.nom)), JSON.stringify(invente.criteres.filter((c) => !c.ok)));
});
