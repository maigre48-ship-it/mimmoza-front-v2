// supabase/functions/copilot-chat/agent/__fixtures__/mep-27-interactions/sorties-eteintes.ts
// =============================================================================
// MEP 27 — sorties du serveur touchées par les cinq branches de la MEP 27, calculées TOUS LES NOUVEAUX INTERRUPTEURS
// ÉTEINTS (COPILOT_ETUDE_MARCHE_SEGMENTS, COPILOT_URBA_MIXITE, COPILOT_GARDE_CHIFFRES, COPILOT_CADASTRE_CACHE,
// COPILOT_FICHE_RELECTURE_DOCUMENT absents de l'environnement). N'utilise QUE des fonctions qui existent déjà dans
// mep-26-essai (a2f7023f) : le même fichier, lancé sur mep-26-essai, a produit `eteint-mep26.json` (empreinte SHA-256 et
// taille du JSON de chaque sortie) ; mep-27-interactions.test.ts recalcule et compare les empreintes. Aucun réseau, base ni modèle. Données : synthèses RÉELLES figées
// (Ascain AP0350, Lyon 3e EM0156), texte RÉEL d'UC 2 d'Ascain ; prix, coûts et foncier : nombres de TEST.
// Régénérer la référence (sur mep-26-essai seulement, jamais sur la branche testée) :
//   MEP27_ECRIRE=1 node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs supabase/functions/copilot-chat/agent/__fixtures__/mep-27-interactions/sorties-eteintes.ts
// =============================================================================
/* eslint-disable @typescript-eslint/no-explicit-any -- sorties libres, comparées en JSON */
// deno-lint-ignore-file no-explicit-any
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { calculerVariantesSourcees, type SortieDuTour } from '../../variantes-sources.ts';
import { calculateChatBilan } from '../../../../_shared/finance/chatBilan.ts';
import { extraireRegles } from '../../../../_shared/urbanisme/regles.ts';
import { pagesAscainUC } from '../../../../_shared/urbanisme/fixtures/jeux.ts';
import { blocContraintes } from '../../../../_shared/urbanisme/bloc.ts';
import { executeursReels } from '../../mission-carte-reels.ts';
import type { CodeModule } from '../../../../_shared/billing/catalogue.ts';
import type { ContexteExecution, ResultatModule } from '../../../../_shared/mission-carte/execution.ts';

export const NOUVEAUX_INTERRUPTEURS_MEP27 = [
  'COPILOT_ETUDE_MARCHE_SEGMENTS', 'COPILOT_URBA_MIXITE', 'COPILOT_GARDE_CHIFFRES', 'COPILOT_CADASTRE_CACHE', 'COPILOT_FICHE_RELECTURE_DOCUMENT',
] as const;

type Obj = Record<string, unknown>;
const lire = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const ASCAIN = lire('../faisa-variantes-1/urbanisme-64065000AP0350.json');
const syn = (data: unknown): SortieDuTour => ({ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data } });
const DEMANDE = 'Propose trois programmes possibles et dis-moi lequel tu recommandes.';
const MARCHE: SortieDuTour = { name: 'get_etude_marche', output: { status: 'ok', source: 'market-study', data: { marche_dvf: { nb_transactions: 128, prix_m2_median: 4931, perimetre: 'commune', segments: 'neuf_et_ancien_melanges' } } } }; // TEST
const COUT: SortieDuTour = { name: 'get_couts_construction', output: { status: 'ok', source: 'couts', data: { cout_eur_m2_sdp: 2145 } } }; // TEST
const ENTREE: any = {
  surface_terrain_m2: 1487,
  prix_vente_neuf_eur_m2: { valeur: 4931, base: 'TTC', source: 'get_etude_marche' },
  cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' },
  mixite_sociale: { part_lls_pct: 60, a_partir_de_logements: 4, article: 'UC 2', page: 24 },
};
const ESSAIS_REELS = { choix_sans_bilan: true, prix_neuf_strict: true, mixite_dite: true };
const BILAN: any = { sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 350000, cout_travaux_eur_m2_sdp: 2100 }; // TEST

// M03 (fiche de relecture) sur les synthèses figées de parcours-integration-2 — même harnais que fiche-document-1.test.ts.
const syntheseFigee = (nom: string): Obj => lire(`../../../../_shared/urbanisme/fixtures/parcours-integration-2/${nom}`).synthese;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const appeler = (s: Obj) => async (nom: string) => nom === 'synthese_urbanisme'
  ? { status: 'ok', source: 'fixture', data: { ...s, summary: s.message_statut, bloc_affichage: blocContraintes(s as never) } }
  : { status: 'error', source: 'test', message: `outil ${nom} non rejoué` };
const ctxM03 = (s: Obj): ContexteExecution => ({ ligne: { code: 'M03' }, montrerPartiel: async () => {}, livres: new Map([['M01', {
  blocs: [], artefacts: [], donnees: { idu: obj(s.parcelle).idu, lat: 45.76, lng: 4.86, code_insee: '69383', contenance_m2: obj(s.parcelle).surface_m2, commune: 'LYON', adresse: 'essai' },
}]]) }) as unknown as ContexteExecution;
const m03 = (s: Obj, fiche: boolean) => executeursReels({ appeler: appeler(s) as never, adresse: 'essai', urbaChiffres: false, plafondSaisi: false, m06Question: false, ficheRelecture: fiche } as never).M03!(ctxM03(s));

// M13 (bilan de la mission) avec un M03 qui porterait une règle de mixité — même harnais que mixite-lls-1.test.ts.
const livre = (donnees: Obj): ResultatModule => ({ blocs: [], artefacts: ['double'], donnees });
const ctxM13 = (m03d: Obj): ContexteExecution => ({ ligne: { code: 'M13' } as never, montrerPartiel: () => Promise.resolve(), livres: new Map<CodeModule, ResultatModule>([
  ['M01', livre({ idu: '64065000AP0350', code_insee: '64065', lat: null, lng: null })], ['M03', livre(m03d)],
  ['M05', livre({ prixNeufM2: 5200, refPrixNeuf: 'double de test', transactionsNeuf: 12 })], ['M06', livre({ sdp_m2: 1190, shab_m2: 1011.5, logements: 16 })],
]) });
const m13 = (m03d: Obj) => executeursReels({ appeler: () => Promise.reject(new Error('aucun outil')), adresse: null, m13Chiffrage: false } as never).M13!(ctxM13(m03d));

/** Toutes les sorties comparées, dans un ordre fixe. `mixiteLue` : règle d'UC 2 telle que plu-reglement-v1 la rend allumé. */
export async function sortiesEteintes(mixiteLue: unknown = { cle: 'mixite_sociale', part_pct: 60, statut: 'extraite' }): Promise<Obj> {
  const SYN = syn(ASCAIN.synthese);
  const SYN_MX = syn({ ...ASCAIN.synthese, mixite: mixiteLue });
  const v = (sorties: SortieDuTour[], textes: string[], essais?: unknown) =>
    calculerVariantesSourcees(ENTREE, { sorties, textes_utilisateur: textes, ...(essais ? { essais_reels: essais } : {}) } as never);
  return {
    variantes_essai_ascain: v([SYN, MARCHE, COUT], [DEMANDE]),
    variantes_synthese_avec_mixite: v([SYN_MX, MARCHE, COUT], [DEMANDE, 'Le terrain est à 300 000 €.']),
    variantes_prix_bailleur_ecrit: v([SYN_MX, MARCHE, COUT], [DEMANDE, 'Le bailleur social nous paie 2 100 € HT/m².']),
    variantes_essais_reels_allumes: v([SYN_MX, MARCHE, COUT], [DEMANDE], ESSAIS_REELS),
    bilan_chat_part_modele: calculateChatBilan({ ...BILAN, nombre_logements: 16, part_lls_pct: 30 }, null, {}),
    bilan_chat_simple: calculateChatBilan(BILAN, null, {}),
    regles_ascain_uc: extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: { libelle: 'PLU Ascain', url: null } }),
    m03_lyon_fiche: await m03(syntheseFigee('synthese-lyon-EM0156.json'), true),
    m03_ascain_fiche: await m03(syntheseFigee('synthese-ascain-AP0350.json'), true),
    m03_ascain_sans_fiche: await m03(syntheseFigee('synthese-ascain-AP0350.json'), false),
    m13_m03_avec_mixite: await m13({ mixite: mixiteLue }),
    m13_m03_sans_mixite: await m13({}),
  };
}

/** Empreinte de chaque sortie : SHA-256 et taille de son JSON. */
export function empreintes(s: Obj): Record<string, { sha256: string; octets: number }> {
  return Object.fromEntries(Object.entries(s).map(([k, v]) => {
    const j = JSON.stringify(v);
    return [k, { sha256: createHash('sha256').update(j).digest('hex'), octets: Buffer.byteLength(j) }];
  }));
}

if (process.env.MEP27_ECRIRE === '1') {
  for (const k of NOUVEAUX_INTERRUPTEURS_MEP27) delete process.env[k];
  const e = empreintes(await sortiesEteintes());
  writeFileSync(new URL('./eteint-mep26.json', import.meta.url), JSON.stringify({ origine: 'mep-26-essai a2f7023f, sorties-eteintes.ts', empreintes: e }, null, 1) + '\n');
  console.log('eteint-mep26.json écrit :', Object.keys(e).length, 'sorties');
}
