import os
import uuid
import hashlib
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path

import httpx
import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from cryptography.fernet import Fernet, InvalidToken
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, Request
from motor.motor_asyncio import AsyncIOMotorClient

load_dotenv(Path(__file__).parent / ".env")

client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]
JWT_SECRET = os.environ["JWT_SECRET"]
fernet = Fernet(os.environ["FIELD_ENCRYPTION_KEY"].encode())
ph = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)
COOKIE = "b2r_session"
ROLES = ["TOURIST", "GUIDE", "SECURITY", "OPERATOR", "ADMIN"]
EMERGENCY = {"police": "10111", "ambulance": "10177", "bak2roots": "+27 39 000 0100"}


def now():
    return datetime.now(timezone.utc)


def iso(dt=None):
    return (dt or now()).isoformat()


def parse(s):
    return datetime.fromisoformat(s)


def new_id():
    return uuid.uuid4().hex


def enc(v):
    return fernet.encrypt(v.encode()).decode() if v else ""


def dec(v):
    if not v:
        return ""
    try:
        return fernet.decrypt(v.encode()).decode()
    except InvalidToken:
        return ""


def hash_pw(p):
    return ph.hash(p)


def verify_pw(h, p):
    try:
        return ph.verify(h, p)
    except (VerifyMismatchError, Exception):
        return False


def check_pw_policy(p):
    if len(p) < 10 or not any(c.isdigit() for c in p) or not any(c.isalpha() for c in p):
        raise HTTPException(400, "Password must be at least 10 characters with letters and numbers.")


def make_token(user):
    payload = {"sub": user["id"], "role": user["role"], "sv": user.get("session_version", 0),
               "exp": now() + timedelta(hours=8)}
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


_hits = {}


def rate_limit(key, limit, window=60):
    t = time.time()
    arr = [x for x in _hits.get(key, []) if t - x < window]
    if len(arr) >= limit:
        raise HTTPException(429, "Too many attempts. Please wait a minute and try again.")
    arr.append(t)
    _hits[key] = arr


def public_user(u):
    return {"id": u["id"], "email": u["email"], "role": u["role"], "first_name": u["first_name"],
            "last_name": u["last_name"], "status": u["status"], "admin_level": u.get("admin_level"),
            "must_change_password": u.get("must_change_password", False), "phone": dec(u.get("phone_enc")),
            "gender": u.get("gender"), "community": u.get("community"), "languages": u.get("languages", []),
            "bio": u.get("bio", ""), "preferences": u.get("preferences", []), "operator_id": u.get("operator_id"),
            "recipient_verified": u.get("recipient_verified", False)}


async def current_user(request: Request):
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Please log in.")
    try:
        data = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Your session has ended. Please log in again.")
    u = await db.users.find_one({"id": data["sub"]}, {"_id": 0})
    if not u or u.get("session_version", 0) != data.get("sv") or u["status"] in ("SUSPENDED", "ANONYMISED"):
        raise HTTPException(401, "Please log in again.")
    return u


def role(*allowed, allow_pending=False):
    async def dep(request: Request, u=Depends(current_user)):
        if u["role"] not in allowed:
            raise HTTPException(403, "You do not have access to this page.")
        if u.get("must_change_password") and not request.url.path.endswith("/auth/change-password"):
            raise HTTPException(428, "Please change your password first.")
        if not allow_pending and u["role"] != "ADMIN" and u["status"] != "ACTIVE":
            raise HTTPException(403, f"Your account is {u['status'].lower().replace('_', ' ')}.")
        return u
    return dep


async def audit(actor, action, target="", detail=""):
    await db.audit.insert_one({"id": new_id(), "actor_id": actor["id"] if actor else "system",
                               "actor": f"{actor['first_name']} {actor['last_name']}" if actor else "System",
                               "action": action, "target": target, "detail": detail, "at": iso()})


async def send_email(to, subject, body):
    key = (os.environ.get("EMAIL_API_KEY") or os.environ.get("RESEND_API_KEY") or "").strip()
    sender = (os.environ.get("EMAIL_FROM") or os.environ.get("RESEND_FROM") or "").strip() or "Bak2Roots <onboarding@resend.dev>"
    status = "QUEUED"
    error = ""
    if key:
        try:
            async with httpx.AsyncClient(timeout=10) as c:
                r = await c.post("https://api.resend.com/emails",
                                 headers={"Authorization": f"Bearer {key}"},
                                 json={"from": sender, "to": [to], "subject": subject, "text": body})
            if r.status_code < 300:
                status = "SENT"
            else:
                status = f"FAILED {r.status_code}"
                error = r.text[:200]
        except httpx.HTTPError as ex:
            status = "FAILED"
            error = str(ex)[:200]
    else:
        error = "Missing EMAIL_API_KEY / RESEND_API_KEY in Render environment"
    await db.outbox.insert_one({"id": new_id(), "channel": "EMAIL", "to": to, "subject": subject,
                                "body": body, "status": status, "error": error, "at": iso()})


def _wa_digits(phone):
    digits = "".join(ch for ch in (phone or "") if ch.isdigit())
    if digits.startswith("0") and len(digits) == 10:
        return "27" + digits[1:]
    return digits


async def send_whatsapp(phone, body):
    pid = (os.environ.get("WHATSAPP_PHONE_NUMBER_ID") or os.environ.get("META_PHONE_NUMBER_ID") or "").strip()
    tok = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or os.environ.get("WHATSAPP_TOKEN") or os.environ.get("META_ACCESS_TOKEN") or "").strip()
    status = "QUEUED"
    error = ""
    to_digits = _wa_digits(phone)
    if pid and tok and to_digits:
        try:
            async with httpx.AsyncClient(timeout=10) as c:
                r = await c.post(f"https://graph.facebook.com/v20.0/{pid}/messages",
                                 headers={"Authorization": f"Bearer {tok}"},
                                 json={"messaging_product": "whatsapp", "to": to_digits,
                                       "type": "text", "text": {"body": body}})
            if r.status_code < 300:
                status = "SENT"
            else:
                status = f"FAILED {r.status_code}"
                error = r.text[:200]
        except httpx.HTTPError as ex:
            status = "FAILED"
            error = str(ex)[:200]
    elif not pid or not tok:
        error = "Missing WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ACCESS_TOKEN in Render environment"
    elif not to_digits:
        error = "No recipient phone number"
    masked = phone[:-4].rstrip()[:6] + " ••• " + phone[-4:] if phone else ""
    await db.outbox.insert_one({"id": new_id(), "channel": "WHATSAPP", "to": masked, "subject": "",
                                "body": body, "status": status, "error": error, "at": iso()})


async def notify(user, title, body, link="", channels=("inapp", "email", "whatsapp")):
    if "inapp" in channels:
        await db.notifications.insert_one({"id": new_id(), "user_id": user["id"], "title": title, "body": body,
                                           "link": link, "read": False, "at": iso()})
    if "email" in channels:
        await send_email(user["email"], f"Bak2Roots: {title}", body)
    if "whatsapp" in channels:
        await send_whatsapp(dec(user.get("phone_enc")), f"Bak2Roots: {title}. {body}")


async def notify_admins(title, body, link="/admin"):
    async for a in db.users.find({"role": "ADMIN", "status": "ACTIVE"}, {"_id": 0}):
        await notify(a, title, body, link, channels=("inapp", "email"))


def ip_hash(request):
    fwd = request.headers.get("x-forwarded-for", "")
    ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "")
    return hashlib.sha256((ip + JWT_SECRET[:8]).encode()).hexdigest()[:16]
