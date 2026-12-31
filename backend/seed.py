import os
import random
from datetime import timedelta
from core import db, new_id, iso, now, enc, hash_pw

C = "Port Shepstone"
OPS = [
    ("Weskus Horizon Executive Chauffeurs", "TRANSPORT", "Hendrik van der Merwe", "022 713 4821", "14 Hoof Street, Langebaan, 7357", "weskushorizon", 185000, "PER_DAY", (1, 4)),
    ("Saldanha Bay Coastal Shuttles", "TRANSPORT", "Thabo Mokoena", "022 714 2905", "88 Saldanha Road, Saldanha Bay, 7395", "saldanhashuttles", 265000, "PER_DAY", (5, 10)),
    ("Atlantic Ridge Luxury Sprinters", "TRANSPORT", "Chantel Abrahams", "022 772 1190", "32 St Helena Avenue, St Helena Bay, 7390", "atlanticridge", 340000, "PER_DAY", (8, 14)),
    ("Vredenburg & Coastline Touring Coaches", "TRANSPORT", "Bongani Ndlovu", "022 715 6340", "51 Process Street, Vredenburg, 7380", "vredenburgcoaches", 495000, "PER_DAY", (15, 30)),
    ("Ouma Grietjie's Heritage Village Homestay", "ACCOMMODATION", "Grietjie Cloete", "022 752 2418", "19 Rooikrans Lane, Hopefield, 7355", "oumahomestay", 75000, "PER_PERSON_NIGHT", None),
    ("Doringbaai Eco-Valley & Coastal Homestay", "ACCOMMODATION", "Noluthando Daniels", "027 215 1074", "7 Strandfontein Road, Doringbaai, 8151", "doringbaai", 90000, "PER_PERSON_NIGHT", None),
    ("Lagoon Breeze Boutique Guesthouse", "ACCOMMODATION", "Marlene Cupido", "022 772 8832", "104 Oostewal Road, Langebaan, 7357", "lagoonbreeze", 155000, "PER_ROOM_NIGHT", None),
    ("Paternoster Cliffside & Oceanfront Guesthouse", "ACCOMMODATION", "Pieter Louw", "022 752 2091", "26 Kreeftebaai Street, Paternoster, 7381", "paternostercliffside", 220000, "PER_ROOM_NIGHT", None),
    ("Cape Columbine & Gorge Trail Guides", "ADVENTURE", "Sipho Jacobs", "022 752 2760", "4 Lighthouse Road, Paternoster, 7381", "columbinetrails", 65000, "PER_PERSON", None),
    ("West Coast Skydivers", "ADVENTURE", "Ruan Botha", "022 714 1988", "Hangar 3, Saldanha Airfield, 7395", "westcoastskydivers", 365000, "PER_PERSON", None),
    ("Elands Bay Cave & Fynbos Trackers", "ADVENTURE", "Marelize Witbooi", "022 972 1645", "12 Baboon Point Road, Elands Bay, 8110", "elandsbaycaves", 45000, "PER_PERSON", None),
    ("Yzerfontein & Darling MTB Trails", "ADVENTURE", "Jaco Smit", "022 451 2390", "45 Dassen Island Drive, Yzerfontein, 7351", "yzerfonteinmtb", 55000, "PER_PERSON", None),
    ("Lambert's Bay Dune & Bush Quad Adventures", "ADVENTURE", "Zanele Khumalo", "027 432 1820", "91 Strandveld Road, Lambert's Bay, 8130", "lambertsbayquads", 85000, "PER_PERSON", None),
    ("Weskus Living Culture Collective", "CULTURAL", "Nomsa Fortuin", "022 715 4412", "23 Kerk Street, Vredenburg, 7380", "weskusliveculture", 75000, "PER_PERSON", None),
    ("Khoe-San & Coastal Heritage Custodians", "CULTURAL", "Gertjie Swartbooi", "022 783 1159", "8 Rivier Street, Velddrif, 7365", "khoesancustodians", 25000, "PER_PERSON", None),
    ("Royal Kraal & Traditional Leadership Heritage Centre", "CULTURAL", "Lwandile Ndamase", "027 213 2940", "1 Royal Heritage Way, Lutzville, 8165", "royalkraal", 85000, "PER_PERSON", None),
    ("Weskus Youth Riel & Gumboot Ensemble", "ENTERTAINMENT", "Keagan Adams", "022 714 8920", "61 Diazville Main Road, Saldanha Bay, 7395", "weskusyouthriel", 320000, "PER_GROUP_DAY", None),
    ("Weskus Riel & Ceremonial Dance Elders", "ENTERTAINMENT", "Sophia Maarman", "022 752 2611", "15 Vissershok Road, Paternoster, 7381", "weskusdanceelders", 380000, "PER_GROUP_DAY", None),
    ("St Helena Marimba & Atlantic Percussion Band", "ENTERTAINMENT", "Lunga Mthembu", "022 736 1408", "40 Harbour Road, St Helena Bay, 7390", "sthelenamarimba", 350000, "PER_GROUP_DAY", None),
    ("Velddrif Acapella & Isicathamiya Heritage Choir", "ENTERTAINMENT", "Mandla Dlamini", "022 783 1904", "29 Voortrekker Road, Velddrif, 7365", "velddrifchoir", 300000, "PER_GROUP_DAY", None),
    ("Atlantic Coast Cultural Theatre & Dance Collective", "ENTERTAINMENT", "Annelise Koopman", "022 713 5520", "77 Sunbird Drive, Langebaan, 7357", "atlanticcoasttheatre", 420000, "PER_GROUP_DAY", None),
    ("Oom Karel Cloete, Oral Historian & Master Storyteller", "ENTERTAINMENT", "Karel Cloete", "022 752 2195", "3 Kliprug Street, Hopefield, 7355", "oomkarelcloete", 160000, "PER_GROUP_DAY", None),
    ("Die Strandloper & Reef Seafood Grill", "DINING", "Andre Visser", "022 772 2490", "11 Beachfront Promenade, Langebaan, 7357", "diestrandloper", 38000, "PER_PERSON", None),
    ("Ouma Grietjie's Traditional Kitchen", "DINING", "Aletta Cloete", "022 752 2431", "19 Rooikrans Lane, Hopefield, 7355", "oumakitchen", 30000, "PER_PERSON", None),
    ("Saldanha Sunset VIP Afro-Lounge", "NIGHTLIFE", "Lerato Molefe", "022 714 3310", "18 Waterfront Boulevard, Saldanha Bay, 7395", "saldanhasunset", 45000, "PER_PERSON", None),
    ("Darling & Coast Craft Taproom & Afro-Jazz Lounge", "NIGHTLIFE", "Willem Steyn", "022 492 2814", "22 Station Road, Darling, 7345", "darlingtaproom", 42000, "PER_PERSON", None),
    ("Vredenburg Royal Shisanyama & Social Supper Club", "NIGHTLIFE", "Sibusiso Mahlangu", "022 715 9044", "64 Main Road, Vredenburg, 7380", "vredenburgshisanyama", 38000, "PER_PERSON", None),
]
REVENUE = {"TRANSPORT": (18000, 45000), "ACCOMMODATION": (15000, 60000), "ADVENTURE": (10000, 90000), "CULTURAL": (6000, 20000),
           "ENTERTAINMENT": (4000, 15000), "DINING": (8000, 30000), "NIGHTLIFE": (20000, 70000)}
ADMINS = [("Siyabonga José", "Ndzobondzobo", "siyajndzobs@gmail.com", "MASTER", "Master Admin"),
          ("Reabetswe", "Ncube", "240842138@edu.vut.ac.za", "STANDARD", "Onboarding officer"),
          ("Ngimphiwe Nolwazi", "Sabela", "nolwazisabela06@gmail.com", "STANDARD", "Compliance officer"),
          ("Asathi", "Mafundityala", "asathimandityala@gmail.com", "STANDARD", "Tourism Coordinator")]
GUIDES = [("Lerato", "Mokoena", "Female", "+27 76 000 0218", "leratom"), ("Hendrik", "Vermeulen", "Male", "+27 82 000 0493", "hendrikv"),
          ("Bongani", "Sithole", "Male", "+27 73 000 0654", "bonganis"), ("Marike", "Oosthuizen", "Female", "+27 83 000 0812", "marikeo"),
          ("Zanele", "Dlamini", "Female", "+27 79 000 0937", "zaneled")]
SECURITY = [("Pieter", "van der Merwe", "Male", "+27 82 000 0142", "pieterv"), ("Sipho", "Khumalo", "Male", "+27 71 000 0389", "siphok"),
            ("Annelize", "Botha", "Female", "+27 83 000 0517", "annelizeb"), ("Thandiwe", "Ndlovu", "Female", "+27 72 000 0764", "thandiwen"),
            ("Jaco", "Pretorius", "Male", "+27 84 000 0921", "jacop")]
DRIVER_NAMES = ["Willem Pretorius", "Zinhle Mahlangu", "Brandon Arendse", "Mpho Sebeko", "Deon Steyn", "Sipho Dlamini", "Annalise Cloete",
                "Jaco Fourie", "Nomvula Zulu", "Kagiso Molefe", "Ruan Visser", "Lindiwe Mahlaba", "Shaun Petersen", "Ayanda Mkhize",
                "Gerrit Louw", "Nosipho Cele", "Marco Adams", "Tumi Phiri", "Johan Kruger", "Palesa Mokoena"]
DOCS = {"GUIDE": ["ID_COPY", "POLICE_CLEARANCE", "GUIDE_REGISTRATION", "FIRST_AID", "PROOF_OF_ADDRESS"],
        "SECURITY": ["ID_COPY", "POLICE_CLEARANCE", "PSIRA_CERTIFICATE", "FIRST_AID", "PROOF_OF_ADDRESS"],
        "OPERATOR": ["BUSINESS_REGISTRATION", "TAX_CLEARANCE", "PUBLIC_LIABILITY", "PROOF_OF_ADDRESS"]}
NO_EXPIRY = {"ID_COPY", "PROOF_OF_ADDRESS", "BUSINESS_REGISTRATION"}
DOMAIN = "gmail.com"


def user_doc(first, last, email, role, pw, **kw):
    return {"id": new_id(), "email": email.lower(), "password_hash": hash_pw(pw), "role": role, "first_name": first,
            "last_name": last, "status": "ACTIVE", "must_change_password": True, "failed_logins": 0, "locked_until": None,
            "session_version": 0, "community": C, "created_at": iso(), "phone_enc": enc(kw.pop("phone", "")), **kw}


async def seed_docs(user, expiring=False):
    for i, t in enumerate(DOCS[user["role"]]):
        exp = None if t in NO_EXPIRY else iso(now() + timedelta(days=40 if expiring and i == 1 else 400))
        await db.documents.insert_one({"id": new_id(), "user_id": user["id"], "doc_type": t, "file": "", "filename": "demo-verified.pdf",
                                       "status": "APPROVED", "expires_at": exp, "demo": True, "uploaded_at": iso()})


async def seed():
    if await db.settings.find_one({"key": "seeded"}):
        return
    pw = {r: os.environ[f"SEED_PASSWORD_{r}"].strip() for r in ["ADMIN", "OPERATOR", "GUIDE", "SECURITY", "TOURIST"]}
    await db.communities.update_one(
        {"name": C},
        {"$setOnInsert": {
            "id": new_id(), "name": C, "province": "KwaZulu-Natal",
            "center_lat": -30.7411, "center_lng": 30.4547, "radius_km": 45.0,
            "whatsapp_group_url": os.environ.get("TIER2_WHATSAPP_GROUP_URL") or "https://chat.whatsapp.com/FoEpXj6zNPY3seETI4VgzC?s=sh&p=i&iam=2",
            "forward_phone": os.environ.get("TIER2_FORWARD_PHONE") or "0672598417",
            "active": True, "created_at": iso(),
        }},
        upsert=True,
    )
    for r in ["TOURIST", "GUIDE", "SECURITY", "OPERATOR"]:
        await db.terms.insert_one({"id": new_id(), "role": r, "version": "1.0", "published_at": iso(), "body": TERMS[r]})
    for f, l, e, lvl, fn in ADMINS:
        await db.users.insert_one(user_doc(f, l, e, "ADMIN", pw["ADMIN"], admin_level=lvl, admin_function=fn))
    for role_name, people in (("GUIDE", GUIDES), ("SECURITY", SECURITY)):
        for i, (f, l, g, ph, login) in enumerate(people):
            u = user_doc(f, l, f"{login}@{DOMAIN}", role_name, pw[role_name], phone=ph, gender=g,
                         languages=["English", "Afrikaans", "isiXhosa"][: 2 + i % 2] if role_name == "GUIDE" else [],
                         bio=f"Port Shepstone local with {3 + i} years of community tourism experience.",
                         recipient_code=f"RCP_sim_{new_id()[:10]}", recipient_verified=True)
            await db.users.insert_one(u)
            await seed_docs(u, expiring=(i == 4))
    listings = {}
    d_i = 0
    for name, cat, contact, tel, addr, login, price, unit, cap in OPS:
        first, last = contact.split(" ", 1)
        op_id = new_id()
        u = user_doc(first, last, f"{login}@{DOMAIN}", "OPERATOR", pw["OPERATOR"], phone=tel, operator_id=op_id,
                     recipient_code=f"RCP_sim_{new_id()[:10]}", recipient_verified=True)
        await db.users.insert_one(u)
        await seed_docs(u)
        await db.operators.insert_one({"id": op_id, "user_id": u["id"], "name": name, "category": cat, "community": C,
                                       "address": addr, "phone_enc": enc(tel), "contact": contact, "status": "ACTIVE",
                                       "description": DESC[cat], "accessibility": ACCESS[cat], "created_at": iso()})
        lid = new_id()
        listings[login] = lid
        await db.listings.insert_one({"id": lid, "operator_id": op_id, "operator_name": name, "category": cat, "name": name,
                                      "unit": unit, "price_cents": price, "seats_min": cap[0] if cap else None,
                                      "seats_max": cap[1] if cap else None, "address": addr, "community": C,
                                      "status": "ACTIVE", "description": DESC[cat]})
        rng = random.Random(login)
        lo, hi = REVENUE[cat]
        await db.revenue.insert_one({"operator_id": op_id, "months": [rng.randint(lo, hi) * 100 for _ in range(6)]})
        if cat == "TRANSPORT":
            for k in range(5):
                await db.drivers.insert_one({"id": new_id(), "operator_id": op_id, "name": DRIVER_NAMES[d_i],
                                             "phone_enc": enc(f"+27 8{k} 000 0{100 + d_i * 7}"), "licence_expires": iso(now() + timedelta(days=500)),
                                             "pdp_expires": iso(now() + timedelta(days=300)), "status": "VERIFIED"})
                d_i += 1
                await db.vehicles.insert_one({"id": new_id(), "operator_id": op_id, "label": f"{['Sedan', 'Minibus', 'Sprinter', 'Coach'][OPS.index((name, cat, contact, tel, addr, login, price, unit, cap))]} {k + 1}",
                                              "registration": f"CF {rng.randint(100, 999)}-{rng.randint(100, 999)}", "seats": cap[1],
                                              "disc_expires": iso(now() + timedelta(days=200 + k * 30)), "status": "VERIFIED"})
    await db.packages.insert_many([
        {"id": new_id(), "slug": "couples-weekend-escape", "title": "Gauteng-to-Coast Couples' Weekend Escape", "guests": 4, "days": 3,
         "summary": "Two couples, two nights on the Langebaan lagoon. Lighthouse trails, a living culture walk, seafood on the beach and an Afro-jazz evening.",
         "items": [{"listing_id": listings[k], "qty": q} for k, q in [("weskushorizon", 1), ("lagoonbreeze", 1), ("columbinetrails", 1), ("weskusliveculture", 1), ("diestrandloper", 1), ("darlingtaproom", 1)]],
         "image": "https://images.unsplash.com/photo-1757279071239-12a522b1d892?w=1600&q=80", "featured": True},
        {"id": new_id(), "slug": "international-cultural-adventure-expedition", "title": "5-Day International Cultural and Adventure Expedition", "guests": 6, "days": 5,
         "summary": "Four nights with Ouma Grietjie in Hopefield. Elands Bay caves, Khoe-San heritage, the Royal Kraal, dune quads and riel dancing with the elders.",
         "items": [{"listing_id": listings[k], "qty": q} for k, q in [("saldanhashuttles", 1), ("oumahomestay", 1), ("elandsbaycaves", 1), ("khoesancustodians", 1), ("royalkraal", 1), ("lambertsbayquads", 1), ("weskusdanceelders", 1), ("oumakitchen", 2), ("vredenburgshisanyama", 1)]],
         "image": "https://images.unsplash.com/photo-1716899976949-ee2eb4a0d4d1?w=1600&q=80", "featured": True}])
    t = user_doc("Demo", "Tourist", f"tourist@{DOMAIN}", "TOURIST", pw["TOURIST"], phone="+27 60 000 0111", gender="")
    await db.users.insert_one(t)
    await db.settings.update_one({"key": "tour_video"}, {"$setOnInsert": {"key": "tour_video", "kind": "placeholder", "url": "", "caption": "Aerial view of Port Shepstone and the South Coast."}}, upsert=True)
    await db.settings.insert_one({"key": "seeded", "at": iso()})


async def ensure_extra_seed():
    """Idempotent extra seed accounts (runs safely on both fresh and already-seeded DBs)."""
    email = "sbanibani@gmail.com"
    if not await db.users.find_one({"email": email}):
        sbani_pw = os.environ.get("SEED_PASSWORD_SBANI") or "Tourist123"
        await db.users.insert_one(
            user_doc("Sbani", "Bani", email, "TOURIST", sbani_pw, phone="+27824597814", gender="")
        )


DESC = {"TRANSPORT": "Dedicated vehicle and driver for your whole trip. Licensed, PDP verified driver.",
        "ACCOMMODATION": "Locally owned stay. Breakfast with the host family is included.",
        "ADVENTURE": "Guided activity with safety briefing and all equipment included.",
        "CULTURAL": "A full-day route led by community knowledge keepers.",
        "ENTERTAINMENT": "Live performance and storytelling for your group for one full day.",
        "DINING": "A sit-down meal of local South Coast cuisine.",
        "NIGHTLIFE": "A safe evening out. Your security officer stays with the group."}
ACCESS = {"TRANSPORT": "Step assist on request.", "ACCOMMODATION": "Ground-floor room available.", "ADVENTURE": "Moderate fitness needed.",
          "CULTURAL": "Mostly flat walking.", "ENTERTAINMENT": "Seated venue.", "DINING": "Wheelchair accessible.", "NIGHTLIFE": "Wheelchair accessible."}
POPIA = ("POPIA notice: Bak2Roots collects only what is needed to run your booking or your work. We never collect race, background, "
         "ID or passport numbers, flight numbers or bank details. You may ask for a copy of your data, a correction, or anonymisation at any time from your profile.")
TERMS = {"TOURIST": "Tourist terms v1.0. Bookings need 72 hours lead time. You may cancel only within 48 hours of payment. Bak2Roots keeps its 20 percent; operators and accepted crew keep 10 percent of their share; the rest is refunded. " + POPIA,
         "GUIDE": "Guide contractor agreement v1.0. You are an independent contractor. First to accept takes a gig. One active gig at a time. Drops need 24 hours notice and a confirmed replacement. Payouts 24 hours after the tour end date. If a booking is cancelled after you accept you keep 10 percent of your share. Code of conduct applies. " + POPIA,
         "SECURITY": "Security contractor agreement v1.0. You are an independent contractor holding a valid PSIRA registration. You respond to SOS alerts and call police or EMS. Payouts 24 hours after the tour end date. If a booking is cancelled after you accept you keep 10 percent of your share. " + POPIA,
         "OPERATOR": "Operator terms v1.0. Bak2Roots takes 9 percent of each listed price. Payouts 48 hours after booking. Price changes need admin approval. Keep documents valid; expired items are paused. " + POPIA}
