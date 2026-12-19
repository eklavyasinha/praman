from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import ensure_directories, get_settings
from app.db import db_session, init_schema
from app.routers import cases, documents, overview, payments
from app.services.seed import seed_database

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("praman")


def create_app() -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        try:
            ensure_directories(settings)
            if settings.use_turso:
                init_schema(settings.db_path)
                with db_session(settings.db_path) as conn:
                    res = seed_database(conn, settings, force_reset=False)
                    logger.info("Turso database ready: %s", res)
            elif not os.getenv("VERCEL"):
                init_schema(settings.db_path)
                with db_session(settings.db_path) as conn:
                    res = seed_database(conn, settings, force_reset=False)
                    logger.info("Database ready: %s", res)
            else:
                logger.warning(
                    "Running on Vercel without TURSO_DATABASE_URL/TURSO_AUTH_TOKEN configured; DB routes will fail until Turso is connected."
                )
        except Exception:
            logger.exception(
                "Startup database initialization deferred (verify TURSO_DATABASE_URL/TURSO_AUTH_TOKEN or local disk permissions)."
            )
        yield

    app = FastAPI(
        title="Praman API",
        version="1.0.0",
        description="Independent concept prototype API for merchant transaction documentation and evidence management.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
    )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected server error occurred. Check backend logs for details."},
        )

    app.include_router(overview.router)
    app.include_router(payments.router)
    app.include_router(documents.router)
    app.include_router(cases.router)

    return app


app = create_app()
