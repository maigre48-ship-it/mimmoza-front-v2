// src/spaces/copilot/rendu/export/brochure.ts
// =============================================================================
// BROCHURE-2 (après DOSSIER-BANQUE-1) — Brochure commerciale de promoteur (programme neuf en VEFA), assemblée depuis les
// données DÉJÀ produites par Mimmoza (donneesProjet.ts) et les compléments SAISIS par l'utilisateur. Module PUR.
//   · modeleBrochure()      → ModeleBrochure : modèle de mise en page (couverture, chiffres clés, typologies en cartes,
//                              situation, prestations, galerie, contact, mentions) rendu par brochurePdf.ts / brochureWord.ts ;
//   · brochureDepuisProjet() → DocumentExport (même contenu, modèle générique : textes, tests, compatibilité) ;
//   · recapitulatifBrochure() → phrase pour l'INTERFACE (jamais dans le document public) : ce qui manque.
// Règles : VERSION PUBLIQUE = une donnée absente est MASQUÉE (jamais « non renseignée ») ; aucune donnée inventée ;
// typologies, prix, adresse, livraison, prestations, contact SEULEMENT s'ils viennent de l'utilisateur ; aucun chiffre
// interne (marge, coûts, bilan, foncier) ; aucun superlatif invérifiable ; visuels = fichiers réels du projet, chacun
// avec sa nature (« rendu du projet » / « image d'inspiration — non contractuelle ») ; la couverture n'utilise qu'un
// rendu du projet ; typographie française (typoFr).
// =============================================================================
import type { NatureImage, RefMedia } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import type { DonneesProjet } from './donneesProjet.ts';
import { hyp } from './dossierBanque.ts';
import { dateFr, grouper, nomFichierSur, sansConforme, type DocumentExport, type ElementDocument, type SectionDocument } from './documentExport.ts';

export const MENTIONS_BROCHURE: readonly string[] = [
  'Document non contractuel, à caractère informatif. Le programme, les surfaces, les typologies et les prix sont susceptibles d’évoluer jusqu’à la signature du contrat de réservation.',
  'Les surfaces habitables sont indicatives ; la surface de chaque logement sera précisée au contrat de réservation puis à l’acte de vente.',
  'Les prix indiqués, le cas échéant, sont des prix indicatifs, hors frais de notaire, sous réserve de disponibilité.',
  'Les visuels marqués « image d’inspiration » sont des illustrations non contractuelles ; seuls les rendus marqués « rendu du projet » représentent le projet étudié, à titre indicatif.',
  'Un état des risques et pollutions sera remis à l’acquéreur en application de l’article L. 125-5 du Code de l’environnement.',
  'Vente en l’état futur d’achèvement soumise aux articles L. 261-1 et suivants du Code de la construction et de l’habitation, sous réserve de l’obtention des autorisations d’urbanisme purgées de tout recours.',
];

/** Superlatifs invérifiables : jamais écrits par Mimmoza ; signalés à l'utilisateur s'il les saisit lui-même. */
export const SUPERLATIFS_INTERDITS: readonly string[] = [
  'exceptionnel', 'exceptionnelle', 'idéal', 'idéale', 'idéalement', 'unique', 'prestigieux', 'prestigieuse', 'prestige', 'luxueux', 'luxueuse',
  'incomparable', 'privilégié', 'privilégiée', 'magnifique', 'exclusif', 'exclusive', 'parfait', 'parfaite', 'parfaitement', 'incontournable',
  'remarquable', 'somptueux', 'somptueuse', 'sublime', 'haut de gamme', 'premium', 'prisé', 'prisée', 'rare', 'de standing', 'grand standing',
  'unique en son genre', 'le meilleur', 'la meilleure', 'imbattable', 'à couper le souffle', 'rêve', 'paradis', 'havre de paix', 'écrin',
];
const RE_SUPERLATIF = new RegExp(`(?<![\\p{L}])(${SUPERLATIFS_INTERDITS.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}])`, 'iu');
export const superlatifDans = (t: string): string | null => RE_SUPERLATIF.exec(t)?.[1] ?? null;

// ── Typographie française ────────────────────────────────────────────────────────────────────────────────────────
const NB = '\u00a0';
/**
 * Typographie française d'un texte de brochure : apostrophe typographique, élision « de » + voyelle (« de environ » →
 * « d’environ »), guillemets « » avec espaces insécables, espace insécable avant « : ; ! ? » et entre un nombre et
 * « € », « m² », « % », milliers séparés par une espace insécable (« 1 020 m² », « 150 m »), points de suspension. Idempotente.
 */
export function typoFr(brut: string): string {
  let t = brut.replace(/\s+/g, (s) => (s.includes('\n') ? '\n' : s.includes(NB) ? NB : ' ')).trim();
  t = t.replace(/\.\.\./g, '…').replace(/(\p{L})'(?=\p{L})/gu, '$1’').replace(/'/g, '’');
  t = t.replace(/\b([Dd])e\s+(?=[aeiouyéèêëàâîïôûœAEIOUYÉÈÊÀÂÎÏÔÛ])/g, '$1’');
  t = t.replace(/"([^"]*)"/g, '«$1»');
  t = t.replace(/«[\s\u202f]*/g, `«${NB}`).replace(/[\s\u202f]*»/g, `${NB}»`);
  for (let i = 0; i < 3; i++) t = t.replace(/(\d)[ \u202f](?=\d{3}(?!\d))/g, `$1${NB}`);
  t = t.replace(/\b(\d{4,})(?=[\s\u00a0]*(?:€|m²))/g, (n) => n.replace(/\B(?=(\d{3})+(?!\d))/g, NB));
  t = t.replace(/(\d)[ \u202f\u00a0]*(€|m²|%)/g, `$1${NB}$2`);
  t = t.replace(/(\d)[ \u202f](k?m)(?![\p{L}²\d])/gu, `$1${NB}$2`);
  t = t.replace(/\b(L\.|R\.|D\.|art\.|n°|p\.)[ \u202f]+(?=\d)/g, `$1${NB}`);
  t = t.replace(/(\S)[ \u202f\u00a0]*([;:!?])(?=[\s\u00a0)»]|$)/g, `$1${NB}$2`);
  return t;
}
const tf = (s: string) => typoFr(sansConforme(s));
const entier = (n: number) => typoFr(grouper(Math.round(n)));
const surf = (n: number) => typoFr(`${grouper(n, Number.isInteger(n) ? 0 : 1)} m²`);

// ── Compléments saisis par l'utilisateur ─────────────────────────────────────────────────────────────────────────
export interface TypologieSaisie {
  readonly code: string;
  readonly nombre?: number | null;
  readonly surfaceMinM2?: number | null;
  readonly surfaceMaxM2?: number | null;
  readonly prixAPartirDeEur?: number | null;
}
export interface ContactSaisi { readonly nom?: string; readonly telephone?: string; readonly email?: string; readonly site?: string; readonly adresse?: string }
/** Informations commerciales fournies par l'utilisateur (formulaire « Compléter la brochure ») ; toutes facultatives. */
export interface ComplementsBrochure {
  readonly nomProgramme?: string;
  readonly adresse?: string;
  readonly quartier?: string;
  readonly livraison?: string;
  readonly typologies?: readonly TypologieSaisie[];
  readonly prestations?: readonly string[];
  readonly contact?: ContactSaisi;
}

const nombreFr = (s: string): number | null => {
  const n = Number(s.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const ORDRE_TYPO = (c: string) => (/^studio/i.test(c) ? 0 : Number(/\d+/.exec(c)?.[0] ?? 9));
export const codeTypologie = (brut: string): string | null => {
  const m = /^\s*(studio|t\s?\d\s?\+?|f\s?\d\s?\+?)/i.exec(brut);
  if (!m) return null;
  const c = m[1].replace(/\s/g, '').toUpperCase();
  return c === 'STUDIO' ? 'Studio' : c.replace(/^F/, 'T');
};
/**
 * Lit la saisie libre des typologies, une ligne par typologie, ex. « T2 : 6 logements, 42 à 46 m², à partir de
 * 189 000 € ». Seuls les éléments ÉCRITS par l'utilisateur sont repris (aucun calcul, aucune déduction). Pure.
 */
export function typologiesDepuisTexte(texte: string): TypologieSaisie[] {
  const res: TypologieSaisie[] = [];
  for (const ligne of texte.split(/\r?\n|;/)) {
    const code = codeTypologie(ligne);
    if (!code) continue;
    const reste = ligne.replace(/^\s*(studio|[tf]\s?\d\s?\+?)\s*[:\-–—]?/i, ' ');
    const nb = /(\d+)\s*(?:logements?|lots?|appartements?|unités?)/i.exec(reste);
    const s = /(\d+(?:[.,]\d+)?)\s*(?:(?:à|-|–)\s*(\d+(?:[.,]\d+)?)\s*)?m(?:²|2)/i.exec(reste);
    const p = /(\d[\d\s\u00a0\u202f.]*\d|\d)\s*(?:€|euros?|eur\b)/i.exec(reste.replace(/(\d)\.(\d{3})/g, '$1$2'));
    res.push({
      code,
      nombre: nb ? nombreFr(nb[1]) : null,
      surfaceMinM2: s ? nombreFr(s[1]) : null,
      surfaceMaxM2: s && s[2] ? nombreFr(s[2]) : null,
      prixAPartirDeEur: p ? nombreFr(p[1]) : null,
    });
  }
  return res;
}

// ── Modèle de la brochure ─────────────────────────────────────────────────────────────────────────────────────────
export interface VisuelBrochure { readonly id: string; readonly media: RefMedia; readonly nature: NatureImage; readonly legende: string; readonly mention: string }
export interface ChiffreCle { readonly valeur: string; readonly libelle: string }
export interface TypologieBrochure { readonly code: string; readonly lignes: readonly string[]; readonly prix: string | null }
export interface LigneInfo { readonly libelle: string; readonly valeur: string }
export interface ManqueBrochure { readonly cle: string; readonly libelle: string }

export interface ModeleBrochure {
  readonly nom: string;
  readonly commune: string | null;
  /** « Programme neuf · Villefictive (64) ». */
  readonly surTitre: string;
  readonly accroche: string;
  readonly couverture: VisuelBrochure | null;
  readonly chiffresCles: readonly ChiffreCle[];
  readonly programme: readonly string[];
  readonly typologies: readonly TypologieBrochure[];
  readonly prixMoyen: string | null;
  readonly situation: readonly LigneInfo[];
  readonly equipements: readonly LigneInfo[];
  readonly sourceEquipements: string | null;
  readonly prestations: readonly string[];
  readonly galerie: readonly VisuelBrochure[];
  readonly contact: readonly string[];
  readonly mentions: readonly string[];
  readonly piedDePage: string;
  readonly colophon: string;
  readonly nomFichier: string;
  /** Côté INTERFACE seulement : ce qui manque pour une brochure complète. */
  readonly manques: readonly ManqueBrochure[];
  /** Côté INTERFACE seulement : superlatifs invérifiables trouvés dans les textes saisis. */
  readonly alertes: readonly string[];
}

const txt = (s: string | undefined | null): string | null => (s && s.trim() ? s.trim() : null);
const MENTION_NATURE: Readonly<Record<NatureImage, string>> = { rendu_fidele: 'Rendu du projet — non contractuel', inspiration_ia: 'Image d’inspiration — non contractuelle' };
const departement = (insee: string | null | undefined) => (insee ? (/^97/.test(insee) ? insee.slice(0, 3) : insee.slice(0, 2)) : null);
const listeFr = (l: readonly string[]) => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`);

export function modeleBrochure(d: DonneesProjet, editeLe: string, c: ComplementsBrochure = {}): ModeleBrochure {
  const manques: ManqueBrochure[] = [];
  const manque = (cle: string, libelle: string) => manques.push({ cle, libelle });
  const b = d.bilan;
  // MISSION-CARTE-3 : à défaut de bilan programme, le programme théorique d'une mission (M06).
  const prog = b?.programme ?? d.programme ?? null;
  const commune = d.parcelle?.commune ?? null;
  const dep = departement(d.parcelle?.insee);
  const nomSaisi = txt(c.nomProgramme);
  const nom = tf(nomSaisi ?? d.titre ?? (commune ? `Logements neufs à ${commune}` : 'Programme de logements neufs'));
  const nomGenerique = !nomSaisi && !d.titre;
  if (nomGenerique) manque('nom', 'le nom commercial du programme');
  if (!commune) manque('commune', 'la commune du programme');

  // Logements : nombre écrit par l'utilisateur, sinon estimation du moteur dite « environ ».
  const hNb = hyp(b, 'nombreLogements');
  const nbConfirme = !!hNb && hNb.provenance === 'utilisateur';
  const hRatio = hyp(b, 'ratioShabSdp');
  const shabEstimee = !hRatio || hRatio.provenance !== 'utilisateur';
  const typos = [...(c.typologies ?? [])].filter((t) => codeTypologie(t.code)).sort((a, z) => ORDRE_TYPO(a.code) - ORDRE_TYPO(z.code));
  const codes = [...new Set(typos.map((t) => codeTypologie(t.code)!))];
  const gamme = codes.length > 1 ? `du ${codes[0]} au ${codes[codes.length - 1]}` : codes.length === 1 ? `en ${codes[0]}` : null;
  const livraison = txt(c.livraison);

  // ── Accroche (faits connus seulement) ──
  const lieu = commune ? ` à ${commune}` : '';
  const accroche = tf(prog
    ? `${nbConfirme ? '' : 'Environ '}${prog.logements} logements neufs${gamme ? ` ${gamme}` : ''}${lieu}.`
    : `Logements neufs${gamme ? ` ${gamme}` : ''}${lieu}.`);

  // ── Chiffres clés ──
  const chiffres: ChiffreCle[] = [];
  if (prog) {
    chiffres.push({ valeur: tf(`${nbConfirme ? '' : 'env. '}${prog.logements}`), libelle: 'logements' });
    chiffres.push({ valeur: tf(`${shabEstimee ? 'env. ' : ''}${surf(Math.round(prog.shab_m2))}`), libelle: 'de surface habitable au total' });
  } else manque('programme', 'le programme (nombre de logements, surfaces)');
  if (codes.length) chiffres.push({ valeur: codes.length > 1 ? `${codes[0]} à ${codes[codes.length - 1]}` : codes[0], libelle: codes.length > 1 ? 'typologies' : 'typologie' });
  if (livraison) chiffres.push({ valeur: tf(livraison), libelle: 'livraison prévisionnelle' });
  else manque('livraison', 'la date de livraison prévisionnelle');

  // ── Le programme (texte) ──
  const programme: string[] = [];
  if (prog) {
    programme.push(tf(`${nomGenerique ? 'Programme résidentiel neuf' : `${nom} est un programme résidentiel neuf`} ${nbConfirme ? 'de' : 'd’environ'} ${prog.logements} logements${nbConfirme ? '' : ' (programmation en cours, à confirmer)'}${lieu ? `,${lieu}` : ''}${gamme ? `, ${gamme}` : ''}, pour une surface habitable totale ${shabEstimee ? 'estimée à environ' : 'de'} ${surf(Math.round(prog.shab_m2))}.`));
    if (prog.logements_lls > 0) programme.push(tf(`Le programme comprend ${prog.logements_libres} logement${prog.logements_libres > 1 ? 's' : ''} en accession et ${prog.logements_lls} logement${prog.logements_lls > 1 ? 's' : ''} locatif${prog.logements_lls > 1 ? 's' : ''} social${prog.logements_lls > 1 ? 'aux' : ''}.`));
  } else if (commune || gamme) programme.push(tf(`${nomGenerique ? 'Programme' : `${nom} :`} de logements neufs${lieu}${gamme ? `, ${gamme}` : ''}.`.replace(/^(.+?) : de/, '$1 : programme de')));
  programme.push(tf('Logements vendus en l’état futur d’achèvement (VEFA).'));
  if (livraison) programme.push(tf(`Livraison prévisionnelle : ${livraison}.`));

  // ── Typologies (cartes) et prix ──
  const typologies: TypologieBrochure[] = typos.map((t) => {
    const l: string[] = [];
    if (t.nombre) l.push(tf(`${t.nombre} logement${t.nombre > 1 ? 's' : ''}`));
    if (t.surfaceMinM2 && t.surfaceMaxM2 && t.surfaceMaxM2 !== t.surfaceMinM2) l.push(tf(`de ${grouper(t.surfaceMinM2, Number.isInteger(t.surfaceMinM2) ? 0 : 1)} à ${surf(t.surfaceMaxM2)} habitables`));
    else if (t.surfaceMinM2) l.push(tf(`${surf(t.surfaceMinM2)} habitables`));
    return { code: codeTypologie(t.code)!, lignes: l, prix: t.prixAPartirDeEur ? tf(`à partir de ${entier(t.prixAPartirDeEur)} €`) : null };
  });
  if (!typologies.length) manque('typologies', 'les typologies (T2, T3…) avec leurs surfaces');
  const hPrix = hyp(b, 'prixVenteEurM2'), hBase = hyp(b, 'basePrixVente');
  let prixMoyen: string | null = null;
  if (hPrix && hPrix.provenance === 'utilisateur' && typeof hPrix.valeur === 'number') {
    const base = hBase && hBase.provenance === 'utilisateur' ? `${hBase.valeur}` : 'TTC, base à confirmer';
    prixMoyen = tf(`Prix moyen indicatif : ${entier(hPrix.valeur)} € par m² habitable (${base}), hors frais de notaire et stationnement.`);
  }
  // Une grille de prix par typologie (saisie) l'emporte sur le prix moyen au m² du bilan : un seul affichage des prix.
  if (typologies.some((t) => t.prix)) prixMoyen = null;
  if (!prixMoyen && !typologies.some((t) => t.prix)) manque('prix', 'les prix de vente (à partir de… par typologie, ou prix moyen au m²)');

  // ── Situation ──
  const situation: LigneInfo[] = [];
  if (commune) situation.push({ libelle: 'Commune', valeur: tf(`${commune}${dep ? ` (${dep})` : ''}`) });
  const adresse = txt(c.adresse), quartier = txt(c.quartier);
  if (adresse) situation.push({ libelle: 'Adresse', valeur: tf(adresse) }); else manque('adresse', 'l’adresse du programme');
  if (quartier) situation.push({ libelle: 'Quartier', valeur: tf(quartier) }); else manque('quartier', 'une description du quartier');
  const eq = d.equipements ?? null;
  const equipements: LigneInfo[] = eq
    ? [...eq.plusProches].sort((a, z) => a.distanceM - z.distanceM).slice(0, 8).map((e) => ({
      libelle: tf(e.categorie),
      valeur: tf(`${e.nom ? `${e.nom} — ` : ''}${e.distanceM < 1000 ? `${Math.max(10, Math.round(e.distanceM / 10) * 10)} m` : `${grouper(Math.round(e.distanceM / 100) / 10, 1)} km`}`),
    }))
    : [];
  if (!equipements.length) manque('equipements', 'les équipements à proximité (demandez-les dans le chat : écoles, commerces, transports)');
  const sourceEquipements = equipements.length ? tf(`Équipements les plus proches par catégorie, distances à vol d’oiseau depuis le terrain. Source : ${eq!.source}${eq!.millesime ? `, ${eq!.millesime}` : ''} (inventaire annuel : une ouverture ou une fermeture récente peut manquer).`) : null;

  // ── Prestations ──
  const prestations = (c.prestations ?? []).map((p) => txt(p)).filter((p): p is string => !!p).map(tf);
  if (!prestations.length) manque('prestations', 'les prestations (matériaux, équipements, performances énergétiques)');

  // ── Visuels : rendu du projet en couverture, galerie avec la nature de chaque image ──
  const visuels: VisuelBrochure[] = d.visuels.slice(0, 7).map((i) => ({ id: i.id, media: i.media, nature: i.nature, legende: tf(i.legende), mention: MENTION_NATURE[i.nature] }));
  const couverture = visuels.find((v) => v.nature === 'rendu_fidele') ?? null;
  if (!couverture) manque('visuels', 'Visuels du projet : au moins un rendu du projet pour la couverture (demandez une perspective dans le chat)');
  const galerie = visuels.filter((v) => v !== couverture || visuels.length === 1).slice(0, 6);

  // ── Contact ──
  const ct = c.contact ?? {};
  const contact = [ct.nom, ct.adresse, ct.telephone ? `Tél. ${ct.telephone}` : undefined, ct.email, ct.site].map((x) => txt(x)).filter((x): x is string => !!x).map((x) => (/@|https?:|www\./.test(x) ? x.trim() : tf(x)));
  if (!contact.length) manque('contact', 'les coordonnées du commercialisateur (nom, téléphone, e-mail)');

  const saisis = [nomSaisi, adresse, quartier, livraison, ...prestations, ...(c.contact ? Object.values(c.contact) : [])].filter((x): x is string => typeof x === 'string');
  const alertes = [...new Set(saisis.map(superlatifDans).filter((x): x is string => !!x))].map((m) => `« ${m} » : superlatif invérifiable, à justifier ou à retirer avant diffusion.`);

  return {
    nom, commune,
    surTitre: tf(`Programme neuf${commune ? ` · ${commune}${dep ? ` (${dep})` : ''}` : ''}`),
    accroche, couverture, chiffresCles: chiffres, programme, typologies, prixMoyen, situation, equipements, sourceEquipements,
    prestations, galerie, contact, mentions: MENTIONS_BROCHURE.map(tf),
    piedDePage: tf(`${nom}${commune && !nom.includes(commune) ? ` · ${commune}` : ''} — document non contractuel`),
    colophon: tf(`Brochure établie le ${dateFr(editeLe)} avec Mimmoza, à partir des données du projet.`),
    nomFichier: `brochure-${nomFichierSur(nom)}-${editeLe.slice(0, 10)}`,
    manques, alertes,
  };
}

/** Phrase de l'INTERFACE (jamais dans le document) : ce qui manque, et comment compléter. */
export function recapitulatifBrochure(m: Pick<ModeleBrochure, 'manques' | 'alertes'>): string | null {
  if (!m.manques.length && !m.alertes.length) return null;
  const libelles = m.manques.map((x) => x.libelle.replace(/^Visuels du projet : /, ''));
  const base = m.manques.length
    ? `Brochure prête : les rubriques sans information sont masquées. Pour une brochure complète, il manque ${listeFr(libelles)}. Complétez-les avec « Compléter la brochure », puis téléchargez-la de nouveau.`
    : 'Brochure complète.';
  return [base, ...m.alertes].join(' ');
}

/** Brochure publique au format générique (textes, compatibilité) : aucune rubrique vide, aucun « non renseigné ». */
export function brochureDepuisProjet(d: DonneesProjet, editeLe: string, c: ComplementsBrochure = {}): DocumentExport {
  const m = modeleBrochure(d, editeLe, c);
  const sections: SectionDocument[] = [];
  const prog: ElementDocument[] = m.programme.map((t) => ({ type: 'paragraphe', texte: t }));
  if (m.chiffresCles.length) prog.unshift({ type: 'puces', items: m.chiffresCles.map((x) => `${x.valeur} ${x.libelle}`) });
  sections.push({ titre: 'Le programme', elements: prog });
  if (m.situation.length || m.equipements.length) {
    const s: ElementDocument[] = [];
    if (m.situation.length) s.push({ type: 'puces', items: m.situation.map((l) => `${l.libelle}${NB}: ${l.valeur}`) });
    if (m.equipements.length) s.push({ type: 'tableau', titre: 'À proximité', tete: ['Équipement', 'Le plus proche'], lignes: m.equipements.map((l) => [l.libelle, l.valeur]) });
    if (m.sourceEquipements) s.push({ type: 'paragraphe', ton: 'discret', texte: m.sourceEquipements });
    sections.push({ titre: 'Situation', elements: s });
  }
  if (m.typologies.length || m.prixMoyen) {
    const t: ElementDocument[] = [];
    if (m.typologies.length) t.push({ type: 'puces', items: m.typologies.map((x) => [x.code, ...x.lignes, ...(x.prix ? [x.prix] : [])].join(' · ')) });
    if (m.prixMoyen) t.push({ type: 'paragraphe', texte: m.prixMoyen });
    sections.push({ titre: 'Typologies et prix', elements: t });
  }
  if (m.prestations.length) sections.push({ titre: 'Prestations', elements: [{ type: 'puces', items: m.prestations }] });
  const vis = [...(m.couverture && !m.galerie.includes(m.couverture) ? [m.couverture] : []), ...m.galerie];
  if (vis.length) sections.push({ titre: 'Visuels', elements: vis.map((v) => ({ type: 'visuel', id: v.id, legende: `${v.legende} (${v.nature === 'rendu_fidele' ? 'rendu du projet' : 'image d’inspiration — non contractuelle'})`, media: v.media })) });
  if (m.contact.length) sections.push({ titre: 'Contact', elements: [{ type: 'puces', items: m.contact }] });
  sections.push({ titre: 'Mentions légales', elements: [{ type: 'puces', items: m.mentions, discret: true }] });
  return {
    sujet: 'Brochure commerciale', titre: m.nom, sousTitre: `${m.surTitre} — ${m.accroche}`, bandeau: ['Document non contractuel.'],
    sections, manques: m.manques.map((x) => x.libelle), mention: m.colophon, nomFichier: m.nomFichier,
  };
}
