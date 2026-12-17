// src/spaces/copilot/utils/exportCopilotPdf.ts
// ─────────────────────────────────────────────────────────────────────────────
// Export PDF de la conversation "MimmozIA".
// Méthode : fenêtre d'impression (window.open + document.write + print()).
// Aucune dépendance externe.
//
// v2 : les réponses de MimmozIA sont en Markdown (## titres, **gras**,
//      listes, tableaux |a|b|). On les convertit en HTML propre avant impression,
//      sinon les marqueurs Markdown s'affichent bruts dans le PDF.
// ─────────────────────────────────────────────────────────────────────────────

import { graphiquesEnTableaux } from '../charts/copilotChart.types.ts';
import { decouperReponse, nettoyerSynthese, structurerRapportFactuel, titreDepuisQuestion } from './rapportAnalyse.ts';
import { htmlImage, htmlLien } from './imagesMarkdown.ts';
import { sansBlocsChoix } from './choixCliquables.ts';
import { lireAction, separerBlocsDuTexte } from '../../../../supabase/functions/_shared/conversation/blocs.ts';
import { sansMarqueursBlocs } from '../rendu/extraction.ts';
import { hypotheseEnToutesLettres } from './hypotheseLisible.ts';
import { documentMarkdown, type SyntheseUrbanisme } from '../../../../supabase/functions/_shared/urbanisme/synthese.ts';

const LOGO_URL = '/Logo/Logo_mimmoza_base_line_redecoupe.png';

/**
 * Intégration MPP 2 (raccord signalé par UI-2) : texte d'un message tel qu'il doit être exporté (PDF, Word, Excel,
 * PowerPoint) — sans les blocs techniques ```mimmoza-blocs``` (JSON des composants) ni ```mimmoza-action```, ni les
 * marqueurs `<!-- bloc:Bn -->`. Un texte sans eux est rendu tel quel.
 * Décision n° 17 (14/12) : « [H] » (marque interne) écrit « hypothèse » en toutes lettres.
 */
export function texteExportable(texte: string): string {
  let t = texte;
  if (t.includes('```mimmoza-blocs')) t = separerBlocsDuTexte(t).visible;
  if (t.includes('```mimmoza-action')) t = lireAction(t).visible;
  return hypotheseEnToutesLettres(sansMarqueursBlocs(t));
}

export interface ExportableMessage {
  role: 'user' | 'assistant';
  text: string;
  createdAt?: string;
  /** URBA-1 : appels d'outils de la réponse (facultatif) ; seule la sortie de synthese_urbanisme est lue (annexe). */
  toolCalls?: ReadonlyArray<{ name: string; output?: unknown }>;
}

// ── Sécurité : échappe le HTML ───────────────────────────────────────────────
function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── Rendu inline : **gras**, __gras__, *italique*, _italique_, `code`, [texte](url), ![alt](url) ───
// Appliqué APRÈS échappement HTML. On ne réintroduit que des balises maîtrisées.
// LOT E1-suivi : images et liens sont mis de côté AVANT le gras / l'italique /
// le code — sinon un « __ » d'un jeton d'URL signée devenait <strong> au milieu
// de l'adresse — puis réinsérés. Une image n'est affichée que si son URL est
// celle du stockage du projet (imagesMarkdown.ts) ; sinon c'est un simple lien,
// et le « ! » ne reste plus seul à l'écran.
// CHAT-RENDU-1 : le code `…` est mis de côté de la même façon (son contenu n'est plus relu : ni gras ni italique
// dedans), et l'italique s'écrit aussi _…_ — c'est l'écriture de la mention commune des modules de mission
// (« _Document indicatif, à valider par un professionnel._ »), qui s'affichait avec ses tirets bas.
const MARQUE_DEBUT = '\uE000';
const MARQUE_FIN = '\uE001';

type Reserver = (html: string) => string;

/**
 * Italique _…_ , volontairement plus strict que le Markdown courant, pour ne jamais toucher un identifiant :
 *  - le tiret bas ouvrant suit le début du texte, un blanc ou une ponctuation ouvrante — jamais une lettre, un
 *    chiffre, un tiret bas, ni « / . - = » (`mission_carte_v1`, `a_b`, un chemin, une adresse restent intacts) ;
 *  - il est suivi d'un caractère visible, le tiret bas fermant est précédé d'un caractère visible ;
 *  - le tiret bas fermant précède la fin du texte, un blanc ou une ponctuation fermante ;
 *  - un tiret bas collé à une lettre ou un chiffre qui le suit fait partie du texte (« _voir mission_carte_v1_ ») ;
 *  - l'italique ne passe pas d'une ligne à l'autre.
 * Le texte reçu est déjà échappé : les seules balises qu'il contient sont celles posées ici (strong, em, br).
 */
const ITALIQUE_TIRET_BAS = /(^|[\s([{«“‘’>—–,;:!?])_(?![\s_])((?:(?!<br>)[^_]|_(?=[\p{L}\p{N}_]))*?)_(?=$|[\s.,;:!?)\]}»”’<&—–])/gu;
const nombre = (texte: string, motif: RegExp) => (texte.match(motif) ?? []).length;
/** Vrai si le contenu ne coupe aucune balise déjà posée (autant de <strong> et de <em> ouverts que refermés). */
const balisesEquilibrees = (contenu: string) =>
  nombre(contenu, /<strong>/g) === nombre(contenu, /<\/strong>/g) && nombre(contenu, /<em>/g) === nombre(contenu, /<\/em>/g);

/**
 * CHAT-RENDU-2 — Italique *…* , avec la même prudence que _…_ : « 5 * 3 * 2 » mettait le « 3 » en italique, et les
 * termes définis d'un règlement (« voie*, … façade* », PLU de Paris) mettaient des demi-phrases en italique.
 *  - mêmes voisinages que _…_ : avant l'étoile ouvrante, le début du texte, un blanc ou une ponctuation ouvrante —
 *    jamais une lettre, un chiffre, une étoile, ni « ) ] / . » (« 2*3*4 », « voie*, », « [^>]*x », « a.*.b ») ;
 *    après l'étoile fermante, la fin du texte, un blanc ou une ponctuation fermante ;
 *  - le contenu commence et finit par un caractère visible : jamais entre deux espaces (« a * b * c ») ;
 *  - pas d'italique d'une ligne à l'autre (« 100 €* » … « *hors frais »), ni à cheval sur une balise déjà posée.
 */
const ITALIQUE_ETOILE = /(^|[\s([{«“‘’>—–,;:!?])\*(?![\s*])((?:(?!<br>)[^*])*?[^\s*])\*(?=$|[\s.,;:!?)\]}»”’<&—–])/gu;

/**
 * CHAT-RENDU-2 — Gras __…__ , avec la même prudence que _…_ : « Relu par : ____ … Date : ____ » passait en gras.
 *  - mêmes voisinages que l'italique _…_ : avant, le début du texte, un blanc ou une ponctuation ouvrante ; après,
 *    la fin du texte, un blanc ou une ponctuation fermante (un seul tiret bas de plus est admis de chaque côté,
 *    pour « ___gras et italique___ ») ;
 *  - le contenu commence et finit par un caractère visible qui n'est pas un tiret bas : une suite de tirets bas
 *    (ligne à remplir « ____ ») n'ouvre ni ne ferme jamais un gras ;
 *  - pas de gras d'une ligne à l'autre.
 */
const GRAS_TIRETS_BAS = /((?:^|[\s([{«“‘’>—–,;:!?])_?)__(?![\s_])((?:(?!<br>)[^_])*?[^\s_])__(?=_?(?:$|[\s.,;:!?)\]}»”’<&—–]))/gu;

function formaterTexte(escaped: string, reserver: Reserver): string {
  let s = escaped;
  // code inline `…` — mis de côté : rien n'y est mis en forme
  s = s.replace(/`([^`]+)`/g, (_m, code: string) => reserver(`<code style="background:#f1f5f9;border-radius:4px;padding:1px 5px;font-size:0.9em;font-family:ui-monospace,Menlo,monospace;">${code}</code>`));
  // gras **…** ou __…__ (règles ci-dessus pour __…__)
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(GRAS_TIRETS_BAS, (tout: string, avant: string, contenu: string) =>
    (balisesEquilibrees(contenu) ? `${avant}<strong>${contenu}</strong>` : tout));
  // italique *…* (règles ci-dessus ; évite de manger les ** déjà traités)
  s = s.replace(ITALIQUE_ETOILE, (tout: string, avant: string, contenu: string) =>
    (balisesEquilibrees(contenu) ? `${avant}<em>${contenu}</em>` : tout));
  // italique _…_ (règles ci-dessus) ; refusé si son contenu finit par un blanc ou coupe une balise déjà posée
  s = s.replace(ITALIQUE_TIRET_BAS, (tout: string, avant: string, contenu: string) => {
    if (/\s$/.test(contenu)) return tout;
    if (!balisesEquilibrees(contenu)) return tout;
    return `${avant}<em>${contenu}</em>`;
  });
  return s;
}

function renderInline(escaped: string): string {
  const reserves: string[] = [];
  const reserver: Reserver = (html) => `${MARQUE_DEBUT}${reserves.push(html) - 1}${MARQUE_FIN}`;
  let s = escaped.replace(/[\uE000\uE001]/g, '');
  // images ![alt](url) — avant les liens, dont elles reprennent la syntaxe
  s = s.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, (_m, alt: string, url: string) => reserver(htmlImage(alt, url)));
  // liens [texte](url)
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, texte: string, url: string) => reserver(htmlLien(formaterTexte(texte, reserver), url)));
  s = formaterTexte(s, reserver);
  // Réinsertion ; un morceau réservé peut en contenir un autre (code dans le texte d'un lien) : au plus 3 passes.
  for (let passe = 0; passe < 3 && s.includes(MARQUE_DEBUT); passe++) {
    s = s.replace(/\uE000(\d+)\uE001/g, (_m, i: string) => reserves[Number(i)] ?? '');
  }
  return s;
}

// ── Détection d'une ligne de tableau Markdown ───────────────────────────────
function isTableRow(line: string): boolean {
  const t = line.trim();
  return t.startsWith('|') && t.endsWith('|') && t.includes('|', 1);
}
function isTableSeparator(line: string): boolean {
  // | --- | :---: | ---: |
  return /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes('-');
}
function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

// ── Listes : puces, numéros et sous-listes ──────────────────────────────────
// CHAT-RENDU-2 : une suite de lignes de liste (« - », « * », « 1. ») est lue AVEC son retrait. Une ligne en retrait
// d'au moins 2 espaces (une tabulation en vaut 4) par rapport au niveau ouvert devient une sous-liste de l'élément
// qui la précède ; 3 niveaux au plus (au-delà, les éléments restent au 3e niveau). Puces et numéros peuvent se mêler.
// Sans retrait, la sortie est EXACTEMENT celle d'avant (même HTML, à l'octet) : une liste par suite de lignes de
// même nature, numéro de départ gardé. Le texte de chaque élément passe par renderInline (déjà échappé) ; les seules
// balises écrites ici sont ul, ol, li, et le seul attribut variable est `start`, un nombre.
const LIGNE_PUCE = /^[-*]\s+/;
const LIGNE_NUMERO = /^\d+\.\s+/;
const NIVEAUX_LISTE_MAX = 3;
const RETRAIT_SOUS_LISTE = 2;

interface ElementListe { retrait: number; niveau: number; ordonnee: boolean; numero: number; texte: string }

/** Largeur du retrait d'une ligne : espaces en tête, une tabulation comptée pour 4. */
function retraitDe(ligne: string): number {
  let n = 0;
  for (const c of ligne) {
    if (c === ' ') n += 1;
    else if (c === '\t') n += 4;
    else break;
  }
  return n;
}

/** Donne à chaque élément son niveau (0, 1 ou 2) d'après les retraits ; un niveau ne monte que d'un cran à la fois. */
function poserNiveaux(elements: ElementListe[]): void {
  const pile: number[] = [];
  for (const e of elements) {
    if (pile.length === 0) { pile.push(e.retrait); continue; }
    while (pile.length > 1 && e.retrait < pile[pile.length - 1]) pile.pop();
    if (pile.length === 1 && e.retrait < pile[0]) pile[0] = e.retrait;
    if (e.retrait >= pile[pile.length - 1] + RETRAIT_SOUS_LISTE && pile.length < NIVEAUX_LISTE_MAX) pile.push(e.retrait);
    e.niveau = pile.length - 1;
  }
}

/** HTML des éléments d'un niveau : une liste par suite d'éléments de même nature, les sous-listes dans leur <li>. */
function rendreListe(elements: ElementListe[], niveau: number): string {
  let html = '';
  let k = 0;
  while (k < elements.length) {
    const ordonnee = elements[k].ordonnee;
    const depart = elements[k].numero;
    let lignes = '';
    while (k < elements.length && elements[k].ordonnee === ordonnee) {
      const texte = elements[k].texte;
      k++;
      const debutEnfants = k;
      while (k < elements.length && elements[k].niveau > niveau) k++;
      const enfants = k > debutEnfants ? rendreListe(elements.slice(debutEnfants, k), niveau + 1) : '';
      lignes += `<li style="margin:2px 0;">${renderInline(texte)}${enfants}</li>`;
    }
    const tag = ordonnee ? 'ol' : 'ul';
    // Liste numérotée qui ne commence pas à 1 (« 3. … » après un paragraphe) :
    // on garde le numéro écrit, au lieu de repartir à 1 (« 1. 1. 1. » à l'écran).
    const debut = ordonnee && depart > 1 ? ` start="${depart}"` : '';
    html += `<${tag}${debut} style="margin:${niveau === 0 ? '6px 0 6px' : '2px 0 2px'} 20px;padding:0;">${lignes}</${tag}>`;
  }
  return html;
}

// ── Rendu Markdown bloc → HTML ───────────────────────────────────────────────
// Gère : titres #/##/###, listes -/*/1. (sous-listes comprises), tableaux, règles ---, paragraphes.
/**
 * FINITIONS-AFFICHAGE-1 (décision n° 55) — blocs de code entre ``` (« clôtures »).
 *  - ouverture : une ligne faite d'au moins trois accents graves, suivis au plus d'un mot d'information
 *    (« ```ts », « ```mimmoza-brief ») ; une phrase après les accents graves n'ouvre rien ; fermeture : une ligne d'au moins autant d'accents graves, seule ;
 *  - sans fermeture, le bloc va jusqu'à la fin du texte (règle du Markdown courant ; utile pendant l'écriture) ;
 *  - le contenu est rendu tel quel : déjà échappé, aucune coloration, aucune mise en forme Markdown à l'intérieur ;
 *    le retrait de la ligne d'ouverture est retiré des lignes du bloc ;
 *  - un texte sans ``` donne exactement le même HTML qu'avant.
 * Seules balises ajoutées : pre et code, styles fixes. Les lignes longues passent à la ligne (rien ne sort de la page
 * sur un téléphone ni à l'impression).
 */
const CLOTURE_OUVRANTE = /^(`{3,})[ \t]*[\w.+#-]*[ \t]*$/;
const STYLE_PRE = 'margin:8px 0;padding:10px 12px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:6px;max-width:100%;overflow-x:auto;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;font-size:12px;line-height:1.5;color:#1e293b;';
const STYLE_CODE_BLOC = 'font-family:ui-monospace,Menlo,Consolas,monospace;background:none;padding:0;white-space:inherit;';
const estClotureFermante = (ligne: string, longueur: number) => {
  const m = /^(`{3,})\s*$/.exec(ligne.trim());
  return !!m && m[1].length >= longueur;
};
function retirerRetrait(ligne: string, retrait: number): string {
  let k = 0;
  while (k < retrait && k < ligne.length && ligne[k] === ' ') k++;
  return ligne.slice(k);
}
function rendreBlocCode(contenu: string[]): string {
  const texte = contenu.join('\n').replace(/[\uE000\uE001]/g, '');
  return `<pre style="${STYLE_PRE}"><code style="${STYLE_CODE_BLOC}">${texte}</code></pre>`;
}

export function markdownToSafeHtml(raw: string): string {
  // Les blocs ```mimmoza-chart sont rendus par React dans le fil de
  // conversation, ce que l'export ne peut pas faire : il produit du HTML
  // statique. Sans cette conversion, leur JSON s'imprimerait tel quel au milieu
  // du rapport. On le remplace par le tableau des mêmes chiffres — dans un
  // document, ce sont les valeurs qui comptent, pas le dessin.
  // LOT CHOIX-CLIQUABLES : les blocs ```mimmoza-choix (puces cliquables du fil) ne s'impriment pas ;
  // la question reste lisible dans le texte qui les précède.
  const lines = escapeHtml(graphiquesEnTableaux(sansBlocsChoix(raw)).replace(/\r\n/g, '\n')).split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Ligne vide → saut
    if (trimmed === '') { i++; continue; }

    // Bloc de code entre ``` (décision n° 55) — voir rendreBlocCode.
    const cloture = CLOTURE_OUVRANTE.exec(trimmed);
    if (cloture) {
      const retrait = line.length - line.trimStart().length;
      const contenu: string[] = [];
      i++;
      while (i < lines.length && !estClotureFermante(lines[i], cloture[1].length)) { contenu.push(retirerRetrait(lines[i], retrait)); i++; }
      if (i < lines.length) i++; // saute la clôture fermante
      out.push(rendreBlocCode(contenu));
      continue;
    }

    // Règle horizontale ---
    if (/^-{3,}$/.test(trimmed)) {
      out.push('<hr style="border:none;border-top:1px solid #e2e8f0;margin:14px 0;">');
      i++;
      continue;
    }

    // Titres ### / ## / #
    const h = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (h) {
      const level = h[1].length;
      const size = level === 1 ? 17 : level === 2 ? 15 : 13;
      const mt = level <= 2 ? 14 : 10;
      out.push(`<h${level} style="font-size:${size}px;font-weight:700;color:#0f172a;margin:${mt}px 0 6px 0;">${renderInline(h[2])}</h${level}>`);
      i++;
      continue;
    }

    // Citation / avertissement Markdown.
    if (/^&gt;\s?/.test(trimmed)) {
      const quote: string[] = [];
      while (i < lines.length && /^&gt;\s?/.test(lines[i].trim())) {
        quote.push(lines[i].trim().replace(/^&gt;\s?/, ''));
        i++;
      }
      out.push(`<blockquote style="margin:10px 0;padding:9px 12px;border-left:3px solid #7c3aed;background:#f5f3ff;color:#475569;">${renderInline(quote.join('<br>'))}</blockquote>`);
      continue;
    }

    // Tableau : au moins une ligne d'en-tête + séparateur
    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitRow(line);
      i += 2; // saute en-tête + séparateur
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      const thead =
        '<tr>' +
        header.map((c) => `<th style="text-align:left;padding:7px 10px;background:#f1f5f9;font-size:11px;font-weight:700;color:#334155;border:1px solid #e2e8f0;">${renderInline(c)}</th>`).join('') +
        '</tr>';
      const tbody = rows
        .map(
          (r, ri) =>
            '<tr>' +
            r.map((c) => `<td style="padding:7px 10px;font-size:12px;color:#1e293b;border:1px solid #e2e8f0;background:${ri % 2 === 0 ? '#ffffff' : '#f8fafc'};">${renderInline(c)}</td>`).join('') +
            '</tr>',
        )
        .join('');
      out.push(`<div class="copilot-markdown-table-wrap" style="width:100%;overflow-x:auto;"><table style="border-collapse:collapse;width:100%;margin:8px 0;page-break-inside:avoid;">${thead}${tbody}</table></div>`);
      continue;
    }

    // Liste (à puces ou numérotée), avec ses sous-listes — voir rendreListe.
    if (LIGNE_PUCE.test(trimmed) || LIGNE_NUMERO.test(trimmed)) {
      const elements: ElementListe[] = [];
      while (i < lines.length) {
        const t = lines[i].trim();
        const puce = LIGNE_PUCE.test(t);
        if (!puce && !LIGNE_NUMERO.test(t)) break;
        elements.push({
          retrait: retraitDe(lines[i]),
          niveau: 0,
          ordonnee: !puce,
          numero: puce ? 1 : Number(/^(\d+)\./.exec(t)?.[1] ?? 1),
          texte: t.replace(puce ? LIGNE_PUCE : LIGNE_NUMERO, ''),
        });
        i++;
      }
      poserNiveaux(elements);
      out.push(rendreListe(elements, 0));
      continue;
    }

    // Paragraphe : regroupe les lignes consécutives non-spéciales
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !CLOTURE_OUVRANTE.test(lines[i].trim()) &&
      !/^-{3,}$/.test(lines[i].trim()) &&
      !/^#{1,6}\s+/.test(lines[i].trim()) &&
      !/^&gt;\s?/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !(isTableRow(lines[i]) && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      para.push(lines[i].trim());
      i++;
    }
    if (para.length) {
      out.push(`<p style="margin:0 0 8px 0;">${renderInline(para.join('<br>'))}</p>`);
    }
  }

  return out.join('');
}

function formatDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

async function loadLogoBase64(): Promise<string | null> {
  try {
    const res = await fetch(LOGO_URL);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function exportCopilotConversationToPdf(params: {
  messages: ExportableMessage[];
  contextLabel?: string | null;
}): Promise<void> {
  const { messages, contextLabel } = params;

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Autorisez les popups pour générer le PDF.');
    return;
  }

  printWindow.document.write(
    '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Mimmoza</title></head>' +
    '<body style="font-family:Arial,sans-serif;color:#64748b;padding:40px;">Préparation du rapport…</body></html>',
  );
  printWindow.document.close();

  const logo = await loadLogoBase64();

  const exchanges = messages
    .map((m) => ({ ...m, text: texteExportable(m.text) }))
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.text.trim())
    .map((m) => {
      const isUser = m.role === 'user';
      const who = isUser ? 'Vous' : 'Mimmo';
      const date = formatDate(m.createdAt);
      const nameColor = isUser ? '#6d28d9' : '#0f172a';

      // Question utilisateur : bulle simple (texte brut échappé, sans Markdown).
      // Réponse MimmozIA : rendu Markdown complet.
      const bodyHtml = isUser
        ? `<p style="margin:0;">${escapeHtml(m.text.trim()).replace(/\n/g, '<br>')}</p>`
        : markdownToSafeHtml(m.text);

      const bubbleStyle = isUser
        ? 'max-width:80%;background:#f5f3ff;border:1px solid #ddd6fe;'
        : 'width:100%;background:#ffffff;border:1px solid #e2e8f0;';

      return `
        <div style="display:flex;flex-direction:column;align-items:${isUser ? 'flex-end' : 'flex-start'};margin-bottom:18px;page-break-inside:avoid;">
          <div style="font-size:10px;font-weight:700;color:${nameColor};margin-bottom:5px;text-transform:uppercase;letter-spacing:0.05em;">
            ${who}${date ? ` <span style="color:#94a3b8;font-weight:400;text-transform:none;letter-spacing:0;">· ${date}</span>` : ''}
          </div>
          <div style="${bubbleStyle}border-radius:14px;padding:14px 18px;font-size:13px;line-height:1.65;color:#1e293b;box-shadow:0 1px 2px rgba(0,0,0,0.03);">
            ${bodyHtml}
          </div>
        </div>`;
    })
    .join('');

  const generatedAt = new Date().toLocaleDateString('fr-FR', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>Mimmoza — Conversation</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family:'Segoe UI',Arial,sans-serif; background:#ffffff; color:#1e293b; padding:40px; line-height:1.6; }
    @media print { body { padding:24px; } @page { margin:14mm; } }
    strong { font-weight:700; color:#0f172a; }
    em { font-style:italic; }
    a { color:#4f46e5; }
    table { border-collapse:collapse; }
    ol ol, ul ol { list-style-type:lower-alpha; }
  </style>
</head>
<body>
  <div style="display:flex;align-items:center;justify-content:space-between;gap:20px;padding-bottom:20px;border-bottom:2px solid #e2e8f0;margin-bottom:28px;">
    <div>
      ${logo
        ? `<img src="${logo}" alt="Mimmoza" style="height:44px;display:block;margin-bottom:8px;">`
        : `<div style="font-size:22px;font-weight:800;color:#4f46e5;margin-bottom:8px;">Mimmoza</div>`}
      <div style="font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:0.08em;">Rapport Mimmoza</div>
    </div>
    <div style="text-align:right;font-size:11px;color:#94a3b8;">
      <div>Généré le ${generatedAt}</div>
      ${contextLabel ? `<div style="margin-top:4px;color:#475569;font-weight:600;max-width:260px;">${escapeHtml(contextLabel)}</div>` : ''}
    </div>
  </div>

  ${exchanges || '<div style="color:#94a3b8;font-size:13px;">Aucun message dans cette conversation.</div>'}

  <div style="margin-top:32px;padding-top:16px;border-top:1px solid #e2e8f0;text-align:center;color:#94a3b8;font-size:10px;">
    <p>Mimmoza · Plateforme d'analyse immobilière intelligente</p>
    <p style="margin-top:2px;">Ce rapport reproduit une conversation avec l'assistant IA. À faire valider par un professionnel.</p>
  </div>
</body>
</html>`;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();

  printWindow.onload = () => {
    setTimeout(() => { printWindow.print(); }, 300);
  };
}

/** EXPORT-PDF-BILAN-1 : 'downloaded' = PDF de bilan téléchargé directement (interrupteur VITE_EXPORT_PDF_BILAN allumé). */
export type ResponsePdfResult = 'opened' | 'popup_blocked' | 'downloaded';

/** EXPORT-PDF-BILAN-1 : interrupteur du site (seule la valeur « actif » allume ; hors Vite, ex. tests Node : éteint). */
const EXPORT_PDF_BILAN_ACTIF = (import.meta as { env?: Record<string, unknown> }).env?.VITE_EXPORT_PDF_BILAN === 'actif';

interface ResponsePdfParams {
  response: ExportableMessage;
  question?: string | null;
  contextLabel?: string | null;
}

/** Feuille de style du rapport imprimé (A4, marges répétées à chaque page). */
const RAPPORT_CSS = `
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff}
body{font-family:'Segoe UI',Inter,Arial,sans-serif;color:#1e293b;line-height:1.5;font-size:10.5pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{size:A4;margin:0}
table.page{width:100%;border-collapse:collapse}
table.page>thead>tr>td,table.page>tfoot>tr>td,table.page>tbody>tr>td{padding:0 16mm}
.page-top{height:12mm}
.page-bottom{height:14mm;width:178mm;max-width:100%;margin:0 auto;display:flex;justify-content:space-between;align-items:center;gap:12px;border-top:1px solid #e2e8f0;font-size:7.5pt;color:#94a3b8}
.page-bottom span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
main{max-width:178mm;margin:0 auto}
h1,h2,h3,h4{break-after:avoid;page-break-after:avoid;color:#0f172a}
table.data,blockquote,li,dl.kv>div,.tile{break-inside:avoid;page-break-inside:avoid}
a{color:#1e293b;text-decoration:none}
strong{color:#0f172a}
.entete{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;padding-bottom:10px;border-bottom:3px solid #5b4bd6}
.entete .meta{text-align:right;font-size:8.5pt;color:#64748b}
.entete .meta .type{font-size:8pt;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#5b4bd6;margin-bottom:3px}
.titre{margin:20px 0 4px;font-size:21pt;line-height:1.2;font-weight:700;letter-spacing:-.01em}
.sous-titre{font-size:10pt;color:#64748b;margin:0 0 14px}
.demande{margin:0 0 16px;padding:9px 13px;border-left:3px solid #a99ff0;background:#f7f6fe;font-size:9.5pt;color:#334155}
.demande b{display:block;font-size:7.5pt;letter-spacing:.1em;text-transform:uppercase;color:#5b4bd6;margin-bottom:2px}
.cles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:0 0 20px}
.tile{border:1px solid #e5e7f0;border-radius:8px;padding:8px 10px;background:#fbfbfe}
.tile .k{font-size:7.5pt;letter-spacing:.06em;text-transform:uppercase;color:#64748b}
.tile .v{font-size:10.5pt;font-weight:700;color:#0f172a;margin-top:2px}
.tile.ok{border-color:#bfe5cf;background:#f3fbf6}.tile.ok .v{color:#17663d}
.tile.mid{border-color:#f6dcae;background:#fffaf0}.tile.mid .v{color:#8a5300}
.tile.low{border-color:#f5c2c2;background:#fff6f6}.tile.low .v{color:#9b1c1c}
.rubrique{font-size:8pt;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#5b4bd6;margin:18px 0 4px;padding-bottom:4px;border-bottom:1px solid #e5e7f0}
.synthese h1,.synthese h2{font-size:13pt!important;margin:16px 0 6px!important;color:#0f172a!important}
.synthese h3{font-size:11pt!important}
.synthese p,.synthese li{font-size:10.5pt}
.synthese hr{display:none}
.annexe{break-before:page;page-break-before:always}
.annexe h2{font-size:15pt;margin:0 0 4px}
.annexe .intro{font-size:9pt;color:#64748b;margin:0 0 10px}
.annexe h3{font-size:11pt;margin:18px 0 6px;padding-left:8px;border-left:3px solid #5b4bd6}
table.data{width:100%;border-collapse:collapse;table-layout:fixed;font-size:8.8pt;margin:4px 0}
table.data th{background:#f3f2fc;color:#3b2f7a;text-align:left;font-weight:700;padding:5px 7px;font-size:7.5pt;letter-spacing:.05em;text-transform:uppercase;border-bottom:1px solid #d9d6f2}
table.data td{padding:6px 7px;border-bottom:1px solid #eceef3;vertical-align:top;overflow-wrap:anywhere}
table.data td.lbl{font-weight:600;color:#0f172a}
table.data td.src{color:#5b4bd6;font-weight:600;text-align:center}
table.data tr.na td{color:#94a3b8}
table.data tr.na td.lbl{color:#64748b}
.badge{display:inline-block;padding:1px 7px;border-radius:999px;font-size:7.5pt;font-weight:700;white-space:nowrap}
.badge-ok{background:#e7f6ee;color:#17663d}.badge-mid{background:#fff4e0;color:#8a5300}
.badge-low{background:#fdecec;color:#9b1c1c}.badge-na{background:#f1f5f9;color:#64748b}
.sub{font-size:7.5pt;color:#64748b;margin-top:2px}
sup.note{color:#5b4bd6;font-weight:700;margin-left:2px;font-size:7pt}
ol.notes{margin:4px 0 10px 16px;padding:0;font-size:8pt;color:#475569}
ol.notes li{margin:1px 0}
ol.sources{margin:4px 0 0 18px;padding:0;font-size:8.5pt;color:#334155}
/* FINITIONS-AFFICHAGE-1 (décision n° 54) : sous-listes numérotées « a. b. », comme dans le site. */
ol ol,ul ol{list-style-type:lower-alpha}
dl.kv{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 18px;margin:6px 0 10px}
dl.kv dt{font-size:7.5pt;letter-spacing:.05em;text-transform:uppercase;color:#64748b}
dl.kv dd{margin:1px 0 0;font-weight:600;color:#0f172a;font-size:9.5pt}
.para{font-size:9.5pt;margin:4px 0 6px}
.report-end{position:static;break-inside:avoid;page-break-inside:avoid;margin-top:14mm;border-top:1px solid #e2e8f0;padding-top:4mm;font-size:8pt;color:#94a3b8;text-align:center}
@media screen{body{background:#eef0f4}table.page{max-width:210mm;margin:0 auto;background:#fff;box-shadow:0 2px 18px rgba(15,23,42,.08)}}
@media print{.copilot-markdown-table-wrap{overflow:visible!important}}
`;

/** Construction pure et testable du document imprimable d'une réponse. */
export function buildCopilotResponsePrintHtml(
  params: ResponsePdfParams,
  options: { logo?: string | null; generatedAt?: string } = {},
): string {
  const logo = options.logo ?? null;
  const generatedAt = options.generatedAt ?? new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const question = params.question ? texteExportable(params.question).trim() : params.question?.trim();
  const texteReponse = texteExportable(params.response.text);
  const decoupage = decouperReponse(texteReponse);
  const etude = decoupage ? structurerRapportFactuel(decoupage.factuel, markdownToSafeHtml) : null;
  const adresse = titreDepuisQuestion(question);
  const typeDoc = etude ? 'Rapport d’analyse foncière' : 'Note d’analyse';

  const commune = etude?.chiffresCles.find((c) => c.k === 'Commune')?.v;
  const parcelle = etude?.chiffresCles.find((c) => c.k === 'Parcelle')?.v;
  const sousTitre = [commune, parcelle ? `parcelle ${parcelle}` : null, `établi le ${generatedAt}`].filter(Boolean).join(' · ');

  const clesHtml = etude?.chiffresCles.length
    ? `<div class="cles">${etude.chiffresCles.map((c) =>
      `<div class="tile${c.ton ? ` ${c.ton}` : ''}"><div class="k">${escapeHtml(c.k)}</div><div class="v">${escapeHtml(c.v)}</div></div>`).join('')}</div>`
    : '';

  const corps = decoupage && etude
    ? `${clesHtml}
       <div class="rubrique">Synthèse</div>
       <section class="synthese">${markdownToSafeHtml(nettoyerSynthese(decoupage.synthese) || 'Synthèse non fournie.')}</section>
       <section class="annexe">
         <h2>Annexe — Données détaillées et sources</h2>
         <p class="intro">Données collectées automatiquement auprès des sources publiques citées. L’échelle indique à quoi la donnée s’applique (parcelle, abords, commune) ; la fiabilité reflète la qualité de la source et la précision de la correspondance avec le bien.</p>
         ${etude.annexeHtml}
       </section>`
    : `<section class="synthese">${markdownToSafeHtml(texteReponse)}</section>`;
  // URBA-1 : la synthèse d'urbanisme calculée par le code (outil synthese_urbanisme) est jointe telle quelle en annexe :
  // le document exporté ne dépend pas de ce que le modèle a recopié.
  const urba = (params.response.toolCalls ?? []).find((c: { name: string; output?: unknown }) => c.name === 'synthese_urbanisme' && (c.output as { status?: unknown } | null)?.status === 'ok');
  const dUrba = urba ? (urba.output as { data?: unknown }).data as SyntheseUrbanisme | undefined : undefined;
  // URBA-2 : la synthèse porte la version « urba-2 » (champs ajoutés, tous facultatifs) ; une synthèse « urba-1 » déjà
  // enregistrée dans une conversation reste exportée.
  const annexeUrba = dUrba && (dUrba.version === 'urba-2' || (dUrba.version as string) === 'urba-1')
    ? `<section class="annexe"><h2>Annexe — Synthèse d’urbanisme (assemblée par le code à partir des sources publiques)</h2>${markdownToSafeHtml(documentMarkdown(dUrba))}</section>`
    : '';

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Rapport Mimmoza — Analyse immobilière</title><style>${RAPPORT_CSS}</style></head><body>
<table class="page">
  <thead><tr><td><div class="page-top"></div></td></tr></thead>
  <tfoot><tr><td><div class="page-bottom"><span>Mimmoza · ${escapeHtml(typeDoc)}${adresse ? ` · ${escapeHtml(adresse)}` : ''}</span><span>À faire valider par un professionnel</span></div></td></tr></tfoot>
  <tbody><tr><td><main>
    <header class="entete">
      <div>${logo ? `<img src="${logo}" alt="Mimmoza" style="height:40px;display:block;">` : '<div style="font-size:22px;font-weight:800;color:#5b4bd6;">Mimmoza</div>'}</div>
      <div class="meta"><div class="type">${escapeHtml(typeDoc)}</div>${escapeHtml(generatedAt)}${params.contextLabel ? `<br><strong>${escapeHtml(params.contextLabel)}</strong>` : ''}</div>
    </header>
    <h1 class="titre">${escapeHtml(adresse ?? 'Analyse Mimmoza')}</h1>
    <p class="sous-titre">${escapeHtml(sousTitre)}</p>
    ${question ? `<div class="demande"><b>Demande</b>${escapeHtml(question).replace(/\n/g, '<br>')}</div>` : ''}
    ${corps}
    ${annexeUrba}
    <footer class="report-end">Mimmoza · Plateforme d’analyse immobilière<br>Rapport établi automatiquement à partir de sources publiques. Il ne remplace ni un certificat d’urbanisme, ni l’avis d’un professionnel.</footer>
  </main></td></tr></tbody>
</table>
</body></html>`;
}

/** Exporte une seule réponse assistant, indépendamment de la conversation. */
export async function exportCopilotResponseToPdf(params: ResponsePdfParams, options: { pdfBilan?: boolean } = {}): Promise<ResponsePdfResult> {
  // EXPORT-PDF-BILAN-1 : interrupteur allumé ET bilan calculé dans la réponse → vrai PDF de bilan (mêmes données que le
  // Word : tableaux, hypothèses, contrôle du coût, mentions), téléchargé. Sinon : fenêtre d'impression d'avant, inchangée.
  if (options.pdfBilan ?? EXPORT_PDF_BILAN_ACTIF) {
    const bilan = await import('../exports/exportBilanPdf.ts');
    if (bilan.reponseAvecBilan(params.response)) {
      bilan.telechargerPdfBilan({ response: { ...params.response, toolCalls: params.response.toolCalls ?? [] } as never, question: params.question });
      return 'downloaded';
    }
  }
  const printWindow = window.open('', '_blank');
  if (!printWindow) return 'popup_blocked';

  printWindow.document.write('<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Rapport Mimmoza — Analyse immobilière</title></head><body style="font-family:Arial,sans-serif;color:#64748b;padding:40px;">Préparation du rapport…</body></html>');
  printWindow.document.close();

  const logo = await loadLogoBase64();
  const html = buildCopilotResponsePrintHtml(params, { logo });

  printWindow.document.open(); printWindow.document.write(html); printWindow.document.close();
  printWindow.onload = () => setTimeout(() => printWindow.print(), 300);
  return 'opened';
}
