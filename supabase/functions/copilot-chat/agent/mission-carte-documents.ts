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

import { MENTION_PROFESSIONNEL, fnv1a, jsonCanonique, type CodeModule } from '../../_shared/billing/catalogue.ts';
import type { Bloc, BlocSyntheseFinanciere } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type Executeur, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { entreesDepuisProgramme, enEuros, type ProgrammeCalcule } from '../../_shared/finance/bilan/programme.ts';

/** Modules documents branchés ici (après les modules de calcul). */
export const MODULES_DOCUMENTS: readonly CodeModule[] = ['M17', 'M18'];

/**
 * Pièces qu'un comité de crédit attend et que Mimmoza ne produit pas : MÊME liste que le dossier du site
 * (`PIECES_BANCAIRES_NON_PRODUITES`, src/spaces/copilot/rendu/export/dossierBanque.ts ; égalité vérifiée par un test du site).
 */
export const PIECES_BANCAIRES_A_FOURNIR: readonly string[] = [
  'Maîtrise foncière (promesse ou compromis de vente, date, conditions suspensives) : non renseignée',
  'Autorisation d’urbanisme (permis de construire : dépôt, obtention, affichage, purge des recours) : non renseignée',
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
  const p = entreesDepuisProgramme({ sdpM2: sdp, foncierEur: null }).programme;
  return p.logements === nb(g.logements) && p.shab_m2 === nb(g.shab_m2) ? p : null;
}

const empreinte = (x: unknown) => fnv1a(jsonCanonique(x));

/** M17 — Dossier de financement assemblé depuis la mission. Exige parcelle, urbanisme, risques, marché, bilan. */
function m17(): Executeur {
  return (c) => Promise.resolve().then((): ResultatModule => {
    const p = parcelleDe(c);
    for (const [code, libelle] of [['M03', 'urbanisme'], ['M04', 'risques'], ['M05', 'étude de marché'], ['M13', 'bilan promoteur']] as const) {
      if (!c.livres.get(code)?.blocs.length) throw new PanneModule(`${libelle} non livré dans cette mission (${code}) : aucun dossier sans cette rubrique`);
    }
    const programme = programmeDeLaMission(c);
    if (!programme) throw new PanneModule('programme (M06) absent ou incohérent : aucun dossier sans programme');
    const bilan = c.livres.get('M13')!.blocs.find((b): b is BlocSyntheseFinanciere => b.type === 'synthese_financiere');
    if (!bilan) throw new PanneModule('bilan promoteur sans synthèse chiffrée : aucun dossier');
    const u = obj(c.livres.get('M03')?.donnees);
    const marche = obj(c.livres.get('M05')?.donnees);
    const b13 = obj(c.livres.get('M13')?.donnees);
    const charge = nb(b13.charge_fonciere_admissible_eur);
    const prixNeuf = nb(marche.prixNeufM2);
    const lignes: string[][] = [
      ['Parcelle', `\`${p.idu}\`${p.surfaceM2 !== null ? `, ${m2(p.surfaceM2)}` : ''}${p.commune ? `, ${p.commune}` : ''}`, 'M01 — cadastre'],
      ['Urbanisme', `statut ${tx(u.statut_global, 60) ?? 'indicatif'}${tx(u.zone, 40) ? `, zone ${tx(u.zone, 40)}` : ''}${u.a_completer === true ? ' — aucune règle chiffrée lue, à compléter' : ''}`, 'M03 — synthèse d’urbanisme'],
      ['Risques', 'fiche Géorisques au point cadastral', 'M04 — Géorisques'],
      ['Marché', prixNeuf !== null ? `médiane du neuf ${grouper(prixNeuf)} €/m² (${nb(marche.transactionsNeuf) ?? '?'} ventes)` : 'étude DVF (pas de vente de neuf)', 'M05 — DVF'],
      // PARCOURS-MISSION-1 : prix de sortie qui ne vient pas d'une médiane DVF (repère ECLN, prix saisi) — dit tel quel.
      ...(b13.prix_vente_provenance === 'ecln' || b13.prix_vente_provenance === 'utilisateur'
        ? [['Prix de sortie retenu', b13.prix_vente_provenance === 'ecln'
          ? `${tx(b13.prix_vente_libelle, 120) ?? 'moyenne départementale ECLN'} : ${grouper(nb(b13.prix_vente_eur_m2) ?? 0)} €/m² TTC hors parking (repère départemental, pas une vente autour du terrain)`
          : `${grouper(nb(b13.prix_vente_eur_m2) ?? 0)} €/m² HT, saisi par l’utilisateur`, b13.prix_vente_provenance === 'ecln' ? 'M13 — SDES, enquête ECLN' : 'M13 — saisie de l’utilisateur']]
        : []),
      ['Programme', `${m2(programme.sdp_m2)} de SDP, ${m2(programme.shab_m2)} SHAB, environ ${programme.logements} logements [H]${obj(c.livres.get('M06')?.donnees).hauteur_saisie === true ? ` — hauteur saisie par l’utilisateur (${String(obj(c.livres.get('M06')?.donnees).niveaux_saisis ?? '?')} niveau(x))` : ''}${obj(c.livres.get('M06')?.donnees).regles_declarees === true ? ` — hauteur (${String(obj(c.livres.get('M06')?.donnees).niveaux_declares ?? '?')} niveau(x)) et emprise déclarées par l’utilisateur, non vérifiées (aucune règle chiffrée lue)` : ''}${programmeEmpriseDeclaree(obj(c.livres.get('M06')?.donnees))}`, 'M06 — moteur de bilan'],
      ['Bilan à rebours', `CA ${enEuros(bilan.ca.valeur)} HT, coût ${enEuros(bilan.prixRevient.valeur)} HT${charge !== null ? `, charge foncière admissible ${enEuros(charge)} HT` : ''}`, 'M13 — moteur de bilan'],
    ];
    const md = [
      '### Dossier de financement — prêt',
      `Assemblé depuis les résultats de cette mission${p.commune ? ` (${p.commune})` : ''}. Aucun chiffre nouveau : chaque rubrique reprend un module livré, avec sa source.`,
      '\n| Rubrique | Contenu repris | Module et source |\n|---|---|---|',
      ...lignes.map((l) => `| ${l.join(' | ')} |`),
      '\n**Pièces à fournir par vous** (le dossier les liste « non renseignées ») :',
      ...PIECES_BANCAIRES_A_FOURNIR.map((x) => `- ${x.replace(/ : non renseignée?s?$/, '')}`),
      '\nTéléchargez le dossier en PDF ou en Word avec le bouton « Dossier banque » sous la réponse (couverture, 12 rubriques, contrôle des totaux).',
      `\n_${MENTION_PROFESSIONNEL}_`,
    ].join('\n');
    const projet: ProjetMission = { version: 1, parcelle: { idu: p.idu, commune: p.commune, insee: p.insee, surfaceM2: p.surfaceM2 }, adresse: p.adresse, programme, documents: ['dossier_banque'] };
    return {
      blocs: [texte(md, `Dossier de financement prêt (parcelle ${p.idu}).`)],
      artefacts: [`dossier_banque:${p.idu}:${empreinte({ lignes, programme })}`],
      donnees: { projet },
    };
  });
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
    const projet: ProjetMission = { version: 1, parcelle: { idu: p.idu, commune: p.commune, insee: p.insee, surfaceM2: p.surfaceM2 }, adresse: p.adresse, programme, documents: ['brochure'] };
    return {
      blocs: [texte(md, `Brochure prête (environ ${programme.logements} logements).`)],
      artefacts: [`brochure:${p.idu}:${empreinte({ commune: p.commune, programme })}`],
      donnees: { projet },
    };
  });
}

/** Exécutants des modules documents. */
export function executeursDocuments(): Executeurs {
  return { M17: m17(), M18: m18() };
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
