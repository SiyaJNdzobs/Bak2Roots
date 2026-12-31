import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from starlette.middleware.cors import CORSMiddleware

from core import db, client
from seed import seed, ensure_extra_seed
import routes_public
import routes_booking
import routes_work
import routes_extra

app = FastAPI(title="Bak2Roots API", docs_url=None, redoc_url=None)
app.include_router(routes_public.r)
app.include_router(routes_booking.r)
app.include_router(routes_work.r)
app.include_router(routes_extra.r)

origins = [o.strip().rstrip("/") for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
if origins:
    app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=origins,
                       allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    resp.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    if request.url.path.startswith("/api/") and "file" not in request.url.path:
        resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/api/health")
async def health():
    return {"ok": True}


@app.on_event("startup")
async def startup():
    await routes_extra.migrate()
    await db.users.create_index("email", unique=True)
    await db.users.create_index("id", unique=True)
    await db.users.create_index([("role", 1), ("status", 1), ("community", 1)])
    await db.communities.create_index("name", unique=True)
    await db.operators.create_index([("status", 1), ("category", 1), ("community", 1)])
    await db.listings.create_index([("status", 1), ("category", 1), ("community", 1)])
    await db.bookings.create_index("ref", unique=True)
    await db.bookings.create_index([("tourist_id", 1), ("created_at", -1)])
    await db.bookings.create_index([("status", 1), ("start_date", 1), ("end_date", 1)])
    await db.gigs.create_index("id", unique=True)
    await db.gigs.create_index([("status", 1), ("kind", 1), ("community", 1)])
    await db.gigs.create_index([("holder_id", 1), ("status", 1)])
    await db.ledger.create_index("id", unique=True)
    await db.ledger.create_index([("status", 1), ("release_at", 1)])
    await db.ledger.create_index([("party_id", 1), ("created_at", -1)])
    await db.documents.create_index([("user_id", 1), ("status", 1), ("expires_at", 1)])
    await db.notifications.create_index([("user_id", 1), ("read", 1), ("at", -1)])
    await db.sos.create_index([("status", 1), ("at", -1)])
    await seed()
    await ensure_extra_seed()
    await routes_extra.migrate()
    await db.gen_tasks.update_many({"status": "RUNNING"}, {"$set": {"status": "FAILED", "error": "Interrupted by a server restart. Please try again."}})


@app.on_event("shutdown")
async def shutdown():
    client.close()


# ---- Serve built React/Vite frontend (single-service deploy) ----
_BASE = Path(__file__).resolve().parent.parent
_CANDIDATES = [Path(os.environ["FRONTEND_DIST"])] if os.environ.get("FRONTEND_DIST") else []
_CANDIDATES += [_BASE / "frontend_dist", _BASE / "frontend" / "dist"]
STATIC_DIR = next((p.resolve() for p in _CANDIDATES if (p / "index.html").is_file()), None)

if STATIC_DIR:
    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(404, "Not found")
        candidate = (STATIC_DIR / full_path).resolve()
        if full_path and (STATIC_DIR in candidate.parents) and candidate.is_file():
            headers = {"Cache-Control": "no-cache"} if full_path in ("sw.js", "index.html") else {}
            return FileResponse(candidate, headers=headers)
        return FileResponse(STATIC_DIR / "index.html", headers={"Cache-Control": "no-cache"})
