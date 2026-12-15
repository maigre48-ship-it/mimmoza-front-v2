// supabase/functions/copilot-chat/agent/reponse-blocs.ts
// =============================================================
// ORCH (c) (01/12/2026) — Mimmo répond en BLOCS (cahier de refonte § 16, § 18, § 19), contrat UI-2
// `_shared/conversation/blocs.ts` (v1, commit 0879fa26). Derrière l'interrupteur COPILOT_REPONSE_BLOCS=actif, ÉTEINT par
// défaut : éteint, rien ne change (aucun bloc, aucun événement, aucune consigne, historique identique).
//
// Principe : le LLM CHOISIT la présentation, il n'écrit AUCUNE donnée.
//   1. Après chaque outil, le CODE construit les composants que sa sortie permet (synthèse financière depuis projet_bilan :
//      montants du moteur unique ou du bilan enregistré ; grille de livrables, variantes du Project Core et tâches v_jobs
//      depuis projet_etat), les VALIDE avec le contrat, et ne propose au modèle que des MARQUEURS : « <!-- bloc:B1 --> ».
//   2. Le modèle place les marqueurs dans sa réponse là où il veut le composant (commentaire HTML : invisible pendant le
//      flux dans un rendu Markdown). Il ne peut ni créer un composant ni en modifier un chiffre.
//   3. En fin de réponse, le serveur découpe le texte en blocs `texte` et en composants référencés, valide le message
//      (`validerMessageBlocs`), l'ajoute au texte en bloc ```mimmoza-blocs``` (persisté avec le message, transport 1 du
//      contrat) et l'envoie aussi en événement `blocs` (transport 3). Les références des livrables (id, type, version
//      source) sont persistées à part dans le contenu du message (élément `mimmoza_references`, ignoré par les lecteurs
//      de texte existants qui filtrent `type === 'text'`).
//   4. Les ACTIONS des composants (```mimmoza-action```) sont lues côté serveur (`lireAction`), le projet est vérifié
//      (propriétaire) et l'orchestrateur reçoit une consigne : il agit sans demander d'identifiant.
//   5. Progression : les étapes affichées sont les VRAIS appels d'outils du tour (en cours / terminé / échec) et, pour les
//      tâches longues, les lignes de `v_jobs` lues par projet_etat.
// Module PUR (testé par Deno / Node) : les lectures en base restent dans index.ts.
// =============================================================
import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import {
  type ActionUtilisateur, type Bloc, type BlocGalerieVariantes, type BlocGrilleLivrables, type BlocProgressionTaches,
  type BlocSyntheseFinanciere, type Chiffre, encoderBlocsDansTexte, type EtapeTache, LIBELLES_ACTION, type Livrable,
  type MessageBlocs, type MessageBlocsValide, type Provenance, separerBlocsDuTexte, type StatutEtape, type TypeLivrable,
  validerBloc, validerMessageBlocs,
} from '../../_shared/conversation/blocs.ts';
// MARCHE-1 : étude de marché DVF (neuf / ancien, typologies, carte, sources datées) → bloc `etude_marche`.
import { blocDepuisEtude } from '../../_shared/marche/blocEtudeMarche.ts';
import { avecSelectionType } from '../../_shared/marche/selectionTypeBloc.ts';

/** Interrupteur : COPILOT_REPONSE_BLOCS=actif (comparaison stricte), éteint par défaut. */
export function reponseBlocsActive(lire: (k: string) => string | undefined): boolean {
  return valeurInterrupteur(lire, 'COPILOT_REPONSE_BLOCS') === 'actif';
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
/** Identifiant conforme au contrat (RE_ID : lettre/chiffre puis [A-Za-z0-9_.:-/#]). */
const idSur = (v: string): string => v.replace(/[^A-Za-z0-9_.:\-/#]/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 180) || 'x';

/* ───────────────────────── Composants construits par le CODE ───────────────────────── */

const PROVENANCES: readonly Provenance[] = ['calcule', 'saisi', 'defaut'];
const prov = (v: unknown): Provenance => (PROVENANCES.includes(v as Provenance) ? v as Provenance : 'calcule');
const chiffreMoteur = (m: unknown, unite: Chiffre['unite'], ref: string): Chiffre | null => {
  const o = obj(m);
  const valeur = nb(o.valeur);
  return valeur === null ? null : { valeur, unite, source: prov(o.source), ref };
};

/** Synthèse financière depuis la sortie de projet_bilan (moteur unique ou bilan enregistré). Null si non affichable. */
export function syntheseDepuisBilan(sortie: unknown): BlocSyntheseFinanciere | null {
  const s = obj(sortie);
  if (s.status !== 'ok') return null;
  const d = obj(s.data);
  const etude = obj(d.etude);
  if (d.nature === 'bilan enregistré') {
    const id = tx(etude.id, 64) ?? 'etude';
    const ref = (k: string) => `promoteur_studies:${id}#bilan.${k}`;
    const ca = nb(d.ca_previsionnel_eur), pr = nb(d.prix_revient_total_eur), marge = nb(d.marge_nette_eur), taux = nb(d.taux_marge_nette_pct);
    if (ca === null || pr === null || marge === null || taux === null) return null;
    return {
      type: 'synthese_financiere', titre: `Bilan enregistré — ${tx(etude.titre, 80) ?? 'étude'}`, base: 'HT',
      ca: { valeur: ca, unite: 'EUR', source: 'saisi', ref: ref('ca_previsionnel') }, prixRevient: { valeur: pr, unite: 'EUR', source: 'saisi', ref: ref('prix_revient_total') },
      marge: { valeur: marge, unite: 'EUR', source: 'saisi', ref: ref('marge_nette') }, tauxMarge: { valeur: taux, unite: 'PCT', source: 'saisi', ref: ref('taux_marge_nette_pct') },
      repartitionCouts: [], reference: { moteur: 'bilan-enregistre', ref: `promoteur_studies:${id}#bilan`, calculeLe: tx(etude.maj_le, 40) },
      statut: d.bilan_finalise === true ? 'complet' : 'brouillon',
    };
  }
  const ind = obj(d.indicateurs ?? d.indicateurs_au_prix_maximal);
  if (!Object.keys(ind).length) return null;
  const base = `bilan-unique:v1:${idSur(tx(etude.id, 64) ?? 'premier-bilan')}${d.indicateurs ? '' : ':charge-fonciere-max'}`;
  const ca = chiffreMoteur(ind.ca_ht_eur, 'EUR', `${base}#indicateurs.caHT`);
  const pr = chiffreMoteur(ind.prix_revient_ht_eur, 'EUR', `${base}#indicateurs.prixRevientHT`);
  const marge = chiffreMoteur(ind.marge_nette_eur, 'EUR', `${base}#indicateurs.margeNette`);
  const taux = chiffreMoteur(ind.marge_sur_ca_pct, 'PCT', `${base}#indicateurs.margeSurCaPct`);
  if (!ca || !pr || !marge || !taux) return null;
  const postes: [string, string, string][] = [['total_foncier_eur', 'foncier', 'Foncier'], ['total_travaux_eur', 'travaux', 'Travaux'], ['total_honoraires_eur', 'honoraires', 'Honoraires et études'], ['total_financier_eur', 'financier', 'Frais financiers']];
  const repartitionCouts = postes.flatMap(([k, cle, libelle]) => { const c = chiffreMoteur(ind[k], 'EUR', `${base}#indicateurs.${cle}`); return c ? [{ cle, libelle, montant: c }] : []; });
  const hyps = Array.isArray(d.hypotheses) ? (d.hypotheses as unknown[]).map(obj) : [];
  return {
    type: 'synthese_financiere',
    titre: d.indicateurs ? 'Premier bilan (hypothèses marquées)' : 'Premier bilan à rebours, au prix maximal du terrain',
    base: 'HT', ca, prixRevient: pr, marge, tauxMarge: taux, repartitionCouts,
    reference: { moteur: 'bilan-unique', ref: base, version: 1 },
    statut: 'incomplet',
    avertissements: hyps.filter((h) => h.provenance !== 'utilisateur').slice(0, 6).map((h) => `Hypothèse (${String(h.provenance)}) : ${String(h.libelle)}`.slice(0, 300)),
  };
}

const TYPE_LIVRABLE: Record<string, TypeLivrable> = {
  'bim-maquette-ifc': 'bim', 'bim-plans': 'plans', 'plans-architecte': 'plans', 'produire-images': 'perspectives', 'images-presentation': 'perspectives',
  'rendu-archviz': 'perspectives', 'interieur-images': 'perspectives', 'film-lancer-rendu': 'film', 'plaquette-generer': 'brochure', 'bim-chiffrer': 'document',
};

/** Grille de livrables RÉELS depuis projet_etat (fichiers joints, productions signalées, livrables du Project Core). */
export function grilleDepuisEtat(sortie: unknown): BlocGrilleLivrables | null {
  const d = obj(obj(sortie).data);
  const l = obj(d.livrables);
  const versionId = tx(obj(obj(d.projet).version).id, 64);
  const vus = new Set<string>();
  const livrables: Livrable[] = [];
  const ajouter = (x: Livrable) => { if (!vus.has(x.id) && livrables.length < 24) { vus.add(x.id); livrables.push(x); } };
  for (const p of Array.isArray(l.productions_signalees) ? (l.productions_signalees as unknown[]).map(obj) : []) {
    const commande = tx(p.commande, 60) ?? 'production';
    ajouter({ id: idSur(`studio:${commande}:${tx(p.le, 40) ?? ''}`), type: TYPE_LIVRABLE[commande] ?? 'document', titre: tx(p.libelle, 120) ?? commande, statut: 'pret', versionSource: versionId, info: (tx(p.compte_rendu, 150) ?? undefined) });
  }
  for (const f of Array.isArray(l.joints_au_chat) ? (l.joints_au_chat as unknown[]).map(obj) : []) {
    const commande = tx(f.commande, 60) ?? 'fichier';
    ajouter({ id: idSur(`fichier:${commande}:${tx(f.nom, 80) ?? ''}`), type: TYPE_LIVRABLE[commande] ?? 'document', titre: tx(f.nom, 120) ?? commande, statut: 'pret', versionSource: versionId, format: tx(f.format, 20) ?? undefined });
  }
  for (const g of Array.isArray(obj(obj(d.projet).graphe).livrables) ? (obj(obj(d.projet).graphe).livrables as unknown[]).map(obj) : []) {
    const id = tx(g.id, 80);
    if (id) ajouter({ id: idSur(`core:${id}`), type: 'document', titre: tx(g.type, 60) ?? id, statut: g.statut === 'obsolete' ? 'a_actualiser' : 'pret', versionSource: versionId });
  }
  return livrables.length ? { type: 'grille_livrables', titre: 'Livrables du projet', livrables } : null;
}

/** Variantes du Project Core (objets réels ; aucun chiffre tant que le projet n'en porte pas). */
export function variantesDepuisEtat(sortie: unknown): BlocGalerieVariantes | null {
  const d = obj(obj(sortie).data);
  const p = obj(d.projet);
  const versionId = tx(obj(p.version).id, 64);
  const vs = Array.isArray(obj(p.graphe).variantes) ? (obj(p.graphe).variantes as unknown[]).map(obj) : [];
  const variantes = vs.filter((v) => tx(v.id, 80)).slice(0, 6).map((v) => ({
    id: idSur(String(v.id)), nom: tx(v.nom, 80) ?? String(v.id), logements: null, marge: null, image: null, ...(versionId ? { versionProjet: idSur(versionId) } : {}),
  }));
  return variantes.length ? { type: 'galerie_variantes', titre: 'Variantes du projet', variantes, actionsVariante: ['developper_variante', 'comparer_variantes', 'afficher_bilan'] } : null;
}

const STATUTS_JOB: readonly StatutEtape[] = ['en_attente', 'en_cours', 'attente_utilisateur', 'termine', 'echec', 'annule'];

/** Tâches longues RÉELLES du projet (v_jobs, statut normalisé par la vue). */
export function tachesDepuisEtat(sortie: unknown): BlocProgressionTaches | null {
  const jobs = Array.isArray(obj(obj(obj(sortie).data).projet).jobs) ? (obj(obj(obj(sortie).data).projet).jobs as unknown[]).map(obj) : [];
  const etapes: EtapeTache[] = jobs.filter((j) => tx(j.id, 64) && STATUTS_JOB.includes(j.statut as StatutEtape)).slice(0, 12).map((j) => ({
    id: idSur(`job:${String(j.id)}`), libelle: [tx(j.type, 40), tx(j.sous_type, 40)].filter(Boolean).join(' — ') || 'tâche',
    statut: j.statut as StatutEtape, progression: nb(j.progression) !== null ? Math.max(0, Math.min(100, nb(j.progression)!)) : null,
    detail: tx(j.etape, 160) ?? tx(j.erreur, 160), jobId: idSur(String(j.id)),
  }));
  return etapes.length ? { type: 'progression_taches', titre: 'Tâches du projet', origine: 'v_jobs', etapes } : null;
}

/**
 * MARCHE-1 : étude de marché depuis la sortie de get_dvf_comparables (champ `data.etude`, relayé par summarizeDvfDedicated
 * depuis dvf-comparables-v1 ≥ 2.1.0). Null sans étude (ancienne fonction, repli SmartScore, erreur) : rien n'est inventé.
 */
export function etudeMarcheDepuisDvf(sortie: unknown): Bloc | null {
  const s = obj(sortie);
  if (s.status !== 'ok') return null;
  const etude = obj(obj(s.data).etude);
  const insee = tx(obj(obj(etude.perimetre).commune).insee, 10);
  const ref = `${idSur(tx(s.source, 60) ?? 'dvf')}:${insee ? idSur(insee) : 'commune'}`;
  // Les boutons d'export PDF / Word sont ceux du composant (générés dans le navigateur depuis CE bloc).
  const bloc = blocDepuisEtude(etude, { ref });
  // MARCHE-UI-1 : type comparé, périmètre utilisé et élargissements (selection_type de MARCHE-TYPE-1) portés par la carte.
  // Sans selection_type dans la sortie : le bloc d'avant, tel quel.
  return bloc ? avecSelectionType(bloc, obj(s.data).selection_type, ref) : bloc;
}

/**
 * URBA-1 : bloc « contraintes réglementaires » de la sortie de synthese_urbanisme (versions urba-1 et urba-2). Le bloc
 * est construit par le code dans plu-reglement-v1 (action « synthese ») ; il est REVALIDÉ ici par le contrat.
 */
export function contraintesDepuisSynthese(sortie: unknown): Bloc | null {
  const s = obj(sortie);
  const d = obj(s.data);
  if (s.status !== 'ok' || (d.version !== 'urba-1' && d.version !== 'urba-2')) return null;
  const v = validerBloc(d.bloc_affichage);
  return v.erreur === null && v.bloc.type === 'contraintes_reglementaires' ? v.bloc as Bloc : null;
}

/** INTEGRATION-7 : préfixe des livrables établis DANS LE NAVIGATEUR (dossier banque, brochure) : aucun fichier serveur. */
export const PREFIXE_DOCUMENT_NAVIGATEUR = 'document-navigateur:';

/**
 * INTEGRATION-7 (DOSSIER-BANQUE-1 § 7) : un bilan COMPLET du moteur unique (`calculer_bilan_financier`, statut ok, mode
 * programme, recettes / coût / résultat chiffrés) rend disponibles le dossier banque et la brochure, établis dans le
 * navigateur par les boutons existants sous la réponse (DocumentsProjet). Aucun débit : ces livrables ne sont PAS payants
 * (la grille de prix attend une décision d'Albé). Null sinon. Pure.
 */
export function documentsDepuisBilan(sortie: unknown): BlocGrilleLivrables | null {
  const s = obj(sortie);
  const d = obj(s.data);
  if (s.status !== 'ok' || d.kind !== 'chat_bilan_vente_v1' || d.mode !== 'programme') return null;
  if (nb(d.recettes_eur) === null || nb(d.cout_total_eur) === null || nb(d.resultat_eur) === null) return null;
  const info = 'Boutons sous la réponse · établi dans votre navigateur';
  return {
    type: 'grille_livrables', titre: 'Documents du projet',
    livrables: [
      { id: `${PREFIXE_DOCUMENT_NAVIGATEUR}dossier_banque`, type: 'dossier_banque', titre: 'Dossier banque', format: 'PDF / Word', statut: 'pret', versionSource: null, info },
      { id: `${PREFIXE_DOCUMENT_NAVIGATEUR}brochure`, type: 'brochure', titre: 'Brochure', format: 'PDF / Word', statut: 'pret', versionSource: null, info },
    ],
  };
}

/** Composants que la sortie d'un outil permet (validés par le contrat ; un composant refusé n'est jamais proposé). */
export function composantsDeSortie(nomOutil: string, sortie: unknown): Bloc[] {
  const brut: (Bloc | null)[] = nomOutil === 'projet_bilan' ? [syntheseDepuisBilan(sortie)]
    : nomOutil === 'calculer_bilan_financier' ? [documentsDepuisBilan(sortie)]
    : nomOutil === 'projet_etat' ? [variantesDepuisEtat(sortie), grilleDepuisEtat(sortie), tachesDepuisEtat(sortie)]
    : nomOutil === 'get_dvf_comparables' ? [etudeMarcheDepuisDvf(sortie)]
    : nomOutil === 'synthese_urbanisme' ? [contraintesDepuisSynthese(sortie)]
    : [];
  return brut.filter((b): b is Bloc => b !== null).filter((b) => validerBloc(b).erreur === null);
}

/* ───────────────────────── Marqueurs offerts au modèle, assemblage final ───────────────────────── */

export const RE_MARQUEUR = /<!--\s*bloc:(B\d{1,3})\s*-->/g;
export const marqueur = (cle: string) => `<!-- bloc:${cle} -->`;

/** Composants disponibles pendant la requête (clé B1, B2…). */
export class ComposantsDuTour {
  private readonly parCle = new Map<string, { bloc: Bloc; outil: string }>();
  ajouter(outil: string, blocs: readonly Bloc[]): { cle: string; type: string; resume: string }[] {
    return blocs.map((bloc) => {
      const cle = `B${this.parCle.size + 1}`;
      this.parCle.set(cle, { bloc, outil });
      return { cle, type: bloc.type, resume: resumeBloc(bloc) };
    });
  }
  obtenir(cle: string): Bloc | null { return this.parCle.get(cle)?.bloc ?? null; }
  get taille(): number { return this.parCle.size; }
}

function resumeBloc(b: Bloc): string {
  switch (b.type) {
    case 'synthese_financiere': return `${b.titre ?? 'Synthèse financière'} : CA, prix de revient, marge (montants du ${b.reference.moteur})`;
    case 'grille_livrables': return `${b.livrables.length} livrable(s) réel(s) : ${b.livrables.slice(0, 4).map((l) => l.titre).join(', ')}`;
    case 'galerie_variantes': return `${b.variantes.length} variante(s) du projet : ${b.variantes.map((v) => v.nom).join(', ')}`;
    case 'progression_taches': return `${b.etapes.length} tâche(s) suivie(s) (v_jobs)`;
    case 'etude_marche': return `Étude de marché DVF${b.zone ? ` — ${b.zone}` : ''} : neuf / ancien, typologies, carte, sources datées, export PDF et Word`;
    case 'contraintes_reglementaires': return `Contraintes réglementaires${b.zone ? ` (zone ${b.zone})` : ''} : ${b.regles.length} règle(s), ${b.risques.length} servitude(s) ou risque(s), statut ${b.statutGlobal}`;
    default: return b.type;
  }
}

/** Ligne ajoutée au résultat d'outil envoyé au MODÈLE (jamais au front) : marqueurs utilisables. */
export function offreAuModele(offres: readonly { cle: string; type: string; resume: string }[]): string {
  if (!offres.length) return '';
  return `[COMPOSANTS AFFICHABLES — construits par Mimmoza depuis ce résultat ; pour en afficher un, écris son marqueur seul sur une ligne, à l'endroit voulu ; ne recopie pas ses chiffres]\n`
    + offres.map((o) => `${marqueur(o.cle)} → ${o.type} : ${o.resume}`).join('\n');
}

/** Consigne ajoutée au prompt système quand l'interrupteur est posé. */
export const CONSIGNE_BLOCS = [
  'RÉPONSE EN COMPOSANTS (refonte du chat) : certains résultats d’outils proposent des COMPOSANTS AFFICHABLES (synthèse financière, livrables, variantes, tâches), chacun avec un marqueur « <!-- bloc:B1 --> ».',
  '- Choisis ceux qui servent la demande et écris leur marqueur, seul sur sa ligne, là où le composant doit apparaître ; écris le texte autour (court).',
  '- Tu ne crées aucun composant et tu ne recopies pas leurs chiffres dans le texte : le composant les affiche, avec leur source.',
  '- Sans composant proposé, réponds en texte comme d’habitude.',
  '- Dossier banque et brochure : ne rédige pas le document ; indique les boutons « Dossier banque » et « Brochure » (PDF ou Word) sous la réponse, qui l’établissent depuis les données de la conversation (aucun jeton débité).',
  '- Étude de marché : le composant porte les chiffres sourcés et datés, la carte et les boutons d’export PDF / Word. Pour un document d’étude de marché, affiche-le ; écris autour la lecture du marché, les données manquantes (prix du neuf absent : dis-le, ne l’estime jamais) et les avertissements (échantillon faible, périmètre élargi).',
].join('\n');

/**
 * Découpe la réponse du modèle en blocs : `texte` entre les marqueurs, composant à chaque marqueur CONNU (un marqueur
 * inconnu ou répété est retiré). Null si aucun composant n'est référencé (réponse texte inchangée). Validé. Pure.
 */
export function assemblerMessage(texteFinal: string, composants: ComposantsDuTour, entete: { projetId?: string | null; versionProjet?: string | null }): MessageBlocsValide | null {
  const blocs: Bloc[] = [];
  const utilises = new Set<string>();
  let dernier = 0;
  const pousserTexte = (t: string) => { const m = t.replace(/\n{3,}/g, '\n\n').trim(); if (m) blocs.push({ type: 'texte', markdown: m.slice(0, 20_000) }); };
  for (const m of texteFinal.matchAll(RE_MARQUEUR)) {
    pousserTexte(texteFinal.slice(dernier, m.index));
    dernier = (m.index ?? 0) + m[0].length;
    const b = composants.obtenir(m[1]);
    if (b && !utilises.has(m[1])) { utilises.add(m[1]); blocs.push(b); }
  }
  pousserTexte(texteFinal.slice(dernier));
  if (!utilises.size) return null;
  const message: MessageBlocs = {
    version: 1,
    ...(entete.projetId ? { projetId: idSur(entete.projetId) } : {}),
    ...(entete.versionProjet ? { versionProjet: idSur(entete.versionProjet) } : {}),
    blocs: blocs.slice(0, 40),
  };
  const v = validerMessageBlocs(message);
  return v.ok ? v.message : null;
}

/**
 * Un bloc ```mimmoza-blocs``` / ```mimmoza-action``` écrit par le MODÈLE lui-même n'est jamais un composant : il est
 * neutralisé (étiquette changée) avant l'assemblage, pour qu'aucun chiffre du modèle ne passe pour un composant. Pure.
 */
export function neutraliserBlocsDuModele(texte: string): string {
  return texte.replace(/```mimmoza-(blocs|action)/g, '```texte-neutralise-$1');
}

/** Suffixe persisté avec le message et diffusé en dernier jeton : le bloc ```mimmoza-blocs``` du contrat. */
export function suffixeBlocs(m: MessageBlocsValide): string {
  return `\n\n${encoderBlocsDansTexte(m as unknown as MessageBlocs)}`;
}

/** Références des livrables (id, type, version source) persistées dans le contenu du message. */
export function referencesLivrables(m: MessageBlocsValide): { version: 1; projetId: string | null; versionProjet: string | null; livrables: { id: string; type: string; versionSource: string | null }[] } {
  const livrables = m.blocs.flatMap((b) => (b.type === 'grille_livrables' ? b.livrables.map((l) => ({ id: l.id, type: l.type, versionSource: l.versionSource })) : []));
  return { version: 1, projetId: m.projetId ?? null, versionProjet: m.versionProjet ?? null, livrables };
}

/** Historique relu par le modèle : le bloc ```mimmoza-blocs``` est remplacé par une ligne lisible (pas de JSON). Pure. */
export function texteHistorique(texte: string): string {
  if (!texte.includes('```mimmoza-blocs')) return texte;
  const s = separerBlocsDuTexte(texte);
  const types = s.bruts.flatMap((b) => (Array.isArray(obj(b).blocs) ? (obj(b).blocs as unknown[]).map((x) => String(obj(x).type)) : [])).filter((t) => t !== 'texte');
  const visible = s.visible.replace(RE_MARQUEUR, '').replace(/\n{3,}/g, '\n\n').trim();
  return types.length ? `${visible}\n\n[composants affichés : ${[...new Set(types)].join(', ')}]` : visible;
}

/* ───────────────────────── Progression du tour (vrais appels d'outils) ───────────────────────── */

const LIBELLES_OUTIL: Record<string, string> = {
  projet_etat: 'Lecture de l’état du projet', projet_bilan: 'Calcul du bilan (moteur financier)', projet_choisir: 'Rattachement du projet',
  studio_catalogue: 'Recherche dans le catalogue du Studio', studio_commande: 'Commande envoyée au Studio', studio_attendre: 'Attente du compte rendu du Studio',
  get_parcel_summary: 'Analyse du terrain', get_etude_parcelle: 'Analyse du terrain', get_parcel_plu: 'Vérification des contraintes (PLU)',
  get_dvf_comparables: 'Étude du marché', get_bilan_promoteur: 'Lecture du bilan', calculer_bilan_financier: 'Calcul du bilan',
  calculer_bilan_marchand: 'Calcul du bilan marchand',
  studio_etat_chaine: 'Lecture de la chaîne des rendus',
  synthese_urbanisme: 'Synthèse d’urbanisme (règlement, servitudes, risques)',
};

export interface EtatAppel { id: string; nom: string; statut: 'en_cours' | 'termine' | 'echec'; etape?: string | null }

/** Bloc de progression : une étape par appel d'outil RÉELLEMENT lancé dans ce tour, avec son vrai statut. Pure. */
export function progressionDuTour(appels: readonly EtatAppel[]): MessageBlocs {
  const etapes: EtapeTache[] = appels.slice(-12).map((a) => ({
    id: idSur(`appel:${a.id}`), libelle: LIBELLES_OUTIL[a.nom] ?? a.nom.replace(/_/g, ' '), statut: a.statut,
    ...(a.etape ? { detail: a.etape.slice(0, 160) } : {}),
  }));
  return { version: 1, blocs: [{ type: 'progression_taches', titre: 'En cours', origine: 'gestionnaire_taches', etapes }] };
}

/* ───────────────────────── Actions des composants ───────────────────────── */

const CONSIGNES_ACTION: Partial<Record<ActionUtilisateur['action'], string>> = {
  developper_variante: 'Développe CETTE variante : rattache le projet si besoin (projet_choisir), retiens-la dans le Studio (studio_catalogue puis studio_commande « choisir-variante » avec cet identifiant ou son nom), puis annonce le plan des livrables (plans, BIM, bilan par projet_bilan, visuels) et lance ceux qui sont disponibles.',
  comparer_variantes: 'Compare les variantes du projet à partir des outils (projet_etat, projet_bilan) ; aucun chiffre de tête.',
  afficher_bilan: 'Affiche le bilan avec projet_bilan (objet visé) ; aucun chiffre de tête.',
  ouvrir_livrable: 'Retrouve ce livrable avec projet_etat (livrables) et présente-le.',
  actualiser_livrable: 'Relance la production de ce livrable par la commande du catalogue qui le produit, après accord si l’outil l’exige.',
  annuler_tache: 'Aucun outil ne permet d’annuler une tâche depuis le chat : dis-le honnêtement et indique où l’annuler.',
  reprendre_tache: 'Lis l’état de la tâche (projet_etat, rubrique projet.jobs) et dis ce qui peut être repris.',
};

/** Consigne système pour une action reçue d'un composant (projet vérifié par le serveur). Pure. */
export function consigneAction(a: ActionUtilisateur, projet: { nom: string | null; verifie: boolean }): string {
  // CONFIG-1 : la validation d'une mission à la carte ne dépend d'aucun projet ; la consigne vient de agent/mission-carte.ts.
  // INTEGRATION-7 : un livrable établi dans le navigateur (dossier banque, brochure) n'a ni fichier ni projet à relire.
  if (a.action === 'ouvrir_livrable' && a.objet.id.startsWith(PREFIXE_DOCUMENT_NAVIGATEUR)) return 'ACTION D’UN COMPOSANT : ouverture d’un dossier banque ou d’une brochure. Ces documents sont établis dans le navigateur de l’utilisateur : n’appelle aucun outil ; indique en une phrase les boutons « Dossier banque » et « Brochure » (PDF ou Word) sous la réponse (aucun jeton débité).';
  // BANQUE-DECLENCHEMENT-1 : réponse saisie sur la carte d'une mission en attente ; la consigne vient de mission-carte-saisie.ts.
  if (a.action === 'repondre_mission') return 'ACTION D’UN COMPOSANT : réponse de l’utilisateur à une mission à la carte en attente (saisie sur la carte). Si l’outil mission_carte est disponible, appelle-le avec operation « valider » ; le serveur lit la réponse. N’invente aucune valeur.';
  // MISSION-UX-1 (D-MF-2) : « Ajouter ce module » ; la consigne détaillée vient de agent/commande-module.ts (interrupteurs).
  if (a.action === 'commander_module') return 'ACTION D’UN COMPOSANT : ajout d’un module à une mission à la carte (bouton « Ajouter ce module »). Si l’outil mission_carte est disponible, appelle-le avec operation « proposer » ; le serveur coche le module. Sinon, dis en une phrase que l’ajout n’est pas ouvert ici (rien n’est débité). N’annonce aucun prix de tête.';
  if (a.action === 'valider_mission') return 'ACTION D’UN COMPOSANT : validation explicite du configurateur de mission. Si l’outil mission_carte est disponible, appelle-le avec operation « valider » ; sinon, dis en une phrase que la mission à la carte n’est pas encore ouverte (rien n’est débité).';
  const quoi = LIBELLES_ACTION[a.action];
  return [
    `ACTION D’UN COMPOSANT (clic de l’utilisateur, pas une phrase à interpréter) : « ${quoi} » sur ${a.objet.type} « ${a.objet.id} »,`
      + ` projet ${projet.nom ? `« ${projet.nom} » ` : ''}(${a.projetId})${a.versionProjet ? `, version ${a.versionProjet}` : ''}.`,
    projet.verifie
      ? 'Le projet appartient à l’utilisateur et la conversation y est rattachée. Ne demande AUCUN identifiant ni de préciser le document : tu les as.'
      : 'Projet introuvable pour cet utilisateur : n’agis pas, dis-le en une phrase et propose de choisir le projet.',
    CONSIGNES_ACTION[a.action] ?? 'Exécute cette action avec les outils disponibles, sans demander d’identifiant.',
  ].join('\n');
}
