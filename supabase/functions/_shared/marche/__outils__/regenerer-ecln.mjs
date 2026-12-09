// supabase/functions/_shared/marche/__outils__/regenerer-ecln.mjs
// =============================================================================
// BANQUE-ECLN-1 (08/12/2026) — RÉGÉNÉRATION du fichier versionné `../donnees/ecln-prix-departements.json`.
//
// Source : SDES (CGDD/SDES/SDSLC/BSOLL), enquête sur la commercialisation des logements neufs (ECLN), jeu DiDo
// « Données départementales sur la commercialisation des logements neufs » (id 63ecafe2c23793f3638edf24), fichier
// « Ventes aux particuliers - Données trimestrielles brutes » (rid 95e4190c-4d70-403f-9537-5b71fd005b1c).
// Licence : « fr-lo » dans la métadonnée DiDo = licence ouverte (décret n° 2017-638, mentions légales du SDES).
//
// Aucune valeur n'est estimée : un prix « secret », absent, nul ou non numérique est écrit `null`, avec la valeur
// publiée telle quelle dans `prixM2Publie`. Le script REFUSE d'écrire si un département n'a pas ses trois lignes
// (Collectif, Individuel, Tous logements) ou si les réservations Collectif + Individuel ≠ Tous logements.
//
// Usage (Node 22+, aucune dépendance, depuis la racine du dépôt) — chaque trimestre, après la publication SDES :
//   node supabase/functions/_shared/marche/__outils__/regenerer-ecln.mjs --millesime 2026-11 --trimestre 2026-T3 --date-publication 2026-11-24 --consulte-le 2026-12-08
//   node supabase/functions/_shared/marche/__outils__/regenerer-ecln.mjs ... --verifier          (compare au fichier versionné, n'écrit rien)
//   node supabase/functions/_shared/marche/__outils__/regenerer-ecln.mjs ... --depuis-fichier lignes.json   (lignes déjà téléchargées)
// PowerShell (Windows), même commande. Le millésime DiDo (« 2026-11 ») et sa date de diffusion se lisent sur
// https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datasets/63ecafe2c23793f3638edf24 (champ datafiles[].millesimes).
// Le réseau va vers data.statistiques.developpement-durable.gouv.fr (quelques dizaines de Ko, 6 pages de 50 lignes).
// =============================================================================
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DATASET_ID = '63ecafe2c23793f3638edf24';
const RID = '95e4190c-4d70-403f-9537-5b71fd005b1c';
const API = 'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1';
const SORTIE_DEFAUT = fileURLToPath(new URL('../donnees/ecln-prix-departements.json', import.meta.url));
const TYPES = { 'Collectif': 'collectif', 'Individuel': 'individuel', 'Tous logements': 'tousLogements' };

function args(argv) {
  const o = { verifier: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--verifier') o.verifier = true;
    else if (a.startsWith('--')) o[a.slice(2)] = argv[++i];
  }
  for (const k of ['millesime', 'trimestre', 'date-publication', 'consulte-le']) if (!o[k]) throw new Error(`Paramètre --${k} manquant.`);
  if (!/^\d{4}-\d{2}$/.test(o.millesime)) throw new Error('--millesime attendu au format AAAA-MM (millésime DiDo).');
  if (!/^\d{4}-T[1-4]$/.test(o.trimestre)) throw new Error('--trimestre attendu au format AAAA-Tn.');
  for (const k of ['date-publication', 'consulte-le']) if (!/^\d{4}-\d{2}-\d{2}$/.test(o[k])) throw new Error(`--${k} attendue au format AAAA-MM-JJ.`);
  return o;
}

async function telecharger(millesime, trimestre) {
  const lignes = [];
  let url = `${API}/datafiles/${RID}/rows?millesime=${encodeURIComponent(millesime)}&page=1&pageSize=50&TRIMESTRE=eq:${encodeURIComponent(trimestre)}`;
  for (let garde = 0; url && garde < 50; garde++) {
    const r = await fetch(url, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(`DiDo : HTTP ${r.status} sur ${url}`);
    const j = await r.json();
    lignes.push(...(Array.isArray(j.data) ? j.data : []));
    url = typeof j.nextPage === 'string' && j.nextPage ? j.nextPage : null;
  }
  return lignes;
}

/** Valeur publiée → nombre > 0, sinon null (secret, absent, 0 sans réservation, texte). */
const valeur = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim()) && Number(v) > 0 ? Number(v) : null);
const publie = (v) => (v === null || v === undefined ? null : String(v));

export function construire(lignes, { millesime, trimestre, datePublication, consulteLe }) {
  const deps = new Map();
  for (const l of lignes) {
    if (l.TRIMESTRE !== trimestre) throw new Error(`Ligne d'un autre trimestre : ${l.TRIMESTRE}`);
    const cle = TYPES[l.TYPE_LGT];
    if (!cle) throw new Error(`TYPE_LGT inconnu : ${l.TYPE_LGT}`);
    const code = String(l.DEP_CODE).trim().toUpperCase();
    const d = deps.get(code) ?? { libelle: String(l.DEP_LIBELLE ?? '').trim() || null };
    if (d[cle]) throw new Error(`Doublon ${code} ${l.TYPE_LGT}`);
    const resa = Number(l.RESA);
    if (!Number.isInteger(resa) || resa < 0) throw new Error(`RESA illisible ${code} ${l.TYPE_LGT} : ${l.RESA}`);
    const e = { reservations: resa, prixM2: valeur(l.PRIX_M2), prixM2Publie: publie(l.PRIX_M2) };
    if (cle === 'individuel') Object.assign(e, { prixMoyenLogement: valeur(l.PRIX_MOY_IND), prixMoyenLogementPublie: publie(l.PRIX_MOY_IND) });
    d[cle] = e;
    deps.set(code, d);
  }
  for (const [code, d] of deps) {
    for (const k of Object.values(TYPES)) if (!d[k]) throw new Error(`Ligne manquante : ${code} ${k}`);
    if (d.collectif.reservations + d.individuel.reservations !== d.tousLogements.reservations) throw new Error(`Réservations incohérentes : ${code}`);
  }
  const [annee, t] = trimestre.split('-T').map(Number);
  const debut = `${annee}-${String((t - 1) * 3 + 1).padStart(2, '0')}-01`;
  const fin = `${annee}-${['03-31', '06-30', '09-30', '12-31'][t - 1]}`;
  const tri = (a, b) => a.localeCompare(b, 'fr', { numeric: true });
  return {
    schema: 'ecln-prix-departements/v1',
    source: {
      producteur: 'SDES — Service des données et études statistiques (CGDD/SDES/SDSLC/BSOLL)',
      enquete: 'Enquête sur la commercialisation des logements neufs (ECLN)',
      jeu: 'Données départementales sur la commercialisation des logements neufs',
      fichier: 'Ventes aux particuliers - Données trimestrielles brutes',
      datasetId: DATASET_ID,
      datafileRid: RID,
      millesimeDido: millesime,
      trimestre,
      periode: { debut, fin },
      datePublication: datePublication,
      consulteLe,
      urlJeu: `https://www.statistiques.developpement-durable.gouv.fr/catalogue?page=dataset&datasetId=${DATASET_ID}`,
      urlApi: `${API}/datafiles/${RID}/rows?millesime=${millesime}&TRIMESTRE=eq:${trimestre}`,
      urlMetadonnees: `${API}/datasets/${DATASET_ID}`,
      licence: {
        identifiantDido: 'fr-lo',
        libelle: 'Licence ouverte (décret n° 2017-638) — réutilisation libre, y compris commerciale, sans altération, en citant la source et la date de mise à jour',
        url: 'https://www.statistiques.developpement-durable.gouv.fr/mentions-legales',
        mention: `Source : SDES, enquête ECLN, données départementales, ${trimestre} (millésime ${millesime}, publié le ${datePublication.split('-').reverse().join('/')})`,
      },
      unite: {
        prixM2: '€/m², prix TTC MOYEN des logements neufs réservés par des particuliers au cours du trimestre (colonne PRIX_M2 : « Prix TTC moyen au m² des logements neufs réservés par des particuliers, en euros ») ; prix à la réservation, hors frais de notaire et frais divers, parking non compris dans le prix',
        prixMoyenLogement: '€ TTC par logement, maisons (individuel) seulement (colonne PRIX_MOY_IND)',
        reservations: 'nombre de logements réservés par des particuliers au cours du trimestre (colonne RESA)',
        surface: 'surface de référence du prix au m² non précisée dans les pages consultées',
      },
      champ: 'Programmes (permis) de 5 logements et plus destinés à la vente, France métropolitaine ; ventes aux particuliers (ventes en bloc exclues) ; constructions de particuliers pour leur propre occupation exclues',
      types: { collectif: 'Appartement (logements collectifs)', individuel: 'Maison (logements individuels de programmes de 5 logements et plus)', tousLogements: 'ensemble, JAMAIS utilisé comme repère d’un type' },
      secret: 'Valeur couverte par le secret statistique (« secret ») ou sans réservation (« 0 ») : prixM2 = null, valeur publiée dans prixM2Publie. Jamais estimée.',
      methodologie: [
        'Notice méthodologique SDES (mise à jour février 2023) : « prix à la réservation TTC du logement, hors frais de notaire et frais divers » ; « Si le lot contient un parking, il n’est pas pris en compte dans le prix » ; chiffres des trimestres précédents « susceptibles d’avoir été révisés » — https://www.dre.paca.developpement-durable.gouv.fr/IMG/pdf/notice_methodologique_sdes_ecln-vdef.pdf',
        'Présentation de l’enquête (champ : permis de 5 logements et plus destinés à la vente, France métropolitaine) — https://www.statistiques.developpement-durable.gouv.fr/enquete-sur-la-commercialisation-des-logements-neufs-ecln',
        `Publication « Commercialisation des logements neufs — vente aux particuliers au ${t === 1 ? '1er' : `${t}e`} trimestre ${annee} » — https://www.statistiques.developpement-durable.gouv.fr/commercialisation-des-logements-neufs-vente-aux-particuliers-au-${t === 1 ? '1er' : `${t}e`}-trimestre-${annee}`,
      ],
    },
    departements: Object.fromEntries([...deps.entries()].sort(([a], [b]) => tri(a, b))),
  };
}

const enJson = (o) => `${JSON.stringify(o, null, 2)}\n`;

async function principal() {
  const o = args(process.argv.slice(2));
  const lignes = o['depuis-fichier'] ? JSON.parse(readFileSync(o['depuis-fichier'], 'utf8')) : await telecharger(o.millesime, o.trimestre);
  const doc = construire(lignes, { millesime: o.millesime, trimestre: o.trimestre, datePublication: o['date-publication'], consulteLe: o['consulte-le'] });
  const sortie = o.sortie ?? SORTIE_DEFAUT;
  const n = Object.keys(doc.departements).length;
  if (o.verifier) {
    const actuel = readFileSync(sortie, 'utf8');
    const ok = actuel === enJson(doc);
    console.log(ok ? `Identique au fichier versionné (${n} départements).` : `DIFFÉRENT du fichier versionné : ${sortie}`);
    process.exit(ok ? 0 : 1);
  }
  writeFileSync(sortie, enJson(doc));
  console.log(`Écrit : ${sortie} (${n} départements, ${lignes.length} lignes, ${o.trimestre}).`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) principal().catch((e) => { console.error(e.message); process.exit(1); });
