"""Branded, colorful ReportLab PDFs for Bak2Roots receipts and full itineraries."""
import io
import textwrap
from urllib.request import Request, urlopen

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader, simpleSplit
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


def _draw_lines(c, text, x, y, max_w, font="Helvetica", size=8.0, leading=10.5, color=INK):
    c.setFont(font, size)
    c.setFillColor(color)
    lines = simpleSplit(str(text or ""), font, size, max_w)
    for line in lines:
        c.drawString(x, y, line)
        y -= leading
    return y, len(lines)


def _fit_text(text, font, size, max_w):
    lines = simpleSplit(str(text or ""), font, size, max_w)
    if not lines:
        return ""
    if len(lines) == 1:
        return lines[0]
    out = lines[0]
    while out and len(simpleSplit(out + "…", font, size, max_w)) > 1:
        out = out[:-1]
    return out.rstrip() + "…"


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
        ("LEAD TRAVELLER", b.get("lead_name", ""), 56, 146),
        ("TRIP DATES", f"{b['start_date']} to {b['end_date']}", 210, 158),
        ("GUESTS", f"{b['guests']} guest(s) • {b['days']} day(s)", 378, 160),
    ]
    for lbl, val, cx, cw in cols:
        c.setFont("Helvetica-Bold", 7.5)
        c.setFillColor(OCHRE)
        c.drawString(cx, y - 10, lbl)
        c.setFont("Helvetica-Bold", 9.6)
        c.setFillColor(INK)
        c.drawString(cx, y - 24, _fit_text(val, "Helvetica-Bold", 9.6, cw))
    c.setStrokeColor(PAPER2)
    c.line(56, y - 34, W - 56, y - 34)
    arr = b["arrival"]
    pmeth = b.get("payment_method") or "Card"
    plast4 = f" •••• {b['payment_last4']}" if b.get("payment_last4") else ""
    c.setFont("Helvetica-Bold", 7.5)
    c.setFillColor(OCHRE)
    c.drawString(56, y - 46, "ARRIVAL")
    c.setFont("Helvetica", 8.6)
    c.setFillColor(INK)
    c.drawString(56, y - 58, _fit_text(f"{arr['mode'].title()} • {arr['place']} • {arr['date']} at {arr['time']}", "Helvetica", 8.6, 308))
    c.setFont("Helvetica-Bold", 7.5)
    c.setFillColor(OCHRE)
    c.drawString(378, y - 46, "PAYMENT METHOD")
    c.setFont("Helvetica", 8.6)
    c.setFillColor(INK)
    c.drawString(378, y - 58, _fit_text(f"{pmeth}{plast4}", "Helvetica", 8.6, 160))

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
        c.setFont("Helvetica-Bold", 9.3)
        c.setFillColor(INK)
        c.drawString(170, y, _fit_text(ln["name"], "Helvetica-Bold", 9.3, 290))
        c.setFont("Helvetica", 7.8)
        c.setFillColor(MUTED)
        addr = ln.get("address") or op.get("address") or ""
        c.drawString(96, y - 16, _fit_text(f"{ln['label']} • {addr}" if addr else ln["label"], "Helvetica", 7.8, 360))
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

    # Guests + Crew summary on left (dynamic spacing so guests never overlap crew)
    c.setFont("Helvetica-Bold", 8.5)
    c.setFillColor(OCHRE)
    c.drawString(42, y - 12, "GUESTS FOR CHECK-IN")
    cy, _ = _draw_lines(c, ", ".join(b.get("guest_names", [])), 42, y - 24, max_w=246, size=8.0, leading=10.5)
    if crew:
        cy -= 8
        c.setFont("Helvetica-Bold", 8.5)
        c.setFillColor(OCHRE)
        c.drawString(42, cy, "YOUR CREW")
        cy -= 12
        for cr in crew[:6]:
            label = f"{cr['kind'].title()}: {cr['name'] or 'Assigning soon'}" + (f" ({cr['phone']})" if cr.get("phone") else "")
            c.setFont("Helvetica", 7.8)
            c.setFillColor(INK)
            c.drawString(42, cy, _fit_text(label, "Helvetica", 7.8, 246))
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
    CONTENT_W = W - 84
    LEFT = 42
    BOTTOM_SAFE = 56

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

    # Trip overview strip (two clean non-overlapping columns + wrapped driver row)
    left_col_x = 56
    left_col_w = 216
    right_col_x = 290
    right_col_w = W - 56 - right_col_x
    dates_text = f"{b['start_date']} to {b['end_date']} ({b['days']} day{'s' if b['days'] != 1 else ''}, {b['guests']} guest{'s' if b['guests'] != 1 else ''})"
    arr_text = f"{arr['mode'].title()} • {arr['date']} at {arr['time']} • {arr['place']}"
    if b.get("transport"):
        tr = b["transport"]
        drv_text = f"Driver: {tr['driver']} ({tr['driver_phone']}) • Vehicle: {tr['vehicle']}"
    else:
        drv_text = "Driver: Being assigned by your transport operator (you will be notified before departure)."

    dates_lines = simpleSplit(dates_text, "Helvetica-Bold", 9.0, left_col_w)
    arr_lines = simpleSplit(arr_text, "Helvetica-Bold", 9.0, right_col_w)
    drv_lines = simpleSplit(drv_text, "Helvetica", 8.0, CONTENT_W - 28)
    top_rows = max(len(dates_lines), len(arr_lines))
    ov_h = 26 + top_rows * 12 + 10 + len(drv_lines) * 11 + 8

    c.setFillColor(WHITE)
    c.setStrokeColor(LINE)
    c.roundRect(LEFT, y - ov_h, CONTENT_W, ov_h, 6, stroke=1, fill=1)
    c.setFont("Helvetica-Bold", 7.3)
    c.setFillColor(OCHRE)
    c.drawString(left_col_x, y - 14, "DATES & GROUP")
    c.drawString(right_col_x, y - 14, "ARRIVAL & PICKUP")
    c.setFont("Helvetica-Bold", 9.0)
    c.setFillColor(INK)
    for i, ln_t in enumerate(dates_lines):
        c.drawString(left_col_x, y - 27 - i * 12, ln_t)
    for i, ln_t in enumerate(arr_lines):
        c.drawString(right_col_x, y - 27 - i * 12, ln_t)
    sep_y = y - 26 - top_rows * 12 - 2
    c.setStrokeColor(PAPER2)
    c.line(left_col_x, sep_y, W - 56, sep_y)
    _draw_lines(c, drv_text, left_col_x, sep_y - 12, CONTENT_W - 28, font="Helvetica", size=8.0, leading=11, color=MUTED)
    y -= ov_h + 14

    # Route link card (dynamic height + clickable hyperlink)
    if route_url:
        url_lines = simpleSplit(route_url, "Helvetica", 7.0, CONTENT_W - 24)
        url_lines = url_lines[:3]
        if len(url_lines) == 3 and len(route_url) > sum(len(x) for x in url_lines):
            url_lines[-1] = _fit_text(url_lines[-1], "Helvetica", 7.0, CONTENT_W - 24)
        rc_h = 26 + len(url_lines) * 9.5 + 6
        c.setFillColor(colors.HexColor("#E2ECEA"))
        c.setStrokeColor(SEA)
        c.roundRect(LEFT, y - rc_h, CONTENT_W, rc_h, 5, stroke=1, fill=1)
        c.setFont("Helvetica-Bold", 8.2)
        c.setFillColor(SEA)
        c.drawString(54, y - 14, "FULL GOOGLE MAPS TOUR ROUTE (tap or copy link)")
        uy = y - 26
        c.setFont("Helvetica", 7.0)
        c.setFillColor(INK)
        for ul in url_lines:
            c.drawString(54, uy, ul)
            uy -= 9.5
        c.linkURL(route_url, (LEFT, y - rc_h, LEFT + CONTENT_W, y), relative=0)
        y -= rc_h + 16

    # Section title
    if y < BOTTOM_SAFE + 80:
        y = new_page(True)
    c.setFont("Helvetica-Bold", 11)
    c.setFillColor(SEA)
    c.drawString(LEFT, y, "Stops, Addresses & Requirements")
    c.setStrokeColor(OCHRE)
    c.setLineWidth(1.5)
    c.line(LEFT, y - 5, 240, y - 5)
    c.setLineWidth(0.5)
    y -= 20

    # Day by day stop cards (every line measured first so NOTHING overlaps)
    text_x = 110
    text_w = (W - 54) - text_x
    req_label = "Requirement: "
    req_x = text_x
    for idx, ln in enumerate(b["quote"]["lines"], start=1):
        op = ops_map.get(ln["operator_id"], {})
        addr = ln.get("address") or op.get("address") or "Confirmed by your guide"
        req = cat_reqs.get(ln["category"], "Confirm timing with your guide on WhatsApp.")
        acc = op.get("accessibility") or "Ask operator for special access needs."
        durl = ln.get("directions_url") or op.get("directions_url") or ""

        pill_w = 80
        title_x = text_x + pill_w + 8
        title_w = (W - 54) - title_x
        title_lines = simpleSplit(f"{ln['name']} ({ln['label']})", "Helvetica-Bold", 9.6, title_w)
        addr_lines = simpleSplit(f"Address: {addr}", "Helvetica", 7.8, text_w)
        req_lines = simpleSplit(req_label + req, "Helvetica", 7.8, text_w)
        acc_lines = simpleSplit(f"Accessibility: {acc}", "Helvetica", 7.4, text_w)
        dir_lines = simpleSplit(f"Directions: {durl}", "Helvetica", 6.8, text_w)[:2] if durl else []

        title_h = max(14, len(title_lines) * 11.5)
        body_h = (
            len(addr_lines) * 10.0 + 3
            + len(req_lines) * 10.2 + 3
            + len(acc_lines) * 9.6
            + (3 + len(dir_lines) * 8.8 if dir_lines else 0)
        )
        box_h = max(72, 12 + title_h + 4 + body_h + 10)

        if y - box_h < BOTTOM_SAFE:
            y = new_page(True)

        box_top = y
        box_bottom = y - box_h
        c.setFillColor(WHITE)
        c.setStrokeColor(LINE)
        c.roundRect(LEFT, box_bottom, CONTENT_W, box_h, 6, stroke=1, fill=1)

        thumb_size = 48
        thumb_y = box_top - 12 - thumb_size
        _draw_thumb(c, 52, thumb_y, thumb_size, ln.get("image") or op.get("image"), ln["category"], ln["name"])

        # Stop pill
        pill_y = box_top - 22
        c.setFillColor(CAT_COLOR.get(ln["category"], SEA))
        c.roundRect(text_x, pill_y, pill_w, 13, 3, stroke=0, fill=1)
        c.setFillColor(WHITE)
        c.setFont("Helvetica-Bold", 6.4)
        c.drawCentredString(text_x + pill_w / 2, pill_y + 4, f"STOP {idx} • {ln['category'][:8]}")

        # Title wrapped cleanly beside the pill
        cy = box_top - 19
        c.setFont("Helvetica-Bold", 9.6)
        c.setFillColor(INK)
        for tl in title_lines:
            c.drawString(title_x, cy, tl)
            cy -= 11.5
        cy = min(cy, pill_y - 6) - 2

        # Address
        c.setFont("Helvetica", 7.8)
        c.setFillColor(MUTED)
        for al in addr_lines:
            c.drawString(text_x, cy, al)
            cy -= 10.0
        cy -= 3

        # Requirement (first line prefixes bold "Requirement: " cleanly without colliding)
        for r_i, rl in enumerate(req_lines):
            if r_i == 0 and rl.startswith(req_label):
                c.setFont("Helvetica-Bold", 7.8)
                c.setFillColor(SEA)
                c.drawString(req_x, cy, req_label)
                lbl_w = c.stringWidth(req_label, "Helvetica-Bold", 7.8)
                c.setFont("Helvetica", 7.8)
                c.setFillColor(INK)
                c.drawString(req_x + lbl_w, cy, rl[len(req_label):])
            else:
                c.setFont("Helvetica", 7.8)
                c.setFillColor(INK)
                c.drawString(req_x, cy, rl)
            cy -= 10.2
        cy -= 3

        # Accessibility
        c.setFont("Helvetica", 7.4)
        c.setFillColor(MUTED)
        for acl in acc_lines:
            c.drawString(text_x, cy, acl)
            cy -= 9.6

        # Directions (clickable hyperlink)
        if dir_lines:
            cy -= 3
            dir_top = cy + 7
            c.setFont("Helvetica", 6.8)
            c.setFillColor(OCHRE)
            for dl in dir_lines:
                c.drawString(text_x, cy, dl)
                cy -= 8.8
            c.linkURL(durl, (text_x, cy + 5, text_x + text_w, dir_top), relative=0)

        y = box_bottom - 10

    # Contacts & packing checklist (dynamic height so crew list NEVER overlaps bullets)
    crew_rows = [
        f"• {cr['kind'].title()}: {cr['name'] or 'Assigning soon'}" + (f"  —  {cr['phone']}" if cr.get("phone") else "")
        for cr in crew[:8]
    ]
    checklist = [
        "• Carry ID/passport for accommodation check-in, comfortable shoes, sunscreen and a charged phone.",
        "• Bring small cash (R50-R200) for open-space stalls and artisan stops shared on the community route.",
    ]
    crew_wrapped = [simpleSplit(r_, "Helvetica", 8.0, CONTENT_W - 28) for r_ in crew_rows]
    check_wrapped = [simpleSplit(r_, "Helvetica", 7.8, CONTENT_W - 28) for r_ in checklist]
    box_crew_h = (
        28
        + sum(len(x) * 11.5 for x in crew_wrapped)
        + (8 if crew_wrapped else 0)
        + sum(len(x) * 11.0 for x in check_wrapped)
        + 12
    )

    if y - box_crew_h < BOTTOM_SAFE:
        y = new_page(True)

    c.setFillColor(PAPER2)
    c.setStrokeColor(LINE)
    c.roundRect(LEFT, y - box_crew_h, CONTENT_W, box_crew_h, 6, stroke=1, fill=1)
    c.setFont("Helvetica-Bold", 9.5)
    c.setFillColor(SEA)
    c.drawString(56, y - 16, "Your Crew & Key Checklist")
    cy = y - 30
    c.setFont("Helvetica", 8.0)
    c.setFillColor(INK)
    for lines_grp in crew_wrapped:
        for l_t in lines_grp:
            c.drawString(56, cy, l_t)
            cy -= 11.5
    if crew_wrapped:
        cy -= 8
    c.setFont("Helvetica", 7.8)
    c.setFillColor(MUTED)
    for lines_grp in check_wrapped:
        for l_t in lines_grp:
            c.drawString(56, cy, l_t)
            cy -= 11.0

    _footer(c, W, emergency, page)
    c.save()
    buf.seek(0)
    return buf


def build_payout_report_pdf(report, emergency, title="Operator Payout & Revenue Report", scope_label="All Operators"):
    """Generate a colorful branded PDF report with exact per-operator payouts, fees, and 6-month baseline metrics."""
    buf = io.BytesIO()
    W, H = A4
    c = canvas.Canvas(buf, pagesize=A4)
    page = 1

    def paint_bg():
        c.setFillColor(PAPER)
        c.rect(0, 0, W, H, stroke=0, fill=1)

    def new_page():
        nonlocal page
        _footer(c, W, emergency, page)
        c.showPage()
        page += 1
        paint_bg()
        c.setFillColor(SEA)
        c.rect(0, H - 46, W, 46, stroke=0, fill=1)
        c.setFillColor(OCHRE)
        c.rect(0, H - 50, W, 4, stroke=0, fill=1)
        c.setFillColor(WHITE)
        c.setFont("Helvetica-Bold", 11)
        c.drawString(42, H - 28, f"Bak2Roots — {title}")
        c.setFont("Helvetica", 9)
        c.drawRightString(W - 42, H - 28, scope_label)
        return H - 74

    paint_bg()
    _header(c, W, H, title, f"Community Tourism Impact & Payout Statement  •  {scope_label}", report.get("generated_at", "")[:10] or "REPORT", "VERIFIED")
    y = H - 140

    s = report.get("summary") or {}
    cards = [
        ("GROSS OPERATOR SALES", _rands(s.get("operator_gross_cents", 0)), SEA),
        ("PLATFORM FEE (9%)", _rands(s.get("operator_fees_cents", 0)), OCHRE),
        ("NET PAYOUTS (91%)", _rands(s.get("operator_net_cents", 0)), OK),
        ("PAID OUT SO FAR", _rands(s.get("operator_paid_cents", 0)), SEA_DARK),
    ]
    cw = (W - 84 - 24) / 4
    for idx, (lbl, val, col) in enumerate(cards):
        x = 42 + idx * (cw + 8)
        c.setFillColor(WHITE)
        c.setStrokeColor(LINE)
        c.roundRect(x, y - 48, cw, 52, 6, stroke=1, fill=1)
        c.setFillColor(col)
        c.rect(x, y - 1, cw, 5, stroke=0, fill=1)
        c.setFont("Helvetica-Bold", 6.5)
        c.setFillColor(MUTED)
        c.drawString(x + 8, y - 16, lbl)
        c.setFont("Helvetica-Bold", 11.5)
        c.setFillColor(col)
        c.drawString(x + 8, y - 35, val)
    y -= 72

    # Per-operator summary table
    c.setFont("Helvetica-Bold", 10.5)
    c.setFillColor(SEA)
    c.drawString(42, y, "Exact Breakdown by Operator & 6-Month Baseline")
    y -= 16

    cols = [(42, "OPERATOR"), (188, "BK"), (214, "GROSS"), (274, "FEE (9%)"), (332, "NET PAYOUT"), (402, "PAID"), (458, "6M BASE REV"), (522, "BASE BK")]
    c.setFillColor(SEA_DARK)
    c.rect(42, y - 4, W - 84, 18, stroke=0, fill=1)
    c.setFillColor(WHITE)
    c.setFont("Helvetica-Bold", 7)
    for x, lbl in cols:
        c.drawString(x + (3 if x == 42 else 0), y + 2, lbl)
    y -= 18

    for idx, row in enumerate(report.get("by_operator") or []):
        if y < 90:
            y = new_page()
            c.setFillColor(SEA_DARK)
            c.rect(42, y - 4, W - 84, 18, stroke=0, fill=1)
            c.setFillColor(WHITE)
            c.setFont("Helvetica-Bold", 7)
            for x, lbl in cols:
                c.drawString(x + (3 if x == 42 else 0), y + 2, lbl)
            y -= 18
        if idx % 2 == 0:
            c.setFillColor(WHITE)
            c.rect(42, y - 4, W - 84, 17, stroke=0, fill=1)
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 7.3)
        c.drawString(45, y + 2, (row.get("operator_name") or "")[:28])
        c.setFont("Helvetica", 7.2)
        c.drawString(188, y + 2, str(row.get("bookings_count", 0)))
        c.drawString(214, y + 2, _rands(row.get("gross_cents", 0)))
        c.drawString(274, y + 2, _rands(row.get("fee_cents", 0)))
        c.setFillColor(OK)
        c.setFont("Helvetica-Bold", 7.2)
        c.drawString(332, y + 2, _rands(row.get("net_cents", 0)))
        c.setFillColor(INK)
        c.setFont("Helvetica", 7.2)
        c.drawString(402, y + 2, _rands(row.get("paid_cents", 0)))
        c.drawString(458, y + 2, _rands(row.get("baseline_6m_revenue_cents", 0)))
        c.drawString(522, y + 2, str(row.get("baseline_6m_bookings") if row.get("baseline_6m_bookings") is not None else "—"))
        y -= 17

    y -= 18
    if y < 120:
        y = new_page()
    c.setFont("Helvetica-Bold", 10.5)
    c.setFillColor(SEA)
    c.drawString(42, y, "Transaction-Level Payout Ledger")
    y -= 16
    lcols = [(42, "BOOKING"), (108, "OPERATOR / PARTY"), (258, "GROSS"), (316, "FEE"), (370, "NET PAYOUT"), (432, "STATUS"), (492, "PAID AT")]
    c.setFillColor(SEA_DARK)
    c.rect(42, y - 4, W - 84, 18, stroke=0, fill=1)
    c.setFillColor(WHITE)
    c.setFont("Helvetica-Bold", 7)
    for x, lbl in lcols:
        c.drawString(x + (3 if x == 42 else 0), y + 2, lbl)
    y -= 18

    for idx, e in enumerate((report.get("ledger") or [])[:120]):
        if y < 70:
            y = new_page()
        if idx % 2 == 0:
            c.setFillColor(WHITE)
            c.rect(42, y - 4, W - 84, 16, stroke=0, fill=1)
        c.setFillColor(INK)
        c.setFont("Helvetica", 7)
        c.drawString(45, y + 2, (e.get("booking_ref") or "")[:12])
        c.drawString(108, y + 2, (e.get("label") or "")[:30])
        c.drawString(258, y + 2, _rands(e.get("gross_cents", e.get("amount_cents", 0))) if e.get("gross_cents") is not None else "—")
        c.drawString(316, y + 2, _rands(e.get("fee_cents", 0)) if e.get("fee_cents") is not None else "—")
        c.setFont("Helvetica-Bold", 7)
        c.drawString(370, y + 2, _rands(e.get("amount_cents", 0)))
        c.setFont("Helvetica", 7)
        st = e.get("status") or ""
        c.setFillColor(OK if st == "PAID" else (OCHRE if st == "FAILED" else MUTED))
        c.drawString(432, y + 2, st)
        c.setFillColor(INK)
        c.drawString(492, y + 2, (e.get("paid_at") or e.get("release_at") or "")[:16].replace("T", " "))
        y -= 16

    _footer(c, W, emergency, page)
    c.save()
    buf.seek(0)
    return buf
