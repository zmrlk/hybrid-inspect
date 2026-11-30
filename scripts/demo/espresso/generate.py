#!/usr/bin/env python3
"""Generate the fictional Brevaro Duo 2 espresso pack in public/demo/espresso/.

One source of truth for the manual text, the pack records and the demo cases, so every
page number and quote in pack.json and cases.json points at text that is really in the PDF.
Standard library only and byte-for-byte deterministic: the PDF is plain text objects (so tests can
read quotes straight from it) and the photos are drawn by a small rasterizer with a 5x7 bitmap font.
"""
import json
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "public/demo/espresso"
BASE_URL = "/demo/espresso"

MANUAL_FILE = "duo2-service-manual.pdf"
MANUAL_VERSION = "2026-01"
PACK_VERSION = "1"
TITLE = "Brevaro Duo 2 Service Manual (fictional)"

GASKET = {"partNumber": "BRV-GSK-58", "name": "Group gasket 8.5 mm", "priceEur": 6.4}
SCREEN = {"partNumber": "BRV-SCR-58", "name": "Shower screen 58 mm", "priceEur": 9.9}
PARTS = [GASKET, SCREEN]

Q_SERIAL = "If the serial number on the nameplate cannot be read, do not start a repair. Photograph the nameplate again."
Q_MODEL = "This manual applies to the Duo 2 only. Other models need their own manual before any repair."
Q_GASKET = "Group gaskets are wear parts and may be replaced by an authorized partner."
Q_ONE_PER_GROUP = "Each group uses one gasket BRV-GSK-58."
Q_WARRANTY = "Replacing a group gasket with BRV-GSK-58 does not void the warranty."
Q_DEADLINE = "Report a fault to the network within 48 hours of the failure."

SAFETY = ["Switch off and depressurize the boiler", "Let the group cool down"]
STEPS = ["Remove the shower screen", "Pull the old gasket", "Fit BRV-GSK-58", "Refit the screen and run a test shot"]

# Each page: heading and blocks; a block is a paragraph or a table (list of rows).
PAGES = [
    ("1. Identification", [
        f"Document version {MANUAL_VERSION}.",
        "1.1 The nameplate is on the right side panel. The serial number has the form BD2-YY-NNNN, where YY is the production year.",
        f"1.2 {Q_SERIAL}",
        f"1.3 {Q_MODEL}",
    ]),
    ("2. Group head", [
        f"2.1 {Q_GASKET}",
        f"2.2 {Q_ONE_PER_GROUP} A two-group machine holds two gaskets.",
        "2.3 Safety first: " + "; ".join(SAFETY) + ".",
        "2.4 Procedure FA-208: " + "; ".join(STEPS) + ".",
    ]),
    ("3. Spare parts", [
        [["Part number", "Name", "Fits models"]] + [[p["partNumber"], p["name"], "Duo 2"] for p in PARTS],
        "3.1 Use only parts listed for the model on the nameplate.",
    ]),
    ("4. Warranty terms", [
        "4.1 The Duo 2 is covered for 48 months from commissioning.",
        f"4.2 {Q_WARRANTY}",
        f"4.3 {Q_DEADLINE}",
        "4.4 Keep the failed part until the claim is decided.",
    ]),
]


def page_of(quote):
    pages = [i + 1 for i, (_, blocks) in enumerate(PAGES) if any(isinstance(b, str) and quote in b for b in blocks)]
    assert len(pages) == 1, f"quote must sit on exactly one page: {quote}"
    return pages[0]


def citation(quote):
    return {"docId": "doc_bd2_manual", "url": f"{BASE_URL}/{MANUAL_FILE}", "source": "library", "pdfPage": page_of(quote), "quote": quote}


def pack_records():
    return {
        "DocLibraryEntry": [{
            "id": "doc_bd2_manual", "networkId": "net_aurel", "manufacturer": "Brevaro", "models": ["Duo 2"],
            "kind": "manual", "title": TITLE, "url": f"{BASE_URL}/{MANUAL_FILE}", "language": "en",
            "version": MANUAL_VERSION, "source": "library", "status": "verified",
            "proposedBy": {"role": "net_knowledge", "id": "net_eng_01", "at": "2026-11-20T09:00:00Z"},
            "verifiedBy": {"id": "net_eng_01", "at": "2026-11-20T10:00:00Z"}, "pages": len(PAGES),
        }],
        "DevicePack": [{
            "id": "pack_brevaro_duo", "family": "espresso_machine", "manufacturer": "Brevaro", "models": ["Duo 2"],
            "serialPattern": r"^BD2-\d{2}-\d{4}$", "docIds": ["doc_bd2_manual"], "claimDeadlineHours": 48,
            "serviceIntervalMonths": None, "version": PACK_VERSION,
        }],
        "FieldAction": [{
            "id": "fa_bd2_group_gasket", "displayCode": "FA-208", "packId": "pack_brevaro_duo", "title": "Replace group gasket",
            "steps": STEPS, "safety": SAFETY, "requiredQualifications": [], "minAuthorization": "service",
            "voidsWarranty": False, "parts": [{"partNumber": GASKET["partNumber"], "qty": 1}],
            "source": citation(Q_GASKET), "filterBy": {"manufacturer": "Brevaro", "family": "espresso_machine"},
            "status": "approved", "draftedBy": {"origin": "in_cloud", "at": "2026-11-20T11:00:00Z"},
            "approvedBy": {"engineerId": "net_eng_01", "at": "2026-11-20T12:00:00Z"}, "withdrawnReason": None,
        }],
        "StopRule": [],
        "Device": [{
            "id": "dev_es_0002", "networkId": "net_aurel", "packId": "pack_brevaro_duo", "family": "espresso_machine",
            "model": "Duo 2", "serialNumber": "BD2-24-0457", "serialOnWarrantyCard": "BD2-24-0457",
            "purchaseDate": "2024-09-02", "commissionedAt": "2024-09-02", "commissioningRecord": True,
            "serviceHistory": [{"date": "2024-09-02", "kind": "commissioning", "visitId": None}],
            "warrantyUntil": "2028-09-02",
        }],
        "PartStock": [
            {"id": "stock_van_tech02_gsk58", "networkId": "net_aurel", "location": "van", "ownerId": "tech_02",
             **GASKET, "qty": 2, "fits": ["Duo 2"], "updatedAt": "2026-11-27T08:00:00Z"},
            {"id": "stock_wh_aurel_gsk58", "networkId": "net_aurel", "location": "warehouse", "ownerId": "net_aurel",
             **GASKET, "qty": 40, "fits": ["Duo 2"], "updatedAt": "2026-11-27T08:00:00Z"},
        ],
    }


LEAK_NOTE = "Water leaks from group head 2 during extraction. Group 1 is dry."
CARD = {"equipment": "Brevaro Duo 2 espresso machine", "serialNumber": "BD2-24-0457",
        "symptom": "Leak from group head 2 during extraction", "workDone": None, "nextStep": None, "severity": "MEDIUM"}


def cases():
    contact = json.loads((ROOT / "src/data/demo-session/customerNames.json").read_text(encoding="utf-8"))["espresso-05"]
    fix = {"decision": "fix_on_site", "fieldActionId": "fa_bd2_group_gasket", "citation": citation(Q_GASKET),
           "warranty": {"status": "COVERED", **{k: v for k, v in citation(Q_WARRANTY).items() if k in ("pdfPage", "quote")}}}
    return [
        {"id": "espresso-01", "platform": "web", "images": ["nameplate.png", "leak.png"], "note": LEAK_NOTE, "vanQty": 2,
         "expected": {"photoCheck": "OK", "privacy": "CLEAN", "card": CARD, **fix, "vanQtyAfter": 1, "delivery": None,
                      "missingEvidence": []},
         "purpose": "Gasket in the van: fix on site with a cited manual page; one of two gaskets remains."},
        {"id": "espresso-02", "platform": "web", "images": ["nameplate.png", "leak.png"], "note": LEAK_NOTE, "vanQty": 0,
         "expected": {"photoCheck": "OK", "privacy": "CLEAN", "card": CARD, **fix, "vanQtyAfter": 0,
                      "delivery": {"partNumber": GASKET["partNumber"], "qty": 1, "from": "warehouse"},
                      "visitOutcome": "parts_needed", "missingEvidence": []},
         "purpose": "Same fault with an empty van: the repair waits for a gasket from the warehouse."},
        {"id": "espresso-03", "platform": "web", "images": ["nameplate-glare.png", "leak.png"], "note": LEAK_NOTE, "vanQty": 2,
         "expected": {"photoCheck": "NAMEPLATE_UNREADABLE", "privacy": "CLEAN", "card": {**CARD, "serialNumber": None},
                      "decision": "collect_evidence", "fieldActionId": None, "citation": citation(Q_SERIAL),
                      "vanQtyAfter": 2, "delivery": None, "missingEvidence": ["nameplate_photo"]},
         "purpose": "Glare hides the serial: no recommendation until a new nameplate photo."},
        {"id": "espresso-04", "platform": "web", "images": ["nameplate-mismatch.png", "leak.png"], "note": LEAK_NOTE, "vanQty": 2,
         "expected": {"photoCheck": "OK", "privacy": "CLEAN",
                      "card": {**CARD, "equipment": "Brevaro Duo 3 espresso machine", "serialNumber": "BD3-25-0112"},
                      "decision": "escalate", "fieldActionId": None, "citation": citation(Q_MODEL),
                      "vanQtyAfter": 2, "delivery": None, "missingEvidence": []},
         "purpose": "The plate shows a model the pack does not cover: escalate instead of reusing the Duo 2 action."},
        {"id": "espresso-05", "platform": "ios", "images": ["nameplate.png", "leak.png"],
         "note": f"Leak at group head 2. {contact} from the cafe asked to be called back.", "vanQty": 2,
         "expected": {"photoCheck": "OK", "privacy": "PERSONAL_DATA", "noteFindings": [{"kind": "other", "text": contact}],
                      "card": CARD, **fix, "vanQtyAfter": 1, "delivery": None, "missingEvidence": []},
         "purpose": "iPhone capture: the note names a person, the approved card must not."},
    ]




# ---- Manual: transcript and PDF

def page_lines(blocks):
    """Lines of one page in reading order; table rows become one line each."""
    return [blk if isinstance(blk, str) else "   ".join(blk) for b in blocks for blk in ([b] if isinstance(b, str) else b)]


def transcript():
    out = []
    for i, (h, blocks) in enumerate(PAGES):
        out.append("\n".join([f"=== Page {i + 1} ===", TITLE, h, *page_lines(blocks), f"Page {i + 1} of {len(PAGES)}"]))
    return "\n\n".join(out) + "\n"


def wrap(text, width=82):
    lines, line = [], ""
    for word in text.split():
        if line and len(line) + 1 + len(word) > width:
            lines.append(line)
            line = word
        else:
            line = f"{line} {word}".strip()
    return lines + [line]


def pdf_text(s):
    return "(" + s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") + ")"


def manual_pdf():
    """A4 pages with Helvetica text; content streams stay uncompressed so the text is greppable."""
    streams = []
    for i, (h, blocks) in enumerate(PAGES):
        ops = [f"BT /F1 10 Tf 51 800 Td {pdf_text(TITLE)} Tj ET", "0.4 G 51 792 m 544 792 l S",
               f"BT /F2 22 Tf 51 750 Td {pdf_text(h)} Tj ET"]
        y = 712
        for line in page_lines(blocks):
            for part in wrap(line):
                ops.append(f"BT /F1 12 Tf 51 {y} Td {pdf_text(part)} Tj ET")
                y -= 17
            y -= 9
        ops.append(f"BT /F1 10 Tf 470 40 Td {pdf_text(f'Page {i + 1} of {len(PAGES)}')} Tj ET")
        streams.append("\n".join(ops).encode("latin-1"))

    n = len(PAGES)
    kids = " ".join(f"{5 + 2 * i} 0 R" for i in range(n))
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Kids [{kids}] /Count {n} >>".encode(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    ]
    for i, stream in enumerate(streams):
        objects.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> "
                       f"/Contents {6 + 2 * i} 0 R >>".encode())
        objects.append(f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"\nendstream")
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for k, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += f"{k} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{o:010d} 00000 n \n".encode() for o in offsets)
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R /Info << /Title {pdf_text(TITLE)} >> >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(out)


# ---- Photos: tiny RGB rasterizer

W, H = 1024, 768
GLYPHS = {
    "A": "01110 10001 10001 11111 10001 10001 10001", "B": "11110 10001 10001 11110 10001 10001 11110",
    "C": "01110 10001 10000 10000 10000 10001 01110", "D": "11110 10001 10001 10001 10001 10001 11110",
    "E": "11111 10000 10000 11110 10000 10000 11111", "F": "11111 10000 10000 11110 10000 10000 10000",
    "H": "10001 10001 10001 11111 10001 10001 10001", "I": "01110 00100 00100 00100 00100 00100 01110",
    "L": "10000 10000 10000 10000 10000 10000 11111", "M": "10001 11011 10101 10101 10001 10001 10001",
    "N": "10001 11001 10101 10011 10001 10001 10001", "O": "01110 10001 10001 10001 10001 10001 01110",
    "P": "11110 10001 10001 11110 10000 10000 10000", "R": "11110 10001 10001 11110 10100 10010 10001",
    "S": "01111 10000 10000 01110 00001 00001 11110", "T": "11111 00100 00100 00100 00100 00100 00100",
    "U": "10001 10001 10001 10001 10001 10001 01110", "V": "10001 10001 10001 10001 10001 01010 00100",
    "W": "10001 10001 10001 10101 10101 10101 01010", "Z": "11111 00001 00010 00100 01000 10000 11111",
    "0": "01110 10001 10011 10101 11001 10001 01110", "1": "00100 01100 00100 00100 00100 00100 01110",
    "2": "01110 10001 00001 00010 00100 01000 11111", "3": "11110 00001 00001 01110 00001 00001 11110",
    "4": "00010 00110 01010 10010 11111 00010 00010", "5": "11111 10000 11110 00001 00001 10001 01110",
    "6": "00110 01000 10000 11110 10001 10001 01110", "7": "11111 00001 00010 00100 01000 01000 01000",
    "8": "01110 10001 10001 01110 10001 10001 01110", "9": "01110 10001 10001 01111 00001 00010 01100",
    "-": "00000 00000 00000 11111 00000 00000 00000", "/": "00001 00010 00010 00100 01000 01000 10000",
    ".": "00000 00000 00000 00000 00000 01100 01100", "~": "00000 00000 01000 10101 00010 00000 00000",
    " ": "00000 00000 00000 00000 00000 00000 00000",
}


class Canvas:
    def __init__(self, top, bottom):
        self.px = bytearray()
        for y in range(H):
            t = y / (H - 1)
            self.px += bytes(round(a + (b - a) * t) for a, b in zip(top, bottom)) * W

    def blend(self, x, y, rgb, alpha=1.0):
        if 0 <= x < W and 0 <= y < H:
            i = (y * W + x) * 3
            for k in range(3):
                self.px[i + k] = round(self.px[i + k] * (1 - alpha) + rgb[k] * alpha)

    def rect(self, x, y, w, h, rgb, alpha=1.0):
        for yy in range(max(0, y), min(H, y + h)):
            if alpha == 1.0:
                i = (yy * W + max(0, x)) * 3
                n = max(0, min(W, x + w) - max(0, x))
                self.px[i:i + 3 * n] = bytes(rgb) * n
            else:
                for xx in range(max(0, x), min(W, x + w)):
                    self.blend(xx, yy, rgb, alpha)

    def ellipse(self, cx, cy, rx, ry, rgb, alpha=1.0, soft=False):
        for yy in range(cy - ry, cy + ry + 1):
            for xx in range(cx - rx, cx + rx + 1):
                d = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
                if d <= 1:
                    self.blend(xx, yy, rgb, alpha * (min(1.0, (1 - d) * 3) if soft else 1.0))

    def text(self, x, y, s, scale, rgb):
        for ch in s:
            rows = GLYPHS[ch].split()
            for r, row in enumerate(rows):
                for c, bit in enumerate(row):
                    if bit == "1":
                        self.rect(x + c * scale, y + r * scale, scale, scale, rgb)
            x += 6 * scale

    def png(self):
        raw = b"".join(b"\x00" + bytes(self.px[y * W * 3:(y + 1) * W * 3]) for y in range(H))
        chunk = lambda tag, data: struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
        return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def nameplate(model, serial, glare=False):
    c = Canvas((217, 220, 223), (141, 147, 154))
    for y in range(6, H, 9):
        c.rect(0, y, W, 1, (255, 255, 255), 0.22)
    c.rect(172, 194, 680, 380, (24, 24, 27))
    for x in (196, 828):
        for y in (218, 550):
            c.ellipse(x, y, 9, 9, (122, 128, 135))
    ink = (233, 228, 218)
    c.text(220, 236, "BREVARO", 9, ink)
    c.text(220, 330, f"MODEL {model.upper()}", 6, ink)
    c.text(220, 400, f"S/N {serial}", 6, ink)
    c.text(220, 480, "230 V ~ 50 HZ 3300 W", 4, ink)
    c.text(220, 526, "FICTIONAL DEMO DATA", 3, (185, 178, 167))
    if glare:
        c.ellipse(500, 420, 330, 62, (255, 255, 255), 1.0, soft=True)
    return c.png()


def leak():
    c = Canvas((239, 230, 216), (215, 203, 184))
    c.rect(0, 620, W, 148, (111, 92, 73))
    c.rect(150, 150, 724, 470, (178, 183, 189))
    c.rect(190, 190, 644, 120, (46, 49, 54))
    c.text(512 - 7 * 6 * 6 // 2, 230, "BREVARO", 6, (233, 228, 218))
    for x, label, leaking in ((330, "1", False), (694, "2", True)):
        c.text(x - 15, 326, label, 5, (48, 52, 58))
        c.rect(x - 70, 370, 140, 44, (74, 78, 84))
        c.rect(x - 60, 414, 120, 26, (45, 48, 52))
        c.rect(x + 40, 420, 150, 16, (29, 31, 34))
        if leaking:
            c.rect(x - 64, 440, 8, 30, (201, 236, 247), 0.9)
            for dx, y in ((-60, 490), (-66, 530), (-58, 572)):
                c.ellipse(x + dx, y, 7, 11, (159, 211, 230), 0.9)
            c.ellipse(x - 50, 640, 90, 12, (169, 215, 232), 0.85)
    c.rect(190, 590, 644, 24, (59, 63, 69))
    return c.png()


def main():
    (OUT / "images").mkdir(parents=True, exist_ok=True)
    images = {
        "nameplate.png": nameplate("Duo 2", "BD2-24-0457"),
        "nameplate-glare.png": nameplate("Duo 2", "BD2-24-0457", glare=True),
        "nameplate-mismatch.png": nameplate("Duo 3", "BD3-25-0112"),
        "leak.png": leak(),
    }
    for name, data in images.items():
        (OUT / "images" / name).write_bytes(data)
    (OUT / MANUAL_FILE).write_bytes(manual_pdf())
    (OUT / MANUAL_FILE.replace(".pdf", ".txt")).write_text(transcript(), encoding="utf-8")
    for name, value in (("pack.json", pack_records()), ("cases.json", cases())):
        (OUT / name).write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Generated Brevaro Duo 2 pack v{PACK_VERSION}: {len(PAGES)} manual pages, {len(images)} images, {len(cases())} cases.")


if __name__ == "__main__":
    main()
