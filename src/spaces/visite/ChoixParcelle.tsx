// src/spaces/visite/ChoixParcelle.tsx
// =============================================================================
// Choix direct de la parcelle depuis la maquette 3D (onglet Jardin, panneau « Images & film pro ») : référence
// cadastrale saisie (« AB 123 », « 64102 AB 123 » ou IDU 14 caractères), adresse du terrain → parcelle sous le point
// (IGN), ou clic sur la carte cadastrale. La parcelle choisie donne sa forme au jardin ; elle est posée
// centrée sous la maison, puis placée à la main (le plan n'est pas géoréférencé).
// Mêmes services que la confirmation de parcelle du chat (api-adresse.data.gouv.fr, apicarto.ign.fr).
// Recherche partagée avec le champ « Parcelle(s) » de l'écran de la visite (rechercheParcelles.ts) : plusieurs
// références (« AI 2 + AI 3 ») donnent une parcelle réunie (PARCELLES-CHAMP-1, 12/12/2026).
// =============================================================================
import { lazy, Suspense, useRef, useState, type FormEvent } from "react";
import { Hash, Loader2, MapPin, Search } from "lucide-react";
import {
  centreParcelle, chercherAdresses, libelleParcelle, parcelleSousLePoint, rechercherParcelles, type Adresse, type Parcelle,
} from "@/lib/maquette3d/rechercheParcelles";

const ParcelMapSelector = lazy(() => import("@/spaces/promoteur/foncier/ParcelMapSelector"));


export interface ChoixParcelleProps {
  readonly onChoisir: (geo: Parcelle, libelle: string) => void;
  /**
   * Parcelle déjà en place (VISITE-RESTES-1, 11/12/2026) : le formulaire est remplacé par une ligne compacte
   * (référence + « Changer ») ; « Changer » rouvre le choix. Absent : formulaire toujours affiché.
   */
  readonly actuelle?: { readonly libelle: string; readonly detail?: string } | null;
  /** Commune (INSEE) de la parcelle déjà en place : une référence sans code commune y est cherchée. */
  readonly inseeConnu?: string | null;
}

export default function ChoixParcelle({ onChoisir, actuelle = null, inseeConnu = null }: ChoixParcelleProps) {
  const [changer, setChanger] = useState(false);
  const [requete, setRequete] = useState("");
  const [reference, setReference] = useState("");
  const [suggestions, setSuggestions] = useState<Adresse[]>([]);
  const [adresse, setAdresse] = useState<Adresse | null>(null);
  const [parcelle, setParcelle] = useState<Parcelle | null>(null);
  /** Libellé de la parcelle trouvée par sa référence (« Parcelles AI 0002 + AI 0003 · Ascain ») ; null : libelleParcelle. */
  const [libelleTrouve, setLibelleTrouve] = useState<string | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [carte, setCarte] = useState(false);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const minuteur = useRef<number | null>(null);

  const saisir = (q: string): void => {
    setRequete(q);
    if (minuteur.current) window.clearTimeout(minuteur.current);
    if (q.trim().length < 3) { setSuggestions([]); return; }
    minuteur.current = window.setTimeout(() => { void chercherAdresses(q, 5).then(setSuggestions).catch(() => setSuggestions([])); }, 250);
  };
  const choisirAdresse = async (a: Adresse): Promise<void> => {
    setAdresse(a); setRequete(a.label); setSuggestions([]); setParcelle(null); setLibelleTrouve(null); setNotes(null); setErreur(null);
    setOccupe("Recherche de la parcelle sous l'adresse…");
    try {
      const p = await parcelleSousLePoint(a);
      setParcelle(p);
      if (!p) { setCarte(true); setErreur("Aucune parcelle sous ce point : cliquez-la sur la carte."); }
    } catch {
      setCarte(true);
      setErreur("Recherche de la parcelle impossible : cliquez-la sur la carte.");
    } finally {
      setOccupe(null);
    }
  };
  const valider = (e: FormEvent): void => {
    e.preventDefault();
    if (requete.trim().length < 3) return;
    setOccupe("Recherche de l'adresse…");
    void chercherAdresses(requete, 1).then((l) => (l[0] ? choisirAdresse(l[0]) : (setOccupe(null), setErreur("Adresse introuvable : précisez-la.")))).catch(() => { setOccupe(null); setErreur("Recherche de l'adresse impossible."); });
  };
  const chercherReference = (e: FormEvent): void => {
    e.preventDefault();
    setErreur(null); setNotes(null); setParcelle(null); setLibelleTrouve(null); setOccupe("Recherche au cadastre…");
    void rechercherParcelles(reference, { inseeConnu: adresse?.citycode ?? inseeConnu })
      .then((r) => {
        if (r.etat === "erreur") {
          setErreur(r.motif === "commune" ? `${r.message} Ou indiquez d'abord l'adresse ci-dessous.` : r.message);
          return;
        }
        setParcelle(r.geo);
        setLibelleTrouve(r.libelle);
        setNotes(r.notes.length ? r.notes.join(" ") : null);
        const c = centreParcelle(r.geo);
        const insee = String(r.geo.properties["code_insee"] ?? "");
        if (!adresse && c && insee) setAdresse({ label: r.libelle, citycode: insee, lat: c.lat, lon: c.lon });
      })
      .catch(() => setErreur("Recherche impossible : le cadastre IGN ne répond pas. Réessayez ou passez par l'adresse."))
      .finally(() => setOccupe(null));
  };
  const utiliser = (p: Parcelle): void => {
    const libelle = libelleTrouve ?? libelleParcelle(p);
    setChanger(false);
    setParcelle(null);
    setLibelleTrouve(null);
    setNotes(null);
    setCarte(false);
    onChoisir({ ...p, properties: { ...p.properties, ...(adresse ? { adresse: adresse.label } : {}) } }, libelle);
  };
  const contenance = typeof parcelle?.properties["contenance"] === "number" ? ` · ${Math.round(parcelle.properties["contenance"] as number).toLocaleString("fr-FR")} m²` : "";

  if (actuelle && !changer) {
    return (
      <div className="m3d-choix-parcelle m3d-parcelle-choisie">
        <p className="m3d-aide"><MapPin aria-hidden="true" /><span><strong>{actuelle.libelle}</strong>{actuelle.detail ? ` · ${actuelle.detail}` : ""}</span></p>
        <button type="button" className="m3d-outil" onClick={() => setChanger(true)} aria-label={`Changer de parcelle (actuelle : ${actuelle.libelle})`}>Changer</button>
      </div>
    );
  }

  return (
    <div className="m3d-choix-parcelle">
      {actuelle && (
        <p className="m3d-aide m3d-parcelle-garder">
          <span>Parcelle actuelle : <strong>{actuelle.libelle}</strong></span>
          <button type="button" className="m3d-lien-simple" onClick={() => setChanger(false)}>Garder</button>
        </p>
      )}
      <label className="m3d-etiquette" htmlFor="m3d-ref-cadastrale">Parcelle cadastrale</label>
      <form className="m3d-recherche" onSubmit={chercherReference} role="search">
        <Hash aria-hidden="true" />
        <input id="m3d-ref-cadastrale" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Ex. AB 123 ou AB 123 + AB 124" autoCapitalize="characters" spellCheck={false} />
        <button type="submit" className="m3d-fermer" aria-label="Trouver la parcelle par sa référence"><Search aria-hidden="true" /></button>
      </form>
      <p className="m3d-aide">Section et numéro (avis de taxe foncière, acte, cadastre.gouv.fr) ; plusieurs parcelles voisines : « AB 123 + AB 124 ». Sans code commune, l'adresse ci-dessous donne la commune.</p>
      <label className="m3d-etiquette" htmlFor="m3d-adresse-terrain">Ou adresse du terrain</label>
      <form className="m3d-recherche" onSubmit={valider} role="search">
        <MapPin aria-hidden="true" />
        <input id="m3d-adresse-terrain" value={requete} onChange={(e) => saisir(e.target.value)} placeholder="Adresse du terrain…" />
        <button type="submit" className="m3d-fermer" aria-label="Chercher la parcelle"><Search aria-hidden="true" /></button>
      </form>
      {suggestions.length > 0 && (
        <ul className="m3d-suggestions">
          {suggestions.map((s) => <li key={`${s.label}-${s.lat}`}><button type="button" onClick={() => void choisirAdresse(s)}>{s.label}</button></li>)}
        </ul>
      )}
      {occupe && <p className="m3d-aide" role="status"><Loader2 className="m3d-tourne" aria-hidden="true" /> {occupe}</p>}
      {erreur && <p className="m3d-aide m3d-alerte" role="status">{erreur}</p>}
      {notes && <p className="m3d-aide m3d-alerte" role="status">{notes}</p>}
      {parcelle && (
        <div className="m3d-parcelle-trouvee">
          <p className="m3d-aide"><strong>{libelleTrouve ?? libelleParcelle(parcelle)}</strong>{contenance}</p>
          <button type="button" className="m3d-outil m3d-outil-fort" onClick={() => utiliser(parcelle)}>Utiliser cette parcelle</button>
        </div>
      )}
      {adresse && !carte && <button type="button" className="m3d-lien-simple" onClick={() => setCarte(true)}>Choisir sur la carte cadastrale</button>}
      {carte && adresse && (
        <Suspense fallback={<p className="m3d-aide"><Loader2 className="m3d-tourne" aria-hidden="true" /> Chargement de la carte…</p>}>
          <ParcelMapSelector
            communeInsee={adresse.citycode}
            selectedIds={parcelle ? [String(parcelle.properties["idu"] ?? parcelle.properties["id"] ?? "")] : []}
            selectedParcels={[]}
            initialCenter={{ lat: adresse.lat, lon: adresse.lon }}
            initialZoom={18}
            heightPx={220}
            onToggleParcel={(id: string, feature?: { geometry?: unknown; properties?: Record<string, unknown> | null }) => {
              if (feature?.geometry) {
                setParcelle({ type: "Feature", geometry: feature.geometry as Parcelle["geometry"], properties: { ...(feature.properties ?? {}), idu: id } });
                setLibelleTrouve(null);
                setNotes(null);
                setErreur(null);
              }
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
