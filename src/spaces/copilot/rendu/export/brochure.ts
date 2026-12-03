// src/spaces/copilot/rendu/export/brochure.ts
// =============================================================================
// DOSSIER-BANQUE-1 — Brochure commerciale simple (acquéreurs), assemblée depuis les données DÉJÀ produites par Mimmoza
// (donneesProjet.ts). Module PUR : entrée = DonneesProjet, sortie = DocumentExport.
// Règles : aucun chiffre technique interne (marge, coûts) ; prix indicatifs SEULEMENT s'ils viennent de l'utilisateur ;
// visuels = fichiers réels du projet (rendu fidèle ou image d'inspiration, toujours dit), sinon un EMPLACEMENT prévu,
// jamais une image inventée ; une donnée absente s'écrit « non renseignée » ; mentions légales d'usage.
// =============================================================================
import type { DonneesProjet } from './donneesProjet.ts';
import { hyp, valeurHyp } from './dossierBanque.ts';
import { dateFr, m2, NON_RENSEIGNE, nomFichierSur, sansConforme, type DocumentExport, type ElementDocument, type SectionDocument } from './documentExport.ts';

export const MENTIONS_BROCHURE: readonly string[] = [
  'Document non contractuel, à caractère informatif. Le programme, les surfaces, les typologies et les prix sont susceptibles d’évoluer jusqu’à la signature du contrat de réservation.',
  'Les surfaces habitables sont indicatives ; la surface de chaque logement sera précisée au contrat de réservation puis à l’acte de vente.',
  'Les prix indiqués, le cas échéant, sont des prix moyens indicatifs au m² habitable, hors frais de notaire, sous réserve de disponibilité.',
  'Les visuels marqués « image d’inspiration » sont des illustrations non contractuelles ; seuls les rendus marqués « rendu du projet » représentent le projet étudié, à titre indicatif.',
  'Un état des risques et pollutions sera remis à l’acquéreur en application de l’article L. 125-5 du Code de l’environnement.',
  'Vente en l’état futur d’achèvement soumise aux articles L. 261-1 et suivants du Code de la construction et de l’habitation, sous réserve de l’obtention des autorisations d’urbanisme purgées de tout recours.',
];

export function brochureDepuisProjet(d: DonneesProjet, editeLe: string): DocumentExport {
  const sections: SectionDocument[] = [];
  const manques: string[] = [];
  const b = d.bilan;
  const prog = b?.programme ?? null;
  const commune = d.parcelle?.commune ?? null;
  const titreProjet = d.titre ?? (commune ? `Résidence à ${commune}` : 'Programme résidentiel');

  // ── Le programme ──
  const hNb = hyp(b, 'nombreLogements');
  const pres: ElementDocument[] = [];
  if (prog) {
    const nb = hNb ? `de ${prog.logements} logements` : `d’environ ${prog.logements} logements (programmation en cours, à confirmer)`;
    pres.push({ type: 'paragraphe', texte: `Programme résidentiel neuf ${nb}${commune ? ` à ${commune}` : ''}, pour une surface habitable totale indicative de ${m2(prog.shab_m2, 1)}.` });
    if (prog.logements_lls) pres.push({ type: 'paragraphe', texte: `Le programme comprend ${prog.logements_libres} logement(s) en accession et ${prog.logements_lls} logement(s) social(aux).` });
  } else {
    pres.push({ type: 'paragraphe', texte: `Programme résidentiel${commune ? ` à ${commune}` : ''} : nombre de logements et surfaces non renseignés.` });
    manques.push('Programme (nombre de logements, surfaces) : non renseigné');
  }
  sections.push({ titre: 'Le programme', elements: pres });

  // ── Localisation ──
  const loc: string[][] = [
    ['Commune', commune ? `${commune}${d.parcelle?.insee ? ` (${d.parcelle.insee.slice(0, 2)})` : ''}` : NON_RENSEIGNE],
    ['Adresse', NON_RENSEIGNE],
    ['Terrain', d.parcelle?.surfaceM2 ? `${m2(d.parcelle.surfaceM2)} (surface cadastrale)` : NON_RENSEIGNE],
  ];
  if (!commune) manques.push('Commune du programme : non renseignée');
  manques.push('Adresse commerciale du programme : non renseignée');
  sections.push({ titre: 'Localisation', elements: [
    { type: 'tableau', tete: ['Élément', 'Information'], lignes: loc },
    { type: 'paragraphe', ton: 'discret', texte: 'Commerces, transports et services à proximité : non renseignés.' },
  ] });
  manques.push('Description du quartier (transports, commerces, écoles) : non renseignée');

  // ── Typologies et prix ──
  const tp: ElementDocument[] = [];
  tp.push({ type: 'tableau', tete: ['Typologie', 'Surface habitable', 'Prix indicatif'], lignes: [['Répartition T1 à T5', NON_RENSEIGNE, NON_RENSEIGNE]] });
  manques.push('Typologies (T1 à T5) et plans des logements : non renseignés');
  const hPrix = hyp(b, 'prixVenteEurM2'), hBase = hyp(b, 'basePrixVente');
  if (hPrix && hPrix.provenance === 'utilisateur') {
    const base = hBase && hBase.provenance === 'utilisateur' ? `${hBase.valeur}` : 'TTC, base à confirmer';
    tp.push({ type: 'paragraphe', texte: `Prix moyen indicatif : ${valeurHyp({ valeur: hPrix.valeur, unite: '' }).trim()} € par m² habitable (${base}), hors frais de notaire et stationnement.` });
  } else {
    tp.push({ type: 'paragraphe', texte: 'Prix : non renseignés (aucun prix de vente communiqué par le porteur de projet).' });
    manques.push('Prix de vente indicatifs : non renseignés');
  }
  sections.push({ titre: 'Typologies et prix', elements: tp });

  // ── Visuels ──
  const vis: ElementDocument[] = [];
  const LIB_NATURE = { rendu_fidele: 'rendu du projet', inspiration_ia: 'image d’inspiration — non contractuelle' } as const;
  if (d.visuels.length) {
    for (const i of d.visuels.slice(0, 6)) vis.push({ type: 'visuel', id: i.id, legende: `${sansConforme(i.legende)} (${LIB_NATURE[i.nature]})`, media: i.media });
  } else {
    vis.push({ type: 'visuel', id: 'emplacement-perspective', legende: 'Emplacement prévu pour la perspective du projet (aucun visuel produit à ce jour)', media: null });
    manques.push('Visuels du projet (perspectives, plans) : non produits — emplacement prévu');
  }
  sections.push({ titre: 'Visuels', elements: vis });

  // ── Contact ──
  sections.push({ titre: 'Contact', elements: [{ type: 'paragraphe', texte: 'Coordonnées du commercialisateur : non renseignées.' }] });
  manques.push('Coordonnées du commercialisateur : non renseignées');

  sections.push({ titre: 'Mentions légales', elements: [{ type: 'puces', items: MENTIONS_BROCHURE, discret: true }] });

  return {
    sujet: 'Brochure commerciale',
    titre: titreProjet,
    sousTitre: `${commune ? `Programme neuf à ${commune}` : 'Programme neuf'} · Brochure de présentation du ${dateFr(editeLe)}`,
    bandeau: ['Document non contractuel.'],
    sections,
    manques,
    mention: 'Brochure préparée avec Mimmoza à partir des données du projet. Les informations « non renseignées » sont à compléter avant toute diffusion.',
    nomFichier: `brochure-${nomFichierSur(titreProjet)}-${editeLe.slice(0, 10)}`,
  };
}
