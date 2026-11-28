// src/lib/revue/synthese.ts
// =============================================================================
// VIS-84 — Synthèse des remarques de revue pour Mimmo (outil Edge `revue_commentaires`)
// et pour l'en-tête du panneau de revue. PUR, sans IA : les remarques sont classées par
// thème avec des mots-clés, et chaque thème donne UNE proposition de modification
// rattachée au geste existant du Studio. Mimmo propose ; rien n'est relancé sans accord.
// =============================================================================

import { formatTemps, libelleAncrage, type Fil } from "./modele.ts";

export type Theme = "materiaux" | "lumiere" | "mobilier" | "ouvertures" | "facade" | "exterieurs" | "cadrage" | "autre";

export interface DefTheme {
  readonly id: Theme;
  readonly libelle: string;
  readonly motif: RegExp;
  /** Proposition de modification (geste du Studio ou du chat). */
  readonly proposition: string;
}

const sansAccents = (t: string): string => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’]/g, "'");

export const THEMES: readonly DefTheme[] = [
  { id: "materiaux", libelle: "Matériaux et finitions", motif: /\b(faience|carrel|parquet|sol|revetement|peinture|teinte|couleur|enduit|bois|marbre|beton|credence|plan de travail|mur|plafond|matiere|materiau|finition)/,
    proposition: "changer le matériau ou la teinte concernés (catalogue de matières du Studio), puis relancer le rendu de la vue" },
  { id: "lumiere", libelle: "Lumière", motif: /\b(eclair|lumi|sombre|clair|obscur|eclairage|lampe|luminaire|soleil|ombre|nuit|jour)/,
    proposition: "éclaircir la pièce (exposition, lumières allumées ou heure du soleil) et relancer la vue" },
  { id: "mobilier", libelle: "Mobilier et aménagement", motif: /\b(meuble|mobilier|canape|lit|table|chaise|cuisine|ilot|placard|rangement|dressing|amenag|deco)/,
    proposition: "modifier l'aménagement avec l'architecte d'intérieur (remplacer, déplacer ou retirer le meuble)" },
  { id: "ouvertures", libelle: "Ouvertures", motif: /\b(fenetre|baie|porte|ouverture|volet|vitr|velux)/,
    proposition: "ajuster l'ouverture dans le dessin du bâtiment (taille, position, menuiserie)" },
  { id: "facade", libelle: "Façade et volumes", motif: /\b(facade|toit|toiture|balcon|terrasse|bardage|garde-corps|attique|volume|hauteur|etage)/,
    proposition: "retoucher la façade ou le volume dans le dessin du bâtiment (style de façade, balcons, toiture)" },
  { id: "exterieurs", libelle: "Extérieurs", motif: /\b(jardin|arbre|vegeta|plante|haie|pelouse|allee|parking|clotur|portail|piscine)/,
    proposition: "compléter les abords (végétation, allées, clôtures) et relancer la vue extérieure" },
  { id: "cadrage", libelle: "Cadrage et montage", motif: /\b(cadrage|angle|camera|plan |travelling|drone|musique|duree|trop long|trop court|transition|vitesse)/,
    proposition: "modifier le scénario du film ou le cadrage de la vue (durée, plans, musique)" },
];

export function themeDe(texte: string): DefTheme | null {
  const t = sansAccents(texte);
  return THEMES.find((d) => d.motif.test(t)) ?? null;
}

export interface Remarque {
  readonly numero: number;
  readonly lieu: string;
  readonly texte: string;
  readonly auteur: string;
  readonly role: "proprietaire" | "relecteur";
  readonly reponses: number;
  readonly theme: Theme;
}

export interface Proposition {
  readonly theme: Theme;
  readonly libelle: string;
  readonly proposition: string;
  readonly remarques: readonly number[];
}

export interface SyntheseRevue {
  readonly ouverts: number;
  readonly traites: number;
  readonly remarques: readonly Remarque[];
  readonly propositions: readonly Proposition[];
  /** « 3 remarques ouvertes : changer la faïence (Salle de bain), éclaircir le séjour (Séjour)… » */
  readonly phrase: string;
}

const court = (t: string, n = 70): string => {
  const s = t.replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
};

/** Synthèse des fils OUVERTS (les traités sont comptés, pas détaillés). */
export function syntheseRevue(fils: readonly Fil[], titres: Readonly<Record<string, string>> = {}, max = 12): SyntheseRevue {
  const ouverts = fils.filter((f) => f.racine.statut === "ouvert");
  const remarques: Remarque[] = ouverts.slice(0, max).map((f) => {
    // Le thème se lit sur le fil entier (une réponse précise souvent la demande).
    const tout = [f.racine.texte, ...f.reponses.map((r) => r.texte)].join(" ");
    return {
      numero: f.numero, lieu: libelleAncrage(f.racine.ancrage, titres), texte: court(f.racine.texte, 240), auteur: f.racine.auteur, role: f.racine.role,
      reponses: f.reponses.length, theme: themeDe(tout)?.id ?? "autre",
    };
  });
  const propositions: Proposition[] = [];
  for (const d of THEMES) {
    const r = remarques.filter((x) => x.theme === d.id).map((x) => x.numero);
    if (r.length) propositions.push({ theme: d.id, libelle: d.libelle, proposition: d.proposition, remarques: r });
  }
  const autres = remarques.filter((x) => x.theme === "autre").map((x) => x.numero);
  if (autres.length) propositions.push({ theme: "autre", libelle: "Autres remarques", proposition: "préciser la demande avec l'auteur avant de modifier", remarques: autres });
  const n = ouverts.length;
  const lieuCourt = (r: Remarque) => {
    const a = fils.find((f) => f.numero === r.numero)?.racine.ancrage;
    if (!a) return "";
    if (a.type === "panorama") return titres[a.panorama] ?? a.panorama;
    if (a.type === "image") return `vue ${titres[a.vue] ?? a.vue}`;
    return `film ${formatTemps(a.temps_s)}`;
  };
  const phrase = n === 0
    ? (fils.length ? `Aucune remarque ouverte (${fils.length} traitée${fils.length > 1 ? "s" : ""}).` : "Aucune remarque pour l'instant.")
    : `${n} remarque${n > 1 ? "s" : ""} ouverte${n > 1 ? "s" : ""} : ` +
      remarques.slice(0, 5).map((r) => `${court(r.texte, 60).replace(/^./, (c) => c.toLowerCase())} (${lieuCourt(r)})`).join(", ") +
      (n > 5 ? `, et ${n - 5} autre${n - 5 > 1 ? "s" : ""}` : "") + ".";
  return { ouverts: n, traites: fils.length - n, remarques, propositions, phrase };
}
