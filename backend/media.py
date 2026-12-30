import asyncio
import io
import os
import time
from pathlib import Path
from urllib.parse import urlparse

import httpx
import requests

APP = "bak2roots"
_UPLOAD_DIR = Path(os.environ.get("LOCAL_UPLOAD_DIR") or (Path(__file__).parent / "uploads")).resolve()
_STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = _STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
_key = None
_s3_client = None


class MediaError(Exception):
    pass


# ---- storage backend selection: R2/S3 -> Emergent Object Storage -> local disk ----
def _s3_config():
    # Cloudflare R2 (preferred free tier) or any S3-compatible store
    r2_acct = (os.environ.get("R2_ACCOUNT_ID") or "").strip()
    endpoint = (os.environ.get("S3_ENDPOINT_URL") or "").strip() or (f"https://{r2_acct}.r2.cloudflarestorage.com" if r2_acct else "")
    access = (os.environ.get("R2_ACCESS_KEY_ID") or os.environ.get("S3_ACCESS_KEY_ID") or "").strip()
    secret = (os.environ.get("R2_SECRET_ACCESS_KEY") or os.environ.get("S3_SECRET_ACCESS_KEY") or "").strip()
    bucket = (os.environ.get("R2_BUCKET") or os.environ.get("S3_BUCKET") or "").strip()
    if endpoint and access and secret and bucket:
        return endpoint, access, secret, bucket
    return None


def storage_backend():
    if _s3_config():
        return "s3"
    if (os.environ.get("EMERGENT_LLM_KEY") or "").strip():
        return "emergent"
    return "local"


def _get_s3():
    global _s3_client
    if _s3_client is None:
        import boto3
        from botocore.config import Config
        endpoint, access, secret, _ = _s3_config()
        _s3_client = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=access,
            aws_secret_access_key=secret,
            region_name=(os.environ.get("S3_REGION") or "auto").strip(),
            config=Config(signature_version="s3v4"),
        )
    return _s3_client


def _llm_key():
    k = (os.environ.get("EMERGENT_LLM_KEY") or "").strip()
    if not k:
        raise MediaError("EMERGENT_LLM_KEY is not configured.")
    return k


def init_storage(force=False):
    global _key
    if _key and not force:
        return _key
    r = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": _llm_key()}, timeout=30)
    r.raise_for_status()
    _key = r.json()["storage_key"]
    return _key


def _local_path(rel):
    clean = rel.lstrip("/").replace("\\", "/")
    target = (_UPLOAD_DIR / clean).resolve()
    if _UPLOAD_DIR not in target.parents and target != _UPLOAD_DIR:
        raise MediaError("Invalid storage path.")
    return target


def _guess_ctype(path):
    ext = path.rsplit(".", 1)[-1].lower() if "." in path else ""
    return {
        "pdf": "application/pdf",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "png": "image/png",
        "mp4": "video/mp4",
        "webm": "video/webm",
        "mp3": "audio/mpeg",
    }.get(ext, "application/octet-stream")


def _put(path, data, ctype):
    mode = storage_backend()
    if mode == "s3":
        _, _, _, bucket = _s3_config()
        _get_s3().put_object(Bucket=bucket, Key=path, Body=data, ContentType=ctype)
        return path
    if mode == "emergent":
        r = requests.put(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": init_storage(), "Content-Type": ctype}, data=data, timeout=300)
        if r.status_code == 404:
            r = requests.put(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": init_storage(True), "Content-Type": ctype}, data=data, timeout=300)
        r.raise_for_status()
        return r.json()["path"]
    dest = _local_path(path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    return path


def _get(path):
    mode = storage_backend()
    if mode == "s3":
        _, _, _, bucket = _s3_config()
        obj = _get_s3().get_object(Bucket=bucket, Key=path)
        return obj["Body"].read(), obj.get("ContentType") or _guess_ctype(path)
    if mode == "emergent":
        r = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": init_storage()}, timeout=120)
        if r.status_code == 404:
            r = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": init_storage(True)}, timeout=120)
        r.raise_for_status()
        return r.content, r.headers.get("Content-Type", "application/octet-stream")
    src = _local_path(path)
    if not src.exists():
        raise FileNotFoundError(f"Stored file not found: {path}")
    return src.read_bytes(), _guess_ctype(path)


async def put_object(path, data, ctype):
    return await asyncio.to_thread(_put, f"{APP}/{path}", data, ctype)


async def get_object(path):
    return await asyncio.to_thread(_get, path)


# ---- fal.ai media generation (direct FAL_KEY or Emergent Universal Key proxy) ----
FAL_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "https://integrations.emergentagent.com").rstrip("/") + "/api/v1/fal"
VIDEO_MODEL = "fal-ai/kling-video/v3/pro/text-to-video"
IMAGE_MODEL = "fal-ai/nano-banana-pro"


def _fal_direct_key():
    return (os.environ.get("FAL_KEY") or "").strip()


def _fal_headers(extra=None, direct=False):
    if direct:
        h = {"Authorization": f"Key {_fal_direct_key()}", "Content-Type": "application/json"}
    else:
        h = {"Authorization": f"Bearer {_llm_key()}", "Content-Type": "application/json"}
        if os.environ.get("job_id"):
            h["X-App-ID"] = h["X-Job-ID"] = os.environ["job_id"]
        if os.environ.get("run_id"):
            h["X-Environment-ID"] = os.environ["run_id"]
    h.update(extra or {})
    return h


def _trusted(url, direct=False):
    allowed = "https://queue.fal.run" if direct else f"{FAL_BASE}/queue"
    c, q = urlparse(url), urlparse(allowed)
    if direct:
        if c.scheme != q.scheme or c.netloc != q.netloc:
            raise MediaError("Untrusted queue URL")
    elif c.scheme != q.scheme or c.netloc != q.netloc or not c.path.startswith(q.path.rstrip("/") + "/"):
        raise MediaError("Untrusted queue URL")
    return url


def _get_retry(url, deadline, timeout, direct=False):
    delay = 1
    for attempt in range(5):
        try:
            return requests.get(url, headers=_fal_headers(direct=direct), timeout=min(timeout, max(1, deadline - time.monotonic())))
        except (requests.ConnectTimeout, requests.ReadTimeout, requests.ConnectionError):
            if attempt == 4 or time.monotonic() + delay > deadline:
                raise MediaError("Generation polling failed")
            time.sleep(delay)
            delay *= 2


def run_fal(endpoint, payload, timeout_s=900):
    direct = bool(_fal_direct_key())
    if not direct and not (os.environ.get("EMERGENT_LLM_KEY") or "").strip():
        raise MediaError("AI media generation is not configured. Upload a video file directly or set FAL_KEY.")
    if direct:
        r = requests.post(f"https://queue.fal.run/{endpoint}", headers=_fal_headers(direct=True), json=payload, timeout=60)
    else:
        r = requests.post(f"{FAL_BASE}/proxy", headers=_fal_headers({"X-Fal-Target-Url": f"https://queue.fal.run/{endpoint}"}), json=payload, timeout=60)
    if r.status_code == 402:
        raise MediaError("Insufficient AI generation balance.")
    r.raise_for_status()
    sub = r.json()
    status_url, response_url = _trusted(sub["status_url"], direct), _trusted(sub["response_url"], direct)
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        s = _get_retry(status_url, deadline, 30, direct)
        s.raise_for_status()
        st = (s.json().get("status") or "").upper()
        if st in ("COMPLETED", "OK"):
            res = _get_retry(response_url, deadline, 60, direct)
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


# ---- speech & translation (direct OPENAI_API_KEY or optional Emergent fallback) ----
async def transcribe(data, filename):
    openai_key = (os.environ.get("OPENAI_API_KEY") or "").strip()
    if openai_key:
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.post(
                "https://api.openai.com/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {openai_key}"},
                files={"file": (filename, data, "audio/webm")},
                data={"model": "whisper-1"},
            )
        if r.status_code >= 300:
            raise MediaError("Could not transcribe the recording.")
        return r.json().get("text", "")
    if (os.environ.get("EMERGENT_LLM_KEY") or "").strip():
        try:
            from emergentintegrations.llm.openai import OpenAISpeechToText
        except ImportError:
            raise MediaError("Voice transcription is not configured. Set OPENAI_API_KEY to enable it.")
        f = io.BytesIO(data)
        f.name = filename
        res = await OpenAISpeechToText(api_key=_llm_key()).transcribe(file=f, model="whisper-1", response_format="json")
        return res.text
    raise MediaError("Voice notes are not configured yet. Please type your message instead.")


async def speak(text):
    openai_key = (os.environ.get("OPENAI_API_KEY") or "").strip()
    if openai_key:
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.post(
                "https://api.openai.com/v1/audio/speech",
                headers={"Authorization": f"Bearer {openai_key}", "Content-Type": "application/json"},
                json={"model": "tts-1", "voice": "coral", "input": text},
            )
        if r.status_code >= 300:
            raise MediaError("Audio is not available right now.")
        return r.content
    if (os.environ.get("EMERGENT_LLM_KEY") or "").strip():
        try:
            from emergentintegrations.llm.openai import OpenAITextToSpeech
        except ImportError:
            raise MediaError("Audio playback is not configured. Set OPENAI_API_KEY to enable it.")
        return await OpenAITextToSpeech(api_key=_llm_key()).generate_speech(text=text, model="tts-1", voice="coral")
    raise MediaError("Audio playback is not configured yet.")


async def translate_texts(lang_name, texts):
    import json
    system_prompt = (
        f"You translate website text for a South African community tourism app into {lang_name}. "
        "Keep names of people, places, businesses, prices like R1,850.00, booking references and numbers unchanged. "
        "Reply with only a JSON array of strings, same length and order as the input."
    )
    payload_text = json.dumps(texts, ensure_ascii=False)
    openai_key = (os.environ.get("OPENAI_API_KEY") or "").strip()
    if openai_key:
        model = (os.environ.get("OPENAI_TRANSLATE_MODEL") or "gpt-4o-mini").strip()
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {openai_key}", "Content-Type": "application/json"},
                json={"model": model, "messages": [{"role": "system", "content": system_prompt}, {"role": "user", "content": payload_text}]},
            )
        if r.status_code >= 300:
            raise MediaError("Translation is not available right now.")
        raw = r.json()["choices"][0]["message"]["content"]
    elif (os.environ.get("EMERGENT_LLM_KEY") or "").strip():
        try:
            from emergentintegrations.llm.chat import LlmChat, UserMessage
        except ImportError:
            raise MediaError("Translation is not configured. Set OPENAI_API_KEY to enable it.")
        chat = LlmChat(api_key=_llm_key(), session_id="tr-batch", system_message=system_prompt).with_model("openai", "gpt-5.4")
        raw = await chat.send_message(UserMessage(text=payload_text))
    else:
        raise MediaError("Translation is not configured yet.")
    out = json.loads(raw[raw.index("["): raw.rindex("]") + 1])
    if len(out) != len(texts):
        raise MediaError("Translation returned an unexpected response.")
    return [str(o) for o in out]
