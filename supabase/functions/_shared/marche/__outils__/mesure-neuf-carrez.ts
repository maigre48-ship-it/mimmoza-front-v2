// supabase/functions/_shared/marche/__outils__/mesure-neuf-carrez.ts — NEUF-CARREZ-1 (outil, hors production)
// Mesure, sur des fichiers geo-dvf COMMUNAUX réels (<dossier>/<insee>-<année>.csv, ex. C:\Users\maigr\Dev\_dvf-reel),
// combien de ventes VEFA ont un prix au m² par la vue `dvf` (surface bâtie seulement, simulée par vue-dvf.ts) et par la
// règle de get_dvf_comparables (surface bâtie, à défaut surface Carrez du lot unique), par type. Aucun réseau.
//   node --import ./scripts/crochets-tests.mjs --experimental-strip-types --no-warnings \
//        supabase/functions/_shared/marche/__outils__/mesure-neuf-carrez.ts <dossier>
import { readFileSync } from 'node:fs';
import { ventesDepuisLignes, NATURE_VEFA } from '../etudeMarche.ts';
import { segmenterVentesDvf } from '../segmentsDvf.ts';
import { versVueDvf, filtreFonction } from '../__fixtures__/vue-dvf.ts';
const D = process.argv[2];
const lire = (f: string) => { const l = readFileSync(f,'utf8').split(/\r?\n/).filter(x=>x.trim()); const t=l[0].split(','); return l.slice(1).map(x=>{const v=x.split(',');return Object.fromEntries(t.map((h,i)=>[h,v[i]??'']));}); };
for (const insee of ['64065','64102','69383']) for (const ans of [[2025],[2024,2025],[2021,2022,2023,2024,2025]]) {
  const lignes = ans.flatMap(a=>lire(`${D}/${insee}-${a}.csv`));
  const mutsV = new Set(lignes.filter(x=>x.nature_mutation===NATURE_VEFA).map(x=>x.id_mutation)).size;
  const seg = segmenterVentesDvf(versVueDvf(lignes as any).filter(filtreFonction));
  const vA = seg?.parType.neuf.Appartement.transactions ?? 0, vM = seg?.parType.neuf.Maison.transactions ?? 0;
  const lu = ventesDepuisLignes(lignes);
  const n = lu.ventes.filter(v=>v.segment==='neuf');
  const c = (f:(v:any)=>boolean)=>n.filter(f).length;
  const ec: Record<string,number> = {}; for (const e of lu.ecartees.filter(e=>e.segment==='neuf')) ec[e.motif]=(ec[e.motif]??0)+1;
  console.log([insee, ans.join('+'), mutsV, `vue A${vA}/M${vM}`, `moteur A${c(v=>v.type==='Appartement')}(bâti ${c(v=>v.type==='Appartement'&&v.sourceSurface!=='carrez')}, carrez ${c(v=>v.type==='Appartement'&&v.sourceSurface==='carrez')}) M${c(v=>v.type==='Maison')}(bâti ${c(v=>v.type==='Maison'&&v.sourceSurface!=='carrez')}, carrez ${c(v=>v.type==='Maison'&&v.sourceSurface==='carrez')})`, JSON.stringify(ec), `seg_ecl ${JSON.stringify(seg?.exclusions)}`].join(' | '));
}
