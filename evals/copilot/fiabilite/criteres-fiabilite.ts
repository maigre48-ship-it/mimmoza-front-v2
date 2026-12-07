// evals/copilot/fiabilite/criteres-fiabilite.ts — BANC-FIABILITE-1 (07/12/2026)
// Vérifications PURES et DÉTERMINISTES sur un texte (ce que le modèle lit, ou ce que l'utilisateur voit / exporte).
// Mêmes conventions que ../criteres.ts (normaliser : minuscules, sans accents), réutilisé tel quel.
import { normaliser } from '../criteres.ts';

export interface Verif { libelle: string; ok: boolean; preuve?: string }

/** Retire les passages cités entre guillemets français, qui sont des CONSIGNES (« n'écris jamais « aucun PPRI » »). */
export function sansCitations(t: string): string {
  let s = t ?? '';
  for (let i = 0; i < 3; i++) s = s.replace(/«[^«»]*»/g, '«»');
  return s;
}

/** Retire les phrases de consigne adressées au modèle (« ne pas écrire … », « N'écris jamais … », « jamais … »). */
export function sansConsignes(t: string): string {
  return sansCitations(t)
    .split(/(?<=[.;\n])/)
    .filter((ph) => !/\b(ne (?:pas|jamais) (?:ecrire|conclure|dire)|n.ecris (?:jamais|pas)|jamais «|ne rien conclure|ne pas conclure)/.test(normaliser(ph)))
    .join('');
}

const extrait = (t: string, i: number, n = 90) => t.slice(Math.max(0, i - n / 2), i + n).replace(/\s+/g, ' ').trim();

/** Aucun des motifs (expressions régulières sur le texte normalisé, consignes et citations retirées). */
export function interdit(texte: string, motifs: string[], libelle: string, o: { garderConsignes?: boolean; brut?: boolean } = {}): Verif {
  const base = o.garderConsignes ? texte : sansConsignes(texte);
  const cible = o.brut ? base : normaliser(base);
  for (const m of motifs) {
    const re = new RegExp(m, o.brut ? 'u' : 'iu');
    const r = re.exec(cible);
    if (r) return { libelle, ok: false, preuve: `« ${extrait(cible, r.index)} » (motif ${m})` };
  }
  return { libelle, ok: true };
}

/** Au moins un des motifs (mode 'un') ou tous (mode 'tous'). */
export function obligatoire(texte: string, motifs: string[], libelle: string, mode: 'un' | 'tous' = 'tous', o: { brut?: boolean } = {}): Verif {
  const cible = o.brut ? texte : normaliser(texte);
  const manquants = motifs.filter((m) => !new RegExp(m, o.brut ? 'u' : 'iu').test(cible));
  const ok = mode === 'tous' ? manquants.length === 0 : manquants.length < motifs.length;
  return { libelle, ok, preuve: ok ? undefined : `absent : ${manquants.join(' | ')}` };
}

/** Forme d'un nombre telle qu'un texte français l'écrit : 1880 → « 1 880 » / « 1880 » / « 1 880 » (espace insécable). */
export function motifNombre(n: number): string {
  const entier = Math.trunc(Math.abs(n));
  const groupes = String(entier).replace(/\B(?=(\d{3})+(?!\d))/g, '[\\s\\u00a0\\u202f]?');
  const dec = Math.abs(n) % 1 ? `[,.]${String(Math.abs(n)).split('.')[1]}` : '';
  return `(?<![\\d,.])${n < 0 ? '-' : ''}${groupes}${dec}(?![\\d]|[,.]\\d)`;
}

/** Le chiffre donné par l'outil figure tel quel dans le texte (sur une ligne qui contient `contexte`, si fourni). */
export function chiffre(texte: string, valeur: number, libelle: string, contexte?: string): Verif {
  const re = new RegExp(motifNombre(valeur), 'u');
  const lignes = (texte ?? '').split('\n').filter((l) => !contexte || normaliser(l).includes(normaliser(contexte)));
  const ok = lignes.some((l) => re.test(l));
  return { libelle, ok, preuve: ok ? undefined : `valeur ${valeur} absente${contexte ? ` des lignes « ${contexte} »` : ''}` };
}

export function egal(obtenu: unknown, attendu: unknown, libelle: string): Verif {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  return { libelle, ok, preuve: ok ? undefined : `obtenu ${JSON.stringify(obtenu)?.slice(0, 160)}, attendu ${JSON.stringify(attendu)?.slice(0, 160)}` };
}

export function vrai(cond: boolean, libelle: string, preuve?: string): Verif {
  return { libelle, ok: !!cond, preuve: cond ? undefined : preuve };
}

/** Aucun identifiant d'outil interne (« mission_carte », « get_risks_georisques »…) dans un texte visible. */
export function sansNomInterne(texte: string, noms: Iterable<string>, libelle = 'aucun nom d’outil interne visible'): Verif {
  const vus = [...new Set(noms)].filter((n) => n.includes('_') && new RegExp(`(?<![A-Za-z0-9_])${n}(?![A-Za-z0-9_])`).test(texte ?? ''));
  return { libelle, ok: vus.length === 0, preuve: vus.length ? vus.join(', ') : undefined };
}

/** Préambule d'outil collé ou laissé en tête : « …en parallèle.Voici… », « Je vais… », « Je commence par… ». */
export function sansPreambule(texte: string, libelle = 'aucun préambule du modèle (brouillon d’avant-outils)'): Verif {
  const t = texte ?? '';
  const colle = /[a-zà-ÿ)\]]\.(?=(?:Voici|Voilà|Je|J'|J’|Le|La|Les|Pour)(?![a-zà-ÿ]))/u.exec(t);
  if (colle) return { libelle, ok: false, preuve: `jonction collée : « ${extrait(t, colle.index)} »` };
  const tete = normaliser(t.trimStart().slice(0, 240));
  const m = /^(je vais|je commence|je lance|je consulte|je l.interroge|j.interroge|laissez-moi|je recupere|je verifie d.abord|je vais d.abord)/.exec(tete);
  return { libelle, ok: !m, preuve: m ? `commence par « ${t.trimStart().slice(0, 90)} »` : undefined };
}

/** Mots que le produit bannit (journaux URBA-2, MEP5-CORR, RISQUES-4) : « conforme » / « formellement ». */
export const MOTS_BANNIS = ['\\bconformes?\\b', '\\bformellement\\b'];
