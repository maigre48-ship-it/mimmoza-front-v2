// BandeauChiffrageTravaux.tsx — BIM-04 (29/11/2026)
// Bandeau du bilan promoteur : d'où vient le coût des travaux (chiffrage du modèle 3D ou ratio), niveau, précision,
// mention « estimation », et le geste inverse (« Revenir au ratio » / « Utiliser le chiffrage du modèle »).
// Sans chiffrage du modèle : rien n'est affiché (ancien comportement intact).
import type { CoutTravauxModele, SourceTravaux } from "../../../lib/bim/chiffrageVersBilan";

const eur = (x: number) => `${Math.round(x).toLocaleString("fr-FR")} €`;

export function BandeauChiffrageTravaux({ cout, source, rehab, onChoisir }: {
  cout: CoutTravauxModele | null;
  source: SourceTravaux;
  rehab: boolean;
  onChoisir: (mode: "modele" | "ratio") => void;
}) {
  if (!cout) return null;
  const actif = source === "modele";
  return (
    <div data-testid="bandeau-chiffrage-travaux" style={{ marginBottom: 16, padding: "12px 16px", borderRadius: 12, border: `1px solid ${actif ? "#84cc16" : "#cbd5e1"}`, background: actif ? "#f7fee7" : "#f8fafc", color: "#0f172a", fontSize: 13 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <strong>{actif ? "Coût des travaux : chiffrage du modèle 3D" : "Coût des travaux : ratio du bilan"}</strong>
          <span style={{ marginLeft: 8, color: "#475569" }}>
            {cout.libelleNiveau} · précision {cout.precisionTexte} · {eur(cout.totalHT)} HT{cout.parM2SDP ? ` · ${Math.round(cout.parM2SDP).toLocaleString("fr-FR")} €/m² SDP` : ""}
          </span>
          <div style={{ marginTop: 4, fontSize: 12, color: "#4d7c0f" }}>{cout.mention}. Mis à jour automatiquement à chaque nouveau chiffrage du modèle.</div>
          {rehab && <div style={{ marginTop: 4, fontSize: 12, color: "#92400e" }}>Mode réhabilitation actif : le montant de la simulation de travaux reste utilisé.</div>}
        </div>
        {!rehab && (actif
          ? <button type="button" onClick={() => onChoisir("ratio")} style={{ padding: "7px 14px", borderRadius: 9, border: "1px solid #94a3b8", background: "#fff", cursor: "pointer", fontWeight: 600 }}>Revenir au ratio</button>
          : <button type="button" onClick={() => onChoisir("modele")} style={{ padding: "7px 14px", borderRadius: 9, border: "1px solid #4d7c0f", background: "#4d7c0f", color: "#fff", cursor: "pointer", fontWeight: 600 }}>Utiliser le chiffrage du modèle</button>)}
      </div>
    </div>
  );
}
