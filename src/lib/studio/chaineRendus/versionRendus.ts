// src/lib/studio/chaineRendus/versionRendus.ts
// =============================================================================
// SITE-CHAINE-1 (03/12/2026) — RÈGLE DE VERSION DES RENDUS, côté site.
//
// Même règle et MÊMES TEXTES que le Studio (`mimmozia-studio/src/core/chaineRendus/versionRendus.ts`, CHAINE-1) :
//   · même version « pd1-… » (maquette rendue = dossier de plans) → « à jour » ;
//   · versions différentes                                        → « périmé » : bloquant, le rendu est refusé ;
//   · une des deux versions absente                               → « Version non vérifiée », dit tel quel.
// Une chaîne qui n'a pas le format « pd1- » + 12 caractères hexadécimaux n'est pas une version (l'empreinte projet du
// site, « sq1-… », « mb1-… », etc., est ignorée). Le Studio dépend de son module d'empreinte des plans (`memeVersion`) ;
// ici la comparaison est la même (égalité stricte de deux chaînes non nulles), sans dépendance.
// Pur : aucune horloge, aucun état, aucun nom d'outil interne dans les messages.
// =============================================================================

export type RenduChaine = 'images' | 'film' | 'visite';
export type StatutVersionRendu = 'a-jour' | 'perime' | 'sans-plans' | 'sans-version';

/** Forme d'empreinte acceptée par le Studio (`EmpreinteProjetDessine` : `{ empreinte: 'pd1-…' }`) ou chaîne. */
export type VersionBrute = { readonly empreinte: string } | string | null | undefined;

export interface VerdictVersionRendu {
  readonly rendu: RenduChaine;
  readonly statut: StatutVersionRendu;
  /** Vrai seulement si le rendu et les plans portent la MÊME version « pd1-… ». */
  readonly aJour: boolean;
  /** Vrai si le lancement doit être refusé (version différente de celle des plans). */
  readonly bloquant: boolean;
  readonly versionRendu: string | null;
  readonly versionPlans: string | null;
  /** Message en français, prêt à afficher. */
  readonly message: string;
}

const TEXTES: Readonly<Record<RenduChaine, { aJour: string; prepare: string; perime: string; montre: string; sansVersion: string; siMontre: string }>> = {
  images: { aJour: 'Les images montrent', prepare: 'Les images ont été préparées', perime: 'périmées', montre: 'les images montrent', sansVersion: 'les images n\'ont pas', siMontre: 'si elles montrent' },
  film: { aJour: 'Le film montre', prepare: 'Le film a été préparé', perime: 'périmé', montre: 'le film montre', sansVersion: 'le film n\'a pas', siMontre: 's\'il montre' },
  visite: { aJour: 'La visite montre', prepare: 'La visite a été préparée', perime: 'périmée', montre: 'la visite montre', sansVersion: 'la visite n\'a pas', siMontre: 'si elle montre' },
};

/** Format d'une version des plans : « pd1- » + 12 caractères hexadécimaux minuscules. */
export const FORMAT_VERSION_PLANS = /^pd1-[0-9a-f]{12}$/;

/** Version « pd1-… » lisible, ou null (objet d'empreinte, chaîne, ou rien). Une chaîne d'un autre format est ignorée. */
export function versionLue(v: VersionBrute): string | null {
  const s = v == null ? null : typeof v === 'string' ? v.trim() : typeof v.empreinte === 'string' ? v.empreinte : null;
  return s && FORMAT_VERSION_PLANS.test(s) ? s : null;
}

/** Même version (deux chaînes non nulles égales) — même définition que `memeVersion` du Studio. */
export function memeVersion(a: VersionBrute, b: VersionBrute): boolean {
  const s = (x: VersionBrute): string | null => (x == null ? null : typeof x === 'string' ? x : x.empreinte);
  const x = s(a), y = s(b);
  return x !== null && x === y;
}

/**
 * Verdict de version d'un rendu par rapport au dossier de plans. `versionRendu` : version de la maquette sur laquelle le
 * rendu a été calculé ; `versionPlans` : version écrite sur le dossier de plans (cartouche, `resume.version`).
 */
export function verdictVersionRendu(rendu: RenduChaine, versionRendu: VersionBrute, versionPlans: VersionBrute): VerdictVersionRendu {
  const r = versionLue(versionRendu);
  const p = versionLue(versionPlans);
  const t = TEXTES[rendu];
  const base = { rendu, versionRendu: r, versionPlans: p };
  if (r && p && memeVersion(r, p)) {
    return { ...base, statut: 'a-jour', aJour: true, bloquant: false, message: `${t.aJour} la version des plans (${p}).` };
  }
  if (r && p) {
    return { ...base, statut: 'perime', aJour: false, bloquant: true, message: `${t.prepare} sur la version ${r} du projet, les plans sont en ${p} : ${t.perime}, à refaire sur la version des plans.` };
  }
  if (!p) {
    return { ...base, statut: 'sans-plans', aJour: false, bloquant: false, message: `Version non vérifiée : aucun dossier de plans portant sa version n'a été produit, rien ne garantit que ${t.montre} la version des plans.` };
  }
  return { ...base, statut: 'sans-version', aJour: false, bloquant: false, message: `Version non vérifiée : ${t.sansVersion} de version du projet, impossible de dire ${t.siMontre} la version des plans (${p}).` };
}

/** Un rendu est-il périmé (version différente de celle des plans) ? Les versions absentes ne sont pas « à jour » non plus. */
export function renduPerime(v: VerdictVersionRendu): boolean {
  return v.statut === 'perime';
}
