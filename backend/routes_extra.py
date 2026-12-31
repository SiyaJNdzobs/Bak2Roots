import hashlib
import math
import os
import random
import re
from urllib.parse import quote_plus

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from typing import List, Optional

from core import db, ip_hash, rate_limit, iso, new_id, role, audit

r = APIRouter(prefix="/api")
NO_ID = {"_id": 0}
ADMIN = role("ADMIN")

COMMUNITY = "Port Shepstone"
COMMUNITY_PROVINCE = "KwaZulu-Natal"
COMMUNITY_LAT = -30.7411
COMMUNITY_LNG = 30.4547
COMMUNITY_RADIUS_KM = 45.0
DEFAULT_TIER2_WA_GROUP_URL = "https://chat.whatsapp.com/FoEpXj6zNPY3seETI4VgzC?s=sh&p=i&iam=2"
DEFAULT_TIER2_FORWARD_PHONE = "0672598417"
COMMUNITY_ABOUT = (
    "Port Shepstone is a vibrant coastal town on the Hibiscus Coast of KwaZulu-Natal, South Africa, "
    "at the mouth of the uMzimkhulu River. It serves as the gateway to beaches, river gorges, heritage "
    "routes, local kitchens and community-led experiences across the Ray Nkonyeni Municipality."
)

TOWNS = {
    "Langebaan": (-33.0917, 18.0336), "Saldanha": (-33.0117, 17.9442), "St Helena": (-32.7583, 18.0272),
    "Vredenburg": (-32.9067, 17.99), "Hopefield": (-33.0636, 18.35), "Doringbaai": (-31.8167, 18.2333),
    "Paternoster": (-32.8133, 17.8936), "Elands Bay": (-32.3117, 18.3367), "Yzerfontein": (-33.3439, 18.1561),
    "Lambert's Bay": (-32.0864, 18.3097), "Velddrif": (-32.7814, 18.165), "Lutzville": (-31.5583, 18.35),
    "Darling": (-33.3786, 18.3814), "Port Shepstone": (-30.7411, 30.4547), "Margate": (-30.8639, 30.3706),
    "Hibberdene": (-30.5736, 30.5681), "Shelly Beach": (-30.8065, 30.4098), "Umtentweni": (-30.7136, 30.4717),
    "Uvongo": (-30.8318, 30.3911), "Southbroom": (-30.9167, 30.3333),
}

LANGS = {
    "af": "Afrikaans", "zu": "isiZulu", "xh": "isiXhosa", "nr": "isiNdebele", "nso": "Sepedi",
    "st": "Sesotho", "tn": "Setswana", "ss": "siSwati", "ve": "Tshivenda", "ts": "Xitsonga",
    "sasl": "plain English for South African Sign Language interpreters",
}

CAT_REQUIREMENTS = {
    "TRANSPORT": "Be at the pickup point 10 minutes early. Driver confirms vehicle registration on WhatsApp.",
    "ACCOMMODATION": "Check-in from 14:00, check-out by 10:00. Bring ID/passport for check-in (no copies stored online).",
    "ADVENTURE": "Wear closed walking shoes, sun protection and light layers. Safety briefing included on arrival.",
    "CULTURAL": "Respectful attire recommended. Carry small cash (R50-R200) for optional community crafts and stalls.",
    "ENTERTAINMENT": "Arrive 15 minutes before the set starts. Outdoor/seated community venue.",
    "DINING": "Share dietary requirements with your guide 24 hours before the meal. Drinks may be paid by card or cash.",
    "NIGHTLIFE": "Security escort stays with the group throughout. Carry a small cash tip or card for extra drinks.",
}

OP_IMAGES = {
    "TRANSPORT": [
        "https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?w=600&q=75",
        "https://images.unsplash.com/photo-1570125909232-eb263c188f7e?w=600&q=75",
        "https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=600&q=75",
        "https://images.unsplash.com/photo-1557223562-6c77ef16210f?w=600&q=75",
    ],
    "ACCOMMODATION": [
        "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&q=75",
        "https://images.unsplash.com/photo-1582719508461-905c673771fd?w=600&q=75",
        "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=600&q=75",
        "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=600&q=75",
    ],
    "ADVENTURE": [
        "https://images.unsplash.com/photo-1551632811-561732d1e306?w=600&q=75",
        "https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=600&q=75",
        "https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=600&q=75",
        "https://images.unsplash.com/photo-1533587851505-d119e13fa0d7?w=600&q=75",
        "https://images.unsplash.com/photo-1501785888041-af3ef285b470?w=600&q=75",
    ],
    "CULTURAL": [
        "https://images.unsplash.com/photo-1516026672322-bc52d61a55d5?w=600&q=75",
        "https://images.unsplash.com/photo-1547471080-7cc2caa01a7e?w=600&q=75",
        "https://images.unsplash.com/photo-1523805009345-7448845a9e53?w=600&q=75",
    ],
    "ENTERTAINMENT": [
        "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&q=75",
        "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&q=75",
        "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=600&q=75",
        "https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=600&q=75",
        "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=600&q=75",
        "https://images.unsplash.com/photo-1459749411175-04bf5292ceea?w=600&q=75",
    ],
    "DINING": [
        "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=600&q=75",
        "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=600&q=75",
    ],
    "NIGHTLIFE": [
        "https://images.unsplash.com/photo-1514933651103-005eec06c04b?w=600&q=75",
        "https://images.unsplash.com/photo-1566417713940-fe7c737a9724?w=600&q=75",
        "https://images.unsplash.com/photo-1572116469696-31de0f17cc34?w=600&q=75",
    ],
}


def image_for(category, seed_key=""):
    imgs = OP_IMAGES.get(category) or OP_IMAGES["CULTURAL"]
    idx = int(hashlib.md5(str(seed_key).encode()).hexdigest()[:6], 16) % len(imgs)
    return imgs[idx]


def directions_url_for(address="", lat=None, lng=None):
    if lat is not None and lng is not None:
        return f"https://www.google.com/maps/dir/?api=1&destination={lat:.6f},{lng:.6f}"
    if address:
        return f"https://www.google.com/maps/dir/?api=1&destination={quote_plus(address)}"
    return ""


def route_url_for(stops):
    """Build a multi-stop Google Maps Directions URL from ordered stop dicts."""
    pts = []
    for s in stops:
        if s.get("lat") is not None and s.get("lng") is not None:
            pts.append(f"{s['lat']:.6f},{s['lng']:.6f}")
        elif s.get("address"):
            pts.append(s["address"])
    # Deduplicate consecutive identical points while preserving order
    ordered = []
    for p in pts:
        if not ordered or ordered[-1] != p:
            ordered.append(p)
    if not ordered:
        return ""
    if len(ordered) == 1:
        return f"https://www.google.com/maps/dir/?api=1&destination={quote_plus(ordered[0])}"
    origin = quote_plus(ordered[0])
    destination = quote_plus(ordered[-1])
    if len(ordered) == 2:
        return f"https://www.google.com/maps/dir/?api=1&origin={origin}&destination={destination}&travelmode=driving"
    waypoints = "|".join(quote_plus(p) for p in ordered[1:-1][:20])
    return f"https://www.google.com/maps/dir/?api=1&origin={origin}&destination={destination}&waypoints={waypoints}&travelmode=driving"


def coords_for(address, seed):
    for town, (lat, lng) in TOWNS.items():
        if town.lower() in (address or "").lower():
            rng = random.Random(seed)
            return lat + rng.uniform(-0.008, 0.008), lng + rng.uniform(-0.008, 0.008)
    return None, None


def haversine_km(lat1, lng1, lat2, lng2):
    R = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


async def geocode_address(address):
    """Geocode via Google Maps Geocoding API (if GOOGLE_MAPS_API_KEY set) else OpenStreetMap Nominatim."""
    gkey = (os.environ.get("GOOGLE_MAPS_API_KEY") or "").strip()
    query = address if "south africa" in address.lower() else f"{address}, South Africa"
    async with httpx.AsyncClient(timeout=10) as c:
        if gkey:
            res = await c.get(
                "https://maps.googleapis.com/maps/api/geocode/json",
                params={"address": query, "key": gkey, "region": "za"},
            )
            data = res.json()
            if data.get("status") == "OK" and data.get("results"):
                loc = data["results"][0]["geometry"]["location"]
                return float(loc["lat"]), float(loc["lng"]), data["results"][0].get("formatted_address", address)
            return None, None, ""
        res = await c.get(
            "https://nominatim.openstreetmap.org/search",
            params={"q": query, "format": "json", "limit": 1, "countrycodes": "za"},
            headers={"User-Agent": "Bak2Roots/1.0 (community-tourism-verification)"},
        )
        rows = res.json()
        if rows:
            return float(rows[0]["lat"]), float(rows[0]["lon"]), rows[0].get("display_name", address)
        return None, None, ""


async def verify_address_in_community(address, community_doc):
    """Verify an operator's business address falls within the chosen community boundary."""
    name = community_doc["name"]
    c_lat = community_doc.get("center_lat")
    c_lng = community_doc.get("center_lng")
    radius = float(community_doc.get("radius_km") or COMMUNITY_RADIUS_KM)
    if not address or len(address.strip()) < 6:
        return False, None, None, f"Please enter a full street address inside {name}."
    try:
        lat, lng, formatted = await geocode_address(address.strip())
    except Exception:
        # Geocoding service temporarily unreachable — fall back to strict community name match
        if name.lower() in address.lower():
            return True, c_lat, c_lng, address.strip()
        return False, None, None, f"We could not verify your address right now. Please include '{name}' and try again."
    if lat is None or lng is None:
        return False, None, None, f"We could not locate this address on Google Maps. Enter a real street address inside {name} to continue."
    if c_lat is not None and c_lng is not None:
        dist = haversine_km(lat, lng, float(c_lat), float(c_lng))
        if dist > radius:
            return (
                False, None, None,
                f"This address is about {dist:.0f} km from {name}, outside the allowed {radius:.0f} km community area. Sign-up declined to keep the platform safe.",
            )
    return True, lat, lng, formatted or address.strip()


async def migrate():
    # 1. Standardize pilot community to Port Shepstone safely (avoid unique-index DuplicateKeyError)
    old_comm = "Port St. Johns"
    for c in ("users", "operators", "listings", "bookings", "gigs"):
        await db[c].update_many({"community": old_comm}, {"$set": {"community": COMMUNITY}})
    existing_ps = await db.communities.find_one({"name": COMMUNITY}, NO_ID)
    existing_old = await db.communities.find_one({"name": old_comm}, NO_ID)
    if existing_ps:
        if existing_old:
            await db.communities.delete_many({"name": old_comm})
        upd_comm = {
            "province": COMMUNITY_PROVINCE,
            "about": COMMUNITY_ABOUT,
            "center_lat": COMMUNITY_LAT,
            "center_lng": COMMUNITY_LNG,
            "radius_km": COMMUNITY_RADIUS_KM,
            "active": True,
        }
        if not existing_ps.get("whatsapp_group_url"):
            upd_comm["whatsapp_group_url"] = os.environ.get("TIER2_WHATSAPP_GROUP_URL") or DEFAULT_TIER2_WA_GROUP_URL
        if not existing_ps.get("forward_phone"):
            upd_comm["forward_phone"] = os.environ.get("TIER2_FORWARD_PHONE") or DEFAULT_TIER2_FORWARD_PHONE
        await db.communities.update_one({"name": COMMUNITY}, {"$set": upd_comm})
    elif existing_old:
        await db.communities.update_one(
            {"name": old_comm},
            {"$set": {
                "name": COMMUNITY,
                "province": COMMUNITY_PROVINCE,
                "about": COMMUNITY_ABOUT,
                "center_lat": COMMUNITY_LAT,
                "center_lng": COMMUNITY_LNG,
                "radius_km": COMMUNITY_RADIUS_KM,
                "whatsapp_group_url": existing_old.get("whatsapp_group_url") or os.environ.get("TIER2_WHATSAPP_GROUP_URL") or DEFAULT_TIER2_WA_GROUP_URL,
                "forward_phone": existing_old.get("forward_phone") or os.environ.get("TIER2_FORWARD_PHONE") or DEFAULT_TIER2_FORWARD_PHONE,
                "active": True,
            }},
        )
    else:
        await db.communities.insert_one({
            "id": new_id(), "name": COMMUNITY, "province": COMMUNITY_PROVINCE, "about": COMMUNITY_ABOUT,
            "center_lat": COMMUNITY_LAT, "center_lng": COMMUNITY_LNG, "radius_km": COMMUNITY_RADIUS_KM,
            "whatsapp_group_url": os.environ.get("TIER2_WHATSAPP_GROUP_URL") or DEFAULT_TIER2_WA_GROUP_URL,
            "forward_phone": os.environ.get("TIER2_FORWARD_PHONE") or DEFAULT_TIER2_FORWARD_PHONE,
            "active": True, "created_at": iso(),
        })

    # 2. Migrate any legacy @demo.bak2roots.co.za emails to @gmail.com (idempotent)
    async for u in db.users.find({"email": {"$regex": r"@demo\.bak2roots\.co\.za$"}}, {"_id": 0, "id": 1, "email": 1}):
        new_email = u["email"].replace("@demo.bak2roots.co.za", "@gmail.com")
        if not await db.users.find_one({"email": new_email}):
            await db.users.update_one({"id": u["id"]}, {"$set": {"email": new_email}})

    # 3. Backfill operator coordinates, images, and directions_url
    async for o in db.operators.find({}, NO_ID):
        upd = {}
        lat, lng = o.get("lat"), o.get("lng")
        if lat is None or lng is None:
            lat, lng = coords_for(o.get("address", ""), o["id"])
            if lat is not None:
                upd["lat"], upd["lng"] = lat, lng
        if not o.get("image"):
            upd["image"] = image_for(o["category"], o["name"])
        if not o.get("directions_url"):
            upd["directions_url"] = directions_url_for(o.get("address", ""), lat, lng)
        if upd:
            await db.operators.update_one({"id": o["id"]}, {"$set": upd})
            await db.listings.update_many({"operator_id": o["id"]}, {"$set": {k: v for k, v in upd.items() if k in ("image", "directions_url", "lat", "lng")}})


@r.get("/community")
async def community():
    c = await db.communities.find_one({"name": COMMUNITY}, NO_ID)
    return {
        "name": c["name"] if c else COMMUNITY,
        "province": c.get("province", COMMUNITY_PROVINCE) if c else COMMUNITY_PROVINCE,
        "about": c.get("about", COMMUNITY_ABOUT) if c else COMMUNITY_ABOUT,
    }


CAT_DURATION_MINS = {
    "TRANSPORT": 45,
    "ACCOMMODATION": 60,
    "ADVENTURE": 150,
    "CULTURAL": 150,
    "ENTERTAINMENT": 90,
    "DINING": 90,
    "NIGHTLIFE": 120,
}


def estimate_stop_times(stops, start_date, arrival_time="10:00", days=1):
    """Assign realistic estimated stop times across the trip days starting from arrival time."""
    from datetime import date, timedelta
    try:
        sd = date.fromisoformat(start_date)
    except Exception:
        sd = date.today()
    try:
        hh, mm = map(int, (arrival_time or "10:00").split(":")[:2])
    except Exception:
        hh, mm = 10, 0
    total_days = max(int(days or 1), 1)
    # Place transport/accommodation on day 1; spread experiences across days
    exp_idx = 0
    day_cursors = {d: (hh * 60 + mm if d == 0 else 9 * 60) for d in range(total_days)}
    out = []
    for s in stops:
        cat = s.get("category", "")
        if cat == "TRANSPORT":
            day_i = 0
            start_min = hh * 60 + mm
            end_min = start_min + CAT_DURATION_MINS["TRANSPORT"]
            day_cursors[0] = max(day_cursors[0], end_min + 15)
        elif cat == "ACCOMMODATION":
            day_i = 0
            start_min = max(day_cursors[0], 14 * 60)
            end_min = start_min + CAT_DURATION_MINS["ACCOMMODATION"]
            day_cursors[0] = max(day_cursors[0], end_min + 15)
        else:
            day_i = exp_idx % total_days
            exp_idx += 1
            if cat == "NIGHTLIFE":
                start_min = max(day_cursors[day_i], 19 * 60)
            elif cat == "DINING":
                start_min = max(day_cursors[day_i], 12 * 60 + 30)
            else:
                start_min = max(day_cursors[day_i], 9 * 60)
            end_min = start_min + CAT_DURATION_MINS.get(cat, 90)
            day_cursors[day_i] = end_min + 30
        d_str = (sd + timedelta(days=day_i)).isoformat()
        fmt_t = lambda m: f"{(m // 60) % 24:02d}:{m % 60:02d}"
        out.append({**s, "day_number": day_i + 1, "est_date": d_str, "est_time": f"{fmt_t(start_min)}-{fmt_t(end_min)}"})
    return out


DEFAULT_PUBLIC_URL = "https://bak2roots.onrender.com"


def _snapshot_url(ref):
    base = (os.environ.get("PUBLIC_APP_URL") or DEFAULT_PUBLIC_URL).strip().rstrip("/")
    return f"{base}/route/{ref}"


def build_tier2_route_message(b, stops, route_url, snapshot_url=""):
    """Clean, headed, privacy-safe route message for informal (Tier 2) operators: NO tourist name, phone, or personal details."""
    arr = b.get("arrival") or {}
    origin = "International visitors" if arr.get("mode") == "AIR" else "South African (domestic) visitors"
    community_name = b.get("community") or COMMUNITY
    days = int(b.get("days") or 1)
    ref = b.get("ref", "")
    snap = snapshot_url or (_snapshot_url(ref) if ref else "")
    lines = [
        f"*{community_name} Informal Operators*",
        "Route Notice (No Personal Guest Details)",
        "",
        "*TRIP SUMMARY*",
        f"• Ref: {ref}",
        f"• Dates: {b['start_date']} to {b['end_date']} ({days} day{'s' if days > 1 else ''})",
        f"• Visitors: {origin}",
        f"• Arrival: {arr.get('date', b['start_date'])} at {arr.get('time', '10:00')}",
        "",
        "*ESTIMATED STOPS & REQUIREMENTS*",
    ]
    for idx, s in enumerate(stops, 1):
        day_lbl = f"Day {s['day_number']}" if s.get("day_number") else ""
        time_lbl = s.get("est_time") or ""
        when = " • ".join(x for x in (day_lbl, time_lbl) if x)
        addr = s.get("address") or ""
        req = s.get("requirement") or CAT_REQUIREMENTS.get(s.get("category", ""), "")
        lines.append(f"\n*{idx}. {s['name']}*")
        if when:
            lines.append(f"   Time: {when}")
        if addr:
            lines.append(f"   Location: {addr}")
        if req:
            lines.append(f"   Req: {req}")
    if snap:
        lines.extend(["", "*ROUTE SNAPSHOT & DETAILS*", snap])
    if route_url:
        lines.extend(["", "*GOOGLE MAPS FULL ROUTE*", route_url])
    return "\n".join(lines)


@r.get("/route/{ref}")
async def public_route_snapshot(ref: str):
    """Privacy-safe public route snapshot for informal operators & WhatsApp sharing (ZERO guest PII)."""
    b = await db.bookings.find_one({"ref": ref.strip().upper()}, NO_ID)
    if not b or b.get("status") not in ("PAID", "COMPLETED"):
        raise HTTPException(404, "Route snapshot not found.")
    op_ids = [l["operator_id"] for l in (b.get("quote") or {}).get("lines", [])]
    ops = {o["id"]: o async for o in db.operators.find({"id": {"$in": op_ids}}, {"_id": 0, "id": 1, "address": 1, "image": 1, "lat": 1, "lng": 1, "directions_url": 1})}
    stops = []
    for l in (b.get("quote") or {}).get("lines", []):
        o = ops.get(l["operator_id"], {})
        addr = l.get("address") or o.get("address") or ""
        lat = l.get("lat", o.get("lat"))
        lng = l.get("lng", o.get("lng"))
        stops.append({
            "name": l["name"],
            "category": l["category"],
            "address": addr,
            "lat": lat,
            "lng": lng,
            "image": l.get("image") or o.get("image") or image_for(l["category"], l["name"]),
            "directions_url": l.get("directions_url") or o.get("directions_url") or directions_url_for(addr, lat, lng),
            "requirement": CAT_REQUIREMENTS.get(l["category"], ""),
        })
    arr = b.get("arrival") or {}
    timed = estimate_stop_times(stops, b["start_date"], arr.get("time", "10:00"), b.get("days", 1))
    route_url = route_url_for(timed)
    comm = await db.communities.find_one({"name": b.get("community")}, NO_ID)
    snap_url = _snapshot_url(b["ref"])
    wa_msg = build_tier2_route_message(b, timed, route_url, snap_url)
    gkey = (os.environ.get("GOOGLE_MAPS_API_KEY") or "").strip()
    center_lat = (comm or {}).get("center_lat") or COMMUNITY_LAT
    center_lng = (comm or {}).get("center_lng") or COMMUNITY_LNG
    first_pt = next((s for s in timed if s.get("lat") is not None and s.get("lng") is not None), None)
    last_pt = next((s for s in reversed(timed) if s.get("lat") is not None and s.get("lng") is not None), None)
    if gkey and first_pt and last_pt and first_pt is not last_pt:
        embed_url = f"https://www.google.com/maps/embed/v1/directions?key={gkey}&origin={first_pt['lat']},{first_pt['lng']}&destination={last_pt['lat']},{last_pt['lng']}&mode=driving"
    elif first_pt:
        embed_url = f"https://maps.google.com/maps?q={first_pt['lat']},{first_pt['lng']}&z=12&output=embed"
    else:
        embed_url = f"https://maps.google.com/maps?q={center_lat},{center_lng}&z=12&output=embed"
    return {
        "ref": b["ref"],
        "community": b.get("community") or COMMUNITY,
        "province": (comm or {}).get("province") or COMMUNITY_PROVINCE,
        "start_date": b["start_date"],
        "end_date": b["end_date"],
        "days": int(b.get("days") or 1),
        "visitor_origin": "International visitors" if arr.get("mode") == "AIR" else "South African (domestic) visitors",
        "arrival_date": arr.get("date", b["start_date"]),
        "arrival_time": arr.get("time", "10:00"),
        "route_url": route_url,
        "snapshot_url": snap_url,
        "map_embed_url": embed_url,
        "tier2_group_url": _wa_group_url(comm),
        "whatsapp_message": wa_msg,
        "stops": timed,
    }


def _wa_group_url(comm_doc):
    return ((comm_doc or {}).get("whatsapp_group_url") or os.environ.get("TIER2_WHATSAPP_GROUP_URL") or DEFAULT_TIER2_WA_GROUP_URL).strip()


def _wa_forward_phone(comm_doc):
    return ((comm_doc or {}).get("forward_phone") or os.environ.get("TIER2_FORWARD_PHONE") or DEFAULT_TIER2_FORWARD_PHONE).strip()


@r.get("/communities")
async def list_communities():
    rows = await db.communities.find({"active": True}, NO_ID).sort("name", 1).to_list(100)
    for c in rows:
        url = _wa_group_url(c)
        c["whatsapp_group_url"] = url
        c["has_whatsapp_qr"] = bool(url)
    return rows


@r.get("/communities/whatsapp-qr")
async def community_whatsapp_qr(community: str = ""):
    """Generate a crisp SVG QR code for the community's Tier 2 informal operators WhatsApp group."""
    import io
    import qrcode
    import qrcode.image.svg

    q = {"name": community.strip()} if community.strip() else {"active": True}
    c = await db.communities.find_one(q, NO_ID)
    url = _wa_group_url(c)
    if not url:
        raise HTTPException(404, "Tier 2 WhatsApp group invite link is not configured yet.")
    img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, box_size=8, border=2)
    buf = io.BytesIO()
    img.save(buf)
    return Response(content=buf.getvalue(), media_type="image/svg+xml", headers={"Cache-Control": "public, max-age=300"})


class VerifyAddressIn(BaseModel):
    address: str = Field(min_length=4, max_length=200)
    community: str = Field(min_length=2, max_length=80)


@r.post("/verify-address")
async def verify_address_ep(body: VerifyAddressIn, request: Request):
    rate_limit(f"addr:{ip_hash(request)}", 20)
    comm = await db.communities.find_one({"name": body.community.strip(), "active": True}, NO_ID)
    if not comm:
        raise HTTPException(400, "Selected community was not found.")
    ok, lat, lng, detail = await verify_address_in_community(body.address, comm)
    dist_km = None
    if lat is not None and lng is not None and comm.get("center_lat") is not None and comm.get("center_lng") is not None:
        dist_km = round(haversine_km(lat, lng, float(comm["center_lat"]), float(comm["center_lng"])), 1)
    return {
        "ok": ok,
        "lat": round(lat, 6) if lat is not None else None,
        "lng": round(lng, 6) if lng is not None else None,
        "distance_km": dist_km,
        "radius_km": float(comm.get("radius_km") or COMMUNITY_RADIUS_KM),
        "formatted_address": detail if ok else "",
        "message": f"Verified inside {comm['name']} ({dist_km} km from centre)." if ok and dist_km is not None else (f"Verified inside {comm['name']}." if ok else detail),
        "map_embed_url": f"https://maps.google.com/maps?q={lat:.6f},{lng:.6f}&z=14&output=embed" if (ok and lat is not None and lng is not None) else "",
    }


class CommunityIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    province: str = Field(min_length=2, max_length=60)
    about: str = Field(default="", max_length=600)
    radius_km: float = Field(default=45.0, ge=2, le=250)
    whatsapp_group_url: str = Field(default="", max_length=260)
    forward_phone: str = Field(default="", max_length=25)
    center_lat: Optional[float] = None
    center_lng: Optional[float] = None


class CommunityPatch(BaseModel):
    active: Optional[bool] = None
    radius_km: Optional[float] = Field(default=None, ge=2, le=250)
    about: Optional[str] = Field(default=None, max_length=600)
    whatsapp_group_url: Optional[str] = Field(default=None, max_length=260)
    forward_phone: Optional[str] = Field(default=None, max_length=25)


def _clean_wa_group(url):
    u = (url or "").strip()
    if u and not (u.startswith("https://chat.whatsapp.com/") or u.startswith("https://wa.me/")):
        raise HTTPException(400, "Enter a valid WhatsApp group invite link starting with https://chat.whatsapp.com/")
    return u


@r.get("/admin/communities")
async def admin_communities(u=Depends(ADMIN)):
    rows = await db.communities.find({}, NO_ID).sort("name", 1).to_list(200)
    for c in rows:
        c["whatsapp_group_url"] = _wa_group_url(c)
        c["forward_phone"] = _wa_forward_phone(c)
    return rows


@r.post("/admin/communities")
async def add_community(body: CommunityIn, u=Depends(ADMIN)):
    name = body.name.strip()
    if await db.communities.find_one({"name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}}):
        raise HTTPException(409, "That community already exists.")
    wa_url = _clean_wa_group(body.whatsapp_group_url)
    lat, lng = body.center_lat, body.center_lng
    if lat is None or lng is None:
        try:
            lat, lng, _ = await geocode_address(f"{name}, {body.province}, South Africa")
        except Exception:
            lat, lng = coords_for(name, name)
    doc = {
        "id": new_id(), "name": name, "province": body.province.strip(), "about": body.about.strip(),
        "whatsapp_group_url": wa_url, "forward_phone": body.forward_phone.strip() or DEFAULT_TIER2_FORWARD_PHONE,
        "center_lat": lat, "center_lng": lng,
        "radius_km": body.radius_km, "active": True, "created_at": iso(),
    }
    await db.communities.insert_one(doc)
    await audit(u, "COMMUNITY_ADDED", name, body.province)
    return {k: v for k, v in doc.items() if k != "_id"}


@r.patch("/admin/communities/{cid}")
async def patch_community(cid: str, body: CommunityPatch, u=Depends(ADMIN)):
    upd = {k: v for k, v in body.model_dump().items() if v is not None}
    if "whatsapp_group_url" in upd:
        upd["whatsapp_group_url"] = _clean_wa_group(upd["whatsapp_group_url"])
    if not upd:
        return {"ok": True}
    res = await db.communities.update_one({"id": cid}, {"$set": upd})
    if not res.matched_count:
        raise HTTPException(404, "Community not found.")
    await audit(u, "COMMUNITY_UPDATED", cid, str(upd))
    return {"ok": True}


@r.get("/map")
async def map_points():
    out = []
    async for o in db.operators.find({"status": "ACTIVE", "lat": {"$ne": None}}, {"_id": 0, "phone_enc": 0}):
        lst = await db.listings.find_one({"operator_id": o["id"], "status": "ACTIVE"}, NO_ID)
        out.append({
            "id": o["id"], "name": o["name"], "category": o["category"], "lat": o["lat"], "lng": o["lng"],
            "address": o["address"], "directions_url": o.get("directions_url") or directions_url_for(o.get("address", ""), o["lat"], o["lng"]),
            "image": o.get("image") or image_for(o["category"], o["name"]), "summary": o.get("summary") or o.get("description"),
            "price_cents": lst["price_cents"] if lst else None, "unit": lst["unit"] if lst else None,
        })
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
            if op:
                cats[op["category"]] = cats.get(op["category"], 0) + e["amount_cents"]
    base = await db.revenue.find({}, NO_ID).to_list(100)
    baseline_month = sum(sum(b["months"]) / len(b["months"]) for b in base) if base else 0
    return {
        "community": COMMUNITY, "generated_at": iso(), "bookings": len(paid), "tourists": sum(b["guests"] for b in paid),
        "local_income_cents": by(("OPERATOR", "GUIDE", "SECURITY")), "operator_income_cents": by(("OPERATOR",)),
        "crew_income_cents": by(("GUIDE", "SECURITY")), "gigs_filled": await db.gigs.count_documents({"holder_id": {"$ne": None}}),
        "crew_earning": len(crew_ids), "operators_earning": len(op_users),
        "operators_listed": await db.operators.count_documents({"status": "ACTIVE"}),
        "verified_crew": await db.users.count_documents({"role": {"$in": ["GUIDE", "SECURITY"]}, "status": "ACTIVE"}),
        "drivers": await db.drivers.count_documents({"status": "VERIFIED"}),
        "income_by_category": cats, "baseline_monthly_cents": round(baseline_month),
        "commission_cents": sum(b["quote"]["commission_cents"] for b in paid),
    }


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
        import media
        try:
            out = await media.translate_texts(LANGS[body.lang], [t for _, t in todo])
        except media.MediaError as e:
            raise HTTPException(503, str(e))
        except Exception:
            raise HTTPException(502, "Translation is not available right now.")
        for (k, _), o in zip(todo, out):
            cached[k] = str(o)
            await db.translations.update_one({"key": k}, {"$set": {"key": k, "out": str(o)}}, upsert=True)
    return {"texts": [cached[k] for k in keys]}
