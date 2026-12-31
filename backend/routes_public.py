import hashlib
import hmac
import io
import json
import os
from datetime import timedelta, date

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, EmailStr, Field
from typing import List, Optional

import pricing
from core import (db, new_id, iso, now, parse, enc, dec, hash_pw, verify_pw, check_pw_policy, make_token, rate_limit,
                  public_user, current_user, role, audit, notify, notify_admins, ip_hash, COOKIE, EMERGENCY)
from seed import DOCS

r = APIRouter(prefix="/api")
P = {"_id": 0}
CATS = ["TRANSPORT", "ACCOMMODATION", "ADVENTURE", "CULTURAL", "ENTERTAINMENT", "DINING", "NIGHTLIFE"]


# ---------- auth ----------
class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class Bank(BaseModel):
    bank_name: str = Field(min_length=2, max_length=60)
    account_number: str = Field(pattern=r"^\d{6,13}$")
    account_name: str = Field(min_length=2, max_length=80)


class MonthlyBaselineIn(BaseModel):
    month: str = Field(min_length=4, max_length=20)
    revenue_rands: float = Field(default=0, ge=0, le=100_000_000)
    bookings: int = Field(default=0, ge=0, le=100_000)
    foot_traffic: Optional[int] = Field(default=None, ge=0, le=1_000_000)


class RegisterIn(BaseModel):
    role: str = Field(pattern="^(TOURIST|GUIDE|SECURITY|OPERATOR)$")
    first_name: str = Field(min_length=1, max_length=60)
    last_name: str = Field(min_length=1, max_length=60)
    email: EmailStr
    phone: str = Field(pattern=r"^\+?[0-9 ]{9,16}$")
    password: str = Field(max_length=200)
    gender: Optional[str] = Field(default="", max_length=20)
    languages: List[str] = []
    bio: str = Field(default="", max_length=600)
    business_name: str = Field(default="", max_length=120)
    category: str = ""
    community: str = Field(default="Port Shepstone", max_length=80)
    address: str = Field(default="", max_length=200)
    price_rands: int = 0
    baseline_months: List[MonthlyBaselineIn] = []
    bank: Optional[Bank] = None
    accept_terms: bool
    terms_version: str
    popia_consent: bool


def set_cookie(resp, token, request: Request = None):
    is_https = True
    if request is not None:
        proto = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip().lower()
        is_https = proto == "https"
    resp.set_cookie(COOKIE, token, httponly=True, secure=is_https, samesite="lax", max_age=8 * 3600, path="/")


@r.post("/auth/login")
async def login(body: LoginIn, request: Request, response: Response):
    rate_limit(f"login:{ip_hash(request)}", 10)
    email = str(body.email).strip().lower()
    u = await db.users.find_one({"email": email}, {"_id": 0})
    generic = HTTPException(401, "Email or password is incorrect.")
    if not u:
        raise generic
    if u.get("locked_until") and parse(u["locked_until"]) > now():
        raise HTTPException(423, "Too many failed attempts. Your account is locked for 15 minutes.")
    if u["status"] in ("SUSPENDED", "ANONYMISED"):
        raise HTTPException(403, "This account is suspended. Please contact support.")
    if not verify_pw(u["password_hash"], body.password):
        fails = u.get("failed_logins", 0) + 1
        upd = {"failed_logins": fails}
        if fails >= 5:
            upd = {"failed_logins": 0, "locked_until": iso(now() + timedelta(minutes=15))}
        await db.users.update_one({"id": u["id"]}, {"$set": upd})
        raise generic
    await db.users.update_one({"id": u["id"]}, {"$set": {"failed_logins": 0, "locked_until": None, "last_login": iso()}})
    set_cookie(response, make_token(u), request)
    return {"user": public_user(u)}


@r.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@r.get("/auth/me")
async def me(u=Depends(current_user)):
    unread = await db.notifications.count_documents({"user_id": u["id"], "read": False})
    return {"user": public_user(u), "unread": unread}


class ChangePw(BaseModel):
    current: str
    new: str


@r.post("/auth/change-password")
async def change_password(body: ChangePw, request: Request, response: Response, u=Depends(current_user)):
    if not verify_pw(u["password_hash"], body.current):
        raise HTTPException(400, "Your current password is incorrect.")
    check_pw_policy(body.new)
    if body.new == body.current:
        raise HTTPException(400, "Choose a new password that is different.")
    sv = u.get("session_version", 0) + 1
    await db.users.update_one({"id": u["id"]}, {"$set": {"password_hash": hash_pw(body.new), "must_change_password": False, "session_version": sv}})
    u.update(session_version=sv, must_change_password=False)
    set_cookie(response, make_token(u), request)
    await audit(u, "PASSWORD_CHANGED", u["id"])
    return {"user": public_user(u)}


@r.get("/terms/{role_name}")
async def terms(role_name: str):
    t = await db.terms.find_one({"role": role_name.upper()}, P, sort=[("version", -1)])
    if not t:
        raise HTTPException(404, "Not found")
    return t


@r.post("/auth/register")
async def register(body: RegisterIn, request: Request, response: Response):
    rate_limit(f"reg:{ip_hash(request)}", 5)
    if not (body.accept_terms and body.popia_consent):
        raise HTTPException(400, "Please accept the terms and the POPIA notice.")
    check_pw_policy(body.password)
    if await db.users.find_one({"email": body.email.lower()}):
        raise HTTPException(409, "An account with this email already exists.")
    t = await db.terms.find_one({"role": body.role}, P, sort=[("version", -1)])
    if not t or t["version"] != body.terms_version:
        raise HTTPException(409, "The terms have changed. Please read them again.")
    uid = new_id()
    from routes_extra import verify_address_in_community, directions_url_for, image_for, COMMUNITY
    chosen_community = (body.community or COMMUNITY).strip()
    doc = {"id": uid, "email": body.email.lower(), "password_hash": hash_pw(body.password), "role": body.role,
           "first_name": body.first_name.strip(), "last_name": body.last_name.strip(), "phone_enc": enc(body.phone),
           "gender": body.gender or "", "status": "ACTIVE" if body.role == "TOURIST" else "PENDING_VERIFICATION",
           "must_change_password": False, "failed_logins": 0, "locked_until": None, "session_version": 0,
           "community": chosen_community, "created_at": iso(), "languages": body.languages[:6], "bio": body.bio,
           "preferences": []}
    if body.role != "TOURIST":
        if not body.bank:
            raise HTTPException(400, "Bank details are needed so we can pay you.")
        doc["recipient_code"] = f"RCP_{hashlib.sha256(body.bank.account_number.encode()).hexdigest()[:12]}"
        doc["recipient_verified"] = True
    if body.role == "OPERATOR":
        if body.category not in CATS or not body.business_name or body.price_rands <= 0:
            raise HTTPException(400, "Business name, category and a starting price are required.")
        comm = await db.communities.find_one({"name": chosen_community, "active": True}, {"_id": 0})
        if not comm:
            raise HTTPException(400, "Please choose an active community from the list.")
        ok, lat, lng, detail = await verify_address_in_community(body.address, comm)
        if not ok:
            raise HTTPException(400, detail)
        op_id = new_id()
        doc["operator_id"] = op_id
        img = image_for(body.category, body.business_name)
        durl = directions_url_for(body.address, lat, lng)
        unit = {"TRANSPORT": "PER_DAY", "ACCOMMODATION": "PER_PERSON_NIGHT", "ENTERTAINMENT": "PER_GROUP_DAY"}.get(body.category, "PER_PERSON")
        await db.operators.insert_one({"id": op_id, "user_id": uid, "name": body.business_name, "category": body.category,
                                       "community": chosen_community, "address": body.address.strip(), "lat": lat, "lng": lng,
                                       "verified_address": detail, "address_verified_at": iso(), "directions_url": durl,
                                       "image": img, "phone_enc": enc(body.phone),
                                       "contact": f"{body.first_name} {body.last_name}", "status": "PENDING_VERIFICATION",
                                       "description": body.bio, "accessibility": "", "created_at": iso()})
        await db.listings.insert_one({"id": new_id(), "operator_id": op_id, "operator_name": body.business_name, "category": body.category,
                                      "name": body.business_name, "unit": unit, "price_cents": body.price_rands * 100,
                                      "seats_min": 1 if body.category == "TRANSPORT" else None, "seats_max": 4 if body.category == "TRANSPORT" else None,
                                      "address": body.address.strip(), "lat": lat, "lng": lng, "directions_url": durl, "image": img,
                                      "community": chosen_community, "status": "PENDING_VERIFICATION", "description": body.bio})
        if body.baseline_months:
            rows = body.baseline_months[:6]
            records = [{
                "month": m.month.strip(),
                "revenue_cents": round(float(m.revenue_rands) * 100),
                "bookings": int(m.bookings),
                "foot_traffic": int(m.foot_traffic) if m.foot_traffic is not None else None,
            } for m in rows]
            has_traffic = any(x["foot_traffic"] is not None for x in records)
            await db.revenue.update_one(
                {"operator_id": op_id},
                {"$set": {
                    "operator_id": op_id,
                    "months": [x["revenue_cents"] for x in records],
                    "monthly_records": records,
                    "total_revenue_cents": sum(x["revenue_cents"] for x in records),
                    "total_bookings": sum(x["bookings"] for x in records),
                    "total_foot_traffic": sum(x["foot_traffic"] for x in records if x["foot_traffic"] is not None) if has_traffic else None,
                    "captured_at": iso(),
                }},
                upsert=True,
            )
    await db.users.insert_one(doc)
    await db.consents.insert_one({"id": new_id(), "user_id": uid, "role": body.role, "terms_version": t["version"],
                                  "popia": True, "ip_hash": ip_hash(request), "at": iso()})
    welcome_body = (
        f"Hi {doc['first_name']},\n\n"
        f"Welcome to Bak2Roots! Your {body.role.lower()} account ({doc['email']}) is now created.\n\n"
        + (
            "You can start browsing local experiences, building your trip, and booking in one payment right away at https://bak2roots.onrender.com/plan."
            if body.role == "TOURIST"
            else "Next step: make sure all your required verification documents are uploaded under Documents (/pending). Once an admin approves them, your account goes live."
        )
        + "\n\nWarm regards,\nThe Bak2Roots Team"
    )
    await notify(doc, "Welcome to Bak2Roots", welcome_body, "/bookings" if body.role == "TOURIST" else "/pending")
    if body.role != "TOURIST":
        await notify_admins("New sign-up to verify", f"{body.first_name} {body.last_name} ({body.role.lower()})", "/admin/verification")
    set_cookie(response, make_token(doc), request)
    return {"user": public_user(doc)}


# ---------- public ----------
@r.get("/emergency")
async def emergency():
    return EMERGENCY


@r.get("/packages")
async def packages():
    out = []
    for p in await db.packages.find({}, {"_id": 0}).to_list(20):
        out.append({**p, "quote": await build_quote(p["guests"], p["days"], p["items"], 1)})
    return out


@r.get("/packages/{slug}")
async def package(slug: str):
    p = await db.packages.find_one({"slug": slug}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Package not found")
    return {**p, "quote": await build_quote(p["guests"], p["days"], p["items"], 1)}


@r.get("/catalog")
async def catalog(category: str = ""):
    from routes_extra import image_for, directions_url_for
    q = {"status": "ACTIVE"}
    if category:
        q["category"] = category.upper()
    items = await db.listings.find(q, {"_id": 0}).sort("price_cents", 1).to_list(200)
    ops = {o["id"]: o async for o in db.operators.find({"id": {"$in": [i["operator_id"] for i in items]}}, {"_id": 0, "id": 1, "image": 1, "summary": 1, "about": 1, "lat": 1, "lng": 1, "directions_url": 1, "address": 1})}
    for i in items:
        o = ops.get(i["operator_id"], {})
        lat = i.get("lat", o.get("lat"))
        lng = i.get("lng", o.get("lng"))
        addr = i.get("address") or o.get("address") or ""
        i.update(
            image=i.get("image") or o.get("image") or image_for(i["category"], i["name"]),
            summary=o.get("summary"),
            about=o.get("about"),
            lat=lat,
            lng=lng,
            directions_url=i.get("directions_url") or o.get("directions_url") or directions_url_for(addr, lat, lng),
        )
    return items


@r.get("/operators/{oid}")
async def operator_profile(oid: str):
    from routes_extra import image_for, directions_url_for
    o = await db.operators.find_one({"id": oid}, {"_id": 0, "phone_enc": 0})
    if not o:
        raise HTTPException(404, "Not found")
    o["image"] = o.get("image") or image_for(o["category"], o["name"])
    o["directions_url"] = o.get("directions_url") or directions_url_for(o.get("address", ""), o.get("lat"), o.get("lng"))
    o["listings"] = await db.listings.find({"operator_id": oid, "status": "ACTIVE"}, {"_id": 0}).to_list(20)
    o["reviews"] = await db.reviews.find({"target_id": oid, "removed": False}, {"_id": 0, "reviewer_id": 0}).to_list(50)
    return o


@r.get("/guides/{gid}")
async def guide_profile(gid: str):
    u = await db.users.find_one({"id": gid, "role": {"$in": ["GUIDE", "SECURITY"]}}, {"_id": 0})
    if not u:
        raise HTTPException(404, "Not found")
    rv = await db.reviews.find({"target_id": gid, "removed": False}, {"_id": 0, "reviewer_id": 0}).to_list(50)
    return {"id": u["id"], "name": f"{u['first_name']} {u['last_name']}", "role": u["role"], "languages": u.get("languages", []),
            "bio": u.get("bio", ""), "verified": u["status"] == "ACTIVE", "reviews": rv}


@r.get("/reviews")
async def public_reviews(limit: int = 50):
    return await db.reviews.find({"removed": False}, {"_id": 0, "reviewer_id": 0}).sort("at", -1).to_list(min(limit, 200))


@r.get("/media/tour")
async def tour_media():
    return await db.settings.find_one({"key": "tour_video"}, {"_id": 0})


# ---------- planner ----------
async def build_quote(guests, days, items, pairs):
    from routes_extra import image_for, directions_url_for
    ids = [i["listing_id"] for i in items]
    ls = {l["id"]: l for l in await db.listings.find({"id": {"$in": ids}, "status": "ACTIVE"}, {"_id": 0}).to_list(100)}
    missing = [i for i in ids if i not in ls]
    if missing:
        raise HTTPException(400, "One of the items is no longer available.")
    q = pricing.quote(ls, items, guests, days, pairs)
    ops = {o["id"]: o async for o in db.operators.find({"id": {"$in": [l["operator_id"] for l in ls.values()]}}, {"_id": 0, "id": 1, "image": 1, "directions_url": 1, "lat": 1, "lng": 1, "address": 1})}
    for ln in q["lines"]:
        src = ls[ln["listing_id"]]
        op = ops.get(ln["operator_id"], {})
        lat = src.get("lat", op.get("lat"))
        lng = src.get("lng", op.get("lng"))
        addr = src.get("address") or op.get("address") or ""
        ln["address"] = addr
        ln["lat"] = lat
        ln["lng"] = lng
        ln["image"] = src.get("image") or op.get("image") or image_for(ln["category"], ln["name"])
        ln["directions_url"] = src.get("directions_url") or op.get("directions_url") or directions_url_for(addr, lat, lng)
    return q


class Item(BaseModel):
    listing_id: str
    qty: int = Field(default=1, ge=1, le=10)


class PlanIn(BaseModel):
    guests: int = Field(ge=1, le=30)
    days: int = Field(ge=1, le=21)
    start_date: Optional[str] = None
    items: List[Item]
    pairs: int = Field(default=1, ge=1, le=4)


async def plan_checks(b: PlanIn, exclude_ref=None):
    issues = []
    ls = {l["id"]: l for l in await db.listings.find({"id": {"$in": [i.listing_id for i in b.items]}}, {"_id": 0}).to_list(100)}
    transport = [ls[i.listing_id] for i in b.items if i.listing_id in ls and ls[i.listing_id]["category"] == "TRANSPORT"]
    for t in transport:
        if t.get("seats_max") and t["seats_max"] < b.guests:
            issues.append(f"{t['name']} seats only {t['seats_max']}. Choose a bigger vehicle.")
    if b.start_date:
        start = date.fromisoformat(b.start_date)
        end = start + timedelta(days=b.days - 1)
        for i in b.items:
            l = ls.get(i.listing_id)
            if not l or l["category"] != "ACCOMMODATION":
                continue
            blocked = await db.blocked_dates.find_one({"operator_id": l["operator_id"], "date": {"$gte": start.isoformat(), "$lte": end.isoformat()}})
            clash = await db.bookings.find_one({"ref": {"$ne": exclude_ref}, "items.listing_id": l["id"], "start_date": {"$lte": end.isoformat()},
                                                "end_date": {"$gte": start.isoformat()},
                                                "$or": [{"status": "PAID"}, {"status": "PENDING_PAYMENT", "hold_until": {"$gt": iso()}}]})
            if blocked or clash:
                issues.append(f"{l['name']} is booked on your dates.")
    return issues


@r.post("/quote")
async def quote_ep(b: PlanIn):
    q = await build_quote(b.guests, b.days, [i.model_dump() for i in b.items], b.pairs)
    return {**q, "issues": await plan_checks(b), "min_pairs": pricing.min_pairs(b.guests)}


class DraftIn(PlanIn):
    name: str = Field(default="My trip", max_length=80)
    id: Optional[str] = None


@r.get("/drafts")
async def drafts(u=Depends(role("TOURIST"))):
    return await db.drafts.find({"user_id": u["id"]}, {"_id": 0}).sort("updated_at", -1).to_list(50)


@r.post("/drafts")
async def save_draft(b: DraftIn, u=Depends(role("TOURIST"))):
    did = b.id or new_id()
    await db.drafts.update_one({"id": did, "user_id": u["id"]}, {"$set": {**b.model_dump(), "id": did, "user_id": u["id"], "updated_at": iso()}}, upsert=True)
    return {"id": did}
