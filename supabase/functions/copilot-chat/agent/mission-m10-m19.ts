// supabase/functions/copilot-chat/agent/mission-m10-m19.ts — M10-M19-PERMIS-1 (18/12/2026)
// =============================================================================
// M10 « Contrôle PMR » (49 € HT) et M19 « Pièces préparatoires au permis » (290 € HT) dans la mission à la carte.
// -----------------------------------------------------------------------------
// INTERRUPTEURS (ÉTEINTS par défaut ; seule la valeur exacte « actif » allume, secret individuel ou liste
// COPILOT_INTERRUPTEURS) : COPILOT_MISSION_M10_PMR, COPILOT_MISSION_M19_PERMIS. Inertes sans les plans de principe tirés
// de la maquette proposée (COPILOT_MISSION_PLANS_MAQUETTE, M08 ouvert). Éteints : aucun exécutant, aucun module ajouté
// aux « impossibles ici » — sortie identique. Tant que la grille active déclare M10 / M19 « bientôt », rien n'est vendu.
// SURFACE-TERRAIN-1 : COPILOT_SURFACE_TERRAIN_UNIQUE (éteint) — M19 transmet la surface de référence de M03
// (`permis.surface_terrain`) : notice PC4 et plan de masse PC2 sur UNE surface du terrain. Éteint : requête d'avant.
//
// Le calcul tourne dans mission-plans-v1 (livrables « pmr » / « permis », complements.ts) : même proposition de M07 →
// même dessin que M08 (empreinte vérifiée), contrôle PMR indicatif et dossier préparatoire en PDF dans le seau
// `bim-livrables`. Ce module relit la réponse SANS confiance et la met en forme.
// Pannes AVANT tout affichage (→ module remboursé) : M08 absent ou non tiré de la maquette proposée, plans changés,
// service injoignable, réponse illisible, fichier absent. Jamais de « conforme » global ; jamais de Cerfa rempli.
// =============================================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { MENTION_PROFESSIONNEL, moduleMission, type CodeModule } from '../../_shared/billing/catalogue.ts';
import type { Bloc, DocumentProjet } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type Executeur, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { SEAU_LIVRABLES, raisonLivrableImpossible, taille } from '../../_shared/mission-file/livrablesMoteur.ts';
import { FONCTION_PLANS, PREFIXE_TRAVAIL_MAQUETTE, plansMaquetteActive, propositionDeM07 } from './mission-plans-maquette.ts';
import { clesServiceRole } from './interne.ts';
import { chiffresDeDonnees, empriseDepuisChiffres, referenceDe } from '../../_shared/urbanisme/raccordementChiffres.ts';
import { surfaceReferenceDeMission, surfaceTerrainUniqueActif } from '../../_shared/urbanisme/surfaceTerrain.ts';

export const INTERRUPTEUR_MISSION_M10 = 'COPILOT_MISSION_M10_PMR';
export const INTERRUPTEUR_MISSION_M19 = 'COPILOT_MISSION_M19_PERMIS';
export const MODULES_PERMIS = ['M10', 'M19'] as const satisfies readonly CodeModule[];
type CodePermis = typeof MODULES_PERMIS[number];
type Lire = (k: string) => string | undefined;
const lireEnv: Lire = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined);

export const m10Actif = (lire: Lire = lireEnv) => valeurInterrupteur(lire, INTERRUPTEUR_MISSION_M10) === 'actif';
export const m19Actif = (lire: Lire = lireEnv) => valeurInterrupteur(lire, INTERRUPTEUR_MISSION_M19) === 'actif';

/** Raison pour laquelle M10 / M19 (ouverts dans la grille) ne peuvent pas être exécutés ici ; null s'ils le peuvent. */
export function raisonPermisImpossible(code: CodePermis, raisons: ReadonlyMap<CodeModule, string>, lire: Lire = lireEnv): string | null {
  if (!(code === 'M10' ? m10Actif(lire) : m19Actif(lire))) return code === 'M10' ? 'contrôle PMR pas encore ouvert sur ce serveur' : 'pièces préparatoires au permis pas encore ouvertes sur ce serveur';
  if (!plansMaquetteActive(lire) || raisonLivrableImpossible('M08', lire)) return 'les plans de principe tirés de la maquette proposée (M08) ne sont pas ouverts sur ce serveur';
  const amont = (moduleMission(code)?.dependances ?? []).find((d) => d.sorte === 'obligatoire' && raisons.has(d.code));
  return amont ? `dépend de ${moduleMission(amont.code)?.libelle ?? amont.code}, indisponible` : null;
}

// ── Appel de mission-plans-v1 ───────────────────────────────────────────────

export interface DemandeComplements { readonly userId: string; readonly proposition: unknown; readonly livrables: readonly ('pmr' | 'permis')[]; readonly emisLe: string; readonly permis?: Record<string, unknown> }
export type ReponseComplements = { readonly ok: true; readonly resultat: unknown } | { readonly ok: false; readonly raison: string };
export type ProduireComplements = (d: DemandeComplements) => Promise<ReponseComplements>;

export function produireComplementsDistant(o: { readonly url?: string; readonly cle?: string; readonly fetch?: typeof fetch } = {}): ProduireComplements {
  return async (d) => {
    const url = o.url ?? lireEnv('SUPABASE_URL'), cle = o.cle ?? clesServiceRole()[0];
    if (!url || !cle) return { ok: false, raison: 'service des plans non configuré sur ce serveur' };
    try {
      const r = await (o.fetch ?? fetch)(`${url.replace(/\/+$/, '')}/functions/v1/${FONCTION_PLANS}`, {
        method: 'POST', headers: { Authorization: `Bearer ${cle}`, apikey: cle, 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: d.userId, proposition: d.proposition, livrables: d.livrables, emis_le: d.emisLe, ...(d.permis ? { permis: d.permis } : {}) }),
        signal: AbortSignal.timeout(30_000),
      });
      const j = obj(await r.json().catch(() => null));
      return r.ok && j.ok === true ? { ok: true, resultat: j.resultat } : { ok: false, raison: tx(j.raison, 300) ?? `service des plans en erreur (HTTP ${r.status})` };
    } catch (e) {
      return { ok: false, raison: e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'service des plans : délai dépassé' : 'service des plans injoignable' };
    }
  };
}

// ── Lecture SANS confiance ───────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const tx = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const liste = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n).map(obj) : []);
const cel = (t: string) => t.replace(/\|/g, '/');

const STATUTS_PMR = { conforme: 'conforme', non_conforme: '**non conforme**', non_controlable: 'non contrôlable sur plan de principe' } as const;
type StatutPmr = keyof typeof STATUTS_PMR;
const STATUTS_PIECE = { preparee: 'brouillon Mimmoza', a_fournir: 'à fournir', requise: '**requise ici**', a_verifier: 'selon la situation', sans_objet: 'sans objet (relevé non exhaustif)' } as const;
type StatutPiece = keyof typeof STATUTS_PIECE;

export interface PointLu { readonly theme: string; readonly article: string; readonly exigence: string; readonly mesure: string; readonly statut: StatutPmr; readonly note: string | null }
export interface FichierLu { readonly livrable: 'pmr' | 'permis'; readonly nom: string; readonly libelle: string; readonly chemin: string; readonly octets: number; readonly sha256: string; readonly pages: number | null }
export interface ComplementsLus {
  readonly empreinte: string;
  readonly points: readonly PointLu[];
  readonly compte: Readonly<Record<StatutPmr, number>>;
  readonly reserve: string;
  readonly fichiers: readonly FichierLu[];
  readonly permis: null | {
    readonly pieces: readonly { code: string; intitule: string; article: string; statut: StatutPiece; prepare: string | null; a_faire: string }[];
    readonly notice: readonly { libelle: string; valeur: string }[];
    readonly alertes: readonly string[]; readonly architecte: string; readonly architecte_obligatoire: boolean; readonly mentions: readonly string[];
  };
}

/** Réponse de mission-plans-v1 (livrables pmr / permis) ; null si inutilisable. */
export function lireComplements(v: unknown, userId: string): ComplementsLus | null {
  const r = obj(v), p = obj(r.pmr);
  const empreinte = typeof r.empreinte === 'string' && /^[0-9a-z_:-]{4,64}$/i.test(r.empreinte) ? r.empreinte : null;
  if (!empreinte) return null;
  const points: PointLu[] = liste(p.points, 40).flatMap((x) => {
    const statut = typeof x.statut === 'string' && x.statut in STATUTS_PMR ? x.statut as StatutPmr : null;
    const theme = tx(x.theme, 120), mesure = tx(x.mesure, 400);
    return statut && theme && mesure ? [{ theme, statut, mesure, article: tx(x.article, 200) ?? '', exigence: tx(x.exigence, 300) ?? '', note: tx(x.note, 300) }] : [];
  });
  if (!points.length) return null;
  const compte = { conforme: 0, non_conforme: 0, non_controlable: 0 };
  for (const x of points) compte[x.statut]++;
  const dossier = `${userId}/missions/permis/${empreinte.replace(/[^0-9a-z_-]/gi, '-')}/`;
  const fichiers: FichierLu[] = liste(r.fichiers, 6).flatMap((f) => {
    const chemin = typeof f.chemin === 'string' ? f.chemin : '', nom = chemin.slice(dossier.length), octets = f.octets;
    const livrable = f.livrable === 'pmr' || f.livrable === 'permis' ? f.livrable : null;
    if (!livrable || f.nature !== 'pdf' || !chemin.startsWith(dossier) || !/^[\w.+-]{1,80}\.pdf$/i.test(nom)) return [];
    if (typeof octets !== 'number' || !Number.isInteger(octets) || octets <= 0 || typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256)) return [];
    return [{ livrable, nom, libelle: tx(f.libelle, 120) ?? nom, chemin, octets, sha256: f.sha256, pages: typeof f.pages === 'number' ? f.pages : null }];
  });
  const d = obj(r.permis);
  const pieces = liste(d.pieces, 20).flatMap((x) => {
    const statut = typeof x.statut === 'string' && x.statut in STATUTS_PIECE ? x.statut as StatutPiece : null;
    const code = tx(x.code, 24), intitule = tx(x.intitule, 160), a_faire = tx(x.a_faire, 500);
    return statut && code && intitule && a_faire ? [{ code, intitule, article: tx(x.article, 80) ?? '', statut, prepare: tx(x.prepare, 400), a_faire }] : [];
  });
  return {
    empreinte, points, compte, reserve: tx(p.reserve, 300) ?? 'Contrôle indicatif : à faire vérifier par un contrôleur technique ou un architecte.', fichiers,
    permis: pieces.length ? {
      pieces, notice: liste(d.notice, 14).flatMap((x) => (tx(x.libelle, 60) && tx(x.valeur, 600) ? [{ libelle: tx(x.libelle, 60)!, valeur: tx(x.valeur, 600)! }] : [])),
      alertes: (Array.isArray(d.alertes) ? d.alertes : []).map((x) => tx(x, 500)).filter((x): x is string => !!x).slice(0, 6),
      architecte: tx(obj(d.architecte).texte, 600) ?? '', architecte_obligatoire: obj(d.architecte).obligatoire === true,
      mentions: (Array.isArray(d.mentions) ? d.mentions : []).map((x) => tx(x, 400)).filter((x): x is string => !!x).slice(0, 4),
    } : null,
  };
}

// ── Servitudes relevées par M03 (bloc « contraintes réglementaires ») ────────

type Etat = 'constate' | 'a_verifier' | 'non_constate' | 'non_verifie';
/** AC1 / AC2 / AC4 et PPR relevés par M03 ; sans bloc lisible : « non vérifié » (jamais « absent »). */
export function situationsDeM03(c: Pick<ContexteExecution, 'livres'>): { abords_mh: Etat; site: Etat; spr: Etat; ppr: Etat } {
  const lignes = (c.livres.get('M03')?.blocs ?? []).filter((b) => b.type === 'contraintes_reglementaires')
    .flatMap((b) => liste(obj(b).risques, 30)).map((l) => ({ libelle: String(l.libelle ?? ''), valeur: String(l.valeur ?? ''), statut: String(l.statut ?? '') }));
  const abf = lignes.find((l) => /monuments? historiques?/i.test(l.libelle));
  const code = (re: RegExp): Etat => !abf ? 'non_verifie' : abf.statut === 'non_verifie' ? 'non_verifie' : abf.statut === 'constate' && re.test(abf.valeur) ? 'constate' : 'non_constate';
  const ac1 = code(/\bAC1\b/);
  const ppr = lignes.filter((l) => /\bPPR[INT]?\b|pr[ée]vention/i.test(l.libelle)).map((l) => l.statut);
  return {
    abords_mh: abf?.statut === 'a_verifier' && ac1 !== 'constate' ? 'a_verifier' : ac1, site: code(/\bAC2\b/), spr: code(/\bAC4\b/),
    ppr: !ppr.length ? 'non_verifie' : ppr.includes('constate') ? 'constate' : ppr.includes('a_verifier') ? 'a_verifier' : ppr.includes('non_verifie') ? 'non_verifie' : 'non_constate',
  };
}

// ── Exécutants ───────────────────────────────────────────────────────────────

export interface OptionsComplements {
  readonly userId: string | null; readonly produire?: ProduireComplements; readonly horloge?: () => number;
  /** SURFACE-TERRAIN-1 (COPILOT_SURFACE_TERRAIN_UNIQUE ; défaut : interrupteur lu par executeursPermis) : surface de M03 transmise à M19. */
  readonly surfaceUnique?: boolean;
}

async function appeler(c: ContexteExecution, code: CodePermis, livrables: DemandeComplements['livrables'], o: OptionsComplements, permis?: Obj): Promise<ComplementsLus> {
  if (!c.livres.has('M08')) throw new PanneModule(`${code} : les plans de principe (M08) ne sont pas livrés dans cette mission`);
  const plans = obj(obj(c.livres.get('M08')?.donnees).plans);
  if (plans.source !== 'maquette_proposee') throw new PanneModule(`${code} : ${code === 'M10' ? 'le contrôle PMR' : 'le dossier préparatoire'} porte sur les plans de principe tirés de la maquette proposée, absents de cette mission`);
  const proposition = propositionDeM07(c, code);
  if (!o.userId) throw new PanneModule(`${code} : session requise pour déposer les fichiers`);
  const rep = await (o.produire ?? produireComplementsDistant())({ userId: o.userId, proposition, livrables, emisLe: new Date((o.horloge ?? Date.now)()).toISOString(), ...(permis ? { permis } : {}) });
  if (!rep.ok) throw new PanneModule(`${code} non produit : ${rep.raison}`.slice(0, 400));
  const r = lireComplements(rep.resultat, o.userId);
  if (!r) throw new PanneModule(`${code} : réponse du service des plans inutilisable`);
  if (`${PREFIXE_TRAVAIL_MAQUETTE}${r.empreinte}` !== plans.travail_id) throw new PanneModule(`${code} : les plans redessinés ne sont plus ceux livrés par M08 — relancez M08`);
  return r;
}

const doc = (r: ComplementsLus, f: FichierLu): DocumentProjet => ({
  id: `permis:${r.empreinte}:${f.nom}`.slice(0, 120), titre: f.libelle.slice(0, 120), format: 'PDF', statut: 'pret',
  media: { seau: SEAU_LIVRABLES, chemin: f.chemin }, tailleOctets: f.octets, versionSource: null,
});
const artefact = (f: FichierLu) => `${SEAU_LIVRABLES}:${f.chemin}#sha256=${f.sha256.slice(0, 16)}`.slice(0, 600);
const fichierDe = (r: ComplementsLus, l: 'pmr' | 'permis', code: string) => {
  const f = r.fichiers.find((x) => x.livrable === l);
  if (!f) throw new PanneModule(`${code} : le PDF n’a pas été produit`);
  return f;
};
const tableauPmr = (r: ComplementsLus) => [
  '| Point | Exigence (texte) | Mesuré sur le plan | Résultat |\n|---|---|---|---|',
  ...r.points.map((x) => `| ${cel(x.theme)} | ${cel(x.exigence)} (${cel(x.article)}) | ${cel(x.mesure)} | ${STATUTS_PMR[x.statut]} |`),
].join('\n');
const comptePmr = (r: ComplementsLus) => `${r.compte.conforme} point(s) conforme(s), ${r.compte.non_conforme} non conforme(s), ${r.compte.non_controlable} non contrôlable(s) sur un plan de principe`;

export function executeurM10(o: OptionsComplements): Executeur {
  return async (c) => {
    const r = await appeler(c, 'M10', ['pmr'], o);
    const f = fichierDe(r, 'pmr', 'M10');
    const md = [
      '### Contrôle PMR (indicatif)',
      `Les plans de principe livrés par M08 sont relus contre les règles d’accessibilité des bâtiments d’habitation collectifs neufs (arrêté du 24 décembre 2015 ; code de la construction et de l’habitation). ${comptePmr(r)} — aucun verdict global.`,
      `\n${tableauPmr(r)}`,
      `\n**${r.reserve}** _${MENTION_PROFESSIONNEL}_`,
    ].join('\n');
    return {
      blocs: [
        { type: 'texte', markdown: md.slice(0, 12_000), resume: `Contrôle PMR indicatif : ${comptePmr(r)}.`.slice(0, 280) },
        { type: 'liste_documents', titre: 'Contrôle PMR — fichier', documents: [doc(r, f)] },
      ] as Bloc[],
      artefacts: [artefact(f)],
      donnees: { pmr: { empreinte: r.empreinte, compte: r.compte, non_conformes: r.points.filter((x) => x.statut === 'non_conforme').map((x) => x.theme), fichier: f.chemin } },
    } satisfies ResultatModule;
  };
}

/**
 * TEXTES-PERMIS-1 — règle qui fixe un plafond de l'enveloppe M03, relue dans `donnees.limites` (phrases de
 * l'enveloppe : « La hauteur est plafonnée à 6 m par « … » »). Rendue seulement si le plafond écrit est celui transmis ;
 * sinon null (le texte dira « plafond calculé », sans détail). Pure.
 */
export function limitanteDeM03(limites: unknown, quoi: 'emprise' | 'hauteur', plafond: number | null): string | null {
  if (plafond === null || !Array.isArray(limites)) return null;
  const motif = quoi === 'emprise' ? /^L'emprise bâtie est plafonnée à ([\d.]+) m² par la règle « (.+?) »(?= \(autres plafonds|\.$|$)/ : /^La hauteur est plafonnée à ([\d.]+) m par « (.+?) »(?= \(autre plafond|\.$|$)/;
  for (const l of limites) {
    const m = typeof l === 'string' ? motif.exec(l) : null;
    if (m && Math.abs(Number(m[1]) - plafond) < 0.005) return m[2].slice(0, 240);
  }
  return null;
}

/**
 * TEXTES-PERMIS-1 — urbanisme transmis à M19 : plafonds calculés par M03 (enveloppe) ET, à part, valeurs LUES au
 * règlement (`donnees.chiffres`, interrupteur COPILOT_URBA_CHIFFRES ; absentes : rien n'est dit « lu »). Aucun calcul
 * nouveau : l'emprise lue en m² est celle de `empriseDepuisChiffres` (pourcentage lu × surface, arrondi inférieur). Pure.
 */
export function urbanismePermisDeM03(u: Obj): Obj {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const hauteur = num(u.hauteur_max_m), emprise = num(u.emprise_max_m2);
  const ch = chiffresDeDonnees(u.chiffres);
  const h = ch?.hauteur_max_m ?? null, e = ch?.emprise_max_pct ?? null;
  const hl = limitanteDeM03(u.limites, 'hauteur', hauteur), el = limitanteDeM03(u.limites, 'emprise', emprise);
  return {
    zone: tx(u.zone, 40), hauteur_max_m: hauteur, emprise_max_m2: emprise,
    ...(h ? { regle_hauteur: { valeur_m: h.valeur, mesure: tx(h.mesure_citee, 80), reference: referenceDe(h.source) } } : {}),
    ...(e ? { regle_emprise: { pct: e.valeur, m2: empriseDepuisChiffres(ch!, num(u.surface_terrain_m2))?.emprise_m2 ?? null, reference: referenceDe(e.source) } } : {}),
    ...(hl ? { hauteur_limitante: hl } : {}), ...(el ? { emprise_limitante: el } : {}),
  };
}

export function executeurM19(o: OptionsComplements): Executeur {
  return async (c) => {
    if (!c.livres.has('M10')) throw new PanneModule('M19 : le contrôle PMR (M10) n’est pas livré dans cette mission');
    const u = obj(c.livres.get('M03')?.donnees);
    if (!c.livres.has('M03')) throw new PanneModule('M19 : la synthèse d’urbanisme (M03) n’est pas livrée dans cette mission');
    // SURFACE-TERRAIN-1 (interrupteur éteint : champ absent, requête d'avant) : UNE surface du terrain, celle de M03.
    const surface = o.surfaceUnique ? surfaceReferenceDeMission(u, c.livres.get('M01')?.donnees) : null;
    const permis = { ...urbanismePermisDeM03(u), situations: situationsDeM03(c), perspective: c.livres.has('M14'), ...(surface ? { surface_terrain: surface } : {}) };
    const r = await appeler(c, 'M19', ['permis'], o, permis);
    const f = fichierDe(r, 'permis', 'M19');
    const d = r.permis;
    if (!d) throw new PanneModule('M19 : dossier préparatoire absent de la réponse');
    const md = [
      '### Pièces préparatoires au permis de construire',
      d.mentions[0] ?? '',
      d.alertes.length ? `\n**À signaler**\n${d.alertes.map((a) => `- ${a}`).join('\n')}` : '',
      // TEXTES-PERMIS-1 : seule occurrence (plus répétée dans « À signaler ») ; « Recours à l’architecte » non redit.
      `\n**Recours à l’architecte** — ${d.architecte.replace(/^Recours à l’architecte OBLIGATOIRE/, '**OBLIGATOIRE**')}`,
      '\n| Pièce | Article (code de l’urbanisme) | État | Préparé par Mimmoza | À fournir par vous / l’architecte |\n|---|---|---|---|---|',
      ...d.pieces.map((p) => `| ${cel(p.code)} — ${cel(p.intitule)} | ${cel(p.article)} | ${STATUTS_PIECE[p.statut]} | ${p.prepare ? cel(p.prepare) : '—'} | ${cel(p.a_faire)} |`),
      d.notice.length ? `\n**Notice (PC4) pré-remplie**\n${d.notice.map((l) => `- ${l.libelle} : ${l.valeur}`).join('\n')}` : '',
      `\nLe PDF (${taille(f.octets)}${f.pages ? `, ${f.pages} pages` : ''}) réunit la liste des pièces, la notice pré-remplie, le contrôle PMR, la coupe de principe (PC3) et le plan de masse de principe (PC2). Sources : service-public.gouv.fr (fiche F1986) et code de l’urbanisme (articles cités).`,
      `\n${d.mentions[1] ?? ''} _${MENTION_PROFESSIONNEL}_`,
    ].filter(Boolean).join('\n');
    return {
      blocs: [
        { type: 'texte', markdown: md.slice(0, 14_000), resume: `Pièces préparatoires au permis : ${d.pieces.filter((p) => p.statut === 'preparee').length} brouillon(s) Mimmoza, ${d.pieces.filter((p) => p.statut !== 'preparee' && p.statut !== 'sans_objet').length} pièce(s) à fournir ou à vérifier.`.slice(0, 280) },
        { type: 'liste_documents', titre: 'Pièces préparatoires au permis — fichier', documents: [doc(r, f)] },
      ] as Bloc[],
      artefacts: [artefact(f)],
      donnees: { permis: { empreinte: r.empreinte, architecte_obligatoire: d.architecte_obligatoire, alertes: d.alertes.length, situations: permis.situations, fichier: f.chemin } },
    } satisfies ResultatModule;
  };
}

/** Exécutants M10 / M19, chacun derrière son interrupteur et seulement avec les plans tirés de la maquette proposée. */
export function executeursPermis(lire?: Lire, o?: OptionsComplements): Executeurs {
  if (!plansMaquetteActive(lire)) return {};
  const o0 = o ?? { userId: null };
  const opt: OptionsComplements = o0.surfaceUnique === undefined && surfaceTerrainUniqueActif(lire) ? { ...o0, surfaceUnique: true } : o0;
  return { ...(m10Actif(lire) ? { M10: executeurM10(opt) } : {}), ...(m19Actif(lire) ? { M19: executeurM19(opt) } : {}) };
}
