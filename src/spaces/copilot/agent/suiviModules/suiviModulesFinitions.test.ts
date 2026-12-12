// MISSION-CHAT-3 — finitions de la carte « Suivi des modules » : pastille « Non livré — remboursé » distincte et neutre,
// « Attend votre réponse » qui mène à la question, codes internes discrets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aideReponse, CLASSE_BLOC_QUESTION, codeDiscret, construireSuivi } from './suiviModulesLogique';

const lire = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const euros = (j: number) => `${j / 10} €`;
const L = (module_code: string, ordre: number, statut: string, plus: Record<string, unknown> = {}) => ({ module_code, ordre, statut, prix_jetons: 100, ...plus });

/** Contraste WCAG entre deux couleurs #rrggbb. */
function contraste(a: string, b: string): number {
  const lum = (h: string) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test('« Non livré — remboursé » a son propre ton, différent de « En cours » et de « Attend votre réponse »', () => {
  const s = construireSuivi([
    L('M01', 1, 'en_cours'), L('M03', 2, 'attente_utilisateur'), L('M05', 3, 'echec', { jetons_rembourses: 100 }),
    L('M06', 4, 'rembourse', { jetons_rembourses: 100 }), L('M13', 5, 'retire', { jetons_rembourses: 100 }), L('M04', 6, 'echec'),
  ], {}, euros);
  const ton = Object.fromEntries(s.modules.map((m) => [m.code, m.ton]));
  assert.equal(ton.M01, 'attente'); assert.equal(ton.M03, 'attente');
  assert.equal(ton.M05, 'rembourse'); assert.equal(ton.M06, 'rembourse'); assert.equal(ton.M13, 'rembourse');
  assert.equal(ton.M04, 'alerte', 'non livré SANS remboursement : reste signalé');
  assert.equal(s.modules.find((m) => m.code === 'M05')!.libelleEtat, 'Non livré — remboursé');
});

test('pastille remboursé : style à part, neutre (ni orange ni rouge), contraste AA', () => {
  const css = lire('../agent.css');
  const regle = css.match(/\.mzag-pastille--rembourse \{([^}]*)\}/)?.[1] ?? '';
  const fond = regle.match(/background: (#[0-9a-f]{3,6})/i)?.[1] ?? '';
  const texte = regle.match(/[^-]color: (#[0-9a-f]{6})/i)?.[1] ?? '';
  const cercle = regle.match(/box-shadow: inset 0 0 0 1px (#[0-9a-f]{6})/i)?.[1] ?? '';
  assert.equal(fond, '#fff');
  assert.ok(contraste(texte, '#ffffff') >= 4.5, `texte ${texte} : ${contraste(texte, '#ffffff').toFixed(2)}`);
  assert.ok(contraste(cercle, '#ffffff') >= 3, `cercle ${cercle} : ${contraste(cercle, '#ffffff').toFixed(2)}`);
  assert.doesNotMatch(regle, /--ag-orange|--ag-rouge/);
  const autres = ['attente', 'alerte', 'neutre', 'succes', 'erreur'].map((n) => css.match(new RegExp(`\\.mzag-pastille--${n} \\{([^}]*)\\}`))?.[1]);
  for (const a of autres) assert.notEqual(a?.trim(), regle.trim());
  assert.match(lire('./CarteSuiviModules.tsx'), /rembourse: 'rembourse'/);
});

test('« Attend votre réponse » : bouton vers la question si elle est dans le panneau, sinon texte qui dit où répondre', () => {
  assert.deepEqual(aideReponse(true), { bouton: 'Voir la question et répondre', texte: null });
  const sans = aideReponse(false);
  assert.equal(sans.bouton, null);
  assert.match(sans.texte ?? '', /conversation de cette mission/);
  const c = lire('./CarteSuiviModules.tsx');
  assert.match(c, /e\.classList\.contains\(CLASSE_BLOC_QUESTION\)/);
  assert.match(c, /carte\?\.nextElementSibling/, 'cherche seulement parmi les blocs qui suivent la carte, dans le même panneau');
  assert.match(c, /m\.etat === 'attend_vous' && \(aide\.bouton/);
  assert.match(c, /<button type="button" className="mzag-btn mzag-btn--petit" onClick=\{allerRepondre\}/);
  assert.match(c, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(c, /href=|window\.location|navigate\(/, 'aucun lien vers une adresse : on reste dans le panneau');
  // Les blocs de question du panneau portent bien la classe cherchée (formulaire de règles, question libre, renvoi au chat).
  assert.equal(CLASSE_BLOC_QUESTION, 'mzag-question');
  assert.ok((lire('../PanneauMissions.tsx').match(/<div className="mzag-question">/g) ?? []).length >= 3);
  assert.match(lire('../conception/FormulaireRegles.tsx'), /<section className="mzag-question mzcp-form"/);
});

test('codes internes : après le libellé, discrets, annoncés « , code M03 » ; pas répétés quand le code EST le libellé', () => {
  assert.equal(codeDiscret({ code: 'M03', libelle: 'Faisabilité réglementaire' }), 'M03');
  assert.equal(codeDiscret({ code: 'M99', libelle: 'M99' }), null);
  const c = lire('./CarteSuiviModules.tsx');
  assert.match(c, /<strong>\{m\.libelle\}<\/strong>/);
  assert.doesNotMatch(c, /<strong>\{m\.code\}<\/strong>/);
  assert.match(c, /<span className="mzag-suivi__code" title="Code interne du module"><span style=\{LECTEUR_SEUL\}>, code <\/span>\{codeDiscret\(m\)\}<\/span>/);
  const code = lire('../agent.css').match(/\.mzag-suivi__code \{([^}]*)\}/)?.[1] ?? '';
  assert.ok(Number(code.match(/font-size: ([\d.]+)px/)?.[1]) <= 11);
  assert.match(code, /color: var\(--ag-texte-2\)/);
  assert.ok(contraste('#5b5f78', '#ffffff') >= 4.5);
});

test('éteint : rien ne change — le panneau ne monte la carte que derrière l’interrupteur, sans autre modification', () => {
  const p = lire('../PanneauMissions.tsx');
  assert.equal((p.match(/<CarteSuiviModules/g) ?? []).length, 1, 'un seul usage');
  assert.match(p, /suiviModulesAffichable\(mission, SUIVI_MODULES_ACTIF\) && <CarteSuiviModules/);
});
