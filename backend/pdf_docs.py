"""Branded, colorful ReportLab PDFs for Bak2Roots receipts and full itineraries."""
import io
import textwrap
from urllib.request import Request, urlopen

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

SEA = colors.HexColor("#1F4E4A")
SEA_DARK = colors.HexColor("#143532")
OCHRE = colors.HexColor("#C2541B")
PAPER = colors.HexColor("#F4EFE6")
PAPER2 = colors.HexColor("#EAE2D3")
INK = colors.HexColor("#1B1A17")
MUTED = colors.HexColor("#5E574C")
OK = colors.HexColor("#2F6B3A")
WHITE = colors.white
LINE = colors.HexColor("#D2C7B4")

CAT_COLOR = {
    "TRANSPORT": colors.HexColor("#2C5E7B"),
    "ACCOMMODATION": colors.HexColor("#1F4E4A"),
    "ADVENTURE": colors.HexColor("#2F6B3A"),
    "CULTURAL": colors.HexColor("#C2541B"),
    "ENTERTAINMENT": colors.HexColor("#7B4B2A"),
    "DINING": colors.HexColor("#9C3D26"),
    "NIGHTLIFE": colors.HexColor("#3D3559"),
}

_IMG_CACHE = {}


def _rands(c):
    return f"R{c / 100:,.2f}"


def _fetch_thumb(url):
    if not url or not url.startswith("http"):
        return None
    if url in _IMG_CACHE:
        return _IMG_CACHE[url]
    try:
        req = Request(url, headers={"User-Agent": "Bak2Roots/1.0"})
        with urlopen(req, timeout=2.5) as resp:
            data = resp.read(2 * 1024 * 1024)
        _IMG_CACHE[url] = data
        return data
    except Exception:
        _IMG_CACHE[url] = None
        return None


def _draw_thumb(c, x, y, size, img_url, category, name):
    raw = _fetch_thumb(img_url)
    if raw:
        try:
            reader = ImageReader(io.BytesIO(raw))
            c.saveState()
            p = c.beginPath()
            p.roundRect(x, y, size, size, 4)
            c.clipPath(p, stroke=0, fill=0)
            c.drawImage(reader, x, y, width=size, height=size, preserveAspectRatio=True, anchor="c")
            c.restoreState()
            c.setStrokeColor(LINE)
            c.setLineWidth(0.5)
            c.roundRect(x, y, size, size, 4, stroke=1, fill=0)
            return
        except Exception:
            pass
    c.setFillColor(CAT_COLOR.get(category, SEA))
    c.roundRect(x, y, size, size, 4, stroke=0, fill=1)
    c.setFillColor(WHITE)
    c.setFont("Helvetica-Bold", 11)
    initials = "".join(w[0].upper() for w in (name or "B2R").split()[:2]) or "B"
    c.drawCentredString(x + size / 2, y + size / 2 - 4, initials[:2])


def _header(c, W, H, title, subtitle, ref, status):
    c.setFillColor(SEA)
    c.rect(0, H - 108, W, 108, stroke=0, fill=1)
    # Accent stripe
    c.setFillColor(OCHRE)
    c.rect(0, H - 114, W, 6, stroke=0, fill=1)
    # Brand wordmark
    c.setFillColor(WHITE)
    c.setFont("Helvetica-Bold", 24)
    c.drawString(42, H - 48, "Bak")
    c.setFillColor(colors.HexColor("#F29B6B"))
    c.drawString(88, H - 48, "2")
    c.setFillColor(WHITE)
    c.drawString(102, H - 48, "Roots")
    c.setFont("Helvetica", 9.5)
    c.setFillColor(colors.HexColor("#D8E6E4"))
    c.drawString(42, H - 66, subtitle)
    c.setFont("Helvetica-Bold", 13)
    c.setFillColor(WHITE)
    c.drawString(42, H - 90, title)

    # Status pill + Ref on right
    c.setFillColor(SEA_DARK)
    c.roundRect(W - 190, H - 88, 148, 52, 6, stroke=0, fill=1)
    c.setFont("Helvetica", 8)
    c.setFillColor(colors.HexColor("#CFE0DD"))
    c.drawRightString(W - 54, H - 48, "BOOKING REFERENCE")
    c.setFont("Helvetica-Bold", 13)
    c.setFillColor(WHITE)
    c.drawRightString(W - 54, H - 64, ref)
    pill_col = OK if status in ("PAID", "COMPLETED") else OCHRE
    c.setFillColor(pill_col)
    c.roundRect(W - 134, H - 84, 80, 14, 7, stroke=0, fill=1)
    c.setFillColor(WHITE)
    c.setFont("Helvetica-Bold", 7.5)
    c.drawCentredString(W - 94, H - 79.5, status.replace("_", " "))


def _footer(c, W, emergency, page_num):
    c.setFillColor(SEA_DARK)
    c.rect(0, 0, W, 38, stroke=0, fill=1)
    c.setFillColor(OCHRE)
    c.rect(0, 38, W, 2, stroke=0, fill=1)
    c.setFillColor(WHITE)
    c.setFont("Helvetica-Bold", 8)
    c.drawString(42, 16, f"Emergency: Police {emergency['police']}   |   Ambulance {emergency['ambulance']}   |   Bak2Roots {emergency['bak2roots']}")
    c.setFont("Helvetica", 7.5)
    c.setFillColor(colors.HexColor("#CFE0DD"))
    c.drawRightString(W - 42, 16, f"Page {page_num}")


def _wrapped(c, text, x, y, width_chars=82, font="Helvetica", size=8.5, leading=11, color=INK):
    c.setFont(font, size)
    c.setFillColor(color)
    for line in textwrap.wrap(str(text or ""), width=width_chars):
        c.drawString(x, y, line)
        y -= leading
    return y


def build_receipt_pdf(b, crew, emergency, ops_map):
    buf = io.BytesIO()
    W, H = A4
    c = canvas.Canvas(buf, pagesize=A4)
    page = 1

    # Soft warm paper background
    c.setFillColor(PAPER)
    c.rect(0, 0, W, H, stroke=0, fill=1)
    _header(c, W, H, "Official Payment Receipt", "Community travel  •  One booking, one crew, one payment", b["ref"], b["status"])

    y = H - 138
    # Summary info box
    c.setFillColor(WHITE)
    c.setStrokeColor(LINE)
    c.roundRect(42, y - 66, W - 84, 72, 6, stroke=1, fill=1)
    cols = [
        ("LEAD TRAVELLER", b.get("lead_name", ""), 56),
        ("TRIP DATES", f"{b['start_date']}  to  {b['end_date']}", 210),
        ("GUESTS", f"{b['guests']} guest(s)  •  {b['days']} day(s)", 378),
    ]
    for lbl, val, cx in cols:
        c.setFont("Helvetica-Bold", 7.5)
        c.setFillColor(OCHRE)
        c.drawString(cx, y - 10, lbl)
        c.setFont("Helvetica-Bold", 10)
        c.setFillColor(INK)
        c.drawString(cx, y - 24, str(val)[:30])
    c.setStrokeColor(PAPER2)
    c.line(56, y - 34, W - 56, y - 34)
    arr = b["arrival"]
    pmeth = b.get("payment_method") or "Card"
    plast4 = f" •••• {b['payment_last4']}" if b.get("payment_last4") else ""
    c.setFont("Helvetica-Bold", 7.5)
    c.setFillColor(OCHRE)
    c.drawString(56, y - 46, "ARRIVAL")
    c.setFont("Helvetica", 8.8)
    c.setFillColor(INK)
    c.drawString(56, y - 58, f"{arr['mode'].title()}  •  {arr['place']}  •  {arr['date']} at {arr['time']}"[:56])
    c.setFont("Helvetica-Bold", 7.5)
    c.setFillColor(OCHRE)
    c.drawString(378, y - 46, "PAYMENT METHOD")
    c.setFont("Helvetica", 8.8)
    c.setFillColor(INK)
    c.drawString(378, y - 58, f"{pmeth}{plast4}")

    y -= 92
    # Section header: included services with thumbnails
    c.setFont("Helvetica-Bold", 11)
    c.setFillColor(SEA)
    c.drawString(42, y, "Booked Services & Experiences")
    c.setStrokeColor(OCHRE)
    c.setLineWidth(1.5)
    c.line(42, y - 5, 222, y - 5)
    c.setLineWidth(0.5)
    y -= 20

    for ln in b["quote"]["lines"]:
        if y < 145:
            _footer(c, W, emergency, page)
            c.showPage()
            page += 1
            c.setFillColor(PAPER)
            c.rect(0, 0, W, H, stroke=0, fill=1)
            _header(c, W, H, "Official Payment Receipt (cont.)", "Bak2Roots community travel", b["ref"], b["status"])
            y = H - 140
        op = ops_map.get(ln["operator_id"], {})
        row_h = 46
        c.setFillColor(WHITE)
        c.setStrokeColor(LINE)
        c.roundRect(42, y - row_h + 10, W - 84, row_h, 5, stroke=1, fill=1)
        _draw_thumb(c, 50, y - row_h + 15, 36, ln.get("image") or op.get("image"), ln["category"], ln["name"])
        # Category pill
        c.setFillColor(CAT_COLOR.get(ln["category"], SEA))
        c.roundRect(96, y - 2, 68, 12, 3, stroke=0, fill=1)
        c.setFillColor(WHITE)
        c.setFont("Helvetica-Bold", 6.2)
        c.drawCentredString(130, y + 1.5, ln["category"][:13])
        c.setFont("Helvetica-Bold", 9.5)
        c.setFillColor(INK)
        c.drawString(170, y, ln["name"][:44])
        c.setFont("Helvetica", 8)
        c.setFillColor(MUTED)
        addr = (ln.get("address") or op.get("address") or "")[:55]
        c.drawString(96, y - 16, f"{ln['label']}  •  {addr}" if addr else ln["label"])
        c.setFont("Helvetica-Bold", 10)
        c.setFillColor(SEA_DARK)
        c.drawRightString(W - 54, y - 10, _rands(ln["amount_cents"]))
        y -= row_h + 6

    # Crew row
    if y < 170:
        _footer(c, W, emergency, page)
        c.showPage()
        page += 1
        c.setFillColor(PAPER)
        c.rect(0, 0, W, H, stroke=0, fill=1)
        y = H - 60

    c.setFillColor(PAPER2)
    c.setStrokeColor(LINE)
    c.roundRect(42, y - 28, W - 84, 34, 5, stroke=1, fill=1)
    c.setFont("Helvetica-Bold", 9.2)
    c.setFillColor(INK)
    c.drawString(56, y - 12, f"Verified Guide & Security Crew ({b['quote']['pairs']} pair{'s' if b['quote']['pairs'] > 1 else ''})")
    c.setFont("Helvetica-Bold", 9.5)
    c.drawRightString(W - 54, y - 12, _rands(b["quote"]["crew_listed_cents"]))
    y -= 44

    # Totals card
    c.setFillColor(WHITE)
    c.setStrokeColor(LINE)
    c.roundRect(W - 252, y - 62, 210, 66, 6, stroke=1, fill=1)
    c.setFont("Helvetica", 8.8)
    c.setFillColor(MUTED)
    c.drawString(W - 238, y - 14, "Package subtotal")
    c.drawRightString(W - 56, y - 14, _rands(b["quote"]["base_cents"]))
    c.drawString(W - 238, y - 29, "Service fee (11%)")
    c.drawRightString(W - 56, y - 29, _rands(b["quote"]["tourist_fee_cents"]))
    c.setFillColor(SEA)
    c.roundRect(W - 252, y - 62, 210, 26, 5, stroke=0, fill=1)
    c.setFont("Helvetica-Bold", 10)
    c.setFillColor(WHITE)
    c.drawString(W - 238, y - 52, "TOTAL PAID")
    c.setFont("Helvetica-Bold", 12)
    c.drawRightString(W - 56, y - 52, _rands(b["quote"]["total_cents"]))

    # Guests + Crew summary on left
    c.setFont("Helvetica-Bold", 8.5)
    c.setFillColor(OCHRE)
    c.drawString(42, y - 12, "GUESTS FOR CHECK-IN")
    _wrapped(c, ", ".join(b.get("guest_names", [])), 42, y - 24, width_chars=46, size=8.2, leading=11)
    if crew:
        cy = y - 52
        c.setFont("Helvetica-Bold", 8.5)
        c.setFillColor(OCHRE)
        c.drawString(42, cy, "YOUR CREW")
        cy -= 12
        for cr in crew[:4]:
            label = f"{cr['kind'].title()}: {cr['name'] or 'Assigning soon'}" + (f" ({cr['phone']})" if cr.get("phone") else "")
            c.setFont("Helvetica", 8)
            c.setFillColor(INK)
            c.drawString(42, cy, label[:52])
            cy -= 11

    if b.get("refund_cents") is not None:
        y -= 86
        c.setFillColor(colors.HexColor("#DCE8D8"))
        c.roundRect(42, y - 20, W - 84, 24, 5, stroke=0, fill=1)
        c.setFont("Helvetica-Bold", 9)
        c.setFillColor(OK)
        c.drawString(56, y - 11, f"Refund issued: {_rands(b['refund_cents'])}")

    y_note = 68
    c.setFont("Helvetica", 7.8)
    c.setFillColor(MUTED)
    c.drawString(42, y_note, "Thank you for travelling with Bak2Roots. Your booking directly supports local community businesses, guides and security teams.")
    c.drawString(42, y_note - 11, "Cancellation policy: Full refund calculation available within 48 hours of payment (fees and 10% retention apply per terms).")

    _footer(c, W, emergency, page)
    c.save()
    buf.seek(0)
    return buf


def build_itinerary_pdf(b, crew, emergency, ops_map, route_url, cat_reqs):
    buf = io.BytesIO()
    W, H = A4
    c = canvas.Canvas(buf, pagesize=A4)
    page = 1

    def new_page(cont=False):
        nonlocal page
        if cont:
            _footer(c, W, emergency, page)
            c.showPage()
            page += 1
        c.setFillColor(PAPER)
        c.rect(0, 0, W, H, stroke=0, fill=1)
        _header(c, W, H, "Full Trip Itinerary & Stop Guide" + (" (cont.)" if cont else ""),
                f"{b.get('community') or 'Port Shepstone'}  •  Every stop, requirement & contact", b["ref"], b["status"])
        return H - 134

    y = new_page(False)
    arr = b["arrival"]
    # Trip overview strip
    c.setFillColor(WHITE)
    c.setStrokeColor(LINE)
    c.roundRect(42, y - 54, W - 84, 60, 6, stroke=1, fill=1)
    c.setFont("Helvetica-Bold", 7.5)
    c.setFillColor(OCHRE)
    c.drawString(56, y - 10, "DATES & GROUP")
    c.drawString(245, y - 10, "ARRIVAL & PICKUP")
    c.setFont("Helvetica-Bold", 9.8)
    c.setFillColor(INK)
    c.drawString(56, y - 24, f"{b['start_date']} to {b['end_date']}  ({b['days']} days, {b['guests']} guests)")
    c.drawString(245, y - 24, f"{arr['mode'].title()}  •  {arr['date']} at {arr['time']}  •  {arr['place']}"[:50])
    c.setFont("Helvetica", 8)
    c.setFillColor(MUTED)
    if b.get("transport"):
        tr = b["transport"]
        c.drawString(56, y - 42, f"Driver: {tr['driver']} ({tr['driver_phone']})  •  Vehicle: {tr['vehicle']}"[:88])
    else:
        c.drawString(56, y - 42, "Driver: Being assigned by your transport operator (you will be notified before departure).")
    y -= 74

    # Route link card
    if route_url:
        c.setFillColor(colors.HexColor("#E2ECEA"))
        c.setStrokeColor(SEA)
        c.roundRect(42, y - 34, W - 84, 38, 5, stroke=1, fill=1)
        c.setFont("Helvetica-Bold", 8.5)
        c.setFillColor(SEA)
        c.drawString(54, y - 10, "FULL GOOGLE MAPS TOUR ROUTE (tap or copy link)")
        c.setFont("Helvetica", 7.2)
        c.setFillColor(INK)
        c.drawString(54, y - 23, route_url[:108])
        y -= 48

    # Day by day stop cards
    c.setFont("Helvetica-Bold", 11)
    c.setFillColor(SEA)
    c.drawString(42, y, "Stops, Addresses & Requirements")
    c.setStrokeColor(OCHRE)
    c.setLineWidth(1.5)
    c.line(42, y - 5, 240, y - 5)
    c.setLineWidth(0.5)
    y -= 20

    for idx, ln in enumerate(b["quote"]["lines"], start=1):
        if y < 120:
            y = new_page(True)
        op = ops_map.get(ln["operator_id"], {})
        addr = ln.get("address") or op.get("address") or "Confirmed by your guide"
        req = cat_reqs.get(ln["category"], "Confirm timing with your guide on WhatsApp.")
        acc = op.get("accessibility") or "Ask operator for special access needs."
        durl = ln.get("directions_url") or op.get("directions_url") or ""

        box_h = 78
        c.setFillColor(WHITE)
        c.setStrokeColor(LINE)
        c.roundRect(42, y - box_h + 10, W - 84, box_h, 6, stroke=1, fill=1)
        _draw_thumb(c, 52, y - 48, 48, ln.get("image") or op.get("image"), ln["category"], ln["name"])

        c.setFillColor(CAT_COLOR.get(ln["category"], SEA))
        c.roundRect(110, y - 3, 76, 13, 3, stroke=0, fill=1)
        c.setFillColor(WHITE)
        c.setFont("Helvetica-Bold", 6.5)
        c.drawCentredString(148, y + 1, f"STOP {idx} • {ln['category'][:8]}")

        c.setFont("Helvetica-Bold", 10.2)
        c.setFillColor(INK)
        c.drawString(194, y - 1, f"{ln['name']}  ({ln['label']})"[:52])

        c.setFont("Helvetica", 8)
        c.setFillColor(MUTED)
        c.drawString(110, y - 17, f"Address: {addr}"[:82])
        c.setFont("Helvetica-Bold", 7.8)
        c.setFillColor(SEA)
        c.drawString(110, y - 30, "Requirement:")
        _wrapped(c, req, 162, y - 30, width_chars=74, size=7.8, leading=10, color=INK)
        c.setFont("Helvetica", 7.5)
        c.setFillColor(MUTED)
        c.drawString(110, y - 50, f"Accessibility: {acc}"[:82])
        if durl:
            c.setFont("Helvetica", 7)
            c.setFillColor(OCHRE)
            c.drawString(110, y - 61, f"Directions: {durl}"[:94])

        y -= box_h + 10

    # Contacts & packing checklist
    if y < 145:
        y = new_page(True)
    c.setFillColor(PAPER2)
    c.setStrokeColor(LINE)
    c.roundRect(42, y - 82, W - 84, 88, 6, stroke=1, fill=1)
    c.setFont("Helvetica-Bold", 9.5)
    c.setFillColor(SEA)
    c.drawString(56, y - 12, "Your Crew & Key Checklist")
    cy = y - 26
    for cr in crew[:4]:
        c.setFont("Helvetica", 8.2)
        c.setFillColor(INK)
        c.drawString(56, cy, f"• {cr['kind'].title()}: {cr['name'] or 'Assigning soon'}" + (f"  —  {cr['phone']}" if cr.get("phone") else ""))
        cy -= 12
    c.setFont("Helvetica", 8)
    c.setFillColor(MUTED)
    c.drawString(56, y - 60, "• Carry ID/passport for accommodation check-in, comfortable shoes, sunscreen and a charged phone.")
    c.drawString(56, y - 72, "• Bring small cash (R50-R200) for open-space stalls and artisan stops shared on the community route.")

    _footer(c, W, emergency, page)
    c.save()
    buf.seek(0)
    return buf
