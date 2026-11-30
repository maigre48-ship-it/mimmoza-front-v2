// src/lib/bim/livrablesBim.ts — BIM-10 (29/11/2026)
// ─────────────────────────────────────────────────────────────────────────────
// LIVRABLES BIM CONSERVÉS (logique PURE, testée) : IFC, DPGF / chiffrage Excel, dossier de plans (PDF / DXF) reçus du
// Studio avec le compte rendu d'une commande sont copiés dans le bucket PRIVÉ `bim-livrables`
// (`<utilisateur>/bim/<conversation>/<version>/<fichier>`, migration 20261129210000_bim10_livrables_bim.sql), listés
// par conversation (écran « BIM & coût des travaux » et carte du chat) et re-téléchargeables par lien signé demandé
// au clic — y compris dans une conversation rouverte. Version = horodatage + empreinte du chiffrage / du modèle.
// ─────────────────────────────────────────────────────────────────────────────

export const BUCKET_LIVRABLES_BIM = 'bim-livrables';
export const DUREE_LIEN_LIVRABLE_S = 3600;
export const CLE_LIVRABLES_COPIES = 'mimmoza.bim.livrables-copies.v1';

export type SorteLivrable = 'ifc' | 'dpgf' | 'plan-pdf' | 'plan-dxf' | 'plan-autre';
export const LIBELLES_SORTE: Readonly<Record<SorteLivrable, string>> = {
  ifc: 'Maquette BIM (IFC)', dpgf: 'DPGF / chiffrage (Excel)', 'plan-pdf': 'Plans (PDF)', 'plan-dxf': 'Plans (DXF)', 'plan-autre': 'Plans',
};
export const ORDRE_SORTES: readonly SorteLivrable[] = ['ifc', 'dpgf', 'plan-pdf', 'plan-dxf', 'plan-autre'];

const ext = (nom: string): string => (nom.toLowerCase().split('.').pop() ?? '');

/** Sorte d'un fichier reçu ; null : pas un livrable BIM (fiche de finitions, image…). `libelle` : libellé de la commande. */
export function sorteDuFichier(nom: string, libelle = ''): SorteLivrable | null {
  const e = ext(nom);
  if (e === 'ifc') return 'ifc';
  if (e === 'xlsx' || e === 'xls') return 'dpgf';
  const plans = /plan|architecte|dossier/i.test(`${libelle} ${nom}`);
  if (!plans) return null;
  return e === 'pdf' ? 'plan-pdf' : e === 'dxf' ? 'plan-dxf' : e === 'svg' ? 'plan-autre' : null;
}

export const MIMES_LIVRABLES: Readonly<Record<string, string>> = {
  ifc: 'application/x-step', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
  pdf: 'application/pdf', dxf: 'application/dxf', svg: 'image/svg+xml',
};
export const mimeDuLivrable = (nom: string): string => MIMES_LIVRABLES[ext(nom)] ?? 'application/octet-stream';

export function nomSur(nom: string): string {
  const s = nom.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);
  return s || 'fichier';
}
const segment = (v: string): string => v.replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 80) || 'x';

/** Dossier de version : `AAAAMMJJ-HHMMSS-<empreinte 12>` (UTC) ; empreinte absente → `sans-empreinte`. */
export function dossierVersion(date: Date, empreinte: string | null): string {
  const iso = date.toISOString();
  const h = `${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 19).replace(/:/g, '')}`;
  return `${h}-${empreinte ? segment(empreinte).slice(0, 12) : 'sans-empreinte'}`;
}
export function lireDossierVersion(v: string): { date: string | null; empreinte: string | null } {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(.+)$/.exec(v);
  if (!m) return { date: null, empreinte: null };
  return { date: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.000Z`, empreinte: m[7] === 'sans-empreinte' ? null : m[7]! };
}

export const prefixeConversation = (uid: string, conversationId: string): string => `${segment(uid)}/bim/${segment(conversationId)}`;
export const cheminLivrable = (uid: string, conversationId: string, version: string, nom: string): string => `${prefixeConversation(uid, conversationId)}/${version}/${nomSur(nom)}`;

export interface Livrable {
  readonly chemin: string; readonly nom: string; readonly sorte: SorteLivrable; readonly libelleSorte: string;
  readonly version: string; readonly empreinte: string | null; readonly date: string | null; readonly taille: number | null;
}
export interface EntreeStockage { readonly name: string; readonly created_at?: string | null; readonly metadata?: { readonly size?: number } | null }

/** Liste du stockage (un appel par dossier de version) → livrables, du plus récent au plus ancien, puis par sorte. */
export function livrablesDepuisListe(prefixe: string, versions: readonly { version: string; fichiers: readonly EntreeStockage[] }[]): Livrable[] {
  const res: Livrable[] = [];
  for (const v of versions) {
    const { date, empreinte } = lireDossierVersion(v.version);
    for (const f of v.fichiers) {
      if (!f.name || f.name.startsWith('.')) continue;
      const sorte = sorteDuFichier(f.name, 'plans') ?? null;
      if (!sorte) continue;
      res.push({ chemin: `${prefixe}/${v.version}/${f.name}`, nom: f.name, sorte, libelleSorte: LIBELLES_SORTE[sorte], version: v.version, empreinte,
        date: date ?? f.created_at ?? null, taille: typeof f.metadata?.size === 'number' ? f.metadata.size : null });
    }
  }
  return res.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || ORDRE_SORTES.indexOf(a.sorte) - ORDRE_SORTES.indexOf(b.sorte) || a.nom.localeCompare(b.nom));
}

/** Dernier livrable de chaque sorte (lien rapide « dernière maquette IFC »). */
export function derniersParSorte(l: readonly Livrable[]): Partial<Record<SorteLivrable, Livrable>> {
  const out: Partial<Record<SorteLivrable, Livrable>> = {};
  for (const x of l) if (!out[x.sorte]) out[x.sorte] = x;
  return out;
}

export function tailleTexte(octets: number | null): string {
  if (octets === null || !Number.isFinite(octets)) return '—';
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024).toLocaleString('fr-FR')} Ko`;
  return `${(octets / (1024 * 1024)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
}
export function dateTexte(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export interface FichierRecu { readonly nom: string; readonly url: string | null; readonly chemin: string | null }
export interface SuiviRecu { readonly requeteId: string; readonly libelle: string; readonly etat: string; readonly fichiers: readonly FichierRecu[] }
export interface ACopier { readonly cle: string; readonly requeteId: string; readonly nom: string; readonly sorte: SorteLivrable; readonly url: string | null; readonly cheminTransfert: string | null }

/** Fichiers des comptes rendus réussis à copier dans les livrables (une fois chacun : `cle` = requête + nom). */
export function fichiersACopier(suivis: readonly SuiviRecu[], deja: ReadonlySet<string>): ACopier[] {
  const out: ACopier[] = [];
  for (const s of suivis) {
    if (s.etat !== 'fait' || !s.requeteId) continue;
    for (const f of s.fichiers) {
      const sorte = sorteDuFichier(f.nom, s.libelle);
      const cle = `${s.requeteId}/${f.nom}`;
      if (!sorte || deja.has(cle) || (!f.url && !f.chemin)) continue;
      out.push({ cle, requeteId: s.requeteId, nom: f.nom, sorte, url: f.url, cheminTransfert: f.chemin });
    }
  }
  return out;
}

export function lireCopies(s: { getItem(k: string): string | null } | null): Set<string> {
  try { const v = JSON.parse(s?.getItem(CLE_LIVRABLES_COPIES) ?? '[]'); return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []); } catch { return new Set(); }
}
export function noterCopie(s: { getItem(k: string): string | null; setItem(k: string, v: string): void } | null, cle: string): void {
  if (!s) return;
  try { s.setItem(CLE_LIVRABLES_COPIES, JSON.stringify([...lireCopies(s), cle].slice(-400))); } catch { /* stockage plein */ }
}
