import asyncio
import csv
import io
import os
from datetime import timedelta, date

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File, Form, Header
from fastapi.responses import StreamingResponse, FileResponse, Response
import media
from pydantic import BaseModel, Field, EmailStr
from typing import Optional

from core import (db, new_id, iso, now, parse, dec, enc, hash_pw, check_pw_policy, role, audit, notify, notify_admins,
                  public_user, EMERGENCY)

r = APIRouter(prefix="/api")
P = {"_id": 0}
CREW = role("GUIDE", "SECURITY")
OPER = role("OPERATOR")
ADMIN = role("ADMIN")


# ---------- crew ----------
async def eligibility(u, g):
    if u["status"] != "ACTIVE":
        return "Your account is not active."
    if g["kind"] != u["role"]:
        return f"This slot is for {g['kind'].lower()}."
    if await db.gigs.find_one({"holder_id": u["id"], "status": "ACCEPTED"}):
        return "You already hold an active gig. You can accept another after it completes."
    async for d in db.documents.find({"user_id": u["id"], "status": {"$in": ["APPROVED", "PENDING"]}, "expires_at": {"$ne": None}}, {"_id": 0}):
        if d["expires_at"][:10] < g["end_date"]:
            return f"Your {d['doc_type'].replace('_', ' ').lower()} expires before this tour ends."
    return None


@r.get("/crew/gigs")
async def gig_board(u=Depends(role("GUIDE", "SECURITY", allow_pending=True))):
    out = []
    for g in await db.gigs.find({"status": "OPEN", "kind": u["role"], "community": u.get("community")}, {"_id": 0}).sort("start_date", 1).to_list(100):
        out.append({**g, "ineligible_reason": await eligibility(u, g)})
    return out


@r.post("/crew/gigs/{gid}/accept")
async def accept_gig(gid: str, u=Depends(CREW)):
    g = await db.gigs.find_one({"id": gid}, {"_id": 0})
    if not g:
        raise HTTPException(404, "Gig not found")
    reason = await eligibility(u, g)
    if reason:
        raise HTTPException(400, reason)
    won = await db.gigs.find_one_and_update({"id": gid, "status": "OPEN", "holder_id": None},
                                            {"$set": {"status": "ACCEPTED", "holder_id": u["id"], "accepted_at": iso()}})
    if not won:
        raise HTTPException(409, "This gig was just taken.")
    if await db.gigs.count_documents({"holder_id": u["id"], "status": "ACCEPTED"}) > 1:
        await db.gigs.update_one({"id": gid, "holder_id": u["id"]}, {"$set": {"status": "OPEN", "holder_id": None}})
        raise HTTPException(409, "You already hold an active gig.")
    await db.ledger.update_one({"gig_id": gid}, {"$set": {"party_id": u["id"]}})
    b = await db.bookings.find_one({"ref": g["booking_ref"]}, {"_id": 0})
    await db.bookings.update_one({"ref": b["ref"]}, {"$push": {"timeline": {"at": iso(), "text": f"Your {g['kind'].lower()} {u['first_name']} is confirmed."}}})
    t = await db.users.find_one({"id": b["tourist_id"]}, {"_id": 0})
    if t:
        await notify(t, f"{g['kind'].title()} confirmed", f"{u['first_name']} {u['last_name']} will be with you. WhatsApp {dec(u.get('phone_enc'))}.", f"/bookings/{b['ref']}")
    # When a guide accepts, send them the detailed privacy-safe route notice & group link to share on the Tier 2 WhatsApp group
    if g["kind"] == "GUIDE":
        from routes_extra import image_for, directions_url_for, route_url_for, estimate_stop_times, build_tier2_route_message, _wa_group_url, _snapshot_url
        op_ids = [l["operator_id"] for l in b["quote"]["lines"]]
        ops = {o["id"]: o async for o in db.operators.find({"id": {"$in": op_ids}}, {"_id": 0, "id": 1, "address": 1, "image": 1, "lat": 1, "lng": 1, "directions_url": 1})}
        stops = []
        for l in b["quote"]["lines"]:
            o = ops.get(l["operator_id"], {})
            addr = l.get("address") or o.get("address") or ""
            lat = l.get("lat", o.get("lat"))
            lng = l.get("lng", o.get("lng"))
            stops.append({
                "name": l["name"], "label": l["label"], "category": l["category"], "address": addr,
                "lat": lat, "lng": lng,
                "image": l.get("image") or o.get("image") or image_for(l["category"], l["name"]),
                "directions_url": l.get("directions_url") or o.get("directions_url") or directions_url_for(addr, lat, lng),
            })
        timed = estimate_stop_times(stops, b["start_date"], b.get("arrival", {}).get("time", "10:00"), b.get("days", 1))
        route_url = route_url_for(timed)
        snap_url = _snapshot_url(b["ref"])
        wa_msg = build_tier2_route_message(b, timed, route_url, snap_url)
        await db.bookings.update_one({"ref": b["ref"]}, {"$set": {"route_url": route_url, "snapshot_url": snap_url, "tier2_whatsapp_message": wa_msg}})
        comm = await db.communities.find_one({"name": b.get("community")}, {"_id": 0})
        group_url = _wa_group_url(comm)
        guide_notice = f"{wa_msg}\n\n*INFORMAL OPERATORS GROUP*\n{group_url}"
        await notify(u, f"Route link to share ({b['ref']})", guide_notice, "/crew?t=gig", channels=("inapp", "email", "whatsapp"))
    return {"ok": True}


@r.get("/crew/my-gig")
async def my_gig(u=Depends(role("GUIDE", "SECURITY", allow_pending=True))):
    g = await db.gigs.find_one({"holder_id": u["id"], "status": "ACCEPTED"}, {"_id": 0})
    if not g:
        return None
    b = await db.bookings.find_one({"ref": g["booking_ref"]}, {"_id": 0})
    t = await db.users.find_one({"id": b["tourist_id"]}, {"_id": 0})
    partners = []
    for o in await db.gigs.find({"booking_ref": b["ref"], "holder_id": {"$nin": [None, u["id"]]}}, {"_id": 0}).to_list(10):
        h = await db.users.find_one({"id": o["holder_id"]}, {"_id": 0})
        partners.append({"kind": o["kind"], "name": f"{h['first_name']} {h['last_name']}", "phone": dec(h.get("phone_enc"))})
    sos = await db.sos.find({"booking_ref": b["ref"]}, {"_id": 0}).sort("at", -1).to_list(10)
    from routes_extra import image_for, directions_url_for, route_url_for, estimate_stop_times, build_tier2_route_message, _wa_group_url, _snapshot_url, CAT_REQUIREMENTS
    op_ids = [l["operator_id"] for l in b["quote"]["lines"]]
    ops = {o["id"]: o async for o in db.operators.find({"id": {"$in": op_ids}}, {"_id": 0, "id": 1, "address": 1, "image": 1, "lat": 1, "lng": 1, "directions_url": 1})}
    stops = []
    for l in b["quote"]["lines"]:
        o = ops.get(l["operator_id"], {})
        addr = l.get("address") or o.get("address") or ""
        lat = l.get("lat", o.get("lat"))
        lng = l.get("lng", o.get("lng"))
        stops.append({
            "name": l["name"], "label": l["label"], "category": l["category"], "address": addr,
            "lat": lat, "lng": lng,
            "image": l.get("image") or o.get("image") or image_for(l["category"], l["name"]),
            "directions_url": l.get("directions_url") or o.get("directions_url") or directions_url_for(addr, lat, lng),
            "requirement": CAT_REQUIREMENTS.get(l["category"], ""),
        })
    timed = estimate_stop_times(stops, b["start_date"], b.get("arrival", {}).get("time", "10:00"), b.get("days", 1))
    route_url = route_url_for(timed)
    snap_url = _snapshot_url(b["ref"])
    wa_msg = build_tier2_route_message(b, timed, route_url, snap_url)
    comm = await db.communities.find_one({"name": b.get("community")}, {"_id": 0})
    return {"gig": g, "booking": {"ref": b["ref"], "start_date": b["start_date"], "end_date": b["end_date"], "guests": b["guests"],
            "arrival": b["arrival"], "lines": timed, "route_url": route_url, "snapshot_url": snap_url,
            "tier2_whatsapp_message": wa_msg, "tier2_group_url": _wa_group_url(comm),
            "guest_names": b["guest_names"] if u["role"] == "GUIDE" else [b["lead_name"]], "transport": b.get("transport")},
            "tourist": {"name": b["lead_name"], "phone": dec(t.get("phone_enc"))}, "partners": partners, "sos": sos}


@r.post("/crew/gigs/{gid}/arrived")
async def arrived(gid: str, u=Depends(CREW)):
    g = await db.gigs.find_one_and_update({"id": gid, "holder_id": u["id"]}, {"$set": {"arrived_at": iso()}})
    if not g:
        raise HTTPException(404, "Not found")
    await db.bookings.update_one({"ref": g["booking_ref"]}, {"$push": {"timeline": {"at": iso(), "text": f"{u['first_name']} has arrived."}}})
    return {"ok": True}


class DropIn(BaseModel):
    reason: str = Field(min_length=5, max_length=500)
    replacement_id: str


@r.get("/crew/replacements")
async def replacements(u=Depends(CREW)):
    busy = await db.gigs.distinct("holder_id", {"status": "ACCEPTED"})
    return [{"id": x["id"], "name": f"{x['first_name']} {x['last_name']}"} async for x in
            db.users.find({"role": u["role"], "status": "ACTIVE", "id": {"$nin": busy + [u["id"]]}}, {"_id": 0})]


@r.post("/crew/gigs/{gid}/drop")
async def drop(gid: str, body: DropIn, u=Depends(CREW)):
    from datetime import datetime, timezone
    g = await db.gigs.find_one({"id": gid, "holder_id": u["id"], "status": "ACCEPTED"}, {"_id": 0})
    if not g:
        raise HTTPException(404, "Not found")
    sd = date.fromisoformat(g["start_date"])
    if datetime(sd.year, sd.month, sd.day, 23, 59, tzinfo=timezone.utc) - now() < timedelta(seconds=24):
        raise HTTPException(400, "Drops need at least 24 hours notice before arrival.")
    rep = await db.users.find_one({"id": body.replacement_id, "role": u["role"], "status": "ACTIVE"}, {"_id": 0})
    if not rep or await eligibility(rep, g):
        raise HTTPException(400, "That replacement is not eligible for this gig.")
    did = new_id()
    await db.drops.insert_one({"id": did, "gig_id": gid, "from_id": u["id"], "to_id": rep["id"], "reason": body.reason, "status": "PENDING",
                               "expires_at": iso(now() + timedelta(seconds=6)), "at": iso()})
    await notify(rep, "Replacement request", f"{u['first_name']} asks you to take a gig from {g['start_date']}. Confirm within 6 hours.", "/crew")
    return {"ok": True}


@r.get("/crew/drops")
async def my_drop_requests(u=Depends(CREW)):
    return await db.drops.find({"to_id": u["id"], "status": "PENDING", "expires_at": {"$gt": iso()}}, {"_id": 0, "reason": 0}).to_list(10)


@r.post("/crew/drops/{did}/confirm")
async def confirm_drop(did: str, u=Depends(CREW)):
    d = await db.drops.find_one({"id": did, "to_id": u["id"], "status": "PENDING", "expires_at": {"$gt": iso()}}, {"_id": 0})
    if not d:
        raise HTTPException(404, "This request has expired.")
    g = await db.gigs.find_one({"id": d["gig_id"]}, {"_id": 0})
    if await eligibility(u, g):
        raise HTTPException(400, await eligibility(u, g))
    moved = await db.gigs.find_one_and_update({"id": g["id"], "holder_id": d["from_id"]}, {"$set": {"holder_id": u["id"]}})
    if not moved:
        raise HTTPException(409, "This gig changed. Request closed.")
    await db.ledger.update_one({"gig_id": g["id"]}, {"$set": {"party_id": u["id"]}})
    await db.drops.update_one({"id": did}, {"$set": {"status": "CONFIRMED"}})
    orig = await db.users.find_one({"id": d["from_id"]}, {"_id": 0})
    await notify(orig, "Drop confirmed", f"{u['first_name']} has taken over your gig.", "/crew")
    return {"ok": True}


@r.get("/earnings")
async def earnings(u=Depends(role("GUIDE", "SECURITY", "OPERATOR"))):
    await release_due_payouts()
    q = {"party_id": u["id"]}
    if u.get("operator_id"):
        q = {"$or": [{"party_id": u["id"]}, {"operator_id": u["operator_id"]}]}
    rows = await db.ledger.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [{
        "booking_ref": e["booking_ref"],
        "label": e.get("listing_name") or e.get("label", ""),
        "gross_cents": e.get("gross_cents"),
        "fee_cents": e.get("fee_cents"),
        "amount_cents": e["amount_cents"],
        "status": e["status"],
        "release_at": e.get("release_at"),
        "paid_at": e.get("paid_at"),
        "note": e.get("note", ""),
    } for e in rows]


@r.get("/operator/earnings/report.csv")
async def operator_earnings_csv(u=Depends(role("OPERATOR"))):
    report = await _build_finance_report(operator_id=u.get("operator_id"))
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Booking Ref", "Operator / Item", "Category", "Gross (ZAR)", "Platform Fee 9% (ZAR)", "Net Payout (ZAR)", "Status", "Release At", "Paid At", "Note"])
    for e in report["ledger"]:
        w.writerow([
            e.get("booking_ref", ""),
            e.get("listing_name") or e.get("label", ""),
            e.get("category", ""),
            f"{(e.get('gross_cents') or 0) / 100:.2f}",
            f"{(e.get('fee_cents') or 0) / 100:.2f}",
            f"{(e.get('amount_cents') or 0) / 100:.2f}",
            e.get("status", ""),
            e.get("release_at", "") or "",
            e.get("paid_at", "") or "",
            e.get("note", ""),
        ])
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=my-operator-payouts.csv"})


@r.get("/operator/earnings/report.pdf")
async def operator_earnings_pdf(u=Depends(role("OPERATOR"))):
    from pdf_docs import build_payout_report_pdf
    op = await my_operator(u)
    name = op["name"] if op else f"{u['first_name']} {u['last_name']}"
    report = await _build_finance_report(operator_id=u.get("operator_id"))
    pdf = build_payout_report_pdf(report, EMERGENCY, title="Operator Payout Statement", scope_label=name)
    return StreamingResponse(pdf, media_type="application/pdf",
                             headers={"Content-Disposition": "attachment; filename=Bak2Roots-Operator-Payout-Statement.pdf"})


# ---------- operator ----------
async def my_operator(u):
    return await db.operators.find_one({"id": u.get("operator_id")}, {"_id": 0})


@r.get("/operator/home")
async def operator_home(u=Depends(role("OPERATOR", allow_pending=True))):
    op = await my_operator(u)
    lst = await db.listings.find({"operator_id": op["id"]}, {"_id": 0}).to_list(20)
    ids = [l["id"] for l in lst]
    await complete_due_bookings()
    await release_due_payouts()
    bookings = await db.bookings.find(
        {"$or": [{"items.listing_id": {"$in": ids}}, {"quote.lines.operator_id": op["id"]}],
         "status": {"$in": ["PAID", "COMPLETED", "CANCELLED"]}},
        {"_id": 0},
    ).sort("start_date", -1).to_list(200)
    out = []
    for b in bookings:
        mine = [l for l in b["quote"]["lines"] if l["operator_id"] == op["id"]]
        names = b["guest_names"] if op["category"] == "ACCOMMODATION" else [b["lead_name"]]
        out.append({"ref": b["ref"], "status": b["status"], "start_date": b["start_date"], "end_date": b["end_date"], "guests": b["guests"],
                    "lines": mine, "guest_names": names, "arrival": b["arrival"], "transport": b.get("transport"), "acknowledged": op["id"] in b.get("acks", [])})
    rev = await db.revenue.find_one({"operator_id": op["id"]}, {"_id": 0})
    return {
        "operator": {k: v for k, v in op.items() if k != "phone_enc"},
        "listings": lst,
        "bookings": out,
        "baseline": rev["months"] if rev else [],
        "baseline_records": rev.get("monthly_records", []) if rev else [],
        "baseline_totals": {
            "revenue_cents": rev.get("total_revenue_cents", sum(rev.get("months", []))) if rev else 0,
            "bookings": rev.get("total_bookings") if rev else None,
            "foot_traffic": rev.get("total_foot_traffic") if rev else None,
        },
        "price_requests": await db.price_requests.find({"operator_id": op["id"]}, {"_id": 0}).to_list(20),
    }


@r.post("/operator/bookings/{ref}/ack")
async def ack(ref: str, u=Depends(OPER)):
    await db.bookings.update_one({"ref": ref}, {"$addToSet": {"acks": u["operator_id"]}})
    return {"ok": True}


@r.get("/operator/fleet")
async def fleet(u=Depends(OPER)):
    drivers = [{**{k: v for k, v in d.items() if k != "phone_enc"}, "phone": dec(d.get("phone_enc"))} for d in await db.drivers.find({"operator_id": u["operator_id"]}, {"_id": 0}).to_list(50)]
    return {"drivers": drivers, "vehicles": await db.vehicles.find({"operator_id": u["operator_id"]}, {"_id": 0}).to_list(50)}


class VehicleIn(BaseModel):
    label: str = Field(min_length=2, max_length=60)
    registration: str = Field(min_length=4, max_length=20)
    seats: int = Field(ge=1, le=60)
    disc_expires: str


class DriverIn(BaseModel):
    name: str = Field(min_length=3, max_length=80)
    phone: str = Field(pattern=r"^\+?[0-9 ]{9,16}$")
    licence_expires: str
    pdp_expires: str


@r.post("/operator/vehicles")
async def add_vehicle(body: VehicleIn, u=Depends(OPER)):
    await db.vehicles.insert_one({"id": new_id(), "operator_id": u["operator_id"], **body.model_dump(), "status": "PENDING"})
    await notify_admins("Vehicle to verify", body.registration, "/admin/verification")
    return {"ok": True}


@r.post("/operator/drivers")
async def add_driver(body: DriverIn, u=Depends(OPER)):
    d = body.model_dump()
    await db.drivers.insert_one({"id": new_id(), "operator_id": u["operator_id"], "name": d["name"], "phone_enc": enc(d["phone"]),
                                 "licence_expires": d["licence_expires"], "pdp_expires": d["pdp_expires"], "status": "PENDING"})
    await notify_admins("Driver to verify", d["name"], "/admin/verification")
    return {"ok": True}


class AssignIn(BaseModel):
    driver_id: str
    vehicle_id: str
    backup_driver_id: Optional[str] = None


@r.post("/operator/bookings/{ref}/assign")
async def assign(ref: str, body: AssignIn, u=Depends(OPER)):
    d = await db.drivers.find_one({"id": body.driver_id, "operator_id": u["operator_id"], "status": "VERIFIED"}, {"_id": 0})
    v = await db.vehicles.find_one({"id": body.vehicle_id, "operator_id": u["operator_id"], "status": "VERIFIED"}, {"_id": 0})
    b = await db.bookings.find_one({"ref": ref, "status": "PAID"}, {"_id": 0})
    if not d or not v or not b:
        raise HTTPException(400, "Choose a verified driver and vehicle.")
    if v["seats"] < b["guests"]:
        raise HTTPException(400, "This vehicle has too few seats.")
    tr = {"driver": d["name"], "driver_phone": dec(d["phone_enc"]), "vehicle": f"{v['label']} {v['registration']}", "backup": body.backup_driver_id}
    await db.bookings.update_one({"ref": ref}, {"$set": {"transport": tr}, "$push": {"timeline": {"at": iso(), "text": f"Driver {d['name']} assigned."}}})
    t = await db.users.find_one({"id": b["tourist_id"]}, {"_id": 0})
    await notify(t, "Your driver is assigned", f"{d['name']}, {tr['driver_phone']}, {tr['vehicle']}.", f"/bookings/{ref}")
    from core import send_whatsapp
    arr = b["arrival"]
    await send_whatsapp(tr["driver_phone"], f"Bak2Roots pickup {ref}: {b['lead_name']} ({b['guests']} guests). {arr['mode'].title()} at {arr['place']} on {arr['date']} at {arr['time']}. Vehicle: {tr['vehicle']}.")
    return {"ok": True}


class BlockIn(BaseModel):
    date: str


@r.get("/operator/blocked-dates")
async def blocked(u=Depends(OPER)):
    return await db.blocked_dates.find({"operator_id": u["operator_id"]}, {"_id": 0}).sort("date", 1).to_list(400)


@r.post("/operator/blocked-dates")
async def block(body: BlockIn, u=Depends(OPER)):
    date.fromisoformat(body.date)
    await db.blocked_dates.update_one({"operator_id": u["operator_id"], "date": body.date}, {"$set": {"operator_id": u["operator_id"], "date": body.date}}, upsert=True)
    return {"ok": True}


class PriceReq(BaseModel):
    listing_id: str
    new_price_rands: int = Field(ge=1, le=1_000_000)
    reason: str = Field(min_length=3, max_length=300)


@r.post("/operator/price-requests")
async def price_request(body: PriceReq, u=Depends(OPER)):
    l = await db.listings.find_one({"id": body.listing_id, "operator_id": u["operator_id"]}, {"_id": 0})
    if not l:
        raise HTTPException(404, "Listing not found")
    await db.price_requests.insert_one({"id": new_id(), "operator_id": u["operator_id"], "listing_id": l["id"], "listing_name": l["name"],
                                        "old_cents": l["price_cents"], "new_cents": body.new_price_rands * 100, "reason": body.reason, "status": "PENDING", "at": iso()})
    await notify_admins("Price change request", l["name"], "/admin/catalog")
    return {"ok": True}


# ---------- admin ----------
@r.get("/admin/overview")
async def overview(u=Depends(ADMIN)):
    await complete_due_bookings()
    await release_due_payouts()
    paid = await db.bookings.find({"status": {"$in": ["PAID", "COMPLETED"]}}, {"_id": 0}).to_list(1000)
    gross = sum(b["quote"]["total_cents"] for b in paid)
    comm = sum(b["quote"]["commission_cents"] for b in paid)
    paid_out = sum(e["amount_cents"] for e in await db.ledger.find({"status": "PAID"}, {"_id": 0}).to_list(5000))
    local = sum(e["amount_cents"] for e in await db.ledger.find({"party": {"$in": ["OPERATOR", "GUIDE", "SECURITY"]}, "status": {"$in": ["SCHEDULED", "PAID"]}}, {"_id": 0}).to_list(5000))
    counts = {r_: await db.users.count_documents({"role": r_}) for r_ in ["TOURIST", "GUIDE", "SECURITY", "OPERATOR", "ADMIN"]}
    return {"bookings_paid": len(paid), "bookings_total": await db.bookings.count_documents({}), "gross_cents": gross, "commission_cents": comm,
            "paid_out_cents": paid_out, "local_income_cents": local, "people": counts,
            "open_gigs": await db.gigs.count_documents({"status": "OPEN"}), "pending_docs": await db.documents.count_documents({"status": "PENDING"}),
            "pending_users": await db.users.count_documents({"status": "PENDING_VERIFICATION"}), "open_sos": await db.sos.count_documents({"status": "SENT"}),
            "failed_transfers": await db.ledger.count_documents({"status": "FAILED"}), "open_popia": await db.data_requests.count_documents({"status": "OPEN"}),
            "price_requests": await db.price_requests.count_documents({"status": "PENDING"})}


@r.get("/admin/verification")
async def verification(u=Depends(ADMIN)):
    docs = []
    for d in await db.documents.find({"status": "PENDING"}, {"_id": 0}).sort("uploaded_at", 1).to_list(200):
        owner = await db.users.find_one({"id": d["user_id"]}, {"_id": 0})
        if not owner:
            continue
        clean = {k: v for k, v in d.items() if k != "file"}
        docs.append({**clean, "has_file": bool(d.get("file")), "owner": f"{owner['first_name']} {owner['last_name']}", "owner_role": owner["role"]})
    users = [public_user(x) for x in await db.users.find({"status": "PENDING_VERIFICATION"}, {"_id": 0}).to_list(200)]
    return {"documents": docs, "users": users, "drivers": [{k: v for k, v in d.items() if k != "phone_enc"} for d in await db.drivers.find({"status": "PENDING"}, {"_id": 0}).to_list(50)],
            "vehicles": await db.vehicles.find({"status": "PENDING"}, {"_id": 0}).to_list(50)}


class Decide(BaseModel):
    approve: bool
    reason: str = Field(default="", max_length=300)


@r.post("/admin/documents/{did}/decide")
async def decide_doc(did: str, body: Decide, u=Depends(ADMIN)):
    if not body.approve and not body.reason:
        raise HTTPException(400, "Give a reason when rejecting.")
    d = await db.documents.find_one_and_update({"id": did}, {"$set": {"status": "APPROVED" if body.approve else "REJECTED", "reason": body.reason, "reviewed_by": u["id"]}})
    if not d:
        raise HTTPException(404, "Document not found")
    owner = await db.users.find_one({"id": d["user_id"]}, {"_id": 0})
    await audit(u, "DOCUMENT_APPROVED" if body.approve else "DOCUMENT_REJECTED", did, body.reason)
    if owner:
        await notify(owner, "Document approved" if body.approve else "Document rejected", body.reason or d["doc_type"].replace("_", " ").lower(), "/pending")
    return {"ok": True}


@r.post("/admin/fleet/{kind}/{fid}/decide")
async def decide_fleet(kind: str, fid: str, body: Decide, u=Depends(ADMIN)):
    coll = db.drivers if kind == "driver" else db.vehicles
    await coll.update_one({"id": fid}, {"$set": {"status": "VERIFIED" if body.approve else "REJECTED"}})
    await audit(u, f"{kind.upper()}_{'APPROVED' if body.approve else 'REJECTED'}", fid, body.reason)
    return {"ok": True}


@r.get("/admin/users")
async def users(role_name: str = "", u=Depends(ADMIN)):
    q = {"role": role_name} if role_name else {}
    out = []
    for x in await db.users.find(q, {"_id": 0}).sort("created_at", -1).to_list(500):
        out.append({**public_user(x), "warnings": await db.warnings.count_documents({"user_id": x["id"]}), "admin_function": x.get("admin_function")})
    return out


class StatusIn(BaseModel):
    status: str = Field(pattern="^(ACTIVE|PAUSED|SUSPENDED)$")
    reason: str = Field(min_length=3, max_length=300)


@r.post("/admin/users/{uid}/status")
async def set_status(uid: str, body: StatusIn, u=Depends(ADMIN)):
    t = await db.users.find_one({"id": uid}, {"_id": 0})
    if not t or t["role"] == "ADMIN":
        raise HTTPException(400, "Admins cannot be changed here.")
    if body.status == "ACTIVE" and t["role"] != "TOURIST":
        missing = [x for x in __import__("seed").DOCS[t["role"]] if not await db.documents.find_one({"user_id": uid, "doc_type": x, "status": "APPROVED"})]
        if missing:
            raise HTTPException(400, "Approve all documents first: " + ", ".join(m.replace("_", " ").lower() for m in missing))
    await db.users.update_one({"id": uid}, {"$set": {"status": body.status}, "$inc": {"session_version": 1 if body.status == "SUSPENDED" else 0}})
    if t.get("operator_id"):
        await db.operators.update_one({"id": t["operator_id"]}, {"$set": {"status": body.status}})
        await db.listings.update_many({"operator_id": t["operator_id"], "status": {"$ne": "INACTIVE"}}, {"$set": {"status": body.status}})
    await audit(u, f"ACCOUNT_{body.status}", uid, body.reason)
    await notify(t, f"Account {body.status.lower()}", body.reason, "/")
    return {"ok": True}


class WarnIn(BaseModel):
    text: str = Field(min_length=5, max_length=600)


@r.post("/admin/users/{uid}/warning")
async def warn(uid: str, body: WarnIn, u=Depends(ADMIN)):
    t = await db.users.find_one({"id": uid}, {"_id": 0})
    if not t:
        raise HTTPException(404, "User not found")
    await db.warnings.insert_one({"id": new_id(), "user_id": uid, "text": body.text, "by": u["first_name"], "at": iso()})
    await audit(u, "WARNING_ISSUED", uid, body.text)
    await notify(t, "Private warning", body.text, "/profile", channels=("inapp", "email"))
    return {"ok": True}


@r.get("/admin/list/{what}")
async def admin_list(what: str, u=Depends(ADMIN)):
    colls = {"bookings": ("bookings", "created_at"), "gigs": ("gigs", "created_at"), "sos": ("sos", "at"), "ledger": ("ledger", "created_at"),
             "feedback": ("feedback", "at"), "operator-feedback": ("operator_feedback", "at"), "audit": ("audit", "at"), "outbox": ("outbox", "at"), "popia": ("data_requests", "at"),
             "price-requests": ("price_requests", "at"), "reviews": ("reviews", "at"), "consents": ("consents", "at")}
    if what not in colls:
        raise HTTPException(404, "Unknown list")
    if what == "ledger":
        await release_due_payouts()
    c, s = colls[what]
    return await db[c].find({}, {"_id": 0}).sort(s, -1).to_list(500)


async def _build_finance_report(operator_id=None):
    await complete_due_bookings()
    await release_due_payouts()
    ops_list = await db.operators.find({"id": operator_id} if operator_id else {}, {"_id": 0, "phone_enc": 0}).to_list(500)
    ops_by_id = {o["id"]: o for o in ops_list}
    ops_by_uid = {o["user_id"]: o for o in ops_list}
    ops_by_name = {o["name"]: o for o in ops_list}
    revs = {r_["operator_id"]: r_ async for r_ in db.revenue.find({}, {"_id": 0})}

    ledger_q = {}
    if operator_id and operator_id in ops_by_id:
        ledger_q = {"$or": [{"operator_id": operator_id}, {"party_id": ops_by_id[operator_id]["user_id"]}]}
    ledger = await db.ledger.find(ledger_q, {"_id": 0}).sort("created_at", -1).to_list(2000)

    # Enrich older operator ledger entries with exact gross & fee amounts when missing
    enriched = []
    agg = {}
    for o in ops_list:
        rv = revs.get(o["id"]) or {}
        agg[o["id"]] = {
            "operator_id": o["id"],
            "operator_name": o["name"],
            "category": o.get("category", ""),
            "booking_refs": set(),
            "gross_cents": 0,
            "fee_cents": 0,
            "net_cents": 0,
            "paid_cents": 0,
            "scheduled_cents": 0,
            "baseline_6m_revenue_cents": int(rv.get("total_revenue_cents") or sum(rv.get("months") or [])),
            "baseline_6m_bookings": rv.get("total_bookings"),
            "baseline_6m_traffic": rv.get("total_foot_traffic"),
        }

    bookings_seen = set()
    op_gross = op_fees = op_net = op_paid = op_sched = crew_net = comm_total = 0

    for e in ledger:
        row = dict(e)
        party = row.get("party")
        if party == "OPERATOR":
            op = ops_by_id.get(row.get("operator_id")) or ops_by_uid.get(row.get("party_id")) or ops_by_name.get(row.get("label"))
            net_c = int(row.get("amount_cents") or 0)
            gross_c = row.get("gross_cents")
            if gross_c is None:
                # Reconstruct exact 9% platform fee if legacy row didn't store gross_cents
                gross_c = round(net_c / 0.91) if net_c and row.get("note", "").startswith("Cancelled") is False else net_c
            gross_c = int(gross_c)
            fee_c = int(row.get("fee_cents") if row.get("fee_cents") is not None else max(gross_c - net_c, 0))
            row["gross_cents"] = gross_c
            row["fee_cents"] = fee_c
            row["category"] = row.get("category") or (op.get("category", "") if op else "")
            if op and op["id"] in agg:
                a = agg[op["id"]]
                if row.get("status") != "CANCELLED":
                    a["booking_refs"].add(row.get("booking_ref", ""))
                    a["gross_cents"] += gross_c
                    a["fee_cents"] += fee_c
                    a["net_cents"] += net_c
                    if row.get("status") == "PAID":
                        a["paid_cents"] += net_c
                    elif row.get("status") in ("SCHEDULED", "SENDING"):
                        a["scheduled_cents"] += net_c
            if row.get("status") != "CANCELLED":
                bookings_seen.add(row.get("booking_ref", ""))
                op_gross += gross_c
                op_fees += fee_c
                op_net += net_c
                if row.get("status") == "PAID":
                    op_paid += net_c
                elif row.get("status") in ("SCHEDULED", "SENDING"):
                    op_sched += net_c
        elif party in ("GUIDE", "SECURITY") and row.get("status") != "CANCELLED":
            crew_net += int(row.get("amount_cents") or 0)
        elif party == "BAK2ROOTS":
            comm_total += int(row.get("amount_cents") or 0)
        enriched.append(row)

    by_op = []
    for a in agg.values():
        brefs = a.pop("booking_refs")
        a["bookings_count"] = len(brefs)
        a["post_revenue_cents"] = a["net_cents"]
        a["post_bookings"] = a["bookings_count"]
        by_op.append(a)
    by_op.sort(key=lambda x: (-x["net_cents"], x["operator_name"]))

    return {
        "generated_at": iso(),
        "summary": {
            "bookings_count": len(bookings_seen),
            "operator_gross_cents": op_gross,
            "operator_fees_cents": op_fees,
            "operator_net_cents": op_net,
            "operator_paid_cents": op_paid,
            "operator_scheduled_cents": op_sched,
            "crew_net_cents": crew_net,
            "commission_cents": comm_total,
        },
        "by_operator": by_op,
        "ledger": enriched,
    }


@r.get("/admin/finance/report")
async def admin_finance_report(u=Depends(ADMIN)):
    return await _build_finance_report()


@r.get("/admin/finance/report.csv")
async def admin_finance_report_csv(u=Depends(ADMIN)):
    report = await _build_finance_report()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["=== SUMMARY BY OPERATOR (WITH 6-MONTH BASELINE) ==="])
    w.writerow(["Operator", "Category", "Platform Bookings", "Gross Sales (ZAR)", "Platform Fee 9% (ZAR)", "Net Payout (ZAR)", "Paid Out (ZAR)", "Scheduled (ZAR)", "6-Month Baseline Revenue (ZAR)", "6-Month Baseline Bookings", "6-Month Baseline Foot Traffic"])
    for row in report["by_operator"]:
        w.writerow([
            row["operator_name"], row["category"], row["bookings_count"],
            f"{row['gross_cents'] / 100:.2f}", f"{row['fee_cents'] / 100:.2f}",
            f"{row['net_cents'] / 100:.2f}", f"{row['paid_cents'] / 100:.2f}",
            f"{row['scheduled_cents'] / 100:.2f}", f"{row['baseline_6m_revenue_cents'] / 100:.2f}",
            row["baseline_6m_bookings"] if row["baseline_6m_bookings"] is not None else "",
            row["baseline_6m_traffic"] if row["baseline_6m_traffic"] is not None else "",
        ])
    w.writerow([])
    w.writerow(["=== TRANSACTION-LEVEL PAYOUT LEDGER ==="])
    w.writerow(["Booking Ref", "Party Type", "Recipient / Operator", "Category", "Gross (ZAR)", "Fee 9% (ZAR)", "Net Amount (ZAR)", "Status", "Release At", "Paid At", "Note"])
    for e in report["ledger"]:
        w.writerow([
            e.get("booking_ref", ""), e.get("party", ""), e.get("label", ""), e.get("category", ""),
            f"{e['gross_cents'] / 100:.2f}" if e.get("gross_cents") is not None else "",
            f"{e['fee_cents'] / 100:.2f}" if e.get("fee_cents") is not None else "",
            f"{(e.get('amount_cents') or 0) / 100:.2f}",
            e.get("status", ""), e.get("release_at", "") or "", e.get("paid_at", "") or "", e.get("note", ""),
        ])
    await audit(u, "FINANCE_REPORT_CSV", "")
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=Bak2Roots-Operator-Payout-Report.csv"})


@r.get("/admin/finance/report.pdf")
async def admin_finance_report_pdf(u=Depends(ADMIN)):
    from pdf_docs import build_payout_report_pdf
    report = await _build_finance_report()
    pdf = build_payout_report_pdf(report, EMERGENCY, title="Operator Payout & Revenue Report", scope_label="All Operators")
    await audit(u, "FINANCE_REPORT_PDF", "")
    return StreamingResponse(pdf, media_type="application/pdf",
                             headers={"Content-Disposition": "attachment; filename=Bak2Roots-Operator-Payout-Report.pdf"})


@r.post("/admin/price-requests/{pid}/decide")
async def decide_price(pid: str, body: Decide, u=Depends(ADMIN)):
    p = await db.price_requests.find_one_and_update({"id": pid, "status": "PENDING"}, {"$set": {"status": "APPROVED" if body.approve else "REJECTED"}})
    if not p:
        raise HTTPException(404, "Not found")
    if body.approve:
        await db.listings.update_one({"id": p["listing_id"]}, {"$set": {"price_cents": p["new_cents"]}})
    await audit(u, "PRICE_CHANGE_" + ("APPROVED" if body.approve else "REJECTED"), p["listing_id"], f"{p['old_cents']} to {p['new_cents']}")
    return {"ok": True}


@r.post("/admin/reviews/{rid}/remove")
async def remove_review(rid: str, body: WarnIn, u=Depends(ADMIN)):
    await db.reviews.update_one({"id": rid}, {"$set": {"removed": True, "removed_reason": body.text}})
    await audit(u, "REVIEW_REMOVED", rid, body.text)
    return {"ok": True}


@r.post("/admin/popia/{rid}/resolve")
async def resolve_popia(rid: str, body: Decide, u=Depends(ADMIN)):
    req = await db.data_requests.find_one({"id": rid}, {"_id": 0})
    if not req:
        raise HTTPException(404, "Not found")
    if body.approve and req["kind"] == "ANONYMISATION":
        await db.users.update_one({"id": req["user_id"]}, {"$set": {"first_name": "Anonymised", "last_name": "User", "phone_enc": "", "bio": "",
                                  "email": f"anon-{req['user_id'][:8]}@anonymised.invalid", "status": "ANONYMISED", "gender": ""}})
        await db.reviews.update_many({"reviewer_id": req["user_id"]}, {"$set": {"reviewer_name": "Anonymised traveller"}})
    await db.data_requests.update_one({"id": rid}, {"$set": {"status": "DONE" if body.approve else "DECLINED", "note": body.reason, "closed_at": iso()}})
    await audit(u, f"POPIA_{req['kind']}_{'DONE' if body.approve else 'DECLINED'}", req["user_id"], body.reason)
    return {"ok": True}


class AdminIn(BaseModel):
    first_name: str
    last_name: str
    email: EmailStr
    function: str = Field(max_length=80)
    temp_password: str


def master(u):
    if u.get("admin_level") != "MASTER":
        raise HTTPException(403, "Only the Master Admin can do this.")


@r.post("/admin/admins")
async def add_admin(body: AdminIn, u=Depends(ADMIN)):
    master(u)
    check_pw_policy(body.temp_password)
    if await db.users.find_one({"email": body.email.lower()}):
        raise HTTPException(409, "Email already in use.")
    from seed import user_doc
    await db.users.insert_one(user_doc(body.first_name, body.last_name, body.email, "ADMIN", body.temp_password, admin_level="STANDARD", admin_function=body.function))
    await audit(u, "ADMIN_ADDED", body.email)
    return {"ok": True}


class ResetIn(BaseModel):
    temp_password: str


class BulkRoleResetIn(BaseModel):
    role: str = Field(pattern="^(GUIDE|SECURITY|OPERATOR|TOURIST)$")
    temp_password: str


@r.post("/admin/users/reset-role-password")
async def reset_role_pw(body: BulkRoleResetIn, u=Depends(ADMIN)):
    master(u)
    check_pw_policy(body.temp_password)
    pw_hash = hash_pw(body.temp_password)
    res = await db.users.update_many(
        {"role": body.role},
        {"$set": {"password_hash": pw_hash, "must_change_password": True, "failed_logins": 0, "locked_until": None},
         "$inc": {"session_version": 1}},
    )
    await audit(u, "ROLE_PASSWORD_RESET", body.role, f"updated {res.modified_count} accounts")
    return {"ok": True, "updated": res.modified_count}


@r.post("/admin/users/{uid}/reset-password")
async def reset_pw(uid: str, body: ResetIn, u=Depends(ADMIN)):
    t = await db.users.find_one({"id": uid}, {"_id": 0})
    if not t:
        raise HTTPException(404, "Not found")
    if t["role"] == "ADMIN":
        master(u)
    check_pw_policy(body.temp_password)
    await db.users.update_one({"id": uid}, {"$set": {"password_hash": hash_pw(body.temp_password), "must_change_password": True,
                                                    "failed_logins": 0, "locked_until": None}, "$inc": {"session_version": 1}})
    await audit(u, "PASSWORD_RESET", uid)
    return {"ok": True}


@r.get("/admin/export/{what}.csv")
async def export_csv(what: str, u=Depends(ADMIN)):
    rows = await admin_list(what, u)
    buf = io.StringIO()
    if rows:
        keys = [k for k in rows[0].keys() if not isinstance(rows[0][k], (dict, list)) and not k.endswith("_enc")]
        w = csv.DictWriter(buf, fieldnames=keys, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    await audit(u, "CSV_EXPORT", what)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": f"attachment; filename={what}.csv"})


async def register_public(path, ctype):
    fid = new_id()
    await db.files.insert_one({"id": fid, "storage_path": path, "content_type": ctype, "public": True, "is_deleted": False, "created_at": iso()})
    return f"/api/media/file/{fid}"


async def set_tour_video(url, caption, u):
    upd = {"kind": "video", "url": url, "updated_at": iso(), "updated_by": u["first_name"]}
    if caption:
        upd["caption"] = caption[:200]
    await db.settings.update_one({"key": "tour_video"}, {"$set": upd})
    await audit(u, "TOUR_VIDEO_REPLACED", url)


@r.post("/admin/media/tour")
async def replace_video(file: UploadFile = File(...), caption: str = Form(""), u=Depends(ADMIN)):
    if file.content_type not in ("video/mp4", "video/webm"):
        raise HTTPException(400, "Upload an MP4 or WebM video.")
    data = await file.read(200 * 1024 * 1024 + 1)
    if len(data) > 200 * 1024 * 1024:
        raise HTTPException(400, "Videos must be under 200 MB.")
    path = await media.put_object(f"public/video/{new_id()}.{'mp4' if file.content_type == 'video/mp4' else 'webm'}", data, file.content_type)
    await set_tour_video(await register_public(path, file.content_type), caption, u)
    return {"ok": True}


@r.get("/media/file/{fid}")
async def media_file(fid: str):
    f = await db.files.find_one({"id": fid, "public": True, "is_deleted": False}, {"_id": 0})
    if not f:
        raise HTTPException(404, "Not found")
    data, _ = await media.get_object(f["storage_path"])
    return Response(content=data, media_type=f["content_type"], headers={"Cache-Control": "public, max-age=86400"})


class GenIn(BaseModel):
    kind: str = Field(pattern="^(video|image)$")
    prompt: str = Field(min_length=10, max_length=1500)
    package_slug: str = ""
    caption: str = Field(default="", max_length=200)


async def _run_generation(tid, body, u):
    try:
        fn = media.generate_video if body.kind == "video" else media.generate_image
        path, ctype = await asyncio.to_thread(fn, body.prompt)
        url = await register_public(path, ctype)
        if body.kind == "video":
            await set_tour_video(url, body.caption or "Aerial view of Port Shepstone and the South Coast.", u)
        else:
            await db.packages.update_one({"slug": body.package_slug}, {"$set": {"image": url}})
            await audit(u, "PACKAGE_IMAGE_GENERATED", body.package_slug)
        await db.gen_tasks.update_one({"id": tid}, {"$set": {"status": "DONE", "url": url, "done_at": iso()}})
    except Exception as e:
        await db.gen_tasks.update_one({"id": tid}, {"$set": {"status": "FAILED", "error": str(e)[:300]}})


@r.post("/admin/generate")
async def generate(body: GenIn, u=Depends(ADMIN)):
    if body.kind == "image" and not await db.packages.find_one({"slug": body.package_slug}):
        raise HTTPException(400, "Choose a package for the photo.")
    tid = new_id()
    await db.gen_tasks.insert_one({"id": tid, "kind": body.kind, "prompt": body.prompt, "status": "RUNNING", "at": iso()})
    asyncio.create_task(_run_generation(tid, body, u))
    return {"id": tid}


@r.get("/admin/generate/{tid}")
async def generate_status(tid: str, u=Depends(ADMIN)):
    return await db.gen_tasks.find_one({"id": tid}, {"_id": 0})


# ---------- scheduled jobs (payouts, completion, expiry, GPS purge) ----------
async def approve_transfer(e, expected_status="SENDING"):
    """Transfer approval check: approve only a locked, due entry with matching recipient and amount."""
    fresh = await db.ledger.find_one({"id": e["id"]}, {"_id": 0})
    return bool(fresh and fresh["status"] == expected_status and fresh["party_id"] and fresh["amount_cents"] == e["amount_cents"]
                and parse(fresh["release_at"]) <= now())


async def complete_due_bookings():
    """Conclude trips once the 48s post-payment cycle elapses (or end_date passed), unlocking reviews and closing active gigs."""
    done = 0
    today = date.today().isoformat()
    cutoff = iso(now() - timedelta(seconds=48))
    async for b in db.bookings.find(
        {"status": "PAID", "$or": [{"end_date": {"$lt": today}}, {"paid_at": {"$lte": cutoff}}]},
        {"_id": 0},
    ):
        updated = await db.bookings.find_one_and_update(
            {"ref": b["ref"], "status": "PAID"},
            {"$set": {"status": "COMPLETED", "completed_at": iso()},
             "$push": {"timeline": {"at": iso(), "text": "Trip completed. Please leave a review."}}},
        )
        if not updated:
            continue
        await db.gigs.update_many({"booking_ref": b["ref"], "status": "ACCEPTED"}, {"$set": {"status": "COMPLETED"}})
        t = await db.users.find_one({"id": b["tourist_id"]}, {"_id": 0})
        if t:
            await notify(t, "How was your trip?", "Leave a review within 30 days.", f"/bookings/{b['ref']}")
        done += 1
    return done


async def release_due_payouts():
    """Atomically release every scheduled operator/crew payout whose release window has elapsed."""
    paid_count = 0
    failed_count = 0
    async for e in db.ledger.find({"status": "SCHEDULED", "release_at": {"$lte": iso()}}, {"_id": 0}):
        if e["party"] in ("GUIDE", "SECURITY"):
            g = await db.gigs.find_one({"id": e.get("gig_id")}, {"_id": 0})
            if not g or not g.get("holder_id"):
                continue
        locked = await db.ledger.find_one_and_update({"id": e["id"], "status": "SCHEDULED"}, {"$set": {"status": "SENDING"}})
        if not locked:
            continue
        if await approve_transfer(e, "SENDING"):
            await db.ledger.update_one({"id": e["id"]}, {"$set": {"status": "PAID", "paid_at": iso(), "transfer_ref": e["id"], "transfer": "PROCESSED"}})
            payee = await db.users.find_one({"id": e["party_id"]}, {"_id": 0})
            if payee:
                await notify(payee, "Payout sent", f"R{e['amount_cents'] / 100:,.2f} for booking {e['booking_ref']} has been processed.", "/operator?t=earnings" if payee["role"] == "OPERATOR" else "/crew?t=earnings")
            paid_count += 1
        else:
            fails = e.get("attempts", 0) + 1
            await db.ledger.update_one({"id": e["id"]}, {"$set": {"attempts": fails, "status": "FAILED" if fails >= 3 else "SCHEDULED"}})
            if fails >= 3:
                await notify_admins("Transfer failed 3 times", e["label"], "/admin/finance")
            failed_count += 1
    return paid_count, failed_count


async def run_jobs():
    log = {"completed": 0, "paid": 0, "failed": 0, "expired_docs": 0, "warned_docs": 0, "gps_purged": 0, "holds_expired": 0, "sos_escalated": 0}
    log["completed"] = await complete_due_bookings()
    r_ = await db.bookings.update_many({"status": "PENDING_PAYMENT", "hold_until": {"$lt": iso(now() - timedelta(seconds=24))}}, {"$set": {"status": "EXPIRED"}})
    log["holds_expired"] = r_.modified_count
    log["paid"], log["failed"] = await release_due_payouts()
    soon = iso(now() + timedelta(days=60))
    async for d in db.documents.find({"status": "APPROVED", "expires_at": {"$ne": None, "$lte": soon}}, {"_id": 0}):
        owner = await db.users.find_one({"id": d["user_id"]}, {"_id": 0})
        if not owner:
            continue
        if d["expires_at"] <= iso():
            await db.documents.update_one({"id": d["id"]}, {"$set": {"status": "EXPIRED"}})
            await db.users.update_one({"id": owner["id"]}, {"$set": {"status": "PAUSED"}})
            await notify(owner, "Account paused", f"Your {d['doc_type'].replace('_', ' ').lower()} expired. Email the compliance officer with the renewal.", "/pending")
            log["expired_docs"] += 1
        elif not d.get("warned"):
            await db.documents.update_one({"id": d["id"]}, {"$set": {"warned": True}})
            await notify(owner, "Document expiring soon", f"Your {d['doc_type'].replace('_', ' ').lower()} expires on {d['expires_at'][:10]}. Upload a renewal.", "/pending")
            log["warned_docs"] += 1
    r_ = await db.sos.update_many({"at": {"$lt": iso(now() - timedelta(days=30))}, "lat": {"$ne": None}}, {"$set": {"lat": None, "lng": None, "gps_purged": True}})
    log["gps_purged"] = r_.modified_count
    async for s in db.sos.find({"status": "SENT", "escalated": {"$ne": True}, "at": {"$lt": iso(now() - timedelta(minutes=3))}}, {"_id": 0}):
        await db.sos.update_one({"id": s["id"]}, {"$set": {"escalated": True}})
        await notify_admins("SOS NOT ANSWERED", f"{s['tourist_name']} on {s['booking_ref']}", "/admin/sos")
        log["sos_escalated"] += 1
    # Automatic 7, 3, and 1 day trip reminders + 48h unassigned transport alert
    log["reminders"] = 0
    log["transport_alerts"] = 0
    async for b in db.bookings.find({"status": "PAID"}, {"_id": 0}):
        try:
            days_out = (date.fromisoformat(b["start_date"]) - date.today()).days
        except ValueError:
            continue
        for mark in (7, 3, 1):
            key = f"reminded_{mark}d"
            if days_out == mark and not b.get(key):
                t = await db.users.find_one({"id": b["tourist_id"]}, {"_id": 0})
                if t:
                    await notify(t, f"Trip reminder: {mark} day{'s' if mark > 1 else ''} to go",
                                 f"Booking {b['ref']} starts {b['start_date']}. Check your itinerary PDF for stop requirements, carry small cash for community stalls, and confirm arrival details.",
                                 f"/bookings/{b['ref']}", channels=("inapp", "email", "whatsapp"))
                await db.bookings.update_one({"ref": b["ref"]}, {"$set": {key: True}})
                log["reminders"] += 1
        if 0 <= days_out <= 2 and not b.get("transport") and not b.get("transport_alerted"):
            has_tr = any(l.get("category") == "TRANSPORT" for l in b.get("quote", {}).get("lines", []))
            if has_tr:
                await notify_admins("Driver not assigned (within 48h)", f"Booking {b['ref']} starts {b['start_date']} and needs a driver.", "/admin/bookings")
                await db.bookings.update_one({"ref": b["ref"]}, {"$set": {"transport_alerted": True}})
                log["transport_alerts"] += 1
    return log


@r.post("/admin/jobs/run")
async def run_jobs_admin(u=Depends(ADMIN)):
    out = await run_jobs()
    await audit(u, "JOBS_RUN", "", str(out))
    return out


@r.post("/cron/run")
async def run_jobs_cron(x_cron_secret: str = Header("")):
    import hmac
    if not hmac.compare_digest(x_cron_secret, os.environ["CRON_SECRET"]):
        raise HTTPException(401, "Unauthorised")
    return await run_jobs()
