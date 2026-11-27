import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

/** Text of each page, read through the PDF's own page tree. Handles the uncompressed or Flate streams our demo PDFs use. */
export function pdfPages(path: string): string[] {
  const pdf = readFileSync(path).toString('latin1');
  const objects = new Map<number, string>();
  for (const m of pdf.matchAll(/(\d+) 0 obj\n([\s\S]*?)\nendobj/g)) objects.set(Number(m[1]), m[2]);
  const root = Number(/\/Root (\d+) 0 R/.exec(pdf)![1]);
  const pagesRef = Number(/\/Pages (\d+) 0 R/.exec(objects.get(root)!)![1]);
  const kids = [.../\/Kids \[([^\]]*)\]/.exec(objects.get(pagesRef)!)![1].matchAll(/(\d+) 0 R/g)].map((m) => Number(m[1]));
  return kids.map((kid) => {
    const body = objects.get(Number(/\/Contents (\d+) 0 R/.exec(objects.get(kid)!)![1]))!;
    const raw = Buffer.from(/stream\n([\s\S]*)\nendstream/.exec(body)![1], 'latin1');
    const stream = (body.includes('/FlateDecode') ? inflateSync(raw) : raw).toString('latin1');
    return [...stream.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1].replace(/\\(.)/g, '$1')).join(' ').replace(/\s+/g, ' ');
  });
}
