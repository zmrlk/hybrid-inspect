// Renders the Halvorn pack document: the four warranty pages of public/demo/warranty-hx.pdf,
// unchanged, plus page 5 with the approved field action catalogue that pack.json cites.
// Usage: node scripts/demo/halvorn/make-pack.mjs (CHROME_BIN overrides the Chrome executable).
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const out = join(root, 'public/demo/halvorn');
const chrome = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const parts = JSON.parse(await readFile(join(root, 'public/demo/parts.json'), 'utf8'));
const pack = JSON.parse(await readFile(join(out, 'pack.json'), 'utf8'));
const title = 'Halvorn Industrial Pumps — Limited Warranty, HX Series (fictional)';
const partName = Object.fromEntries(parts.map((p) => [p.partNumber, p.name]));

// The first four pages must match warranty-hx.txt word for word; tests/unit/demo/halvorn.test.ts checks it.
const pages = [
  {
    heading: '1. Scope of coverage',
    blocks: [
      '1.1 Mechanical seals, bearings and the motor are covered for 24 months from the production year on the serial plate. A leaking mechanical seal is a covered defect.',
      '1.2 Impellers are covered for 12 months from the production year on the serial plate. The exclusions on page 3 apply throughout this term.',
      '1.3 This warranty applies to the HX-450, HX-850 and HX-1200. Use the serial-year table on page 2 to determine eligibility for a 2026 claim.',
      '1.4 A claim must identify a defect in a covered component. A routine inspection with no defect, or a symptom with no identified faulty component, is insufficient evidence.',
    ],
  },
  {
    heading: '2. Coverage by serial number',
    blocks: [
      '2.1 Read the two digits between the hyphens as the production year. For 2026 claims, units from 2025 and 2026 are covered, units from 2024 are covered for mechanical seals only, and units from 2023 and earlier are out of warranty.',
      [
        ['Year segment', 'Production year', 'Status for a 2026 claim'],
        ['26', '2026', 'Covered components in clauses 1.1 and 1.2'],
        ['25', '2025', 'Covered components in clauses 1.1 and 1.2'],
        ['24', '2024', 'Mechanical seals only'],
        ['23 or lower', '2023 or earlier', 'Out of warranty'],
      ],
      '2.2 A legible serial number is required for any claim. If the serial number cannot be read, the claim needs a new photo of the nameplate.',
      '2.3 For example, HX450-26-0417 identifies a 2026 HX-450. HX1200-22-0031 identifies a 2022 HX-1200, which is out of warranty for every component.',
    ],
  },
  {
    heading: '3. Exclusions',
    blocks: [
      '3.1 Dry running. Damage caused by running the pump without liquid in the casing is excluded.',
      '3.2 Cavitation. Damage caused by vapour bubbles collapsing inside the pump is excluded.',
      '3.3 Thermal overload damage to the impeller is excluded. Scorch marks on an impeller vane are evidence of thermal overload.',
      '3.4 Installation without the inlet strainer excludes damage caused by operating the pump in that condition.',
      '3.5 Damage caused by unauthorised disassembly is excluded.',
    ],
  },
  {
    heading: '4. Claim procedure and spare parts',
    blocks: [
      '4.1 Submit a clear photo of the nameplate and a photo showing the defect.',
      '4.2 Attach the service card with the model, serial number, symptoms and work performed.',
      '4.3 Give the part number from the row that fits the model on the plate. A catalogue listing alone does not establish warranty coverage.',
      [
        ['Part number', 'Name', 'Fits models'],
        ...parts.map(({ partNumber, name, fits }) => [partNumber, name, fits.join(', ')]),
      ],
    ],
  },
  {
    heading: '5. Approved field actions',
    blocks: [
      '5.1 A service partner may perform on site only the actions in this table, on the model named in the row, with the listed part. Any other repair needs the network\'s approval first.',
      [
        ['Action', 'Title', 'Model', 'Part'],
        ...pack.FieldAction.map((a) => [
          a.id, a.title, a.parts.map((p) => partModel(p.partNumber)).join(', ') || 'All HX models',
          a.parts.map((p) => `${p.partNumber} ${partName[p.partNumber]}`).join(', ') || 'None',
        ]),
      ],
      '5.2 Isolate and drain the pump before any action. Replace a leaking mechanical seal with the seal kit for the model, then refill, vent and run a 10-minute leak check.',
      '5.3 Do not open, run or repair a pump on site when an impeller vane shows scorch marks. Isolate it, keep the impeller and file a claim with photos.',
      '5.4 Scorch marks alone do not settle the cause of failure. The warranty officer decides after inspecting the returned impeller. A casting defect found on it is a covered defect under clause 1.2.',
      '5.5 When the service van has no matching part, the network ships it from the warehouse and the visit ends with parts needed.',
    ],
  },
];

function partModel(partNumber) {
  const row = parts.find((p) => p.partNumber === partNumber);
  if (!row) throw new Error(`pack.json cites unknown part ${partNumber}`);
  return row.fits.join(', ');
}

const escape = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const footer = (index) => `Page ${index + 1} of ${pages.length}`;

function renderBlock(block) {
  if (typeof block === 'string') return `<p>${escape(block)}</p>`;
  const rows = block.map((row, index) => {
    const tag = index === 0 ? 'th' : 'td';
    return '<tr>' + row.map((cell) => `<${tag}>${escape(cell)}</${tag}>`).join('') + '</tr>';
  });
  return `<table>${rows.join('')}</table>`;
}

const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escape(title)}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 12pt/1.5 Arial, sans-serif; color: #17221e; }
  section { position: relative; height: 296mm; padding: 19mm 18mm; break-after: page; }
  section:last-child { break-after: auto; }
  header { font: 10pt Arial, sans-serif; border-bottom: 1pt solid #57645c; padding-bottom: 4mm; }
  h1 { font: bold 24pt/1.2 Georgia, serif; margin: 9mm 0; }
  p { margin: 0 0 6mm; }
  table { border-collapse: collapse; width: 100%; font-size: 10pt; margin: 4mm 0 7mm; }
  section:nth-child(5) td:nth-child(3) { white-space: nowrap; }
  th, td { padding: 1.6mm 2mm; text-align: left; border-bottom: .5pt solid #b9c0bb; }
  th { border-bottom: 1pt solid #57645c; }
  section:nth-child(4) p { margin-bottom: 3mm; }
  footer { position: absolute; bottom: 12mm; right: 18mm; font-size: 10pt; }
</style>
${pages.map(({ heading, blocks }, index) => `<section><header>${escape(title)}</header>
<h1>${escape(heading)}</h1>${blocks.map(renderBlock).join('')}<footer>${footer(index)}</footer></section>`).join('')}
</html>`;

const transcript = pages.map(({ heading, blocks }, index) => [
  `=== Page ${index + 1} ===`, title, heading,
  ...blocks.map((block) => (typeof block === 'string' ? block : block.map((row) => row.join(' ')).join('\n'))),
  footer(index),
].join('\n')).join('\n\n') + '\n';

const temp = await mkdtemp(join(root, '.halvorn-render-'));
try {
  const env = { ...process.env };
  for (const key of ['HOME', 'TMPDIR', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME']) {
    env[key] = join(temp, key);
    await mkdir(env[key]);
  }
  const source = join(temp, 'warranty.html');
  const pdf = join(temp, 'warranty.pdf');
  await writeFile(source, html);
  const flags = ['--headless=new', `--print-to-pdf=${pdf}`, '--no-pdf-header-footer',
    '--disable-background-networking', '--no-first-run', '--no-default-browser-check',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-gpu', `--user-data-dir=${join(temp, 'profile')}`];
  if (basename(chrome) === 'chrome-headless-shell') {
    flags.push('--single-process', '--no-zygote', '--in-process-gpu', '--disable-software-rasterizer');
  }
  try {
    execFileSync(chrome, [...flags, pathToFileURL(source).href], { env, timeout: 60000, stdio: 'pipe' });
  } catch (error) {
    // Headless Chrome on macOS can exit 2 from its teardown watchdog after the PDF is written.
    if (!String(error.stderr).includes('bytes written to file')) throw error;
  }

  // Chrome stamps both dates at print time. Equal-length edits preserve PDF cross-reference offsets.
  const bytes = await readFile(pdf);
  for (const match of bytes.toString('latin1').matchAll(/\/(?:CreationDate|ModDate) \(D:(\d{14})/g)) {
    bytes.write('20260101000000', match.index + match[0].length - 14, 'ascii');
  }
  await writeFile(pdf, bytes);
  await writeFile(join(temp, 'warranty.txt'), transcript);
  for (const file of ['warranty.pdf', 'warranty.txt']) await rename(join(temp, file), join(out, file));
  console.log(`Generated Halvorn pack document: ${pages.length} pages, ${pack.FieldAction.length} field actions.`);
} finally {
  await rm(temp, { recursive: true, force: true });
}
