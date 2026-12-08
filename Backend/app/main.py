import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.routers import auth, health, ingredients, items, me, products, recipes
from app.services.auth import AuthFailure
from app.services.moderation import ContentError

app = FastAPI(title="MiFoo API")

# The mobile app is not a browser, so CORS mostly matters for web testing.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ContentError)
async def content_error(_request: Request, exc: ContentError):
    """422 with the field to highlight: {"detail": "...", "field": "steps", "index": 2}."""
    body: dict = {"detail": exc.detail, "field": exc.field}
    if exc.index is not None:
        body["index"] = exc.index
    return JSONResponse(status_code=422, content=body)


@app.exception_handler(AuthFailure)
async def auth_failure_handler(_request: Request, exc: AuthFailure):
    headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail}, headers=headers)


@app.exception_handler(httpx.TransportError)
async def database_unreachable_handler(_request: Request, exc: httpx.TransportError):
    """Any route that loses its connection to Supabase answers 503 ("try again") instead of a bare 500."""
    return JSONResponse(
        status_code=503,
        content={"detail": "The database could not be reached. Please try again in a moment."},
    )


@app.get("/", include_in_schema=False)
def root():
    return {"name": "MiFoo API", "docs": "/docs", "health": "/health", "dbHealth": "/health/db"}


app.include_router(health.router)
app.include_router(auth.router)
app.include_router(me.router)
app.include_router(products.router)
app.include_router(items.router)
app.include_router(recipes.router)
app.include_router(ingredients.router)
