// src/spaces/promoteur/bilan-promoteur/EncadreEcartMoteurUnique.tsx
// BILAN-BASCULE-1 — encadré discret « écart avec le moteur unique », poste par poste.
// Affiché seulement si VITE_BILAN_MOTEUR_UNIQUE=parallele : les montants de la page restent ceux de l'ancien calcul.
// BILAN-BASCULE-3 : affiche aussi la base du prix de vente et le taux de TVA retenus.
import React from "react";
import type { EcartIndicateur, EcartPoste } from "./bilanMoteurUnique";

const eur = (v: number) => { try { return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v); } catch { return `${Math.round(v)} €`; } };
const signe = (v: number, unite: string) => `${v > 0 ? "+" : ""}${unite === "€" ? eur(v) : `${v.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${unite}`}`;
const val = (v: number | null, unite: string) => (v === null ? "—" : unite === "€" ? eur(v) : `${v.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`);

export function EncadreEcartMoteurUnique({ postes, indicateurs, baseEtTaux }: { postes: readonly EcartPoste[]; indicateurs: readonly EcartIndicateur[]; baseEtTaux?: string }) {
  const cell: React.CSSProperties = { padding: "3px 6px", textAlign: "right", whiteSpace: "nowrap" };
  return (
    <details style={{ marginTop: 12, border: "1px dashed #cbd5e1", borderRadius: 10, padding: "8px 12px", background: "#f8fafc", fontSize: 12, color: "#475569" }}>
      <summary style={{ cursor: "pointer", fontWeight: 700 }}>
        Écart avec le moteur unique — {postes.length === 0 ? "aucun poste ne diffère" : `${postes.length} poste(s) différent(s)`} (comparaison, montants affichés inchangés)
      </summary>
      {baseEtTaux && <div style={{ marginTop: 8, fontWeight: 600 }}>Base de prix et TVA retenues par le moteur unique : {baseEtTaux}</div>}
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
        <thead>
          <tr style={{ color: "#64748b" }}>
            <th style={{ textAlign: "left", padding: "3px 6px" }}>Poste</th>
            <th style={cell}>Affiché</th><th style={cell}>Moteur unique</th><th style={cell}>Écart</th>
            <th style={{ textAlign: "left", padding: "3px 6px" }}>Pourquoi</th>
          </tr>
        </thead>
        <tbody>
          {postes.map((p, k) => (
            <tr key={`p${k}`} style={{ borderTop: "1px solid #e2e8f0" }}>
              <td style={{ padding: "3px 6px" }}>{p.label}</td>
              <td style={cell}>{eur(p.ancien)}</td><td style={cell}>{eur(p.unique)}</td><td style={cell}>{signe(p.ecart, "€")}</td>
              <td style={{ padding: "3px 6px" }}>{p.explication}</td>
            </tr>
          ))}
          {indicateurs.map((i, k) => (
            <tr key={`i${k}`} style={{ borderTop: "1px solid #e2e8f0" }}>
              <td style={{ padding: "3px 6px" }}>{i.libelle}</td>
              <td style={cell}>{val(i.ancien, i.unite)}</td><td style={cell}>{val(i.unique, i.unite)}</td>
              <td style={cell}>{i.ecart === null ? "—" : signe(i.ecart, i.unite)}</td>
              <td style={{ padding: "3px 6px" }}>{i.explication}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
