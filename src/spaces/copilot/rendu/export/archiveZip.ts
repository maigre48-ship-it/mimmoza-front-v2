// src/spaces/copilot/rendu/export/archiveZip.ts
// BANQUE-PJ-1 — archive .zip minimale, écrite sans bibliothèque (aucun paquet ajouté) : fichiers STOCKÉS sans
// compression (méthode 0). Les PDF et les images sont déjà compressés : la compression n'apporterait presque rien, et
// les fichiers sont ainsi remis octet pour octet (leur empreinte SHA-256 reste vérifiable). Noms en UTF-8 (bit 11).
// Limites assumées : pas de ZIP64 (moins de 65 535 fichiers et de 4 Go au total ; les pièces sont plafonnées à 150 Mo).
// Pure : mêmes entrées et même date → mêmes octets.

export interface EntreeZip { readonly nom: string; readonly octets: Uint8Array }

const TABLE_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(o: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < o.length; i++) c = TABLE_CRC[(c ^ o[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Date et heure au format MS-DOS (heure locale, à 2 s près ; 1980 au plus tôt). */
function dateDos(d: Date): { heure: number; jour: number } {
  const an = Math.max(1980, d.getFullYear());
  return { heure: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2), jour: ((an - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

export function archiveZip(entrees: readonly EntreeZip[], date: Date = new Date()): Uint8Array {
  if (entrees.length > 0xfffe) throw new Error('Archive : trop de fichiers.');
  const noms = new Set<string>();
  const enc = new TextEncoder();
  const { heure, jour } = dateDos(date);
  const locaux: Uint8Array[] = [];
  const centraux: Uint8Array[] = [];
  let decalage = 0;
  for (const e of entrees) {
    if (!e.nom || noms.has(e.nom)) throw new Error(`Archive : nom de fichier vide ou en double (« ${e.nom} »).`);
    noms.add(e.nom);
    const nom = enc.encode(e.nom);
    const crc = crc32(e.octets);
    const taille = e.octets.byteLength;
    const l = new Uint8Array(30 + nom.length);
    const vl = new DataView(l.buffer);
    vl.setUint32(0, 0x04034b50, true); vl.setUint16(4, 20, true); vl.setUint16(6, 0x0800, true); vl.setUint16(8, 0, true);
    vl.setUint16(10, heure, true); vl.setUint16(12, jour, true); vl.setUint32(14, crc, true);
    vl.setUint32(18, taille, true); vl.setUint32(22, taille, true); vl.setUint16(26, nom.length, true); vl.setUint16(28, 0, true);
    l.set(nom, 30);
    const c = new Uint8Array(46 + nom.length);
    const vc = new DataView(c.buffer);
    vc.setUint32(0, 0x02014b50, true); vc.setUint16(4, 20, true); vc.setUint16(6, 20, true); vc.setUint16(8, 0x0800, true); vc.setUint16(10, 0, true);
    vc.setUint16(12, heure, true); vc.setUint16(14, jour, true); vc.setUint32(16, crc, true);
    vc.setUint32(20, taille, true); vc.setUint32(24, taille, true); vc.setUint16(28, nom.length, true);
    // extra 0, commentaire 0, disque 0, attributs internes 0, attributs externes 0
    vc.setUint32(42, decalage, true);
    c.set(nom, 46);
    locaux.push(l, e.octets);
    centraux.push(c);
    decalage += l.length + taille;
    if (decalage > 0xffffffff) throw new Error('Archive : plus de 4 Go.');
  }
  const tailleCentral = centraux.reduce((s, c) => s + c.length, 0);
  const fin = new Uint8Array(22);
  const vf = new DataView(fin.buffer);
  vf.setUint32(0, 0x06054b50, true); vf.setUint16(8, entrees.length, true); vf.setUint16(10, entrees.length, true);
  vf.setUint32(12, tailleCentral, true); vf.setUint32(16, decalage, true);
  const total = new Uint8Array(decalage + tailleCentral + 22);
  let p = 0;
  for (const m of [...locaux, ...centraux, fin]) { total.set(m, p); p += m.length; }
  return total;
}
