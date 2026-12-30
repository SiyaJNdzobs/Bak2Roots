"""Gives every operator a matching photo (Nano Banana Pro via fal) and an offer paragraph (gpt-5.4). Safe to re-run."""
import asyncio
import os
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from core import db, new_id, iso  # noqa: E402
import media  # noqa: E402
from emergentintegrations.llm.chat import LlmChat, UserMessage  # noqa: E402

SCENE = {"TRANSPORT": "a clean modern passenger vehicle parked on a coastal road", "ACCOMMODATION": "the exterior and stoep of a small locally owned guesthouse or homestay",
         "ADVENTURE": "the outdoor activity landscape with simple equipment, no faces", "CULTURAL": "a heritage site and craft details in a rural village",
         "ENTERTAINMENT": "a small community stage with traditional instruments and costumes, people seen from behind", "DINING": "a table of local seafood and traditional food",
         "NIGHTLIFE": "a warm, safe evening lounge interior with soft lighting"}


async def write_text(o):
    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"op-{o['id']}",
                   system_message="You write honest, warm, plain-English listings for a South African community tourism app. No emojis, no dashes, no hype words.").with_model("openai", "gpt-5.4")
    txt = await chat.send_message(UserMessage(text=f"Business: {o['name']}. Category: {o['category']}. Address: {o['address']}. Base offer: {o['description']}. "
                                                  "Write 2 paragraphs (about 110 words total) describing what guests get, what a visit is like, and practical details. "
                                                  "Then on a final line starting with SUMMARY: give one sentence of up to 22 words."))
    body, _, summary = txt.partition("SUMMARY:")
    return body.strip(), summary.strip()


def make_image(o):
    town = o["address"].split(",")[-2].strip() if "," in o["address"] else "the West Coast"
    prompt = (f"Natural documentary photograph taken in {town}, Western Cape, South Africa: {SCENE[o['category']]} for '{o['name']}'. "
              "Real camera look, daylight, true colours, no text, no logos, no watermark, not glossy, not cartoon.")
    return media.generate_image(prompt)


async def main():
    ops = await db.operators.find({"image": {"$in": [None, ""]}}, {"_id": 0}).to_list(100)
    ops += [o for o in await db.operators.find({"image": {"$exists": False}}, {"_id": 0}).to_list(100) if o not in ops]
    print("operators to enrich", len(ops), flush=True)
    loop = asyncio.get_running_loop()
    with ThreadPoolExecutor(5) as pool:
        futs = {o["id"]: loop.run_in_executor(pool, make_image, o) for o in ops}
        for o in ops:
            try:
                about, summary = await write_text(o)
                path, ctype = await futs[o["id"]]
                fid = new_id()
                await db.files.insert_one({"id": fid, "storage_path": path, "content_type": ctype, "public": True, "is_deleted": False, "created_at": iso()})
                await db.operators.update_one({"id": o["id"]}, {"$set": {"image": f"/api/media/file/{fid}", "about": about, "summary": summary}})
                print("ok", o["name"], flush=True)
            except Exception as e:
                print("fail", o["name"], e, flush=True)


asyncio.run(main())
