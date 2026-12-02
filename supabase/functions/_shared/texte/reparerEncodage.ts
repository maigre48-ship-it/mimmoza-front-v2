// =============================================================================
// Réparation du mojibake des sources publiques françaises
// -----------------------------------------------------------------------------
// Le symptôme : « HÃ´pital de la Reine » au lieu de « Hôpital de la Reine »,
// observé dans les servitudes d'utilité publique renvoyées par l'API Carto de
// l'IGN.
//
// La cause n'est PAS chez nous. `Response.json()` décode en UTF-8, correctement.
// Le texte arrive déjà abîmé : quelque part en amont, des octets UTF-8 ont été
// relus comme du Latin-1 puis ré-encodés en UTF-8. « ô » (0xC3 0xB4) devient
// alors « Ã´ » (0xC3 0x83 0xC2 0xB4). C'est un grand classique des jeux de
// données publics français, où les chaînes transitent par des exports CSV et des
// bases dont l'encodage n'est pas déclaré.
//
// On ne peut pas corriger la source : on répare à la frontière, au moment où la
// donnée entre chez nous — et jamais plus tard, pour ne pas réparer deux fois.
// =============================================================================

/**
 * Signatures caractéristiques d'un texte UTF-8 relu en Latin-1.
 *
 * `Ã` suivi d'une lettre accentuée couvre l'essentiel du français (à â ä é è ê
 * ë î ï ô ö ù û ü ç). `Â` précède les caractères de la plage 0x80-0xBF :
 * espaces insécables, degrés, guillemets typographiques. `â€` ouvre les
 * apostrophes et tirets typographiques.
 */
/**
 * Caractères que produit la plage 0x80-0x9F quand elle est relue en CP1252.
 *
 * C'est le piège de ce bug : le mojibake réel n'est PAS du Latin-1 pur mais du
 * CP1252, où ces vingt-sept octets donnent des caractères hors plage octet —
 * l'apostrophe typographique ’ devient U+2019 (8217), le tiret cadratin —
 * U+2014. Or ces deux-là sont omniprésents dans les libellés d'urbanisme
 * français (« Château d'eau », « Cimetière — voisinage »).
 *
 * Sans cette table, la reconstitution des octets abandonnait dès la première
 * apostrophe et laissait la chaîne abîmée.
 */
const CP1252_VERS_OCTET: Record<number, number> = {
  0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
  0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
  0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C,
  0x017E: 0x9E, 0x0178: 0x9F,
};

/** Les mêmes caractères, pour la détection : `Ã` suivi de l'un d'eux. */
const SUITE_CP1252 = Object.keys(CP1252_VERS_OCTET)
  .map((c) => String.fromCharCode(Number(c)))
  .join('');

const SIGNES_MOJIBAKE = new RegExp(
  `Ã[\\x80-\\xBF${SUITE_CP1252}]|Â[\\x80-\\xBF]|â€`,
);

/**
 * Le texte porte-t-il les marques d'un double encodage ?
 *
 * Utilisé comme garde : réparer un texte sain le CASSERAIT — « Ça va » contient
 * un « Ç » parfaitement légitime qu'une conversion aveugle transformerait en
 * charabia.
 */
export function ressembleAMojibake(texte: string): boolean {
  return SIGNES_MOJIBAKE.test(texte);
}

// =============================================================================
// URBA-3 — ACCENTS PERDUS À LA SOURCE (« Lin?aire de diversit? commerciale »)
// -----------------------------------------------------------------------------
// Autre défaut, constaté le 02/12/2026 dans les prescriptions du GPU de Saint-Cloud (92064_PLU_20120705) : les
// octets de la réponse contiennent un VRAI « ? » (0x3F) à la place de chaque lettre accentuée — la donnée a été
// convertie en ASCII avant publication. Aucun décodage ne peut la retrouver : on ne rétablit un mot QUE s'il figure
// dans un lexique fermé du vocabulaire de l'urbanisme (sinon le « ? » reste, et rien n'est inventé). Une URL ou une
// requête (« parcelle?code_insee= ») ne forme jamais un mot du lexique : elle n'est pas touchée.
// =============================================================================

const LEXIQUE_ACCENTS = (
  'linéaire linéaires diversité remplacé remplacée chaussée chaussées réservé réservée réservés réservées élargissement ' +
  'boisé boisés classé classés classée protégé protégée protégés protégées élément éléments intérêt végétal végétale ' +
  'végétalisé végétalisée végétalisés aménagement aménagements aménager préservation préserver périmètre périmètres ' +
  'opération opérations création sécurité accès désigné désignée délimité délimitée délimités écologique écologiques ' +
  'continuité continuités paysagère paysagères entrée façade façades défini définie définies hauteur général générale ' +
  'règlement réglementaire réglementaires équipement équipements public publique collectivité propriété propriétés ' +
  'emprise réservation bâti bâtie bâtis bâtiment bâtiments patrimoine patrimoniale remarquable remarquables arbre ' +
  'secteur secteurs zone zones constructibilité inconstructible récréatif récréative sportif loisirs agricole ' +
  'implantation implantations prescription prescriptions alignement alignements ilôt îlot îlots voirie piéton piétons ' +
  'piétonnier piétonnière cyclable cheminement cheminements liaison liaisons accessibilité activité activités ' +
  'artisanat artisanale commerce commerces commerciale commerciaux rez-de-chaussée étage étages logement logements ' +
  'aéroport aérodrome dégagement télécommunications électrique électricité hydraulique énergie géométrique ' +
  'intérieur extérieur dépôt dépôts école écoles collège lycée crèche hôpital hôpitaux église château châteaux ' +
  'forêt forêts rivière rivières étang étangs fossé fossés ruisseau marché marchés théâtre musée ' +
  'où là déjà même mêmes être après très'
).split(' ');
const LEXIQUE_ACCENTS_SET = new Set(LEXIQUE_ACCENTS);
const VARIANTES_ACCENT = ['é', 'è', 'ê', 'à', 'â', 'ô', 'î', 'û', 'ù', 'ç', 'ë', 'ï'];

/** Mot avec « ? » → mot du lexique (casse conservée), ou null. Au plus deux « ? » par mot. */
function motRetabli(mot: string): string | null {
  const bas = mot.toLowerCase();
  const nb = (bas.match(/\?/g) ?? []).length;
  if (!nb || nb > 2) return null;
  let candidats = [bas];
  for (let k = 0; k < nb; k++) candidats = candidats.flatMap((c) => VARIANTES_ACCENT.map((v) => c.replace('?', v)));
  const trouve = candidats.find((c) => LEXIQUE_ACCENTS_SET.has(c));
  if (!trouve) return null;
  return [...trouve].map((ch, i) => (mot[i] && mot[i] !== '?' && mot[i] === mot[i].toUpperCase() && mot[i] !== mot[i].toLowerCase() ? ch.toUpperCase() : ch)).join('');
}

/** Le texte porte-t-il un « ? » DANS un mot (signe d'accents perdus à la source) ? */
export function accentsPerdus(texte: string): boolean {
  return /[A-Za-zÀ-ÿ]\?[A-Za-zÀ-ÿ]|[A-Za-zÀ-ÿ]{2}\?(?=[\s,.;:)]|$)/.test(texte);
}

/** URBA-3 — rétablit les mots du lexique dont les accents ont été remplacés par « ? », et « 5? du Code » → « 5° du Code ». */
export function retablirAccentsPerdus(texte: string): string {
  if (!texte || !texte.includes('?') || !accentsPerdus(texte)) return texte;
  return texte
    .replace(/(?<=[\s(]|^)(?:[A-Za-zÀ-ÿ-]*\?[A-Za-zÀ-ÿ-]*)+(?=[\s,.;:)']|$)/g, (mot) => (/[A-Za-zÀ-ÿ]/.test(mot) ? motRetabli(mot) ?? mot : mot))
    .replace(/\b(\d{1,2}|[IVX]{1,4}|n)\?(?=\s*(?:du|de|des|\d))/g, '$1°');
}

/**
 * Répare un texte doublement encodé. Retourne l'entrée inchangée si elle est
 * saine, ou si la réparation produit un résultat pire.
 * URBA-3 : rétablit aussi les accents remplacés par « ? » à la source (lexique fermé, voir plus haut).
 */
export function reparerEncodage(texte: string): string {
  if (texte && texte.includes('?')) texte = retablirAccentsPerdus(texte);
  if (!texte || !ressembleAMojibake(texte)) return texte;

  try {
    // Chaque caractère de la chaîne abîmée correspond à UN octet de l'original.
    // On reconstitue ces octets, puis on les relit en UTF-8 — l'inverse exact de
    // l'erreur commise en amont.
    const octets = new Uint8Array(texte.length);
    for (let i = 0; i < texte.length; i++) {
      const code = texte.charCodeAt(i);
      // Un caractère hors plage octet vient soit de la table CP1252 ci-dessus,
      // soit d'ailleurs — auquel cas ce n'est pas du mojibake et on renonce.
      const octet = CP1252_VERS_OCTET[code] ?? (code <= 0xff ? code : null);
      if (octet === null) return texte;
      octets[i] = octet;
    }

    // `fatal: true` fait échouer les séquences UTF-8 invalides plutôt que de
    // semer des « � » : mieux vaut garder le texte abîmé que le rendre illisible.
    const repare = new TextDecoder('utf-8', { fatal: true }).decode(octets);

    // Garde-fou : si la réparation laisse encore des marques, c'est qu'on s'est
    // trompé de diagnostic. On préfère l'original.
    return ressembleAMojibake(repare) ? texte : repare;
  } catch {
    return texte;
  }
}

/**
 * Applique la réparation à toutes les chaînes d'une structure, en profondeur.
 *
 * Pratique sur une réponse d'API entière : on ne veut pas énumérer à la main
 * les champs susceptibles de porter des accents, et en oublier un.
 */
export function reparerEncodageProfond<T>(valeur: T): T {
  if (typeof valeur === 'string') return reparerEncodage(valeur) as unknown as T;
  if (Array.isArray(valeur)) return valeur.map(reparerEncodageProfond) as unknown as T;
  if (valeur && typeof valeur === 'object') {
    const sortie: Record<string, unknown> = {};
    for (const [cle, v] of Object.entries(valeur as Record<string, unknown>)) {
      sortie[cle] = reparerEncodageProfond(v);
    }
    return sortie as unknown as T;
  }
  return valeur;
}
