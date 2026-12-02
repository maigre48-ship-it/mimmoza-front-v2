// supabase/functions/_shared/marche/__outils__/essai-reel.ts
// MARCHE-1 — validation sur DONNÉES RÉELLES (à lancer par Albé : la VM n'a pas accès à data.gouv.fr).
// Lit des fichiers geo-dvf (CSV d'Etalab, Licence Ouverte 2.0, https://files.data.gouv.fr/geo-dvf/latest/csv/<année>/communes/<dép>/<insee>.csv)
// déjà téléchargés, passe les lignes dans le moteur, affiche l'étude (aucun réseau, aucune base, aucun modèle).
// Usage : node --experimental-transform-types --no-warnings supabase/functions/_shared/marche/__outils__/essai-reel.ts <lat> <lon> <rayon_m> <fichier.csv>...
import { readFileSync } from 'node:fs';
import { construireEtudeMarche, type LigneDvf } from '../etudeMarche.ts';

const [lat, lon, rayon, ...fichiers] = process.argv.slice(2);
if (!fichiers.length) { console.error('usage : essai-reel.ts <lat> <lon> <rayon_m> <fichier.csv>...'); process.exit(2); }
const lignes: LigneDvf[] = [];
const millesimes: number[] = [];
for (const f of fichiers) {
  const l = readFileSync(f, 'utf8').split(/\r?\n/).filter((x) => x.trim());
  const tete = l[0].split(',');
  for (const x of l.slice(1)) { const v = x.split(','); lignes.push(Object.fromEntries(tete.map((h, i) => [h, v[i] ?? '']))); }
  const a = f.match(/(20\d\d)/); if (a) millesimes.push(Number(a[1]));
}
const e = construireEtudeMarche(lignes, {
  centre: { lat: Number(lat), lon: Number(lon) }, centreOrigine: 'point', rayonM: Number(rayon), mois: 24,
  aujourdhui: new Date().toISOString().slice(0, 10), moisDisponibles: 12 * millesimes.length,
  commune: { insee: String(lignes[0]?.code_commune ?? ''), nom: String(lignes[0]?.nom_commune ?? '') },
  source: { nom: 'DVF géolocalisées (DGFiP, Etalab — geo-dvf)', url: 'https://files.data.gouv.fr/geo-dvf/latest/csv', licence: 'Licence Ouverte 2.0', millesimes },
});
console.log(`${lignes.length} lignes lues`);
console.log(JSON.stringify({ synthese: e.synthese, perimetre: e.perimetre.libelle, confiance: e.confiance, segments: e.segments, evolution: e.evolution,
  typologies: e.typologies, exclusions: e.exclusions, avertissements: e.avertissements, manques: e.manques, points_carte: e.carte.points.length }, null, 2));
