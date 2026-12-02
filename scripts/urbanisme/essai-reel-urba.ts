// scripts/urbanisme/essai-reel-urba.ts
// =============================================================
// URBA-2 — REJEU HORS LIGNE de la synthèse d'urbanisme sur les réponses RÉELLES collectées par
// scripts/urbanisme/collecter-reel.mjs (dossier C:\Users\maigr\Dev\_urba-reel\<idu>\).
//
// Pour chaque parcelle : texte des PDF (règlement, OAP) extrait page par page avec pdfjs-dist (déjà dans
// node_modules : AUCUNE installation) et mis en cache à côté (<nom>.pages.json) ; puis le pipeline d'URBA-1/URBA-2
// (lecture ciblée de plu-reglement-v1, extraction des règles, fiche des risques, graphiques, OAP, procédures,
// voirie, enveloppe, enveloppe Studio) via _shared/urbanisme/rejeu.ts → construireSynthese. Aucun réseau, aucun
// modèle, aucune base.
//
// Sorties : <idu>\synthese.json, <idu>\synthese.md (document exportable), et <dossier>\essai-reel-bilan.md.
//
// Lancement (PowerShell, depuis le worktree) :
//   $S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
//   node --experimental-transform-types --no-warnings --import $S scripts/urbanisme/essai-reel-urba.ts
//   … --dossier C:\Users\maigr\Dev\_urba-reel --seulement 64065000AP0350,92064000AH0545 --zone UCa
// =============================================================

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construireSynthese, documentMarkdown, type SyntheseUrbanisme } from '../../supabase/functions/_shared/urbanisme/synthese.ts';
import { entreeDepuisDossier, type DossierCollecte } from '../../supabase/functions/_shared/urbanisme/rejeu.ts';

const ICI = dirname(fileURLToPath(import.meta.url));
const DOSSIER_DEFAUT = resolve(ICI, '..', '..', '..', '_urba-reel');

function args(argv: string[]) {
  const a: { dossier: string; seulement: string[] | null; zone: string | null; sansPdf: boolean } = { dossier: DOSSIER_DEFAUT, seulement: null, zone: null, sansPdf: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dossier') a.dossier = resolve(argv[++i]);
    else if (argv[i] === '--seulement') a.seulement = argv[++i].split(',').map((x) => x.trim());
    else if (argv[i] === '--zone') a.zone = argv[++i];
    else if (argv[i] === '--sans-pdf') a.sansPdf = true;
  }
  return a;
}

type ItemTexte = { str?: string; hasEOL?: boolean; transform?: number[] };
/** Identique à _shared/documents/extractionPdf.ts (texteDesItems) — ce module-là importe unpdf (npm:), absent ici. */
function texteDesItems(items: readonly ItemTexte[]): string {
  let t = '';
  let dernierY: number | undefined;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const y = Array.isArray(it.transform) ? it.transform[5] : undefined;
    if (dernierY !== undefined && y !== undefined && y !== dernierY && !t.endsWith('\n')) t += '\n';
    t += it.str;
    if (it.hasEOL) t += '\n';
    if (y !== undefined) dernierY = y;
  }
  return t.replace(/[ \t]+\n/g, '\n').trim();
}

/**
 * pdfjs-dist 6 attend `DOMMatrix` (fourni dans un navigateur, ou par @napi-rs/canvas sous Node). Sans lui, l'extraction
 * de TEXTE échoue alors qu'elle n'en a besoin que pour composer des transformations 2D : forme minimale ici, posée
 * seulement si l'environnement n'en fournit pas (aucun rendu n'est fait).
 */
function assurerDomMatrix(): void {
  const g = globalThis as unknown as { DOMMatrix?: unknown };
  if (typeof g.DOMMatrix !== 'undefined') return;
  class Matrice2D {
    a = 1; b = 0; c = 0; d = 1; e = 0; f = 0;
    constructor(init?: number[]) { if (Array.isArray(init) && init.length >= 6) [this.a, this.b, this.c, this.d, this.e, this.f] = init; }
    multiplySelf(m: Matrice2D): this { const { a, b, c, d, e, f } = this; this.a = a * m.a + c * m.b; this.b = b * m.a + d * m.b; this.c = a * m.c + c * m.d; this.d = b * m.c + d * m.d; this.e = a * m.e + c * m.f + e; this.f = b * m.e + d * m.f + f; return this; }
    preMultiplySelf(m: Matrice2D): this { const t = new Matrice2D([m.a, m.b, m.c, m.d, m.e, m.f]).multiplySelf(this); [this.a, this.b, this.c, this.d, this.e, this.f] = [t.a, t.b, t.c, t.d, t.e, t.f]; return this; }
    translate(x = 0, y = 0): Matrice2D { return new Matrice2D([this.a, this.b, this.c, this.d, this.e, this.f]).multiplySelf(new Matrice2D([1, 0, 0, 1, x, y])); }
    scale(x = 1, y = x): Matrice2D { return new Matrice2D([this.a, this.b, this.c, this.d, this.e, this.f]).multiplySelf(new Matrice2D([x, 0, 0, y, 0, 0])); }
    invertSelf(): this { const { a, b, c, d, e, f } = this; const det = a * d - b * c; [this.a, this.b, this.c, this.d, this.e, this.f] = [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]; return this; }
  }
  g.DOMMatrix = Matrice2D;
}

async function pagesDuPdf(fichier: string): Promise<string[]> {
  const cache = fichier.replace(/\.pdf$/i, '.pages.json');
  if (existsSync(cache)) return JSON.parse(readFileSync(cache, 'utf8')) as string[];
  // pdfjs-dist (build « legacy » pour Node), présent dans node_modules du site.
  assurerDomMatrix();
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as { getDocument: (o: Record<string, unknown>) => { promise: Promise<{ numPages: number; getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: ItemTexte[] }> }> }>; destroy: () => Promise<void> } };
  const tache = pdfjs.getDocument({ data: new Uint8Array(readFileSync(fichier)), isEvalSupported: false, useSystemFonts: false, verbosity: 0 });
  const pages: string[] = [];
  try {
    const doc = await tache.promise;
    for (let n = 1; n <= doc.numPages; n++) pages.push(texteDesItems((await (await doc.getPage(n)).getTextContent()).items).slice(0, 60_000));
  } finally { await tache.destroy(); }
  writeFileSync(cache, JSON.stringify(pages));
  return pages;
}

async function chargerDossier(rep: string, sansPdf: boolean): Promise<DossierCollecte> {
  const manifeste = JSON.parse(readFileSync(join(rep, 'manifest.json'), 'utf8')) as Record<string, unknown>;
  const json: Record<string, unknown> = {};
  const pdf: Record<string, string[]> = {};
  for (const r of (manifeste.reponses ?? []) as Array<Record<string, unknown>>) {
    const f = typeof r.fichier === 'string' ? join(rep, r.fichier) : null;
    if (!f || !existsSync(f)) continue;
    if (f.endsWith('.json')) json[String(r.nom)] = JSON.parse(readFileSync(f, 'utf8'));
    else if (f.endsWith('.pdf')) {
      const cache = f.replace(/\.pdf$/i, '.pages.json');
      if (sansPdf && !existsSync(cache)) continue;
      try { pdf[String(r.nom)] = await pagesDuPdf(f); } catch (e) { console.warn(`  ⚠ ${r.nom} : PDF illisible (${e instanceof Error ? e.message : String(e)})`); }
    }
  }
  return { manifeste, json, pdf };
}

function ligneBilan(idu: string, cle: string, s: SyntheseUrbanisme, ecarts: string[]): string {
  const v = s.enveloppe;
  const regles = s.regles.map((r) => `${r.cle.replace(/_m$|_pct$|_max$/, '')}=${r.valeur ?? r.valeurs.map((x) => x.valeur).join('/') ?? '?'}${r.statut !== 'extraite' ? `(${r.statut})` : ''}`).join(' ');
  return `| ${cle} | ${idu} | ${s.document.type} ${s.document.idurba ?? ''} | ${s.zone.code ?? '—'} | ${s.lecture_reglement.statut} | ${s.statut_global} | ${s.regles.length} : ${regles || '—'} | ${s.contraintes_graphiques.length} (${s.contraintes_graphiques.filter((g) => g.statut === 'valeur_lue').length} valeur(s)) | ${s.oap.length} | ${s.procedures.statut}${s.procedures.en_cours.length ? `, ${s.procedures.en_cours.length} en cours` : ''} | ${s.voirie.statut}${s.voirie.facades.length ? ` (${s.voirie.facades.length})` : ''} | ${v ? `${v.statut} : ${v.emprise_max_m2 ?? '—'} m², ${v.hauteur_max_m ?? '—'} m, SDP ${v.surface_plancher_brute_m2 ?? '—'}` : '—'} | ${s.risques.filter((x) => x.statut === 'constate').map((x) => x.sujet).join(', ') || '—'} | ${s.non_resolues.length} | ${ecarts.length} |`;
}

async function principal() {
  const a = args(process.argv.slice(2));
  if (!existsSync(a.dossier)) { console.error(`Dossier absent : ${a.dossier} — lancer d'abord scripts/urbanisme/collecter-reel.mjs sur le PC.`); process.exit(2); }
  const reps = readdirSync(a.dossier, { withFileTypes: true }).filter((x) => x.isDirectory() && existsSync(join(a.dossier, x.name, 'manifest.json'))).map((x) => x.name)
    .filter((x) => !a.seulement || a.seulement.includes(x));
  if (!reps.length) { console.error('Aucune parcelle collectée dans le dossier.'); process.exit(2); }
  const lignes: string[] = [];
  const resume: Array<Record<string, unknown>> = [];
  for (const idu of reps) {
    const rep = join(a.dossier, idu);
    console.log(`\n=== ${idu}`);
    const d = await chargerDossier(rep, a.sansPdf);
    if (d.manifeste.statut !== 'collectee') { console.log(`  collecte incomplète (${String(d.manifeste.statut)}) : ignorée`); continue; }
    const { entree, ecarts } = entreeDepuisDossier(d, { zoneUtilisateur: a.zone });
    const s = construireSynthese(entree);
    writeFileSync(join(rep, 'synthese.json'), JSON.stringify({ synthese: s, ecarts_au_chemin_du_chat: ecarts }, null, 1));
    writeFileSync(join(rep, 'synthese.md'), `${documentMarkdown(s)}\n\n---\nRejeu hors ligne (URBA-2) des réponses collectées le ${String(d.manifeste.collecte_terminee_le ?? '?')}.\nÉcarts au chemin du chat :\n${ecarts.map((x) => `- ${x}`).join('\n')}\n`);
    const cle = String(d.manifeste.cle ?? idu);
    lignes.push(ligneBilan(idu, cle, s, ecarts));
    resume.push({ idu, cle, statut: s.statut_global, document: s.document.idurba, zone: s.zone.code, lecture: s.lecture_reglement.statut, regles: s.regles.length, enveloppe: s.enveloppe?.statut ?? null, enveloppe_studio: s.enveloppe_studio !== null });
    console.log(`  ${s.document.libelle_type} ${s.document.idurba ?? ''} — zone ${s.zone.code ?? '?'} — règlement : ${s.lecture_reglement.statut} — statut : ${s.statut_global}`);
    console.log(`  règles : ${s.regles.map((r) => `${r.libelle} ${r.valeur ?? r.valeurs.map((x) => x.valeur).join('/')} (${r.statut}, ${r.citation.article ?? '?'} p. ${r.citation.page ?? '?'})`).join(' ; ') || 'aucune'}`);
    console.log(`  graphiques : ${s.contraintes_graphiques.map((g) => `${g.libelle}${g.valeur ? ` = ${g.valeur.valeur} ${g.valeur.unite}` : ` [${g.statut}]`}`).join(' ; ') || 'aucun'}`);
    console.log(`  OAP : ${s.oap.map((o) => `${o.titre} [${o.statut}]`).join(' ; ') || 'aucune'} — procédures : ${s.procedures.statut} ${s.procedures.en_vigueur?.nom ?? ''} — voirie : ${s.voirie.statut} ${s.voirie.facades.map((f) => `${f.voie} L=${f.largeur_retenue_m}`).join(', ')}`);
    console.log(`  enveloppe : ${s.enveloppe ? `${s.enveloppe.statut}, emprise ${s.enveloppe.emprise_max_m2} m², hauteur ${s.enveloppe.hauteur_max_m} m, niveaux ${s.enveloppe.niveaux}, SDP brute ${s.enveloppe.surface_plancher_brute_m2} m²` : 'non calculée'}`);
    console.log(`  risques constatés : ${s.risques.filter((x) => x.statut === 'constate').map((x) => x.libelle).join(' ; ') || 'aucun'} — points non résolus : ${s.non_resolues.length}`);
    if (ecarts.length) console.log(`  écarts : ${ecarts.join(' | ')}`);
  }
  const entete = '| Cas | IDU | Document | Zone | Règlement | Statut | Règles | Graphiques | OAP | Procédures | Façade | Enveloppe | Risques constatés | Non résolus | Écarts |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
  writeFileSync(join(a.dossier, 'essai-reel-bilan.md'), `# Essai réel URBA-2 — rejeu hors ligne\n\nRejoué le ${new Date().toISOString()}.\n\n${entete}\n${lignes.join('\n')}\n`);
  writeFileSync(join(a.dossier, 'essai-reel-bilan.json'), JSON.stringify(resume, null, 1));
  console.log(`\nBilan : ${join(a.dossier, 'essai-reel-bilan.md')}`);
}

principal().catch((e) => { console.error(e); process.exit(1); });
