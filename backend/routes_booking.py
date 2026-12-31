import asyncio
import hashlib
import hmac
import io
import json
import os
import random
import string
from datetime import timedelta, date

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File, Form
from fastapi.responses import StreamingResponse, Response
import httpx
import media
from pydantic import BaseModel, Field
from typing import List, Optional
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

import pricing
from core import db, new_id, iso, now, parse, dec, current_user, role, audit, notify, notify_admins, EMERGENCY, rate_limit
from routes_public import PlanIn, build_quote, plan_checks, P
from seed import DOCS

r = APIRouter(prefix="/api")
SIM_SECRET = os.environ["PAYSTACK_SIM_SECRET"]
PSK = os.environ.get("PAYSTACK_SECRET_KEY", "")
PS = "https://api.paystack.co"


def paystack_live():
    return PSK.startswith("sk_")


async def paystack(method, path, **kw):
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.request(method, PS + path, headers={"Authorization": f"Bearer {PSK}"}, **kw)
    d = r.json()
    if not d.get("status"):
        raise HTTPException(502, f"Paystack: {d.get('message', 'request failed')}")
    return d["data"]


def rands(c):
    return f"R{c / 100:,.2f}"


class Arrival(BaseModel):
    mode: str = Field(pattern="^(AIR|ROAD)$")
    date: str
    time: str = Field(pattern=r"^\d{2}:\d{2}$")
    place: str = Field(min_length=2, max_length=120)
    eta_accommodation: str = ""


class BookingIn(PlanIn):
    start_date: str
    arrival: Arrival
    guest_names: List[str]


async def booking_for(ref, u):
    b = await db.bookings.find_one({"ref": ref}, {"_id": 0})
    if not b or (u["role"] != "ADMIN" and b["tourist_id"] != u["id"]):
        raise HTTPException(404, "Booking not found")
    return b


@r.post("/bookings")
async def create_booking(b: BookingIn, u=Depends(role("TOURIST"))):
    start = date.fromisoformat(b.start_date)
    hh, mm = map(int, b.arrival.time.split(":"))
    from datetime import datetime, timezone
    pickup = datetime(start.year, start.month, start.day, hh, mm, tzinfo=timezone.utc)
    if pickup - now() < timedelta(seconds=72):
        raise HTTPException(400, "Pickup must be at least 72 hours from now so we can confirm your guide and security.")
    names = [n.strip() for n in b.guest_names if n.strip()]
    if len(names) != b.guests or any(len(n.split()) < 2 for n in names):
        raise HTTPException(400, "Enter the first name and surname of every guest.")
    issues = await plan_checks(b)
    if issues:
        raise HTTPException(409, issues[0])
    q = await build_quote(b.guests, b.days, [i.model_dump() for i in b.items], b.pairs)
    ref = "B2R-" + "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
    doc = {"id": new_id(), "ref": ref, "tourist_id": u["id"], "lead_name": f"{u['first_name']} {u['last_name']}", "community": u.get("community"),
           "guests": b.guests, "days": b.days, "start_date": start.isoformat(), "end_date": (start + timedelta(days=b.days - 1)).isoformat(),
           "items": [i.model_dump() for i in b.items], "arrival": b.arrival.model_dump(), "guest_names": names, "quote": q,
           "status": "PENDING_PAYMENT", "hold_until": iso(now() + timedelta(minutes=15)), "created_at": iso(),
           "transport": None, "timeline": [{"at": iso(), "text": "Booking created. Waiting for payment."}]}
    await db.bookings.insert_one(doc)
    return {"ref": ref}


@r.get("/bookings")
async def my_bookings(u=Depends(role("TOURIST"))):
    from routes_work import complete_due_bookings, release_due_payouts
    await complete_due_bookings()
    await release_due_payouts()
    return await db.bookings.find({"tourist_id": u["id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)


@r.get("/bookings/{ref}")
async def booking_detail(ref: str, u=Depends(role("TOURIST", "ADMIN"))):
    from routes_work import complete_due_bookings, release_due_payouts
    await complete_due_bookings()
    await release_due_payouts()
    b = await booking_for(ref, u)
    gigs = await db.gigs.find({"booking_ref": ref}, {"_id": 0}).to_list(20)
    crew = []
    for g in gigs:
        h = await db.users.find_one({"id": g.get("holder_id")}, {"_id": 0}) if g.get("holder_id") else None
        crew.append({"kind": g["kind"], "status": g["status"], "name": f"{h['first_name']} {h['last_name']}" if h else None,
                     "phone": dec(h.get("phone_enc")) if h else None, "id": h["id"] if h else None, "arrived": g.get("arrived_at")})
    reviewed = await db.reviews.find_one({"booking_ref": ref})
    sos_active = b["status"] in ("PAID", "COMPLETED")
    return {**b, "crew": crew, "reviewed": bool(reviewed), "emergency": EMERGENCY,
            "sos_active": sos_active}


# ---------- SIMULATED Paystack hosted checkout ----------
class PayIn(BaseModel):
    callback_url: str = ""


@r.post("/payments/initialize/{ref}")
async def pay_init(ref: str, body: PayIn = PayIn(), u=Depends(role("TOURIST"))):
    b = await booking_for(ref, u)
    if b["status"] != "PENDING_PAYMENT":
        raise HTTPException(400, "This booking is not waiting for payment.")
    if parse(b["hold_until"]) < now():
        issues = await plan_checks(PlanIn(guests=b["guests"], days=b["days"], start_date=b["start_date"], items=b["items"], pairs=b["quote"]["pairs"]), ref)
        if issues:
            raise HTTPException(409, issues[0])
    q = await build_quote(b["guests"], b["days"], b["items"], b["quote"]["pairs"])
    if q["total_cents"] != b["quote"]["total_cents"]:
        await db.bookings.update_one({"ref": ref}, {"$set": {"quote": q}})
        raise HTTPException(409, "A price changed since you built this trip. Please review the new total.")
    await db.bookings.update_one({"ref": ref}, {"$set": {"hold_until": iso(now() + timedelta(minutes=15))}})
    if not paystack_live():
        return {"authorization_url": f"/pay/{ref}", "reference": ref}
    if not body.callback_url.startswith("https://"):
        raise HTTPException(400, "Missing callback URL.")
    pref = f"{ref}-{new_id()[:6]}"
    d = await paystack("POST", "/transaction/initialize", json={"email": u["email"], "amount": b["quote"]["total_cents"], "currency": "ZAR",
                       "reference": pref, "callback_url": body.callback_url, "metadata": {"booking_ref": ref}})
    await db.bookings.update_one({"ref": ref}, {"$addToSet": {"pay_refs": pref}})
    return {"authorization_url": d["authorization_url"], "reference": pref}


@r.get("/payments/verify/{pref}")
async def pay_verify(pref: str, u=Depends(role("TOURIST"))):
    b = await db.bookings.find_one({"pay_refs": pref, "tourist_id": u["id"]}, {"_id": 0})
    if not b:
        raise HTTPException(404, "Payment not found")
    d = await paystack("GET", f"/transaction/verify/{pref}")
    if d["status"] == "success":
        await confirm_payment(b["ref"], pref, d["amount"], d["currency"])
    return {"ref": b["ref"], "status": d["status"]}


class ProcessPayIn(BaseModel):
    method: str = Field(default="CARD", pattern="^(CARD|APPLE_PAY|GOOGLE_PAY)$")
    last4: str = Field(default="", max_length=4)
    holder: str = Field(default="", max_length=80)


@r.post("/payments/sim/{ref}/pay")
async def sim_pay(ref: str, body: ProcessPayIn = ProcessPayIn(), u=Depends(role("TOURIST"))):
    b = await booking_for(ref, u)
    if paystack_live():
        raise HTTPException(400, "Please complete payment through Paystack checkout.")
    label = {"CARD": "Card (Stripe)", "APPLE_PAY": "Apple Pay (Stripe)", "GOOGLE_PAY": "Google Pay (Stripe)"}.get(body.method, "Card (Stripe)")
    last4 = "".join(ch for ch in body.last4 if ch.isdigit())[-4:] if body.method == "CARD" else ""
    await db.bookings.update_one({"ref": ref}, {"$set": {"payment_method": label, "payment_last4": last4}})
    payload = json.dumps({"event": "charge.success", "data": {"reference": ref, "amount": b["quote"]["total_cents"], "currency": "ZAR", "status": "success"}})
    sig = hmac.new(SIM_SECRET.encode(), payload.encode(), hashlib.sha512).hexdigest()
    return await handle_webhook(payload.encode(), "sim:" + sig)


@r.post("/webhooks/paystack")
async def paystack_webhook(request: Request):
    return await handle_webhook(await request.body(), request.headers.get("x-paystack-signature", ""))


async def handle_webhook(raw: bytes, sig: str):
    expected = hmac.new((PSK if paystack_live() and not sig.startswith("sim:") else SIM_SECRET).encode(), raw, hashlib.sha512).hexdigest()
    sig = sig.removeprefix("sim:")
    if not hmac.compare_digest(expected, sig):
        raise HTTPException(401, "Invalid signature")
    evt = json.loads(raw)
    if evt.get("event") != "charge.success":
        return {"ok": True}
    d = evt.get("data") or {}
    if not d.get("reference"):
        raise HTTPException(400, "Missing reference")
    b = await db.bookings.find_one({"$or": [{"ref": d["reference"]}, {"pay_refs": d["reference"]}]}, {"_id": 0})
    if not b:
        raise HTTPException(400, "Unknown reference")
    return await confirm_payment(b["ref"], d["reference"], d["amount"], d.get("currency"))


async def confirm_payment(ref, pref, amount, currency):
    b = await db.bookings.find_one({"ref": ref}, {"_id": 0})
    if not b:
        raise HTTPException(404, "Booking not found")
    if amount != b["quote"]["total_cents"] or currency != "ZAR":
        raise HTTPException(400, "Amount mismatch")
    paid = await db.bookings.find_one_and_update({"ref": b["ref"], "status": "PENDING_PAYMENT"},
                                                 {"$set": {"status": "PAID", "paid_at": iso(), "paid_ref": pref},
                                                  "$push": {"timeline": {"at": iso(), "text": "Payment confirmed."}}})
    if not paid:
        return {"ok": True, "duplicate": True}
    await on_paid(b)
    return {"ok": True}


async def _auto_release_after(delay_seconds=49):
    """Automatically conclude the trip and release due operator/crew payouts right after the 48s window closes."""
    await asyncio.sleep(delay_seconds)
    try:
        from routes_work import complete_due_bookings, release_due_payouts
        await complete_due_bookings()
        await release_due_payouts()
    except Exception:
        pass


async def on_paid(b):
    from routes_extra import image_for, directions_url_for, route_url_for, estimate_stop_times, build_tier2_route_message, _snapshot_url
    q, ref, t = b["quote"], b["ref"], now()
    crew_release = iso(t + timedelta(seconds=24))
    entries = []
    for l in q["lines"]:
        op = await db.operators.find_one({"id": l["operator_id"]}, {"_id": 0})
        if op:
            gross_c = int(l["amount_cents"])
            net_c = int(l["operator_payout_cents"])
            entries.append({
                "party": "OPERATOR",
                "party_id": op["user_id"],
                "operator_id": op["id"],
                "listing_name": l["name"],
                "category": l["category"],
                "label": l["operator_name"],
                "gross_cents": gross_c,
                "fee_cents": gross_c - net_c,
                "amount_cents": net_c,
                "release_at": iso(t + timedelta(seconds=48)),
            })
    for kind, shares in (("GUIDE", q["guide_shares"]), ("SECURITY", q["security_shares"])):
        for i, s in enumerate(shares):
            gid = new_id()
            await db.gigs.insert_one({"id": gid, "booking_ref": ref, "kind": kind, "slot": i + 1, "status": "OPEN", "holder_id": None,
                                      "share_cents": s, "start_date": b["start_date"], "end_date": b["end_date"], "guests": b["guests"],
                                      "community": b["community"], "area": b["community"] or "Port Shepstone", "created_at": iso()})
            entries.append({"party": kind, "party_id": None, "gig_id": gid, "label": f"{kind.title()} slot {i + 1}", "amount_cents": s, "release_at": crew_release})
    entries.append({"party": "BAK2ROOTS", "party_id": None, "label": "Bak2Roots commission", "amount_cents": q["commission_cents"], "release_at": None})
    for e in entries:
        await db.ledger.insert_one({"id": new_id(), "booking_ref": ref, "status": "RETAINED" if e["party"] == "BAK2ROOTS" else "SCHEDULED",
                                    "attempts": 0, "created_at": iso(), **e})
    # Trigger automatic payout release just after the 48s cancellation window closes
    asyncio.create_task(_auto_release_after(49))
    # Precompute privacy-safe route notice; it is sent automatically to whichever guide accepts the gig
    op_ids = [l["operator_id"] for l in q["lines"]]
    ops = {o["id"]: o async for o in db.operators.find({"id": {"$in": op_ids}}, {"_id": 0, "id": 1, "address": 1, "image": 1, "lat": 1, "lng": 1, "directions_url": 1})}
    stops = []
    for l in q["lines"]:
        o = ops.get(l["operator_id"], {})
        addr = l.get("address") or o.get("address") or ""
        lat = l.get("lat", o.get("lat"))
        lng = l.get("lng", o.get("lng"))
        stops.append({"name": l["name"], "category": l["category"], "address": addr, "lat": lat, "lng": lng,
                      "image": l.get("image") or o.get("image") or image_for(l["category"], l["name"]),
                      "directions_url": l.get("directions_url") or o.get("directions_url") or directions_url_for(addr, lat, lng)})
    timed = estimate_stop_times(stops, b["start_date"], b.get("arrival", {}).get("time", "10:00"), b.get("days", 1))
    route_url = route_url_for(timed)
    snap_url = _snapshot_url(ref)
    wa_notice = build_tier2_route_message(b, timed, route_url, snap_url)
    await db.bookings.update_one({"ref": ref}, {"$set": {"route_url": route_url, "snapshot_url": snap_url, "tier2_whatsapp_message": wa_notice}})
    tourist = await db.users.find_one({"id": b["tourist_id"]}, {"_id": 0})
    if tourist:
        atts = []
        try:
            import pdf_docs
            b_fresh = await db.bookings.find_one({"ref": ref}, {"_id": 0}) or b
            ops_map, _, crew, ctx_route_url, cat_reqs = await _booking_context(b_fresh)
            receipt_buf = pdf_docs.build_receipt_pdf(b_fresh, crew, EMERGENCY, ops_map)
            itin_buf = pdf_docs.build_itinerary_pdf(b_fresh, crew, EMERGENCY, ops_map, route_url or ctx_route_url, cat_reqs)
            atts = [
                (f"{ref}-Receipt.pdf", receipt_buf.getvalue(), "application/pdf"),
                (f"{ref}-Itinerary.pdf", itin_buf.getvalue(), "application/pdf"),
            ]
        except Exception:
            atts = []
        msg_body = (
            f"Hi {tourist.get('first_name', 'Traveller')},\n\n"
            f"Your Bak2Roots booking {ref} is confirmed!\n"
            f"Total paid: {rands(q['total_cents'])}\n"
            f"Trip dates: {b['start_date']} to {b['end_date']} ({b['guests']} guest{'s' if b['guests'] != 1 else ''})\n\n"
            f"Attached to this email are your Official Receipt PDF and Full Itinerary & Stop Guide PDF. "
            f"You can also download both anytime under My trips -> {ref}.\n\n"
            f"Cancellation window: 48 hours from payment.\n"
            f"Route snapshot: {snap_url}\n\n"
            f"Safe travels,\nThe Bak2Roots Team"
        )
        await notify(tourist, f"Booking {ref} confirmed", msg_body, f"/bookings/{ref}", attachments=atts)
    async for c in db.users.find({"role": {"$in": ["GUIDE", "SECURITY"]}, "status": "ACTIVE", "community": b["community"]}, {"_id": 0}):
        await notify(c, "New gig available", f"{b['guests']} guests, {b['start_date']} to {b['end_date']}. First to accept takes it.", "/crew/gigs")
    for l in q["lines"]:
        op = await db.operators.find_one({"id": l["operator_id"]}, {"_id": 0})
        if not op:
            continue
        ou = await db.users.find_one({"id": op["user_id"]}, {"_id": 0})
        if ou:
            await notify(ou, f"New booking {ref}", f"{l['label']} from {b['start_date']}. Lead booker {b['lead_name']}.", "/operator/bookings", channels=("inapp", "email"))


@r.get("/bookings/{ref}/cancel-preview")
async def cancel_preview(ref: str, u=Depends(role("TOURIST"))):
    b = await booking_for(ref, u)
    if b["status"] != "PAID":
        raise HTTPException(400, "Only paid bookings can be cancelled.")
    closes = parse(b["paid_at"]) + timedelta(seconds=48)
    gigs = await db.gigs.find({"booking_ref": ref}, {"_id": 0}).to_list(20)
    c = pricing.cancellation(b, gigs)
    return {"window_closes": iso(closes), "open": now() < closes, "refund_cents": c["refund_cents"], "total_cents": b["quote"]["total_cents"]}


@r.post("/bookings/{ref}/cancel")
async def cancel(ref: str, u=Depends(role("TOURIST"))):
    b = await booking_for(ref, u)
    if b["status"] != "PAID" or now() >= parse(b["paid_at"]) + timedelta(seconds=48):
        raise HTTPException(400, "The 48 hour cancellation window has closed.")
    gigs = await db.gigs.find({"booking_ref": ref}, {"_id": 0}).to_list(20)
    c = pricing.cancellation(b, gigs)
    async for e in db.ledger.find({"booking_ref": ref, "status": "SCHEDULED"}, {"_id": 0}):
        g = next((x for x in gigs if x["id"] == e.get("gig_id")), None)
        if e["party"] == "OPERATOR" or (g and g.get("holder_id")):
            await db.ledger.update_one({"id": e["id"]}, {"$set": {"amount_cents": round(e["amount_cents"] * 0.10), "note": "Cancelled: keeps 10 percent",
                                                                  "release_at": iso()}})
        else:
            await db.ledger.update_one({"id": e["id"]}, {"$set": {"status": "CANCELLED"}})
    label = "Refund to tourist (Paystack refund)"
    if paystack_live() and b.get("paid_ref", "").count("-") == 2:
        await paystack("POST", "/refund", json={"transaction": b["paid_ref"], "amount": c["refund_cents"]})
        label = "Refund to tourist (Paystack refund)"
    await db.ledger.insert_one({"id": new_id(), "booking_ref": ref, "party": "TOURIST_REFUND", "party_id": u["id"], "label": label,
                                "amount_cents": c["refund_cents"], "status": "REFUNDED", "created_at": iso(), "release_at": None})
    await db.gigs.update_many({"booking_ref": ref, "status": "OPEN"}, {"$set": {"status": "CLOSED"}})
    await db.gigs.update_many({"booking_ref": ref, "status": "ACCEPTED"}, {"$set": {"status": "CANCELLED"}})
    await db.bookings.update_one({"ref": ref}, {"$set": {"status": "CANCELLED", "cancelled_at": iso(), "refund_cents": c["refund_cents"]},
                                                "$push": {"timeline": {"at": iso(), "text": f"Cancelled. Refund {rands(c['refund_cents'])}."}}})
    await notify(u, f"Booking {ref} cancelled", f"Your refund of {rands(c['refund_cents'])} is on its way.", f"/bookings/{ref}")
    for g in gigs:
        if g.get("holder_id"):
            h = await db.users.find_one({"id": g["holder_id"]}, {"_id": 0})
            await notify(h, f"Gig for {ref} cancelled", "The tourist cancelled. You keep 10 percent of your share.", "/crew/earnings")
    return c


async def _booking_context(b):
    from routes_extra import image_for, directions_url_for, route_url_for, CAT_REQUIREMENTS
    op_ids = [l["operator_id"] for l in b["quote"]["lines"]]
    ops_map = {o["id"]: o async for o in db.operators.find({"id": {"$in": op_ids}}, {"_id": 0, "phone_enc": 0})}
    stops = []
    for l in b["quote"]["lines"]:
        o = ops_map.get(l["operator_id"], {})
        addr = l.get("address") or o.get("address") or ""
        lat = l.get("lat", o.get("lat"))
        lng = l.get("lng", o.get("lng"))
        stops.append({
            "name": l["name"], "category": l["category"], "label": l["label"], "address": addr,
            "lat": lat, "lng": lng,
            "image": l.get("image") or o.get("image") or image_for(l["category"], l["name"]),
            "directions_url": l.get("directions_url") or o.get("directions_url") or directions_url_for(addr, lat, lng),
            "requirement": CAT_REQUIREMENTS.get(l["category"], ""),
            "accessibility": o.get("accessibility") or "",
        })
    gigs = await db.gigs.find({"booking_ref": b["ref"]}, {"_id": 0}).to_list(20)
    crew = []
    for g in gigs:
        h = await db.users.find_one({"id": g.get("holder_id")}, {"_id": 0}) if g.get("holder_id") else None
        crew.append({"kind": g["kind"], "status": g["status"], "name": f"{h['first_name']} {h['last_name']}" if h else None,
                     "phone": dec(h.get("phone_enc")) if h else None, "id": h["id"] if h else None})
    return ops_map, stops, crew, route_url_for(stops), CAT_REQUIREMENTS


@r.get("/bookings/{ref}/route")
async def booking_route(ref: str, u=Depends(role("TOURIST", "GUIDE", "SECURITY", "ADMIN"))):
    from routes_extra import estimate_stop_times, build_tier2_route_message, _wa_group_url
    b = await db.bookings.find_one({"ref": ref}, {"_id": 0})
    if not b:
        raise HTTPException(404, "Booking not found")
    if u["role"] == "TOURIST" and b["tourist_id"] != u["id"]:
        raise HTTPException(404, "Booking not found")
    if u["role"] in ("GUIDE", "SECURITY") and not await db.gigs.find_one({"booking_ref": ref, "holder_id": u["id"]}):
        raise HTTPException(404, "Booking not found")
    _, stops, _, route_url, _ = await _booking_context(b)
    timed = estimate_stop_times(stops, b["start_date"], b.get("arrival", {}).get("time", "10:00"), b.get("days", 1))
    wa_text = build_tier2_route_message(b, timed, route_url)
    comm = await db.communities.find_one({"name": b.get("community")}, {"_id": 0})
    return {"ref": ref, "stops": timed, "route_url": route_url, "whatsapp_message": wa_text, "tier2_group_url": _wa_group_url(comm)}


@r.get("/bookings/{ref}/receipt.pdf")
async def receipt(ref: str, u=Depends(role("TOURIST", "ADMIN"))):
    import pdf_docs
    b = await booking_for(ref, u)
    ops_map, _, crew, _, _ = await _booking_context(b)
    buf = pdf_docs.build_receipt_pdf(b, crew, EMERGENCY, ops_map)
    return StreamingResponse(buf, media_type="application/pdf", headers={"Content-Disposition": f"attachment; filename={ref}-receipt.pdf"})


@r.get("/bookings/{ref}/itinerary.pdf")
async def itinerary_pdf(ref: str, u=Depends(role("TOURIST", "GUIDE", "SECURITY", "ADMIN"))):
    import pdf_docs
    b = await db.bookings.find_one({"ref": ref}, {"_id": 0})
    if not b:
        raise HTTPException(404, "Booking not found")
    if u["role"] == "TOURIST" and b["tourist_id"] != u["id"]:
        raise HTTPException(404, "Booking not found")
    if u["role"] in ("GUIDE", "SECURITY") and not await db.gigs.find_one({"booking_ref": ref, "holder_id": u["id"]}):
        raise HTTPException(404, "Booking not found")
    ops_map, _, crew, route_url, cat_reqs = await _booking_context(b)
    buf = pdf_docs.build_itinerary_pdf(b, crew, EMERGENCY, ops_map, route_url, cat_reqs)
    return StreamingResponse(buf, media_type="application/pdf", headers={"Content-Disposition": f"attachment; filename={ref}-itinerary.pdf"})


class ReviewIn(BaseModel):
    ratings: dict
    text: str = Field(max_length=1000)
    show_name: bool
    app_feedback: str = Field(default="", max_length=1000)


@r.post("/bookings/{ref}/review")
async def review(ref: str, body: ReviewIn, u=Depends(role("TOURIST"))):
    b = await booking_for(ref, u)
    if b["status"] != "COMPLETED":
        raise HTTPException(400, "You can review after your trip is completed.")
    if now() > parse(b["completed_at"]) + timedelta(days=30):
        raise HTTPException(400, "Reviews close 30 days after the trip.")
    if await db.reviews.find_one({"booking_ref": ref}):
        raise HTTPException(409, "You already reviewed this booking.")
    name = f"{u['first_name']} {u['last_name'][0]}." if body.show_name else "Verified traveller"
    targets = {l["operator_id"]: l["operator_name"] for l in b["quote"]["lines"]}
    for g in await db.gigs.find({"booking_ref": ref, "holder_id": {"$ne": None}}, {"_id": 0}).to_list(10):
        h = await db.users.find_one({"id": g["holder_id"]}, {"_id": 0})
        targets[h["id"]] = f"{h['first_name']} {h['last_name']} ({g['kind'].lower()})"
    targets["EXPERIENCE"] = "Whole experience"
    for tid, tname in targets.items():
        rating = int(body.ratings.get(tid, 0))
        if 1 <= rating <= 5:
            await db.reviews.insert_one({"id": new_id(), "booking_ref": ref, "target_id": tid, "target_name": tname, "rating": rating,
                                         "text": body.text if tid == "EXPERIENCE" else "", "reviewer_name": name, "reviewer_id": u["id"],
                                         "removed": False, "at": iso()})
    if body.app_feedback:
        await db.feedback.insert_one({"id": new_id(), "user_id": u["id"], "role": u["role"], "text": body.app_feedback, "at": iso()})
    return {"ok": True}


# ---------- SOS ----------
class SosIn(BaseModel):
    booking_ref: str
    lat: Optional[float] = None
    lng: Optional[float] = None
    note: str = Field(default="", max_length=300)


@r.post("/sos")
async def sos(body: SosIn, u=Depends(role("TOURIST"))):
    b = await booking_for(body.booking_ref, u)
    if b["status"] not in ("PAID", "COMPLETED"):
        raise HTTPException(400, "SOS requires a confirmed booking.")
    sid = new_id()
    await db.sos.insert_one({"id": sid, "kind": "SOS", "booking_ref": b["ref"], "tourist_id": u["id"], "tourist_name": b["lead_name"],
                             "tourist_phone": dec(u.get("phone_enc")), "lat": body.lat, "lng": body.lng, "note": body.note,
                             "channels": "inapp, email", "status": "SENT", "responder": None, "at": iso(), "incident_notes": []})
    loc = f"https://maps.google.com/?q={body.lat},{body.lng}" if body.lat is not None else "location not shared"
    for g in await db.gigs.find({"booking_ref": b["ref"], "holder_id": {"$ne": None}}, {"_id": 0}).to_list(10):
        h = await db.users.find_one({"id": g["holder_id"]}, {"_id": 0})
        if h:
            await notify(h, "SOS ALERT", f"{b['lead_name']} ({dec(u.get('phone_enc'))}) needs help. {loc}", f"/crew/sos/{sid}", channels=("inapp", "email"))
    await notify_admins("SOS alert received", f"{b['lead_name']} on {b['ref']}. {loc}", "/admin/sos")
    return {"id": sid, "at": iso()}


@r.post("/sos/distress")
async def sos_distress(body: SosIn, u=Depends(role("TOURIST"))):
    """Instant distress message sent via WhatsApp and Email to assigned guide and security, recorded for admin."""
    b = await booking_for(body.booking_ref, u)
    if b["status"] not in ("PAID", "COMPLETED"):
        raise HTTPException(400, "Distress messages can only be sent for a confirmed trip.")
    sid = new_id()
    msg_note = (body.note or "").strip() or "Tourist pressed the distress button and needs urgent check-in."
    loc = f"https://maps.google.com/?q={body.lat},{body.lng}" if body.lat is not None else "location not shared"
    sent_to = []
    for g in await db.gigs.find({"booking_ref": b["ref"], "holder_id": {"$ne": None}}, {"_id": 0}).to_list(10):
        h = await db.users.find_one({"id": g["holder_id"]}, {"_id": 0})
        if h:
            await notify(
                h,
                "DISTRESS MESSAGE",
                f"{b['lead_name']} ({dec(u.get('phone_enc'))}) sent a distress message for {b['ref']}: {msg_note} Location: {loc}",
                f"/crew/sos/{sid}",
                channels=("inapp", "email", "whatsapp"),
            )
            sent_to.append(f"{h['first_name']} {h['last_name']} ({g['kind'].lower()})")
    await db.sos.insert_one({
        "id": sid, "kind": "DISTRESS", "booking_ref": b["ref"], "tourist_id": u["id"], "tourist_name": b["lead_name"],
        "tourist_phone": dec(u.get("phone_enc")), "lat": body.lat, "lng": body.lng, "note": msg_note,
        "sent_to": sent_to, "channels": "whatsapp, email", "status": "SENT", "responder": None, "at": iso(), "incident_notes": [],
    })
    await notify_admins(
        "Distress message logged",
        f"{b['lead_name']} on {b['ref']}: {msg_note} Sent to: {', '.join(sent_to) or 'crew pending assignment'}.",
        "/admin/sos",
    )
    return {"id": sid, "at": iso(), "sent_to": sent_to}


@r.get("/sos/{sid}")
async def sos_get(sid: str, u=Depends(role("TOURIST", "GUIDE", "SECURITY", "ADMIN"))):
    s = await db.sos.find_one({"id": sid}, {"_id": 0})
    if not s:
        raise HTTPException(404, "Not found")
    if u["role"] == "TOURIST" and s["tourist_id"] != u["id"]:
        raise HTTPException(404, "Not found")
    if u["role"] in ("GUIDE", "SECURITY") and not await db.gigs.find_one({"booking_ref": s["booking_ref"], "holder_id": u["id"]}):
        raise HTTPException(404, "Not found")
    return s


@r.post("/sos/{sid}/respond")
async def sos_respond(sid: str, u=Depends(role("GUIDE", "SECURITY"))):
    s = await sos_get(sid, u)
    await db.sos.update_one({"id": sid}, {"$set": {"status": "RESPONDING", "responder": f"{u['first_name']} {u['last_name']}", "responded_at": iso()}})
    t = await db.users.find_one({"id": s["tourist_id"]}, {"_id": 0})
    if t:
        await notify(t, "Help is on the way", f"{u['first_name']} is responding to your alert.", f"/sos", channels=("inapp", "whatsapp"))
    return {"ok": True}


class NoteIn(BaseModel):
    text: str = Field(min_length=2, max_length=1000)


@r.post("/sos/{sid}/note")
async def sos_note(sid: str, body: NoteIn, u=Depends(role("SECURITY", "GUIDE", "ADMIN"))):
    await sos_get(sid, u)
    await db.sos.update_one({"id": sid}, {"$push": {"incident_notes": {"by": u["first_name"], "text": body.text, "at": iso()}}, "$set": {"status": "RESOLVED"}})
    return {"ok": True}


# ---------- notifications, profile, POPIA ----------
@r.get("/notifications")
async def notifications(u=Depends(current_user)):
    items = await db.notifications.find({"user_id": u["id"]}, {"_id": 0}).sort("at", -1).to_list(100)
    await db.notifications.update_many({"user_id": u["id"]}, {"$set": {"read": True}})
    return items


class ProfileIn(BaseModel):
    email: Optional[str] = Field(default=None, max_length=120)
    phone: Optional[str] = Field(default=None, pattern=r"^\+?[0-9 ]{9,16}$")
    bio: Optional[str] = Field(default=None, max_length=600)
    languages: Optional[List[str]] = None
    preferences: Optional[List[str]] = None


@r.patch("/me")
async def update_me(body: ProfileIn, u=Depends(role(*["TOURIST", "GUIDE", "SECURITY", "OPERATOR", "ADMIN"], allow_pending=True))):
    from core import enc
    upd = {}
    if body.email is not None:
        clean = body.email.strip().lower()
        if "@" not in clean or "." not in clean.split("@")[-1]:
            raise HTTPException(400, "Enter a valid email address.")
        if clean != u["email"]:
            if await db.users.find_one({"email": clean, "id": {"$ne": u["id"]}}):
                raise HTTPException(409, "That email address is already in use.")
            upd["email"] = clean
    if body.phone:
        upd["phone_enc"] = enc(body.phone)
    if body.bio is not None:
        upd["bio"] = body.bio
    if body.languages is not None:
        upd["languages"] = body.languages[:6]
    if body.preferences is not None:
        upd["preferences"] = [p.strip() for p in body.preferences if p.strip()][:12]
    if upd:
        await db.users.update_one({"id": u["id"]}, {"$set": upd})
        if "email" in upd:
            await audit(u, "EMAIL_UPDATED", u["id"], upd["email"])
    return {"ok": True}


@r.get("/my-booked-operators")
async def my_booked_operators(u=Depends(role("TOURIST"))):
    seen = {}
    async for b in db.bookings.find({"tourist_id": u["id"], "status": {"$in": ["PAID", "COMPLETED"]}}, {"_id": 0, "ref": 1, "quote.lines": 1}):
        for l in b.get("quote", {}).get("lines", []):
            oid = l.get("operator_id")
            if oid and oid not in seen:
                seen[oid] = {"operator_id": oid, "name": l.get("operator_name") or l.get("name"), "category": l.get("category", ""), "booking_ref": b["ref"]}
    return list(seen.values())


class OpFeedbackIn(BaseModel):
    operator_id: str
    booking_ref: str = ""
    rating: int = Field(default=5, ge=1, le=5)
    text: str = Field(min_length=3, max_length=1000)


@r.post("/operator-feedback")
async def operator_feedback(body: OpFeedbackIn, u=Depends(role("TOURIST"))):
    booked = await my_booked_operators(u)
    match = next((x for x in booked if x["operator_id"] == body.operator_id), None)
    if not match:
        raise HTTPException(400, "Choose an operator from one of your booked trips.")
    doc = {
        "id": new_id(), "user_id": u["id"], "tourist_name": f"{u['first_name']} {u['last_name']}",
        "operator_id": body.operator_id, "operator_name": match["name"],
        "booking_ref": body.booking_ref or match["booking_ref"], "rating": body.rating,
        "text": body.text.strip(), "at": iso(),
    }
    await db.operator_feedback.insert_one(doc)
    return {"ok": True}


@r.get("/me/export")
async def export_me(u=Depends(current_user)):
    from core import public_user
    data = {"profile": public_user(u), "consents": await db.consents.find({"user_id": u["id"]}, {"_id": 0}).to_list(50),
            "bookings": await db.bookings.find({"tourist_id": u["id"]}, {"_id": 0, "quote": 0}).to_list(100),
            "documents": await db.documents.find({"user_id": u["id"]}, {"_id": 0, "file": 0}).to_list(50),
            "notifications": await db.notifications.find({"user_id": u["id"]}, {"_id": 0}).to_list(200)}
    await audit(u, "POPIA_DATA_EXPORT", u["id"])
    return data


class DataReqIn(BaseModel):
    kind: str = Field(pattern="^(ACCESS|CORRECTION|ANONYMISATION)$")
    detail: str = Field(default="", max_length=600)


@r.post("/me/data-requests")
async def data_request(body: DataReqIn, u=Depends(current_user)):
    await db.data_requests.insert_one({"id": new_id(), "user_id": u["id"], "user_name": f"{u['first_name']} {u['last_name']}",
                                       "kind": body.kind, "detail": body.detail, "status": "OPEN", "at": iso()})
    await notify_admins("POPIA request", f"{body.kind.title()} request from {u['first_name']} {u['last_name']}", "/admin/popia")
    return {"ok": True}


@r.get("/me/data-requests")
async def my_data_requests(u=Depends(current_user)):
    return await db.data_requests.find({"user_id": u["id"]}, {"_id": 0}).sort("at", -1).to_list(50)


class FeedbackIn(BaseModel):
    text: str = Field(min_length=3, max_length=1000)


@r.post("/feedback")
async def feedback(body: FeedbackIn, u=Depends(current_user)):
    await db.feedback.insert_one({"id": new_id(), "user_id": u["id"], "role": u["role"], "text": body.text, "at": iso()})
    return {"ok": True}


@r.get("/me/reviews")
async def my_reviews(u=Depends(current_user)):
    target = u.get("operator_id") or u["id"]
    return {"reviews": await db.reviews.find({"target_id": target, "removed": False}, {"_id": 0, "reviewer_id": 0}).to_list(100),
            "warnings": await db.warnings.find({"user_id": u["id"]}, {"_id": 0}).to_list(50)}


# ---------- documents (private bucket) ----------
ALLOWED = {"application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png"}


@r.get("/documents")
async def my_documents(u=Depends(role("GUIDE", "SECURITY", "OPERATOR", allow_pending=True))):
    raw = await db.documents.find({"user_id": u["id"]}, {"_id": 0}).sort("uploaded_at", -1).to_list(50)
    docs = [{**{k: v for k, v in d.items() if k != "file"}, "has_file": bool(d.get("file"))} for d in raw]
    have = {d["doc_type"] for d in docs if d.get("status") != "SUPERSEDED"}
    return {"documents": docs, "required": DOCS[u["role"]], "missing": [t for t in DOCS[u["role"]] if t not in have]}


@r.post("/documents")
async def upload_document(doc_type: str = Form(...), expires_at: str = Form(""), file: UploadFile = File(...),
                          u=Depends(role("GUIDE", "SECURITY", "OPERATOR", allow_pending=True))):
    if doc_type not in DOCS[u["role"]]:
        raise HTTPException(400, "Unknown document type.")
    if file.content_type not in ALLOWED:
        raise HTTPException(400, "Upload a PDF, JPG or PNG.")
    data = await file.read(10 * 1024 * 1024 + 1)
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(400, "Files must be under 10 MB.")
    name = await media.put_object(f"private/docs/{u['id']}/{new_id()}{ALLOWED[file.content_type]}", data, file.content_type)
    await db.documents.update_many({"user_id": u["id"], "doc_type": doc_type, "status": {"$ne": "SUPERSEDED"}}, {"$set": {"status": "SUPERSEDED"}})
    await db.documents.insert_one({"id": new_id(), "user_id": u["id"], "doc_type": doc_type, "file": name, "filename": file.filename[:80],
                                   "status": "PENDING", "expires_at": expires_at or None, "uploaded_at": iso()})
    await notify_admins("Document to verify", f"{u['first_name']} {u['last_name']} uploaded {doc_type.replace('_', ' ').lower()}", "/admin/verification")
    return {"ok": True}


@r.get("/documents/{did}/file")
async def document_file(did: str, u=Depends(current_user)):
    d = await db.documents.find_one({"id": did}, {"_id": 0})
    if not d or (u["role"] != "ADMIN" and d["user_id"] != u["id"]) or not d["file"]:
        raise HTTPException(404, "Not found")
    if u["role"] == "ADMIN":
        await audit(u, "DOCUMENT_VIEWED", did, d["doc_type"])
    data, _ = await media.get_object(d["file"])
    ext = d["file"].rsplit(".", 1)[-1]
    ctype = {"pdf": "application/pdf", "jpg": "image/jpeg", "png": "image/png"}[ext]
    return Response(content=data, media_type=ctype, headers={"Content-Disposition": f'inline; filename="{d["id"]}.{ext}"', "Cache-Control": "no-store"})


# ---------- voice (Emergent Universal Key: whisper-1 and tts-1) ----------
@r.post("/voice/transcribe")
async def voice_transcribe(file: UploadFile = File(...), u=Depends(current_user)):
    rate_limit(f"stt:{u['id']}", 10)
    data = await file.read(10 * 1024 * 1024 + 1)
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(400, "Recording too long.")
    try:
        return {"text": await media.transcribe(data, "note.webm")}
    except media.MediaError as e:
        raise HTTPException(503, str(e))
    except Exception:
        raise HTTPException(502, "Could not understand the recording. Please try again or type it.")


class SpeakIn(BaseModel):
    text: str = Field(min_length=2, max_length=1500)


@r.post("/voice/speak")
async def voice_speak(body: SpeakIn, request: Request):
    from core import ip_hash
    rate_limit(f"tts:{ip_hash(request)}", 6)
    key = hashlib.sha256(body.text.encode()).hexdigest()
    cached = await db.files.find_one({"tts_hash": key}, {"_id": 0})
    if cached:
        data, _ = await media.get_object(cached["storage_path"])
    else:
        try:
            data = await media.speak(body.text)
        except media.MediaError as e:
            raise HTTPException(503, str(e))
        except Exception:
            raise HTTPException(502, "Audio is not available right now.")
        path = await media.put_object(f"public/tts/{key}.mp3", data, "audio/mpeg")
        await db.files.insert_one({"id": new_id(), "storage_path": path, "content_type": "audio/mpeg", "public": True, "is_deleted": False, "tts_hash": key, "created_at": iso()})
    return Response(content=data, media_type="audio/mpeg")
