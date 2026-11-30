import ts from '../../../node_modules/typescript/lib/typescript.js';
import { readFileSync } from 'node:fs';
let ko = 0;
for (const f of process.argv.slice(2)) {
  const r = ts.transpileModule(readFileSync(f, 'utf8'), { reportDiagnostics: true, fileName: f, compilerOptions: { target: 99, module: 99 } });
  const d = r.diagnostics ?? [];
  console.log((d.length ? 'KO ' : 'ok ') + f + (d.length ? ' ' + d.map((x) => ts.flattenDiagnosticMessageText(x.messageText, '\n')).join(' | ') : ''));
  ko += d.length;
}
process.exit(ko ? 1 : 0);
