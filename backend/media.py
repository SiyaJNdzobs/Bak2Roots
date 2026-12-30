import asyncio
import os
import time
from urllib.parse import urlparse

import requests

APP = "bak2roots"
_STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = _STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
_key = None


def _llm_key():
    return os.environ["EMERGENT_LLM_KEY"]


def init_storage(force=False):
    global _key
    if _key and not force:
        return _key
    r = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": _llm_key()}, timeout=30)
    r.raise_for_status()
    _key = r.json()["storage_key"]
    return _key


def _put(path, data, ctype):
    r = requests.put(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": init_storage(), "Content-Type": ctype}, data=data, timeout=300)
    if r.status_code == 404:
        r = requests.put(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": init_storage(True), "Content-Type": ctype}, data=data, timeout=300)
    r.raise_for_status()
    return r.json()["path"]


def _get(path):
    r = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": init_storage()}, timeout=120)
    if r.status_code == 404:
        r = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": init_storage(True)}, timeout=120)
    r.raise_for_status()
    return r.content, r.headers.get("Content-Type", "application/octet-stream")


async def put_object(path, data, ctype):
    return await asyncio.to_thread(_put, f"{APP}/{path}", data, ctype)


async def get_object(path):
    return await asyncio.to_thread(_get, path)


# ---- fal.ai media generation through the Emergent Universal Key (queue inference proxy only, not Fal Platform APIs) ----
FAL_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "https://integrations.emergentagent.com").rstrip("/") + "/api/v1/fal"
VIDEO_MODEL = "fal-ai/kling-video/v3/pro/text-to-video"
IMAGE_MODEL = "fal-ai/nano-banana-pro"


class MediaError(Exception):
    pass


def _fal_headers(extra=None):
    h = {"Authorization": f"Bearer {_llm_key()}", "Content-Type": "application/json"}
    if os.environ.get("job_id"):
        h["X-App-ID"] = h["X-Job-ID"] = os.environ["job_id"]
    if os.environ.get("run_id"):
        h["X-Environment-ID"] = os.environ["run_id"]
    h.update(extra or {})
    return h


def _trusted(url):
    c, q = urlparse(url), urlparse(f"{FAL_BASE}/queue")
    if c.scheme != q.scheme or c.netloc != q.netloc or not c.path.startswith(q.path.rstrip("/") + "/"):
        raise MediaError("Untrusted queue URL")
    return url


def _get_retry(url, deadline, timeout):
    delay = 1
    for attempt in range(5):
        try:
            return requests.get(url, headers=_fal_headers(), timeout=min(timeout, max(1, deadline - time.monotonic())))
        except (requests.ConnectTimeout, requests.ReadTimeout, requests.ConnectionError):
            if attempt == 4 or time.monotonic() + delay > deadline:
                raise MediaError("Generation polling failed")
            time.sleep(delay)
            delay *= 2


def run_fal(endpoint, payload, timeout_s=900):
    r = requests.post(f"{FAL_BASE}/proxy", headers=_fal_headers({"X-Fal-Target-Url": f"https://queue.fal.run/{endpoint}"}), json=payload, timeout=60)
    if r.status_code == 402:
        raise MediaError("Not enough Universal Key balance. Add balance in Profile, Universal Key.")
    r.raise_for_status()
    sub = r.json()
    status_url, response_url = _trusted(sub["status_url"]), _trusted(sub["response_url"])
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        s = _get_retry(status_url, deadline, 30)
        s.raise_for_status()
        st = (s.json().get("status") or "").upper()
        if st in ("COMPLETED", "OK"):
            res = _get_retry(response_url, deadline, 60)
            res.raise_for_status()
            return res.json()
        if st in ("FAILED", "CANCELLED", "CANCELED", "ERROR"):
            raise MediaError(f"Generation failed: {st}")
        time.sleep(3)
    raise MediaError("Generation timed out")


def generate_video(prompt):
    out = run_fal(VIDEO_MODEL, {"prompt": prompt, "duration": "10", "aspect_ratio": "16:9", "generate_audio": False,
                                "negative_prompt": "blur, distort, low quality, text, watermark, cartoon"})
    url = out["video"]["url"]
    data = requests.get(url, timeout=120).content
    return _put(f"{APP}/public/generated/{int(time.time())}.mp4", data, "video/mp4"), "video/mp4"


def generate_image(prompt):
    out = run_fal(IMAGE_MODEL, {"prompt": prompt, "aspect_ratio": "16:9", "resolution": "1K", "output_format": "jpeg", "num_images": 1})
    data = requests.get(out["images"][0]["url"], timeout=60).content
    return _put(f"{APP}/public/generated/{int(time.time())}.jpg", data, "image/jpeg"), "image/jpeg"


# ---- speech ----
async def transcribe(data, filename):
    import io
    from emergentintegrations.llm.openai import OpenAISpeechToText
    f = io.BytesIO(data)
    f.name = filename
    res = await OpenAISpeechToText(api_key=_llm_key()).transcribe(file=f, model="whisper-1", response_format="json")
    return res.text


async def speak(text):
    from emergentintegrations.llm.openai import OpenAITextToSpeech
    return await OpenAITextToSpeech(api_key=_llm_key()).generate_speech(text=text, model="tts-1", voice="coral")
