// supabase/functions/copilot-chat/agent/mission-bim-maquette.ts
// =============================================================================
// M09-M11-BIM-1 (18/12/2026) — M09 « Maquette BIM (IFC) » et M11 « Structure (prédimensionnement) » tirés de la
// MAQUETTE PROPOSÉE par M07 (la même que les plans M08 et la DPGF M12b), sans PC ni service moteur.
// -----------------------------------------------------------------------------
// INTERRUPTEURS (ÉTEINTS par défaut ; seule la valeur exacte « actif » allume ; liste COPILOT_INTERRUPTEURS acceptée) :
//   · COPILOT_MISSION_M09_IFC        → exécutant M09 ci-dessous (à la place de celui du service moteur) ;
//   · COPILOT_MISSION_M11_STRUCTURE  → exécutant M11 ci-dessous.
// Tous deux INERTES sans M07 « maquette proposée » (COPILOT_M07_MAQUETTE + COPILOT_MAQUETTE_3D). Le calcul tourne dans la
// fonction Edge À PART `mission-plans-v1` (livrables `ifc` et `structure`, acceptés là-bas derrière les MÊMES
// interrupteurs) : l'export IFC et le prédimensionnement ne sont pas chargés dans copilot-chat (marge de taille).
//
// M09 : fichier IFC 4 (STEP) déposé dans `bim-livrables` (même dossier que les planches de M08), contrôlé avant dépôt
//       (en-tête, références, GlobalId), réserve « maquette indicative, LOD 200, à reprendre par un BET / architecte ».
// M11 : trame porteuse, épaisseurs de dalles et de voiles par ratios usuels, descente de charges simplifiée par niveau,
//       type de fondation SUGGÉRÉ selon l'aléa argiles et la sismicité lus dans la fiche Risques (M04) de la mission.
//       Jamais une note de calcul : chaque valeur est une hypothèse sourcée (norme citée par son nom) ou « dire d'expert ».
// Pannes AVANT tout affichage (→ module remboursé) : M07 absent ou sans proposition, unité foncière non appliquée,
// > 40 logements / 7 niveaux, session absente, service injoignable ou en refus, réponse illisible, fichier absent.
// =============================================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { MENTION_PROFESSIONNEL } from '../../_shared/billing/catalogue.ts';
import type { Bloc } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type Executeur, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { SEAU_LIVRABLES, fr0, taille } from '../../_shared/mission-file/livrablesMoteur.ts';
import { m07MaquetteActive } from './mission-m07-maquette.ts';
import {
  PREFIXE_TRAVAIL_MAQUETTE, noteUnitePlans, produirePlansDistant, propositionDeM07, type DemandePlans, type OptionsPlansMaquette, type ReponsePlans,
} from './mission-plans-maquette.ts';

export const INTERRUPTEUR_M09_IFC = 'COPILOT_MISSION_M09_IFC';
export const INTERRUPTEUR_M11_STRUCTURE = 'COPILOT_MISSION_M11_STRUCTURE';
export const RESERVE_IFC_CHAT = 'Maquette indicative, LOD 200, à reprendre par un BET / architecte.';
export const MENTION_STRUCTURE = 'Prédimensionnement indicatif, à faire établir par un bureau d’études structure : ce n’est pas une note de calcul.';

const lireEnv = (k: string): string | undefined => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined);
export const m09IfcActif = (lire: (k: string) => string | undefined = lireEnv): boolean => valeurInterrupteur(lire, INTERRUPTEUR_M09_IFC) === 'actif' && m07MaquetteActive(lire);
export const m11StructureActif = (lire: (k: string) => string | undefined = lireEnv): boolean => valeurInterrupteur(lire, INTERRUPTEUR_M11_STRUCTURE) === 'actif' && m07MaquetteActive(lire);

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const tab = (v: unknown, n: number): unknown[] => (Array.isArray(v) ? v.slice(0, n) : []);
const dec = (v: number, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toString().replace('.', ',');
const cm = (m: number) => `${Math.round(m * 100)} cm`;

type LivrableBim = 'ifc' | 'structure';
/** Même client HTTP que M08 / M12 (mission-plans-v1) : il transmet la liste des livrables telle quelle. */
type Produire = (d: Omit<DemandePlans, 'livrables'> & { readonly livrables: readonly LivrableBim[] }) => Promise<ReponsePlans>;
export interface OptionsBimMaquette extends Omit<OptionsPlansMaquette, 'produire'> { readonly produire?: Produire }

async function appeler(c: ContexteExecution, code: 'M09' | 'M11', livrable: LivrableBim, o: OptionsBimMaquette): Promise<{ r: Obj; empreinte: string; dossier: string }> {
  const proposition = propositionDeM07(c, code);
  if (!o.userId) throw new PanneModule(`${code} : session requise pour déposer les fichiers`);
  const produire = o.produire ?? (produirePlansDistant() as unknown as Produire);
  const rep = await produire({ userId: o.userId, proposition, livrables: [livrable], emisLe: new Date((o.horloge ?? Date.now)()).toISOString() });
  if (!rep.ok) throw new PanneModule(`${code} non produit : ${rep.raison}`.slice(0, 400));
  const r = obj(rep.resultat);
  const empreinte = typeof r.empreinte === 'string' && /^[0-9a-z_:-]{4,64}$/i.test(r.empreinte) ? r.empreinte : null;
  if (!empreinte) throw new PanneModule(`${code} : réponse du service des plans inutilisable (empreinte absente)`);
  // Même dossier que mission-plans-v1/logique.ts (dossierEmpreinte).
  return { r, empreinte, dossier: `${o.userId}/missions/plans-maquette/${empreinte.replace(/[^0-9a-z_-]/gi, '-')}/` };
}

const bilanTexte = (r: Obj) => {
  const b = obj(r.bilan);
  return [nb(b.logements) !== null ? `${nb(b.logements)} logements` : '', nb(b.niveaux) !== null ? `${nb(b.niveaux)} niveau(x)` : '', nb(b.shab_m2) !== null ? `${fr0(nb(b.shab_m2)!)} m² habitables` : ''].filter(Boolean).join(', ');
};

// ── M09 ─────────────────────────────────────────────────────────────────────

export function executeurM09Maquette(o: OptionsBimMaquette): Executeur {
  return async (c) => {
    const { r, empreinte, dossier } = await appeler(c, 'M09', 'ifc', o);
    const f = tab(r.fichiers, 30).map(obj).find((x) => x.livrable === 'ifc' && x.nature === 'ifc');
    const chemin = typeof f?.chemin === 'string' ? f.chemin : '';
    const nom = chemin.slice(dossier.length);
    const octets = nb(f?.octets);
    if (!f || !chemin.startsWith(dossier) || !/^[\w.+-]{1,80}\.ifc$/i.test(nom) || octets === null || octets <= 0 || typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256)) {
      throw new PanneModule('M09 : le fichier IFC n’a pas été produit');
    }
    const s = obj(r.ifc);
    if (s.valide !== true || s.schema !== 'IFC4') throw new PanneModule('M09 : le fichier IFC n’a pas passé son contrôle de syntaxe');
    const n = (k: string) => nb(s[k]) ?? 0;
    const constats = tab(s.constats, 8).map((x) => tx(x, 300)).filter((x): x is string => !!x);
    const md = [
      '### Maquette BIM (IFC 4)',
      `Maquette numérique de la maquette proposée par M07 (${bilanTexte(r)}) — la même que vos plans et votre DPGF, au format ouvert IFC 4, lisible par tous les logiciels BIM.`,
      noteUnitePlans(c) ? `\n${noteUnitePlans(c)}` : '',
      `\n**Contenu** : ${n('niveaux')} niveau(x), ${n('murs')} murs (façades, refends, cloisons), ${n('dalles')} dalles et toiture, ${n('portes')} portes, ${n('fenetres')} fenêtres et baies, ${n('escaliers')} escalier(s), ${n('espaces')} pièces regroupées en ${n('logements')} logement(s).`,
      `\n**Fichier** : ${nom} (${taille(octets)}, ${fr0(n('entites'))} entités). Contrôle de syntaxe passé (en-tête ISO 10303-21, références, ${fr0(nb(s.guids) ?? 0)} identifiants IFC uniques).`,
      '\n**Pour l’ouvrir** : visionneuse gratuite (BIMvision, Open IFC Viewer, ou l’aperçu ci-dessous). Façades et refends sont marqués porteurs, les cloisons non porteuses (hypothèse) ; les surfaces des pièces sont dans les quantités de chaque espace.',
      constats.length ? `\n**À savoir**\n${constats.map((x) => `- ${x}`).join('\n')}` : '',
      '- Repère local en mètres (non géoréférencé) ; matériaux génériques ; toiture représentée par une dalle plate de principe ; réseaux et équipements non modélisés.',
      `\n**${RESERVE_IFC_CHAT}** Ni maquette d’exécution, ni maquette de permis. _${MENTION_PROFESSIONNEL}_`,
    ].filter(Boolean).join('\n');
    const id = `${PREFIXE_TRAVAIL_MAQUETTE}${empreinte}`;
    const blocs: Bloc[] = [
      { type: 'texte', markdown: md.slice(0, 12_000), resume: `Maquette BIM IFC 4 : ${n('murs')} murs, ${n('portes') + n('fenetres')} menuiseries, ${n('logements')} logements (${taille(octets)}).`.slice(0, 280) },
      { type: 'liste_documents', titre: 'Maquette BIM — fichier', documents: [{ id: `${id}:${nom}`.slice(0, 120), titre: 'Maquette BIM (IFC 4) — LOD 200 indicatif', format: 'IFC', statut: 'pret', media: { seau: SEAU_LIVRABLES, chemin }, tailleOctets: octets, versionSource: null }] },
      { type: 'apercu_bim', livrableId: `${id}:ifc`.slice(0, 120), titre: 'Maquette BIM (IFC 4)', ifc: { seau: SEAU_LIVRABLES, chemin }, apercu: null, versionSource: null },
    ];
    return {
      blocs, artefacts: [`${SEAU_LIVRABLES}:${chemin}#sha256=${f.sha256.slice(0, 16)}`.slice(0, 600)],
      donnees: { ifc: { travail_id: id, chemin, octets, entites: n('entites'), valide: true, schema: 'IFC4', source: 'maquette_proposee' } },
    } satisfies ResultatModule;
  };
}

// ── M11 ─────────────────────────────────────────────────────────────────────

export type AleaArgiles = 'nul' | 'faible' | 'moyen' | 'fort';
export interface RisquesSol { readonly argiles: AleaArgiles | null; readonly sismicite: number | null }
const RANG: Record<AleaArgiles, number> = { nul: 0, faible: 1, moyen: 2, fort: 3 };

/** Aléa argiles et zone de sismicité lus dans la fiche Risques de M04 (texte livré ; le plus défavorable des parcelles). Pur. */
export function risquesDeM04(c: Pick<ContexteExecution, 'livres'>): RisquesSol {
  const m04 = c.livres.get('M04');
  if (!m04) return { argiles: null, sismicite: null };
  const md = m04.blocs.map((b) => (b.type === 'texte' ? b.markdown : '')).join('\n');
  let argiles: AleaArgiles | null = null, sismicite: number | null = null;
  for (const l of md.matchAll(/^- argiles : .*?niveau alea = ([^;\n—]+)/gim)) {
    const v = l[1].toLowerCase();
    const a: AleaArgiles | null = /fort/.test(v) ? 'fort' : /moyen/.test(v) ? 'moyen' : /faible/.test(v) ? 'faible' : /\bnul|aucun|non expos/.test(v) ? 'nul' : null;
    if (a && (argiles === null || RANG[a] > RANG[argiles])) argiles = a;
  }
  for (const l of md.matchAll(/^- seisme : .*?zone = (\d)/gim)) {
    const z = Number(l[1]);
    if (z >= 1 && z <= 5 && (sismicite === null || z > sismicite)) sismicite = z;
  }
  return { argiles, sismicite };
}

/** Fondation SUGGÉRÉE (ordre de grandeur, jamais un choix de BET). Pur. */
export function fondationSuggeree(r: RisquesSol, lineiqueElsKnM: number): { type: string; points: string[] } {
  const points: string[] = [];
  let type: string;
  if (r.argiles === 'fort') {
    type = 'fondations profondes (pieux ou micropieux) ou radier, à arbitrer par l’étude géotechnique';
    points.push('Aléa retrait-gonflement des argiles **fort** (M04) : fondations ancrées sous la zone de variation saisonnière de teneur en eau, plancher bas porté sur vide sanitaire, éloignement des arbres et gestion des eaux pluviales (dire d’expert ; profondeur fixée par l’étude G2 — à titre d’ordre de grandeur seulement, l’arrêté du 22 juillet 2020, qui vise les constructions de deux logements au plus et non un collectif, fixe un ancrage d’au moins 1,20 m).');
  } else if (r.argiles === 'moyen') {
    type = 'semelles filantes sous voiles, ancrées en profondeur, plancher bas porté (vide sanitaire)';
    points.push('Aléa retrait-gonflement des argiles **moyen** (M04) : profondeur d’ancrage fixée par l’étude G2 (à titre d’ordre de grandeur seulement : 0,80 m dans l’arrêté du 22 juillet 2020, qui vise les constructions de deux logements au plus et non un collectif), chaînages, plancher bas porté sur vide sanitaire conseillé (dire d’expert).');
  } else if (r.argiles === 'faible' || r.argiles === 'nul') {
    type = 'semelles filantes sous voiles, hors gel';
    points.push(`Aléa retrait-gonflement des argiles **${r.argiles}** (M04) : fondations superficielles courantes (NF DTU 13.1), sous réserve de l’étude de sol.`);
  } else {
    type = 'non suggéré : aléa retrait-gonflement des argiles non lu dans cette mission';
    points.push('Aléa argiles **non lu** (fiche Risques M04 absente de la mission ou aléa non renvoyé par Géorisques) : aucune hypothèse n’est faite, le type de fondation est à déterminer par l’étude géotechnique.');
  }
  if (lineiqueElsKnM > 300) points.push(`Charge linéique moyenne élevée (${fr0(lineiqueElsKnM)} kN/m à l’ELS) : fondations profondes ou radier à étudier (dire d’expert).`);
  if (r.sismicite !== null && r.sismicite >= 3) {
    points.push(`Zone de sismicité **${r.sismicite}** (M04) : règles parasismiques applicables à un bâtiment d’habitation collective (catégorie d’importance II — arrêté du 22 octobre 2010 modifié) ; conception selon l’Eurocode 8 (NF EN 1998-1, et NF EN 1998-5 pour les fondations) : semelles liaisonnées par des longrines, chaînages horizontaux et verticaux, voiles de contreventement dans les deux directions, régularité en plan et en élévation.`);
  } else if (r.sismicite === 2) {
    points.push('Zone de sismicité **2** (M04) : pour un bâtiment d’habitation de catégorie d’importance II, les règles parasismiques ne sont en principe pas exigées (arrêté du 22 octobre 2010 modifié) — à confirmer par le bureau d’études.');
  } else if (r.sismicite === 1) {
    points.push('Zone de sismicité **1** (M04) : pas de règle parasismique exigée pour ce type de bâtiment.');
  } else points.push('Zone de sismicité **non lue** dans cette mission : à vérifier avant toute conception.');
  points.push('Étude géotechnique de conception (mission G2 AVP puis PRO, norme NF P 94-500) à commander avant tout dimensionnement : la contrainte du sol retenue ici (0,20 MPa) n’est qu’une hypothèse.');
  if (r.argiles === 'moyen' || r.argiles === 'fort') points.push('Aléa argiles moyen ou fort : la loi ELAN (2018, art. 68) impose au vendeur d’un terrain non bâti constructible une étude géotechnique préalable (G1) ; ses obligations de construction (étude de conception ou techniques particulières) visent les immeubles de deux logements au plus — pour un collectif, l’étude G2 reste indispensable sans être imposée par ce dispositif.');
  return { type, points };
}

export function executeurM11Maquette(o: OptionsBimMaquette): Executeur {
  return async (c) => {
    const { r, empreinte } = await appeler(c, 'M11', 'structure', o);
    const st = obj(r.structure);
    const bats = tab(st.batiments, 12).map(obj).filter((b) => tx(b.nom, 40) && nb(b.dalle_m) !== null && nb(obj(b.fondation).lineique_els_kn_m) !== null);
    if (st.version !== 'predim-structure/1' || !bats.length) throw new PanneModule('M11 : prédimensionnement non produit (aucun bâtiment lisible sur la maquette)');
    const risques = risquesDeM04(c);
    const qMax = Math.max(...bats.map((b) => nb(obj(b.fondation).lineique_els_kn_m)!));
    const fond = fondationSuggeree(risques, qMax);
    const lignesBat = bats.map((b) => {
      const f = obj(b.fondation), ap = obj(b.appui_intermediaire), pt = obj(b.portees_m);
      const portees = (k: string) => tab(pt[k], 12).map(nb).filter((x): x is number => x !== null).map((x) => `${dec(x)} m`).join(' / ') || '—';
      const charges = tab(b.charges, 12).map(obj);
      return [
        `\n#### ${tx(b.nom, 40)} — ${fr0(nb(b.emprise_m2) ?? 0)} m² d’emprise, ${dec(nb(b.longueur_m) ?? 0, 1)} × ${dec(nb(b.largeur_m) ?? 0, 1)} m, ${nb(b.niveaux) ?? '?'} niveau(x)`,
        `- **Trame porteuse** (façades et refends) : portées ${portees('sens_long')} dans le sens long, ${portees('sens_court')} dans le sens court ; portée déterminante de la dalle **${dec(nb(b.portee_dalle_m) ?? 0)} m**.`,
        `- **Dalles** : dalle pleine en béton armé d’environ **${cm(nb(b.dalle_m)!)}** (portée / 25, minimum 20 cm entre logements).${ap.conseille === true ? ` Portée au-delà de 7 m : un refend ou une poutre intermédiaire est conseillé, la dalle redescend alors vers ${cm(nb(ap.dalle_avec_appui_m) ?? 0.2)} (les charges ci-dessous gardent l’épaisseur sans appui : elles sont du côté de la sécurité).` : ''}`,
        `- **Voiles** : façades ${cm(nb(b.voile_facade_m) ?? 0.18)} de béton armé (hors isolant), refends séparatifs ${cm(nb(b.voile_refend_m) ?? 0.2)} ; ${dec(nb(b.longueur_voiles_rdc_m) ?? 0, 1)} m de voiles porteurs au rez-de-chaussée.`,
        charges.length ? `\n| Niveau | Plancher porté | G (kN) | Q (kN) | Cumul ELS (kN) | Cumul ELU (kN) |\n|---|---|---|---|---|---|\n${charges.map((x) => `| ${tx(x.libelle, 30)} | ${fr0(nb(x.surface_m2) ?? 0)} m² | ${fr0(nb(x.g_kn) ?? 0)} | ${fr0(nb(x.q_kn) ?? 0)} | ${fr0(nb(x.cumul_els_kn) ?? 0)} | ${fr0(nb(x.cumul_elu_kn) ?? 0)} |`).join('\n')}` : '',
        `\n- **Sous les fondations** : ${fr0(nb(f.charge_els_kn) ?? 0)} kN à l’ELS (${fr0(nb(f.charge_elu_kn) ?? 0)} kN à l’ELU), soit en moyenne **${fr0(nb(f.lineique_els_kn_m) ?? 0)} kN/m** sous les voiles (${fr0(nb(f.lineique_elu_kn_m) ?? 0)} kN/m à l’ELU) ; semelle filante indicative de **${dec(nb(f.largeur_semelle_m) ?? 0.5)} m** de large pour un sol HYPOTHÉTIQUE de 0,20 MPa.`,
      ].filter(Boolean).join('\n');
    });
    const hyp = tab(st.hypotheses, 20).map(obj).filter((h) => tx(h.libelle, 120) && nb(h.valeur) !== null)
      .map((h) => `| ${tx(h.libelle, 120)} | ${dec(nb(h.valeur)!)}${tx(h.unite, 10) ? ` ${tx(h.unite, 10)}` : ''} | ${tx(h.source, 160) ?? 'dire d’expert'} |`);
    const constats = tab(st.constats, 8).map((x) => tx(x, 300)).filter((x): x is string => !!x);
    const md = [
      '### Structure — prédimensionnement indicatif',
      `**${MENTION_STRUCTURE}**`,
      `\nOrdres de grandeur tirés de la maquette proposée par M07 (${bilanTexte(r)}), la même que la maquette BIM (M09), par des ratios usuels. Ils servent à vérifier qu’un parti constructif courant tient sur ce programme et à préparer la consultation d’un bureau d’études structure — pas à construire.`,
      noteUnitePlans(c) ? `\n${noteUnitePlans(c)}` : '',
      ...lignesBat,
      `\n#### Fondations (suggestion)\nType suggéré : **${fond.type}**.\n${fond.points.map((x) => `- ${x}`).join('\n')}`,
      hyp.length ? `\n#### Hypothèses retenues\n| Hypothèse | Valeur | Source |\n|---|---|---|\n${hyp.join('\n')}` : '',
      constats.length ? `\n**Limites**\n${constats.map((x) => `- ${x}`).join('\n')}` : '',
      `\n**${MENTION_STRUCTURE}** Les normes sont citées par leur nom pour situer les hypothèses ; aucune vérification réglementaire n’est faite. _${MENTION_PROFESSIONNEL}_`,
    ].filter(Boolean).join('\n');
    return {
      blocs: [{ type: 'texte', markdown: md.slice(0, 15_000), resume: `Prédimensionnement indicatif : dalles ~${cm(Math.max(...bats.map((b) => nb(b.dalle_m)!)))}, ${fr0(qMax)} kN/m sous voiles (ELS), fondation suggérée : ${fond.type}.`.slice(0, 280) }],
      artefacts: [`${PREFIXE_TRAVAIL_MAQUETTE}${empreinte}#structure.predim`],
      donnees: {
        structure: {
          travail_id: `${PREFIXE_TRAVAIL_MAQUETTE}${empreinte}`, version: 'predim-structure/1', source: 'maquette_proposee', note_de_calcul: false,
          batiments: bats.map((b) => ({ nom: tx(b.nom, 40), portee_dalle_m: nb(b.portee_dalle_m), dalle_m: nb(b.dalle_m), lineique_els_kn_m: nb(obj(b.fondation).lineique_els_kn_m), largeur_semelle_m: nb(obj(b.fondation).largeur_semelle_m) })),
          risques_m04: risques, fondation_suggeree: fond.type,
        },
      },
    } satisfies ResultatModule;
  };
}

/** Exécutants M09 / M11 de la maquette proposée, chacun derrière son interrupteur (éteints : {}). */
export function executeursBimMaquette(lire: ((k: string) => string | undefined) | undefined, o: OptionsPlansMaquette | undefined): { M09?: Executeur; M11?: Executeur } {
  // Le client de mission-plans-v1 transmet la liste des livrables telle quelle : le même sert pour `ifc` / `structure`.
  const opts: OptionsBimMaquette = { userId: o?.userId ?? null, ...(o?.horloge ? { horloge: o.horloge } : {}), ...(o?.produire ? { produire: o.produire as unknown as Produire } : {}) };
  return {
    ...(m09IfcActif(lire) ? { M09: executeurM09Maquette(opts) } : {}),
    ...(m11StructureActif(lire) ? { M11: executeurM11Maquette(opts) } : {}),
  };
}
