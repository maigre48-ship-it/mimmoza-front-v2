// supabase/functions/_shared/marche/__outils__/mesure-neuf-ecln.ts — NEUF-ECLN-1 (outil, hors production)
// AVANT / APRÈS du repère ECLN sur des fichiers geo-dvf COMMUNAUX réels (<dossier>/<insee>-<année>.csv, ex.
// C:\Users\maigr\Dev\_dvf-reel), fenêtre de l'étude (ventes à partir de <du>, défaut 2024-12-14 = 24 mois avant le
// 14/12/2026) : segment neuf de la vue (surface bâtie), + complément Carrez (NEUF-CARREZ-1), + repère ECLN (NEUF-ECLN-1) ;
// ligne du chat (programme collectif) et détail du Bilan. Aucun réseau.
//   node --import ./scripts/crochets-tests.mjs --experimental-transform-types --no-warnings \
//        supabase/functions/_shared/marche/__outils__/mesure-neuf-ecln.ts <dossier> [du]
import { readFileSync } from 'node:fs';
import { segmenterVentesDvf, type SegmentsDvf } from '../segmentsDvf.ts';
import { versVueDvf, filtreFonction } from '../__fixtures__/vue-dvf.ts';
import { completerSegmentsNeuf, segmentNeufGeoDvf } from '../neufCarrez.ts';
import { segmentsAvecRepereEcln } from '../neufEcln.ts';
import { etudeMarcheSegmentee } from '../etudeMarcheSegments.ts';
import { prixNeufSegmenteEtude } from '../../../../../src/spaces/promoteur/shared/prixNeufEtude.ts';
const D = process.argv[2];
const DU = process.argv[3] ?? '2024-12-14';
const ON = (k: string) => (k === 'COPILOT_ETUDE_MARCHE_SEGMENTS' || k === 'COPILOT_ETUDE_MARCHE_NEUF_ECLN' ? 'actif' : undefined);
const lire = (f: string) => { const l = readFileSync(f, 'utf8').split(/\r?\n/).filter((x) => x.trim()); const t = l[0].split(','); return l.slice(1).map((x) => { const v = x.split(','); return Object.fromEntries(t.map((h, i) => [h, v[i] ?? ''])); }); };
const resume = (s: SegmentsDvf) => (['Appartement', 'Maison'] as const).map((t) => { const x = s.parType.neuf[t]; return `${t[0]} ${x.transactions}${x.statut === 'ok' ? ` méd ${x.mediane}` : ' insuffisant'}`; }).join(' / ');
for (const [insee, nom] of [['64065', 'Ascain'], ['64102', 'Bayonne'], ['69383', 'Lyon 3e']]) {
  const annees = [Number(DU.slice(0, 4)), Number(DU.slice(0, 4)) + 1].filter((a) => a <= 2025);
  // deno-lint-ignore no-explicit-any
  const lignes: any[] = annees.flatMap((a) => lire(`${D}/${insee}-${a}.csv`)).filter((l) => l.date_mutation >= DU);
  const vue = segmenterVentesDvf(versVueDvf(lignes).filter(filtreFonction), { perimetreLibelle: `commune ${insee}`, periodeLibelle: '24 derniers mois' })!;
  const carrez = completerSegmentsNeuf(vue, { neuf: segmentNeufGeoDvf(lignes, { du: DU }), commune: insee, millesimes: annees, du: DU });
  for (const [cas, base] of [['vue seule', vue], ['vue + Carrez', carrez]] as const) {
    const apres = segmentsAvecRepereEcln(base, { lire: ON, codeCommuneOuDepartement: insee })!;
    // deno-lint-ignore no-explicit-any
    const chat = etudeMarcheSegmentee({ marche_dvf: { perimetre: 'commune', perimetre_label: `commune ${insee}` } } as any, { core: { dvf: { segments_dvf: apres } } }, 'collectif') as any;
    const l = chat.marche_dvf.prix_de_sortie_neuf.lignes[0];
    const etude = (s: unknown) => ({ raw_data: { specific: { marche_immobilier: { prix_m2_ancien_statut: 'insuffisant', prix_m2_ancien_type_local: 'Appartement' } }, core: { dvf: { segments_dvf: s } } } });
    const bAv = prixNeufSegmenteEtude(etude(base)).detail, bAp = prixNeufSegmenteEtude(etude(apres)).detail;
    // deno-lint-ignore no-explicit-any
    const e = (apres as any).neuf_repere_ecln?.parType ?? {};
    console.log(`NE1 | ${nom} ${insee} | depuis ${DU} | ${cas} | neuf ${resume(base)} | ECLN A ${e.Appartement?.prix_moyen_eur_m2 ?? '—'} M ${e.Maison?.prix_moyen_eur_m2 ?? '—'}${e.Maison?.indicatif ? ' (M indicatif)' : ''}`
      + ` | chat A : ${l.statut}${l.mediane_eur_m2 ? ` ${l.mediane_eur_m2}` : ''}${l.repere_ecln ? ` + repère ${l.repere_ecln.prix_moyen_eur_m2}` : ''}`
      + ` | Bilan AVANT « ${bAv.texte} » APRÈS « ${bAp.texte}${bAp.repereEcln ? ` » + « ${bAp.repereEcln.texte}` : ''} »`);
  }
}
