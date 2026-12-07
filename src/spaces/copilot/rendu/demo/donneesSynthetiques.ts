// src/spaces/copilot/rendu/demo/donneesSynthetiques.ts
// =============================================================================
// DONNÉES SYNTHÉTIQUES — page de démonstration (développement) et tests SEULEMENT.
// Jamais importées par le chat : `rendu.test.ts` vérifie qu'aucun fichier hors `demo/` et hors tests ne les importe.
// Chiffres fictifs, tous étiquetés « synthétique » ; images = dessins vectoriels générés (aucune photo réelle).
// =============================================================================
import type { MessageBlocs } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';

export const ETIQUETTE_SYNTHETIQUE = 'Données synthétiques — démonstration';
const P = 'synthetique-projet-0001';
const V = 'synthetique-version-0003';
const ref = (k: string) => `synthetique:${k}`;
const eur = (valeur: number, k: string) => ({ valeur, unite: 'EUR' as const, source: 'calcule' as const, ref: ref(k) });
const pct = (valeur: number, k: string) => ({ valeur, unite: 'PCT' as const, source: 'calcule' as const, ref: ref(k) });
const m2 = (valeur: number, k: string) => ({ valeur, unite: 'EUR_M2' as const, source: 'calcule' as const, ref: ref(k) });
const img = (chemin: string) => ({ seau: 'studio-rendus' as const, chemin: `synthetique/${chemin}`, largeur: 1600, hauteur: 1200 });

/** Un message par composant, dans l'ordre de la page de démonstration. */
export const MESSAGES_SYNTHETIQUES: readonly { readonly titre: string; readonly message: MessageBlocs }[] = [
  { titre: 'Variantes', message: { version: 1, projetId: P, versionProjet: V, blocs: [
    { type: 'texte', markdown: 'J’ai étudié le terrain (**synthétique**) et préparé trois variantes.' },
    { type: 'galerie_variantes', actionsVariante: ['developper_variante', 'comparer_variantes', 'afficher_bilan', 'visualiser_3d'], variantes: [
      { id: 'synth-var-a', nom: 'Variante A', logements: 24, marge: pct(14.2, 'var-a.marge'), image: { id: 'synth-img-a', media: img('variante-a.svg'), nature: 'rendu_fidele', legende: 'Variante A — volumétrie (synthétique)', origine: { type: 'studio_job', id: 'synth-job-a' } } },
      { id: 'synth-var-b', nom: 'Variante B', logements: 32, marge: pct(19.6, 'var-b.marge'), indicateur: { libelle: 'SDP', chiffre: { valeur: 2150, unite: 'M2', source: 'calcule', ref: ref('var-b.sdp') } }, image: { id: 'synth-img-b', media: img('variante-b.svg'), nature: 'rendu_fidele', legende: 'Variante B — volumétrie (synthétique)', origine: { type: 'studio_job', id: 'synth-job-b' } } },
      { id: 'synth-var-c', nom: 'Variante C', logements: 28, marge: pct(17.3, 'var-c.marge'), image: null },
    ] },
    { type: 'texte', markdown: 'La variante B présente la meilleure marge prévisionnelle (valeurs synthétiques).' },
    { type: 'action', actions: [{ action: 'comparer_variantes', objet: { type: 'projet', id: P }, libelle: 'Comparer les trois variantes' }] },
  ] } },
  { titre: 'Livrables', message: { version: 1, projetId: P, versionProjet: V, blocs: [
    { type: 'grille_livrables', livrables: [
      { id: 'synth-liv-marche', type: 'etude_marche', titre: 'Étude de marché', statut: 'pret', versionSource: V },
      { id: 'synth-liv-faisa', type: 'faisabilite', titre: 'Étude de faisabilité', statut: 'pret', versionSource: V },
      { id: 'synth-liv-bilan', type: 'bilan', titre: 'Bilan promoteur', statut: 'a_actualiser', versionSource: 'synthetique-version-0002', info: 'Issu d’une version précédente' },
      { id: 'synth-liv-plans', type: 'plans', titre: 'Plans architecturaux', format: 'PDF, DXF', statut: 'pret', versionSource: V },
      { id: 'synth-liv-bim', type: 'bim', titre: 'Maquette BIM', format: 'IFC', statut: 'pret', versionSource: V },
      { id: 'synth-liv-persp', type: 'perspectives', titre: 'Perspectives 3D', statut: 'pret', versionSource: V, info: '4 vues', apercu: img('rue.svg') },
      { id: 'synth-liv-film', type: 'film', titre: 'Film commercial', statut: 'en_cours', versionSource: V, progression: 42 },
      { id: 'synth-liv-visite', type: 'visite', titre: 'Visite virtuelle', statut: 'indisponible', versionSource: null, info: 'Aucune visite produite' },
    ] },
  ] } },
  { titre: 'Bilan', message: { version: 1, projetId: P, versionProjet: V, blocs: [
    { type: 'synthese_financiere', titre: 'Bilan promoteur — Variante B (synthétique)', base: 'HT',
      ca: eur(12_480_000, 'ca'), prixRevient: eur(10_034_000, 'pr'), marge: eur(2_446_000, 'marge'), tauxMarge: pct(19.6, 'taux'),
      repartitionCouts: [
        { cle: 'construction', libelle: 'Construction', montant: eur(6_120_000, 'construction') },
        { cle: 'foncier', libelle: 'Foncier', montant: eur(2_180_000, 'foncier') },
        { cle: 'honoraires', libelle: 'Honoraires', montant: eur(980_000, 'honoraires') },
        { cle: 'autres', libelle: 'Autres', montant: eur(754_000, 'autres') },
      ],
      reference: { moteur: 'bilan-unique', ref: ref('bilan-unique'), version: 1 }, statut: 'complet', livrableId: 'synth-liv-bilan' },
  ] } },
  { titre: 'Étude de marché', message: { version: 1, projetId: P, blocs: [
    { type: 'etude_marche', zone: 'Commune synthétique', synthese: 'Marché synthétique : prix stables, volume moyen.',
      prixM2: { statistique: 'median', chiffre: m2(5120, 'median') }, transactions: 48,
      fourchette: { nature: 'q1_q3', bas: m2(4380, 'q1'), haut: m2(5900, 'q3') },
      evolution: { chiffre: pct(2.4, 'evol'), periode: '12 derniers mois' },
      serie: [{ periode: '2025-T4', valeur: 4980 }, { periode: '2026-T1', valeur: 5030 }, { periode: '2026-T2', valeur: 5090 }, { periode: '2026-T3', valeur: 5120 }],
      comparables: [
        { date: '2026-05-12', prixM2: 5240, surfaceM2: 64, typeLocal: 'Appartement', distanceM: 180, commune: 'Commune synthétique', adresse: null },
        { date: '2026-03-02', prixM2: 4890, surfaceM2: 78, typeLocal: 'Appartement', distanceM: 420, commune: 'Commune synthétique', adresse: null },
      ],
      sources: [{ nom: 'DVF (jeu synthétique)', date: '2026-06-30' }], confiance: 'elevee' },
  ] } },
  { titre: 'Perspectives', message: { version: 1, projetId: P, versionProjet: V, blocs: [
    { type: 'texte', markdown: 'Voici les perspectives (dessins synthétiques).' },
    { type: 'galerie_images', images: [
      { id: 'synth-g1', media: img('rue.svg'), nature: 'rendu_fidele', legende: 'Perspective depuis la rue', origine: { type: 'studio_job', id: 'synth-job-1' } },
      { id: 'synth-g2', media: img('jardin.svg'), nature: 'rendu_fidele', legende: 'Jardin intérieur', origine: { type: 'studio_job', id: 'synth-job-1' } },
      { id: 'synth-g3', media: img('temoin.svg'), nature: 'inspiration_ia', legende: 'Appartement témoin', origine: { type: 'studio_job', id: 'synth-job-2' } },
      { id: 'synth-g4', media: img('terrasse.svg'), nature: 'rendu_fidele', legende: 'Terrasse du dernier étage', origine: { type: 'studio_job', id: 'synth-job-1' } },
    ] },
  ] } },
  { titre: 'Dossier banque', message: { version: 1, projetId: P, versionProjet: V, blocs: [
    { type: 'texte', markdown: 'Le dossier bancaire (synthétique) comprend les pièces suivantes.' },
    { type: 'liste_documents', documents: [
      { id: 'synth-d1', titre: 'Synthèse', format: 'PDF', statut: 'pret', media: { seau: 'bim-livrables', chemin: 'synthetique/synthese.pdf' }, tailleOctets: 812_000 },
      { id: 'synth-d2', titre: 'Étude de marché', format: 'PDF', statut: 'pret' },
      { id: 'synth-d3', titre: 'Bilan détaillé', format: 'XLSX', statut: 'a_actualiser' },
      { id: 'synth-d4', titre: 'Plan de trésorerie', format: 'XLSX', statut: 'en_cours' },
      { id: 'synth-d5', titre: 'Présentation architecturale', format: 'PDF', statut: 'pret' },
      { id: 'synth-d6', titre: 'Dossier de financement', format: 'PDF', statut: 'indisponible' },
    ] },
  ] } },
  { titre: 'Tâches', message: { version: 1, projetId: P, blocs: [
    { type: 'progression_taches', origine: 'gestionnaire_taches', titre: 'Développement de la variante B (synthétique)', etapes: [
      { id: 's1', libelle: 'Analyse du terrain', statut: 'termine' },
      { id: 's2', libelle: 'Étude du marché', statut: 'termine' },
      { id: 's3', libelle: 'Vérification des contraintes', statut: 'termine', detail: 'Zone et règles lues (synthétique).' },
      { id: 's4', libelle: 'Calcul des bilans', statut: 'en_cours', progression: 60 },
      { id: 's5', libelle: 'Production des perspectives', statut: 'en_attente' },
      { id: 's6', libelle: 'Production du film', statut: 'echec', detail: 'Machine de rendu indisponible (synthétique).' },
    ] },
  ] } },
  { titre: 'Plan, BIM, film, visite', message: { version: 1, projetId: P, versionProjet: V, blocs: [
    { type: 'apercu_plan', livrableId: 'synth-liv-plans', titre: 'Plan du rez-de-chaussée', media: { seau: 'bim-livrables', chemin: 'synthetique/plan-rdc.svg' }, versionSource: V,
      niveaux: [{ id: 'rdc', libelle: 'RDC', media: { seau: 'bim-livrables', chemin: 'synthetique/plan-rdc.svg' } }, { id: 'r1', libelle: 'R+1', media: { seau: 'bim-livrables', chemin: 'synthetique/plan-r1.svg' } }] },
    { type: 'apercu_bim', livrableId: 'synth-liv-bim', titre: 'Maquette BIM', ifc: { seau: 'bim-livrables', chemin: 'synthetique/maquette.ifc' }, apercu: img('bim.svg'), versionSource: V },
    { type: 'video', livrableId: 'synth-liv-film', titre: 'Film commercial', statut: 'en_cours', media: null, progression: 42, origine: { type: 'studio_job', id: 'synth-job-film' } },
    { type: 'visite_virtuelle', livrableId: 'synth-liv-visite', titre: 'Visite virtuelle', statut: 'pret', visiteId: 'synthetique-visite', apercu: img('jardin.svg'), origine: { type: 'studio_job', id: 'synth-job-visite' } },
  ] } },
  // CONFIG-1 : configurateur de mission (adresse FICTIVE) ; prix et total calculés par le composant depuis le catalogue.
  { titre: 'Configurateur de mission', message: { version: 1, projetId: P, blocs: [
    { type: 'texte', markdown: 'Voici le dossier que je peux préparer (adresse **fictive**). Cochez les modules voulus.' },
    { type: 'configurateur_mission', missionId: 'synth-mission-0001', titre: 'Votre dossier pour 12 rue de l’Exemple (fictive)', adresse: '12 rue de l’Exemple, 00000 Villefictive',
      selection: ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'], impossibles: [], versionGrille: '2026-12-b', empreinteCatalogue: '99a1fa79', soldeJetons: 2000, fictif: true, statut: 'proposition' },
  ] } },
  // URBA-1 : contraintes réglementaires (données FICTIVES ; aucune règle réelle).
  { titre: 'Contraintes réglementaires', message: { version: 1, projetId: P, blocs: [
    { type: 'contraintes_reglementaires', titre: 'Urbanisme — parcelle fictive', zone: 'UX1', document: 'PLU de Villefictive (FICTIF), approuvé le 01/01/2020',
      statutGlobal: 'a_verifier_professionnel', messageStatut: 'Synthèse indicative avec 2 point(s) non résolu(s) : à vérifier par un professionnel.',
      regles: [{ libelle: 'Hauteur maximale', valeur: '9 m (égout)', statut: 'lue', source: 'PLU (FICTIF)', reference: 'Article UX1 10, p. 12' },
        { libelle: 'Recul sur voie', valeur: '5 m / 10 m', statut: 'ambigue', source: 'PLU (FICTIF)', reference: 'Article UX1 6, p. 11' }],
      risques: [{ libelle: 'PPRI', valeur: 'Parcelle dans le périmètre (FICTIF)', statut: 'constate', source: 'Géorisques — BD GASPAR', date: '01/01/2020' }],
      enveloppe: { empriseMax: { valeur: 300, unite: 'M2', source: 'calcule', ref: 'urba-1:synthetique#emprise' }, hauteurMaxM: 9, niveaux: 3, surfacePlancherBrute: { valeur: 900, unite: 'M2', source: 'calcule', ref: 'urba-1:synthetique#sdp' }, limitantes: ['Emprise limitée par les reculs (FICTIF).'] },
      nonResolues: ['Recul sur voie : plusieurs valeurs selon la voie.', 'Document graphique cité par le règlement.'], lienCarte: 'https://www.geoportail-urbanisme.gouv.fr/map/#tile=1&lon=2.000000&lat=46.000000&zoom=18', dateConsultation: '02/12/2026' },
  ] } },
  { titre: 'Repli (bloc refusé)', message: { version: 1, projetId: P, blocs: [
    // Volontairement invalide : marge sans référence → fallback lisible.
    { type: 'galerie_variantes', resume: 'Deux variantes comparées (synthétique).', variantes: [
      { id: 'x1', nom: 'Variante X', logements: 10, marge: { valeur: 12, unite: 'PCT', source: 'calcule' } as unknown as ReturnType<typeof pct>, image: null },
    ] },
  ] } },
];

/** Dessin vectoriel synthétique (aucune photo) pour un chemin `synthetique/<nom>.svg`. */
export function svgSynthetique(nom: string): string {
  const teinte = [...nom].reduce((s, c) => s + c.charCodeAt(0), 0) % 360;
  const plan = nom.startsWith('plan');
  const corps = plan
    ? `<rect x="60" y="60" width="680" height="480" fill="none" stroke="#202428" stroke-width="6"/><line x1="60" y1="300" x2="740" y2="300" stroke="#202428" stroke-width="3"/><line x1="400" y1="60" x2="400" y2="540" stroke="#202428" stroke-width="3"/><text x="400" y="580" font-size="22" text-anchor="middle" fill="#777C82">Plan synthétique — ${nom}</text>`
    : `<rect width="800" height="600" fill="hsl(${teinte} 35% 88%)"/><rect y="430" width="800" height="170" fill="hsl(${teinte} 20% 75%)"/><rect x="200" y="170" width="400" height="260" fill="hsl(${teinte} 25% 96%)" stroke="#202428" stroke-width="3"/>${Array.from({ length: 12 }, (_, i) => `<rect x="${225 + (i % 4) * 95}" y="${195 + Math.floor(i / 4) * 78}" width="55" height="50" fill="hsl(${teinte} 30% 70%)"/>`).join('')}<text x="400" y="560" font-size="24" text-anchor="middle" fill="#202428">Image synthétique — ${nom}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">${plan ? '<rect width="800" height="600" fill="#fff"/>' : ''}${corps}</svg>`;
}
