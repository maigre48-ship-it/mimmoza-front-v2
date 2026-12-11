import { readFileSync } from 'node:fs';
const W = await import(process.env.HOME + '/mnt/mimmozia-studio/node_modules/web-ifc/web-ifc-api-node.js');
const api = new W.IfcAPI();
api.SetWasmPath(process.env.HOME + '/mnt/mimmozia-studio/node_modules/web-ifc/', true);
await api.Init(undefined, true);
const t0 = Date.now();
const id = api.OpenModel(new Uint8Array(readFileSync(process.argv[2])), { COORDINATE_TO_ORIGIN: true });
console.log('schema', api.GetModelSchema(id), Date.now() - t0, 'ms');
const all = api.GetAllLines(id); const c = {};
for (let i = 0; i < all.size(); i++) { const n = api.GetNameFromTypeCode(api.GetLineType(id, all.get(i))); c[n] = (c[n] || 0) + 1; }
console.log(Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ':' + v).join(' '));
const wall = api.GetLineIDsWithType(id, W.IFCWALL).get(0);
console.log(JSON.stringify(api.GetLine(id, wall, false)).slice(0, 600));
const rel = api.GetLineIDsWithType(id, W.IFCRELDEFINESBYPROPERTIES).get(3);
const r = api.GetLine(id, rel, false); const d = api.GetLine(id, r.RelatingPropertyDefinition.value, false);
console.log(JSON.stringify(d).slice(0, 400)); console.log(JSON.stringify(api.GetLine(id, (d.HasProperties||d.Quantities)[0].value, false)));
let n = 0, t1 = Date.now(); api.StreamAllMeshes(id, (m) => { if (n++ === 0) { const g = m.geometries.get(0); console.log('mesh', m.expressID, JSON.stringify(g.color), g.flatTransformation.length); const geo = api.GetGeometry(id, g.geometryExpressID); console.log('v', geo.GetVertexDataSize(), 'i', geo.GetIndexDataSize()); } });
console.log('meshes', n, Date.now() - t1, 'ms', 'IFCWALL code', W.IFCWALL, typeof api.GetNameFromTypeCode, typeof api.StreamMeshes, typeof api.GetTypeCodeFromName);
console.log(api.GetNameFromTypeCode(W.IFCWALL));
