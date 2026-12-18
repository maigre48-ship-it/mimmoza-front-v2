// M09-M11-BIM-1 — export IFC 4 de la maquette proposée : syntaxe STEP (en-tête, références, GlobalId), contenu,
// déterminisme, et OUVERTURE PAR LE VRAI web-ifc (dépendance déjà présente pour la visionneuse ; test sauté sinon).
import assert from "node:assert/strict";
import test from "node:test";
import { controlerIfc } from "./ifcControle.ts";
import { guidIfc, ifcDepuisMaquette, logementDeLaPiece, murDeLOuverture, reelStep, RESERVE_IFC, texteStep } from "./ifcMaquette.ts";
import { MAQUETTE_SYNTHETIQUE_BIM1 as M } from "./__fixtures__/maquetteSynthetiqueBim1.ts";
import { chargerWebIfcNode } from "../../spaces/copilot/studio3d/visionneuseIfc/essaiIfc.aide.test.ts";

const O = { empreinte: "fnv1a32:essai001", emisLe: "2026-12-18T09:00:00.000Z", titre: "Essai synthétique — été" };

test("écriture STEP : chaînes (apostrophe, accents en \\X2\\), réels avec point décimal, GlobalId de 22 caractères", () => {
  assert.equal(texteStep("L'Été"), "'L''\\X2\\00C9\\X0\\t\\X2\\00E9\\X0\\'");
  assert.equal(texteStep("a\\b"), "'a\\\\b'");
  assert.equal(reelStep(2), "2.");
  assert.equal(reelStep(-0.00001), "0.");
  assert.equal(reelStep(2.70004), "2.7");
  const g = guidIfc("x");
  assert.match(g, /^[0-3][0-9A-Za-z_$]{21}$/);
  assert.equal(guidIfc("x"), g);
  assert.notEqual(guidIfc("mur:0:1"), guidIfc("mur:0:2"));
  assert.deepEqual(logementDeLaPiece("0-b1n0/A01-sejour", "Séjour · A01 (T3)"), { code: "A01", typologie: "T3" });
  assert.equal(logementDeLaPiece("0-b1n0-cage", "Hall"), null);
});

test("ouverture → mur porteur : sur l'axe, dans la longueur ; ailleurs : aucun", () => {
  const murs = M.murs!.filter((m) => m.niveau === 0);
  const p = murDeLOuverture(M.ouvertures[0], murs)!;
  assert.equal(p.index, 0);
  assert.ok(Math.abs(p.debut - 7) < 1e-9 && Math.abs(p.largeur - 1.2) < 1e-9);
  assert.equal(murs[murDeLOuverture(M.ouvertures[2], murs)!.index].nature, "cloison");
  assert.equal(murDeLOuverture(M.ouvertures[4], M.murs!.filter((m) => m.niveau === 1)), null);
});

test("fichier IFC 4 bien formé : en-tête ISO 10303-21, références existantes, GlobalId uniques, ASCII, réserve LOD 200", () => {
  const f = ifcDepuisMaquette(M, O);
  const c = controlerIfc(f.texte);
  assert.deepEqual(c.controles_en_echec, []);
  assert.equal(c.valide, true);
  assert.equal(c.schema, "IFC4");
  assert.equal(c.entites, f.resume.entites);
  assert.ok(c.guids > 50);
  const l = f.texte.split("\n");
  assert.equal(l[0], "ISO-10303-21;");
  assert.equal(l[4], "FILE_SCHEMA(('IFC4'));");
  assert.equal(l.at(-2), "END-ISO-10303-21;");
  assert.match(l[2], /Maquette indicative, LOD 200, \\X2\\00E0\\X0\\ reprendre par un BET \/ architecte/);
  assert.match(f.texte, /IFCPROPERTYSET\('[^']{22}',\$,'Mimmoza_Reserves'/);
  assert.equal(RESERVE_IFC, "Maquette indicative, LOD 200, à reprendre par un BET / architecte");
  // Contenu : 14 murs, 2 planchers + 1 toiture, 2 portes, 1 fenêtre et 1 baie (la fenêtre orpheline n'est pas exportée), 1 escalier, 4 pièces, 2 logements.
  assert.deepEqual({ ...f.resume, entites: 0, constats: [] }, {
    schema: "IFC4", entites: 0, niveaux: 2, murs: 14, dalles: 3, portes: 2, fenetres: 2, escaliers: 1, espaces: 4, logements: 2, ouvertures_sans_mur: 1, constats: [],
  });
  assert.equal(c.types.IFCWALL, 14);
  assert.equal(c.types.IFCOPENINGELEMENT, 4);
  assert.equal(c.types.IFCRELVOIDSELEMENT, 4);
  assert.equal(c.types.IFCRELFILLSELEMENT, 4);
  assert.equal(c.types.IFCBUILDINGSTOREY, 2);
  assert.equal(c.types.IFCZONE, 2);
  assert.equal(c.types.IFCARBITRARYPROFILEDEFWITHVOIDS, 1, "trémie percée dans la dalle du R+1");
  assert.match(f.texte, /IFCSLAB\([^\n]*\.ROOF\.\);/);
  assert.match(f.texte, /IFCSLAB\([^\n]*\.BASESLAB\.\);/);
  assert.match(f.texte, /IFCSTAIR\([^\n]*\.STRAIGHT_RUN_STAIR\.\);/);
  assert.match(f.texte, /IFCPROPERTYSINGLEVALUE\('LoadBearing',\$,IFCBOOLEAN\(\.F\.\),\$\)/);
  assert.ok(f.resume.constats.some((x) => /sans mur porteur/.test(x)));
  // Déterministe à l'octet ; une autre empreinte change les identifiants.
  assert.equal(ifcDepuisMaquette(M, O).texte, f.texte);
  assert.notEqual(ifcDepuisMaquette(M, { ...O, empreinte: "fnv1a32:autre" }).texte, f.texte);
});

test("contrôle de syntaxe : refuse une référence vers une entité absente, un GlobalId en double, un mauvais schéma", () => {
  const t = ifcDepuisMaquette(M, O).texte;
  assert.match(controlerIfc(t.replace("#4=IFCAXIS2PLACEMENT3D(#1,#2,#3);", "#4=IFCAXIS2PLACEMENT3D(#1,#2,#999999);")).controles_en_echec.join(" "), /#999999, inexistant/);
  const g = /IFCSITE\('([^']{22})'/.exec(t)![1], gb = /IFCBUILDING\('([^']{22})'/.exec(t)![1];
  assert.match(controlerIfc(t.replace(`IFCBUILDING('${gb}'`, `IFCBUILDING('${g}'`)).controles_en_echec.join(" "), /déjà porté/);
  assert.equal(controlerIfc(t, "IFC2X3").valide, false);
  assert.equal(controlerIfc(t.replace("END-ISO-10303-21;", "")).valide, false);
  assert.equal(controlerIfc(t.replace("ENDSEC;\nDATA;", "ENDSEC;\nDATA;\n#0=IFCWALL('é');")).valide, false);
});

const lib = await chargerWebIfcNode();
test("ouvert par le VRAI web-ifc : schéma IFC4, murs, dalles, menuiseries maillés ; murs percés ; menuiserie à sa place", { skip: lib ? false : "web-ifc absent" }, () => {
  const api = lib!.api as unknown as {
    OpenModel(o: Uint8Array, s?: unknown): number; CloseModel(id: number): void; GetModelSchema(id: number): string;
    GetLineType(id: number, e: number): number; GetNameFromTypeCode(t: number): string;
    StreamAllMeshes(id: number, cb: (m: { expressID: number; geometries: { size(): number; get(i: number): { geometryExpressID: number; flatTransformation: number[] } } }) => void): void;
    GetGeometry(id: number, g: number): { GetVertexData(): number; GetVertexDataSize(): number; GetIndexDataSize(): number };
    GetVertexArray(p: number, n: number): Float32Array;
  };
  const f = ifcDepuisMaquette(M, O);
  const id = api.OpenModel(new TextEncoder().encode(f.texte), { COORDINATE_TO_ORIGIN: false });
  try {
    assert.equal(api.GetModelSchema(id), "IFC4");
    const parType: Record<string, number> = {};
    const bornes: Record<string, number[][]> = {};
    let mursPerces = 0;
    api.StreamAllMeshes(id, (m) => {
      const t = api.GetNameFromTypeCode(api.GetLineType(id, m.expressID));
      parType[t] = (parType[t] ?? 0) + 1;
      let tri = 0;
      for (let i = 0; i < m.geometries.size(); i++) tri += api.GetGeometry(id, m.geometries.get(i).geometryExpressID).GetIndexDataSize() / 3;
      if (t === "IfcWall" && tri > 12) mursPerces++;
      const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (let i = 0; i < m.geometries.size(); i++) {
        const pg = m.geometries.get(i), g = api.GetGeometry(id, pg.geometryExpressID), v = api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize()), T = pg.flatTransformation;
        for (let k = 0; k < v.length; k += 6) {
          const p = [0, 1, 2].map((j) => T[j] * v[k] + T[4 + j] * v[k + 1] + T[8 + j] * v[k + 2] + T[12 + j]);
          for (let j = 0; j < 3; j++) { mn[j] = Math.min(mn[j], p[j]); mx[j] = Math.max(mx[j], p[j]); }
        }
      }
      (bornes[t] ??= []).push([...mn, ...mx]);
    });
    assert.deepEqual(parType, { IfcWall: 14, IfcSlab: 3, IfcDoor: 2, IfcWindow: 2, IfcStair: 1, IfcSite: 1 });
    assert.equal(mursPerces, 4, "4 murs percés (porte d'entrée, fenêtre, porte de la cloison, baie) : un mur plein = 12 triangles");
    // web-ifc : Y vertical, plan (x, −z). Porte d'entrée : façade sud, x de 7 à 8,2 m, du sol à 2,10 m.
    const porte = bornes.IfcDoor.find((b) => Math.abs((b[0] + b[3]) / 2 - 7.6) < 0.01)!;
    assert.ok(porte, "porte d'entrée à sa place");
    assert.ok(Math.abs(porte[3] - porte[0] - 1.2) < 0.01 && Math.abs(porte[1]) < 0.01 && Math.abs(porte[4] - 2.1) < 0.01);
    // Escalier : du rez-de-chaussée (0) au R+1 (2,70 m).
    assert.ok(Math.abs(bornes.IfcStair[0][4] - 2.7) < 0.01);
  } finally {
    api.CloseModel(id);
  }
});
