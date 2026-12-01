// supabase/functions/_shared/finance/bilan/tri.ts
// =============================================================================
// TRI sur flux (T3.6). Module pur et déterministe.
//   van(flux, r)        = Σ flux[t] / (1 + r)^t          (t en mois)
//   triMensuel(flux)    = r tel que van(flux, r) = 0      (dichotomie)
//   annualiser(r)       = (1 + r)^12 − 1
// La dichotomie part d'un encadrement [−99 %, +100 %] par mois, élargi vers le
// haut si besoin ; 200 itérations, arrêt à 1e-12. Sans changement de signe des
// flux, le TRI n'existe pas : null et motif.
// =============================================================================

export function van(flux: readonly number[], tauxPeriode: number): number {
  let s = 0;
  let actualisation = 1;
  for (let t = 0; t < flux.length; t++) {
    if (t > 0) actualisation *= 1 + tauxPeriode;
    s += flux[t] / actualisation;
  }
  return s;
}

export function annualiser(tauxMensuel: number): number {
  return Math.pow(1 + tauxMensuel, 12) - 1;
}

export interface TriBrut { readonly mensuel: number | null; readonly motif?: string }

export function triMensuel(flux: readonly number[]): TriBrut {
  const positifs = flux.some((x) => x > 1e-9);
  const negatifs = flux.some((x) => x < -1e-9);
  if (!positifs || !negatifs) {
    return { mensuel: null, motif: 'flux sans changement de signe : TRI non défini' };
  }
  let bas = -0.99;
  let haut = 1;
  let vBas = van(flux, bas);
  let vHaut = van(flux, haut);
  for (let i = 0; i < 20 && Math.sign(vBas) === Math.sign(vHaut); i++) {
    haut = haut * 2 + 1;
    vHaut = van(flux, haut);
  }
  if (Math.sign(vBas) === Math.sign(vHaut)) {
    return { mensuel: null, motif: 'aucun taux entre −99 % et l\'infini n\'annule la valeur actuelle' };
  }
  for (let i = 0; i < 200 && haut - bas > 1e-12; i++) {
    const milieu = (bas + haut) / 2;
    const v = van(flux, milieu);
    if (v === 0) { bas = milieu; haut = milieu; break; }
    if (Math.sign(v) === Math.sign(vBas)) { bas = milieu; vBas = v; } else { haut = milieu; vHaut = v; }
  }
  return { mensuel: (bas + haut) / 2 };
}
