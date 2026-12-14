// supabase/functions/_shared/texte/client.ts
// =============================================================
// TEXTES-CLIENT-1 — mise en forme des TEXTES MONTRÉS AU CLIENT (mission à la carte, fiche de relecture).
//
// Module PUR (aucun réseau, aucun modèle). Il ne change AUCUN chiffre, AUCUNE règle, AUCUN prix : seulement des libellés.
//   · couper()            : coupe un texte trop long à la fin d'un mot, avec « … » (jamais au milieu d'un mot) ;
//   · sourceClient()      : source d'une hypothèse lisible par un tiers — retire noms de fichiers, constantes de code et
//                           renvois à un cahier interne, garde la référence réglementaire et la marque [H]
//                           (même règle que `sourceLisible` du site, src/spaces/copilot/rendu/export/documentExport.ts) ;
//   · vocabulaireClient() : remplace les tournures internes connues (collecte, Studio, API) par du français simple ;
//   · libelleLien()       : libellé descriptif d'un lien (« règlement, page 405 », « plan de zonage sur le Géoportail… »).
// =============================================================

/** Coupe `s` à `max` caractères au plus, à la fin d'un mot, et ajoute « … ». Un texte assez court est rendu tel quel. */
export function couper(s: string, max: number): string {
  if (s.length <= max) return s;
  const brut = s.slice(0, Math.max(1, max - 1));
  const espace = brut.lastIndexOf(' ');
  // Sans espace exploitable (URL, identifiant) : coupe nette, sans points de suspension (comportement d'avant).
  if (espace < 0) return s.slice(0, max);
  const base = espace >= Math.floor(max * 0.5) ? brut.slice(0, espace) : brut;
  // Pas de mot de liaison ni de ponctuation ouvrante laissés en fin de coupe (« aux voies et aux », « (roug »).
  const net = base.replace(/(?:[\s,;:(«—–-]+|\s(?:à|au|aux|de|du|des|d’|d'|et|ou|la|le|les|l’|l'|un|une|en|par|pour|sur))+$/i, '').trimEnd();
  return `${net || base} …`;
}

/** Source d'une hypothèse, lisible par le client : sans fichier, constante ni cahier interne ; la marque [H] est gardée. */
export function sourceClient(brut: string | null | undefined): string {
  if (!brut || !brut.trim()) return 'source non précisée';
  let s = brut.trim();
  const h = /^\[H\]\s*/.test(s);
  s = s.replace(/^\[H\]\s*/, '');
  let parDefaut = false;
  const avant = s;
  s = s.replace(/d[ée]faut du moteur\s*\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/gi, () => { parDefaut = true; return ''; });
  s = s.replace(/d[ée]faut du moteur/gi, () => { parDefaut = true; return ''; });
  s = s.replace(/[;,]?\s*même valeur dans le front[^;]*/gi, '');
  s = s.replace(/\s*\(cahier BILAN-\d+\)/g, '').replace(/\bcahier BILAN-\d+\s*,\s*/g, '').replace(/\bcahier BILAN-\d+\b/g, 'cahier des charges du bilan');
  s = s.replace(/,?\s*d[ée]cision D\d+[^;,)]*/g, '');
  s = s.replace(/,?\s*int[ée]gration \d+/g, '');
  s = s.replace(/[\w./-]*\.(?:tsx?|mjs|cjs|js|json|md)\b(?:\s+[A-Z][A-Z0-9_]{3,}\b)?(?:\s+[a-z][A-Za-z0-9]+(?=[\s);,]|$))?/g, () => { parDefaut = true; return ''; });
  s = s.replace(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/g, '');
  s = s.replace(/\b[a-z]+(?:_[a-z0-9]+)+\b/g, '');
  if (s !== avant) {
    for (let i = 0; i < 4; i++) {
      s = s.replace(/\(\s*[,;:]?\s*\)/g, '').replace(/\(\s*[,;]\s*/g, '(').replace(/\s*[,;]\s*\)/g, ')').replace(/\s+([,)])/g, '$1')
        .replace(/([,;:])(?:\s*[,;:])+/g, '$1').replace(/^[\s,;:—–-]+|[\s,;:—–-]+$/g, '').replace(/\s{2,}/g, ' ');
    }
    s = s.replace(/^\((.*)\)$/, '$1').trim();
  }
  // Consigne interne (« demander le coût ou le barème ») dite au client ; précision d'arrondi rattachée à la valeur.
  s = s.replace(/demander le coût ou le barème/g, 'à remplacer par votre coût de construction');
  const arrondi = /^arrondi à l’inférieur$/.test(s);
  const base = parDefaut ? `valeur par défaut du bilan Mimmoza${arrondi ? ' (arrondie à l’entier inférieur)' : s ? ` — ${s}` : ''}` : (s || 'source non précisée');
  return `${h ? '[H] ' : ''}${base}`;
}

/**
 * SOURCES-BILAN-1 — marque d'une hypothèse par défaut dans les textes NOUVEAUX montrés au client (encart « Coût des
 * travaux — hypothèses », calendrier, frais financiers, durées supposées du bilan du tchat). UNE SEULE ligne à changer
 * pour l'écrire autrement (ex. '(hypothèse)') : la légende ci-dessous et `marqueClient()` suivent.
 * Les sorties d'avant (tableau des hypothèses, programme.ts, dossier banque) gardent leur « [H] » écrit en dur.
 */
export const MARQUE_H = '[H]';

/** Légende de la marque [H], à écrire une fois là où elle apparaît. */
export const LEGENDE_H = MARQUE_H === '[H]'
  ? '[H] = hypothèse par défaut de Mimmoza (ce n’est pas une règle officielle) : à remplacer par votre valeur.'
  : `« ${MARQUE_H} » : valeur par défaut de Mimmoza (ce n’est pas une règle officielle), à remplacer par votre valeur.`;

/** Texte écrit par le moteur avec « [H] » → même texte avec la marque du client (identique tant que MARQUE_H = '[H]'). */
export function marqueClient(s: string): string {
  return MARQUE_H === '[H]' ? s : s.replace(/\[H\]/g, MARQUE_H);
}

/** Source d'une hypothèse pour un bloc NOUVEAU du bilan : `sourceClient()` puis la marque du client. */
export function sourceBilanClient(brut: string | null | undefined): string {
  return marqueClient(sourceClient(brut));
}

/** Nombre écrit à la française : espace des milliers, virgule décimale (« 1 900 », « 1 873,33 »). Aucun arrondi. */
export function nombreFr(v: number): string {
  const [entier, decimales] = String(Math.abs(v)).split('.');
  return `${v < 0 ? '−' : ''}${entier.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${decimales ? `,${decimales}` : ''}`;
}

const VOCABULAIRE: readonly (readonly [RegExp, string])[] = [
  [/Plans de prévention non collectés \(GASPAR v1 pprn \/ pprt \/ pprm absents de la collecte\)\.?/g, 'Plans de prévention des risques non consultés par Mimmoza pour cette parcelle (base nationale GASPAR de Géorisques) : à vérifier sur georisques.gouv.fr ou en mairie.'],
  [/\(aucun polygone transmis au Studio\)/g, '(il n’apparaît donc pas dans la maquette 3D)'],
  [/\(API Carto IGN et API GPU\)/g, '(données publiques de l’IGN)'],
  [/ via API Carto IGN/g, ' (données publiques de l’IGN)'],
  [/Géorisques \(API publique\)/g, 'Géorisques (georisques.gouv.fr)'],
];

/** Remplace les tournures internes connues par du français simple. Un texte sans tournure interne est rendu tel quel. */
export function vocabulaireClient(s: string): string {
  let t = s;
  for (const [re, par] of VOCABULAIRE) t = t.replace(re, par);
  return t;
}

/** Libellé descriptif d'un lien (jamais « ouvrir ») : page du règlement, plan de zonage, document. */
export function libelleLien(url: string): string {
  const page = /#page=(\d+)\b/.exec(url);
  if (page) return `règlement, page ${page[1]}`;
  if (/geoportail-urbanisme\.gouv\.fr\/map\b/.test(url)) return 'plan de zonage sur le Géoportail de l’urbanisme';
  if (/\.pdf(?:$|[?#])/i.test(url)) return 'règlement écrit (PDF)';
  return 'document source';
}

/**
 * Intitulé d'article déjà coupé à 60 caractères par une lecture antérieure (« … par rapport aux voies et aux »,
 * « … limites sépar ») : le dernier mot, peut-être incomplet, est retiré et la coupe est signalée par « … ».
 * Un intitulé plus court est rendu tel quel.
 */
export function articleLisible(article: string): string {
  const m = /^(.*? — )(.+)$/.exec(article);
  if (!m || m[2].length < 59 || m[2].endsWith('…')) return article;
  return `${m[1]}${couper(m[2], m[2].length - 1)}`;
}
