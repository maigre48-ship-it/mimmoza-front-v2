// src/pages/visite/titreOnglet.ts — RECETTE-FIX-1
// Titre de l'onglet de /visite/:id. Avant : « <titre du manifeste> — Visite 360° · Mimmoza » en toutes vues, d'où
// « Démonstration — visite 360° — Visite 360° · Mimmoza » (redondant) et faux en vue maquette (?vue=maquette).
// Maintenant : la mention « visite 360° » déjà portée par le titre n'est pas répétée, et la vue maquette dit « Maquette 3D ».

const SUFFIXE_360 = /(?:^|\s*[—–-]\s*)visite\s*360\s*°?\s*$/iu;

export function titreOngletVisite(titreManifeste: string | null | undefined, vue: string | null | undefined): string {
  const genre = vue === "maquette" ? "Maquette 3D" : "Visite 360°";
  const titre = (titreManifeste ?? "").replace(SUFFIXE_360, "").trim();
  return titre ? `${titre} — ${genre} · Mimmoza` : `${genre} · Mimmoza`;
}
