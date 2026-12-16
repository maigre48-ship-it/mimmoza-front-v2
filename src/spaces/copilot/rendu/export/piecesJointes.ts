// src/spaces/copilot/rendu/export/piecesJointes.ts
// BANQUE-PJ-1 (audit BANQUE-1, bloc J, lot BANQUE-008) — PIÈCES JOINTES du dossier banque : les fichiers que le banquier
// attend avec le dossier (promesse ou compromis, arrêté de PC, constat d'affichage, attestation de non-recours, Kbis,
// statuts, liasses fiscales, attestation de GFA, état des réservations, notice descriptive, plans).
// Décision d'Albé du 08/12/2026 (D-3) : stockage dans le NAVIGATEUR seul, rien sur le serveur. Le stockage réel
// (IndexedDB, par conversation) est dans piecesJointesIndexedDb.ts ; ce module ne connaît que l'interface
// `StockagePiecesJointes` (une implémentation en mémoire sert aux tests et de repli sans IndexedDB).
// Module sans état global : validation, empreinte SHA-256 (Web Crypto), liste des pièces attendues, table des annexes.
// Mimmoza ne lit pas le contenu des pièces et n'en vérifie ni l'authenticité ni la validité : il les range, les date,
// en calcule l'empreinte et les remet au banquier sans modification.
import type { DocumentExport, SectionDocument } from './documentExport';
import { nomFichierSur } from './documentExport';

/**
 * RÉGLAGE — taille maximale d'UNE pièce jointe, en Mo (1 Mo = 1 048 576 octets, comme l'explorateur Windows). 20 Mo
 * couvre un acte ou une liasse numérisés en 200 dpi ; au-delà, le fichier est refusé avec un message (rien n'est tronqué).
 * Pour changer la limite : modifier cette constante (aucun autre endroit à toucher ; les messages la reprennent).
 */
export const TAILLE_MAX_PIECE_JOINTE_MO = 20;
/**
 * RÉGLAGE — total des pièces jointes d'UNE conversation, en Mo. L'export « Dossier complet » assemble l'archive en
 * mémoire : 150 Mo reste supportable par un navigateur courant. Même règle de modification.
 */
export const TAILLE_MAX_TOTALE_PIECES_MO = 150;
const MO = 1024 * 1024;
export const TAILLE_MAX_PIECE_JOINTE_OCTETS = TAILLE_MAX_PIECE_JOINTE_MO * MO;
export const TAILLE_MAX_TOTALE_PIECES_OCTETS = TAILLE_MAX_TOTALE_PIECES_MO * MO;

/** Phrase affichée à l'écran (exigence du lot). */
export const PHRASE_STOCKAGE_NAVIGATEUR = 'Ces fichiers restent dans ce navigateur.';
/** Complément honnête : le navigateur peut effacer ses données (nettoyage, autre appareil, navigation privée). */
export const PHRASE_LIMITE_NAVIGATEUR = 'Ils ne sont envoyés à aucun serveur et ne sont pas disponibles sur un autre appareil ; ils disparaissent si les données du site sont effacées.';

export type TypePieceJointe =
  | 'promesse_compromis' | 'arrete_pc' | 'constat_affichage' | 'attestation_non_recours' | 'kbis' | 'statuts'
  | 'liasses_fiscales' | 'attestation_gfa' | 'etat_reservations' | 'notice_descriptive' | 'plans' | 'autre';

export interface DefinitionPieceJointe {
  readonly type: TypePieceJointe;
  readonly libelle: string;
  /** Plusieurs fichiers possibles (ex. liasses de 3 exercices) ; sinon, en ajouter un remplace le précédent. */
  readonly multiple: boolean;
  /** Pièce attendue par le banquier (comptée « jointe / non jointe ») ; « Autre pièce » ne l'est pas. */
  readonly attendue: boolean;
}

/** Liste typée des pièces, dans l'ordre de la table des annexes. */
export const TYPES_PIECES_JOINTES: readonly DefinitionPieceJointe[] = [
  { type: 'promesse_compromis', libelle: 'Promesse ou compromis de vente', multiple: false, attendue: true },
  { type: 'arrete_pc', libelle: 'Arrêté de permis de construire', multiple: false, attendue: true },
  { type: 'constat_affichage', libelle: 'Constat d’affichage du permis', multiple: true, attendue: true },
  { type: 'attestation_non_recours', libelle: 'Attestation de non-recours', multiple: true, attendue: true },
  { type: 'kbis', libelle: 'Extrait Kbis', multiple: true, attendue: true },
  { type: 'statuts', libelle: 'Statuts', multiple: true, attendue: true },
  { type: 'liasses_fiscales', libelle: 'Liasses fiscales', multiple: true, attendue: true },
  { type: 'attestation_gfa', libelle: 'Attestation de garantie financière d’achèvement (GFA)', multiple: false, attendue: true },
  { type: 'etat_reservations', libelle: 'État des réservations', multiple: false, attendue: true },
  { type: 'notice_descriptive', libelle: 'Notice descriptive', multiple: false, attendue: true },
  { type: 'plans', libelle: 'Plans', multiple: true, attendue: true },
  { type: 'autre', libelle: 'Autre pièce', multiple: true, attendue: false },
];
const DEF = new Map(TYPES_PIECES_JOINTES.map((t) => [t.type, t]));
export const definitionPieceJointe = (t: TypePieceJointe): DefinitionPieceJointe => DEF.get(t)!;
export const estTypePieceJointe = (v: unknown): v is TypePieceJointe => typeof v === 'string' && DEF.has(v as TypePieceJointe);
export const TYPES_ATTENDUS: readonly DefinitionPieceJointe[] = TYPES_PIECES_JOINTES.filter((t) => t.attendue);

export type FormatPieceJointe = 'pdf' | 'jpeg' | 'png';
const MIME: Readonly<Record<FormatPieceJointe, string>> = { pdf: 'application/pdf', jpeg: 'image/jpeg', png: 'image/png' };
const EXTENSION: Readonly<Record<FormatPieceJointe, string>> = { pdf: '.pdf', jpeg: '.jpg', png: '.png' };
/** Valeur de l'attribut `accept` du champ fichier. */
export const ACCEPT_PIECES_JOINTES = 'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png';

/** Métadonnées d'une pièce jointe (le contenu est stocké à part). */
export interface PieceJointe {
  readonly id: string;
  readonly type: TypePieceJointe;
  /** Nom du fichier tel que choisi par l'utilisateur. */
  readonly nom: string;
  readonly format: FormatPieceJointe;
  readonly mime: string;
  /** Taille en octets. */
  readonly taille: number;
  /** SHA-256 du fichier, 64 caractères hexadécimaux minuscules. */
  readonly empreinteSha256: string;
  /** Horodatage de l'ajout (ISO 8601, UTC). */
  readonly jointeLe: string;
}

/** Fichier reçu de l'interface : taille connue AVANT lecture (un fichier trop gros n'est jamais lu). */
export interface FichierRecu {
  readonly nom: string;
  readonly taille: number;
  readonly lire: () => Promise<Uint8Array>;
}

/* ─────────── Formats lisibles ─────────── */

const nombreFr = (n: number, decimales: number): string => n.toFixed(decimales).replace('.', ',');
export function tailleLisible(octets: number): string {
  if (!Number.isFinite(octets) || octets < 0) return '—';
  if (octets < 1024) return `${octets} octet${octets > 1 ? 's' : ''}`;
  if (octets < MO) return `${Math.max(1, Math.round(octets / 1024))} ko`;
  return `${nombreFr(octets / MO, 1)} Mo`;
}
const FORMAT_HORODATAGE = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** « 08/12/2026 à 21 h 14 » (heure de Paris). */
export function horodatageLisible(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = Object.fromEntries(FORMAT_HORODATAGE.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} à ${p.hour} h ${p.minute}`;
}
/** Empreinte courte affichée et imprimée : 16 premiers caractères. */
export const empreinteCourte = (sha: string): string => sha.slice(0, 16);

/* ─────────── Validation ─────────── */

/** Format reconnu par la SIGNATURE du fichier (pas par son extension ni son type déclaré), null sinon. */
export function formatDepuisOctets(o: Uint8Array): FormatPieceJointe | null {
  if (o.length >= 3 && o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return 'jpeg';
  if (o.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => o[i] === b)) return 'png';
  // « %PDF- » doit figurer dans le premier kilo-octet (tolérance prévue par la spécification PDF).
  const fin = Math.min(o.length - 5, 1024);
  for (let i = 0; i < fin; i++) if (o[i] === 0x25 && o[i + 1] === 0x50 && o[i + 2] === 0x44 && o[i + 3] === 0x46 && o[i + 4] === 0x2d) return 'pdf';
  return null;
}

/** Contrôle de la taille AVANT lecture : message de refus, ou null si acceptable. */
export function refusTaille(nom: string, taille: number): string | null {
  if (!Number.isFinite(taille) || taille <= 0) return `Le fichier « ${nom} » est vide : il n’a pas été joint.`;
  if (taille > TAILLE_MAX_PIECE_JOINTE_OCTETS) {
    return `Le fichier « ${nom} » pèse ${tailleLisible(taille)}, au-delà de la limite de ${TAILLE_MAX_PIECE_JOINTE_MO} Mo par pièce : il n’a pas été joint. Réduisez-le (PDF compressé, numérisation en 200 dpi) ou découpez-le en plusieurs fichiers.`;
  }
  return null;
}

/* ─────────── Empreinte ─────────── */

/** SHA-256 en hexadécimal (Web Crypto). Lève une erreur si le navigateur ne l'offre pas (page non sécurisée en http). */
export async function empreinteSha256(octets: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('Web Crypto indisponible');
  const copie = new Uint8Array(octets.byteLength); copie.set(octets); // ArrayBuffer propre (pas de vue partielle)
  const h = new Uint8Array(await subtle.digest('SHA-256', copie.buffer));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}

/* ─────────── Stockage (interface) ─────────── */

/** Stockage des pièces d'une conversation. Toute méthode peut échouer (rejet) : l'appelant le dit à l'écran. */
export interface StockagePiecesJointes {
  readonly nature: 'indexeddb' | 'memoire';
  lister(conversation: string): Promise<PieceJointe[]>;
  lireContenu(conversation: string, id: string): Promise<Uint8Array | null>;
  /** Écrit la pièce ET son contenu (ensemble ou pas du tout). */
  enregistrer(conversation: string, piece: PieceJointe, contenu: Uint8Array): Promise<void>;
  retirer(conversation: string, id: string): Promise<void>;
}

/** Implémentation en mémoire (tests ; repli de session quand IndexedDB est indisponible). */
export function stockageMemoire(): StockagePiecesJointes {
  const parConversation = new Map<string, Map<string, { piece: PieceJointe; contenu: Uint8Array }>>();
  const de = (c: string) => { let m = parConversation.get(c); if (!m) { m = new Map(); parConversation.set(c, m); } return m; };
  return {
    nature: 'memoire',
    lister: async (c) => [...de(c).values()].map((x) => x.piece),
    lireContenu: async (c, id) => { const x = de(c).get(id); return x ? x.contenu.slice() : null; },
    enregistrer: async (c, piece, contenu) => { de(c).set(piece.id, { piece, contenu: contenu.slice() }); },
    retirer: async (c, id) => { de(c).delete(id); },
  };
}

/** Clé de stockage par conversation (même principe que les pièces déclarées : id du premier message). */
export const clePiecesJointesConversation = (messages: readonly { readonly id?: string | null }[]): string =>
  `mimmoza.banque.pj.v1:${messages.find((m) => m.id)?.id ?? 'conversation'}`;

/** Ordre stable : ordre des types, puis date d'ajout, puis nom. */
export function trierPieces(pieces: readonly PieceJointe[]): PieceJointe[] {
  const rang = new Map(TYPES_PIECES_JOINTES.map((t, i) => [t.type, i]));
  return [...pieces].sort((a, b) => (rang.get(a.type)! - rang.get(b.type)!) || a.jointeLe.localeCompare(b.jointeLe) || a.nom.localeCompare(b.nom, 'fr'));
}

/* ─────────── Opérations ─────────── */

export type ResultatPieceJointe =
  | { readonly ok: true; readonly pieces: PieceJointe[]; readonly message: string }
  | { readonly ok: false; readonly pieces: PieceJointe[]; readonly erreur: string };

const listerSur = async (s: StockagePiecesJointes, c: string): Promise<PieceJointe[] | null> => { try { return trierPieces(await s.lister(c)); } catch { return null; } };
const ERREUR_LECTURE_STOCKAGE = 'Le stockage du navigateur n’a pas pu être lu : aucune modification n’a été faite.';

/**
 * Joint un fichier (ajout ; remplacement si `remplaceId`, ou si le type n'admet qu'un fichier et en a déjà un).
 * Ordre sûr : la nouvelle pièce est ÉCRITE avant que l'ancienne soit retirée ; un échec d'écriture laisse l'état intact.
 */
export async function joindreFichier(
  stockage: StockagePiecesJointes, conversation: string, type: TypePieceJointe, fichier: FichierRecu, maintenantIso: string, remplaceId: string | null = null,
): Promise<ResultatPieceJointe> {
  const actuelles = await listerSur(stockage, conversation);
  if (!actuelles) return { ok: false, pieces: [], erreur: ERREUR_LECTURE_STOCKAGE };
  const echec = (erreur: string): ResultatPieceJointe => ({ ok: false, pieces: actuelles, erreur });
  if (!estTypePieceJointe(type)) return echec('Type de pièce inconnu : rien n’a été joint.');
  const tropGros = refusTaille(fichier.nom, fichier.taille);
  if (tropGros) return echec(tropGros);
  let octets: Uint8Array;
  try { octets = await fichier.lire(); } catch { return echec(`Le fichier « ${fichier.nom} » n’a pas pu être lu : il n’a pas été joint.`); }
  const relu = refusTaille(fichier.nom, octets.byteLength); // taille réelle (la taille annoncée peut mentir)
  if (relu) return echec(relu);
  const format = formatDepuisOctets(octets);
  if (!format) return echec(`Le fichier « ${fichier.nom} » n’est ni un PDF, ni une image JPEG ou PNG : il n’a pas été joint.`);
  let empreinte: string;
  try { empreinte = await empreinteSha256(octets); } catch {
    return echec('Ce navigateur ne permet pas de calculer l’empreinte SHA-256 (page non sécurisée ?) : le fichier n’a pas été joint.');
  }
  const def = definitionPieceJointe(type);
  const remplacee = remplaceId ? actuelles.find((p) => p.id === remplaceId) ?? null
    : (!def.multiple ? actuelles.find((p) => p.type === type) ?? null : null);
  if (remplaceId && !remplacee) return echec('La pièce à remplacer n’existe plus : rien n’a été modifié.');
  const doublon = actuelles.find((p) => p.type === type && p.empreinteSha256 === empreinte && p.id !== remplacee?.id);
  if (doublon) return echec(`Ce fichier est déjà joint (« ${doublon.nom} », même empreinte) : il n’a pas été ajouté une seconde fois.`);
  const total = actuelles.reduce((s, p) => s + (p.id === remplacee?.id ? 0 : p.taille), 0) + octets.byteLength;
  if (total > TAILLE_MAX_TOTALE_PIECES_OCTETS) {
    return echec(`Avec « ${fichier.nom} », les pièces jointes de ce projet pèseraient ${tailleLisible(total)}, au-delà de la limite totale de ${TAILLE_MAX_TOTALE_PIECES_MO} Mo : il n’a pas été joint.`);
  }
  const piece: PieceJointe = {
    id: `${empreinte.slice(0, 16)}-${Date.parse(maintenantIso) || 0}`, type: remplacee?.type ?? type, nom: fichier.nom.trim() || `piece${EXTENSION[format]}`,
    format, mime: MIME[format], taille: octets.byteLength, empreinteSha256: empreinte, jointeLe: maintenantIso,
  };
  try { await stockage.enregistrer(conversation, piece, octets); } catch {
    return echec(`Le navigateur n’a pas pu enregistrer « ${fichier.nom} » (espace de stockage plein ou refusé) : il n’a pas été joint${remplacee ? ` ; « ${remplacee.nom} » reste jointe` : ''}.`);
  }
  let message = remplacee ? `« ${remplacee.nom} » remplacée par « ${piece.nom} ».` : `« ${piece.nom} » jointe.`;
  if (remplacee) {
    try { await stockage.retirer(conversation, remplacee.id); } catch { message = `« ${piece.nom} » jointe, mais « ${remplacee.nom} » n’a pas pu être retirée : les deux sont jointes.`; }
  }
  return { ok: true, pieces: (await listerSur(stockage, conversation)) ?? trierPieces([...actuelles.filter((p) => p.id !== remplacee?.id), piece]), message };
}

export async function retirerPiece(stockage: StockagePiecesJointes, conversation: string, id: string): Promise<ResultatPieceJointe> {
  const actuelles = await listerSur(stockage, conversation);
  if (!actuelles) return { ok: false, pieces: [], erreur: ERREUR_LECTURE_STOCKAGE };
  const p = actuelles.find((x) => x.id === id);
  if (!p) return { ok: false, pieces: actuelles, erreur: 'Cette pièce n’est plus jointe.' };
  try { await stockage.retirer(conversation, id); } catch { return { ok: false, pieces: actuelles, erreur: `« ${p.nom} » n’a pas pu être retirée : elle reste jointe.` }; }
  return { ok: true, pieces: (await listerSur(stockage, conversation)) ?? actuelles.filter((x) => x.id !== id), message: `« ${p.nom} » retirée.` };
}

/* ─────────── État des pièces attendues ─────────── */

export interface LigneEtatPieceJointe { readonly definition: DefinitionPieceJointe; readonly pieces: readonly PieceJointe[]; readonly jointe: boolean }
export interface EtatPiecesJointes { readonly lignes: readonly LigneEtatPieceJointe[]; readonly jointes: number; readonly attendues: number; readonly texte: string; readonly nonJointes: readonly string[] }

export function etatPiecesJointes(pieces: readonly PieceJointe[]): EtatPiecesJointes {
  const lignes = TYPES_PIECES_JOINTES.map((definition) => {
    const p = trierPieces(pieces.filter((x) => x.type === definition.type));
    return { definition, pieces: p, jointe: p.length > 0 };
  });
  const attendues = lignes.filter((l) => l.definition.attendue);
  const jointes = attendues.filter((l) => l.jointe).length;
  const texte = `${jointes} pièce${jointes > 1 ? 's' : ''} attendue${jointes > 1 ? 's' : ''} jointe${jointes > 1 ? 's' : ''} sur ${attendues.length}`;
  return { lignes, jointes, attendues: attendues.length, texte, nonJointes: attendues.filter((l) => !l.jointe).map((l) => l.definition.libelle) };
}

/* ─────────── Table des annexes ─────────── */

export interface LigneAnnexe {
  readonly numero: number;
  /** Id de la pièce dans le stockage. */
  readonly id: string;
  readonly type: TypePieceJointe;
  readonly libelleType: string;
  readonly nom: string;
  /** Nom du fichier dans l'archive du dossier complet (« annexe-01-… »), unique. */
  readonly nomArchive: string;
  readonly jointeLe: string;
  readonly dateLisible: string;
  readonly taille: number;
  readonly tailleLisible: string;
  readonly empreinteSha256: string;
  readonly empreinteCourte: string;
}

/**
 * BANQUE-DECISIONS-1 — partie « nom du fichier » d'une annexe : type de pièce puis nom donné par l'utilisateur, sans
 * répéter les mots du type déjà en tête du nom (« promesse-compromis » + « compromis-FICTIF » → « promesse-compromis-FICTIF »,
 * et non « promesse-compromis-compromis-FICTIF »). Comparaison sans casse ni accents. Pure.
 */
export function segmentNomAnnexe(type: TypePieceJointe, nomFichier: string): string {
  const mots = (s: string) => nomFichierSur(s).split('-').filter(Boolean);
  const t = mots(type.replace(/_/g, '-')), b = mots(nomFichier.replace(/\.[A-Za-z0-9]{1,5}$/, ''));
  const egal = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
  let commun = 0;
  for (let k = Math.min(t.length, b.length); k > 0; k--) {
    if (t.slice(t.length - k).every((m, j) => egal(m, b[j]))) { commun = k; break; }
  }
  return [...t, ...b.slice(commun)].join('-');
}

/** Liste numérotée des pièces jointes (ordre des types, puis date). Pure. */
export function tableDesAnnexes(pieces: readonly PieceJointe[]): LigneAnnexe[] {
  return trierPieces(pieces).map((p, i) => {
    const numero = i + 1;
    return {
      numero, id: p.id, type: p.type, libelleType: definitionPieceJointe(p.type).libelle, nom: p.nom,
      nomArchive: `annexe-${String(numero).padStart(2, '0')}-${segmentNomAnnexe(p.type, p.nom)}${EXTENSION[p.format]}`,
      jointeLe: p.jointeLe, dateLisible: horodatageLisible(p.jointeLe), taille: p.taille, tailleLisible: tailleLisible(p.taille),
      empreinteSha256: p.empreinteSha256, empreinteCourte: empreinteCourte(p.empreinteSha256),
    };
  });
}

export const TITRE_SECTION_PIECES_JOINTES = 'Table des annexes — pièces jointes';
export const TETE_TABLE_ANNEXES: readonly string[] = ['N°', 'Pièce', 'Fichier', 'Jointe le', 'Taille', 'Empreinte SHA-256 (début)'];
export const NOTE_EMPREINTES = 'Les pièces sont remises en fichiers séparés, nommés « annexe-NN-… », sans modification. L’empreinte SHA-256, calculée dans le navigateur au moment de l’ajout, permet de vérifier qu’un fichier reçu est identique au fichier joint ; l’empreinte complète figure dans « empreintes-sha256.txt ». Mimmoza ne lit pas le contenu des pièces et n’en vérifie ni l’authenticité ni la validité.';

/** Section « Table des annexes » à placer en fin de dossier (rendue par les moteurs PDF et Word existants). */
export function sectionTableDesAnnexes(table: readonly LigneAnnexe[], nonJointes: readonly string[]): SectionDocument {
  return {
    titre: TITRE_SECTION_PIECES_JOINTES,
    elements: [
      table.length
        ? { type: 'tableau', tete: TETE_TABLE_ANNEXES, lignes: table.map((l) => [`Annexe ${l.numero}`, l.libelleType, l.nom, l.dateLisible, l.tailleLisible, l.empreinteCourte]) }
        : { type: 'paragraphe', texte: 'Aucune pièce jointe à ce dossier.' },
      ...(table.length ? [{ type: 'paragraphe', ton: 'discret', texte: NOTE_EMPREINTES } as const] : []),
      ...(nonJointes.length ? [{ type: 'paragraphe', ton: 'fort', texte: 'Pièces attendues non jointes :' } as const, { type: 'puces', items: nonJointes } as const] : []),
    ],
  };
}

/** Document autonome « Table des annexes » (fichier séparé de l'archive). */
export function documentTableDesAnnexes(table: readonly LigneAnnexe[], nonJointes: readonly string[], titreDossier: string, editeLe: string): DocumentExport {
  return {
    sujet: 'Table des annexes', titre: `Table des annexes — ${titreDossier}`,
    sousTitre: `Pièces jointes au dossier · Édition du ${editeLe.slice(8, 10)}/${editeLe.slice(5, 7)}/${editeLe.slice(0, 4)}`,
    bandeau: [`${table.length} pièce${table.length > 1 ? 's' : ''} jointe${table.length > 1 ? 's' : ''}.`],
    sections: [sectionTableDesAnnexes(table, nonJointes)], manques: [],
    mention: 'Pièces fournies par le porteur de projet et remises telles quelles ; Mimmoza n’en vérifie ni l’authenticité ni la validité.',
    nomFichier: 'table-des-annexes',
  };
}

/** Fichier « empreintes-sha256.txt » au format de `sha256sum` (vérifiable par `sha256sum -c` ou `Get-FileHash`). */
export const texteEmpreintes = (lignes: readonly { readonly nom: string; readonly empreinteSha256: string }[]): string =>
  lignes.map((l) => `${l.empreinteSha256}  ${l.nom}`).join('\n') + '\n';
