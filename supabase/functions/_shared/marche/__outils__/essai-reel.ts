// supabase/functions/_shared/marche/__outils__/essai-reel.ts
// MARCHE-1 / MARCHE-2 — validation sur DONNÉES RÉELLES (aucun réseau, aucune base, aucun modèle).
// Lit des fichiers geo-dvf (CSV d'Etalab, Licence Ouverte 2.0, https://files.data.gouv.fr/geo-dvf/latest/csv/<année>/communes/<dép>/<insee>.csv)
// déjà téléchargés, passe les lignes dans le moteur, affiche l'étude.
// Usage : node --experimental-transform-types --no-warnings supabase/functions/_shared/marche/__outils__/essai-reel.ts
//           <lat> <lon> <rayon_m> [--type-projet=collectif|individuel] [--type=Appartement|Maison] [--aujourdhui=AAAA-MM-JJ] <fichier.csv>...
import { readFileSync } from 'node:fs';
import { construireEtudeMarche, type LigneDvf, type TypeBien, type TypeProjet } from '../etudeMarche.ts';

const args = process.argv.slice(2);
const options = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=') as [string, string]));
const [lat, lon, rayon, ...fichiers] = args.filter((a) => !a.startsWith('--'));
if (!fichiers.length) { console.error('usage : essai-reel.ts <lat> <lon> <rayon_m> [--type-projet=collectif|individuel] [--type=Appartement|Maison] <fichier.csv>...'); process.exit(2); }
const lignes: LigneDvf[] = [];
const millesimes: number[] = [];
for (const f of fichiers) {
  const l = readFileSync(f, 'utf8').split(/\r?\n/).filter((x) => x.trim());
  const tete = l[0].split(',');
  // geo-dvf ne met pas de guillemets (vérifié sur Ascain, Lyon 3e, Bayonne 2021-2025) : on refuse un fichier qui en a.
  if (l.some((x) => x.includes('"'))) { console.error(`${f} : guillemets présents, format non pris en charge par cet outil`); process.exit(2); }
  for (const x of l.slice(1)) { const v = x.split(','); lignes.push(Object.fromEntries(tete.map((h, i) => [h, v[i] ?? '']))); }
  const a = f.match(/(20\d\d)\D*$/); if (a) millesimes.push(Number(a[1]));
}
const e = construireEtudeMarche(lignes, {
  centre: { lat: Number(lat), lon: Number(lon) }, centreOrigine: 'point', rayonM: Number(rayon), mois: 24,
  aujourdhui: options.aujourdhui ?? new Date().toISOString().slice(0, 10), moisDisponibles: 12 * new Set(millesimes).size,
  typeBien: (options.type as TypeBien | undefined) ?? null, typeProjet: (options['type-projet'] as TypeProjet | undefined) ?? null,
  commune: { insee: String(lignes[0]?.code_commune ?? ''), nom: String(lignes[0]?.nom_commune ?? '') },
  source: { nom: 'DVF géolocalisées (DGFiP, Etalab — geo-dvf)', url: 'https://files.data.gouv.fr/geo-dvf/latest/csv', licence: 'Licence Ouverte 2.0', millesimes },
});
const court = (s: { transactions: number; mediane: number | null; moyenne: number | null; fourchette: { nature: string; bas: number; haut: number } | null }) =>
  ({ ventes: s.transactions, mediane: s.mediane, moyenne: s.moyenne, fourchette: s.fourchette ? `${s.fourchette.nature} ${s.fourchette.bas}-${s.fourchette.haut}` : null });
console.log(`${lignes.length} lignes lues`);
console.log(JSON.stringify({
  synthese: e.synthese, perimetre: e.perimetre.libelle, decalage: e.decalage, confiance: e.confiance,
  reference: { type: e.reference.type, choix: e.reference.choix },
  tous_types: { ancien: court(e.segments.ancien), neuf: court(e.segments.neuf) },
  par_type: Object.fromEntries((['ancien', 'neuf'] as const).flatMap((s) => (['Appartement', 'Maison'] as const).map((t) => {
    const x = e.parType[s][t];
    return [`${s} × ${t}`, { ...court(x), surface_carrez: x.surfaceCarrez, elargissement_propose: x.elargi ? { perimetre: x.elargi.perimetre, ...court(x.elargi.stats) } : null }];
  }))),
  surfaces_neuf: e.surfacesNeuf,
  evolution_par_type: e.evolutionParType,
  typologies: e.typologies, exclusions_perimetre: e.exclusions, exclusions_commune: e.exclusionsCommune, detail_exclusions: e.detailExclusions,
  avertissements: e.avertissements, manques: e.manques, points_carte: e.carte.points.length,
}, null, 2));
