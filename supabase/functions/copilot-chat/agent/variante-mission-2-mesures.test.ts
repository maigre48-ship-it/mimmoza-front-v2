// supabase/functions/copilot-chat/agent/variante-mission-2-mesures.test.ts
// =============================================================================
// VARIANTE-MISSION-2 — À VALIDER PAR ALBÉ : montants MESURÉS du bilan de M13 (VRAI exécutant) sur Ascain AP0350, au
// plafond calculé par M06 (1 190 m² de SDP, 16 logements) puis sur la variante B retenue (952 m², 745 m² de SHAB,
// 11 logements). Prix de vente 5 200 € HT/m² = valeur SIMULÉE des tests existants (parcours-mission-1.test.ts) ; les
// autres hypothèses sont les défauts documentés du moteur de bilan. Aucun réseau, base ni modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/variante-mission-2-mesures.test.ts
// =============================================================================
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { ContexteExecution, ResultatModule } from '../../_shared/mission-carte/execution.ts';
import type { SortiesMission } from '../../_shared/projet/pontMission.ts';
import { executeursReels } from './mission-carte-reels.ts';
import { CHAMP_SOURCES_TOUR, executerComparerProgrammesSources } from './variantes-sources.ts';
import { INTERRUPTEUR_VARIANTE_RETENUE, resoudreVarianteRetenue } from './variante-retenue.ts';
import { INTERRUPTEUR_VARIANTE_MISSION, avecVarianteMission } from './variante-mission.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../../_shared/projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const ASCAIN = JSON.parse(readFileSync(new URL('./__fixtures__/faisa-variantes-1/urbanisme-64065000AP0350.json', import.meta.url), 'utf8'));
const ALLUME: Record<string, string> = { [INTERRUPTEUR_VARIANTE_RETENUE]: 'actif', COPILOT_VARIANTES_PROGRAMME: 'actif', [INTERRUPTEUR_VARIANTE_MISSION]: 'actif' };
const DEMANDE = 'Propose trois programmes et sélectionne le meilleur compromis entre rentabilité et qualité architecturale.';

test('À VALIDER PAR ALBÉ — Ascain AP0350 : bilan de M13 au plafond (16 logements) puis sur la variante B retenue (11 logements), prix simulé 5 200 € HT/m²', async () => {
  const entree = { prix_vente_neuf_eur_m2: { valeur: 5500, source: 'utilisateur' }, foncier_eur: { valeur: 400_000, source: 'utilisateur' } };
  const sortie = executerComparerProgrammesSources({ ...entree, [CHAMP_SOURCES_TOUR]: {
    sorties: [{ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data: ASCAIN.synthese } }],
    textes_utilisateur: [DEMANDE, 'Je vise 5 500 €/m² en vente, le terrain est proposé à 400 000 €.'],
  } }) as unknown as { status: string; data: { question_validation: string } };
  const B = resoudreVarianteRetenue(sortie, [
    { role: 'user', texte: DEMANDE }, { role: 'assistant', texte: `Tableau…\n${sortie.data.question_validation}` }, { role: 'user', texte: 'Je retiens la variante B' },
  ], { ...entree, surface_terrain_m2: 1487 });
  assert.ok(B);
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const reels = executeursReels({ appeler: () => Promise.resolve({ status: 'erreur', message: 'aucun outil attendu' }), adresse: 'Parcelle 64065000AP0350, Ascain' });
  const m06: ResultatModule = { blocs: [], artefacts: [], donnees: d.M06 };
  const livres = new Map<CodeModule, ResultatModule>([['M01', { blocs: [], artefacts: [], donnees: d.M01 }], ['M05', { blocs: [], artefacts: [], donnees: { prixNeufM2: null } }]]);
  const ctx = (l: Map<CodeModule, ResultatModule>, code: string): ContexteExecution => ({
    ligne: { code } as never, livres: l, montrerPartiel: () => Promise.resolve(),
    prealable: { prix: { prixEurM2: 5200, base: 'HT', provenance: 'utilisateur', source: 'saisi par l’utilisateur (valeur simulée du test)', perimetre: 'saisi' } },
  });
  const bilan = async (retenue: boolean) => {
    const ex = retenue ? avecVarianteMission({ M06: () => Promise.resolve(m06), M13: reels.M13 }, B, (k) => ALLUME[k]) : { M06: () => Promise.resolve(m06), M13: reels.M13 };
    const l = new Map(livres);
    l.set('M06', await ex.M06!(ctx(l, 'M06')));
    const r = await ex.M13!(ctx(l, 'M13'));
    const s = r.blocs.find((b) => b.type === 'synthese_financiere') as unknown as { ca: { valeur: number }; prixRevient: { valeur: number }; marge: { valeur: number }; tauxMarge: { valeur: number } };
    return { ca_ht: s.ca.valeur, cout_total: s.prixRevient.valeur, resultat: s.marge.valeur, marge_pct: s.tauxMarge.valeur, charge_fonciere_admissible: (r.donnees as Record<string, number>).charge_fonciere_admissible_eur };
  };
  assert.deepEqual(await bilan(false), { ca_ht: 5_259_800, cout_total: 4_313_036, resultat: 946_764, marge_pct: 18, charge_fonciere_admissible: 1_066_415.66 });
  assert.deepEqual(await bilan(true), { ca_ht: 3_874_000, cout_total: 3_176_681, resultat: 697_319, marge_pct: 18, charge_fonciere_admissible: 595_305.57 });
});
