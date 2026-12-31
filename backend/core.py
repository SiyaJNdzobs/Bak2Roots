import asyncio
import base64
import os
import smtplib
import ssl
import uuid
import hashlib
import time
from datetime import datetime, timezone, timedelta
from email.message import EmailMessage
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


def _send_smtp_sync(host, port, user, password, sender, to, subject, body, attachments=None):
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    for fname, data, mime in (attachments or []):
        maintype, _, subtype = (mime or "application/pdf").partition("/")
        msg.add_attachment(data, maintype=maintype, subtype=subtype or "octet-stream", filename=fname)
    if int(port) == 465:
        with smtplib.SMTP_SSL(host, int(port), timeout=15, context=ssl.create_default_context()) as s:
            s.login(user, password)
            s.send_message(msg)
    else:
        with smtplib.SMTP(host, int(port), timeout=15) as s:
            s.starttls(context=ssl.create_default_context())
            s.login(user, password)
            s.send_message(msg)


async def send_email(to, subject, body, attachments=None):
    smtp_user = (os.environ.get("SMTP_USER") or os.environ.get("GMAIL_USER") or "").strip()
    smtp_pass = (os.environ.get("SMTP_APP_PASSWORD") or os.environ.get("SMTP_PASSWORD") or os.environ.get("GMAIL_APP_PASSWORD") or "").replace(" ", "").strip()
    smtp_host = (os.environ.get("SMTP_HOST") or "smtp.gmail.com").strip()
    smtp_port = (os.environ.get("SMTP_PORT") or "465").strip()
    key = (os.environ.get("EMAIL_API_KEY") or os.environ.get("RESEND_API_KEY") or "").strip()
    resend_sender = (os.environ.get("EMAIL_FROM") or os.environ.get("RESEND_FROM") or "").strip() or "Bak2Roots <onboarding@resend.dev>"
    fallback_to = (os.environ.get("EMAIL_FALLBACK_TO") or "").strip()
    status = "QUEUED"
    error = ""
    resend_att = [
        {"filename": fn, "content": base64.b64encode(data).decode("ascii")}
        for fn, data, _ in (attachments or [])
    ]

    # 1. Prefer SMTP (e.g. Gmail App Password) — delivers to ANY email address with no custom domain required.
    if smtp_user and smtp_pass:
        smtp_sender = (os.environ.get("SMTP_FROM") or os.environ.get("EMAIL_FROM") or "").strip() or f"Bak2Roots <{smtp_user}>"
        try:
            await asyncio.to_thread(_send_smtp_sync, smtp_host, smtp_port, smtp_user, smtp_pass, smtp_sender, to, subject, body, attachments)
            status = "SENT"
        except Exception as ex:
            status = "FAILED"
            error = f"SMTP error: {str(ex)[:180]}"
    # 2. Otherwise use Resend API (needs a verified domain in EMAIL_FROM to send beyond your own Resend account email).
    elif key:
        try:
            payload = {"from": resend_sender, "to": [to], "subject": subject, "text": body}
            if resend_att:
                payload["attachments"] = resend_att
            async with httpx.AsyncClient(timeout=15) as c:
                r = await c.post("https://api.resend.com/emails",
                                 headers={"Authorization": f"Bearer {key}"},
                                 json=payload)
                if r.status_code < 300:
                    status = "SENT"
                elif r.status_code == 403 and "only send testing emails" in r.text and fallback_to and fallback_to.lower() != to.lower():
                    fb_payload = {
                        "from": resend_sender, "to": [fallback_to],
                        "subject": f"{subject} [For: {to}]",
                        "text": f"Original recipient: {to}\n\n{body}",
                    }
                    if resend_att:
                        fb_payload["attachments"] = resend_att
                    r2 = await c.post("https://api.resend.com/emails",
                                      headers={"Authorization": f"Bearer {key}"},
                                      json=fb_payload)
                    if r2.status_code < 300:
                        status = "SENT"
                        error = f"Delivered to fallback {fallback_to} (original: {to}). Add SMTP_USER + SMTP_APP_PASSWORD or verify a Resend domain for direct delivery."
                    else:
                        status = f"FAILED {r2.status_code}"
                        error = r2.text[:200]
                elif r.status_code == 403 and "only send testing emails" in r.text:
                    status = "FAILED 403"
                    error = "Resend sandbox only emails your own address. Verify a domain at resend.com/domains OR set SMTP_USER + SMTP_APP_PASSWORD (Gmail) in Render to email everyone."
                else:
                    status = f"FAILED {r.status_code}"
                    error = r.text[:200]
        except httpx.HTTPError as ex:
            status = "FAILED"
            error = str(ex)[:200]
    else:
        error = "Set SMTP_USER + SMTP_APP_PASSWORD (Gmail) or EMAIL_API_KEY + verified EMAIL_FROM (Resend) in Render."
    await db.outbox.insert_one({"id": new_id(), "channel": "EMAIL", "to": to, "subject": subject,
                                "body": body, "attachments": [fn for fn, _, _ in (attachments or [])],
                                "status": status, "error": error, "at": iso()})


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


async def notify(user, title, body, link="", channels=("inapp", "email", "whatsapp"), attachments=None):
    if "inapp" in channels:
        await db.notifications.insert_one({"id": new_id(), "user_id": user["id"], "title": title, "body": body,
                                           "link": link, "read": False, "at": iso()})
    if "email" in channels:
        await send_email(user["email"], f"Bak2Roots: {title}", body, attachments=attachments)
    if "whatsapp" in channels:
        await send_whatsapp(dec(user.get("phone_enc")), f"Bak2Roots: {title}. {body}")


async def notify_admins(title, body, link="/admin"):
    async for a in db.users.find({"role": "ADMIN", "status": "ACTIVE"}, {"_id": 0}):
        await notify(a, title, body, link, channels=("inapp", "email"))


def ip_hash(request):
    fwd = request.headers.get("x-forwarded-for", "")
    ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "")
    return hashlib.sha256((ip + JWT_SECRET[:8]).encode()).hexdigest()[:16]
