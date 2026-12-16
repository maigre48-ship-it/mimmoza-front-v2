// supabase/functions/_shared/finance/bilan/banqueReprise1.test.ts
// BANQUE-REPRISE-1 (16/12/2026) — interrupteur COPILOT_BILAN_TRESORERIE (éteint par défaut).
// Éteint et sans aucune entrée banque : la sortie de calculer_bilan_financier est celle de main (aucun des trois champs
// BANQUE-MOTEUR-1 `tresorerie`, `postes_a_chiffrer`, `appels_fonds_vefa`). Une entrée banque saisie, l'option
// d'écran `tresorerieMensuelle` ou l'interrupteur allumé les joignent. Données FICTIVES.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/finance/bilan/banqueReprise1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { bilanTresorerieActif, calculateChatBilan, calculerBilanProgramme, INTERRUPTEUR_BILAN_TRESORERIE, optionsBilanChat, tresorerieDepuisChiffresEntree } from '../chatBilan.ts';

const REF = { sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900_000, cout_travaux_eur_m2_sdp: 1900, base_prix_vente: 'TTC' } as const;
const CHAMPS = ['tresorerie', 'postes_a_chiffrer', 'appels_fonds_vefa'] as const;
// deno-lint-ignore no-explicit-any
const data = (o: unknown): Record<string, any> => (o as { data: Record<string, unknown> }).data;
const sansEnv = <T>(f: () => T): T => {
  const avant = Deno.env.get(INTERRUPTEUR_BILAN_TRESORERIE);
  Deno.env.delete(INTERRUPTEUR_BILAN_TRESORERIE);
  try { return f(); } finally { if (avant !== undefined) Deno.env.set(INTERRUPTEUR_BILAN_TRESORERIE, avant); }
};
const avecEnv = <T>(v: string, f: () => T): T => {
  const avant = Deno.env.get(INTERRUPTEUR_BILAN_TRESORERIE);
  Deno.env.set(INTERRUPTEUR_BILAN_TRESORERIE, v);
  try { return f(); } finally { if (avant === undefined) Deno.env.delete(INTERRUPTEUR_BILAN_TRESORERIE); else Deno.env.set(INTERRUPTEUR_BILAN_TRESORERIE, avant); }
};

test('lecture de l’interrupteur : seule la valeur exacte « actif » allume (secret individuel ou liste)', () => {
  assert.equal(bilanTresorerieActif(() => undefined), false);
  assert.equal(bilanTresorerieActif((k) => (k === INTERRUPTEUR_BILAN_TRESORERIE ? 'oui' : undefined)), false);
  assert.equal(bilanTresorerieActif((k) => (k === INTERRUPTEUR_BILAN_TRESORERIE ? 'actif' : undefined)), true);
  assert.equal(bilanTresorerieActif((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_BILAN_TRESORERIE' : undefined)), true);
  assert.deepEqual(optionsBilanChat(() => undefined), {});
});

test('éteint, sans entrée banque : aucun champ BANQUE-MOTEUR-1, réserve « frais de structure non comptés » inchangée', () => sansEnv(() => {
  for (const o of [calculateChatBilan({ ...REF }), calculateChatBilan({ ...REF }, null, { durees: true }), calculerBilanProgramme({ ...REF, fonds_propres_eur: 300_000 })]) {
    const d = data(o);
    assert.equal(d.resultat_eur !== undefined, true);
    for (const c of CHAMPS) assert.equal(c in d, false, c);
    assert.equal('affichage' in (o as object), false);
    assert.ok(d.reserves.includes('Résultat avant impôt sur les sociétés, frais de structure non comptés.'));
  }
}));

test('éteint, avec une entrée banque saisie : les champs sont joints (entrées facultatives du dossier banque)', () => sansEnv(() => {
  for (const extra of [{ frais_bancaires_eur: 5000 }, { garantie_financiere_achevement_pct_ca_ht: 0.6 }, { appels_fonds_vefa: 'avancement' }]) {
    const d = data(calculateChatBilan({ ...REF, ...extra }));
    assert.ok(d.tresorerie && Array.isArray(d.postes_a_chiffrer) && d.appels_fonds_vefa, JSON.stringify(extra));
  }
}));

test('allumé : champs joints, y compris quand copilot-chat passe ses options explicites ({ durees: true })', () => avecEnv('actif', () => {
  for (const o of [calculateChatBilan({ ...REF }), calculateChatBilan({ ...REF }, null, { durees: true })]) {
    const d = data(o);
    for (const c of CHAMPS) assert.ok(c in d, c);
  }
  // Montants identiques allumé / éteint (seuls des champs sont ajoutés).
  const allume = data(calculateChatBilan({ ...REF }));
  const eteint = sansEnv(() => data(calculateChatBilan({ ...REF })));
  const { tresorerie: _t, postes_a_chiffrer: _p, appels_fonds_vefa: _a, ...reste } = allume;
  assert.deepEqual(reste, eteint);
}));

test('valeur autre que « actif » : éteint', () => avecEnv('oui', () => {
  for (const c of CHAMPS) assert.equal(c in data(calculateChatBilan({ ...REF })), false, c);
}));

test('écran : tresorerieDepuisChiffresEntree joint le détail mensuel même interrupteur éteint', () => sansEnv(() => {
  const t = tresorerieDepuisChiffresEntree({ ...REF });
  assert.ok(t);
}));
