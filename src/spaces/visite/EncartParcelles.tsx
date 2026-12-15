// src/spaces/visite/EncartParcelles.tsx
// =============================================================================
// Champ « Parcelle(s) » toujours visible sur l'écran de la visite 3D, sous le titre (PARCELLES-CHAMP-1, 12/12/2026 ;
// demande d'Albé : modifier le numéro de parcelle, voire additionner plusieurs parcelles, directement sur l'écran).
//   · le champ est prérempli avec la ou les références en place (« AI 0002 + AI 0003 ») et se modifie directement :
//     Entrée = recherche au cadastre puis pose de la maison (même chaîne que l'onglet Jardin : choisirParcelle) ;
//   · plusieurs parcelles : « AI 2 + AI 3 » (ou « , » « ; »), ou « + Ajouter une parcelle » ; chacune en puce
//     retirable (×) ; parcelles voisines réunies en un seul contour (unionParcelles.ts) ;
//   · commune : celle de la parcelle en place, sinon le code INSEE saisi, sinon un champ commune / adresse court ;
//   · grand écran : à droite du titre, déplié ; tablette et téléphone (≤ 1024 px, paysage bas) : replié sur une ligne
//     sous le titre, déplié au toucher — la maquette n'est pas masquée.
// La recherche (turf compris) est chargée à la première validation : rien de plus au chargement de la visite.
// =============================================================================
import { useRef, useState, type FormEvent } from "react";
import { ChevronDown, Hash, Loader2, MapPin, Plus, Search, X } from "lucide-react";
import { refsParcelle, type ReglageParcelle } from "../../lib/maquette3d/parcelle";
import { libelleCourtReference, lireReferenceCadastrale, lireSaisieParcelles, texteSaisieParcelles } from "../../lib/maquette3d/referenceCadastrale";

export interface EncartParcellesProps {
  /** Parcelle en place (null : jardin autour du bâtiment, aucune parcelle). */
  readonly parcelle: ReglageParcelle | null;
  /** Parcelle (ou union) trouvée : la visite pose la maison dessus (choisirParcelle). `notes` : remarques à afficher. */
  readonly onChoisir: (geo: unknown, libelle: string, notes: readonly string[]) => void;
}

/** Écrans où le champ est sur une ligne repliable (mêmes requêtes que visiteMaquette3D.css : tablette, téléphone). */
const REPLIABLE = "(max-width: 1024px), (max-height: 520px) and (min-width: 561px)";
/** Téléphone (portrait ou paysage bas) : la rangée des étages se pose sous TOUT l'en-tête (VisiteMaquette3D). */
export const ECRAN_TELEPHONE = "(max-width: 760px), (max-height: 520px) and (min-width: 561px)";

/** Commune affichée : partie du libellé après « · » (« Parcelle AI 0002 · Ascain »), sinon le code INSEE. */
function communeAffichee(p: ReglageParcelle | null): string {
  if (!p) return "";
  const i = p.libelle.lastIndexOf(" · ");
  return i >= 0 ? p.libelle.slice(i + 3) : p.insee ?? "";
}

export default function EncartParcelles({ parcelle, onChoisir }: EncartParcellesProps) {
  const refs = refsParcelle(parcelle);
  const texteEnPlace = refs.length ? texteSaisieParcelles(refs) : "";
  const [texte, setTexte] = useState(texteEnPlace);
  const [replie, setReplie] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(REPLIABLE).matches);
  const [commune, setCommune] = useState("");
  const [communeOuverte, setCommuneOuverte] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);

  // Parcelle changée ailleurs (onglet Jardin, Annuler / Rétablir, sauvegarde reprise) : le champ suit (ajusté au
  // rendu, sans effet — https://react.dev/learn/you-might-not-need-an-effect).
  const [suivi, setSuivi] = useState(texteEnPlace);
  if (suivi !== texteEnPlace) { setSuivi(texteEnPlace); setTexte(texteEnPlace); }

  const inseeEnPlace = parcelle?.insee ?? null;
  const saisieSansCommune = !inseeEnPlace && texte.trim() !== "" && lireSaisieParcelles(texte).communeManquante;
  const communeVisible = communeOuverte || saisieSansCommune;

  const valider = async (saisie: string): Promise<void> => {
    if (occupe) return;
    setErreur(null); setNotes(null);
    const s = lireSaisieParcelles(saisie, inseeEnPlace);
    // Même ensemble que celui en place (et pas d'autre commune demandée) : rien à refaire.
    const memes = s.refs.length === refs.length && !s.invalides.length && !commune.trim()
      && s.refs.every((r, i) => { const e = lireReferenceCadastrale(refs[i]); return !!e && e.insee === r.insee && e.section === r.section && e.numero === r.numero; });
    if (memes) { setTexte(texteEnPlace); return; }
    setOccupe(true);
    try {
      const { chercherAdresses, rechercherParcelles } = await import("../../lib/maquette3d/rechercheParcelles");
      let insee = inseeEnPlace;
      if (commune.trim()) {
        const a = await chercherAdresses(commune.trim(), 1).catch(() => null);
        if (!a) { setErreur("Recherche de la commune impossible : réessayez, ou saisissez le code INSEE (ex. 64065 AI 2)."); return; }
        if (!a[0]) { setErreur(`Commune « ${commune.trim()} » introuvable.`); return; }
        insee = a[0].citycode;
      }
      const r = await rechercherParcelles(saisie, { inseeConnu: insee });
      if (r.etat === "erreur") { setErreur(r.message); if (r.motif === "commune") setCommuneOuverte(true); return; }
      setNotes(r.notes.length ? r.notes.join(" ") : null);
      setCommune(""); setCommuneOuverte(false);
      // Parcelles retenues = celles déjà en place (l'ajout refusé, par exemple) : la maison n'est pas reposée (une
      // correction à la main est gardée, pas d'étape d'historique inutile).
      if (r.idus.length === refs.length && r.idus.every((x, i) => x === refs[i])) { setTexte(texteEnPlace); return; }
      onChoisir(r.geo, r.libelle, r.notes);
    } catch {
      setErreur("Cadastre IGN indisponible pour le moment : réessayez dans un instant.");
    } finally {
      setOccupe(false);
    }
  };
  const soumettre = (e: FormEvent): void => { e.preventDefault(); void valider(texte); };
  const retirer = (i: number): void => { void valider(texteSaisieParcelles(refs.filter((_, k) => k !== i))); };
  const ajouter = (): void => {
    const t = texte.trim().replace(/[+,;]\s*$/, "").trim();
    setTexte(t ? `${t} + ` : "");
    window.setTimeout(() => { const c = champ.current; if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }, 0);
  };

  const nom = communeAffichee(parcelle);
  const surface = parcelle ? `${parcelle.surface_m2.toLocaleString("fr-FR")} m²` : "";
  const courts = refs.map((x) => { const r = lireReferenceCadastrale(x); return r ? libelleCourtReference(r) : x; });
  const resume = parcelle
    ? `${courts.length ? courts.join(" + ") : parcelle.libelle}${nom && courts.length ? ` · ${nom}` : ""} — ${surface}`
    : "Aucune parcelle";

  return (
    <section className={`m3d-parcelles${replie ? " replie" : ""}`} aria-label="Parcelle(s) du terrain">
      <button type="button" className="m3d-parcelles-bascule" aria-expanded={!replie} onClick={() => setReplie((r) => !r)}
        title={replie ? "Modifier la ou les parcelles" : "Replier"}>
        <MapPin aria-hidden="true" /><span>{resume}</span><ChevronDown aria-hidden="true" />
      </button>
      <div className="m3d-parcelles-corps">
        <p className="m3d-parcelles-tete">
          <span className="m3d-parcelles-titre"><MapPin aria-hidden="true" />Parcelle{refs.length > 1 ? "s" : "(s)"}</span>
          {parcelle
            ? <span className="m3d-parcelles-info">{courts.length ? (nom ? `${nom} — ` : "") : `${parcelle.libelle} — `}{surface}</span>
            : <span className="m3d-parcelles-info">aucune</span>}
          {!communeVisible && <button type="button" className="m3d-lien-simple m3d-parcelles-autre" onClick={() => setCommuneOuverte(true)} disabled={occupe}>Autre commune</button>}
        </p>
        <form className="m3d-recherche m3d-parcelles-saisie" onSubmit={soumettre} role="search">
          <Hash aria-hidden="true" />
          <input ref={champ} value={texte} onChange={(e) => { setTexte(e.target.value); setErreur(null); setNotes(null); }} disabled={occupe}
            aria-label="Référence(s) cadastrale(s) — plusieurs : AI 2 + AI 3" placeholder="Ex. AI 2 ou AI 2 + AI 3"
            autoCapitalize="characters" autoComplete="off" spellCheck={false} enterKeyHint="go" />
          <button type="button" className="m3d-parcelles-ajouter" onClick={ajouter} disabled={occupe} aria-label="Ajouter une parcelle" title="Ajouter une parcelle (« + » dans le champ)">
            <Plus aria-hidden="true" />Ajouter
          </button>
          <button type="submit" className="m3d-fermer" aria-label="Poser la maison sur cette ou ces parcelles" title="Valider (Entrée)" disabled={occupe}>
            {occupe ? <Loader2 className="m3d-tourne" aria-hidden="true" /> : <Search aria-hidden="true" />}
          </button>
        </form>
        {refs.length > 1 && (
          <div className="m3d-parcelles-puces" role="list" aria-label="Parcelles réunies">
            {courts.map((c, i) => (
              <span key={refs[i]} className="m3d-parcelles-puce" role="listitem">
                {c}
                <button type="button" onClick={() => retirer(i)} disabled={occupe} aria-label={`Retirer la parcelle ${c}`}><X aria-hidden="true" /></button>
              </span>
            ))}
          </div>
        )}
        {communeVisible && (
          <form className="m3d-recherche m3d-parcelles-commune" onSubmit={soumettre}>
            <MapPin aria-hidden="true" />
            <input value={commune} onChange={(e) => setCommune(e.target.value)} disabled={occupe} aria-label="Commune ou adresse du terrain"
              placeholder="Commune ou adresse du terrain" autoComplete="off" />
          </form>
        )}
        {occupe && <p className="m3d-aide" role="status"><Loader2 className="m3d-tourne" aria-hidden="true" /> Recherche au cadastre…</p>}
        {erreur && <p className="m3d-aide m3d-alerte" role="alert">{erreur}</p>}
        {!erreur && notes && <p className="m3d-aide m3d-alerte" role="status">{notes}</p>}
      </div>
    </section>
  );
}
