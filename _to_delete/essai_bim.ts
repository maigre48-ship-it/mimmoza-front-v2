import { actionDepuisDemande } from '../src/lib/bim/commandesBim.ts';
for (const t of ['Fais-moi la DPGF détaillée','Combien coûtent les travaux ?','Produis la maquette BIM','Télécharge la DPGF Excel','Télécharge l’IFC','Applique mes prix']) console.log(t, '=>', actionDepuisDemande(t));
