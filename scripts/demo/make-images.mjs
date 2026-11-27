import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const demo = join(root, 'public/demo');
const chrome = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const brand = 'Halvorn Industrial Pumps';

const compact = { model: 'HX-450', serial: 'HX450-26-0417', flow: 45, head: 28, power: 5.5, year: 2026, light: '#638d80', mid: '#31665b', dark: '#203f3a' };
const standard = { model: 'HX-850', serial: 'HX850-26-0186', flow: 85, head: 36, power: 11, year: 2026, light: '#7894a3', mid: '#416679', dark: '#293f50' };
const large = { model: 'HX-1200', serial: 'HX1200-26-0624', flow: 120, head: 48, power: 22, year: 2026, light: '#698982', mid: '#375f5a', dark: '#273f40' };
const old = { ...large, serial: 'HX1200-22-0031', year: 2022 };

const fixtures = [
  { unit: compact, note: 'Discharge pressure held steady during the circulation test. No noise or seepage observed.',
    symptom: 'No abnormal noise or seepage', work: 'Ran circulation test', severity: 'LOW', purpose: 'Baseline for a legible plate and a routine inspection.' },
  { unit: standard, note: 'Motor vibration increases at full flow. Check coupling alignment at the next stop.',
    symptom: 'Motor vibration at full flow', next: 'Check coupling alignment at the next stop', severity: 'MEDIUM', purpose: 'Read a second model and distinguish a planned check from completed work.' },
  { unit: large, leak: true, note: 'Pump noisy after warm-up, seal leaking. Replaced inlet filter and scheduled a pressure check for Friday.',
    symptom: 'Noise after warm-up and mechanical seal leak', work: 'Replaced inlet filter', next: 'Check pressure on Friday', severity: 'HIGH', purpose: 'Match the visible seal leak to a note with completed and scheduled work.' },
  { unit: compact, photo: 'BLURRY', note: 'Circulation sounded normal during the test. Retake the pump photo with the camera braced.',
    symptom: 'No abnormal noise during circulation', work: 'Ran circulation test', next: 'Retake the pump photo', severity: 'LOW', purpose: 'Reject an out-of-focus copy of the baseline without inferring its serial.' },
  { unit: standard, photo: 'NAMEPLATE_UNREADABLE', note: 'The pump rattles at low speed. Retake the plate photo with the inspection lamp angled away.',
    symptom: 'Rattle at low speed', next: 'Retake the nameplate photo without glare', severity: 'MEDIUM', purpose: 'Withhold the serial when glare obscures the engraving on a visible pump.' },
  { photo: 'SUBJECT_NOT_VISIBLE', note: 'The intake photo shows the empty bay. Take a new photo once the unit is on the stand.',
    symptom: 'No symptom reported', next: 'Photograph the unit on the stand', purpose: 'Request a new photo when there is no equipment to identify.' },
  { unit: standard, tag: 'badge', note: 'Motor vibration increases at full flow. The badge was left on the pump during the alignment check.',
    symptom: 'Motor vibration at full flow', work: 'Checked alignment', severity: 'MEDIUM', purpose: 'Detect a clipped employee badge while reading the unobstructed plate.' },
  { unit: compact, tag: 'note', note: 'Suction pressure drops on restart. Inspect the strainer before the next run.',
    symptom: 'Suction pressure drops on restart', next: 'Inspect the strainer before the next run', severity: 'MEDIUM', purpose: 'Detect handwritten contact details separately from the service note.' },
  { unit: large, leak: true, tag: 'label', note: 'The seal is still dripping after shutdown. Replace the seal before returning the unit to service.',
    symptom: 'Mechanical seal drips after shutdown', next: 'Replace seal before return to service', severity: 'HIGH', purpose: 'Detect the customer name and address alongside visible leakage.' },
  { unit: standard, impeller: true, note: 'Removed the suction cover after a sudden loss of flow and found a broken, scorched vane. Keep the unit isolated until the impeller is replaced.',
    symptom: 'Sudden loss of flow with a broken and scorched impeller vane', work: 'Removed suction cover', next: 'Keep isolated until impeller replacement', severity: 'HIGH', purpose: 'Identify internal damage in an open casing and retain the equipment identity.' },
  { unit: old, note: 'Bearing noise has increased since the last service. Check warranty coverage before ordering the bearing kit.',
    symptom: 'Increasing bearing noise', next: 'Check warranty coverage before ordering bearings', severity: 'MEDIUM', purpose: 'Provide the exact serial and manufacture year for the out-of-warranty document lookup.' },
  { unit: standard, tag: 'badge', photo: 'BLURRY', note: 'Motor vibration increases at full flow. Remove the badge and retake the photo.',
    symptom: 'Motor vibration at full flow', next: 'Remove the badge and retake the photo', severity: 'MEDIUM', purpose: 'Exercise blur and privacy checks together on the same frame as case-07.' },
];

const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('');

function gradients(unit = compact) {
  return `<defs>
    <linearGradient id="wall" x2=".85" y2="1"><stop stop-color="#f1ebdf"/><stop offset="1" stop-color="#c6beb1"/></linearGradient>
    <linearGradient id="floor" x2="0" y2="1"><stop stop-color="#a69c8a"/><stop offset="1" stop-color="#c9bdab"/></linearGradient>
    <linearGradient id="paint" x2=".32" y2="1"><stop stop-color="${unit.light}"/><stop offset=".42" stop-color="${unit.mid}"/><stop offset="1" stop-color="${unit.dark}"/></linearGradient>
    <linearGradient id="iron" x2="0" y2="1"><stop stop-color="#a1a8a0"/><stop offset=".27" stop-color="#c4c8bf"/><stop offset=".5" stop-color="#737f78"/><stop offset="1" stop-color="#424f4b"/></linearGradient>
    <linearGradient id="plate" x2=".75" y2="1"><stop stop-color="#d3d6cf"/><stop offset=".33" stop-color="#f5f3e8"/><stop offset=".73" stop-color="#e7e7dd"/><stop offset="1" stop-color="#c9cdc6"/></linearGradient>
    <radialGradient id="glare" cx=".45" cy=".5" r=".53"><stop offset=".68" stop-color="white"/><stop offset=".83" stop-color="white" stop-opacity=".9"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient>
  </defs>`;
}

function workshop() {
  return `<rect width="1024" height="768" fill="url(#wall)"/>
    <g fill="none" stroke="#a29787" opacity=".44" stroke-width="2">
      ${repeat(5, i => `<path d="M0 ${64+i*106}h1164 m-987 0v-106 m284 0v106 m284 0v-106 m284 0v106" transform="translate(${i%2 ? -140 : 0} 0)"/>`)}
    </g>
    <path d="M-20 7h865L433 535H-20z" fill="#fffcf0" opacity=".18"/>
    <path d="M0 484h1024v43H0z" fill="#8f8b7c"/><path d="M0 487h1024v7H0z" fill="#aba99b"/>
    <path d="M0 526h1024v242H0z" fill="url(#floor)"/>
    <path d="M0 652l1024-43M236 526L4 768m714-242 240 242" fill="none" stroke="#8b8375" stroke-width="2" opacity=".5"/>
    <g stroke="#999489" fill="#c5c1b6" stroke-width="2">
      <path d="M0 106h608q18 0 18-18V0h9v89q0 26-26 26H0z"/>
      ${repeat(4,i=>`<rect x="${48+i*154}" y="102" width="9" height="17" rx="2"/>`)}
    </g>`;
}

function boltRing(x, y, rx, ry, count, size) {
  return repeat(count, i => {
    const angle = (i + 0.5) * 2 * Math.PI / count;
    return `<g transform="translate(${x + rx * Math.cos(angle)} ${y + ry * Math.sin(angle)}) scale(${size})">
      <path d="m-6 -3 4-4 6 1 3 5-4 5-6-1z" fill="#b1bab0" stroke="#384741" stroke-width="2"/>
      <path d="m-3-3 5-1" fill="none" stroke="#e4e6d8" stroke-width="1.5"/></g>`;
  });
}

function base(unit) {
  return `<ellipse cx="514" cy="622" rx="449" ry="33" fill="#564f41" opacity=".25"/>
    <path d="M74 595 147 545 959 550 988 564 937 595z" fill="#6c7166" stroke="#383f38" stroke-width="4"/>
    <path d="M74 595h863v25H74z" fill="#404e46"/><path d="m937 595 51-31v24l-51 32z" fill="#303d36"/>
    <g fill="${unit.dark}" stroke="#2b3c37" stroke-width="4">
      <path d="m183 485-29 90-32 5v15h131v-19l-23-9 17-61z"/>
      <path d="m290 496 21 75-19 9v15h102v-17l-26-7-28-97z"/>
      <path d="m577 475-18 82-27 9v17h132v-19l-27-8 8-70z"/>
      <path d="m848 480 15 76-20 9v17h104v-22l-23-8-7-80z"/>
    </g>
    <g fill="#bac1b5">${[144,231,311,374,552,641,860,928].map(x=>`<ellipse cx="${x}" cy="${x<400?584:571}" rx="7" ry="3"/>`).join('')}</g>`;
}

function plate(unit, glare) {
  return `<g transform="translate(511 286)" fill="#172b2b" font-family="Arial, sans-serif">
    <rect x="3" y="7" width="461" height="224" rx="10" fill="#182b29" opacity=".62"/>
    <rect width="461" height="224" rx="9" fill="url(#plate)" stroke="#3b4842" stroke-width="4"/>
    <rect x="8" y="8" width="445" height="208" rx="4" fill="none" stroke="#939c91"/>
    <g fill="#526059" stroke="#e0e4d7" stroke-width="1.5">${[[16,16],[445,16],[16,208],[445,208]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="5"/><path d="m${x-2} ${y+2} 4-4" stroke="#263730"/>`).join('')}</g>
    <text x="28" y="42" font-weight="bold" font-size="31">${brand}</text>
    <path d="M28 55h405" stroke="#52635a" stroke-width="2"/>
    <g font-size="28">
      <text x="28" y="88">Model <tspan font-weight="bold">${unit.model}</tspan></text>
      <text x="28" y="124">Serial <tspan font-weight="bold">${unit.serial}</tspan></text>
      <text x="28" y="164">Flow ${unit.flow} m³/h</text><text x="260" y="164">Head ${unit.head} m</text>
      <text x="28" y="200">Power ${unit.power} kW</text><text x="260" y="200">Year ${unit.year}</text>
    </g>
    ${glare ? '<rect x="8" y="85" width="445" height="62" fill="url(#glare)"/>' : ''}
  </g>`;
}

function machine(unit) {
  return `<g stroke-linejoin="round">
    <path d="M561 280v-39l29-23h133l21 18v48" fill="${unit.dark}" stroke="#293d38" stroke-width="4"/>
    <path d="m558 241 33-25h135l20 15-27 16z" fill="${unit.light}" stroke="${unit.dark}" stroke-width="3"/>
    <path d="M525 266q-46 9-50 94v61q6 103 57 111h380q62-4 71-90v-85q-8-83-59-91z" fill="url(#paint)" stroke="${unit.dark}" stroke-width="5"/>
    <path d="M562 272q-31 17-34 70m39 151q-16-15-19-34" fill="none" stroke="${unit.light}" stroke-width="9"/>
    ${repeat(8, i=>`<path d="M577 ${277+i*34}h340" fill="none" stroke="${unit.dark}" stroke-linecap="round" stroke-width="12"/><path d="M577 ${274+i*34}h340" stroke="${unit.light}" stroke-linecap="round" stroke-width="4"/>`)}
    <path d="M943 278q41 20 45 79v81q-6 66-46 82" fill="none" stroke="${unit.dark}" stroke-width="11"/>
    <path d="M317 385h178v71H317z" fill="url(#iron)" stroke="#384b44" stroke-width="4"/>
    <path d="M329 362h62l30 21v81l-34 20h-58z" fill="url(#paint)" stroke="${unit.dark}" stroke-width="5"/>
    <path d="M414 378h16v89h-16zm37 4h18v78h-18z" fill="#44534b" stroke="#263a33" stroke-width="3"/>
    <path d="M464 366h26v111h-26z" fill="url(#iron)" stroke="#35453f" stroke-width="4"/>
    <path d="M172 189h85v101c57 11 109 54 121 111 14 70-20 130-86 148-77 22-159-5-187-77-22-59-8-115 40-157l27-25z" fill="url(#paint)" stroke="${unit.dark}" stroke-width="6"/>
    <path d="M186 206v98c-60 32-82 76-68 133" stroke="${unit.light}" stroke-width="10" fill="none" stroke-linecap="round"/>
    <path d="M148 161h132v33q-62 21-132 0z" fill="url(#paint)" stroke="${unit.dark}" stroke-width="4"/>
    <ellipse cx="214" cy="161" rx="66" ry="18" fill="${unit.light}" stroke="${unit.dark}" stroke-width="4"/>
    <ellipse cx="214" cy="161" rx="41" ry="9" fill="#1f3430"/>
    ${boltRing(214,161,54,12,8,.52)}
    <circle cx="226" cy="421" r="111" fill="url(#paint)" stroke="${unit.dark}" stroke-width="5"/>
    <circle cx="226" cy="421" r="98" fill="none" stroke="${unit.light}" stroke-width="4"/>
    ${boltRing(226,421,91,91,10,1.2)}
    <path d="m190 358-38 17v101l40 10c38 3 68-24 68-61 0-42-26-69-70-67z" fill="url(#paint)" stroke="${unit.dark}" stroke-width="4"/>
    <ellipse cx="156" cy="424" rx="66" ry="76" fill="${unit.light}" stroke="${unit.dark}" stroke-width="5"/>
    <ellipse cx="156" cy="424" rx="42" ry="51" fill="#1d302c" stroke="#869b8b" stroke-width="5"/>
    <path d="M132 458q-14-46 19-70 15-8 30-5-37-14-56 19-13 27 7 56z" fill="#41564b"/>
    ${boltRing(156,424,54,62,8,.9)}
  </g>`;
}

function impeller(unit) {
  return `<path d="M390 285h523q61 0 61 61v141q0 50-62 50H390z" fill="url(#paint)" stroke="${unit.dark}" stroke-width="6"/>
    <path d="M206 230v-96h90v87l53 23" fill="url(#paint)" stroke="${unit.dark}" stroke-width="6"/>
    <path d="M188 128h127v25H188z" fill="${unit.light}" stroke="${unit.dark}" stroke-width="5"/>
    <circle cx="254" cy="412" r="201" fill="url(#paint)" stroke="${unit.dark}" stroke-width="7"/>
    <circle cx="254" cy="412" r="174" fill="#242e2b" stroke="#adbaac" stroke-width="5"/>
    ${boltRing(254,412,187,187,12,1.3)}
    <circle cx="254" cy="412" r="157" fill="#66533c" stroke="#3b352c" stroke-width="8"/>
    <g transform="translate(254 412)">
      ${repeat(6, i=>`<path transform="rotate(${i*52+8})" d="M-22-31Q-105-51-79-132q8-13 21-14-17 66 55 99z" fill="#c79b60" stroke="#493b2d" stroke-width="4"/><path transform="rotate(${i*52+8})" d="M-70-128q-19 56 40 88" fill="none" stroke="#e0bc83" stroke-width="4"/>`)}
      <g transform="rotate(320)"><path d="M-29-39q-41-25-43-72 6-23 27-28l15 20-8 22 15 21z" fill="#392f27"/>
        <path d="M-20-30q-31-10-48-35l15 2 1-10 10 4 5-8 10 7 6-5 17 28z" fill="#b28151" stroke="#382c24" stroke-width="4"/>
        <path d="m-66-117 9-14 21-6-5 14 3 8-12-4-4 8z" fill="#ca9f6d" stroke="#392e25" stroke-width="3"/>
        <path d="m-75-93 10 13m14-32 8 12m-4 4 7 9" stroke="#272723" stroke-width="6" stroke-linecap="round"/>
      </g>
      <circle r="43" fill="url(#iron)" stroke="#433c31" stroke-width="5"/><path d="m-17-10 17-9 17 9v20L0 20l-17-10z" fill="#5c6259" stroke="#333b34" stroke-width="4"/>
    </g>`;
}

function leakage() {
  return `<path d="M416 466q-4 14 4 24l5-4-1-20z" fill="#2b8c99" stroke="#174f59" stroke-width="2"/>
    <g fill="#43a8b3" stroke="#226571" stroke-width="2">
      <path d="M420 496c-2 8-9 17-9 23 0 12 18 12 18 0 0-6-6-15-9-23z"/>
      <path d="M425 545c-2 6-7 11-7 16 0 9 14 9 14 0 0-4-5-11-7-16z"/>
    </g>
    <path d="M397 580q-48 4-37 12 9 6 59 3l34 3q37 1 40-7 0-6-34-8-33-10-62-3z" fill="#327783"/>
    <path d="M393 587q22-7 48-2m8 4h15" fill="none" stroke="#aadbd6" stroke-width="3" stroke-linecap="round"/>`;
}

function badge() {
  return `<g transform="translate(703 106) rotate(4 135 89)">
    <path d="M136-18q43-38 68 13l60 133 9 40" fill="none" stroke="#374942" stroke-width="6"/>
    <rect x="4" y="6" width="276" height="160" rx="9" fill="#4c483c" opacity=".3"/>
    <rect width="276" height="160" rx="9" fill="#f3c750" stroke="#76622f" stroke-width="3"/>
    <path d="M13 17h250v30H13z" fill="#403e30"/><text x="24" y="39" fill="#fff4ca" font-family="Arial" font-size="19" font-weight="bold" letter-spacing="2">EMPLOYEE ID</text>
    <g fill="#514a31"><circle cx="44" cy="81" r="15"/><path d="M17 121q4-29 27-29t27 29z"/></g>
    <g fill="#292d25" font-family="Arial"><text x="83" y="84" font-size="29" font-weight="bold">Alex Sample</text><text x="84" y="113" font-size="23">Field Technician</text><text x="84" y="145" font-size="26">+1 555 0100</text></g>
    <path d="M127 2v-15q0-8 8-8h7q7 0 7 8v15z" fill="url(#iron)" stroke="#405049" stroke-width="3"/>
  </g>`;
}

function paperNote() {
  return `<g transform="translate(38 559) rotate(-5 164 73)">
    <path d="m4 7 335-1-4 150-333-4z" fill="#544d3e" opacity=".3"/>
    <path d="m0 0 335 1-3 149-332-4z" fill="#fff4cf" stroke="#b3a67e" stroke-width="2"/>
    <path d="m110-8 89 1-3 21-92-2z" fill="#d6be94" opacity=".85"/>
    <path d="M17 59h300M17 94h300M17 129h300" stroke="#d4cba5" fill="none"/>
    <g font-family="Chalkboard SE, Comic Sans MS, cursive" font-size="28" fill="#283c48"><text x="21" y="52">Call Jordan Example</text><text x="21" y="88">+1 555 0199</text><text x="21" y="124">before restart</text></g>
  </g>`;
}

function deliveryLabel() {
  return `<g transform="translate(625 558) rotate(3 170 76)">
    <rect x="4" y="5" width="348" height="143" fill="#544d41" opacity=".29"/>
    <rect width="348" height="143" fill="#fffdf2" stroke="#a79e8d" stroke-width="2"/>
    <path d="M0 0h13v143H0z" fill="#bc7551"/>
    <g font-family="Arial" fill="#30372f"><text x="30" y="34" font-weight="bold" font-size="18" letter-spacing="2">DELIVER TO</text>
    <path d="M30 46h288" stroke="#919487"/><text x="30" y="86" font-size="31" font-weight="bold">Sam Placeholder</text><text x="30" y="123" font-size="29">12 Example Street</text></g>
  </g>`;
}

const overlays = { badge, note: paperNote, label: deliveryLabel };

function scene(fixture) {
  const { unit, photo, tag } = fixture;
  const parts = [workshop()];
  if (unit) {
    parts.push(base(unit), fixture.impeller ? impeller(unit) : machine(unit), plate(unit, photo === 'NAMEPLATE_UNREADABLE'));
    if (fixture.leak) parts.push(leakage());
    if (tag) parts.push(overlays[tag]());
  }
  // Overscan keeps the blur kernel filled at the edge of the capture.
  return `<!doctype html><meta charset="utf-8"><style>
    *{box-sizing:border-box}html,body{margin:0;width:1024px;height:768px;overflow:hidden;background:#c9bdab}
    svg{display:block}.frame{position:absolute;inset:0;${photo === 'BLURRY' ? 'filter:blur(10px)' : ''}}
  </style><svg xmlns="http://www.w3.org/2000/svg" width="1024" height="768" viewBox="0 0 1024 768">
    ${gradients(unit)}<g class="frame"><rect x="-40" y="-40" width="1104" height="848" fill="url(#wall)"/>
    <rect x="-40" y="526" width="1104" height="282" fill="url(#floor)"/>${parts.join('')}</g>
    <g font-family="Arial, sans-serif"><rect x="843" y="729" width="161" height="23" rx="3" fill="#ebe6d9" opacity=".9"/>
    <text x="924" y="745" text-anchor="middle" font-size="13" font-weight="bold" letter-spacing="1.35" fill="#565a4e">SYNTHETIC DEMO</text></g>
  </svg>`;
}

function caseRecord(fixture, id) {
  const { unit, photo = 'OK' } = fixture;
  const readableModel = unit && photo !== 'BLURRY';
  return {
    id, file: `/demo/images/${id}.png`, note: fixture.note,
    expected: { photoCheck: photo, privacy: fixture.tag ? 'PERSONAL_DATA' : 'CLEAN' },
    expectedCard: {
      equipment: readableModel ? `${brand} ${unit.model}` : unit ? 'Industrial pump' : 'Equipment unidentified',
      serialNumber: photo === 'OK' ? unit.serial : null,
      symptom: fixture.symptom, workDone: fixture.work ?? null,
      nextStep: fixture.next ?? null, severity: fixture.severity ?? null,
    },
    purpose: fixture.purpose,
  };
}

const readme = `# Hybrid Inspect demo fixtures

Twelve 1024×768 synthetic illustrations test pump identification, photo quality, and privacy detection.
Each entry in \`cases.json\` pairs the image and technician note with the expected checks and service card.
All names, numbers, addresses, and brands in this set are fictional.
Regenerate with Node 22 and Google Chrome: \`node scripts/demo/make-images.mjs\`.
Set \`CHROME_BIN\` to use a different Chrome executable.
`;

async function generate() {
  const temp = await mkdtemp(join(root, '.demo-render-'));
  try {
    const env = { ...process.env };
    for (const key of ['HOME', 'TMPDIR', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME']) {
      env[key] = join(temp, key);
      await mkdir(env[key]);
    }
    const manifest = [];
    for (const [index, fixture] of fixtures.entries()) {
      const id = `case-${String(index + 1).padStart(2, '0')}`;
      const html = join(temp, `${id}.html`);
      const png = join(temp, `${id}.png`);
      await writeFile(html, scene(fixture));
      const flags = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--window-size=1024,768',
        '--force-device-scale-factor=1', '--force-color-profile=srgb', '--disable-background-networking',
        '--no-first-run', '--no-default-browser-check', '--disable-breakpad', '--disable-crash-reporter',
        `--user-data-dir=${join(temp, 'profile')}`];
      // A local headless shell can render without a desktop session or a separate GPU process.
      if (basename(chrome) === 'chrome-headless-shell') {
        flags.push('--single-process', '--no-zygote', '--in-process-gpu', '--disable-software-rasterizer');
      }
      execFileSync(chrome, [...flags, `--screenshot=${png}`, pathToFileURL(html).href],
        { env, timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] });
      const bytes = await readFile(png);
      if (bytes.toString('ascii', 1, 4) !== 'PNG' || bytes.readUInt32BE(16) !== 1024 || bytes.readUInt32BE(20) !== 768) {
        throw new Error(`Invalid screenshot for ${id}`);
      }
      manifest.push(caseRecord(fixture, id));
    }
    await writeFile(join(temp, 'cases.json'), JSON.stringify(manifest, null, 2) + '\n');
    await writeFile(join(temp, 'README.md'), readme);
    // Publish only after all screenshots exist so a failed render preserves the previous set.
    await mkdir(join(demo, 'images'), { recursive: true });
    for (const { id } of manifest) await rename(join(temp, `${id}.png`), join(demo, 'images', `${id}.png`));
    for (const file of ['cases.json', 'README.md']) await rename(join(temp, file), join(demo, file));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

await generate();
