import mimetypes
from pathlib import Path

from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.core.auth import router as auth_router
from app.core.config import settings
from app.evaluation import router as evaluation_router
from app.memory import router as memory_router
from app.rag.router import router as rag_router
from app.routes.chat import router
from app.voice import router as voice_router

mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("image/svg+xml", ".svg")

app = FastAPI(title="AetherRAG API")

_DEFAULT_ORIGIN_REGEX = (
    r"^https?://("
    r".*\.(vercel\.app|onrender\.com|catalystserverless\.(com|in|eu|au|jp)"
    r"|zohocatalyst\.(com|in|eu|au|jp)|onslate\.in)"
    r"|localhost|127\.0\.0\.1"
    r")(:\d+)?$"
)
_EXPLICIT_ORIGINS = [origin for origin in settings.CORS_ALLOW_ORIGINS if origin != "*"]
_ORIGIN_REGEX = r"^https?://.*$" if "*" in settings.CORS_ALLOW_ORIGINS else _DEFAULT_ORIGIN_REGEX

app.add_middleware(
    CORSMiddleware,
    allow_origins=_EXPLICIT_ORIGINS,
    allow_origin_regex=_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_BACKEND_DIR = Path(__file__).resolve().parent.parent
_FRONTEND_DIR = next(
    (
        candidate.resolve()
        for candidate in (_BACKEND_DIR / "static", _BACKEND_DIR.parent / "frontend" / "dist")
        if (candidate / "index.html").is_file()
    ),
    None,
)
_INDEX_HTML = (_FRONTEND_DIR / "index.html") if _FRONTEND_DIR else None
_API_PREFIXES = ("api/", "auth/", "rag/", "memory/", "voice/", "evaluation/", "chats/", "tools/")


@app.get("/")
def landing_page():
    if _INDEX_HTML and _INDEX_HTML.is_file():
        return FileResponse(_INDEX_HTML)
    return {
        "message": "Welcome to the LLM API!"
    }


@app.get("/api")
def api_info():
    return {
        "message": "Welcome to the LLM API!"
    }


@app.get("/health")
@app.get("/api/health")
def health_check():
    return {
        "status": "healthy"
    }


app.include_router(auth_router)
app.include_router(router)
app.include_router(rag_router)
app.include_router(voice_router)
app.include_router(evaluation_router)
app.include_router(memory_router)

if _FRONTEND_DIR and (_FRONTEND_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=str(_FRONTEND_DIR / "assets")), name="frontend-assets")


@app.get("/{full_path:path}", include_in_schema=False)
def spa_fallback(full_path: str):
    clean_path = full_path.lstrip("/")
    if clean_path == "api" or any(clean_path.startswith(prefix) for prefix in _API_PREFIXES):
        raise HTTPException(status_code=404, detail="Not Found")

    if _FRONTEND_DIR:
        rel_path = clean_path[4:] if clean_path.startswith("app/") else clean_path
        for check_path in (clean_path, rel_path):
            if not check_path:
                continue
            candidate = (_FRONTEND_DIR / check_path).resolve()
            try:
                candidate.relative_to(_FRONTEND_DIR)
            except ValueError:
                raise HTTPException(status_code=404, detail="Not Found")

            if candidate.is_file():
                return FileResponse(candidate)

        if clean_path in ("favicon.ico", "app/favicon.ico"):
            favicon_svg = _FRONTEND_DIR / "favicon.svg"
            if favicon_svg.is_file():
                return FileResponse(favicon_svg, media_type="image/svg+xml")
            return Response(status_code=204)

    if _INDEX_HTML and _INDEX_HTML.is_file():
        return FileResponse(_INDEX_HTML)

    raise HTTPException(status_code=404, detail="Not Found")
