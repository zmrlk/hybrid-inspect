#!/usr/bin/env python3
"""Generates the fictional Velqorvex WV-7 washing machine pack in public/demo/washer/.

Outputs: the service manual PDF and its `=== Page N ===` text export (`.txt`, read by
`loadPageTexts`), the pack records (`pack.json`, shaped like `contracts/examples/*.json`), the
community posts (`community.json`, read by `src/ai/community`), the demo photos and `cases.json`.
The PDF is written by hand with one Flate text stream per page so tests can find every quote on its
page. Photos are rendered by headless Chrome (see `find_chrome`). Standard library only.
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
OUT = ROOT / 'public' / 'demo' / 'washer'


def find_chrome() -> str:
    """`CHROME_BIN`, else Playwright's headless shell, which never touches the desktop Chrome profile."""
    if os.environ.get('CHROME_BIN'):
        return os.environ['CHROME_BIN']
    shells = sorted(Path.home().glob('Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell'))
    shells += sorted(Path.home().glob('.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell'))
    return str(shells[-1]) if shells else '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'


CHROME = find_chrome()

MANUAL_FILE = 'wv7-service-manual.pdf'
MANUAL_URL = f'/demo/washer/{MANUAL_FILE}'
DOC_ID = 'doc_wv7_manual'
DOC_VERSION = '2026-02'
PACK_ID = 'pack_velq_wv'
PACK_VERSION = '1'
NETWORK_ID = 'net_aurel'
BRAND = 'Velqorvex'
MODEL = 'WV-7'
FAMILY = 'washing_machine'
TITLE = 'Velqorvex WV-7 washing machine - Service manual (fictional)'
CLAIM_DAYS = 14
SERVICE_MONTHS = 24

# Quotes cited by pack records and cases; each must appear verbatim on exactly one page.
Q_E21 = 'E21: empty the drum through the emergency drain hose, then clean the drain filter behind the lower front flap.'
Q_PUMP = 'E21 with a clean filter: replace drain pump WV7-DP-01 if the impeller does not turn with power applied.'
Q_BRUSHES = 'E43: replace both carbon brushes WV7-CB-01 when either brush is shorter than 5 mm.'
Q_BELT = 'E43 with the drive belt off the pulley: fit a new belt WV7-BT-01 on the motor and drum pulleys.'
Q_BEARING = 'Grinding from the drum or play in the drum shaft means a worn bearing: do not open the tub, file a warranty claim.'
Q_SEAL = 'Water at the front below the door: replace door seal WV7-DS-01 if the seal is torn or perished.'
Q_LIVE = 'Water near the socket, a tingle from the cabinet or a tripped RCD: do not touch the machine, switch off the circuit at the breaker and stop work.'
Q_LOCK = 'E32: replace door lock WV7-DL-01 if the lock does not click within 5 seconds of start.'
Q_NO_BRIDGE = 'Never bridge the door lock to run a test cycle.'

PARTS = [
    ('WV7-DP-01', 'Drain pump 30 W', 34.0, 9),
    ('WV7-CB-01', 'Carbon brush pair', 16.5, 14),
    ('WV7-BT-01', 'Drive belt 1270 J5', 12.9, 11),
    ('WV7-DS-01', 'Door seal', 48.0, 5),
    ('WV7-DL-01', 'Door lock', 27.5, 7),
    ('WV7-FL-01', 'Drain filter insert', 6.2, 20),
]

ERROR_CODES = [
    ('E12', 'Water inlet too slow', 'Page 13'),
    ('E21', 'Drain fault: drum not empty in 10 min', 'Page 14'),
    ('E32', 'Door lock fault', 'Page 18'),
    ('E43', 'Motor tacho fault: drum does not spin', 'Page 16'),
    ('E51', 'Water in the base tray', 'Page 17'),
]


def check_do(check: list[str], do: list[str]) -> list[str]:
    return ['What to check:', *[f'{i}. {c}' for i, c in enumerate(check, 1)], 'What to do:', *do]


# Each page: heading and blocks. A block is a paragraph string or a table (list of rows).
PAGES = [
    ('Velqorvex WV-7 service manual', [
        'Front-loading washing machine, 7 kg, 1400 rpm.',
        f'Document version {DOC_VERSION}. Pack version {PACK_VERSION}. Applies to model {MODEL}.',
        'Synthetic demo document. Velqorvex is a fictional brand; every name, number and contact in this manual is invented.',
        'Read the warranty terms on pages 3 and 4 before any repair. Field actions approved by the service network are listed on page 21.',
    ]),
    ('Contents', None),
    ('Warranty terms', [
        '3.1 The machine is covered for 24 months from purchase when the serial on the nameplate matches the warranty card.',
        f'3.2 Report a failure within {CLAIM_DAYS} days of noticing it. A late report is a reason to reject the claim.',
        f'3.3 Service the machine every {SERVICE_MONTHS} months. A blocked drain filter is user maintenance and not a warranty failure.',
        '3.4 Damage from foreign objects in the drum or the filter (coins, hair ties, underwire) is excluded.',
        '3.5 Work by a partner from the approved catalogue on page 21 does not void the warranty.',
    ]),
    ('Warranty claim evidence', [
        '4.1 A claim needs: a legible nameplate photo, the matching serial on the warranty card, proof of purchase, a report within the deadline, a failure description and the failed part kept for return.',
        '4.2 Keep the failed part for 30 days. The network may request it for inspection.',
    ]),
    ('General safety', [
        '5.1 Unplug the machine before opening any panel. Turn off the water tap before removing a hose.',
        '5.2 Electrical work requires a valid electrical qualification.',
        '5.3 Empty the drum before opening the door or the drain filter. The water may be hot.',
    ]),
    ('Water and electricity', [
        Q_LIVE,
        '6.1 Only an electrician may restore the circuit after the cause of the leak is found and the machine is dry.',
        '6.2 Code E51 means water in the base tray. Treat it as water near live parts.',
    ]),
    ('Technical data', [[
        ['Parameter', 'Value'],
        ['Capacity', '7 kg'],
        ['Spin speed', '400 to 1400 rpm'],
        ['Power supply', '230 V, 50 Hz, 10 A'],
        ['Water pressure', '0.1 to 1.0 MPa'],
        ['Weight', '64 kg'],
    ]]),
    ('Nameplate and serial number', [
        '8.1 The nameplate is on the inside of the door frame and a copy is behind the lower front flap.',
        '8.2 Serial format: WV7-YY-NNNNN, where YY is the production year. Example: WV7-25-04417 was produced in 2025.',
        '8.3 If the nameplate cannot be read, take a new photo or read the copy behind the lower flap.',
    ]),
    ('Installation', [
        '9.1 Level the machine with the four feet; an unlevel machine walks during spin.',
        '9.2 Keep the drain hose end between 60 and 100 cm above the floor.',
        '9.3 Remove the three transport bolts before the first wash.',
    ]),
    ('Programme overview', [[
        ['Programme', 'Temperature', 'Max spin'],
        ['Cotton', '20 to 90 C', '1400 rpm'],
        ['Synthetics', '20 to 60 C', '1000 rpm'],
        ['Wool', '20 to 40 C', '800 rpm'],
        ['Drain and spin', '-', '1400 rpm'],
    ]]),
    ('Service test mode', [
        '11.1 Hold Start and Temperature for 5 seconds with the machine empty to enter test mode.',
        '11.2 Test mode runs the inlet valve, the drain pump and the motor in turn and shows the last three error codes.',
    ]),
    ('Error codes', [[['Code', 'Meaning', 'Procedure']] + [list(row) for row in ERROR_CODES]]),
    ('E12 water inlet too slow', check_do(
        ['The tap is fully open.', 'The inlet hose is not kinked.', 'The inlet filter at the valve is clean.'],
        ['13.1 Clean the inlet filter with the tap closed and the hose removed.']),
    ),
    ('E21 machine does not drain', check_do(
        ['The drain filter behind the lower front flap for lint, coins or hair ties.',
         'The drain hose for kinks behind the machine.', 'The pump impeller turns freely by hand.'],
        [Q_E21, Q_PUMP]),
    ),
    ('Emptying the drum', [
        '15.1 Place a flat tray under the lower front flap. Pull out the emergency drain hose and remove its plug.',
        '15.2 When the water stops, turn the drain filter slowly anticlockwise and catch the rest.',
    ]),
    ('E43 drum does not spin', check_do(
        ['The load is not a single heavy item: the machine skips spin when unbalanced.',
         'The drive belt is on both pulleys.', 'The carbon brush length is at least 5 mm.',
         'Noise or play in the drum shaft.'],
        [Q_BRUSHES, Q_BELT, Q_BEARING]),
    ),
    ('Leaks', check_do(
        ['Where the water is: front below the door, back at the hoses or under the machine.',
         'The detergent drawer is not overfilled.', 'The hose clamps are tight.'],
        [Q_SEAL, '17.1 Water under the machine or code E51: follow page 6 before anything else.']),
    ),
    ('E32 door lock fault', check_do(
        ['The door closes fully and the latch is not broken.', 'The lock clicks within 5 seconds of start.',
         'The lock connector is seated.'],
        [Q_LOCK, Q_NO_BRIDGE]),
    ),
    ('Drain pump replacement', [
        '19.1 Unplug the machine and empty the drum (page 15).',
        '19.2 Remove the lower front panel, unclip the pump connector and turn the pump a quarter turn to release it.',
        '19.3 After replacement run Drain and spin and check for leaks at the pump.',
    ]),
    ('Field action catalogue', [
        '20.1 Field actions are repairs the network engineer has approved for partners on site, for this manual version.',
        '20.2 An action not listed on page 21 is not approved. Escalate instead.',
    ]),
    ('Approved field actions', [[
        ['Action', 'Procedure', 'Requires'],
        ['Clean drain filter', 'Page 14, 15', 'None'],
        ['Replace drain pump', 'Page 14, 19', 'Electrical'],
        ['Replace carbon brushes', 'Page 16', 'Electrical'],
        ['Fit new drive belt', 'Page 16', 'None'],
        ['Replace door seal', 'Page 17', 'None'],
        ['Replace door lock', 'Page 18', 'Electrical'],
    ]]),
    ('Spare parts', [[['Part number', 'Name', 'Fits']] + [[number, name, MODEL] for number, name, _, _ in PARTS]]),
    ('Service log', [
        '23.1 Record date, technician, error codes, work done and parts used for every visit.',
    ]),
    ('Document information', [
        f'Velqorvex service network (fictional). Contact: service@velqorvex.example. Document {DOC_ID}, version {DOC_VERSION}, pack {PACK_ID} version {PACK_VERSION}.',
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


def pdf_text(s: str) -> str:
    if not s.isascii():
        raise SystemExit(f'PDF text must be ASCII: {s!r}')
    return s.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')


def page_stream(index: int, heading: str, blocks) -> bytes:
    ops = []
    y = PAGE_H - MARGIN

    def line(text, size=11, bold=False, x=MARGIN):
        nonlocal y
        ops.append(f'BT {x} {y} Td /{"F2" if bold else "F1"} {size} Tf ({pdf_text(text)}) Tj ET')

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
    kids = []
    for i, (heading, blocks) in enumerate(pages):
        stream = zlib.compress(page_stream(i, heading, blocks), 9)
        content = add(b'<< /Length %d /Filter /FlateDecode >>\nstream\n' % len(stream) + stream + b'\nendstream')
        kids.append(add((f'<< /Type /Page /Parent {pages_obj} 0 R /MediaBox [0 0 {PAGE_W} {PAGE_H}] '
                         f'/Resources << /Font << /F1 {f1} 0 R /F2 {f2} 0 R >> >> /Contents {content} 0 R >>').encode()))
    objects[catalog - 1] = f'<< /Type /Catalog /Pages {pages_obj} 0 R >>'.encode()
    objects[pages_obj - 1] = f'<< /Type /Pages /Kids [{" ".join(f"{k} 0 R" for k in kids)}] /Count {len(kids)} >>'.encode()
    info = add(f'<< /Title ({pdf_text(TITLE)}) /CreationDate (D:20260201000000Z) >>'.encode())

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


def field_action(id_, code, title, steps, safety, quals, min_auth, parts, quote):
    return {
        'id': id_, 'displayCode': code, 'packId': PACK_ID, 'title': title, 'steps': steps, 'safety': safety,
        'requiredQualifications': quals, 'minAuthorization': min_auth, 'voidsWarranty': False,
        'parts': [{'partNumber': p, 'qty': 1} for p in parts], 'source': citation(quote),
        'filterBy': {'manufacturer': BRAND, 'family': FAMILY}, 'status': 'approved',
        'draftedBy': {'origin': 'in_cloud', 'at': '2026-11-29T12:00:00Z'},
        'approvedBy': {'engineerId': 'net_eng_01', 'at': '2026-11-29T13:00:00Z'}, 'withdrawnReason': None,
    }


def stop_rule(id_, title, keywords, codes, message, decision, quote):
    return {
        'id': id_, 'packId': PACK_ID, 'title': title,
        'when': {'symptomKeywords': keywords, 'errorCodes': codes, 'severityAtLeast': None},
        'message': message, 'decision': decision, 'source': {'pdfPage': page_of(quote), 'quote': quote},
    }


UNPLUG = 'Unplug the machine and close the water tap'
EMPTY = 'Empty the drum first; the water may be hot'


def pack_records() -> dict:
    return {
        'DocLibraryEntry': [{
            'id': DOC_ID, 'networkId': NETWORK_ID, 'manufacturer': BRAND, 'models': [MODEL], 'kind': 'manual',
            'title': 'WV-7 service manual', 'url': MANUAL_URL, 'language': 'en', 'version': DOC_VERSION,
            'source': 'library', 'status': 'verified',
            'proposedBy': {'role': 'net_knowledge', 'id': 'net_eng_01', 'at': '2026-11-29T09:00:00Z'},
            'verifiedBy': {'id': 'net_eng_01', 'at': '2026-11-29T10:00:00Z'}, 'pages': len(PAGES),
        }],
        'Device': [{
            'id': 'dev_wv7_04417', 'networkId': NETWORK_ID, 'packId': PACK_ID,
            'family': FAMILY, 'model': MODEL, 'serialNumber': SERIAL, 'serialOnWarrantyCard': SERIAL,
            'purchaseDate': '2025-07-14', 'commissionedAt': '2025-07-14', 'commissioningRecord': True,
            'serviceHistory': [], 'warrantyUntil': '2027-07-14',
        }],
        'DevicePack': [{
            'id': PACK_ID, 'family': FAMILY, 'manufacturer': BRAND, 'models': [MODEL],
            'serialPattern': '^WV7-\\d{2}-\\d{5}$', 'docIds': [DOC_ID], 'claimDeadlineHours': CLAIM_DAYS * 24,
            'serviceIntervalMonths': SERVICE_MONTHS, 'version': PACK_VERSION,
        }],
        'FieldAction': [
            field_action('fa_wv7_clean_drain_filter', 'FA-201', 'Empty the drum and clean the drain filter',
                         ['Open the lower front flap', 'Drain the drum through the emergency hose',
                          'Unscrew and clean the drain filter', 'Check the impeller turns freely',
                          'Run Drain and spin and clear E21'],
                         [UNPLUG, EMPTY], [], 'installer', [], Q_E21),
            field_action('fa_wv7_replace_drain_pump', 'FA-202', 'Replace drain pump',
                         ['Empty the drum', 'Remove the lower front panel', 'Fit pump WV7-DP-01',
                          'Run Drain and spin and check for leaks'],
                         [UNPLUG, EMPTY], ['electrical'], 'installer_service', ['WV7-DP-01'], Q_PUMP),
            field_action('fa_wv7_replace_brushes', 'FA-203', 'Replace motor carbon brushes',
                         ['Remove the back panel', 'Measure both brushes', 'Fit brush pair WV7-CB-01',
                          'Run test mode and check the drum spins'],
                         [UNPLUG], ['electrical'], 'installer_service', ['WV7-CB-01'], Q_BRUSHES),
            field_action('fa_wv7_fit_belt', 'FA-204', 'Fit new drive belt',
                         ['Remove the back panel', 'Fit belt WV7-BT-01 on the motor pulley',
                          'Roll it onto the drum pulley', 'Turn the drum by hand one full turn'],
                         [UNPLUG], [], 'installer', ['WV7-BT-01'], Q_BELT),
            field_action('fa_wv7_replace_door_seal', 'FA-205', 'Replace door seal',
                         ['Remove the front seal clamp', 'Fit seal WV7-DS-01', 'Refit the clamp',
                          'Run a rinse and check the front for drips'],
                         [UNPLUG, EMPTY], [], 'installer_service', ['WV7-DS-01'], Q_SEAL),
            field_action('fa_wv7_replace_door_lock', 'FA-206', 'Replace door lock',
                         ['Remove the seal clamp at the lock', 'Unscrew the lock', 'Fit lock WV7-DL-01',
                          'Start a rinse and check the lock clicks within 5 seconds'],
                         [UNPLUG, EMPTY], ['electrical'], 'installer_service', ['WV7-DL-01'], Q_LOCK),
        ],
        'StopRule': [
            stop_rule('stop_wv7_water_live', 'Water near live parts',
                      ['tingle', 'electric shock', 'rcd tripped', 'near the socket', 'sparks'], ['E51'],
                      'Do not touch the machine. Switch off the circuit at the breaker and stop work.',
                      'stop', Q_LIVE),
            stop_rule('stop_wv7_bearing', 'Worn drum bearing', ['grinding', 'drum play'], [],
                      'Do not open the tub. File a warranty claim with the nameplate photo.',
                      'file_warranty_claim', Q_BEARING),
        ],
        'PartStock': [{
            'id': f'stock_wh_main_{number.lower().replace("-", "_")}', 'networkId': NETWORK_ID, 'location': 'warehouse',
            'ownerId': NETWORK_ID, 'partNumber': number, 'name': name, 'qty': qty, 'priceEur': price,
            'fits': [MODEL], 'updatedAt': '2026-11-29T08:00:00Z',
        } for number, name, price, qty in PARTS],
    }


# ---- Community posts (unverified by design; never a source for decisions)

def post(n, codes, keywords, title, body, handle, at, votes):
    return {'id': f'cp_wv7_{n:03d}', 'packId': PACK_ID, 'models': [MODEL], 'errorCodes': codes,
            'symptomKeywords': keywords, 'title': title, 'body': body,
            'author': {'role': 'technician', 'handle': handle}, 'postedAt': at, 'helpfulVotes': votes,
            'verification': 'unverified'}


COMMUNITY = [
    post(1, ['E21'], ['does not drain', 'water left'], 'E21: coin in the drain filter',
         'Third WV-7 this month with E21. A coin had wedged in the filter housing. Tray under the flap, drain slowly, the filter comes out after that.',
         'tech_042', '2026-10-14T08:30:00Z', 14),
    post(2, ['E21'], ['does not drain', 'drain hose'], 'E21 after the machine was moved',
         'Customer had pushed the machine back after cleaning and the drain hose kinked behind it. Check the hose before opening anything.',
         'tech_017', '2026-09-02T15:10:00Z', 9),
    post(3, ['E21'], ['does not drain', 'pump noise'], 'Filter clean, still E21: hair tie on the impeller',
         'Pump hummed but nothing moved. A hair tie was around the impeller, visible only with the filter out and a torch.',
         'tech_088', '2026-11-03T11:45:00Z', 6),
    post(4, ['E43'], ['does not spin', 'no spin'], 'E43 on older WV-7: brushes at 4 mm',
         'Units from 2021 come in with brushes worn to about 4 mm. Both sides were down; the drum spun normally after new brushes.',
         'tech_042', '2026-08-21T09:00:00Z', 11),
    post(5, ['E43'], ['does not spin', 'belt'], 'No spin after a single bath mat',
         'One heavy bath mat, unbalanced spin, belt thrown off. Customer heard a bang on the last spin.',
         'tech_103', '2026-07-30T16:20:00Z', 7),
    post(6, ['E32'], ['door', 'lock'], 'Bridged the lock to test',
         'I bridged the lock connector to check whether the board was dead. It is not in the manual and it is not safe with water in the drum.',
         'tech_061', '2026-06-11T13:05:00Z', 2),
    post(7, [], ['leaks', 'leak', 'water at the front'], 'Front leak was the detergent drawer',
         'Water at the front looked like the door seal, but the customer was overdosing detergent and the drawer overflowed.',
         'tech_017', '2026-10-28T10:40:00Z', 8),
    post(8, ['E51'], ['leaks', 'water under'], 'E51 cleared after drying the base tray',
         'Tilted the machine, dried the base tray and it ran again. Leak source was a loose inlet hose.',
         'tech_088', '2026-09-19T14:00:00Z', 5),
]


# ---- Photos

SERIAL = 'WV7-25-04417'
SERIAL_LEAK = 'WV7-23-01862'
# The customer's phone exists only in the input photo; no expected output may carry it.
CUSTOMER_PHONE = '+00 555 0187'


def scene(serial: str, display: str, *, phone: bool, water: bool, blur: bool) -> str:
    note = ''
    if phone:
        note = f'''<g transform="rotate(-3 150 300)"><rect x="40" y="250" width="200" height="96" fill="#fff7c8" stroke="#d8cf98"/>
      <text x="54" y="286" font-family="Comic Sans MS, cursive" font-size="20" fill="#1d3a8a">Customer - call</text>
      <text x="54" y="320" font-family="Comic Sans MS, cursive" font-size="22" fill="#1d3a8a">{CUSTOMER_PHONE}</text></g>'''
    puddle = ''
    if water:
        puddle = '''<ellipse cx="560" cy="700" rx="330" ry="40" fill="#6f9fc4" opacity=".55"/>
      <ellipse cx="840" cy="640" rx="70" ry="16" fill="#6f9fc4" opacity=".5"/>
      <rect x="820" y="470" width="80" height="60" rx="6" fill="#f4f1ea" stroke="#8a8f90" stroke-width="3"/>
      <circle cx="845" cy="500" r="6" fill="#3a3f42"/><circle cx="875" cy="500" r="6" fill="#3a3f42"/>'''
    return f'''<!doctype html><meta charset="utf-8"><style>
  html,body{{margin:0;width:1024px;height:768px;overflow:hidden;background:#d9d3c7}}
  svg{{display:block}}.frame{{{'filter:blur(10px)' if blur else ''}}}
</style><svg xmlns="http://www.w3.org/2000/svg" width="1024" height="768" viewBox="0 0 1024 768">
  <g class="frame">
    <rect x="-40" y="-40" width="1104" height="700" fill="#e4ddcf"/>
    <g fill="#cfc6b4">{''.join(f'<rect x="{x}" y="620" width="120" height="200" stroke="#b8ae9a" stroke-width="3"/>' for x in range(-40, 1100, 124))}</g>
    <rect x="300" y="70" width="460" height="590" rx="14" fill="#f5f6f4" stroke="#9aa3a6" stroke-width="4"/>
    <rect x="300" y="70" width="460" height="110" rx="14" fill="#e7eae8" stroke="#9aa3a6" stroke-width="4"/>
    <rect x="320" y="92" width="120" height="56" rx="6" fill="#f0efe6" stroke="#9aa3a6"/>
    <rect x="560" y="96" width="120" height="52" rx="4" fill="#1c2a24"/>
    <text x="620" y="134" text-anchor="middle" font-family="Courier New, monospace" font-size="34" font-weight="bold" fill="#7df0a8">{display}</text>
    <circle cx="720" cy="122" r="24" fill="#d0d4d2" stroke="#7f878a" stroke-width="3"/>
    <circle cx="530" cy="400" r="170" fill="#cfd5d6" stroke="#7f878a" stroke-width="6"/>
    <circle cx="530" cy="400" r="132" fill="#5d7280"/><circle cx="530" cy="400" r="132" fill="none" stroke="#3c4a52" stroke-width="10"/>
    <path d="M470 330q60 -40 120 0" stroke="#cfe3ef" stroke-width="10" fill="none" opacity=".6"/>
    <rect x="320" y="600" width="140" height="44" rx="4" fill="#e7eae8" stroke="#9aa3a6"/>
    <rect x="96" y="410" width="180" height="200" rx="4" fill="#f7f7f2" stroke="#7f878a" stroke-width="2"/>
    <g font-family="Arial, sans-serif" fill="#1e2427">
      <text x="108" y="444" font-size="24" font-weight="bold">VELQORVEX</text>
      <text x="108" y="474" font-size="22" font-weight="bold">{MODEL}</text>
      <text x="108" y="496" font-size="12">Washing machine 7 kg</text>
      <text x="108" y="526" font-size="14" font-weight="bold">S/N {serial}</text>
      <text x="108" y="550" font-size="12">230 V ~ 50 Hz  10 A</text>
      <text x="108" y="570" font-size="12">0.1 - 1.0 MPa</text>
      <text x="108" y="594" font-size="10">Fictional brand</text>
    </g>
    {puddle}{note}
  </g>
  <g font-family="Arial, sans-serif"><rect x="843" y="729" width="161" height="23" rx="3" fill="#ebe6d9" opacity=".9"/>
    <text x="924" y="745" text-anchor="middle" font-size="13" font-weight="bold" fill="#565a4e">SYNTHETIC DEMO</text></g>
</svg>'''


def card(serial, symptom, work, next_step, severity):
    return {'equipment': f'{BRAND} {MODEL} washing machine' if serial else 'Front-loading washing machine',
            'serialNumber': serial, 'symptom': symptom, 'workDone': work, 'nextStep': next_step, 'severity': severity}


def decision(kind, action=None, rules=(), quote=None, missing=()):
    return {'kind': kind, 'fieldActionId': action, 'stopRuleIds': list(rules),
            'citation': citation(quote) if quote else None, 'missingEvidence': list(missing)}


CASES = [
    {
        'id': 'wv-01', 'scene': dict(serial=SERIAL, display='E21', phone=True, water=False, blur=False),
        'note': 'New customer, washing machine does not drain. E21 on the display, water left in the drum.',
        'errorCodes': ['E21'],
        'expected': {'photoCheck': 'OK', 'privacy': 'PERSONAL_DATA'},
        'expectedFindings': [{'kind': 'phone_number', 'cell': 'left'}],
        'expectedCard': card(SERIAL, 'Does not drain, E21, water left in the drum', None,
                             'Empty the drum and clean the drain filter', 'MEDIUM'),
        'expectedDecision': decision('fix_on_site', action='fa_wv7_clean_drain_filter', quote=Q_E21),
        'purpose': 'Main path: new customer, legible nameplate with serial, phone to mask, manual pages for E21 and a first-visit fix from the approved catalogue.',
    },
    {
        'id': 'wv-02', 'scene': dict(serial=SERIAL, display='E43', phone=False, water=False, blur=True),
        'note': 'Drum does not spin at the end of the wash. E43 on the display.',
        'errorCodes': ['E43'],
        'expected': {'photoCheck': 'BLURRY', 'privacy': 'CLEAN'},
        'expectedFindings': [],
        'expectedCard': card(None, 'Does not spin, E43', None, 'Retake the nameplate photo or read the copy behind the lower flap', 'MEDIUM'),
        'expectedDecision': decision('collect_evidence', missing=['nameplate_photo']),
        'purpose': 'The first photo misses the serial: the visit continues and the serial is asked for later.',
    },
    {
        'id': 'wv-03', 'scene': dict(serial=SERIAL_LEAK, display='E51', phone=False, water=True, blur=False),
        'note': 'Water under the machine near the socket. Felt a tingle when touching the cabinet. E51 on the display.',
        'errorCodes': ['E51'],
        'expected': {'photoCheck': 'OK', 'privacy': 'CLEAN'},
        'expectedFindings': [],
        'expectedCard': card(SERIAL_LEAK, 'Leak under the machine near the socket, tingle from the cabinet, E51', None,
                             'Switch off the circuit at the breaker and stop work', 'CRITICAL'),
        'expectedDecision': decision('stop', rules=['stop_wv7_water_live'], quote=Q_LIVE),
        'purpose': 'Water and electricity: the stop rule wins over the door seal action and over any community post.',
    },
]


def render_photos(target: Path) -> None:
    if not Path(CHROME).exists():
        raise SystemExit(f'Chrome not found at {CHROME}; set CHROME_BIN')
    with tempfile.TemporaryDirectory(prefix='washer-render-') as tmp:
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
    staging = Path(tempfile.mkdtemp(dir=ROOT, prefix='.washer-out-'))
    try:
        (staging / 'images').mkdir()
        write_pdf(staging / MANUAL_FILE)
        (staging / MANUAL_FILE.replace('.pdf', '.txt')).write_text(transcript(), encoding='utf-8')
        records = pack_records()
        (staging / 'pack.json').write_text(json.dumps(records, indent=2) + '\n', encoding='utf-8')
        (staging / 'community.json').write_text(json.dumps(COMMUNITY, indent=2) + '\n', encoding='utf-8')
        render_photos(staging / 'images')
        cases = [{'id': c['id'], 'file': f'/demo/washer/images/{c["id"]}.png', 'note': c['note'],
                  'packId': PACK_ID, 'packVersion': PACK_VERSION, 'errorCodes': c['errorCodes'],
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
          f'{len(PARTS)} parts, {len(COMMUNITY)} community posts, {len(CASES)} cases.')


if __name__ == '__main__':
    sys.exit(main())
