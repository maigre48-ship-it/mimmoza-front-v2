// supabase/functions/copilot-chat/agent/mission-carte-documents.ts
// =============================================================================
// MISSION-CARTE-3 — Exécutants des modules DOCUMENTS de la mission à la carte :
//   M17 Dossier banque (dossier de financement) et M18 Brochure commerciale.
// -----------------------------------------------------------------------------
// Ces modules ne calculent RIEN de nouveau et n'appellent ni le modèle ni un outil : ils assemblent les résultats DÉJÀ
// livrés par la mission (parcelle M01, urbanisme M03, risques M04, marché M05, programme M06, bilan M13), montrent dans
// la conversation le contenu du document (rubriques, chiffres repris avec leur module d'origine, pièces à compléter),
// et transmettent au site les données de la parcelle et du programme (`projet_mission`) : les boutons « Dossier banque »
// et « Brochure » (PDF / Word, générés dans le navigateur, DOSSIER-BANQUE-1 / BROCHURE-2 / COUVERTURE-1) produisent
// alors le fichier depuis la même conversation.
// Règle commune (comme les autres modules) : si une donnée exigée manque, PanneModule AVANT de montrer quoi que ce soit
// (le module est alors remboursé).
// Tant que la grille active déclare M17 / M18 « bientôt » (grille 2026-12-a), ces exécutants ne sont JAMAIS appelés :
// le devis écarte les modules fermés et la base refuse tout devis qui les contient (MODULE_INDISPONIBLE).
// =============================================================================

import { MENTION_PROFESSIONNEL, fnv1a, jsonCanonique, moduleMission, type CodeModule } from '../../_shared/billing/catalogue.ts';
/** Décision n° 52 : colonne « Module et source » du dossier de financement — libellé du module, sans son code. */
const nomModule = (code: CodeModule) => moduleMission(code)?.libelle ?? code;
import type { Bloc, BlocSyntheseFinanciere } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type Executeur, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { entreesDepuisProgramme, enEuros, type ProgrammeCalcule } from '../../_shared/finance/bilan/programme.ts';
import { couvertureDeclaree } from '../../_shared/mission-carte/couverture.ts';

/**
 * FACTURE-SOURCE-1 — rubrique « Risques » du dossier : la fiche de M04 est dite INCOMPLÈTE quand M04 a déclaré une
 * couverture partielle (interrupteur COPILOT_REMBOURSEMENT_COUVERTURE ; éteint : jamais déclarée, texte d'avant). Pure.
 */
export function contenuRisquesDossier(m04: ResultatModule | undefined): string {
  const c = couvertureDeclaree(m04?.donnees);
  if (!c || c.mesures >= c.attendus) return 'fiche Géorisques au point cadastral';
  return `fiche Géorisques au point cadastral — **RISQUES INCOMPLETS** : ${c.mesures} critère${c.mesures > 1 ? 's' : ''} mesuré${c.mesures > 1 ? 's' : ''} sur ${c.attendus}` +
    `${c.sources_en_panne.length ? ` (source ${c.sources_en_panne.join(', ')} injoignable)` : ''}, à compléter avant tout envoi à une banque`;
}

/** Modules documents branchés ici (après les modules de calcul). */
export const MODULES_DOCUMENTS: readonly CodeModule[] = ['M17', 'M18'];

/**
 * Pièces qu'un comité de crédit attend et que Mimmoza ne produit pas : MÊME liste que le dossier du site
 * (`PIECES_BANCAIRES_NON_PRODUITES`, src/spaces/copilot/rendu/export/dossierBanque.ts ; égalité vérifiée par un test du site).
 */
export const PIECES_BANCAIRES_A_FOURNIR: readonly string[] = [
  'Maîtrise foncière (promesse ou compromis de vente, date, conditions suspensives) : non renseignée',
  'Autorisation d’urbanisme (permis de construire : dépôt, obtention, affichage, date indicative de fin des délais de recours et de retrait — attestation de non-recours à joindre) : non renseignée',
  'Taux de pré-commercialisation (réservations signées) : non renseigné',
  'Garantie financière d’achèvement (garant, conditions) : non renseignée',
  'Références et comptes de la société de promotion : non renseignés',
  'Date de démarrage de l’opération (calendrier daté) : non renseignée',
];

/** Données transmises au site (sortie de l'outil, `data.projet_mission`) : lues par donneesProjet.ts du site. */
export interface ProjetMission {
  readonly version: 1;
  readonly parcelle: { readonly idu: string; readonly commune: string | null; readonly insee: string | null; readonly surfaceM2: number | null };
  readonly adresse: string | null;
  /** Programme théorique de M06 (moteur unique, ratios [H]) ; null si M06 n'est pas livré. */
  readonly programme: ProgrammeCalcule | null;
  readonly documents: readonly ('dossier_banque' | 'brochure')[];
  /**
   * PARCOURS-INTEGRATION-8 : bilan programme de M13 au foncier = charge foncière admissible (forme de la sortie
   * `calculer_bilan_financier`, mode programme), lu par donneesProjet.ts pour le « Dossier banque » du site. Absent si
   * M13 n'est pas livré ou n'en a pas rendu (sortie inchangée).
   */
  readonly bilan?: Readonly<Record<string, unknown>>;
  /**
   * VARIANTE-MISSION-2 : présent SEULEMENT quand `programme` est la variante retenue par l'utilisateur (et non le
   * plafond calculé par M06, gardé ici pour mémoire). Les logements sociaux exigés ne sont pas comptés au prix bailleur.
   */
  readonly variante?: {
    readonly code: string; readonly nom: string | null; readonly source: string | null;
    readonly logements_sociaux: number; readonly logements_sociaux_au_prix_bailleur: false;
    readonly plafond: { readonly sdp_m2: number | null; readonly shab_m2: number | null; readonly logements: number | null };
  };
  /**
   * M17-RESERVE-1 (COPILOT_MISSION_M17_SOUS_RESERVE ; absent sinon) : dossier assemblé alors que M06 n'a pas été livré —
   * `programme` est le programme DÉCLARÉ par le porteur (celui du bilan M13), non vérifié par une étude de faisabilité.
   * Lu par le site : réserve en tête et sur chaque page du dossier, couverture, fiche comité, classeur.
   */
  readonly programme_non_verifie?: { readonly sans_m06: true; readonly raison_m06: string; readonly reserve: string };
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const grouper = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const m2 = (n: number) => `${grouper(n)} m²`;
const texte = (markdown: string, resume: string): Bloc => ({ type: 'texte', markdown: markdown.slice(0, 19_000), resume: resume.slice(0, 280) });

function parcelleDe(c: ContexteExecution): ProjetMission['parcelle'] & { adresse: string | null } {
  const d = obj(c.livres.get('M01')?.donnees);
  const idu = tx(d.idu, 20);
  if (!idu) throw new PanneModule('parcelle non identifiée (module M01 non livré)');
  return { idu, commune: tx(d.commune, 120), insee: tx(d.code_insee, 5), surfaceM2: nb(d.contenance_m2), adresse: tx(d.adresse, 200) };
}

/**
 * Programme de M06, recalculé par le MÊME moteur depuis la même SDP (déterministe : identique à celui affiché par M06,
 * vérifié par un test). null si M06 n'est pas livré.
 */
export function programmeDeLaMission(c: Pick<ContexteExecution, 'livres'>): ProgrammeCalcule | null {
  const g = obj(c.livres.get('M06')?.donnees);
  const sdp = nb(g.sdp_m2);
  if (sdp === null || sdp <= 0) return null;
  // VARIANTE-MISSION-2 : programme RETENU (variante) — SHAB et logements de la variante, pas le ratio par défaut.
  const vr = programmeRetenuDeM06(g);
  if (vr) {
    const q = entreesDepuisProgramme({ sdpM2: vr.sdp_m2, shabM2: vr.shab_m2, nombreLogements: vr.logements, foncierEur: null }).programme;
    return q.logements === vr.logements && q.shab_m2 === vr.shab_m2 && q.sdp_m2 === vr.sdp_m2 ? q : null;
  }
  const p = entreesDepuisProgramme({ sdpM2: sdp, foncierEur: null }).programme;
  return p.logements === nb(g.logements) && p.shab_m2 === nb(g.shab_m2) ? p : null;
}

const empreinte = (x: unknown) => fnv1a(jsonCanonique(x));
/** TEXTES-CLIENT-1 : statut de la synthèse d'urbanisme en français (avant : code « a_verifier_professionnel »). */
const LIB_STATUT_URBA: Readonly<Record<string, string>> = { indicatif: 'indicatif', a_verifier_professionnel: 'à vérifier par un professionnel', insuffisant: 'insuffisant — à vérifier par un professionnel' };

/** VARIANTE-MISSION-2 — programme RETENU porté par M06 quand la variante de l'utilisateur est celle de la mission. */
export interface ProgrammeRetenuM06 {
  readonly code: string; readonly nom: string | null; readonly sdp_m2: number; readonly shab_m2: number; readonly logements: number;
  readonly logements_sociaux: number; readonly source: string | null; readonly source_logements: string;
  readonly plafond: { readonly sdp_m2: number | null; readonly shab_m2: number | null; readonly logements: number | null };
  /**
   * CARTE-PROGRAMME-1 (COPILOT_CARTE_PROGRAMME ; absent sinon) : le programme retenu est le nombre de logements SOUHAITÉ
   * au configurateur (code « PS »), pas une variante. Absent : variante retenue (VARIANTE-MISSION-2), textes d'avant.
   */
  readonly origine?: 'souhaite';
}

/** CARTE-PROGRAMME-1 : nom du programme retenu dans les textes (« variante A » comme avant ; « programme souhaité »). */
export const libelleRetenu = (vr: Pick<ProgrammeRetenuM06, 'code' | 'origine'>): string => (vr.origine === 'souhaite' ? 'programme souhaité' : `variante ${vr.code}`);

/**
 * Lu dans les données de M06 : non nul SEULEMENT si M06 porte la marque posée par `avecVarianteMission`
 * (variante-mission.ts, interrupteur COPILOT_VARIANTE_MISSION) — `programme_variante.appliquee === true` ET
 * `variante_retenue`. Jamais présent sinon : M13, M17 et M18 se comportent alors exactement comme avant. Pure.
 */
export function programmeRetenuDeM06(donneesM06: unknown): ProgrammeRetenuM06 | null {
  const g = obj(donneesM06), pv = obj(g.programme_variante), pl = obj(pv.plafond);
  const code = tx(g.variante_retenue, 4);
  const sdp = nb(g.sdp_m2), shab = nb(g.shab_m2), log = nb(g.logements);
  if (pv.appliquee !== true || !code || pv.code !== code || sdp === null || sdp <= 0 || shab === null || shab <= 0 || log === null || !Number.isInteger(log) || log < 1) return null;
  const soc = nb(pv.logements_sociaux);
  return {
    code, nom: tx(pv.nom, 120), sdp_m2: sdp, shab_m2: shab, logements: log, logements_sociaux: soc !== null && Number.isInteger(soc) && soc > 0 ? soc : 0,
    source: tx(pv.source, 300), source_logements: tx(obj(g.logements_trace).source, 300) ?? `variante ${code} retenue par l’utilisateur`,
    plafond: { sdp_m2: nb(pl.sdp_m2), shab_m2: nb(pl.shab_m2), logements: nb(pl.logements) },
    ...(pv.origine === 'souhaite' ? { origine: 'souhaite' as const } : {}),
  };
}

/** Phrase unique sur les logements sociaux d'une variante NON comptés au prix d'un bailleur ('' s'il n'y en a pas). */
export function mentionSociauxNonComptes(vr: Pick<ProgrammeRetenuM06, 'code' | 'logements_sociaux'>): string {
  return vr.logements_sociaux > 0
    ? `Logements sociaux : la variante ${vr.code} en exige ${vr.logements_sociaux}, NON comptés au prix d’un bailleur (aucun prix bailleur connu, aucun inventé) : tous les logements sont comptés au prix du libre, le chiffre d’affaires est surestimé — à corriger avec le prix du bailleur.`
    : '';
}

const varianteDuProjet = (vr: ProgrammeRetenuM06): NonNullable<ProjetMission['variante']> => ({
  code: vr.code, nom: vr.nom, source: vr.source, logements_sociaux: vr.logements_sociaux, logements_sociaux_au_prix_bailleur: false, plafond: vr.plafond,
});

/** M17-RESERVE-1 : réserve dite en tête du dossier et sur chaque document (même texte côté site). */
export function texteReserveProgramme(raisonM06: string): string {
  return `Programme déclaré par le porteur, non vérifié par une étude de faisabilité (M06 non livré : ${raisonM06})`;
}

/**
 * M17-RESERVE-1 — M06 NON livré et M13 calculé « sans M06 » (MISSION-SUITE-1, marque `programme_non_verifie`) : programme
 * DÉCLARÉ du bilan (programme souhaité), recalculé par le MÊME moteur depuis le programme retenu de M13 (identique à
 * l'octet, sinon null). null dans tout autre cas (M06 livré, M13 normal). Pure.
 */
export function programmeDeclareSansM06(c: Pick<ContexteExecution, 'livres'>): { programme: ProgrammeCalcule; raison: string } | null {
  if (c.livres.has('M06')) return null;
  const b13 = obj(c.livres.get('M13')?.donnees);
  const pnv = obj(b13.programme_non_verifie), pr = obj(b13.programme_retenu);
  const raison = tx(pnv.raison_m06, 400);
  const sdp = nb(pr.sdp_m2), shab = nb(pr.shab_m2), log = nb(pr.logements);
  if (pnv.sans_m06 !== true || !raison || sdp === null || sdp <= 0 || shab === null || shab <= 0 || log === null || !Number.isInteger(log) || log < 1) return null;
  const q = entreesDepuisProgramme({ sdpM2: sdp, shabM2: shab, nombreLogements: log, foncierEur: null }).programme;
  return q.logements === log && q.shab_m2 === shab && q.sdp_m2 === sdp ? { programme: q, raison } : null;
}

/** M17 — Dossier de financement assemblé depuis la mission. Exige parcelle, urbanisme, risques, marché, bilan. */
function m17(sousReserve = false): Executeur {
  return (c) => Promise.resolve().then((): ResultatModule => {
    const p = parcelleDe(c);
    for (const [code, libelle] of [['M03', 'urbanisme'], ['M04', 'risques'], ['M05', 'étude de marché'], ['M13', 'bilan promoteur']] as const) {
      if (!c.livres.get(code)?.blocs.length) throw new PanneModule(`${libelle} non livré dans cette mission (${code}) : aucun dossier sans cette rubrique`);
    }
    // M17-RESERVE-1 (COPILOT_MISSION_M17_SOUS_RESERVE ; éteint : null, dossier d'avant) : programme déclaré, non vérifié.
    const pnv = sousReserve ? programmeDeclareSansM06(c) : null;
    const reserve = pnv ? texteReserveProgramme(pnv.raison) : null;
    const programme = pnv ? pnv.programme : programmeDeLaMission(c);
    if (!programme) throw new PanneModule('programme (M06) absent ou incohérent : aucun dossier sans programme');
    const bilan = c.livres.get('M13')!.blocs.find((b): b is BlocSyntheseFinanciere => b.type === 'synthese_financiere');
    if (!bilan) throw new PanneModule('bilan promoteur sans synthèse chiffrée : aucun dossier');
    const u = obj(c.livres.get('M03')?.donnees);
    const marche = obj(c.livres.get('M05')?.donnees);
    const b13 = obj(c.livres.get('M13')?.donnees);
    const charge = nb(b13.charge_fonciere_admissible_eur);
    const pa13 = obj(b13.prix_acquisition_foncier);
    const paV = nb(pa13.valeur_eur);
    const prixNeuf = nb(marche.prixNeufM2);
    // VARIANTE-MISSION-2 : le dossier porte le programme RETENU (variante), le plafond de M06 étant rappelé (null : texte d'avant).
    const vr = programmeRetenuDeM06(c.livres.get('M06')?.donnees);
    // Le bilan repris doit être celui du MÊME programme : un bilan de M13 calculé sur un autre programme n'est pas assemblé.
    const p13 = obj(b13.programme_retenu);
    if (vr && !(p13.variante === vr.code && nb(p13.shab_m2) === vr.shab_m2 && nb(p13.logements) === vr.logements)) {
      throw new PanneModule(`le bilan de M13 n’a pas été calculé sur le programme retenu (${libelleRetenu(vr)}) : aucun dossier avec deux programmes différents`);
    }
    const lignes: string[][] = [
      ['Parcelle', `\`${p.idu}\`${p.surfaceM2 !== null ? `, ${m2(p.surfaceM2)}` : ''}${p.commune ? `, ${p.commune}` : ''}`, `${nomModule('M01')} — cadastre`],
      ['Urbanisme', `statut ${LIB_STATUT_URBA[tx(u.statut_global, 60) ?? 'indicatif'] ?? tx(u.statut_global, 60)}${tx(u.zone, 40) ? `, zone ${tx(u.zone, 40)}` : ''}${u.a_completer === true ? ' — aucune règle chiffrée lue, à compléter' : ''}`, `${nomModule('M03')} — synthèse d’urbanisme`],
      ['Risques', contenuRisquesDossier(c.livres.get('M04')), `${nomModule('M04')} — Géorisques`],
      ['Marché', prixNeuf !== null ? `médiane du neuf ${grouper(prixNeuf)} €/m² (${nb(marche.transactionsNeuf) ?? '?'} ventes)` : 'étude DVF (pas de vente de neuf)', `${nomModule('M05')} — DVF`],
      // PARCOURS-MISSION-1 : prix de sortie qui ne vient pas d'une médiane DVF (repère ECLN, prix saisi) — dit tel quel.
      ...(b13.prix_vente_provenance === 'ecln' || b13.prix_vente_provenance === 'utilisateur'
        ? [['Prix de sortie retenu', b13.prix_vente_provenance === 'ecln'
          ? `${tx(b13.prix_vente_libelle, 120) ?? 'moyenne départementale ECLN'} : ${grouper(nb(b13.prix_vente_eur_m2) ?? 0)} €/m² TTC hors parking (repère départemental, pas une vente autour du terrain)`
          : `${grouper(nb(b13.prix_vente_eur_m2) ?? 0)} €/m² HT, saisi par l’utilisateur`, b13.prix_vente_provenance === 'ecln' ? `${nomModule('M13')} — SDES, enquête ECLN` : `${nomModule('M13')} — saisie de l’utilisateur`]]
        : []),
      ...(vr ? [['Programme retenu', `${vr.origine === 'souhaite' ? 'programme souhaité au configurateur' : `variante ${vr.code}${vr.nom ? ` (« ${vr.nom} »)` : ''} retenue par vous`} : ${m2(programme.sdp_m2)} de SDP, ${m2(programme.shab_m2)} SHAB, ${programme.logements} logements — plafond calculé par M06 : ${vr.plafond.sdp_m2 !== null ? m2(vr.plafond.sdp_m2) : 'SDP non calculée'} de SDP${vr.plafond.logements !== null ? `, ${vr.plafond.logements} logements` : ''} (non retenu)`, `${nomModule('M06')} — ${vr.source_logements.replace(/\|/g, '/').slice(0, 160)}`]] : []),
      ...(pnv ? [['Programme (sous réserve)', `déclaré par le porteur (nombre de logements souhaité au configurateur) : ${m2(programme.sdp_m2)} de SDP, ${m2(programme.shab_m2)} SHAB, ${programme.logements} logements — NON VÉRIFIÉ par une étude de faisabilité (M06 non livré : ${pnv.raison.replace(/\|/g, '/')})`, `${nomModule('M13')} — programme déclaré, ratios [H]`]] : []),
      ...(vr || pnv ? [] : [['Programme', `${m2(programme.sdp_m2)} de SDP, ${m2(programme.shab_m2)} SHAB, environ ${programme.logements} logements (hypothèses par défaut [H])${obj(c.livres.get('M06')?.donnees).hauteur_saisie === true ? ` — hauteur saisie par l’utilisateur (${String(obj(c.livres.get('M06')?.donnees).niveaux_saisis ?? '?')} niveau(x))` : ''}${obj(c.livres.get('M06')?.donnees).regles_declarees === true ? ` — hauteur (${String(obj(c.livres.get('M06')?.donnees).niveaux_declares ?? '?')} niveau(x)) et emprise déclarées par l’utilisateur, non vérifiées (aucune règle chiffrée lue)` : ''}${programmeEmpriseDeclaree(obj(c.livres.get('M06')?.donnees))}`, `${nomModule('M06')} — calcul Mimmoza`]]),
      // CARTE-FONCIER-1 (COPILOT_CARTE_PRIX_FONCIER ; sans prix saisi, `pa13` vide : ligne d'avant) : foncier au prix saisi.
      ...(paV !== null ? [
        ['Foncier', `${enEuros(paV)} HT — prix d’acquisition saisi par l’utilisateur${charge !== null ? ` ; charge foncière admissible ${enEuros(charge)} HT, écart ${enEuros(Math.round(charge - paV))}` : ''}`, `${nomModule('M13')} — saisie de l’utilisateur`],
        ['Bilan au prix saisi', `${vr ? `sur le programme retenu (${libelleRetenu(vr)}) : ` : pnv ? 'sur le programme déclaré, non vérifié : ' : ''}CA ${enEuros(bilan.ca.valeur)} HT, coût ${enEuros(bilan.prixRevient.valeur)} HT (foncier ${enEuros(paV)} HT compris), marge ${enEuros(bilan.marge.valeur)} HT`, `${nomModule('M13')} — calcul Mimmoza`],
      ] : [['Bilan à rebours', `${vr ? `sur le programme retenu (${libelleRetenu(vr)}) : ` : pnv ? 'sur le programme déclaré, non vérifié : ' : ''}CA ${enEuros(bilan.ca.valeur)} HT, coût ${enEuros(bilan.prixRevient.valeur)} HT${charge !== null ? `, charge foncière admissible ${enEuros(charge)} HT` : ''}`, `${nomModule('M13')} — calcul Mimmoza`]]),
      // M13B-TRESORERIE-1 : M13b (conseillé) LIVRÉ dans la mission → cité (sinon, toujours aujourd'hui : ligne absente).
      ...ligneTresorerieM13b(c),
    ];
    const md = [
      reserve ? '### Dossier de financement — prêt, SOUS RÉSERVE (programme non vérifié)' : '### Dossier de financement — prêt',
      ...(reserve ? [`> **Réserve — ${reserve}.** Aucune règle d’urbanisme n’a vérifié que ce programme tient sur le terrain : le dossier le dit en tête, sur chaque page et dans la fiche du comité. Faites vérifier la faisabilité avant tout envoi à une banque.\n`] : []),
      `Assemblé depuis les résultats de cette mission${p.commune ? ` (${p.commune})` : ''}. Aucun chiffre nouveau : chaque rubrique reprend un module livré, avec sa source.`,
      '\n| Rubrique | Contenu repris | Module et source |\n|---|---|---|',
      ...lignes.map((l) => `| ${l.join(' | ')} |`),
      '\n**Pièces à fournir par vous** (le dossier les liste « non renseignées ») :',
      ...PIECES_BANCAIRES_A_FOURNIR.map((x) => `- ${x.replace(/ : non renseignée?s?$/, '')}`),
      ...(vr && vr.logements_sociaux > 0 ? [`\n**${mentionSociauxNonComptes(vr)}**`] : []),
      '\nTéléchargez le dossier en PDF ou en Word avec le bouton « Dossier banque » sous la réponse (couverture, 12 rubriques, contrôle des totaux).',
      `\n_${MENTION_PROFESSIONNEL}_`,
    ].join('\n');
    const projet: ProjetMission = { version: 1, parcelle: { idu: p.idu, commune: p.commune, insee: p.insee, surfaceM2: p.surfaceM2 }, adresse: p.adresse, programme, documents: ['dossier_banque'], ...(vr ? { variante: varianteDuProjet(vr) } : {}),
      ...(pnv && reserve ? { programme_non_verifie: { sans_m06: true as const, raison_m06: pnv.raison, reserve } } : {}) };
    return {
      blocs: [texte(md, reserve ? `Dossier de financement prêt SOUS RÉSERVE : programme déclaré, non vérifié (parcelle ${p.idu}).` : `Dossier de financement prêt (parcelle ${p.idu}).`)],
      artefacts: [`dossier_banque:${p.idu}:${empreinte({ lignes, programme })}`],
      donnees: { projet },
    };
  });
}

/** M13B-TRESORERIE-1 — ligne « Trésorerie et TRI » du dossier, seulement si M13b est livré dans la mission. Pure. */
export function ligneTresorerieM13b(c: Pick<ContexteExecution, 'livres'>): string[][] {
  const l = c.livres.get('M13b');
  const d = obj(l?.donnees);
  const t = obj(d.tresorerie);
  if (!l?.blocs.length || nb(t.besoin_max_tresorerie_eur) === null) return [];
  const tri = (v: unknown) => { const x = nb(obj(v).valeur_pct); return x !== null ? `${String(x).replace('.', ',')} %` : 'non calculable'; };
  const vop = obj(obj(d.van).operation);
  // TRI-SIGNIFICATIF-1 : M13b livré avec sa lecture des TRI (COPILOT_TRI_SIGNIFICATIF allumé) → le dossier la suit ;
  // sans elle (éteint, ou M13b livré avant) : ligne d'avant à l'octet.
  const js = obj(d.tri_significatif);
  const ir = obj(d.indicateurs_robustes);
  if (js.operation && nb(ir.pic_credit_eur) !== null) {
    const triJ = (v: unknown) => { const j = obj(v); if (j.significatif !== false) return tri(j.tri_brut); const m = Array.isArray(j.motifs) ? (j.motifs as unknown[]).filter((x): x is string => typeof x === 'string') : []; return `non significatif (${tri(j.tri_brut)} calculé${m.length ? ` : ${m.join(' ; ')}` : ''})`; };
    const p = (v: unknown) => (nb(v) !== null ? `${String(nb(v)).replace('.', ',')} %` : '?');
    const mult = nb(ir.multiple_resultat_sur_besoin_max);
    return [['Trésorerie et TRI', `besoin maximal ${enEuros(nb(t.besoin_max_tresorerie_eur)!)}, pic de crédit ${enEuros(nb(ir.pic_credit_eur)!)}, fonds propres ${enEuros(nb(t.fonds_propres_apportes_eur) ?? 0)}, durée ${nb(t.duree_operation_mois) ?? '?'} mois dont ${nb(ir.duree_portage_mois) ?? '?'} mois de portage ; marge ${p(ir.marge_sur_ca_pct)} du CA HT et ${p(ir.marge_sur_prix_revient_pct)} du prix de revient, résultat ${mult !== null ? `${String(mult).replace('.', ',')} fois` : 'non rapporté (aucun besoin)'} le besoin maximal ; TRI de l’opération ${triJ(js.operation)}, TRI des fonds propres ${triJ(js.fonds_propres)}${nb(vop.valeur_eur) !== null ? ` ; VAN de l’opération ${enEuros(nb(vop.valeur_eur)!)} à ${String(nb(vop.taux_pct) ?? '?').replace('.', ',')} % par an` : ''} (plan mensuel, calendrier, règle de lecture du TRI et hypothèses [H] dans le module)`, `${nomModule('M13b')} — calcul Mimmoza`]];
  }
  return [['Trésorerie et TRI', `besoin maximal ${enEuros(nb(t.besoin_max_tresorerie_eur)!)}, encours maximal du crédit ${enEuros(nb(t.credit_max_encours_eur) ?? 0)}, fonds propres ${enEuros(nb(t.fonds_propres_apportes_eur) ?? 0)}, durée ${nb(t.duree_operation_mois) ?? '?'} mois ; TRI de l’opération ${tri(t.tri_operation)}, TRI des fonds propres ${tri(t.tri_fonds_propres)}${nb(vop.valeur_eur) !== null ? ` ; VAN de l’opération ${enEuros(nb(vop.valeur_eur)!)} à ${String(nb(vop.taux_pct) ?? '?').replace('.', ',')} % par an` : ''} (plan mensuel, calendrier et hypothèses [H] dans le module)`, `${nomModule('M13b')} — calcul Mimmoza`]];
}

/**
 * M06-NIVEAUX-1 (jamais présent sans COPILOT_MISSION_M06_QUESTION et COPILOT_URBA_CHIFFRES ; sinon chaîne vide) : le
 * programme repose sur une emprise DÉCLARÉE (jamais dite lue) ; le périmètre d'attente signalé reste dit.
 */
function programmeEmpriseDeclaree(m06: Record<string, unknown>): string {
  if (m06.emprise_declaree !== true) return '';
  return ` — emprise déclarée par l’utilisateur, non vérifiée ; ${m06.niveaux_origine === 'lus' ? `niveaux lus par Mimmoza (${String(m06.niveaux_lus ?? '?')} niveau(x)), à valider par un professionnel` : `niveaux déclarés par l’utilisateur, non vérifiés (${String(m06.niveaux_declares ?? '?')} niveau(x))`}` +
    (m06.perimetre_attente === true ? ' ; périmètre d’attente signalé : constructibilité gelée, à vérifier en mairie (plafond calculé sans en tenir compte)' : '');
}

/** M18 — Brochure commerciale assemblée depuis la mission. Exige parcelle et programme. */
function m18(): Executeur {
  return (c) => Promise.resolve().then((): ResultatModule => {
    const p = parcelleDe(c);
    const programme = programmeDeLaMission(c);
    if (!programme) throw new PanneModule('programme (M06) absent : aucune brochure sans programme');
    const md = [
      '### Brochure commerciale — prête',
      `Programme résidentiel neuf d’environ ${programme.logements} logements${p.commune ? ` à ${p.commune}` : ''}, pour une surface habitable estimée à environ ${m2(programme.shab_m2)} (programme théorique de la mission, à confirmer).`,
      '\nLa brochure publique masque toute rubrique sans information. À compléter pour une brochure complète : nom commercial, adresse du programme, typologies et prix (saisis par vous, jamais estimés), prestations, contact, visuels du projet (sans visuel, couverture typographique).',
      'Mentions légales incluses (document non contractuel, surfaces indicatives, état des risques, VEFA). Aucun chiffre interne (marge, coûts) n’y figure.',
      '\nTéléchargez-la en PDF ou en Word avec le bouton « Brochure » sous la réponse ; « Compléter la brochure » ajoute vos informations.',
      // M06-NIVEAUX-1 : périmètre d'attente signalé par M06 (absent sinon : texte d'avant).
      ...(obj(c.livres.get('M06')?.donnees).perimetre_attente === true ? ['\n**Attention — périmètre d’attente signalé sur la parcelle : constructibilité gelée, à vérifier en mairie.** Le programme de cette brochure est un plafond théorique calculé sans en tenir compte (emprise déclarée par l’utilisateur, non vérifiée) : ne la diffusez pas avant vérification.'] : []),
    ].join('\n');
    const vr = programmeRetenuDeM06(c.livres.get('M06')?.donnees); // VARIANTE-MISSION-2 (null : comme avant)
    const projet: ProjetMission = { version: 1, parcelle: { idu: p.idu, commune: p.commune, insee: p.insee, surfaceM2: p.surfaceM2 }, adresse: p.adresse, programme, documents: ['brochure'], ...(vr ? { variante: varianteDuProjet(vr) } : {}) };
    return {
      blocs: [texte(md, `Brochure prête (environ ${programme.logements} logements).`)],
      artefacts: [`brochure:${p.idu}:${empreinte({ commune: p.commune, programme })}`],
      donnees: { projet },
    };
  });
}

/** Exécutants des modules documents. `m17SousReserve` : M17-RESERVE-1 (défaut éteint : M17 d'avant). */
export function executeursDocuments(m17SousReserve = false): Executeurs {
  return { M17: m17(m17SousReserve), M18: m18() };
}

/** `projet_mission` de la sortie de l'outil : seulement si M17 ou M18 a été LIVRÉ (sinon rien ne change). */
export function projetMissionDuRapport(donneesLivrees: Readonly<Partial<Record<CodeModule, Readonly<Record<string, unknown>>>>> | undefined): ProjetMission | null {
  const a = obj(donneesLivrees?.M17).projet as ProjetMission | undefined;
  const b = obj(donneesLivrees?.M18).projet as ProjetMission | undefined;
  const base = a ?? b;
  if (!base) return null;
  const bilan = obj(donneesLivrees?.M13).bilan_programme;
  return { ...base, documents: [...(a ? ['dossier_banque' as const] : []), ...(b ? ['brochure' as const] : [])], ...(bilan && typeof bilan === 'object' ? { bilan: bilan as Record<string, unknown> } : {}) };
}
