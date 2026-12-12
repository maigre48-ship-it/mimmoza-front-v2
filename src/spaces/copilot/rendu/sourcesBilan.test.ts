// src/spaces/copilot/rendu/sourcesBilan.test.ts
// SOURCES-BILAN-1 — ce que le client LIT dans la carte du bilan du tchat et dans l'export de la réponse quand les
// interrupteurs COPILOT_BILAN_HYPOTHESES_COUT et COPILOT_BILAN_DUREES sont allumés : ni nom de fichier ni constante du
// code, espace des milliers, marque [H] toujours accompagnée de sa légende (texte du moteur, libellé centralisé dans
// MARQUE_H). Interrupteurs éteints : carte identique, à l'octet, au rendu figé. Sorties du moteur recalculées ici
// (opération FICTIVE « Résidence d'essai »).
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { calculerBilanProgramme } from '../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { LEGENDE_H, MARQUE_H } from '../../../../supabase/functions/_shared/texte/client.ts';
import { complementDpgf, travauxDpgfDuContexte } from '../../../../supabase/functions/copilot-chat/agent/chaine-rendus.ts';
import { MENTION_CALENDRIER, lireCalendrierBilan } from './calendrierBilan.ts';
import { lireCoutTravauxBilan } from './coutTravauxBilan.ts';
import { buildResponseReport } from '../exports/responseExportModel.ts';

const { CopilotFinancialCard } = await import('../components/CopilotFinancialCard.tsx');

const E = { titre: 'Résidence d’essai (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900_000, cout_travaux_eur_m2_sdp: 1900 };
const { cout_travaux_eur_m2_sdp: _sansCout, ...E_SANS_COUT } = E;
const DPGF = {
  lots: [{ code: '01', libelle: 'VRD', montantHT: 96_000 }, { code: '03', libelle: 'Gros œuvre', montantHT: 1_180_000 }, { code: '18', libelle: 'Aménagements extérieurs', montantHT: 58_000 }],
  totalLotsHT: 1_334_000, source: 'DPGF de la maquette 3D (chiffrage FICTIF d’essai, valeur 2026-11) — estimation', aleasTaux: 0.05, lignesARenseigner: 0, complet: true,
  coefficientRegional: 1.04, departement: '64', dateValeur: '2026-11',
};
const LES_DEUX = { durees: true, hypothesesCout: true };
type Sortie = { status: string; data: Record<string, unknown> };
const figer = (v: unknown) => JSON.parse(JSON.stringify(v)) as Sortie;
const carte = (output: unknown, id = 'tc-eteint') => renderToStaticMarkup(createElement(CopilotFinancialCard as never, { call: { id, name: 'calculer_bilan_financier', status: 'success', output }, onSend: () => undefined } as never));
const sansBalises = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const reponse = (output: unknown) => ({ id: 'm1', role: 'assistant', text: 'Bilan (opération fictive).', createdAt: '2026-12-12T10:00:00Z', status: 'complete', toolCalls: [{ id: 'tc', name: 'calculer_bilan_financier', status: 'success', output }] });
const rapport = (output: unknown) => buildResponseReport({ question: 'Bilan ?', response: reponse(output) as never }, '2026-12-12T10:05:00Z');
/** Partie de la carte ajoutée par les interrupteurs : l'encart du coût, puis le calendrier et les frais financiers. */
const blocsNouveaux = (h: string): string => {
  const cout = h.indexOf('data-encart="cout-travaux"'), cal = h.indexOf('Calendrier de l’opération');
  const debuts = [cout, cal].filter((i) => i >= 0);
  assert.ok(debuts.length > 0);
  const encart = cout >= 0 ? h.slice(cout, h.indexOf('</p></div>', cout)) : '';
  // Le calendrier et les frais financiers finissent à leur mention ; ce qui suit est la carte d'avant (inventaire, non modifiée).
  return sansBalises(`${encart} ${cal >= 0 ? h.slice(cal, h.indexOf(MENTION_CALENDRIER, cal)) : ''}`);
};

const INTERNE = /\.(?:tsx?|mjs|cjs|js|json|md)\b|DEFAULT_ASSUMPTIONS|BilanPromoteurPage|constructionCostRefs|\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b|\b[a-z]+(?:_[a-z0-9]+)+\b|défaut du moteur \(/;
const DEFAUT = figer(calculerBilanProgramme(E_SANS_COUT, null, { hypothesesCout: true }));
const DEFAUT_DUREES = figer(calculerBilanProgramme(E_SANS_COUT, null, LES_DEUX));
const DONNE = figer(calculerBilanProgramme(E, null, LES_DEUX));
const AVEC_DPGF = figer(calculerBilanProgramme(E_SANS_COUT, complementDpgf(travauxDpgfDuContexte(DPGF)!), LES_DEUX));
const DUREES_SEULES = figer(calculerBilanProgramme(E, null, { durees: true }));
const TOUT_DONNE = figer(calculerBilanProgramme({ ...E, aleas_pct: 4, duree_acquisition_mois: 4, duree_permis_mois: 8, duree_purge_recours_mois: 3, duree_travaux_mois: 20, duree_commercialisation_mois: 18, taux_credit_pct: 5 }, null, LES_DEUX));
const CAS: readonly [string, Sortie][] = [['ratio par défaut', DEFAUT], ['ratio par défaut + durées', DEFAUT_DUREES], ['coût donné + durées', DONNE], ['DPGF + durées', AVEC_DPGF], ['durées seules', DUREES_SEULES], ['tout donné', TOUT_DONNE]];

test('ÉTEINT — carte identique, à l’octet, au rendu figé (62126f1b) : aucune légende, aucun texte ajouté', () => {
  const eteint = figer(calculerBilanProgramme(E, null, {}));
  const h = carte(eteint);
  assert.equal(h, readFileSync(new URL('./__fixtures__/bilan-calendrier-ui-1/carte-eteint-62126f1b.html', import.meta.url), 'utf8'));
  assert.ok(!h.includes('data-legende') && !h.includes(LEGENDE_H));
  assert.ok(!rapport(eteint).sections.flatMap((s) => s.notes).includes(LEGENDE_H));
});

test('ALLUMÉ — carte : aucun nom de fichier ni de constante du code dans l’encart du coût, le calendrier et les frais', () => {
  for (const [nom, s] of CAS) {
    const t = blocsNouveaux(carte(s));
    assert.ok(!INTERNE.test(t), `${nom} : ${INTERNE.exec(t)?.[0]}`);
    assert.ok(!/conforme/i.test(t), nom);
  }
  const t = sansBalises(carte(DEFAUT));
  assert.ok(t.includes(`Source ${MARQUE_H} 1 850 €/m² SDP, défaut du moteur de bilan Mimmoza : moyenne nationale, gamme standard`));
  assert.ok(t.includes(`Aléas travaux 3 % ${MARQUE_H} valeur par défaut du bilan Mimmoza`));
  assert.ok(sansBalises(carte(DONNE)).includes('Source 1 900 €/m² SDP donné par l’utilisateur, pris tel quel'));
});

test('ALLUMÉ — export de la réponse : mêmes textes que la carte, sans vocabulaire du code', () => {
  for (const [nom, s] of CAS) {
    const sections = rapport(s).sections;
    const nouveaux = sections.flatMap((x) => x.tables).filter((t) => /^(Coût des travaux — hypothèses|Calendrier de l’opération|Jalons de l’opération|Frais financiers)/.test(t.title));
    const textes = nouveaux.flatMap((t) => [t.title, ...t.columns, ...t.rows.flat().filter((c): c is string => typeof c === 'string')]);
    assert.ok(textes.length > 0, nom);
    for (const t of textes) assert.ok(!INTERNE.test(t), `${nom} : « ${t} »`);
    const cout = lireCoutTravauxBilan(s.data), cal = lireCalendrierBilan(s.data);
    for (const l of cout?.lignes ?? []) assert.ok(textes.includes(l.libelle), `${nom} : ${l.libelle}`);
    for (const d of cal?.dureesSupposees ?? []) assert.ok(!INTERNE.test(d), `${nom} : « ${d} »`);
  }
});

test('marque d’hypothèse — toujours avec sa légende (texte du moteur), une seule fois par bloc ; absente sans marque', () => {
  for (const [nom, s] of CAS) {
    const h = carte(s);
    const cout = lireCoutTravauxBilan(s.data), cal = lireCalendrierBilan(s.data);
    // Encart du coût : la légende suit la liste et précède la mention ; l'encart reste d'un seul tenant.
    const debut = h.indexOf('data-encart="cout-travaux"');
    const encart = debut >= 0 ? h.slice(debut, h.indexOf('</p></div>', debut)) : '';
    const marqueDansEncart = sansBalises(encart).replace(LEGENDE_H, '').includes(MARQUE_H);
    assert.equal(cout?.legende ?? null, cout && marqueDansEncart ? LEGENDE_H : null, `coût — ${nom}`);
    assert.equal(encart.split(LEGENDE_H).length - 1, marqueDansEncart ? 1 : 0, `coût — ${nom}`);
    if (marqueDansEncart) assert.ok(encart.indexOf('</dl>') < encart.indexOf(LEGENDE_H) && encart.indexOf(LEGENDE_H) < encart.indexOf('role="note"'), nom);
    // Durées supposées : la légende est dans le volet qui porte les phrases marquées.
    const supposees = cal?.dureesSupposees ?? [];
    const marqueDurees = supposees.some((d) => d.includes(MARQUE_H));
    assert.equal(cal?.legendeMarque ?? null, marqueDurees ? LEGENDE_H : null, `durées — ${nom}`);
    const reste = debut >= 0 ? h.slice(0, debut) + h.slice(debut + encart.length) : h;
    assert.equal(reste.split(LEGENDE_H).length - 1, marqueDurees ? 1 : 0, `durées — ${nom}`);
    // Export : la légende une seule fois en note, seulement si une marque est écrite dans un bloc nouveau.
    const notes = rapport(s).sections.flatMap((x) => x.notes);
    assert.equal(notes.filter((n) => n === LEGENDE_H).length, marqueDansEncart || marqueDurees ? 1 : 0, `export — ${nom}`);
  }
  assert.equal(lireCoutTravauxBilan(TOUT_DONNE.data)!.legende, null);
  assert.equal(lireCalendrierBilan(TOUT_DONNE.data)!.legendeMarque, null);
  // Sortie d'un moteur d'avant ce lot (sans légende) : rien d'inventé par le site.
  const { legende_hypothese: _l, ...ancien } = DEFAUT.data.cout_travaux as Record<string, unknown>;
  assert.equal(lireCoutTravauxBilan({ ...DEFAUT.data, cout_travaux: ancien })!.legende, null);
  assert.ok(!carte({ ...DEFAUT, data: { ...DEFAUT.data, cout_travaux: ancien } }).includes('data-legende'));
});
