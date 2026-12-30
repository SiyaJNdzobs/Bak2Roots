import os
from fastapi import FastAPI, Request
from starlette.middleware.cors import CORSMiddleware

from core import db, client
from seed import seed
import routes_public
import routes_booking
import routes_work
import routes_extra

app = FastAPI(title="Bak2Roots API", docs_url=None, redoc_url=None)
app.include_router(routes_public.r)
app.include_router(routes_booking.r)
app.include_router(routes_work.r)
app.include_router(routes_extra.r)
origins = [o.strip().rstrip("/") for o in os.environ["CORS_ORIGINS"].split(",") if o.strip()]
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
    await db.users.create_index("email", unique=True)
    await db.users.create_index("id", unique=True)
    await db.bookings.create_index("ref", unique=True)
    await db.gigs.create_index("id", unique=True)
    await db.ledger.create_index("id", unique=True)
    await seed()
    await routes_extra.migrate()
    await db.gen_tasks.update_many({"status": "RUNNING"}, {"$set": {"status": "FAILED", "error": "Interrupted by a server restart. Please try again."}})


@app.on_event("shutdown")
async def shutdown():
    client.close()
