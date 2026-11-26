# Bak2Roots end-to-end API regression: auth, pricing, booking+simulated Paystack, crew, operator, admin, POPIA.
# Ordered tests sharing state. Login endpoint is rate limited (10/min per proxy IP) so we retry on 429.
import hashlib
import hmac
import json
import os
import random
import sys
import time
from datetime import date, timedelta

import pytest
import requests

sys.path.insert(0, "/app/backend")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://luggage-moving-mvp--8gjy22ve.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"
S = {}  # shared state
ADMIN_EMAIL, ADMIN_PW, ADMIN_NEW = "test_master_admin@example.com", "TestAdmin2026x", "TestAdmin2026y"
TOURIST = ("tourist@demo.bak2roots.co.za", "Tourist2026pass")
GUIDE = ("leratom@demo.bak2roots.co.za", "Guide2026pass")
OPER_EMAIL, OPER_NEW = "weskushorizon@demo.bak2roots.co.za", "Operator2026pass"
RUN = random.randint(10000, 99999)
CREATED = {"users": [], "bookings": []}


def post(sess, path, retry=True, **kw):
    r = sess.post(API + path, **kw)
    if r.status_code == 429 and retry:
        time.sleep(62)
        r = sess.post(API + path, **kw)
    return r


def login(email, pw):
    s = requests.Session()
    r = post(s, "/auth/login", json={"email": email, "password": pw})
    return s, r


def dump_created():
    with open("/tmp/b2r_created.json", "w") as f:
        json.dump(CREATED, f)


# ---------- public / pricing ----------
def test_health_and_packages():
    assert requests.get(API + "/health").json()["ok"] is True
    pk = requests.get(API + "/packages").json()
    assert len([p for p in pk if p.get("featured")]) == 2
    for p in pk:
        q = p["quote"]
        assert q["tourist_fee_cents"] == round(q["base_cents"] * 0.11)
        assert q["total_cents"] == q["base_cents"] + q["tourist_fee_cents"]
    S["pkg"] = next(p for p in pk if p["slug"] == "couples-weekend-escape")


def test_pricing_worked_example():
    import pricing
    assert pricing.crew_net(3, 1) == 400000
    assert round(400000 / (1 - 0.09)) == 439560  # R4395.60
    q = S["pkg"]["quote"]
    assert q["crew_listed_cents"] == 439560 and q["pairs"] == 1


def test_quote_small_vehicle_issue():
    small = [l for l in requests.get(API + "/catalog?category=TRANSPORT").json() if l["seats_max"] == 4][0]
    r = requests.post(API + "/quote", json={"guests": 8, "days": 3, "items": [{"listing_id": small["id"]}]})
    assert r.status_code == 200 and any("seats only" in i for i in r.json()["issues"])


def test_webhook_bad_signature():
    r = requests.post(API + "/webhooks/paystack", data=b'{"event":"charge.success"}', headers={"x-paystack-signature": "bad"})
    assert r.status_code == 401


# ---------- auth ----------
def test_admin_forced_password_change():
    s, r = login(ADMIN_EMAIL, ADMIN_PW)
    if r.status_code == 401:
        s, r = login(ADMIN_EMAIL, ADMIN_NEW)
    assert r.status_code == 200, r.text
    if r.json()["user"]["must_change_password"]:
        assert s.get(API + "/admin/overview").status_code == 428
        assert post(s, "/auth/change-password", json={"current": ADMIN_PW, "new": "short1"}).status_code == 400
        r2 = post(s, "/auth/change-password", json={"current": ADMIN_PW, "new": ADMIN_NEW})
        assert r2.status_code == 200 and r2.json()["user"]["must_change_password"] is False
    ov = s.get(API + "/admin/overview")
    assert ov.status_code == 200 and "gross_cents" in ov.json()
    S["admin"] = s


def test_register_validation():
    base = {"first_name": "TEST_A", "last_name": "B", "email": f"test_x{RUN}@example.com", "phone": "+27 60 000 1234",
            "password": "Testpass2026", "terms_version": "1.0"}
    assert requests.post(API + "/auth/register", json={**base, "role": "ADMIN", "accept_terms": True, "popia_consent": True}).status_code == 422
    r = post(requests.Session(), "/auth/register", json={**base, "role": "TOURIST", "accept_terms": False, "popia_consent": True})
    assert r.status_code == 400


def test_register_tourist_active_and_lockout():
    email = f"test_tour{RUN}@example.com"
    s = requests.Session()
    r = post(s, "/auth/register", json={"role": "TOURIST", "first_name": "TEST_Tour", "last_name": "Ist", "email": email, "phone": "+27 60 000 2222",
                                         "password": "Testpass2026", "terms_version": "1.0", "accept_terms": True, "popia_consent": True})
    assert r.status_code == 200, r.text
    u = r.json()["user"]
    assert u["status"] == "ACTIVE" and u["role"] == "TOURIST"
    CREATED["users"].append(u["id"]); dump_created()
    S["tt"] = (s, u)
    codes = [login(email, "WrongPass123")[1].status_code for _ in range(5)]
    assert codes == [401] * 5, codes
    assert login(email, "Testpass2026")[1].status_code == 423
    # admin reset clears lock
    rr = post(S["admin"], f"/admin/users/{u['id']}/reset-password", json={"temp_password": "Temppass2026"})
    assert rr.status_code == 200
    s2, r2 = login(email, "Temppass2026")
    assert r2.status_code == 200 and r2.json()["user"]["must_change_password"] is True
    assert post(s2, "/auth/change-password", json={"current": "Temppass2026", "new": "Testpass2027"}).status_code == 200
    S["tt"] = (s2, u)


def test_register_guide_pending_and_activate():
    email = f"test_guide{RUN}@example.com"
    s = requests.Session()
    r = post(s, "/auth/register", json={"role": "GUIDE", "first_name": "TEST_Guide", "last_name": "Two", "email": email, "phone": "+27 60 000 3333",
                                         "password": "Testpass2026", "terms_version": "1.0", "accept_terms": True, "popia_consent": True,
                                         "languages": ["English"], "bank": {"bank_name": "FNB", "account_number": "1234567890", "account_name": "TEST"}})
    assert r.status_code == 200, r.text
    u = r.json()["user"]
    CREATED["users"].append(u["id"]); dump_created()
    assert u["status"] == "PENDING_VERIFICATION"
    d = s.get(API + "/documents").json()
    assert len(d["missing"]) == 5
    for t in d["required"]:
        up = s.post(API + "/documents", data={"doc_type": t, "expires_at": "2029-01-01"},
                    files={"file": ("doc.pdf", b"%PDF-1.4 test", "application/pdf")})
        assert up.status_code == 200, up.text
    a = S["admin"]
    assert post(a, f"/admin/users/{u['id']}/status", json={"status": "ACTIVE", "reason": "test"}).status_code == 400
    ver = a.get(API + "/admin/verification").json()
    mine = [x for x in ver["documents"] if x["user_id"] == u["id"]]
    assert len(mine) == 5 and any(x["id"] == u["id"] for x in ver["users"])
    for x in mine:
        assert post(a, f"/admin/documents/{x['id']}/decide", json={"approve": True}).status_code == 200
    assert post(a, f"/admin/users/{u['id']}/status", json={"status": "ACTIVE", "reason": "verified"}).status_code == 200
    S["tg"] = (s, u)


# ---------- booking + simulated paystack ----------
def test_booking_lead_time_and_create():
    s, r = login(*TOURIST)
    assert r.status_code == 200, r.text
    S["tour"] = s
    pk = S["pkg"]
    body = {"guests": 4, "days": 3, "items": pk["items"], "pairs": 1,
            "arrival": {"mode": "AIR", "date": "", "time": "10:00", "place": "Cape Town International"},
            "guest_names": ["TEST_A One", "TEST_B Two", "TEST_C Three", "TEST_D Four"]}
    near = (date.today() + timedelta(days=1)).isoformat()
    r1 = post(s, "/bookings", json={**body, "start_date": near, "arrival": {**body["arrival"], "date": near}})
    assert r1.status_code == 400 and "72 hours" in r1.json()["detail"]
    r_bad = post(s, "/bookings", json={**body, "start_date": (date.today() + timedelta(days=60)).isoformat(), "guest_names": ["Solo"] * 4})
    assert r_bad.status_code == 400
    start = (date.today() + timedelta(days=60 + RUN % 200)).isoformat()
    r2 = post(s, "/bookings", json={**body, "start_date": start, "arrival": {**body["arrival"], "date": start}})
    assert r2.status_code == 200, r2.text
    S["ref"] = r2.json()["ref"]
    CREATED["bookings"].append(S["ref"]); dump_created()


def test_pay_simulated():
    s, ref = S["tour"], S["ref"]
    init = post(s, f"/payments/initialize/{ref}")
    assert init.status_code == 200 and init.json()["authorization_url"] == f"/pay/{ref}"
    p = post(s, f"/payments/sim/{ref}/pay")
    assert p.status_code == 200 and p.json()["ok"]
    dup = post(s, f"/payments/sim/{ref}/pay")
    assert dup.json().get("duplicate") is True
    b = s.get(API + f"/bookings/{ref}").json()
    assert b["status"] == "PAID" and len(b["timeline"]) >= 2 and b["sos_active"] is False
    assert {c["kind"] for c in b["crew"]} == {"GUIDE", "SECURITY"}
    pv = s.get(API + f"/bookings/{ref}/cancel-preview").json()
    assert pv["open"] is True and 0 < pv["refund_cents"] < pv["total_cents"]
    S["preview_refund"] = pv["refund_cents"]
    pdf = s.get(API + f"/bookings/{ref}/receipt.pdf")
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"


def test_real_webhook_signed():
    sec = open("/app/backend/.env").read().split("PAYSTACK_SIM_SECRET=")[1].split("\n")[0].strip().strip('"')
    raw = json.dumps({"event": "charge.success", "data": {"reference": S["ref"], "amount": 1, "currency": "ZAR"}}).encode()
    sig = hmac.new(sec.encode(), raw, hashlib.sha512).hexdigest()
    r = requests.post(API + "/webhooks/paystack", data=raw, headers={"x-paystack-signature": sig})
    assert r.status_code == 400  # amount mismatch rejected


# ---------- crew ----------
def test_crew_gig_accept_rules():
    gs, gu = S["tg"]
    board = gs.get(API + "/crew/gigs").json()
    mine = [g for g in board if g["booking_ref"] == S["ref"]]
    assert len(mine) == 1, board
    gid = mine[0]["id"]
    S["gid"] = gid
    ls, r = login(*GUIDE)
    assert r.status_code == 200
    blocked = post(ls, f"/crew/gigs/{gid}/accept")
    assert blocked.status_code == 400 and "already hold" in blocked.json()["detail"]
    ok = post(gs, f"/crew/gigs/{gid}/accept")
    assert ok.status_code == 200, ok.text
    again = post(gs, f"/crew/gigs/{gid}/accept")
    assert again.status_code in (400, 409)
    mg = gs.get(API + "/crew/my-gig").json()
    assert mg["booking"]["ref"] == S["ref"] and len(mg["booking"]["guest_names"]) == 4
    assert post(gs, f"/crew/gigs/{gid}/arrived").status_code == 200


# ---------- operator ----------
def test_operator_flow():
    s, r = login(OPER_EMAIL, OPER_NEW)
    if r.status_code != 200:
        pw = open("/app/backend/.env").read().split("SEED_PASSWORD_OPERATOR=")[1].split("\n")[0].strip().strip('"')
        s, r = login(OPER_EMAIL, pw)
        assert r.status_code == 200, r.text
        assert post(s, "/auth/change-password", json={"current": pw, "new": OPER_NEW}).status_code == 200
    home = s.get(API + "/operator/home").json()
    bk = [b for b in home["bookings"] if b["ref"] == S["ref"]]
    assert bk, "new booking not visible to operator"
    fl = s.get(API + "/operator/fleet").json()
    d = next(x for x in fl["drivers"] if x["status"] == "VERIFIED")
    v = next(x for x in fl["vehicles"] if x["status"] == "VERIFIED")
    a = post(s, f"/operator/bookings/{S['ref']}/assign", json={"driver_id": d["id"], "vehicle_id": v["id"]})
    assert a.status_code == 200, a.text
    pend_v = next((x for x in fl["vehicles"] if x["status"] == "PENDING"), None)
    assert post(s, "/operator/vehicles", json={"label": "TEST_Van", "registration": f"TEST{RUN}", "seats": 4, "disc_expires": "2028-01-01"}).status_code == 200
    assert post(s, "/operator/drivers", json={"name": f"TEST_Driver {RUN}", "phone": "+27 60 000 4444", "licence_expires": "2028-01-01", "pdp_expires": "2028-01-01"}).status_code == 200
    bd = (date.today() + timedelta(days=400)).isoformat()
    assert post(s, "/operator/blocked-dates", json={"date": bd}).status_code == 200
    assert any(x["date"] == bd for x in s.get(API + "/operator/blocked-dates").json())
    lst = home["listings"][0]
    S["listing_old"] = lst["price_cents"]
    pr = post(s, "/operator/price-requests", json={"listing_id": lst["id"], "new_price_rands": lst["price_cents"] // 100 + 1, "reason": "TEST_change"})
    assert pr.status_code == 200
    S["oper"], S["listing_id"], S["blocked"] = s, lst["id"], bd
    _ = pend_v


# ---------- admin ----------
def test_admin_price_request_approve_and_revert():
    a = S["admin"]
    pr = [p for p in a.get(API + "/admin/list/price-requests").json() if p["listing_id"] == S["listing_id"] and p["status"] == "PENDING"][0]
    assert post(a, f"/admin/price-requests/{pr['id']}/decide", json={"approve": True}).status_code == 200
    cat = requests.get(API + "/catalog?category=TRANSPORT").json()
    assert next(l for l in cat if l["id"] == S["listing_id"])["price_cents"] == S["listing_old"] + 100
    from pymongo import MongoClient
    MongoClient("mongodb://localhost:27017")["bak2roots"].listings.update_one({"id": S["listing_id"]}, {"$set": {"price_cents": S["listing_old"]}})


def test_admin_lists_users_warn_status_csv_jobs():
    a = S["admin"]
    for w in ["ledger", "outbox", "audit", "popia", "bookings"]:
        r = a.get(API + f"/admin/list/{w}")
        assert r.status_code == 200 and isinstance(r.json(), list), w
    us = a.get(API + "/admin/users").json()
    assert all("password_hash" not in x for x in us)
    tu = S["tt"][1]
    assert post(a, f"/admin/users/{tu['id']}/warning", json={"text": "TEST_ warning text"}).status_code == 200
    assert post(a, f"/admin/users/{tu['id']}/status", json={"status": "PAUSED", "reason": "test"}).status_code == 200
    assert S["tt"][0].get(API + "/bookings").status_code == 403
    assert post(a, f"/admin/users/{tu['id']}/status", json={"status": "ACTIVE", "reason": "test"}).status_code == 200
    csvr = a.get(API + "/admin/export/bookings.csv")
    assert csvr.status_code == 200 and "ref" in csvr.text.splitlines()[0]
    jobs = post(a, "/admin/jobs/run")
    assert jobs.status_code == 200 and "paid" in jobs.json()
    assert requests.post(API + "/cron/run", headers={"x-cron-secret": "nope"}).status_code == 401


def test_admin_master_only_add_admin():
    a = S["admin"]
    email = f"test_admin{RUN}@example.com"
    r = post(a, "/admin/admins", json={"first_name": "TEST_Std", "last_name": "Admin", "email": email, "function": "TEST", "temp_password": "Stdadmin2026"})
    assert r.status_code == 200, r.text
    s, lr = login(email, "Stdadmin2026")
    assert lr.status_code == 200
    CREATED["users"].append(lr.json()["user"]["id"]); dump_created()
    assert post(s, "/auth/change-password", json={"current": "Stdadmin2026", "new": "Stdadmin2027"}).status_code == 200
    r2 = post(s, "/admin/admins", json={"first_name": "X", "last_name": "Y", "email": f"test_no{RUN}@example.com", "function": "x", "temp_password": "Stdadmin2026"})
    assert r2.status_code == 403


def test_admin_video_replace():
    from pymongo import MongoClient
    col = MongoClient("mongodb://localhost:27017")["bak2roots"].settings
    orig = col.find_one({"key": "tour_video"}, {"_id": 0})
    a = S["admin"]
    bad = a.post(API + "/admin/media/tour", files={"file": ("x.txt", b"hello", "text/plain")})
    assert bad.status_code == 400
    ok = a.post(API + "/admin/media/tour", files={"file": ("v.mp4", b"\x00\x00\x00\x18ftypmp42", "video/mp4")}, data={"caption": "TEST_caption"})
    assert ok.status_code == 200
    m = requests.get(API + "/media/tour").json()
    assert m["kind"] == "video" and m["caption"] == "TEST_caption"
    assert requests.get(BASE_URL + m["url"]).status_code == 200
    col.replace_one({"key": "tour_video"}, orig)


# ---------- profile / POPIA ----------
def test_profile_export_feedback_and_anonymisation():
    s, u = S["tt"]
    ex = s.get(API + "/me/export")
    assert ex.status_code == 200 and ex.json()["profile"]["email"] == u["email"] and len(ex.json()["consents"]) == 1
    assert post(s, "/feedback", json={"text": "TEST_ feedback"}).status_code == 200
    assert post(s, "/me/data-requests", json={"kind": "ANONYMISATION", "detail": "TEST_"}).status_code == 200
    req = s.get(API + "/me/data-requests").json()[0]
    assert req["status"] == "OPEN"
    a = S["admin"]
    assert post(a, f"/admin/popia/{req['id']}/resolve", json={"approve": True, "reason": "TEST_"}).status_code == 200
    assert s.get(API + "/auth/me").status_code == 401
    lr = login(u["email"], "Testpass2027")[1]
    assert lr.status_code in (401, 403)


# ---------- cancel ----------
def test_cancel_booking_refund_and_gigs():
    s, ref = S["tour"], S["ref"]
    pv = s.get(API + f"/bookings/{ref}/cancel-preview").json()
    c = post(s, f"/bookings/{ref}/cancel")
    assert c.status_code == 200, c.text
    assert c.json()["refund_cents"] == pv["refund_cents"]
    b = s.get(API + f"/bookings/{ref}").json()
    assert b["status"] == "CANCELLED" and b["refund_cents"] == pv["refund_cents"]
    assert {c_["status"] for c_ in b["crew"]} <= {"CLOSED", "CANCELLED"}
    assert post(s, f"/bookings/{ref}/cancel").status_code == 400
    gs = S["tg"][0]
    assert gs.get(API + "/crew/my-gig").json() is None
    earn = gs.get(API + "/earnings").json()
    assert any(e["booking_ref"] == ref and e["note"].startswith("Cancelled") for e in earn)
