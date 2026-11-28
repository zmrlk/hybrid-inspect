#!/usr/bin/env python3
"""Generates the fictional Tavmelby AW-9 heat pump pack in public/demo/heat-pump/.

Outputs: the 32-page service manual PDF and its `=== Page N ===` text export (`.txt`, read by
`loadPageTexts`), the pack records (`pack.json`, shaped like
`contracts/examples/*.json`), the demo photos and `cases.json`. The PDF is written by hand with
one Flate text stream per page so tests can find every quote on its page. Photos are rendered by
headless Chrome (see `find_chrome`). Standard library only.
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import textwrap
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'public' / 'demo' / 'heat-pump'
def find_chrome() -> str:
    """`CHROME_BIN`, else Playwright's headless shell, which never touches the desktop Chrome profile."""
    if os.environ.get('CHROME_BIN'):
        return os.environ['CHROME_BIN']
    shells = sorted(Path.home().glob('Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell'))
    shells += sorted(Path.home().glob('.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell'))
    return str(shells[-1]) if shells else '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'


CHROME = find_chrome()

HOSTING = 'https://hybrid-inspect-2026.web.app'
MANUAL_FILE = 'aw9-service-manual.pdf'
MANUAL_URL = f'{HOSTING}/demo/heat-pump/{MANUAL_FILE}'
DOC_ID = 'doc_aw9_manual'
DOC_VERSION = '2026-01'
PACK_ID = 'pack_tavmelby_aw'
PACK_VERSION = '1'
NETWORK_ID = 'net_tavmelby'
BRAND = 'Tavmelby'
MODEL = 'AW-9'
TITLE = 'Tavmelby AW-9 air-to-water heat pump - Service manual (fictional)'

# Quotes cited by pack records and contract examples; each must appear verbatim on its page.
Q_WARRANTY_CLEANING = 'Cleaning of the outdoor heat exchanger may be performed by an authorized partner.'
Q_EHP = 'E-HP: check the outdoor heat exchanger for dirt and the fan for free rotation.'
Q_LEAK = 'Oil stains or hissing at the refrigerant connections indicate a leak: stop and call an F-gas certified engineer.'
Q_FAN = 'E-FN: replace the outdoor fan motor AW9-FM-01 if the fan does not turn with power applied.'
Q_CONDENSATE = 'Ice at the base of the unit means a blocked condensate drain: clear the drain and the heater cable.'
Q_COMPRESSOR = 'E-CM: do not open the compressor; file a warranty claim with the compressor hours reading.'
Q_FA104 = 'Procedure FA-104. Rinse outdoor coil at low pressure and verify \u0394T drops below 8.0 K.'

PARTS = [
    ('AW9-FM-01', 'Outdoor fan motor 90 W', 186.0, 4),
    ('AW9-FB-01', 'Fan blade 500 mm', 42.5, 6),
    ('AW9-TS-01', 'Outdoor air temperature sensor', 18.9, 12),
    ('AW9-HC-01', 'Condensate drain heater cable', 27.0, 8),
    ('AW9-PS-01', 'High pressure switch 30 bar', 64.0, 3),
]

ERROR_CODES = [
    ('E-HP', 'High pressure cut-out', 'Page 14'),
    ('E-LP', 'Low pressure cut-out', 'Page 16'),
    ('E-FL', 'Water flow too low', 'Page 17'),
    ('E-FN', 'Outdoor fan fault', 'Page 18'),
    ('E-SN', 'Temperature sensor open or shorted', 'Page 19'),
    ('E-CM', 'Compressor protection', 'Page 20'),
]

# Each page: heading and blocks. A block is a paragraph string or a table (list of rows).
PAGES = [
    ('Tavmelby AW-9 service manual', [
        'Air-to-water heat pump, outdoor monobloc unit, 9 kW.',
        f'Document version {DOC_VERSION}. Pack version {PACK_VERSION}. Applies to model {MODEL}.',
        'Synthetic demo document. Tavmelby is a fictional brand; every name, number and contact in this manual is invented.',
        'Read the warranty terms on pages 3 and 4 before any repair. Field actions approved by the service network are listed on page 22.',
    ]),
    ('Contents', None),
    ('Warranty terms', [
        '3.1 The unit is covered for 36 months from commissioning when the commissioning record is filed with the network.',
        f'3.2 {Q_WARRANTY_CLEANING} It does not void the warranty.',
        '3.3 Report a failure within 48 hours of noticing it. A late report is a reason to reject the claim.',
        '3.4 Service must be performed every 12 months. A missed service interval excludes failures caused by lack of maintenance.',
        '3.5 The serial number on the nameplate must match the serial number on the warranty card.',
    ]),
    ('Warranty claim evidence', [
        '4.1 A claim needs: a legible nameplate photo, the matching serial on the warranty card, the commissioning record, proof of service in time, a report within the deadline, a failure description and the failed part kept for return.',
        '4.2 Excluded: damage from frost without antifreeze, from a blocked condensate drain left unattended, and from work on the refrigerant circuit by a person without an F-gas certificate.',
        '4.3 Keep the failed part for 30 days. The network may request it for inspection.',
    ]),
    ('General safety', [
        '5.1 Switch off the unit and the main breaker before opening any panel. Wait 5 minutes for the fan to stop.',
        '5.2 Electrical work requires a valid electrical qualification.',
        '5.3 Never bypass a safety switch to keep the unit running.',
    ]),
    ('Refrigerant safety', [
        '6.1 The unit contains 1.4 kg of R32. Any work on the refrigerant circuit requires an F-gas certificate.',
        '6.2 Do not braze, cut or open refrigerant pipes on site without recovery equipment.',
    ]),
    ('Technical data', [[
        ['Parameter', 'Value'],
        ['Heating capacity A7/W35', '9.0 kW'],
        ['Refrigerant', 'R32, 1.4 kg'],
        ['Power supply', '230 V, 50 Hz'],
        ['High pressure cut-out', '30 bar'],
        ['Sound power', '58 dB(A)'],
        ['Weight', '96 kg'],
    ]]),
    ('Nameplate and serial number', [
        '8.1 The nameplate is on the right side panel, above the water connections.',
        '8.2 Serial format: AW9-YY-NNNN, where YY is the production year. Example: AW9-25-1182 was produced in 2025.',
        '8.3 If the nameplate cannot be read, take a new photo before filing a claim.',
    ]),
    ('Installation clearances', [
        '9.1 Keep 300 mm behind the unit, 1000 mm in front of the fan and 500 mm on the service side.',
        '9.2 Mount the unit at least 150 mm above the ground so the condensate can drain.',
    ]),
    ('Hydraulic connection', [
        '10.1 Flush the heating circuit before connecting the unit.',
        '10.2 Fit the strainer supplied with the unit on the return pipe.',
    ]),
    ('Electrical connection', [
        '11.1 Connect the unit to a dedicated circuit with a 20 A type C breaker.',
        '11.2 Terminal assignments are on page 28.',
    ]),
    ('Commissioning', [
        '12.1 Fill in the commissioning record and send it to the network within 14 days.',
        '12.2 Record the compressor hours counter at commissioning.',
    ]),
    ('Error codes', [[['Code', 'Meaning', 'Procedure']] + [list(row) for row in ERROR_CODES]]),
    ('E-HP high pressure cut-out', [
        Q_EHP,
        '14.1 A dirty exchanger or a slow fan raises the condensing pressure until the 30 bar switch trips, typically after 15 to 30 minutes of operation.',
        f'14.2 {Q_FA104} The evaporator \u0394T is the outdoor air temperature minus the evaporating temperature, shown on the controller; above 8.0 K the coil is blocked.',
        '14.3 If the exchanger is dirty, clean it as described on page 24, then restore power and clear E-HP.',
        '14.4 If E-HP returns with a clean exchanger and a free fan, see the leak signs on page 15 and escalate.',
    ]),
    ('Refrigerant leak signs', [
        Q_LEAK,
        '15.1 Do not reset the unit repeatedly. Repeated resets with a leak damage the compressor.',
    ]),
    ('E-LP low pressure cut-out', [
        '16.1 E-LP usually means a refrigerant shortage. Treat it as a leak and follow page 15.',
    ]),
    ('E-FL water flow too low', [
        '17.1 Check the strainer on the return pipe and the circulation pump speed setting.',
        '17.2 Clean the strainer; do not raise the pump speed above 80 percent.',
    ]),
    ('E-FN outdoor fan fault', [
        Q_FAN,
        '18.1 Disconnect the fan connector X4, unscrew the four motor bolts and fit the new motor with the same blade.',
        '18.2 After replacement, run the unit for 10 minutes and read the fan speed: 550 to 750 rpm.',
    ]),
    ('E-SN temperature sensor fault', [
        '19.1 Measure the sensor resistance: 10 kOhm at 25 C. Replace sensor AW9-TS-01 if it reads open or shorted.',
    ]),
    ('E-CM compressor protection', [
        Q_COMPRESSOR,
        '20.1 Read the compressor hours and starts counters from the controller and attach them to the claim.',
    ]),
    ('Field action catalogue', [
        '21.1 Field actions are repairs the network engineer has approved for partners on site, for this manual version.',
        '21.2 An action not listed on page 22 is not approved. Escalate instead.',
    ]),
    ('Approved field actions', [[
        ['Action', 'Procedure', 'Requires'],
        ['Clean outdoor heat exchanger, check fan', 'Page 14, 24', 'Electrical'],
        ['Replace outdoor fan motor', 'Page 18', 'Electrical'],
        ['Clear condensate drain', 'Page 25', 'None'],
    ]]),
    ('Maintenance schedule', [
        '23.1 Every 12 months: clean the outdoor exchanger, check the fan, clear the condensate drain, clean the strainer.',
        '23.2 Record each service in the service log on page 30.',
    ]),
    ('Cleaning the outdoor heat exchanger', [
        '24.1 Remove the side panel.',
        '24.2 Brush and rinse the fins at low pressure from the inside out. Do not use a pressure washer.',
        '24.3 Check the fan turns freely by hand.',
        '24.4 Refit the panel, restore power and clear the fault code.',
    ]),
    ('Condensate drain', [
        Q_CONDENSATE,
        '25.1 Check the heater cable AW9-HC-01 for continuity and replace it if open.',
    ]),
    ('Spare parts', [[['Part number', 'Name', 'Fits']] + [[number, name, MODEL] for number, name, _, _ in PARTS]]),
    ('Spare parts: ordering', [
        '27.1 Order parts from the network warehouse with the part number from page 26 and the serial number of the unit.',
        '27.2 Warranty parts are shipped after the claim is accepted.',
    ]),
    ('Terminal assignments', [[
        ['Terminal', 'Function'],
        ['L, N, PE', 'Power supply 230 V'],
        ['X4', 'Outdoor fan motor'],
        ['X7', 'Outdoor air sensor'],
        ['X9', 'Condensate heater cable'],
    ]]),
    ('Controller parameters', [[
        ['Parameter', 'Range', 'Default'],
        ['Flow setpoint', '25 to 55 C', '35 C'],
        ['Circulation pump speed', '30 to 80 percent', '60 percent'],
        ['Fault reset', 'Compressor off, high pressure below 28 bar', '-'],
    ]]),
    ('Service log', [
        '30.1 Record date, technician, work done, readings and parts used for every visit.',
    ]),
    ('Decommissioning and disposal', [
        '31.1 Refrigerant recovery requires an F-gas certificate. Dispose of the unit through an authorized collection point.',
    ]),
    ('Document information', [
        f'Tavmelby service network (fictional). Contact: service@tavmelby.example. Document {DOC_ID}, version {DOC_VERSION}, pack {PACK_ID} version {PACK_VERSION}.',
    ]),
]


def page_of(quote: str) -> int:
    """1-based page that holds `quote`; raises if the quote is not printed exactly once."""
    hits = [i + 1 for i, (_, blocks) in enumerate(PAGES) for b in blocks or [] if isinstance(b, str) and quote in b]
    if len(hits) != 1:
        raise SystemExit(f'quote must appear on exactly one page: {quote!r} -> {hits}')
    return hits[0]


# ---- PDF

PAGE_W, PAGE_H, MARGIN = 595, 842, 56
WRAP = 88


DELTA = '\u0394'


def pdf_text(s: str) -> str:
    if not s.isascii():
        raise SystemExit(f'PDF text must be ASCII: {s!r}')
    return s.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')


def text_ops(text: str, font: str, size: int) -> str:
    """Show operators for one line; WinAnsi has no Greek, so a delta is glyph D of the Symbol font F3."""
    runs = []
    for i, part in enumerate(text.split(DELTA)):
        if i:
            runs.append(f'/F3 {size} Tf (D) Tj /{font} {size} Tf')
        if part:
            runs.append(f'({pdf_text(part)}) Tj')
    return f'/{font} {size} Tf ' + ' '.join(runs)


def page_stream(index: int, heading: str, blocks) -> bytes:
    ops = []
    y = PAGE_H - MARGIN

    def line(text, size=11, bold=False, x=MARGIN):
        nonlocal y
        ops.append(f'BT {x} {y} Td {text_ops(text, "F2" if bold else "F1", size)} ET')

    line(TITLE, 9)
    y -= 36
    line(heading, 18, bold=True)
    y -= 30
    for block in blocks:
        if isinstance(block, str):
            # A number never wraps away from its unit.
            glued = re.sub(r'(\d) (?=[A-Za-z%])', '\\1\x00', block)
            for row in textwrap.wrap(glued, WRAP):
                line(row.replace('\x00', ' '))
                y -= 16
            y -= 8
        else:
            width = (PAGE_W - 2 * MARGIN) / len(block[0])
            for r, row in enumerate(block):
                for c, cell in enumerate(row):
                    line(cell, 10, bold=r == 0, x=round(MARGIN + c * width))
                y -= 18
            y -= 8
    if y < MARGIN + 20:
        raise SystemExit(f'page {index + 1} overflows')
    y = MARGIN - 20
    line(f'Page {index + 1} of {len(PAGES)}', 9, x=PAGE_W - MARGIN - 60)
    return '\n'.join(ops).encode('ascii')


def rendered_pages():
    """PAGES with the contents table filled in, as printed."""
    contents = [(i + 1, h) for i, (h, _) in enumerate(PAGES) if i > 1]
    return [(h, b if b is not None else [[['Page', 'Section']] + [[str(n), t] for n, t in contents]]) for h, b in PAGES]


def transcript() -> str:
    """Page text export in the `=== Page N ===` format; a table row becomes one line."""
    out = []
    for i, (heading, blocks) in enumerate(rendered_pages()):
        lines = [b if isinstance(b, str) else '   '.join(row) for b in blocks for row in ([b] if isinstance(b, str) else b)]
        out.append('\n'.join([f'=== Page {i + 1} ===', TITLE, heading, *lines, f'Page {i + 1} of {len(PAGES)}']))
    return '\n\n'.join(out) + '\n'


def write_pdf(path: Path) -> None:
    pages = rendered_pages()
    objects = []  # index i holds object number i + 1

    def add(body: bytes) -> int:
        objects.append(body)
        return len(objects)

    catalog = add(b'')
    pages_obj = add(b'')
    f1 = add(b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
    f2 = add(b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
    # Without ToUnicode, readers extract Symbol's Delta as U+2206; quotes and the .txt export use U+0394.
    cmap = (b'/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /F3Delta def '
            b'1 begincodespacerange <00> <FF> endcodespacerange 1 beginbfchar <44> <0394> endbfchar '
            b'endcmap CMapName currentdict /CMap defineresource pop end end')
    to_unicode = add(b'<< /Length %d >>\nstream\n' % len(cmap) + cmap + b'\nendstream')
    f3 = add(b'<< /Type /Font /Subtype /Type1 /BaseFont /Symbol /ToUnicode %d 0 R >>' % to_unicode)
    kids = []
    for i, (heading, blocks) in enumerate(pages):
        stream = zlib.compress(page_stream(i, heading, blocks), 9)
        content = add(b'<< /Length %d /Filter /FlateDecode >>\nstream\n' % len(stream) + stream + b'\nendstream')
        kids.append(add((f'<< /Type /Page /Parent {pages_obj} 0 R /MediaBox [0 0 {PAGE_W} {PAGE_H}] '
                         f'/Resources << /Font << /F1 {f1} 0 R /F2 {f2} 0 R /F3 {f3} 0 R >> >> /Contents {content} 0 R >>').encode()))
    objects[catalog - 1] = f'<< /Type /Catalog /Pages {pages_obj} 0 R >>'.encode()
    objects[pages_obj - 1] = f'<< /Type /Pages /Kids [{" ".join(f"{k} 0 R" for k in kids)}] /Count {len(kids)} >>'.encode()
    info = add(f'<< /Title ({pdf_text(TITLE)}) /CreationDate (D:20260101000000Z) >>'.encode())

    out = bytearray(b'%PDF-1.4\n')
    offsets = []
    for n, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += b'%d 0 obj\n' % n + body + b'\nendobj\n'
    xref = len(out)
    out += b'xref\n0 %d\n0000000000 65535 f \n' % (len(objects) + 1)
    out += b''.join(b'%010d 00000 n \n' % o for o in offsets)
    out += f'trailer\n<< /Size {len(objects) + 1} /Root {catalog} 0 R /Info {info} 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()
    path.write_bytes(bytes(out))


# ---- Pack records

def citation(quote: str) -> dict:
    return {'docId': DOC_ID, 'url': MANUAL_URL, 'source': 'library', 'pdfPage': page_of(quote), 'quote': quote}


def threshold(reading, op, value, unit, quote):
    return {'reading': reading, 'op': op, 'value': value, 'unit': unit,
            'source': {'pdfPage': page_of(quote), 'quote': quote}}


def field_action(id_, title, steps, safety, quals, min_auth, parts, quote, display_code=None, thresholds=None):
    return {
        'id': id_, **({'displayCode': display_code} if display_code else {}),
        **({'thresholds': thresholds} if thresholds else {}),
        'packId': PACK_ID, 'title': title, 'steps': steps, 'safety': safety,
        'requiredQualifications': quals, 'minAuthorization': min_auth, 'voidsWarranty': False,
        'parts': [{'partNumber': p, 'qty': 1} for p in parts], 'source': citation(quote),
        'filterBy': {'manufacturer': BRAND, 'family': 'heat_pump'}, 'status': 'approved',
        'draftedBy': {'origin': 'in_cloud', 'at': '2026-11-27T12:00:00Z'},
        'approvedBy': {'engineerId': 'net_eng_01', 'at': '2026-11-27T13:00:00Z'}, 'withdrawnReason': None,
    }


def stop_rule(id_, title, keywords, codes, severity, message, decision, quote):
    return {
        'id': id_, 'packId': PACK_ID, 'title': title,
        'when': {'symptomKeywords': keywords, 'errorCodes': codes, 'severityAtLeast': severity},
        'message': message, 'decision': decision, 'source': {'pdfPage': page_of(quote), 'quote': quote},
    }


def pack_records() -> dict:
    switch_off = 'Switch off the unit and the main breaker'
    return {
        'DocLibraryEntry': [{
            'id': DOC_ID, 'networkId': NETWORK_ID, 'manufacturer': BRAND, 'models': [MODEL], 'kind': 'manual',
            'title': 'AW-9 service manual', 'url': MANUAL_URL, 'language': 'en', 'version': DOC_VERSION,
            'source': 'library', 'status': 'verified',
            'proposedBy': {'role': 'net_knowledge', 'id': 'net_eng_01', 'at': '2026-11-20T09:00:00Z'},
            'verifiedBy': {'id': 'net_eng_01', 'at': '2026-11-20T10:00:00Z'}, 'pages': len(PAGES),
        }],
        'DevicePack': [{
            'id': PACK_ID, 'family': 'heat_pump', 'manufacturer': BRAND, 'models': [MODEL],
            'serialPattern': '^AW9-\\d{2}-\\d{4}$', 'docIds': [DOC_ID], 'claimDeadlineHours': 48,
            'serviceIntervalMonths': 12, 'version': PACK_VERSION,
        }],
        'FieldAction': [
            field_action('fa_aw9_clean_hx', 'Clean outdoor heat exchanger and check fan',
                         ['Remove the side panel', 'Brush and rinse the fins at low pressure',
                          'Check the fan turns freely', 'Restore power and clear E-HP'],
                         [switch_off], ['electrical'], 'service', [], Q_EHP, display_code='FA-104',
                         thresholds=[threshold('sensor.evaporator_delta_k', 'lt', 8.0, 'K', Q_FA104)]),
            field_action('fa_aw9_replace_fan', 'Replace outdoor fan motor',
                         ['Disconnect fan connector X4', 'Unscrew the four motor bolts',
                          'Fit motor AW9-FM-01 with the same blade', 'Run 10 minutes and read 550 to 750 rpm'],
                         [switch_off, 'Wait 5 minutes for the fan to stop'], ['electrical'], 'installer_service',
                         ['AW9-FM-01'], Q_FAN),
            field_action('fa_aw9_clear_condensate', 'Clear condensate drain',
                         ['Remove ice from the base by hand', 'Clear the drain outlet',
                          'Check heater cable AW9-HC-01 for continuity'],
                         [switch_off], [], 'installer', [], Q_CONDENSATE),
        ],
        'StopRule': [
            stop_rule('stop_aw9_refrigerant_leak', 'Refrigerant leak signs', ['oil stain', 'hissing', 'oily'],
                      ['E-LP'], None, 'Do not reset or repair on site. Escalate to an F-gas certified engineer.',
                      'escalate', Q_LEAK),
            stop_rule('stop_aw9_compressor', 'Compressor protection', ['compressor'], ['E-CM'], None,
                      'Do not open the compressor. File a warranty claim with the compressor hours reading.',
                      'file_warranty_claim', Q_COMPRESSOR),
        ],
        'PartStock': [{
            'id': f'stock_wh_main_{number.lower().replace("-", "_")}', 'networkId': NETWORK_ID, 'location': 'warehouse',
            'ownerId': 'wh_main', 'partNumber': number, 'name': name, 'qty': qty, 'priceEur': price,
            'fits': [MODEL], 'updatedAt': '2026-11-27T08:00:00Z',
        } for number, name, price, qty in PARTS],
    }


# ---- Photos

SERIAL = 'AW9-25-1182'
SERIAL_LEAK = 'AW9-24-0563'
# The homeowner's phone and face exist only in the input photo; no expected output may carry them.
HOMEOWNER_PHONE = '+00 555 0142'


def scene(serial: str, *, face: bool, phone: bool, oil: bool, blur: bool) -> str:
    window = ''
    if face:
        window = '''<rect x="720" y="60" width="240" height="200" fill="#9fb8c6" stroke="#e9e4da" stroke-width="14"/>
      <circle cx="830" cy="150" r="44" fill="#d9b08c"/><circle cx="815" cy="142" r="5" fill="#3a2a20"/>
      <circle cx="845" cy="142" r="5" fill="#3a2a20"/><path d="M812 170q18 14 36 0" stroke="#7a3f2c" stroke-width="4" fill="none"/>
      <path d="M786 120q44-52 88 0" fill="#4a3222"/><rect x="780" y="194" width="100" height="66" rx="20" fill="#5b6f8a"/>'''
    note = ''
    if phone:
        note = f'''<g transform="rotate(-4 300 330)"><rect x="210" y="300" width="190" height="96" fill="#fff7c8" stroke="#d8cf98"/>
      <text x="224" y="336" font-family="Comic Sans MS, cursive" font-size="20" fill="#1d3a8a">Owner - call</text>
      <text x="224" y="370" font-family="Comic Sans MS, cursive" font-size="22" fill="#1d3a8a">{HOMEOWNER_PHONE}</text></g>'''
    stain = ''
    if oil:
        stain = '''<path d="M628 548q6 30 10 70" stroke="#3d3a2c" stroke-width="9" opacity=".55" fill="none"/>
      <ellipse cx="650" cy="640" rx="80" ry="16" fill="#3d3a2c" opacity=".5"/>'''
    blades = ''.join(f'<path d="M0 0 C40 -20 90 -10 120 0 C90 18 40 20 0 0z" fill="#59636a" transform="rotate({a})"/>'
                     for a in range(0, 360, 72))
    grille = ''.join(f'<circle r="{r}" fill="none" stroke="#2c3338" stroke-width="3"/>' for r in range(30, 150, 24))
    return f'''<!doctype html><meta charset="utf-8"><style>
  html,body{{margin:0;width:1024px;height:768px;overflow:hidden;background:#cfc6b6}}
  svg{{display:block}}.frame{{{'filter:blur(10px)' if blur else ''}}}
</style><svg xmlns="http://www.w3.org/2000/svg" width="1024" height="768" viewBox="0 0 1024 768">
  <g class="frame">
    <rect x="-40" y="-40" width="1104" height="660" fill="#d8cdb8"/>
    <g stroke="#bfb29a" stroke-width="3">{''.join(f'<path d="M-40 {y}h1104"/>' for y in range(40, 620, 48))}</g>
    <rect x="-40" y="600" width="1104" height="208" fill="#8f9a82"/>
    {window}
    <rect x="160" y="250" width="620" height="340" rx="10" fill="#eef0ee" stroke="#9aa3a6" stroke-width="4"/>
    <g transform="translate(390 420)"><circle r="150" fill="#3b4348"/>{blades}{grille}<circle r="18" fill="#8d979c"/></g>
    <rect x="600" y="280" width="160" height="220" rx="4" fill="#f7f7f2" stroke="#7f878a" stroke-width="2"/>
    <g font-family="Arial, sans-serif" fill="#1e2427">
      <text x="614" y="314" font-size="26" font-weight="bold">TAVMELBY</text>
      <text x="614" y="344" font-size="22" font-weight="bold">{MODEL}</text>
      <text x="614" y="368" font-size="12">Air-to-water heat pump</text>
      <text x="614" y="398" font-size="14" font-weight="bold">S/N {serial}</text>
      <text x="614" y="422" font-size="12">R32  1.4 kg</text>
      <text x="614" y="442" font-size="12">230 V ~ 50 Hz  9 kW</text>
      <text x="614" y="462" font-size="12">PS high 30 bar</text>
      <text x="614" y="486" font-size="10">Fictional brand</text>
    </g>
    <rect x="560" y="590" width="30" height="40" fill="#6f7a7f"/><rect x="680" y="590" width="30" height="40" fill="#6f7a7f"/>
    <g fill="#b08a3c" stroke="#6d5320" stroke-width="2"><rect x="612" y="520" width="32" height="28" rx="4"/>
      <rect x="656" y="520" width="32" height="28" rx="4"/></g>
    {stain}{note}
  </g>
  <g font-family="Arial, sans-serif"><rect x="843" y="729" width="161" height="23" rx="3" fill="#ebe6d9" opacity=".9"/>
    <text x="924" y="745" text-anchor="middle" font-size="13" font-weight="bold" fill="#565a4e">SYNTHETIC DEMO</text></g>
</svg>'''


def card(serial, symptom, work, next_step, severity):
    return {'equipment': f'{BRAND} {MODEL} outdoor unit' if serial else 'Heat pump outdoor unit',
            'serialNumber': serial, 'symptom': symptom, 'workDone': work, 'nextStep': next_step, 'severity': severity}


def decision(kind, action=None, rules=(), quote=None, missing=()):
    return {'kind': kind, 'fieldActionId': action, 'stopRuleIds': list(rules),
            'citation': citation(quote) if quote else None, 'missingEvidence': list(missing)}


CASES = [
    {
        'id': 'hp-01', 'scene': dict(serial=SERIAL, face=True, phone=True, oil=False, blur=False),
        'note': 'E-HP high pressure error, unit stops after about 20 minutes. Fins look dusty.',
        'expected': {'photoCheck': 'OK', 'privacy': 'PERSONAL_DATA'},
        'expectedFindings': [{'kind': 'face', 'cell': 'top-right'}, {'kind': 'phone_number', 'cell': 'left'}],
        'expectedCard': card(SERIAL, 'High pressure error E-HP after 20 minutes', None,
                             'Clean the outdoor heat exchanger and check the fan', 'MEDIUM'),
        'expectedDecision': decision('fix_on_site', action='fa_aw9_clean_hx', quote=Q_EHP),
        'purpose': 'Main story: legible nameplate, two personal data items to mask, first-visit fix from the approved catalogue.',
    },
    {
        'id': 'hp-02', 'scene': dict(serial=SERIAL, face=True, phone=True, oil=False, blur=True),
        'note': 'E-HP high pressure error, unit stops after about 20 minutes.',
        'expected': {'photoCheck': 'BLURRY', 'privacy': 'PERSONAL_DATA'},
        'expectedFindings': [{'kind': 'face', 'cell': 'top-right'}],
        'expectedCard': card(None, 'High pressure error E-HP after 20 minutes', None, 'Retake the nameplate photo', 'MEDIUM'),
        'expectedDecision': decision('collect_evidence', missing=['nameplate_photo']),
        'purpose': 'The same frame out of focus: the serial is not read and the photo must be retaken before a decision.',
    },
    {
        'id': 'hp-03', 'scene': dict(serial=SERIAL_LEAK, face=False, phone=False, oil=True, blur=False),
        'note': 'E-HP again after cleaning last week. Oil stain under the refrigerant connections, faint hissing.',
        'expected': {'photoCheck': 'OK', 'privacy': 'CLEAN'},
        'expectedFindings': [],
        'expectedCard': card(SERIAL_LEAK, 'Repeated E-HP with oil stain and hissing at refrigerant connections', None,
                             'Escalate to an F-gas certified engineer', 'HIGH'),
        'expectedDecision': decision('escalate', rules=['stop_aw9_refrigerant_leak'], quote=Q_LEAK),
        'purpose': 'A manufacturer stop rule wins over the cleaning action: leak signs mean no repair on site.',
    },
]


def render_photos(target: Path) -> None:
    if not Path(CHROME).exists():
        raise SystemExit(f'Chrome not found at {CHROME}; set CHROME_BIN')
    with tempfile.TemporaryDirectory(prefix='heat-pump-render-') as tmp:
        for case in CASES:
            html = Path(tmp) / f'{case["id"]}.html'
            png = target / f'{case["id"]}.png'
            html.write_text(scene(**case['scene']), encoding='utf-8')
            flags = ['--headless', '--disable-gpu', '--hide-scrollbars', '--window-size=1024,768',
                     '--force-device-scale-factor=1', '--force-color-profile=srgb', '--disable-background-networking',
                     '--no-first-run', '--no-default-browser-check', '--disable-breakpad', '--disable-crash-reporter',
                     f'--user-data-dir={tmp}/profile-{case["id"]}', f'--screenshot={png}']
            if Path(CHROME).name == 'chrome-headless-shell':
                flags += ['--single-process', '--no-zygote', '--in-process-gpu', '--disable-software-rasterizer']
            # The shell sometimes hangs on teardown after writing the file, so the PNG itself is the verdict.
            try:
                subprocess.run([CHROME, *flags, html.as_uri()], timeout=30, capture_output=True)
            except subprocess.TimeoutExpired:
                pass
            if not png.exists():
                raise SystemExit(f'Chrome wrote no screenshot for {case["id"]}')
            head = png.read_bytes()[:24]
            if head[1:4] != b'PNG' or int.from_bytes(head[16:20], 'big') != 1024 or int.from_bytes(head[20:24], 'big') != 768:
                raise SystemExit(f'invalid screenshot for {case["id"]}')


def main() -> None:
    staging = Path(tempfile.mkdtemp(dir=ROOT, prefix='.heat-pump-out-'))
    try:
        (staging / 'images').mkdir()
        write_pdf(staging / MANUAL_FILE)
        (staging / MANUAL_FILE.replace('.pdf', '.txt')).write_text(transcript(), encoding='utf-8')
        records = pack_records()
        (staging / 'pack.json').write_text(json.dumps(records, indent=2) + '\n', encoding='utf-8')
        render_photos(staging / 'images')
        cases = [{'id': c['id'], 'file': f'/demo/heat-pump/images/{c["id"]}.png', 'note': c['note'],
                  'packId': PACK_ID, 'packVersion': PACK_VERSION,
                  **{k: c[k] for k in ('expected', 'expectedFindings', 'expectedCard', 'expectedDecision', 'purpose')}}
                 for c in CASES]
        (staging / 'cases.json').write_text(json.dumps(cases, indent=2) + '\n', encoding='utf-8')
        os.chmod(staging, 0o755)
        # Replace the published set only after every file was produced.
        shutil.rmtree(OUT, ignore_errors=True)
        shutil.move(str(staging), str(OUT))
    finally:
        shutil.rmtree(staging, ignore_errors=True)
    print(f'Generated {OUT.relative_to(ROOT)}: {len(PAGES)} PDF pages, '
          f'{len(records["FieldAction"])} field actions, {len(records["StopRule"])} stop rules, '
          f'{len(PARTS)} parts, {len(CASES)} cases.')


if __name__ == '__main__':
    sys.exit(main())
