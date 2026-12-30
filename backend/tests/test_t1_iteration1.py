# T1 regression (iteration 1): auth rules, pricing worked example, booking+simulated Paystack, crew atomic accept,
# operator assign/price request, admin lists/CSV/jobs, POPIA, private docs, voice endpoints, webhook signature.
# Ordered tests sharing state. Login/register are rate limited per proxy IP so helper retries on 429.
import json
import os
import random
import sys
import threading
import time
from datetime import date, timedelta

import requests

sys.path.insert(0, "/app/backend")
BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"
S = {}
RUN = random.randint(10000, 99999)
CREATED = {"users": [], "bookings": []}
ADMIN = ("siyajndzobs@gmail.com", "MasterAdmin2026")
TOURIST = ("tourist@demo.bak2roots.co.za", "Tourist2026pass")
OPER = ("weskushorizon@demo.bak2roots.co.za", "Operator2026pass")


def envval(k):
    return open("/app/backend/.env").read().split(f"{k}=")[1].split("\n")[0].strip().strip('"')


def post(sess, path, **kw):
    for _ in range(3):
        r = sess.post(API + path, **kw)
        if r.status_code != 429:
            return r
        time.sleep(62)
    return r


def login(email, pw):
    s = requests.Session()
    return s, post(s, "/auth/login", json={"email": email, "password": pw})


def dump():
    json.dump(CREATED, open("/tmp/t1_created.json", "w"))


# ---------- public ----------
def test_public_packages_and_video():
    pk = requests.get(API + "/packages").json()
    feat = [p for p in pk if p.get("featured")]
    assert len(feat) == 2
    for p in pk:
        q = p["quote"]
        assert q["total_cents"] == q["base_cents"] + round(q["base_cents"] * 0.11)
    v = requests.get(API + "/media/tour").json()
    assert v["kind"] == "video" and v["url"].startswith("/api/media/file/")
    head = requests.get(BASE_URL + v["url"], stream=True)
    assert head.status_code == 200 and head.headers["content-type"].startswith("video/")
    one = requests.get(API + f"/packages/{feat[0]['slug']}")
    assert one.status_code == 200 and one.json()["quote"]["lines"]
    assert requests.get(API + "/packages/nope-xyz").status_code == 404


def test_pricing_worked_example():
    import pricing
    L = {"t": {"id": "t", "name": "T", "operator_id": "o", "operator_name": "O", "category": "TRANSPORT", "unit": "PER_DAY", "price_cents": 2020000}}
    q = pricing.quote(L, [{"listing_id": "t"}], 4, 1, 1)
    assert (q["crew_listed_cents"], q["tourist_fee_cents"], q["total_cents"]) == (439560, 270552, 2730112)


def test_catalog_categories_and_small_vehicle():
    for c in ["TRANSPORT", "ACCOMMODATION", "ADVENTURE", "CULTURAL", "ENTERTAINMENT", "DINING", "NIGHTLIFE"]:
        items = requests.get(API + f"/catalog?category={c}").json()
        assert items and all(i["category"] == c for i in items), c
    small = [l for l in requests.get(API + "/catalog?category=TRANSPORT").json() if l["seats_max"] == 4][0]
    r = requests.post(API + "/quote", json={"guests": 8, "days": 2, "items": [{"listing_id": small["id"]}]})
    assert any("seats only" in i for i in r.json()["issues"])


def test_webhook_bad_signature_and_voice_auth():
    assert requests.post(API + "/webhooks/paystack", data=b'{"event":"charge.success"}', headers={"x-paystack-signature": "bad"}).status_code == 401
    assert requests.post(API + "/webhooks/paystack", data=b'{}').status_code == 401
    assert requests.post(API + "/voice/transcribe", files={"file": ("a.webm", b"x", "audio/webm")}).status_code == 401


def test_tts_returns_mp3():
    r = requests.post(API + "/voice/speak", json={"text": "Welcome to the Weskus, a community you can book as one trip."}, timeout=60)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "audio/mpeg" and len(r.content) > 1000


# ---------- auth ----------
def test_admin_login_and_generic_error():
    s, r = login(*ADMIN)
    assert r.status_code == 200 and r.json()["user"]["role"] == "ADMIN"
    assert "password_hash" not in r.json()["user"]
    S["admin"] = s
    _, bad = login("nobody_t1@example.com", "WrongPass123")
    assert bad.status_code == 401 and bad.json()["detail"] == "Email or password is incorrect."


def test_seeded_operator_forced_change_without_changing():
    s, r = login("lagoonbreeze@demo.bak2roots.co.za", envval("SEED_PASSWORD_OPERATOR"))
    assert r.status_code == 200, r.text
    assert r.json()["user"]["must_change_password"] is True
    assert s.get(API + "/operator/home").status_code == 428


def test_tourist_signup_and_lockout():
    email = f"test_t1tour{RUN}@example.com"
    base = {"role": "TOURIST", "first_name": "TEST_Tour", "last_name": "One", "email": email, "phone": "+27 60 000 1111",
            "password": "Testpass2026", "terms_version": "1.0"}
    assert post(requests.Session(), "/auth/register", json={**base, "accept_terms": True, "popia_consent": False}).status_code == 400
    s = requests.Session()
    r = post(s, "/auth/register", json={**base, "accept_terms": True, "popia_consent": True})
    assert r.status_code == 200, r.text
    u = r.json()["user"]
    CREATED["users"].append(u["id"]); dump()
    assert u["status"] == "ACTIVE"
    S["tt"] = (s, u)
    codes = [login(email, "WrongPass123")[1].status_code for _ in range(5)]
    assert codes == [401] * 5, codes
    lr = login(email, "Testpass2026")[1]
    assert lr.status_code == 423, lr.text


def _guide(n):
    s = requests.Session()
    r = post(s, "/auth/register", json={"role": "GUIDE", "first_name": f"TEST_Guide{n}", "last_name": "T1", "email": f"test_t1guide{n}_{RUN}@example.com",
                                         "phone": "+27 60 000 3333", "password": "Testpass2026", "terms_version": "1.0", "accept_terms": True,
                                         "popia_consent": True, "languages": ["English"],
                                         "bank": {"bank_name": "FNB", "account_number": "1234567890", "account_name": "TEST"}})
    assert r.status_code == 200, r.text
    u = r.json()["user"]
    CREATED["users"].append(u["id"]); dump()
    assert u["status"] == "PENDING_VERIFICATION"
    return s, u


def test_guide_signup_pending_docs_private_and_activate():
    a = S["admin"]
    guides = []
    for n in (1, 2):
        s, u = _guide(n)
        d = s.get(API + "/documents").json()
        assert len(d["missing"]) == len(d["required"]) > 0
        for t in d["required"]:
            up = s.post(API + "/documents", data={"doc_type": t, "expires_at": "2029-01-01"}, files={"file": ("doc.pdf", b"%PDF-1.4 TEST", "application/pdf")})
            assert up.status_code == 200, up.text
        assert s.get(API + "/documents").json()["missing"] == []
        guides.append((s, u))
    s1, u1 = guides[0]
    did = s1.get(API + "/documents").json()["documents"][0]["id"]
    own = s1.get(API + f"/documents/{did}/file")
    assert own.status_code == 200 and own.content.startswith(b"%PDF")
    assert guides[1][0].get(API + f"/documents/{did}/file").status_code == 404
    assert S["tt"][0].get(API + f"/documents/{did}/file").status_code in (401, 404)
    assert requests.get(API + f"/documents/{did}/file").status_code == 401
    assert a.get(API + f"/documents/{did}/file").status_code == 200
    ver = a.get(API + "/admin/verification").json()
    for s, u in guides:
        for x in [x for x in ver["documents"] if x["user_id"] == u["id"]]:
            assert post(a, f"/admin/documents/{x['id']}/decide", json={"approve": True}).status_code == 200
        assert post(a, f"/admin/users/{u['id']}/status", json={"status": "ACTIVE", "reason": "TEST verified"}).status_code == 200
    S["guides"] = guides


# ---------- tourist booking ----------
def test_booking_and_simulated_payment():
    s, r = login(*TOURIST)
    assert r.status_code == 200, r.text
    S["tour"] = s
    cat = lambda c: requests.get(API + f"/catalog?category={c}").json()
    tr = next(l for l in cat("TRANSPORT") if l["seats_max"] >= 4)
    acc = random.choice(cat("ACCOMMODATION"))
    adv = cat("ADVENTURE")[0]
    items = [{"listing_id": tr["id"]}, {"listing_id": acc["id"]}, {"listing_id": adv["id"]}]
    start = (date.today() + timedelta(days=120 + RUN % 300)).isoformat()
    q = requests.post(API + "/quote", json={"guests": 4, "days": 2, "start_date": start, "items": items}).json()
    assert q["issues"] == [] and q["total_cents"] == q["base_cents"] + round(q["base_cents"] * 0.11)
    body = {"guests": 4, "days": 2, "start_date": start, "items": items, "pairs": 1,
            "arrival": {"mode": "ROAD", "date": start, "time": "10:00", "place": "TEST N2 Port Shepstone"},
            "guest_names": ["TEST_A One", "TEST_B Two", "TEST_C Three", "TEST_D Four"]}
    b = post(s, "/bookings", json=body)
    assert b.status_code == 200, b.text
    ref = b.json()["ref"]
    CREATED["bookings"].append(ref); dump()
    # same accommodation same dates should clash for another tourist while hold is active
    q2 = requests.post(API + "/quote", json={"guests": 4, "days": 2, "start_date": start, "items": items}).json()
    assert any("booked on your dates" in i for i in q2["issues"])
    init = post(s, f"/payments/initialize/{ref}")
    assert init.status_code == 200 and init.json()["simulated"] is True
    assert post(s, f"/payments/sim/{ref}/pay").json()["ok"] is True
    d = s.get(API + f"/bookings/{ref}").json()
    assert d["status"] == "PAID" and d["quote"]["total_cents"] == q["total_cents"] and len(d["timeline"]) >= 2
    pv = s.get(API + f"/bookings/{ref}/cancel-preview").json()
    assert pv["open"] and 0 < pv["refund_cents"] < pv["total_cents"]
    pdf = s.get(API + f"/bookings/{ref}/receipt.pdf")
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"
    S["ref"] = ref
    # another tourist cannot read it
    assert S["tt"][0].get(API + f"/bookings/{ref}").status_code in (401, 404)


def test_gig_atomic_accept_and_my_gig():
    (s1, u1), (s2, u2) = S["guides"]
    board = s1.get(API + "/crew/gigs").json()
    mine = [g for g in board if g["booking_ref"] == S["ref"]]
    assert len(mine) == 1 and mine[0]["ineligible_reason"] is None, board
    gid = mine[0]["id"]
    res = {}
    def go(k, s):
        res[k] = s.post(API + f"/crew/gigs/{gid}/accept").status_code
    ts = [threading.Thread(target=go, args=(1, s1)), threading.Thread(target=go, args=(2, s2))]
    [t.start() for t in ts]; [t.join() for t in ts]
    assert sorted(res.values()) in ([200, 409], [200, 400]), res
    winner = s1 if res[1] == 200 else s2
    mg = winner.get(API + "/crew/my-gig").json()
    assert mg["booking"]["ref"] == S["ref"] and mg["tourist"]["phone"]
    assert post(winner, f"/crew/gigs/{gid}/arrived").status_code == 200
    S["winner"] = winner


def test_operator_assign_and_price_request():
    s, r = login(*OPER)
    assert r.status_code == 200, r.text
    home = s.get(API + "/operator/home").json()
    S["ophome"] = home
    fl = s.get(API + "/operator/fleet").json()
    d = next(x for x in fl["drivers"] if x["status"] == "VERIFIED")
    v = next(x for x in fl["vehicles"] if x["status"] == "VERIFIED")
    assert any(b["ref"] == S["ref"] for b in home["bookings"]), "booking not visible to transport operator"
    asg = post(s, f"/operator/bookings/{S['ref']}/assign", json={"driver_id": d["id"], "vehicle_id": v["id"]})
    assert asg.status_code == 200, asg.text
    assert S["tour"].get(API + f"/bookings/{S['ref']}").json()["transport"]["driver"] == d["name"]
    lst = home["listings"][0]
    pr = post(s, "/operator/price-requests", json={"listing_id": lst["id"], "new_price_rands": lst["price_cents"] // 100 + 1, "reason": "TEST_t1"})
    assert pr.status_code == 200
    a = S["admin"]
    p = [x for x in a.get(API + "/admin/list/price-requests").json() if x["listing_id"] == lst["id"] and x["status"] == "PENDING"][0]
    assert post(a, f"/admin/price-requests/{p['id']}/decide", json={"approve": False, "reason": "TEST reject"}).status_code == 200
    assert next(l for l in requests.get(API + "/catalog?category=TRANSPORT").json() if l["id"] == lst["id"])["price_cents"] == lst["price_cents"]
    S["oper"] = (s, d, v)


def test_admin_lists_csv_jobs_users():
    a = S["admin"]
    ov = a.get(API + "/admin/overview").json()
    assert ov["bookings_paid"] >= 1 and "people" in ov
    for w in ["bookings", "gigs", "ledger", "audit", "outbox", "popia", "consents"]:
        r = a.get(API + f"/admin/list/{w}")
        assert r.status_code == 200 and isinstance(r.json(), list), w
    assert a.get(API + "/admin/list/users").status_code == 404
    c = a.get(API + "/admin/export/ledger.csv")
    assert c.status_code == 200 and "booking_ref" in c.text.splitlines()[0]
    assert post(a, "/admin/jobs/run").status_code == 200
    tu = S["tt"][1]
    assert post(a, f"/admin/users/{tu['id']}/warning", json={"text": "TEST_ warning t1"}).status_code == 200
    assert post(a, f"/admin/users/{tu['id']}/reset-password", json={"temp_password": "Temppass2026"}).status_code == 200
    s2, lr = login(tu["email"], "Temppass2026")
    assert lr.status_code == 200 and lr.json()["user"]["must_change_password"] is True
    assert post(s2, "/auth/change-password", json={"current": "Temppass2026", "new": "Testpass2027"}).status_code == 200
    S["tt"] = (s2, tu)
    assert post(a, f"/admin/users/{tu['id']}/status", json={"status": "PAUSED", "reason": "TEST"}).status_code == 200
    assert s2.get(API + "/bookings").status_code == 403
    assert post(a, f"/admin/users/{tu['id']}/status", json={"status": "ACTIVE", "reason": "TEST"}).status_code == 200
    # non-admin blocked
    assert S["tour"].get(API + "/admin/overview").status_code == 403


def test_popia_export_and_request_resolve():
    s, u = S["tt"]
    ex = s.get(API + "/me/export")
    assert ex.status_code == 200 and ex.json()["profile"]["email"] == u["email"]
    assert post(s, "/me/data-requests", json={"kind": "ACCESS", "detail": "TEST_"}).status_code == 200
    req = s.get(API + "/me/data-requests").json()[0]
    assert post(S["admin"], f"/admin/popia/{req['id']}/resolve", json={"approve": True, "reason": "TEST done"}).status_code == 200
    assert s.get(API + "/me/data-requests").json()[0]["status"] == "DONE"


def test_cancel_booking():
    s, ref = S["tour"], S["ref"]
    pv = s.get(API + f"/bookings/{ref}/cancel-preview").json()
    c = post(s, f"/bookings/{ref}/cancel")
    assert c.status_code == 200 and c.json()["refund_cents"] == pv["refund_cents"]
    assert s.get(API + f"/bookings/{ref}").json()["status"] == "CANCELLED"
