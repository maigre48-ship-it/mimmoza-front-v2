// supabase/functions/copilot-chat/agent/code-commune-deal.ts
// =============================================================
// BILAN-INDICES-5 (décision d'Albé du 08/12/2026) — CODE COMMUNE DU DEAL envoyé au tchat, SEULEMENT sur la page d'un
// deal : `pageContext.code_insee` avec `pageContext.code_insee_origine = 'deal'` (posé par le site,
// useMarchandDealCopilotSync). Il sert UNIQUEMENT au barème rénovation (coefficient régional) de
// `calculer_bilan_marchand` et de `get_couts_renovation`, en DERNIER recours (après l'entrée du modèle, la parcelle du
// contexte et le code_insee « à plat » de la page). Aucun autre outil ne le lit : resoudreInseeFiable et les outils de
// lieu lisent `parcel.code_insee` et `code_insee` à la racine, jamais `pageContext`.
//
// Règle stricte, dans la lignée de CHAT-FIABILITE-2 (REGLE_AUTRE_LIEU, parcelle de référence) : le code du deal ne sert
// JAMAIS quand l'utilisateur demande une autre adresse ou un autre lieu dans le tchat :
//   · l'entrée de l'outil désigne un lieu (identifiant cadastral, coordonnées, adresse, autre code, autre commune, autre
//     code postal) ;
//   · une adresse a été demandée dans la conversation (get_parcelle_depuis_adresse ce tour, non confirmée, ou résolue au
//     tour précédent) et sa commune n'est pas celle du deal ;
//   · un des derniers messages de l'utilisateur nomme un lieu qui n'est pas celui du deal (code postal ou code commune,
//     numéro et voie, « à <Ville> », arrondissement, « autre adresse / ville / commune / bien », « ailleurs ») ;
//   · les messages de l'utilisateur sont inconnus (appel hors tchat, mission…) : dans le doute, rien.
// Dans ces cas le barème dit « zone inconnue : tarif province » (comportement d'avant ce lot). Module PUR, hormis l'état
// de la conversation (WeakMap sur le contexte, comme parcelle-reference.ts).
// =============================================================
import { etatLieuConversation, inseeVille } from './parcelle-reference.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const RE_INSEE = /^(\d{5}|2[AB]\d{3})$/;

export const ORIGINE_CODE_DEAL = 'deal';
/** Nombre de messages utilisateur relus (le message courant compris). */
export const MESSAGES_UTILISATEUR_RELUS = 3;

/** Code commune du deal porté par le contexte de page (origine « deal », forme valide), sinon null. */
export function codeInseeDuContexteDeal(ctx: unknown): string | null {
  const pc = obj(obj(ctx).pageContext);
  if (pc.code_insee_origine !== ORIGINE_CODE_DEAL) return null;
  const c = (txt(pc.code_insee) ?? '').toUpperCase();
  return RE_INSEE.test(c) ? c : null;
}

// ── Messages de l'utilisateur du tour (et des tours précédents), notés par le serveur du tchat ──
const MESSAGES = new WeakMap<object, string[]>();
const texteMessage = (m: unknown): string => {
  const o = obj(m);
  if (typeof o.content === 'string') return o.content;
  if (Array.isArray(o.content)) return o.content.map((b) => (obj(b).type === 'text' ? String(obj(b).text ?? '') : '')).join(' ');
  return '';
};
/**
 * À appeler une fois par tour, avant la boucle d'outils : retient le message courant et les précédents messages de
 * l'utilisateur (historique au format Anthropic), au plus MESSAGES_UTILISATEUR_RELUS.
 */
export function retenirMessagesUtilisateur(ctx: object, messageCourant: string | null | undefined, historique: readonly unknown[] | null | undefined): void {
  if (!ctx || typeof ctx !== 'object') return;
  const precedents = (Array.isArray(historique) ? historique : []).filter((m) => obj(m).role === 'user').map(texteMessage).filter((t) => t.trim());
  const courant = txt(messageCourant);
  // Le message courant peut déjà figurer en fin d'historique : pas de doublon.
  const liste = courant && precedents[precedents.length - 1]?.trim() !== courant ? [...precedents, courant] : precedents;
  MESSAGES.set(ctx, liste.slice(-MESSAGES_UTILISATEUR_RELUS));
}

// ── Lieu du deal (ce que le contexte en sait) ──
const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const nomLieu = (t: string) => sansAccents(t).replace(/[^a-z0-9]+/g, ' ').trim();
interface LieuDeal { code: string; codesPostaux: string[]; textes: string[] }
function lieuDuDeal(ctx: unknown, code: string): LieuDeal {
  const c = obj(ctx), deal = obj(c.activeDeal), listing = obj(c.listing);
  const textes = [c.city, listing.city, deal.address, deal.title].map(txt).filter((x): x is string => !!x).map(nomLieu);
  const codesPostaux = [c.zip_code, listing.zip_code].map(txt).filter((x): x is string => !!x);
  for (const t of [deal.address].map(txt)) for (const m of (t ?? '').matchAll(/\b(\d{5})\b/g)) codesPostaux.push(m[1]);
  return { code, codesPostaux, textes };
}
/** Paris : « 75016 » (code postal) et « 75116 » (code commune) désignent le même arrondissement. */
const memeArrondissementParis = (a: string, b: string) => /^75[01]\d\d$/.test(a) && /^75[01]\d\d$/.test(b) && a.slice(3) === b.slice(3);
const codeDuDeal = (x: string, l: LieuDeal) => {
  const c = x.trim().toUpperCase();
  return c === l.code || l.codesPostaux.includes(c) || memeArrondissementParis(c, l.code) || l.codesPostaux.some((cp) => memeArrondissementParis(c, cp));
};
const dansLeDeal = (fragment: string, l: LieuDeal) => {
  const f = nomLieu(fragment);
  return !!f && l.textes.some((t) => t === f || t.includes(f) || f.includes(t) && t.length >= 3);
};

// Avec numéro : toutes les voies ; sans numéro : seulement les voies sans autre sens courant (pas « place de parking »,
// « en cours de travaux »).
const MOTS_VIDES = new Set(['de', 'la', 'le', 'les', 'l', 'des', 'du', 'd', 'a', 'au', 'aux', 'en', 'et', 'pour', 'sur', 'bis', 'ter']);
/** La voie citée est-elle celle du deal ? Même numéro (s'il y en a un) et même premier mot du nom de la voie. */
function voieDuDeal(fragment: string, l: LieuDeal): boolean {
  const mots = nomLieu(fragment).split(' ').filter((m) => m && !MOTS_VIDES.has(m));
  const numero = /^\d+$/.test(mots[0] ?? '') ? mots.shift()! : null;
  mots.shift(); // type de voie
  const nom = mots[0];
  if (!nom) return false;
  return l.textes.some((t) => {
    const tm = t.split(' ');
    return tm.includes(nom) && (!numero || tm.includes(numero));
  });
}
const VOIES = 'rue|avenue|av|boulevard|bd|place|chemin|allee|impasse|quai|route|cours|square|passage|villa|cite|lotissement|residence|hameau|lieu dit|lieu-dit';
const RE_VOIE_NUMERO = new RegExp(`\\b\\d{1,4}\\s*(?:bis|ter)?\\s*,?\\s+(?:${VOIES})\\b\\.?\\s+[a-z0-9'-]+(?:\\s+[a-z0-9'-]+){0,3}`, 'g');
const RE_VOIE_NOM = /\b(?:rue|avenue|boulevard|bd|allee|impasse|quai|chemin)\s+(?:de\s+la\s+|de\s+l'|des\s+|du\s+|de\s+)?[a-z0-9'-]+(?:\s+[a-z0-9'-]+){0,2}/g;
const RE_AUTRE = /\b(?:autre|nouvelle|nouvel|different|differente)s?\s+(?:adresse|ville|commune|bien|lieu|quartier|region|departement|logement|appartement|maison|immeuble|secteur|zone)\b|\bailleurs\b/;
const RE_ARRONDISSEMENT = /\b\d{1,2}\s*(?:e|er|eme)\s+arrondissement\b|\bdans\s+le\s+\d{1,2}\s*(?:e|er|eme)\b/;
// « à Lyon », « sur Nantes », « près de Bordeaux », « en Île-de-France » : mot à majuscule suivi d'une minuscule (pas « HT »).
const RE_VILLE = /(?:^|[\s(,;:])(?:à|a|au|aux|sur|dans|vers|pres de|près de|en|de)\s+((?:la |le |les |l')?[A-ZÀ-Ý][a-zà-ÿ'’]+(?:[\s-]+(?:sur|sous|en|le|la|les|de|du|des|d'|l'|et)?[\s-]*[A-ZÀ-Ý][a-zà-ÿ'’]+)*)/g;
const MOTS_NON_LIEU = new Set(['mimmoza', 'mimmozia', 'monsieur', 'madame', 'janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']);

/** Raison pour laquelle le texte de l'utilisateur nomme un lieu qui n'est pas le deal, ou null. Pure. */
export function lieuAutreQueLeDeal(texte: string, l: LieuDeal): string | null {
  const brut = texte ?? '';
  const t = sansAccents(brut);
  if (RE_AUTRE.test(t)) return 'autre lieu annoncé';
  // Codes postaux / codes commune (5 caractères), hors montants (« 50000 € », « 12000 euros »).
  for (const m of brut.matchAll(/(?<![\d.,])\b(\d{5}|2[AB]\d{3})\b(?![.,]\d|\s*(?:€|euros?\b|eur\b|k€|m²|m2\b|%))/g)) {
    if (!codeDuDeal(m[1], l)) return `code ${m[1]}`;
  }
  for (const re of [RE_VOIE_NUMERO, RE_VOIE_NOM]) for (const m of t.matchAll(re)) if (!voieDuDeal(m[0], l)) return `adresse « ${m[0].trim()} »`;
  if (RE_ARRONDISSEMENT.test(t)) return 'arrondissement';
  for (const m of brut.matchAll(RE_VILLE)) {
    const nom = m[1].replace(/^(?:la |le |les |l')/i, '');
    if (MOTS_NON_LIEU.has(nomLieu(nom))) continue;
    if (!dansLeDeal(nom, l)) return `lieu « ${nom} »`;
  }
  return null;
}

const CHAMPS_LIEU = ['cadastral_ref', 'parcel_id', 'idu', 'lat', 'lng', 'lon', 'address', 'adresse', 'code_insee', 'commune_insee', 'code_commune', 'commune', 'city', 'zip_code', 'code_postal'];

/**
 * Pourquoi le code du deal NE DOIT PAS servir pour cet appel (raison), ou null s'il peut servir.
 * `entree` : entrée de l'outil (et son travaux_bareme). Pure, hormis l'état de conversation lu sur ctx.
 */
export function refusCodeDuDeal(entree: Record<string, unknown>, ctx: object): string | null {
  const code = codeInseeDuContexteDeal(ctx);
  if (!code) return 'pas de code du deal';
  const l = lieuDuDeal(ctx, code);
  for (const src of [obj(entree), obj(obj(entree).travaux_bareme)]) {
    for (const k of CHAMPS_LIEU) {
      const v = src[k];
      if (v === undefined || v === null || v === '') continue;
      const s = typeof v === 'string' ? v.trim() : String(v);
      if ((k === 'code_insee' || k === 'commune_insee' || k === 'code_commune' || k === 'zip_code' || k === 'code_postal') && codeDuDeal(s, l)) continue;
      if ((k === 'commune' || k === 'city') && dansLeDeal(s, l)) continue;
      return `entrée de l'outil : ${k}`;
    }
  }
  const lieu = etatLieuConversation(ctx);
  if (lieu.adresseNonConfirmeeCeTour) return 'adresse demandée dans le tchat (non confirmée)';
  for (const p of [lieu.ceTour, lieu.tourPrecedent]) {
    if (!p) continue;
    const codes = [p.codeInsee, p.inseeAdresse, p.idu.slice(0, 5)].filter((x): x is string => !!x);
    if (!codes.some((x) => x.toUpperCase() === code || memeArrondissementParis(x, code))) return 'adresse demandée dans le tchat (autre commune)';
  }
  const messages = MESSAGES.get(ctx);
  if (!messages) return 'messages de l’utilisateur inconnus';
  for (const m of messages) {
    const r = lieuAutreQueLeDeal(m, l);
    if (r) return `message de l’utilisateur : ${r}`;
  }
  return null;
}

/** Code commune du deal utilisable pour le barème rénovation de cet appel, sinon undefined. */
export function codeCommuneDuDealPourBareme(entree: Record<string, unknown>, ctx: object): string | undefined {
  return refusCodeDuDeal(entree, ctx) === null ? codeInseeDuContexteDeal(ctx) ?? undefined : undefined;
}
