import hashlib
import json
import os
import random

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from typing import List

from core import db, ip_hash, rate_limit, iso

r = APIRouter(prefix="/api")
NO_ID = {"_id": 0}
COMMUNITY = "Port St. Johns"
COMMUNITY_ABOUT = ("Port St. Johns is a coastal town on the Wild Coast in South Africa's Eastern Cape province, sitting at the mouth of the "
                   "Umzimvubu River between Mount Thesiger and Mount Sullivan. Known for dramatic cliffs, beaches, rivers and fishing, it is the "
                   "main town of the Port St. Johns Local Municipality.")
TOWNS = {"Langebaan": (-33.0917, 18.0336), "Saldanha": (-33.0117, 17.9442), "St Helena": (-32.7583, 18.0272), "Vredenburg": (-32.9067, 17.99),
         "Hopefield": (-33.0636, 18.35), "Doringbaai": (-31.8167, 18.2333), "Paternoster": (-32.8133, 17.8936), "Elands Bay": (-32.3117, 18.3367),
         "Yzerfontein": (-33.3439, 18.1561), "Lambert's Bay": (-32.0864, 18.3097), "Velddrif": (-32.7814, 18.165), "Lutzville": (-31.5583, 18.35),
         "Darling": (-33.3786, 18.3814)}
LANGS = {"af": "Afrikaans", "zu": "isiZulu", "xh": "isiXhosa", "nr": "isiNdebele", "nso": "Sepedi", "st": "Sesotho", "tn": "Setswana",
         "ss": "siSwati", "ve": "Tshivenda", "ts": "Xitsonga", "sasl": "plain English for South African Sign Language interpreters"}


def coords_for(address, seed):
    for town, (lat, lng) in TOWNS.items():
        if town.lower() in address.lower():
            rng = random.Random(seed)
            return lat + rng.uniform(-0.008, 0.008), lng + rng.uniform(-0.008, 0.008)
    return None, None


async def migrate():
    old = "Port Shepstone"
    for c in ("users", "operators", "listings", "bookings", "gigs"):
        await db[c].update_many({"community": old}, {"$set": {"community": COMMUNITY}})
    await db.communities.update_many({"name": old}, {"$set": {"name": COMMUNITY, "province": "Eastern Cape", "about": COMMUNITY_ABOUT}})
    async for o in db.operators.find({"lat": {"$exists": False}}, NO_ID):
        lat, lng = coords_for(o.get("address", ""), o["id"])
        await db.operators.update_one({"id": o["id"]}, {"$set": {"lat": lat, "lng": lng}})


@r.get("/community")
async def community():
    return {"name": COMMUNITY, "province": "Eastern Cape", "about": COMMUNITY_ABOUT}


@r.get("/map")
async def map_points():
    out = []
    async for o in db.operators.find({"status": "ACTIVE", "lat": {"$ne": None}}, {"_id": 0, "phone_enc": 0}):
        lst = await db.listings.find_one({"operator_id": o["id"], "status": "ACTIVE"}, NO_ID)
        out.append({"id": o["id"], "name": o["name"], "category": o["category"], "lat": o["lat"], "lng": o["lng"], "address": o["address"],
                    "image": o.get("image"), "summary": o.get("summary") or o.get("description"), "price_cents": lst["price_cents"] if lst else None,
                    "unit": lst["unit"] if lst else None})
    return out


@r.get("/impact")
async def impact():
    rows = await db.ledger.find({"status": {"$in": ["SCHEDULED", "PAID"]}}, NO_ID).to_list(10000)
    by = lambda parties: sum(e["amount_cents"] for e in rows if e["party"] in parties)
    paid = await db.bookings.find({"status": {"$in": ["PAID", "COMPLETED"]}}, NO_ID).to_list(5000)
    crew_ids = {e["party_id"] for e in rows if e["party"] in ("GUIDE", "SECURITY") and e.get("party_id")}
    op_users = {e["party_id"] for e in rows if e["party"] == "OPERATOR"}
    cats = {}
    for e in rows:
        if e["party"] == "OPERATOR":
            op = await db.operators.find_one({"user_id": e["party_id"]}, NO_ID)
            cats[op["category"]] = cats.get(op["category"], 0) + e["amount_cents"]
    base = await db.revenue.find({}, NO_ID).to_list(100)
    baseline_month = sum(sum(b["months"]) / len(b["months"]) for b in base) if base else 0
    return {"community": COMMUNITY, "generated_at": iso(), "bookings": len(paid), "tourists": sum(b["guests"] for b in paid),
            "local_income_cents": by(("OPERATOR", "GUIDE", "SECURITY")), "operator_income_cents": by(("OPERATOR",)),
            "crew_income_cents": by(("GUIDE", "SECURITY")), "gigs_filled": await db.gigs.count_documents({"holder_id": {"$ne": None}}),
            "crew_earning": len(crew_ids), "operators_earning": len(op_users),
            "operators_listed": await db.operators.count_documents({"status": "ACTIVE"}),
            "verified_crew": await db.users.count_documents({"role": {"$in": ["GUIDE", "SECURITY"]}, "status": "ACTIVE"}),
            "drivers": await db.drivers.count_documents({"status": "VERIFIED"}),
            "income_by_category": cats, "baseline_monthly_cents": round(baseline_month),
            "commission_cents": sum(b["quote"]["commission_cents"] for b in paid)}


class TranslateIn(BaseModel):
    lang: str
    texts: List[str] = Field(max_length=120)


@r.post("/translate")
async def translate(body: TranslateIn, request: Request):
    if body.lang not in LANGS:
        raise HTTPException(400, "Unknown language")
    rate_limit(f"tr:{ip_hash(request)}", 40)
    texts = [t[:600] for t in body.texts]
    keys = [hashlib.sha256(f"{body.lang}|{t}".encode()).hexdigest() for t in texts]
    cached = {d["key"]: d["out"] async for d in db.translations.find({"key": {"$in": keys}}, NO_ID)}
    todo = [(k, t) for k, t in zip(keys, texts) if k not in cached]
    if todo:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
        chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"tr-{keys[0][:10]}",
                       system_message=f"You translate website text for a South African community tourism app into {LANGS[body.lang]}. "
                                      "Keep names of people, places, businesses, prices like R1,850.00, booking references and numbers unchanged. "
                                      "Reply with only a JSON array of strings, same length and order as the input.").with_model("openai", "gpt-5.4")
        try:
            raw = await chat.send_message(UserMessage(text=json.dumps([t for _, t in todo], ensure_ascii=False)))
            out = json.loads(raw[raw.index("["): raw.rindex("]") + 1])
            if len(out) != len(todo):
                raise ValueError
        except Exception:
            raise HTTPException(502, "Translation is not available right now.")
        for (k, _), o in zip(todo, out):
            cached[k] = str(o)
            await db.translations.update_one({"key": k}, {"$set": {"key": k, "out": str(o)}}, upsert=True)
    return {"texts": [cached[k] for k in keys]}
