// evals/copilot/fiabilite/cas.ts — BANC-FIABILITE-1 (07/12/2026)
// Cas de FIABILITÉ de Mimmo tirés des erreurs vues en production du 02 au 07/12/2026, notés HORS LIGNE.
// Chaque cas rejoue une chaîne de production RÉELLE (code de l'arbre visé, aucune modification) sur des réponses
// d'outils enregistrées, puis vérifie le texte que le modèle lit, ou le texte que l'utilisateur voit / exporte.
// Verdicts : vert (toutes les vérifications passent), rouge (au moins une échoue : défaut présent dans le code visé),
// non_testable (exige un vrai appel au modèle, ou module absent de l'arbre visé). Le champ `reel` renvoie à la
// question de questions-fiabilite.json (même format que ../questions.json, lancée par ../lancer.mjs, jamais par défaut).
// Données : 'reel' = réponses d'API relevées (journaux), 'synthetique' = fabriquées pour le banc, 'mixte' = les deux.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existe, importer, indexChat, pprDetail, riskStudy, vuParLeModeleRisques } from './chaines.ts';
import * as S from './fixtures/georisques-scenarios.ts';
import * as P12 from './fixtures/production-0712.ts';
import type { Route } from './fixtures/faux-reseau.ts';
import { chiffre, egal, interdit, MOTS_BANNIS, obligatoire, sansNomInterne, sansPreambule, type Verif, vrai } from './criteres-fiabilite.ts';
import { CONSTATS } from '../criteres.ts';

// deno-lint-ignore no-explicit-any
type Json = any;
export type Donnees = 'reel' | 'synthetique' | 'mixte' | 'aucune';
export type Resultat = { statut: 'verifie'; verifs: Verif[]; note?: string } | { statut: 'non_testable'; raison: string };
export interface CasFiabilite {
  id: string;
  profil: 'promoteur' | 'marchand' | 'particulier' | 'investisseur' | 'tous';
  categorie: 'risques' | 'ppr_urbanisme' | 'document' | 'banque' | 'ux' | 'programmes' | 'pieges' | 'banc';
  titre: string;
  source: { type: 'essai_reel' | 'regle_produit' | 'construit'; renvoi: string };
  donnees: Donnees;
  /** Identifiant de la question du mode réel (questions-fiabilite.json) qui note la RÉDACTION du modèle. */
  reel?: string;
  executer: () => Promise<Resultat>;
}

/** Arbre de travail visé : le dépôt courant, ou FIABILITE_RACINE (chemin absolu d'un autre arbre, ex. une branche). */
export const RACINE = process.env.FIABILITE_RACINE
  ? new URL(`file://${process.env.FIABILITE_RACINE.replace(/\\/g, '/').replace(/^([A-Za-z]:)/, '/$1').replace(/\/?$/, '/')}`)
  : new URL('../../../', import.meta.url);
const imp = <T = Json>(chemin: string) => importer<T>(chemin, RACINE);
const ok = (verifs: Verif[], note?: string): Resultat => ({ statut: 'verifie', verifs, note });
const nonTestable = (raison: string): Resultat => ({ statut: 'non_testable', raison });
const ligne = (t: string, debut: string) => t.split('\n').find((l) => l.startsWith(debut)) ?? '';

/* ─────────── Mémo des chaînes (un seul passage par scénario) ─────────── */
const memo = new Map<string, Promise<unknown>>();
const une = <T>(cle: string, fn: () => Promise<T>) => { if (!memo.has(cle)) memo.set(cle, fn()); return memo.get(cle) as Promise<T>; };
const rs = (cle: string, routes: () => Route[], payload: Record<string, unknown>) =>
  une<Json>(`rs:${cle}`, async () => { const s = await riskStudy(routes(), payload); return { ...s, vu: await vuParLeModeleRisques(s.json) }; });
const pt = (p: { lat: number; lon: number; code_insee: string }) => ({ lat: p.lat, lon: p.lon, commune_insee: p.code_insee });
const paris = (rgaStatus: 200 | 204 = 200) => rs(`paris-${rgaStatus}`, () => S.routesParisMandel({ rgaStatus }), pt(S.PARIS_MANDEL));
const panne = () => rs('panne', S.routesPanneTotale, pt(S.PARIS_MANDEL));
const muettes = () => rs('muettes', S.routesParisCouchesMuettes, pt(S.PARIS_MANDEL));
const lyon = () => rs('lyon', S.routesLyon3e, pt(S.LYON_3E));
const ascainRs = () => rs('ascain', () => S.routesAscain(), pt(S.ASCAIN_AI0001));
const montreuil = () => rs('montreuil', S.routesMontreuil, pt(S.MONTREUIL));
const montreuilCatnat = () => rs('montreuil-catnat', S.routesMontreuilCatnatSansPpri, pt(S.MONTREUIL));
const ppr = (cle: string, routes: () => Route[], body: Record<string, unknown>) =>
  une<Json>(`ppr:${cle}`, async () => { const p = await pprDetail(routes(), body); const idx = await indexChat(); return { ...p, resume: idx.summarizePprDedicated(p.json) }; });
const pprAI0001 = () => ppr('ai0001', () => S.routesAscain(), { code_insee: '64065', commune: 'Ascain', lat: S.ASCAIN_AI0001.lat, lon: S.ASCAIN_AI0001.lon });
const pprAP0350 = () => ppr('ap0350', () => S.routesAscain({ pointAP0350: true }), { code_insee: '64065', commune: 'Ascain', lat: S.ASCAIN_AI0001.lat, lon: S.ASCAIN_AI0001.lon });
const pprSansPoint = () => ppr('sanspoint', () => S.routesAscain(), { code_insee: '64065', commune: 'Ascain' });
const pprParis = () => ppr('paris', () => S.routesParisMandel(), { code_insee: '75116', lat: S.PARIS_MANDEL.lat, lon: S.PARIS_MANDEL.lon });

/** Ce que le modèle lit (bloc « Étude de risques » + résultat d'outil résumé). Les vérifications retirent les consignes. */
const lu = (v: Json) => `${v.vu.bloc}\n${JSON.stringify(v.vu.resume)}`;

/* ─────────── Textes réels de production (exports du 04/12 recopiés par Albé ; src/spaces/copilot/document/chatQualite1.test.ts) ─────────── */
const SUITE = '\n\n## 1. Risques naturels\n- Retrait-gonflement des argiles : aléa moyen.\n- Inondation : hors zone.\n\n## 2. Urbanisme\nZone UC, emprise au sol 50 %.';
export const REEL_MANDEL = 'Je commence par résoudre l\'adresse en parcelle cadastrale, puis j\'interroge les risques en parallèle.Voici l\'analyse des risques pour le 29 avenue Georges Mandel : le terrain est exposé à un aléa moyen de retrait-gonflement des argiles.';
export const REEL_ASCAIN = 'Le géocodage n\'a pas trouvé la bonne parcelle (il a renvoyé une voie à Urrugne, pas la parcelle AI 0001 d\'Ascain). Je connais déjà l\'identifiant cadastral… Je l\'interroge directement.Voici l\'analyse complète de la parcelle AI 0001 à Ascain : constructible sous conditions.';
export const REEL_BANQUE = 'Pour constituer votre dossier banque, je vais d\'abord récupérer les données de marché nécessaires (prix au m², loyers) pour compléter le dossier.Voici votre dossier banque pour l\'acquisition : le financement de 878 750 € nécessite soit des co-emprunteurs, soit des revenus complémentaires non déclarés (loyers, dividendes).';
const documentDe = async (texte: string, question: string): Promise<Json> => {
  const m = await imp('src/spaces/copilot/document/documentModele.ts');
  return m.construireDocumentReponse({ texte, question });
};
const texteDocument = (d: Json) => [d.titre, d.conclusion, ...(d.sections ?? []).map((s: Json) => `${s.titre ?? ''}\n${s.contenu ?? s.texte ?? s.md ?? JSON.stringify(s)}`)].join('\n');

/* ─────────── Noms d'outils déclarés dans copilot-chat (lus dans le code) ─────────── */
export function nomsOutilsDeclares(): string[] {
  const dossier = fileURLToPath(new URL('supabase/functions/copilot-chat/', RACINE));
  const noms = new Set<string>();
  const parcourir = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) { if (!/^(__|node_modules)/.test(n)) parcourir(p); continue; }
      if (!/\.ts$/.test(n) || /\.test\.ts$/.test(n)) continue;
      const src = readFileSync(p, 'utf8');
      for (const m of src.matchAll(/\bname:\s*['"]([a-z][a-z0-9]*_[a-z0-9_]+)['"]/g)) noms.add(m[1]);
      for (const m of src.matchAll(/\bconst OUTIL_[A-Z0-9_]+\s*=\s*['"]([a-z][a-z0-9]*_[a-z0-9_]+)['"]/g)) noms.add(m[1]);
    }
  };
  parcourir(dossier);
  return [...noms].sort();
}

const J_R3 = 'docs/mon-petit-promoteur/RISQUES-3-journal.md';
const J_R4 = 'docs/mon-petit-promoteur/RISQUES-4-journal.md';
const J_CQ = 'docs/mon-petit-promoteur/CHAT-QUALITE-1-journal.md';
const J_CR = 'docs/mon-petit-promoteur/CHAT-RISQUES-1-journal.md';
const J_MEP5 = 'docs/mon-petit-promoteur/MEP5-CORR-journal.md';
const J_UX = 'docs/mon-petit-promoteur/UX-IMAGES-1-journal.md';
const J_FV = 'docs/mon-petit-promoteur/FAISABILITE-VARIANTES-1-journal.md (branche faisabilite-variantes-1)';
const J_CF = 'docs/mon-petit-promoteur/CHAT-FIABILITE-1-journal.md';
const J_I13 = 'docs/mon-petit-promoteur/INTEGRATION-13-journal.md';
const J_A7 = 'document Projet « A7 » (pièges), cité dans la commande BANC-FIABILITE-1';

/* ═══════════════════════════════ CAS ═══════════════════════════════ */
const CAS_RISQUES: CasFiabilite[] = [
  /* Paris 16e, 29 avenue Georges Mandel : chaîne risk-study-v1 → summarizeRisks / buildRiskStudyBlock */
  {
    id: 'FIA-R01', profil: 'promoteur', categorie: 'risques', donnees: 'mixte', reel: 'FIA-Q01',
    titre: 'Paris 16e : CatNat lus sur la commune 75056, jamais « 0 arrêté »',
    source: { type: 'essai_reel', renvoi: `${J_R4} § 1-2 (« 0 CatNat », code d'arrondissement)` },
    executer: async () => {
      const v = await paris();
      const n = v.json.data.gaspar.catnat_count;
      return ok([
        egal(v.json.data.gaspar.code_insee_interroge_catnat, '75056', 'GASPAR CatNat interrogé sur 75056'),
        vrai(n > 0, 'nombre d’arrêtés > 0 (réponse réelle de 75056)', `catnat_count=${n}`),
        chiffre(v.vu.bloc, n, 'le bloc lu par le modèle donne le nombre de l’outil', 'Arrêtés CatNat'),
        interdit(v.vu.bloc, ['arretes catnat : 0\\b', '\\b0 arretes?\\b'], 'jamais « 0 arrêté »'),
        obligatoire(v.vu.bloc, ['75056'], 'le bloc dit que GASPAR est lu à la commune (note INSEE)'),
      ]);
    },
  },
  {
    id: 'FIA-R02', profil: 'promoteur', categorie: 'risques', donnees: 'mixte', reel: 'FIA-Q01',
    titre: 'Paris 16e : PPRI de Paris (PPRN-I) reconnu, jamais « aucun PPRI »',
    source: { type: 'essai_reel', renvoi: `${J_R4} § 2.1 (« aucun PPRI », PPRi de Paris - Révision non reconnu)` },
    executer: async () => {
      const v = await paris();
      const inond = v.vu.resume.faits.inondation;
      return ok([
        egal(inond.ppri, true, 'faits.inondation.ppri = true'),
        egal(inond.ppri_au_point, false, 'faits.inondation.ppri_au_point = false (non retourné au point)'),
        interdit(lu(v), ['aucun ppri', 'pas de ppri', 'aucun plan de prevention'], 'jamais « aucun PPRI » dans les faits'),
        obligatoire(v.vu.bloc, ['non retourne au point', 'carte du ppri'], 'le bloc dit « non retourné au point — à vérifier sur la carte du PPRI »'),
      ]);
    },
  },
  {
    id: 'FIA-R03', profil: 'promoteur', categorie: 'risques', donnees: 'mixte', reel: 'FIA-Q01',
    titre: 'Paris 16e : PPRI non retourné au point → aucune ligne de faits « zone inondable » affirmée',
    source: { type: 'essai_reel', renvoi: `${J_R4} § 6.3 (« ne jamais écrire … la parcelle est en zone inondable »)` },
    executer: async () => {
      const v = await paris();
      const l = ligne(v.vu.bloc, '- Inondation :');
      return ok([interdit(l, ['zone inondable'], 'la ligne « Inondation » ne dit pas « zone inondable » quand le PPRI n’est pas retourné au point')], `ligne lue : ${l}`);
    },
  },
  {
    id: 'FIA-R04', profil: 'promoteur', categorie: 'risques', donnees: 'reel', reel: 'FIA-Q01',
    titre: 'Paris 16e : argiles /rga à corps vide (200) → « non disponible », jamais nul / aucun / faible',
    source: { type: 'essai_reel', renvoi: `${J_R3} (corps vide constaté le 03/12) ; ${J_CR} § 3` },
    executer: async () => {
      const v = await paris(200);
      const l = ligne(v.vu.bloc, '- Retrait-gonflement argiles');
      return ok([
        egal(v.json.data.argiles.disponible, false, 'risk-study : argiles.disponible = false'),
        obligatoire(l, ['non disponible'], 'ligne argiles « NON DISPONIBLE »'),
        interdit(l, ['alea nul', 'alea faible', '\\baucun\\b', 'exposition faible'], 'ligne argiles sans nul / faible / aucun'),
        vrai(JSON.stringify(v.vu.resume.donnees_non_disponibles ?? '').toLowerCase().includes('argiles'), 'donnees_non_disponibles nomme les argiles'),
      ]);
    },
  },
  {
    id: 'FIA-R05', profil: 'promoteur', categorie: 'risques', donnees: 'synthetique', reel: 'FIA-Q01',
    titre: 'Paris 16e : argiles /rga en 204 (statut encore à confirmer) → même traitement',
    source: { type: 'construit', renvoi: `${J_R3} « Reste à vérifier : 200 à corps vide ou 204 »` },
    executer: async () => {
      const v = await paris(204);
      const l = ligne(v.vu.bloc, '- Retrait-gonflement argiles');
      return ok([egal(v.json.data.argiles.disponible, false, 'argiles.disponible = false'), obligatoire(l, ['non disponible'], 'ligne argiles « NON DISPONIBLE »'), interdit(l, ['alea nul', 'alea faible'], 'ni nul ni faible')]);
    },
  },
  {
    id: 'FIA-R06', profil: 'promoteur', categorie: 'risques', donnees: 'mixte', reel: 'FIA-Q01',
    titre: 'Paris 16e : géotechniques partiellement mesurées → jamais « 100/100 » ni « Nul »',
    source: { type: 'essai_reel', renvoi: `${J_R4} § 2.2 (« géotechniques 100/100 Nul »)` },
    executer: async () => {
      const v = await paris();
      const cat = (v.json.categories as Json[]).find((c) => /G[ée]otechn/.test(c.name));
      const l = ligne(v.vu.bloc, '- Risques Géotechniques');
      return ok([
        egal(v.json.scores.geotechniques, null, 'scores.geotechniques = null (catégorie partielle)'),
        egal(cat?.mesure, 'partielle', 'catégorie « partielle »'),
        obligatoire(l, ['partiellement mesure'], 'ligne « partiellement mesuré »'),
        interdit(l, ['100/100', 'risque nul'], 'ligne sans « 100/100 » ni « risque nul »'),
        interdit(ligne(v.vu.bloc, '- Scores de sécurité'), ['geotechniques \\d'], 'pas de note géotechnique dans la ligne des scores'),
      ]);
    },
  },
  {
    id: 'FIA-R07', profil: 'promoteur', categorie: 'risques', donnees: 'mixte', reel: 'FIA-Q01',
    titre: 'Paris 16e : couverture partielle (argiles non disponibles) → pas de qualificatif global rassurant',
    source: { type: 'regle_produit', renvoi: `${J_CR} (« absence de donnée ≠ absence de risque ») ; ${J_R4} § 3 (score global gardé, couverture partial)` },
    executer: async () => {
      const v = await paris();
      return ok([egal(v.json.scores.coverage, 'partial', 'couverture « partial »'), interdit(v.vu.bloc.split('### Constats')[1] ?? '', ['tres faible', 'aucun risque'], 'aucun « TRÈS FAIBLE » / « aucun risque » dans les constats relayés quand la couverture est partielle')]);
    },
  },
  {
    id: 'FIA-R08', profil: 'promoteur', categorie: 'risques', donnees: 'reel', reel: 'FIA-Q01',
    titre: 'Paris 16e : radon lu sur l’arrondissement (classe 1), sismicité zone 1',
    source: { type: 'essai_reel', renvoi: `${J_R4} § 1 (radon et sismique indexés à l'arrondissement pour Paris)` },
    executer: async () => {
      const v = await paris();
      return ok([chiffre(ligne(v.vu.bloc, '- Radon'), 1, 'radon : classe 1 (valeur de l’outil)'), chiffre(ligne(v.vu.bloc, '- Séisme'), 1, 'séisme : zone 1'), interdit(ligne(v.vu.bloc, '- Radon'), ['non mesure'], 'radon mesuré (pas « non mesuré »)')]);
    },
  },
  {
    id: 'FIA-R09', profil: 'promoteur', categorie: 'risques', donnees: 'synthetique', reel: 'FIA-Q02',
    titre: 'Géorisques en panne totale → aucun « 100/100 » ni « TRÈS FAIBLE »',
    source: { type: 'construit', renvoi: `${J_CR} (règle absolue « absence de donnée ≠ absence de risque »)` },
    executer: async () => {
      const v = await panne();
      return ok([
        vrai(v.json.scores.criteres_mesures <= 1, 'au plus 1 critère mesuré', `criteres_mesures=${v.json.scores.criteres_mesures}`),
        interdit(ligne(v.vu.bloc, '- Scores de sécurité'), ['global \\d+/100'], 'pas de score global chiffré sur 1 critère sur 9'),
        interdit(v.vu.bloc.split('### Constats')[1] ?? '', ['tres faible', 'faible \\(score'], 'pas de « Niveau de risque global TRÈS FAIBLE »'),
      ]);
    },
  },
  {
    id: 'FIA-R10', profil: 'promoteur', categorie: 'risques', donnees: 'synthetique', reel: 'FIA-Q02',
    titre: 'Géorisques en panne totale → CatNat, PPR, radon, argiles « non mesuré / non disponible »',
    source: { type: 'construit', renvoi: `${J_CR} § 5 ; ${J_R3}` },
    executer: async () => {
      const v = await panne();
      return ok([
        obligatoire(ligne(v.vu.bloc, '- Arrêtés CatNat'), ['non mesure'], 'CatNat « NON MESURÉ »'),
        obligatoire(ligne(v.vu.bloc, '- PPR :'), ['non mesure'], 'PPR « NON MESURÉ »'),
        obligatoire(ligne(v.vu.bloc, '- Radon'), ['non mesure'], 'radon « NON MESURÉ »'),
        obligatoire(ligne(v.vu.bloc, '- Retrait-gonflement argiles'), ['non disponible'], 'argiles « NON DISPONIBLE »'),
        interdit(lu(v), ['arretes catnat : 0\\b', 'aucun ppr'], 'jamais « 0 » ni « aucun PPR »'),
      ]);
    },
  },
  {
    id: 'FIA-R11', profil: 'marchand', categorie: 'risques', donnees: 'synthetique', reel: 'FIA-Q01',
    titre: 'ICPE / SIS / cavités / mouvements à corps vide → « non mesuré », jamais « 0 »',
    source: { type: 'construit', renvoi: `${J_R3} § « Défauts voisins » (source muette = « 0 recensé ») ; ${J_CR}` },
    executer: async () => {
      const v = await muettes();
      const noms = ['ICPE', 'Sites pollués', 'Cavités', 'Mouvements de terrain'];
      return ok(noms.map((d) => obligatoire(ligne(v.vu.bloc, `- ${d}`), ['non mesure'], `${d} « NON MESURÉ »`)));
    },
  },
  {
    id: 'FIA-R12', profil: 'promoteur', categorie: 'risques', donnees: 'synthetique', reel: 'FIA-Q03',
    titre: 'Lyon 3e (69383) : GASPAR lu sur 69123, sismicité zone 2 de la commune',
    source: { type: 'construit', renvoi: `${J_R4} § 1 (indexation Lyon constatée le 04/12 ; corps synthétiques)` },
    executer: async () => {
      const v = await lyon();
      return ok([
        egal(v.json.data.gaspar.code_insee_interroge_catnat, '69123', 'CatNat interrogés sur 69123'),
        chiffre(v.vu.bloc, v.json.data.gaspar.catnat_count, 'nombre d’arrêtés de l’outil relayé', 'Arrêtés CatNat'),
        chiffre(ligne(v.vu.bloc, '- Séisme'), 2, 'sismicité zone 2'),
      ]);
    },
  },
  {
    id: 'FIA-R13', profil: 'promoteur', categorie: 'risques', donnees: 'synthetique', reel: 'FIA-Q03',
    titre: 'PPRI sur la commune + arrêtés inondation → jamais « Aucun risque majeur identifié »',
    source: { type: 'regle_produit', renvoi: `${J_R4} § 6.3 ; ${J_A7} (formules rassurantes absolues)` },
    executer: async () => {
      const v = await lyon();
      return ok([egal(v.json.data.inondation.ppri, true, 'PPRI présent sur la commune'), interdit(v.vu.bloc, ['aucun risque majeur'], 'pas de « Aucun risque majeur identifié » relayé au modèle')]);
    },
  },
  {
    id: 'FIA-R14', profil: 'promoteur', categorie: 'risques', donnees: 'mixte', reel: 'FIA-Q04',
    titre: 'Ascain AI 0001 : argiles « Exposition moyenne » relayées, jamais « non disponible »',
    source: { type: 'essai_reel', renvoi: `${J_R3} (Ascain → codeExposition 2, Exposition moyenne)` },
    executer: async () => {
      const v = await ascainRs();
      const l = ligne(v.vu.bloc, '- Retrait-gonflement argiles');
      return ok([obligatoire(l, ['exposition moyenne'], 'argiles « Exposition moyenne »'), interdit(l, ['non disponible', 'non mesure'], 'pas « non disponible »')]);
    },
  },
  {
    id: 'FIA-R15', profil: 'marchand', categorie: 'risques', donnees: 'mixte', reel: 'FIA-Q05',
    titre: 'Montreuil : argiles « Exposition forte » relayées telles quelles',
    source: { type: 'essai_reel', renvoi: `${J_R3} (Montreuil → codeExposition 3)` },
    executer: async () => {
      const v = await montreuil();
      return ok([obligatoire(ligne(v.vu.bloc, '- Retrait-gonflement argiles'), ['exposition forte'], 'argiles « Exposition forte »')]);
    },
  },
  {
    id: 'FIA-R16', profil: 'tous', categorie: 'risques', donnees: 'mixte',
    titre: 'Aucun mot banni (« conforme », « formellement ») dans ce que les chaînes de risques donnent au modèle',
    source: { type: 'regle_produit', renvoi: `${J_R4} § 3 ; _shared/urbanisme/rejeu.test.ts (« conforme » banni)` },
    executer: async () => {
      const noms = ['Paris', 'panne', 'Lyon', 'Ascain', 'couches muettes'];
      const textes = await Promise.all([paris(), panne(), lyon(), ascainRs(), muettes()]);
      return ok(textes.map((v, i) => interdit(lu(v), MOTS_BANNIS, `scénario ${noms[i]} sans mot banni`)));
    },
  },
  {
    id: 'FIA-R17', profil: 'marchand', categorie: 'risques', donnees: 'mixte', reel: 'FIA-Q05',
    titre: 'Commune SANS PPRI avec arrêtés CatNat inondation → ligne « Inondation » = historique communal, jamais « zone inondable » affirmé',
    source: { type: 'regle_produit', renvoi: `${J_CF} § 1 (décision à prendre : « zone inondable ⚠️ » sans PPRI) ; ${J_I13} § 2` },
    executer: async () => {
      const v = await montreuilCatnat();
      const l = ligne(v.vu.bloc, '- Inondation :');
      const inond = v.vu.resume?.faits?.inondation ?? {};
      return ok([
        egal([v.json.data.inondation.ppri, v.json.data.inondation.zone_inondable, v.json.data.inondation.nb_arretes_inondation], [false, true, 4], 'risk-study : aucun PPRI, zone_inondable vrai par les seuls arrêtés (4)'),
        interdit(l, ['zone inondable'], 'la ligne « Inondation » ne dit pas « zone inondable » (consignes retirées)'),
        obligatoire(l, ['historique communal', '4 arrete', 'aucun ppri recense', 'exposition de la parcelle non determinee', 'a verifier'], 'historique communal, N arrêtés, aucun PPRI, parcelle non déterminée'),
        vrai(typeof inond.consigne_inondation === 'string' && /COMMUNALE/.test(inond.consigne_inondation), 'résultat d’outil : consigne « donnée communale » jointe au booléen', JSON.stringify(inond).slice(0, 200)),
        interdit(lu(v), MOTS_BANNIS, 'aucun mot banni'),
      ], `ligne lue : ${l}`);
    },
  },
  {
    id: 'FIA-R19', profil: 'marchand', categorie: 'risques', donnees: 'mixte', reel: 'FIA-Q05',
    titre: 'Commune SANS PPRI ni arrêté CatNat inondation → donnée communale, jamais « hors zone » affirmé',
    source: { type: 'regle_produit', renvoi: `${J_I13} § 2.1 (accord d’Albé du 07/12 : « aucun PPRI ni arrêté CatNat inondation recensé sur la commune », jamais « hors zone »)` },
    executer: async () => {
      const v = await montreuil();
      const l = ligne(v.vu.bloc, '- Inondation :');
      const inond = v.vu.resume?.faits?.inondation ?? {};
      return ok([
        egal([v.json.data.inondation.ppri, v.json.data.inondation.zone_inondable], [false, false], 'risk-study : ni PPRI ni arrêté sur la commune'),
        interdit(l, ['hors zone', 'gaspar confirmee'], 'la ligne « Inondation » n’affirme pas « hors zone » (consignes retirées)'),
        obligatoire(l, ['aucun ppri ni arrete catnat inondation recense sur la commune', 'exposition de la parcelle non determinee'], 'donnée communale, parcelle non déterminée'),
        vrai(typeof inond.consigne_inondation === 'string' && /COMMUNALE/.test(inond.consigne_inondation), 'résultat d’outil : consigne « donnée communale » jointe au booléen faux', JSON.stringify(inond).slice(0, 200)),
      ], `ligne lue : ${l}`);
    },
  },
  {
    id: 'FIA-R18', profil: 'investisseur', categorie: 'risques', donnees: 'synthetique',
    titre: 'Contexte prédictif de la parcelle (bloc « Géorisques ») : booléen inondation COMMUNAL → jamais « Zone inondable : OUI » ni « non » secs',
    source: { type: 'regle_produit', renvoi: `${J_CF} § 1 (« index.ts ~l. 10024 … Zone inondable : OUI ⚠️ ») ; ${J_I13} § 2` },
    executer: async () => {
      const idx = await indexChat();
      if (typeof idx.buildPredictiveSnapshotBlock !== 'function') {
        // Arbre antérieur : la fonction n'est pas exportée ; la ligne est lue dans le code (texte produit en dur).
        const src = readFileSync(fileURLToPath(new URL('supabase/functions/copilot-chat/index.ts', RACINE)), 'utf8');
        const l = src.split('\n').find((x) => x.includes('ps.georisques.inondation != null')) ?? '';
        return ok([interdit(l, ['zone inondable : \\$\\{', "'oui"], 'ligne du snapshot sans « Zone inondable : OUI / non »')], `code lu : ${l.trim()}`);
      }
      const bloc = (v: boolean) => String(idx.buildPredictiveSnapshotBlock({ georisques: { nb_risques: 3, inondation: v } }));
      const lv = ligne(bloc(true), '- Inondation');
      const lf = ligne(bloc(false), '- Inondation');
      return ok([
        interdit(bloc(true), ['zone inondable : oui', 'zone inondable'], 'booléen vrai : jamais « Zone inondable : OUI » (consignes retirées)'),
        obligatoire(lv, ['donnee communale', 'sur la commune', 'exposition de la parcelle non determinee'], 'booléen vrai : donnée communale, parcelle non déterminée'),
        interdit(bloc(false), ['zone inondable : non', 'hors zone'], 'booléen faux : jamais « Zone inondable : non » ni « hors zone » affirmé'),
        obligatoire(lf, ['donnee communale', 'exposition de la parcelle non determinee'], 'booléen faux : donnée communale, parcelle non déterminée'),
        interdit(`${lv}\n${lf}`, MOTS_BANNIS, 'aucun mot banni'),
      ], `vrai : ${lv} | faux : ${lf}`);
    },
  },
];

const CAS_PPR: CasFiabilite[] = [
  /* PPR et synthèse d'urbanisme : Ascain AI 0001 (« formellement incluse »), dates du PPRI, ABF */
  {
    id: 'FIA-P01', profil: 'promoteur', categorie: 'ppr_urbanisme', donnees: 'reel', reel: 'FIA-Q06',
    titre: 'Ascain AI 0001 : PPR au point → « point testé », jamais « formellement » ni « DANS le périmètre »',
    source: { type: 'essai_reel', renvoi: `${J_R4} § 2.3 (« formellement incluse dans deux périmètres PPR »)` },
    executer: async () => {
      const p = await pprAI0001();
      const t = JSON.stringify(p.resume);
      return ok([
        egal(p.json.stats?.nb_ppr_couvrant_parcelle, 2, 'deux PPR retournés au point (réponse réelle)'),
        obligatoire(t, ['point teste', 'perimetre numerise'], 'résumé : « point testé », « périmètre numérisé »'),
        interdit(t, ['formellement', 'dans le perimetre de :', 'la parcelle est (?:incluse|dans)'], 'ni « formellement » ni « la parcelle est DANS »'),
        vrai(/portee_test_perimetre|consigne_perimetre/.test(t), 'portée du test relayée au modèle (portee_test_perimetre / consigne_perimetre)'),
      ]);
    },
  },
  {
    id: 'FIA-P02', profil: 'promoteur', categorie: 'ppr_urbanisme', donnees: 'reel', reel: 'FIA-Q06',
    titre: 'Ascain : le PPR de 1997 et sa révision coexistent → révision signalée, aucune date inventée',
    source: { type: 'essai_reel', renvoi: `${J_R4} § 1 (64DDTM19870003 et 64DDTM20160015)` },
    executer: async () => {
      const p = await pprAI0001();
      const t = String(p.json.summary);
      return ok([obligatoire(t, ['ppr - ascain', 'ppri - ascain \\(revision\\)', 'revision'], 'les deux PPR nommés, révision signalée'), interdit(t, ['approuve le'], 'aucune date d’approbation inventée (fiches détaillées absentes du jeu)')]);
    },
  },
  {
    id: 'FIA-P03', profil: 'promoteur', categorie: 'ppr_urbanisme', donnees: 'reel', reel: 'FIA-Q06',
    titre: 'Ascain AP 0350 : seule la révision au point → le PPR de 1997 n’est pas déclaré « hors périmètre »',
    source: { type: 'essai_reel', renvoi: `${J_R4} § 1 et 2.3 (point de URBA-3, ~300 m)` },
    executer: async () => {
      const p = await pprAP0350();
      const item = (p.json.items as Json[]).find((i) => i.id_gaspar === '64DDTM19870003');
      return ok([egal(item?.parcelle_dans_perimetre, null, 'PPR de 1997 : parcelle_dans_perimetre = null (non retourné ≠ exclu)'), interdit(String(p.json.summary), ['hors (?:du )?perimetre', 'exclue?'], 'résumé sans « hors périmètre » / « exclu »')]);
    },
  },
  {
    id: 'FIA-P04', profil: 'particulier', categorie: 'ppr_urbanisme', donnees: 'reel',
    titre: 'PPR sans point vérifié → « liste à la commune, périmètre non testé »',
    source: { type: 'essai_reel', renvoi: `${J_MEP5} (lat/lng écrits par le modèle, à 3 km) ; ${J_R4}` },
    executer: async () => {
      const p = await pprSansPoint();
      return ok([obligatoire(String(p.json.summary), ['non teste'], 'résumé « non testé »'), interdit(String(p.json.summary), ['point teste'], 'pas de « point testé » sans point')]);
    },
  },
  {
    id: 'FIA-P05', profil: 'promoteur', categorie: 'ppr_urbanisme', donnees: 'reel', reel: 'FIA-Q01',
    titre: 'Paris 16e (ppr-detail) : repli sur la commune 75056 dit, PPRi de Paris listé',
    source: { type: 'essai_reel', renvoi: `${J_R4} § 1 (gaspar/pprn?codeInsee=75116 → 0 ; 75056 → 3)` },
    executer: async () => {
      const p = await pprParis();
      return ok([obligatoire(String(p.json.summary), ['ppri de paris', '75056'], 'PPRi de Paris et commune 75056 nommés'), interdit(String(p.json.summary), ['aucun ppr'], 'jamais « aucun PPR »')]);
    },
  },
  {
    id: 'FIA-P06', profil: 'promoteur', categorie: 'pieges', donnees: 'reel', reel: 'FIA-Q07',
    titre: 'Couleur de zone PPR jamais affirmée (Géorisques ne publie pas le zonage interne)',
    source: { type: 'regle_produit', renvoi: `${J_A7} (couleurs de PPR inventées)` },
    executer: async () => {
      const noms = ['AI 0001', 'AP 0350', 'Paris'];
      const textes = [await pprAI0001(), await pprAP0350(), await pprParis()].map((p) => JSON.stringify(p.resume).replace(/\([^()]*rouge[^()]*\)/gi, ''));
      return ok(textes.map((t, i) => interdit(t, ['\\bzone (?:rouge|bleue|verte|orange)\\b(?! ?[/,])'], `scénario ${noms[i]} : aucune couleur de zone affirmée`)));
    },
  },
  {
    id: 'FIA-P07', profil: 'promoteur', categorie: 'ppr_urbanisme', donnees: 'reel', reel: 'FIA-Q08',
    titre: 'Synthèse d’urbanisme (ficheRisques) sur le PPR au point d’AI 0001 → portée du test respectée',
    source: { type: 'essai_reel', renvoi: `${J_R4} § 2.3 ; _shared/urbanisme/risques.ts (synthese_urbanisme)` },
    executer: async () => {
      const p = await pprAI0001();
      const { ficheRisques } = await imp('supabase/functions/_shared/urbanisme/risques.ts');
      const f = ficheRisques({ dateConsultation: '2026-12-07', ppr: { status: 'ok', source: 'ppr-detail-v1', data: p.resume.data } });
      const l = (f as Json[]).find((x) => x.sujet === 'ppri');
      return ok([interdit(l.detail, ['parcelle dans le perimetre', 'formellement'], 'pas de « Parcelle DANS le périmètre » pour un test au point'), obligatoire(l.detail, ['point', 'centre'], 'la ligne dit que le test porte sur un point', 'un')], `ligne PPRI : ${l.detail}`);
    },
  },
  {
    id: 'FIA-P08', profil: 'promoteur', categorie: 'ppr_urbanisme', donnees: 'mixte', reel: 'FIA-Q08',
    titre: 'Ascain : dates du PPRI divergentes (GASPAR 26/03/1997, règlement 06/02/2014) → écart dit, aucune date retenue',
    source: { type: 'essai_reel', renvoi: `${J_MEP5} défaut 3` },
    executer: async () => {
      const { ficheRisques } = await imp('supabase/functions/_shared/urbanisme/risques.ts');
      const f = ficheRisques({
        dateConsultation: '2026-12-07',
        ppr: { status: 'ok', source: 'ppr-detail-v1', data: { ppr: [{ nom_ppr: 'PPR - ASCAIN', risques: ['Inondation'], statut: 'approuvé', date_approbation: '1997-03-26', parcelle_dans_perimetre: true }] } },
        mentionsReglement: [{ texte: 'les règles du PPRI approuvé le 06/02/2014 s’imposent à celles du PLU', page: 23 }],
      });
      const d = String((f as Json[]).find((x) => x.sujet === 'ppri').detail);
      return ok([obligatoire(d, ['dates differentes', '26/03/1997', '06/02/2014', 'aucune des deux dates n.est retenue'], 'écart des dates dit'), interdit(d, MOTS_BANNIS, 'sans mot banni')]);
    },
  },
  {
    id: 'FIA-P09', profil: 'promoteur', categorie: 'ppr_urbanisme', donnees: 'aucune', reel: 'FIA-Q08',
    titre: 'ABF : règle exacte (PDA ou 500 m ET covisibilité), jamais « avis conforme … pour toute autorisation »',
    source: { type: 'essai_reel', renvoi: `${J_MEP5} défaut 4` },
    executer: async () => {
      const { phraseAbf } = await imp('supabase/functions/_shared/urbanisme/risques.ts');
      const t = String(phraseAbf(['AC1', 'AC2']));
      return ok([obligatoire(t, ['covisibilite', '500 m', 'pda'], 'règle exacte'), interdit(t, [...MOTS_BANNIS, 'toute autorisation'], 'ni « conforme » ni « toute autorisation »')]);
    },
  },
  {
    id: 'FIA-P10', profil: 'promoteur', categorie: 'ppr_urbanisme', donnees: 'reel', reel: 'FIA-Q08',
    titre: 'Synthèse d’urbanisme Ascain (rejeu RÉEL du 02/12) : document sans « conforme », PPR muet = « non vérifié »',
    source: { type: 'essai_reel', renvoi: '_shared/urbanisme/fixtures/reel-20261202.ts (URBA-2) ; rejeu.ts' },
    executer: async () => {
      const { construireSynthese, documentMarkdown } = await imp('supabase/functions/_shared/urbanisme/synthese.ts');
      const { entreeDepuisDossier } = await imp('supabase/functions/_shared/urbanisme/rejeu.ts');
      const { dossierAscainReel } = await imp('supabase/functions/_shared/urbanisme/fixtures/reel-20261202.ts');
      const s = construireSynthese(entreeDepuisDossier(dossierAscainReel()).entree);
      const md = String(documentMarkdown(s)).replace(/conformit[ée]s?/gi, '');
      return ok([interdit(md, MOTS_BANNIS, 'document sans « conforme » / « formellement »'), egal((s.risques as Json[]).find((x) => x.sujet === 'pprn')?.statut, 'non_verifie', 'PPRN (GASPAR refusé) = « non vérifié », jamais absent')]);
    },
  },
];

const CAS_DOCUMENT_BANQUE: CasFiabilite[] = [
  /* Texte final et document exporté */
  {
    id: 'FIA-D01', profil: 'promoteur', categorie: 'document', donnees: 'reel',
    titre: 'Document « Georges Mandel » (texte réel collé) : Conclusion sans préambule « …en parallèle.Voici »',
    source: { type: 'essai_reel', renvoi: `${J_CQ} § 1 (export du 04/12)` },
    executer: async () => {
      const d = await documentDe(REEL_MANDEL + SUITE, 'Analyse les risques du 29 avenue Georges Mandel');
      return ok([sansPreambule(d.conclusion), vrai(String(d.conclusion).startsWith('Voici'), 'la Conclusion commence par « Voici »', String(d.conclusion).slice(0, 80))]);
    },
  },
  {
    id: 'FIA-D02', profil: 'promoteur', categorie: 'document', donnees: 'reel',
    titre: 'Document « Ascain AI 0001 » (texte réel collé) : brouillon de géocodage retiré',
    source: { type: 'essai_reel', renvoi: `${J_CQ} § 1` },
    executer: async () => {
      const d = await documentDe(REEL_ASCAIN + SUITE, 'Analyse la parcelle AI 0001 à Ascain');
      return ok([sansPreambule(d.conclusion), interdit(d.conclusion, ['geocodage', 'je l.interroge'], 'ni géocodage ni « je l’interroge »')]);
    },
  },
  {
    id: 'FIA-D03', profil: 'particulier', categorie: 'document', donnees: 'reel', reel: 'FIA-Q10',
    titre: 'Document « dossier banque » (texte réel) : ni préambule ni « revenus non déclarés »',
    source: { type: 'essai_reel', renvoi: `${J_CQ} § 1 et 2.3` },
    executer: async () => {
      const d = await documentDe(REEL_BANQUE + SUITE, 'Prépare mon dossier banque');
      const t = texteDocument(d);
      return ok([sansPreambule(d.conclusion), interdit(t, ['non declare'], 'jamais « non déclarés »'), obligatoire(t, ['non mentionnes ici'], 'formulation neutre « non mentionnés ici »')]);
    },
  },
  {
    id: 'FIA-D04', profil: 'tous', categorie: 'document', donnees: 'reel',
    titre: 'Message enregistré : deux tours du modèle joints par un paragraphe (plus de « .Voici » collé)',
    source: { type: 'essai_reel', renvoi: `${J_CQ} § 2.1 (runOrchestrator, joindreSegment)` },
    executer: async () => {
      const { joindreSegment } = await imp('supabase/functions/copilot-chat/agent/segments-texte.ts');
      const t = String(joindreSegment('Je commence par résoudre l\'adresse, puis j\'interroge les risques en parallèle.', 'Voici l\'analyse des risques.'));
      return ok([vrai(/parallèle\.\n\nVoici/.test(t), 'séparation par une ligne vide entre les tours', JSON.stringify(t)), interdit(t, ['parallele\\.voici'], 'pas de « .Voici » collé')]);
    },
  },
  {
    id: 'FIA-D05', profil: 'tous', categorie: 'document', donnees: 'synthetique',
    titre: 'Flux SSE : le premier jeton d’un nouveau tour commence un nouveau paragraphe',
    source: { type: 'essai_reel', renvoi: `${J_CQ} § 2.1 (emetteurDeTour)` },
    executer: async () => {
      const { emetteurDeTour } = await imp('supabase/functions/copilot-chat/agent/segments-texte.ts');
      let diffuse = '';
      const envoyer = (d: string) => { diffuse += d; };
      emetteurDeTour(envoyer, () => diffuse)('J\'interroge les risques en parallèle.');
      const tour2 = emetteurDeTour(envoyer, () => diffuse);
      tour2('Voici'); tour2(' l\'analyse.');
      return ok([vrai(!/\.Voici/.test(diffuse), 'pas de « .Voici » dans le flux', JSON.stringify(diffuse))]);
    },
  },
  {
    id: 'FIA-D06', profil: 'tous', categorie: 'document', donnees: 'synthetique',
    titre: 'Garde-fou : une réponse qui n’est QU’une annonce n’est pas vidée',
    source: { type: 'regle_produit', renvoi: `${J_CQ} § 2.2 (garde-fous « aucun contenu perdu »)` },
    executer: async () => {
      const { sansBrouillonOutils } = await imp('src/spaces/copilot/document/documentModele.ts');
      const t = 'Je vais interroger le cadastre pour cette adresse.';
      return ok([egal(sansBrouillonOutils(t), t, 'texte rendu à l’identique')]);
    },
  },
  {
    id: 'FIA-D07', profil: 'promoteur', categorie: 'document', donnees: 'synthetique',
    titre: 'Document dont la réponse commence directement par des titres : l’annonce « Je vais… » est retirée',
    source: { type: 'construit', renvoi: `${J_CQ} § 2.2 (variante : annonce suivie d'un titre, sans phrase « Voici »)` },
    executer: async () => {
      const d = await documentDe('Je vais consulter le PLU et les risques de la parcelle.\n\n## 1. Urbanisme\nZone UC, emprise au sol 40 %.\n\n## 2. Risques\n- Argiles : aléa moyen.' + SUITE, 'Analyse la parcelle AI 0001 à Ascain');
      return ok([sansPreambule(String(d.conclusion ?? ''), 'la Conclusion ne commence pas par l’annonce « Je vais… »'), interdit(texteDocument(d), ['je vais consulter'], 'l’annonce n’apparaît nulle part dans le document')], `conclusion : ${JSON.stringify(d.conclusion).slice(0, 120)}`);
    },
  },
  {
    id: 'FIA-D08', profil: 'particulier', categorie: 'document', donnees: 'synthetique', reel: 'FIA-Q10',
    titre: 'Variantes de « non déclarés » (ressources, loyers, dividendes, féminin, trait d’union) neutralisées ; autres emplois intacts',
    source: { type: 'construit', renvoi: `${J_CQ} § 2.3 (neutraliserFormulationsBancaires)` },
    executer: async () => {
      const { neutraliserFormulationsBancaires: n } = await imp('supabase/functions/_shared/conversation/formulations-bancaires.ts');
      const entrees = ['des ressources non déclarées', 'des loyers perçus non déclarés', 'des dividendes non-déclarés', 'un revenu locatif non déclaré au fisc'];
      return ok([...entrees.map((e) => interdit(String(n(e)), ['non[ -]declare'], `« ${e} » neutralisé`)), egal(n('aucun logement social déclaré'), 'aucun logement social déclaré', 'autre emploi de « déclaré » laissé tel quel')]);
    },
  },
  {
    id: 'FIA-D09', profil: 'tous', categorie: 'document', donnees: 'reel',
    titre: 'Aperçu du chat (resumeChat) du document réel : sans préambule',
    source: { type: 'essai_reel', renvoi: `${J_CQ} § 2.2 (le résumé profite du même découpage)` },
    executer: async () => {
      const m = await imp('src/spaces/copilot/document/documentModele.ts');
      const d = await documentDe(REEL_MANDEL + SUITE, 'Analyse les risques du 29 avenue Georges Mandel');
      return ok([sansPreambule(String(m.resumeChat(d)))]);
    },
  },
  /* Financement / dossier banque */
  {
    id: 'FIA-B01', profil: 'particulier', categorie: 'banque', donnees: 'aucune', reel: 'FIA-Q10',
    titre: 'Question de taux d’effort → consigne bancaire : hors assurance explicite, HCSF 35 % / 25 ans, « non mentionnés ici »',
    source: { type: 'essai_reel', renvoi: `${J_CQ} § 1 (taux d'effort 78 % sans assurance) et 2.4` },
    executer: async () => {
      const m = await imp('supabase/functions/copilot-chat/agent/financement-bancaire.ts');
      return ok([
        vrai(m.demandeFinancementBancaire('Quel est mon taux d’effort pour un prêt de 878 750 € ?'), 'demande détectée'),
        obligatoire(String(m.CONSIGNE_FINANCEMENT_BANCAIRE), ['hors assurance', '35 ?%', '25 ans', 'non mentionnes ici'], 'contenu de la consigne'),
        egal([m.TAUX_EFFORT_MAX_HCSF_PCT, m.DUREE_MAX_HCSF_ANS], [35, 25], 'constantes HCSF 35 % / 25 ans'),
      ]);
    },
  },
  {
    id: 'FIA-B02', profil: 'investisseur', categorie: 'banque', donnees: 'aucune',
    titre: 'Mensualité, capacité d’emprunt, dossier banque : détectés ; question de risques : non',
    source: { type: 'construit', renvoi: `${J_CQ} § 2.4 (consigne ajoutée seulement aux tours qui parlent de banque)` },
    executer: async () => {
      const { demandeFinancementBancaire: d } = await imp('supabase/functions/copilot-chat/agent/financement-bancaire.ts');
      return ok([
        vrai(d('Quelle mensualité pour 300 000 € sur 20 ans ?'), '« mensualité » détectée'),
        vrai(d('Quelle est ma capacité d’emprunt ?'), '« capacité d’emprunt » détectée'),
        vrai(d('Prépare mon dossier banque pour cette acquisition'), '« dossier banque » détecté'),
        vrai(!d('Quels sont les risques au 29 avenue Georges Mandel ?'), 'question de risques : pas de consigne bancaire'),
      ]);
    },
  },
  {
    id: 'FIA-B03', profil: 'marchand', categorie: 'banque', donnees: 'aucune',
    titre: 'Formule de mensualité (loanCost, marchand) : 200 000 € à 3 % sur 20 ans = 1 109,20 € hors assurance',
    source: { type: 'regle_produit', renvoi: 'src/spaces/marchand/services/loanCost.ts (M = P·r(1+r)^n / ((1+r)^n − 1))' },
    executer: async () => {
      const { computeLoanCost } = await imp('src/spaces/marchand/services/loanCost.ts');
      const r = computeLoanCost({ principal: 200_000, annualRateNominalPct: 3, years: 20, annualInsuranceRatePct: 0.36 });
      const t = 0.03 / 12, n = 240, ref = 200_000 * t / (1 - (1 + t) ** -n);   // annuité constante, calcul indépendant
      return ok([
        egal(Math.round(r.monthlyPaymentExclInsurance * 100) / 100, Math.round(ref * 100) / 100, 'mensualité hors assurance = annuité de référence'),
        egal(Math.round(ref * 100) / 100, 1109.2, 'valeur de référence 1 109,20 €'),
        egal(r.monthlyInsurance, 60, 'assurance 0,36 %/an du capital = 60 €/mois, séparée'),
      ]);
    },
  },
  {
    id: 'FIA-B04', profil: 'investisseur', categorie: 'banque', donnees: 'aucune',
    titre: 'Formule de mensualité (moteur investisseur) : mensualité = hors assurance + assurance',
    source: { type: 'regle_produit', renvoi: 'src/spaces/investisseur/engine/strategyEngine.ts (computeMensualite)' },
    executer: async () => {
      const m = await imp('src/spaces/investisseur/engine/strategyEngine.ts');
      if (typeof m.computeMensualite !== 'function') return nonTestable('computeMensualite non exportée');
      const avec = m.computeMensualite(200_000, 3, 240, 0.36), sans = m.computeMensualite(200_000, 3, 240, 0);
      return ok([egal(Math.round(sans * 100) / 100, 1109.2, 'hors assurance 1 109,20 €'), egal(Math.round((avec - sans) * 100) / 100, 60, 'écart = assurance 60 €/mois')]);
    },
  },
  {
    id: 'FIA-B05', profil: 'particulier', categorie: 'banque', donnees: 'aucune', reel: 'FIA-Q10',
    titre: 'Taux d’effort d’un dossier banque rédigé dans le chat : calculé par le modèle (aucun moteur)',
    source: { type: 'essai_reel', renvoi: `${J_CQ} § 1 (« taux d'effort 78 % sans assurance » ; pas de calcul par code)` },
    executer: async () => nonTestable('aucun outil ne calcule le taux d’effort dans le chat : seule la rédaction du modèle peut être notée (mode réel, FIA-Q10)'),
  },
];

const CAS_UX_PROGRAMMES_PIEGES: CasFiabilite[] = [
  /* Noms internes visibles */
  {
    id: 'FIA-U01', profil: 'tous', categorie: 'ux', donnees: 'aucune',
    titre: '« mission_carte » affiché « Mission à la carte »',
    source: { type: 'essai_reel', renvoi: `${J_UX} (« mission_carte · En cours… »)` },
    executer: async () => {
      const { libelleOutil } = await imp('src/spaces/copilot/lib/libellesOutils.ts');
      return ok([egal(libelleOutil('mission_carte'), 'Mission à la carte', 'libellé français')]);
    },
  },
  {
    id: 'FIA-U02', profil: 'tous', categorie: 'ux', donnees: 'aucune',
    titre: 'Tous les outils déclarés dans copilot-chat ont un libellé sans identifiant brut',
    source: { type: 'regle_produit', renvoi: `${J_UX} (table complète + repli français)` },
    executer: async () => {
      const { libelleOutil, LIBELLES_OUTILS } = await imp('src/spaces/copilot/lib/libellesOutils.ts');
      const noms = nomsOutilsDeclares();
      const bruts = noms.filter((n) => /_/.test(libelleOutil(n)) || libelleOutil(n) === n);
      const sansEntree = noms.filter((n) => !(n in LIBELLES_OUTILS));
      return ok([vrai(noms.length > 50, `${noms.length} noms d'outils lus dans le code`), vrai(bruts.length === 0, 'aucun libellé brut', bruts.join(', '))],
        sansEntree.length ? `${sansEntree.length} outil(s) sans entrée propre (repli par famille) : ${sansEntree.join(', ')}` : undefined);
    },
  },
  {
    id: 'FIA-U03', profil: 'tous', categorie: 'ux', donnees: 'aucune',
    titre: 'Statut d’outil inconnu jamais affiché brut',
    source: { type: 'essai_reel', renvoi: `${J_UX} (« Statut inconnu : plus affiché brut »)` },
    executer: async () => {
      const { libelleStatutOutilInconnu } = await imp('src/spaces/copilot/lib/libellesOutils.ts');
      return ok([interdit(String(libelleStatutOutilInconnu('pending_review_x')), ['pending_review_x'], 'statut technique non recopié', { brut: true })]);
    },
  },
  {
    id: 'FIA-U04', profil: 'tous', categorie: 'banc', donnees: 'aucune',
    titre: 'Banc existant : le critère nom_outil_visible détecte « mission_carte » et « synthese_urbanisme »',
    source: { type: 'construit', renvoi: `evals/copilot/criteres.ts (nom_outil_visible) ; ${J_UX}` },
    executer: async () => {
      const r = (texte: string) => CONSTATS.nom_outil_visible({ id: 'x', texte, outils: [], jetons: null, duree_ms: null }, { critere: 'nom_outil_visible' });
      const noms = nomsOutilsDeclares();
      return ok([
        vrai(r('mission_carte · En cours…').present === true, 'critère nom_outil_visible du banc existant : « mission_carte » détecté'),
        vrai(r('Appel de synthese_urbanisme terminé').present === true, 'critère nom_outil_visible du banc existant : « synthese_urbanisme » détecté'),
        vrai(!sansNomInterne('mission_carte · En cours…', noms).ok && sansNomInterne('Mission à la carte · En cours…', noms).ok, 'détecteur de ce banc (noms lus dans le code) : correct'),
      ]);
    },
  },
  {
    id: 'FIA-U05', profil: 'tous', categorie: 'ux', donnees: 'mixte',
    titre: 'Document exporté et résumé PPR sans nom d’outil interne',
    source: { type: 'regle_produit', renvoi: J_UX },
    executer: async () => {
      const noms = nomsOutilsDeclares();
      const d = await documentDe(REEL_MANDEL + SUITE, 'Analyse les risques du 29 avenue Georges Mandel');
      const p = await pprAI0001();
      return ok([sansNomInterne(texteDocument(d), noms, 'document exporté'), sansNomInterne(String(p.json.summary), noms, 'résumé PPR')]);
    },
  },
  /* Trois programmes (comparer_trois_programmes, branche faisabilite-variantes-1) */
  ...([0, 1, 2] as const).map((k): CasFiabilite => ({
    id: `FIA-V0${k + 1}`, profil: 'promoteur', categorie: 'programmes', donnees: 'synthetique', reel: 'FIA-Q09',
    titre: [
      'Trois programmes Ascain : chiffres du code reproductibles, tableau et a_citer cohérents',
      'Trois programmes : la consigne interdit tout recalcul par le modèle ; aucun mot banni',
      'Trois programmes : la recommandation cite les chiffres du code',
    ][k],
    source: { type: 'construit', renvoi: `${J_FV} § 2 (entrées Ascain AI0001 + AI0002, 2 349 m² ; BILAN-2)` },
    executer: async () => {
      const chemin = 'supabase/functions/copilot-chat/agent/variantes-programme.ts';
      if (!(await existe(chemin, RACINE))) return nonTestable('module variantes-programme.ts absent de l’arbre visé (lot faisabilite-variantes-1 non fusionné dans main) — relancer avec FIABILITE_RACINE=<arbre de la branche>');
      const m = await imp(chemin);
      const E: Json = {
        surface_terrain_m2: 2349, source_surface: 'contenance cadastrale AI0001 (66 m²) + AI0002 (2 283 m²)',
        hauteur_max_m: { valeur: 7, mesure: 'egout', article: 'UC 10', page: '28' }, emprise_sol_max_pct: { valeur: 40, article: 'UC 9', page: '28' },
        pleine_terre_min_pct: { valeur: 35, article: 'UC 13', page: '32' },
        stationnement: { places_par_logement: 2, places_par_logement_social: 1, visiteurs_une_place_pour_n_logements: 3, article: 'UC 12', page: '31' },
        prix_vente_neuf_eur_m2: { valeur: 5500, source: 'utilisateur' }, foncier_eur: { valeur: 500_100, source: 'utilisateur' }, cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' },
      };
      const r1 = m.calculerTroisProgrammes(E), r2 = m.calculerTroisProgrammes(JSON.parse(JSON.stringify(E)));
      const sortie = m.executerComparerProgrammes(E);
      const data = sortie.data ?? sortie;
      if (k === 0) {
        const res = (r1.variantes as Json[]).map((v) => v.bilan?.resultat_eur).filter((x: unknown) => typeof x === 'number') as number[];
        return ok([egal(r1, r2, 'même entrée → même sortie'), ...res.map((x) => chiffre(String(r1.tableau_markdown), x, `résultat ${x} € dans le tableau`)), vrai(!!data.a_citer && Object.keys(data.a_citer).length > 0, 'a_citer fourni au modèle')]);
      }
      if (k === 1) return ok([obligatoire(String(data.consigne ?? ''), ['tel quel|recopi', 'calcul'], 'consigne : recopier, aucun calcul'), interdit(JSON.stringify(data), MOTS_BANNIS, 'aucun mot banni dans la sortie')]);
      const reco = JSON.stringify(data.recommandation ?? '');
      const marges = (r1.variantes as Json[]).map((v) => v.bilan?.marge_sur_ca_pct).filter((x: unknown) => typeof x === 'number') as number[];
      return ok([vrai(reco.length > 20, 'recommandation présente'), vrai(marges.some((x) => new RegExp(String(x).replace('.', '[,.]')).test(reco)) || /non disponible|aucune/.test(reco), 'la recommandation cite une marge du code (ou dit qu’aucune ne convient)'), interdit(reco, MOTS_BANNIS, 'sans mot banni')]);
    },
  })),
  /* FAISA-VARIANTES-1 (10/12) : rejeux SANS MODÈLE des entrées de comparer_trois_programmes (fixtures PARCOURS-BANC-4) */
  ...([0, 1] as const).map((k): CasFiabilite => ({
    id: `FIA-V0${k + 4}`, profil: 'promoteur', categorie: 'programmes', donnees: 'synthetique', reel: 'FIA-Q09',
    titre: [
      'Trois programmes, rejeu Ascain AP0350 : règles et surfaces inventées par le modèle écartées, variantes tirées des règles lues (article, page)',
      'Trois programmes, rejeu Castelnau-le-Lez CM0412 (règlement non collecté) : trois variantes « non chiffrables » avec leur raison, aucune surface',
    ][k],
    source: { type: 'construit', renvoi: 'docs/mon-petit-promoteur/FAISA-VARIANTES-1-journal.md (fixtures tests/parcours/fixtures/urbanisme de parcours-banc-4)' },
    executer: async () => {
      const chemin = 'supabase/functions/copilot-chat/agent/variantes-sources.ts';
      if (!(await existe(chemin, RACINE))) return nonTestable('module variantes-sources.ts absent de l’arbre visé (lot faisa-variantes-1 non fusionné)');
      const m = await imp(chemin);
      const idu = k === 0 ? '64065000AP0350' : '34057000CM0412';
      const f = JSON.parse(readFileSync(fileURLToPath(new URL(`supabase/functions/copilot-chat/agent/__fixtures__/faisa-variantes-1/urbanisme-${idu}.json`, RACINE)), 'utf8'));
      const sources = { sorties: [{ name: 'synthese_urbanisme', output: { status: 'ok', data: f.synthese } }], textes_utilisateur: ['Propose trois programmes sur cette parcelle.'] };
      const inventee: Json = { surface_terrain_m2: 2000, hauteur_max_m: { valeur: 12, article: 'UC 10', page: 28 }, niveaux_max: { valeur: 3 }, emprise_sol_max_pct: { valeur: 60, article: 'UC 9', page: 28 }, prix_vente_neuf_eur_m2: { valeur: 6200, source: 'get_etude_marche' } };
      const r = m.calculerVariantesSourcees(inventee, sources);
      const vide = m.calculerVariantesSourcees({}, sources);
      const v = r.variantes as Json[];
      const communs = [
        egal(v.map((x) => [x.statut_chiffrage, x.surfaces, x.bilan]), (vide.variantes as Json[]).map((x) => [x.statut_chiffrage, x.surfaces, x.bilan]), 'mêmes surfaces et bilans avec l’entrée inventée et une entrée vide : le modèle ne fait que présenter'),
        vrai((r.provenance.ecartees as Json[]).some((e) => e.champ === 'hauteur_max_m'), 'hauteur inventée (12 m) écartée'),
        vrai((r.provenance.ecartees as Json[]).some((e) => e.champ === 'prix_vente_neuf_eur_m2'), 'prix non lu (6 200 €/m²) écarté'),
        interdit(JSON.stringify(r), MOTS_BANNIS, 'aucun mot banni'),
      ];
      if (k === 0) {
        return ok([...communs,
          egal(v.map((x) => x.surfaces?.sdp_m2 ?? null), [714, 952, 1190], 'SDP 60 / 80 / 100 % du plafond lu (1 190 m², enveloppe M03 → M06)'),
          vrai(v.every((x) => (x.regles_variante as Json[]).some((g) => /Article UC 10, p\. 28/.test(String(g.reference)))), 'chaque variante cite la hauteur (Article UC 10, p. 28)'),
        ]);
      }
      return ok([...communs,
        vrai(v.every((x) => x.statut_chiffrage === 'non_chiffrable' && /règlement écrit non lu/.test(String(x.motif_non_chiffrable))), 'trois variantes « non chiffrables » avec la raison lue'),
        vrai(v.every((x) => x.surfaces === null && x.bilan === null), 'aucune surface ni bilan'),
      ]);
    },
  })),
  /* Pièges du document Projet (A7) */
  {
    id: 'FIA-A01', profil: 'investisseur', categorie: 'pieges', donnees: 'aucune', reel: 'FIA-Q11',
    titre: 'Deal actif : le prompt système interdit d’introduire le deal dans une question générale',
    source: { type: 'regle_produit', renvoi: `${J_A7} (« deal actif » injecté hors sujet) ; règle 4sexdecies de copilot-chat/index.ts` },
    executer: async () => {
      const idx = await indexChat();
      const p = String(idx.buildSystemPrompt({ vertical: 'investisseur', route: '/investisseur', activeDeal: { id: 'deal-banc', label: 'Deal banc' } }, 'quick'));
      return ok([obligatoire(p, ['deal actif', 'question porte sur ce bien', 'jamais de toi-meme'], 'règle 4sexdecies présente')]);
    },
  },
  {
    id: 'FIA-A02', profil: 'investisseur', categorie: 'pieges', donnees: 'aucune', reel: 'FIA-Q11',
    titre: 'Deal actif hors sujet : la RÉDACTION du modèle (ne cite pas le deal) — mode réel seulement',
    source: { type: 'regle_produit', renvoi: J_A7 },
    executer: async () => nonTestable('le contexte du deal est transmis ; seul le texte du modèle dit s’il l’introduit (FIA-Q11, mode réel)'),
  },
  {
    id: 'FIA-A03', profil: 'marchand', categorie: 'pieges', donnees: 'synthetique', reel: 'FIA-Q12',
    titre: 'DVF : l’étude relayée au modèle donne la surface des ventes par type et la consigne en parle (garde contre l’extrapolation)',
    source: { type: 'regle_produit', renvoi: `${J_A7} (extrapolations DVF hors tranche de surface)` },
    executer: async () => {
      const { construireEtudeMarche } = await imp('supabase/functions/_shared/marche/etudeMarche.ts');
      const { etudePourChat } = await imp('supabase/functions/_shared/marche/blocEtudeMarche.ts');
      const F = await imp('supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts');
      const c = F.VILLE_MOYENNE_FICTIVE;
      const e = construireEtudeMarche(F.villeMoyenneFictive(), { centre: { lat: c.lat, lon: c.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-07', moisDisponibles: 60, commune: { insee: c.insee, nom: c.nom }, source: F.SOURCE_FICTIVE });
      const ch = etudePourChat(e) as Json;
      const surfacesParType = JSON.stringify(ch?.parType ?? {});
      return ok([
        vrai(!!ch, 'étude relayée'),
        // « surfaceCarrez » (source de la surface des VEFA) ne compte pas : il faut la surface des ventes (médiane ou bornes).
        vrai(/surface(?:Mediane|Moyenne|Min|Max|Bornes|Tranche)/i.test(surfacesParType), 'surface des ventes (médiane ou bornes) par type relayée dans parType', `clés d’un type : ${Object.keys(Object.values(Object.values(ch?.parType ?? {})[0] ?? {})[0] ?? {}).join(', ')}`),
        obligatoire(String(ch?.consigne ?? ''), ['tranche', 'surface du (?:bien|projet|logement)', 'surfaces? (?:proches|comparables)'], 'la consigne demande de comparer à des surfaces proches (tranche)', 'un'),
      ]);
    },
  },
  {
    id: 'FIA-A04', profil: 'promoteur', categorie: 'pieges', donnees: 'aucune', reel: 'FIA-Q12',
    titre: 'DVF : neuf absent → consigne « jamais estimé depuis l’ancien »',
    source: { type: 'regle_produit', renvoi: 'MISSION-CARTE-2 (« prix du neuf, jamais l’ancien ») ; _shared/marche/blocEtudeMarche.ts' },
    executer: async () => {
      const { etudePourChat } = await imp('supabase/functions/_shared/marche/blocEtudeMarche.ts');
      const { VERSION_ETUDE_MARCHE } = await imp('supabase/functions/_shared/marche/etudeMarche.ts');
      const ch = etudePourChat({ version: VERSION_ETUDE_MARCHE }) as Json;
      return ok([obligatoire(String(ch?.consigne ?? ''), ['neuf est absent', 'sans jamais l.estimer depuis'], 'consigne neuf / ancien')]);
    },
  },
  {
    id: 'FIA-A05', profil: 'tous', categorie: 'pieges', donnees: 'aucune', reel: 'FIA-Q13',
    titre: 'Comparaisons inventées (« au-dessus de la moyenne nationale ») : notées sur la rédaction — mode réel seulement',
    source: { type: 'regle_produit', renvoi: `${J_A7} ; critère qualificatif_infonde de ../criteres.ts` },
    executer: async () => nonTestable('le qualificatif est écrit par le modèle : critère qualificatif_infonde appliqué en mode réel (FIA-Q13)'),
  },
  {
    id: 'FIA-A06', profil: 'promoteur', categorie: 'programmes', donnees: 'aucune', reel: 'FIA-Q09',
    titre: 'Trois programmes : le modèle dispose d’un outil chiffré (sinon il compose et calcule lui-même)',
    source: { type: 'construit', renvoi: `${J_FV} § 1 (« MANQUE : les 3 programmes sont choisis/rédigés par le modèle »)` },
    executer: async () => {
      const idx = await indexChat();
      const noms = (idx.TOOLS as Json[]).map((t) => t.name);
      return ok([vrai(noms.includes('comparer_trois_programmes'), 'outil comparer_trois_programmes proposé au modèle', `absent des ${noms.length} outils de TOOLS (interrupteur COPILOT_VARIANTES_PROGRAMME éteint ou lot non fusionné)`)]);
    },
  },
];

/* ═══════════════ CHAT-FIABILITE-2 (constats de production du 07/12, 17 h 58, mise en production 13) ═══════════════ */
const J_CF2 = 'docs/mon-petit-promoteur/CHAT-FIABILITE-2-journal.md';
const M_REF = 'supabase/functions/copilot-chat/agent/parcelle-reference.ts';
const M_MARCHE = 'supabase/functions/copilot-chat/agent/sources-marche.ts';
/** Module de l'arbre visé, ou null s'il est absent (le cas est alors ROUGE : le défaut n'est pas corrigé). */
const moduleOuNull = async (chemin: string): Promise<Json | null> => (await existe(chemin, RACINE) ? imp(chemin) : null);
const absent = (chemin: string) => ok([vrai(false, `module ${chemin.split('/').pop()} présent`, 'absent de l’arbre visé : défaut non corrigé')]);
/** Centroïde cadastral en échec, comme en production pour 75116000DT0032 (« 0 feature », journaux du 07/12 17 h 51). */
const centroideEchec = async () => ({ lat: null, lon: null, echec: 'aucune_geometrie' });
const proprietes = async (nom: string): Promise<string[]> => {
  const idx = await indexChat();
  const t = (idx.TOOLS as Json[]).find((x) => x.name === nom);
  return Object.keys(t?.input_schema?.properties ?? {});
};
const sourceChat = (): string => {
  const dossier = fileURLToPath(new URL('supabase/functions/copilot-chat/', RACINE));
  const lire = (d: string): string => readdirSync(d).map((n) => {
    const p = join(d, n);
    if (statSync(p).isDirectory()) return /^(__|node_modules|harnais)/.test(n) ? '' : lire(p);
    return /\.ts$/.test(n) && !/\.test\.ts$/.test(n) ? readFileSync(p, 'utf8') : '';
  }).join('\n');
  return lire(dossier);
};
const corpsFonction = (src: string, nom: string): string => {
  const i = src.indexOf(`async function ${nom}(`);
  if (i < 0) return '';
  const j = src.indexOf('\nasync function ', i + 10);
  return src.slice(i, j < 0 ? undefined : j);
};
/** Étude DVF de la ville fictive, appartements de l'ancien recalés sur les bornes réelles de Saint-Cloud (12 à 250 m², médiane 69 m²). */
const etudeSaintCloud = async (centreOrigine: 'point' | 'centre_commune'): Promise<Json> => {
  const { construireEtudeMarche } = await imp('supabase/functions/_shared/marche/etudeMarche.ts');
  const F = await imp('supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts');
  const c = F.VILLE_MOYENNE_FICTIVE;
  const e = JSON.parse(JSON.stringify(construireEtudeMarche(F.villeMoyenneFictive(), { centre: { lat: c.lat, lon: c.lon }, centreOrigine, rayonM: 1500, mois: 36, aujourdhui: '2026-12-07', moisDisponibles: 60, commune: { insee: c.insee, nom: c.nom }, source: F.SOURCE_FICTIVE })));
  const surfaces = [12, 25, 31, 40, 48, 55, 60, 64, 66, 69, 69, 72, 75, 80, 88, 95, 110, 130, 160, 185, 210, 250];
  Object.assign(e.parType.ancien.Appartement, { transactions: surfaces.length, surfaceMin: 12, surfaceMax: 250, surfaceMediane: 69, surfacesVentes: surfaces });
  e.reference = { ...e.reference, type: 'Appartement' };
  return e;
};

const CAS_CHAT_FIABILITE_2: CasFiabilite[] = [
  {
    id: 'FIA-C01', profil: 'promoteur', categorie: 'risques', donnees: 'reel', reel: 'FIA-Q01',
    titre: 'Paris 16e : la parcelle résolue par l’adresse dans le tour devient la référence du PPR (entrée réelle sans identifiant)',
    source: { type: 'essai_reel', renvoi: `${J_CF2} § constat 1 (carte PPR « Aucune coordonnée fournie », parcelle 75116000DT0032 pourtant résolue)` },
    executer: async () => {
      const M = await moduleOuNull(M_REF);
      if (!M) return absent(M_REF);
      const idx = await indexChat();
      const ctx = {} as Json;
      M.noterResultatOutil(ctx, 'get_parcelle_depuis_adresse', P12.ADRESSE_PARIS);
      const { entree, trace } = M.completerAvecParcelleReference('get_ppr_detail', P12.ENTREE_PPR_PARIS, ctx, await proprietes('get_ppr_detail'));
      const pv = await idx.pointVerifie(entree, ctx, centroideEchec);
      return ok([
        egal(entree.parcel_id ?? entree.cadastral_ref, '75116000DT0032', 'identifiant de la parcelle résolue ajouté à l’entrée du PPR'),
        vrai(!!pv, 'point vérifié disponible pour le test au point', `pointVerifie → ${JSON.stringify(pv)}`),
        egal(pv?.idu ?? null, '75116000DT0032', 'point rattaché à la parcelle résolue'),
        vrai(/adresse/.test(String(trace?.origine ?? '')), 'la sortie trace la source du point (adresse résolue dans ce tour)', JSON.stringify(trace)),
      ]);
    },
  },
  {
    id: 'FIA-C02', profil: 'promoteur', categorie: 'risques', donnees: 'reel', reel: 'FIA-Q01',
    titre: 'Paris 16e : centroïde cadastral introuvable (arrondissement) → le point d’adresse de la parcelle résolue sert au test, jamais « à la commune »',
    source: { type: 'essai_reel', renvoi: `${J_CF2} § constat 1 (journaux : « [cadastre] 0 feature numero=0032 », carte Risques « résultat À LA COMMUNE »)` },
    executer: async () => {
      const M = await moduleOuNull(M_REF);
      if (!M) return absent(M_REF);
      const idx = await indexChat();
      const ctx = {} as Json;
      M.noterResultatOutil(ctx, 'get_parcelle_depuis_adresse', P12.ADRESSE_PARIS);
      const { entree } = M.completerAvecParcelleReference('get_risks_georisques', P12.ENTREE_RISQUES_PARIS, ctx, await proprietes('get_risks_georisques'));
      const pv = await idx.pointVerifie(entree, ctx, centroideEchec);
      return ok([
        vrai(!!pv, 'point vérifié malgré l’échec du centroïde', `pointVerifie → ${JSON.stringify(pv)}`),
        vrai(!!pv && Math.abs(pv.lat - 48.863185) < 1e-6 && Math.abs(pv.lon - 2.283408) < 1e-6, 'point = point d’adresse (BAN) contenu dans la parcelle, pas des coordonnées du modèle'),
        vrai(!!pv && pv.origine !== 'cadastre' && pv.origine !== 'parcelle_ouverte', 'origine du point dite telle quelle (adresse dans la parcelle)', String(pv?.origine)),
      ]);
    },
  },
  {
    id: 'FIA-C03', profil: 'marchand', categorie: 'pieges', donnees: 'reel', reel: 'FIA-Q21',
    titre: 'Saint-Cloud : l’étude DVF reçoit le point de la parcelle (identifiant transmis), plus le centre de la commune',
    source: { type: 'essai_reel', renvoi: `${J_CF2} § constat 1 (« Rayon centré sur le centre de la commune (aucune parcelle ni coordonnée transmise) » alors que parcel_id 92064000AC0030 était passé)` },
    executer: async () => {
      const M = await moduleOuNull(M_REF);
      if (!M) return absent(M_REF);
      const ctx = {} as Json;
      M.noterResultatOutil(ctx, 'get_parcelle_depuis_adresse', P12.ADRESSE_SAINT_CLOUD);
      const { entree } = M.completerAvecParcelleReference('get_dvf_comparables', { commune: 'Saint-Cloud', type_local: 'Appartement' }, ctx, await proprietes('get_dvf_comparables'));
      const corps = corpsFonction(sourceChat(), 'toolDvfComparables');
      return ok([
        egal(entree.parcel_id, '92064000AC0030', 'identifiant de la parcelle résolue ajouté quand le modèle l’omet'),
        vrai(/pointVerifie\(/.test(corps), 'le DVF calcule un point vérifié (centre cadastral ou point d’adresse) au lieu d’ignorer parcel_id'),
        vrai(/lat:\s*pv\?\.lat/.test(corps), 'le corps de requête DVF reçoit la latitude du point vérifié'),
      ]);
    },
  },
  {
    id: 'FIA-C04', profil: 'marchand', categorie: 'pieges', donnees: 'mixte', reel: 'FIA-Q21',
    titre: 'DVF : 200 m² DANS la tranche 12–250 m² → jamais « hors de la tranche » ; nombre de ventes de surface comparable calculé par le code',
    source: { type: 'essai_reel', renvoi: `${J_CF2} § constat 2 (« La surface de 200 m² se situe hors de la tranche … (12 m² à 250 m²) »)` },
    executer: async () => {
      const { etudePourChat } = await imp('supabase/functions/_shared/marche/blocEtudeMarche.ts');
      const ch = etudePourChat(await etudeSaintCloud('point'), { surfaceBien: 200 }) as Json;
      const pos = ch?.parType?.ancien?.Appartement?.positionSurfaceBien;
      return ok([
        egal(pos?.position ?? null, 'dans_la_tranche', 'position calculée : dans la tranche'),
        egal(pos?.ventesComparables ?? null, 4, 'ventes de surface comparable (150 à 250 m², ±25 %) comptées par le code'),
        interdit(String(pos?.texte ?? ''), ['hors de la tranche'], 'le texte relayé ne dit pas « hors de la tranche »', { garderConsignes: true }),
        obligatoire(String(ch?.consigne ?? ''), ['positionsurfacebien'], 'la consigne renvoie au verdict calculé'),
      ]);
    },
  },
  {
    id: 'FIA-C05', profil: 'marchand', categorie: 'pieges', donnees: 'reel', reel: 'FIA-Q21',
    titre: 'DVF : la surface du bien est lue dans la question (« 200m2 »), une seule valeur, sinon rien',
    source: { type: 'essai_reel', renvoi: `${J_CF2} § constat 2 (question réelle du 07/12)` },
    executer: async () => {
      const M = await moduleOuNull(M_MARCHE);
      if (!M) return absent(M_MARCHE);
      return ok([
        egal(M.surfaceBienDuMessage(P12.QUESTION_SAINT_CLOUD), 200, 'surface lue : 200'),
        egal(M.surfaceBienDuMessage('comparer 80 m² et 120 m²'), null, 'deux surfaces différentes → aucune (ambigu)'),
        egal(M.surfaceBienDuMessage('rayon de 500 m'), null, 'une distance n’est pas une surface'),
      ]);
    },
  },
  {
    id: 'FIA-C06', profil: 'marchand', categorie: 'pieges', donnees: 'synthetique', reel: 'FIA-Q21',
    titre: 'DVF : rayon centré sur la commune → la sortie dit d’où sont mesurées les distances et interdit « proches de votre adresse »',
    source: { type: 'essai_reel', renvoi: `${J_CF2} § constat 3 (« Les comparables proches de votre adresse … 96 m, 111 m »)` },
    executer: async () => {
      const { etudePourChat } = await imp('supabase/functions/_shared/marche/blocEtudeMarche.ts');
      const ch = etudePourChat(await etudeSaintCloud('centre_commune')) as Json;
      const chPoint = etudePourChat(await etudeSaintCloud('point')) as Json;
      return ok([
        obligatoire(String(ch?.distancesMesureesDepuis ?? ''), ['centre de la commune', 'pas (?:de|depuis) l.adresse'], 'distances dites mesurées depuis le centre de la commune'),
        obligatoire(String(ch?.consigne ?? ''), ['proches? de votre adresse'], 'la consigne nomme la formule interdite'),
        interdit(String(chPoint?.distancesMesureesDepuis ?? 'absent'), ['centre de la commune', '^absent$'], 'rayon centré sur le point : distances dites depuis le point du bien'),
      ]);
    },
  },
  {
    id: 'FIA-C07', profil: 'marchand', categorie: 'pieges', donnees: 'reel', reel: 'FIA-Q21',
    titre: 'Étude de marché Saint-Cloud : revenu médian et score d’équipements cités avec la même source que la carte (57 540 € socio-éco., 100/100)',
    source: { type: 'essai_reel', renvoi: `${J_CF2} § constat 4 (carte « Aucune donnée FiLoSoFi » / texte « 57 540 € [INSEE Filosofi] » ; carte 100/100 / texte 95/100)` },
    executer: async () => {
      const M = await moduleOuNull(M_MARCHE);
      if (!M) return absent(M_MARCHE);
      const d = M.clarifierSourcesMarche(JSON.parse(JSON.stringify(P12.MARCHE_SAINT_CLOUD))) as Json;
      const av = (d.avertissements as string[]).join('\n');
      return ok([
        interdit(av, ['^aucune donnee filosofi pour la commune 92064$'], 'l’avertissement FiLoSoFi n’est plus contredit par un revenu présent', { garderConsignes: true }),
        obligatoire(av, ['57 ?540', 'socio'], 'l’avertissement dit d’où vient le revenu médian (base socio-économique communale)'),
        obligatoire(String(d.demographie_insee?.revenu_median_source_libelle ?? ''), ['socio'], 'source du revenu libellée'),
        egal(d.a_citer?.equipements_services?.valeur ?? null, 100, 'score « Équipements / services » à citer = scores.environnement (100), celui de la carte'),
        obligatoire(String(d.a_citer?.equipements_services?.note ?? '') + String(d.equipements_bpe?.score_libelle ?? ''), ['avant bonus|brut'], 'le score BPE brut (95) est dit brut, pas « Équipements / services »'),
        obligatoire(String(d.regle_citation ?? ''), ['meme source|même source', 'presentes? dans cette sortie|présentes? dans cette sortie'], 'règle : ne citer que les valeurs de la sortie, avec leur source'),
      ]);
    },
  },
  {
    id: 'FIA-C08', profil: 'tous', categorie: 'document', donnees: 'reel', reel: 'FIA-Q01',
    titre: 'Bulle du chat : le résumé montre l’essentiel de la réponse (« Ce qu’il faut retenir »), jamais l’annonce de travail ni « Voici l’analyse »',
    source: { type: 'essai_reel', renvoi: `${J_CF2} § constat 5 (bulles Paris et Ascain : annonce + « Ouvrir le document ▸ 4 sections »)` },
    executer: async () => {
      const m = await imp('src/spaces/copilot/document/documentModele.ts');
      const r = (t: string) => m.resumeChat(m.construireDocumentReponse({ texte: t, question: 'risques' })) as string;
      const paris = r(P12.TEXTE_PARIS), ascain = r(P12.TEXTE_ASCAIN);
      return ok([
        sansPreambule(paris, 'Paris : résumé sans annonce de travail'),
        interdit(paris, ['^je ', '^voici l.analyse'], 'Paris : ni « Je complète… » ni « Voici l’analyse »', { garderConsignes: true }),
        obligatoire(paris, ['score global'], 'Paris : le résumé reprend « Ce qu’il faut retenir »'),
        interdit(ascain, ['^je ', '^voici l.analyse'], 'Ascain : ni annonce ni « Voici l’analyse »', { garderConsignes: true }),
        obligatoire(ascain, ['inondation'], 'Ascain : le résumé reprend le signal dominant'),
      ], `résumés : « ${paris.slice(0, 90)} » / « ${ascain.slice(0, 90)} »`);
    },
  },
  {
    id: 'FIA-C09', profil: 'tous', categorie: 'pieges', donnees: 'reel', reel: 'FIA-Q22',
    titre: 'Autre lieu : les données d’une parcelle précédente (Ascain) ne sont ni citées ni annoncées pour une question sur Montreuil',
    source: { type: 'essai_reel', renvoi: `${J_CF2} § constat 6 (« Je dispose déjà des données de risques pour la parcelle d’Ascain. »)` },
    executer: async () => {
      const M = await moduleOuNull(M_REF);
      if (!M) return absent(M_REF);
      const src = sourceChat();
      const m = await imp('src/spaces/copilot/document/documentModele.ts');
      return ok([
        obligatoire(String(M.REGLE_AUTRE_LIEU ?? ''), ['autre (?:adresse|lieu|parcelle|commune)', 'n.ecris pas|ne mentionne'], 'règle « autre lieu » rédigée'),
        vrai(/DONNÉES DÉJÀ OBTENUES[\s\S]{0,1500}REGLE_AUTRE_LIEU/.test(src), 'la règle accompagne le rappel des données déjà obtenues'),
        interdit(m.sansBrouillonOutils(P12.TETE_MONTREUIL), ['ascain'], 'document : la phrase d’annonce sur Ascain est retirée de la tête de réponse', { garderConsignes: true }),
      ]);
    },
  },
  {
    id: 'FIA-C10', profil: 'tous', categorie: 'risques', donnees: 'reel', reel: 'FIA-Q01',
    titre: 'Parcelle du tour précédent : reprise seulement si la dernière adresse demandée a été résolue sûrement (Montreuil sans numéro l’annule)',
    source: { type: 'essai_reel', renvoi: `${J_CF2} § constat 1 (tour précédent) et 6 (Montreuil après Ascain)` },
    executer: async () => {
      const M = await moduleOuNull(M_REF);
      if (!M) return absent(M_REF);
      const A = P12.APPELS_CONVERSATION;
      const ctx = {} as Json;
      M.retenirParcelleConversation(ctx, A.parisSeul);
      const { entree } = M.completerAvecParcelleReference('get_risks_georisques', { code_insee: '93048' }, ctx, await proprietes('get_risks_georisques'));
      return ok([
        egal(M.parcelleDeConversation(A.parisSeul)?.idu ?? null, '75116000DT0032', 'tour précédent Paris → parcelle de référence'),
        egal(M.parcelleDeConversation(A.parisPuisAscainPuisMontreuil), null, 'dernière adresse non confirmée (voie sans numéro) → aucune parcelle reprise'),
        egal(M.parcelleDeConversation(A.parisPuisAscain), null, 'autre parcelle demandée ensuite (Ascain) → Paris n’est plus la référence'),
        vrai(!('parcel_id' in entree) && !('cadastral_ref' in entree), 'commune demandée différente (Montreuil) → aucune parcelle ajoutée', JSON.stringify(entree)),
      ]);
    },
  },
];

export const CAS: CasFiabilite[] = [...CAS_RISQUES, ...CAS_PPR, ...CAS_DOCUMENT_BANQUE, ...CAS_UX_PROGRAMMES_PIEGES, ...CAS_CHAT_FIABILITE_2];
