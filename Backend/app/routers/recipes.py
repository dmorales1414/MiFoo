from datetime import datetime, timezone
from typing import Literal, Optional
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from postgrest.exceptions import APIError
from supabase import Client

from app.api_deps import get_current_user_id
from app.db.client import get_supabase
from app.schemas.recipe import (
    MAX_SHARED_MEALS,
    MIN_INGREDIENTS,
    CookRequest,
    CookResult,
    PhotoUpload,
    RecipeDetail,
    RecipeIn,
    RecipeSummary,
)
from app.services import moderation, pantry
from app.services.moderation import ContentError

SHARED_BEST_POOL = 200  # how many of the newest shared meals are ranked when sorting by best match
SUGGESTION_POOL = 100  # how many of the newest shared meals are checked for suggestions

router = APIRouter(prefix="/recipes", tags=["recipes"])

BUCKET = "recipe-photos"
EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}

# The backend uses the secret key, which BYPASSES row-level security. So every query below
# MUST filter on the signed-in user (recipes.user_id, items.user_id). Do not remove them.


def _db_error(exc: APIError) -> HTTPException:
    return HTTPException(status_code=400, detail=f"Database rejected the request: {exc.message}")


def _today():
    return datetime.now(timezone.utc).date()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _ts(value) -> Optional[datetime]:
    """A timestamp from the database (text or datetime), or None if missing / unreadable."""
    if isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(str(value)) if value else None
    except ValueError:
        return None


# ---- loading ------------------------------------------------------------------------------
def _own_recipe(db: Client, user_id: UUID, recipe_id: UUID) -> dict:
    rows = db.table("recipes").select("*").eq("id", str(recipe_id)).eq("user_id", str(user_id)).limit(1).execute().data
    if not rows:
        raise HTTPException(status_code=404, detail="Meal not found.")
    return rows[0]


def _viewable_recipe(db: Client, user_id: UUID, recipe_id: UUID) -> dict:
    """A meal you own, or any meal its owner has shared. Anything else looks like it does not exist."""
    rows = db.table("recipes").select("*").eq("id", str(recipe_id)).limit(1).execute().data
    if not rows or not (str(rows[0]["user_id"]) == str(user_id) or rows[0].get("is_shared")):
        raise HTTPException(status_code=404, detail="Meal not found.")
    return rows[0]


def _ingredient_rows(db: Client, recipe_ids: list[str]) -> dict[str, list[dict]]:
    grouped: dict[str, list[dict]] = {rid: [] for rid in recipe_ids}
    if recipe_ids:
        rows = db.table("recipe_ingredients").select("*").in_("recipe_id", recipe_ids).order("position").execute().data
        for row in rows:
            grouped.setdefault(str(row["recipe_id"]), []).append(row)
    return grouped


def _pantry_items(db: Client, user_id: UUID) -> list[dict]:
    return db.table("items").select("*").eq("user_id", str(user_id)).execute().data


def _author_names(db: Client, user_ids: set[str]) -> dict[str, str]:
    """Public display names (profiles are public by design: see sql/schema.sql)."""
    if not user_ids:
        return {}
    rows = db.table("profiles").select("*").in_("id", list(user_ids)).execute().data
    return {str(r["id"]): (r.get("display_name") or r.get("username") or "MiFoo user") for r in rows}


def _annotate_all(db: Client, viewer: UUID, recipes: list[dict]) -> list[dict]:
    """Summaries for these recipes, seen from the viewer's pantry, with the sharing fields filled in:
    who made it, whether the viewer saved it (and if it changed since they last looked), and
    (for the viewer's own shared meals) how many saved it."""
    if not recipes:
        return []
    ids = [str(r["id"]) for r in recipes]
    ingredients = _ingredient_rows(db, ids)
    items = _pantry_items(db, viewer)
    today = _today()

    # recipe id -> when the viewer last looked at that saved meal
    saved_by_me = {
        str(r["recipe_id"]): _ts(r.get("seen_at") or r.get("saved_at"))
        for r in db.table("saved_recipes").select("*").eq("user_id", str(viewer)).execute().data
    }
    my_shared = [str(r["id"]) for r in recipes if str(r["user_id"]) == str(viewer) and r.get("is_shared")]
    save_counts: dict[str, int] = {}
    if my_shared:
        for row in db.table("saved_recipes").select("*").in_("recipe_id", my_shared).execute().data:
            key = str(row["recipe_id"])
            save_counts[key] = save_counts.get(key, 0) + 1
    names = _author_names(db, {str(r["user_id"]) for r in recipes if str(r["user_id"]) != str(viewer)})

    out = []
    for recipe in recipes:
        rid, mine = str(recipe["id"]), str(recipe["user_id"]) == str(viewer)
        summary = pantry.annotate(recipe, ingredients[rid], items, today)
        summary["is_mine"] = mine
        summary["is_saved"] = (not mine) and rid in saved_by_me
        summary["author_name"] = None if mine else names.get(str(recipe["user_id"]), "MiFoo user")
        summary["save_count"] = save_counts.get(rid, 0) if mine else 0
        summary["updated_at"] = recipe.get("updated_at")
        updated, seen = _ts(recipe.get("updated_at")), saved_by_me.get(rid)
        summary["has_update"] = bool(summary["is_saved"] and updated and seen and updated > seen)
        out.append(summary)
    return out


def _detail(db: Client, user_id: UUID, recipe: dict) -> dict:
    annotated = _annotate_all(db, user_id, [recipe])[0]
    annotated["steps"] = list(recipe.get("steps") or [])
    return annotated


# ---- list / read --------------------------------------------------------------------------
@router.get("", response_model=list[RecipeSummary], response_model_by_alias=True)
def list_recipes(user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)):
    """The user's meals plus the shared meals they saved, best suggestion first (uses food that
    is about to expire). Saved meals count as the user's own for suggestions. A saved meal whose
    owner has since unshared it is left out."""
    recipes = db.table("recipes").select("*").eq("user_id", str(user_id)).execute().data
    saved_ids = [
        str(r["recipe_id"]) for r in db.table("saved_recipes").select("*").eq("user_id", str(user_id)).execute().data
    ]
    if saved_ids:
        recipes += db.table("recipes").select("*").in_("id", saved_ids).eq("is_shared", True).execute().data
    return pantry.recommended_order(_annotate_all(db, user_id, recipes))


# This route must stay ABOVE "/{recipe_id}", or "shared" would be read as a meal id.
@router.get("/shared", response_model=list[RecipeSummary], response_model_by_alias=True)
def shared_feed(
    q: str = Query(default="", max_length=100),
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0, le=5000),
    sort: Literal["newest", "best"] = Query(default="newest"),
    user_id: UUID = Depends(get_current_user_id),
    db: Client = Depends(get_supabase),
):
    """The Shared Meals feed: meals people shared (yours too), a page at a time. sort=newest is
    most recently shared first; sort=best ranks the newest SHARED_BEST_POOL shared meals by how
    well they fit the VIEWER's pantry (see pantry.match_score) before paging, so page 1 really
    holds the best matches and not just the latest shares."""
    query = db.table("recipes").select("*").eq("is_shared", True)
    text = " ".join(q.split())
    if text:
        escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        query = query.ilike("title", f"%{escaped}%")
    if sort == "best":
        rows = query.order("shared_at", desc=True).limit(SHARED_BEST_POOL).execute().data
        ranked = pantry.recommended_order(_annotate_all(db, user_id, rows))
        return ranked[offset : offset + limit]
    rows = query.order("shared_at", desc=True).limit(offset + limit).execute().data
    rows = sorted(rows, key=lambda r: str(r.get("shared_at") or ""), reverse=True)[offset : offset + limit]
    return _annotate_all(db, user_id, rows)


@router.get("/suggested", response_model=list[RecipeSummary], response_model_by_alias=True)
def suggested(
    limit: int = Query(default=8, ge=1, le=20),
    user_id: UUID = Depends(get_current_user_id),
    db: Client = Depends(get_supabase),
):
    """Shared meals by OTHER people that you have not saved, which fit your pantry right now:
    they use food that is about to expire, or you can already make them. Best fit first. Meals with
    fewer than MIN_INGREDIENTS ingredients (made before that rule) are never suggested.
    Used by the Home carousel so you can discover meals; opening one lets you save it."""
    saved = {
        str(r["recipe_id"]) for r in db.table("saved_recipes").select("*").eq("user_id", str(user_id)).execute().data
    }
    # Look at the newest shared meals only, so this stays fast as the feed grows.
    rows = (
        db.table("recipes").select("*").eq("is_shared", True).neq("user_id", str(user_id))
        .order("shared_at", desc=True).limit(SUGGESTION_POOL).execute().data
    )
    rows = [r for r in rows if str(r["id"]) not in saved]
    fits = [
        s for s in _annotate_all(db, user_id, rows)
        if s["ingredient_count"] >= MIN_INGREDIENTS  # older 1-2 ingredient meals are never suggested
        and (s["uses_expiring_soon"] or s["can_make_now"])
    ]
    return pantry.recommended_order(fits)[:limit]


@router.get("/{recipe_id}", response_model=RecipeDetail, response_model_by_alias=True)
def get_recipe(recipe_id: UUID, user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)):
    return _detail(db, user_id, _viewable_recipe(db, user_id, recipe_id))


# ---- create / replace / delete ------------------------------------------------------------
def _distinct_ingredients(names: list[str]) -> int:
    return len({" ".join(n.lower().split()) for n in names if n and n.strip()})


def _require_enough_ingredients(count: int, *, action: str = "save") -> None:
    if count < MIN_INGREDIENTS:
        raise ContentError(
            f"A meal needs at least {MIN_INGREDIENTS} different ingredients to {action}. "
            f"This one has {count}.",
            "ingredients",
        )


def _check_content(body: RecipeIn) -> None:
    """At least MIN_INGREDIENTS different ingredients, profanity in any text, then: the title must
    look like a meal and every ingredient like a food."""
    _require_enough_ingredients(_distinct_ingredients([i.name for i in body.ingredients]))
    moderation.require_clean(meal_name=body.title)
    moderation.require_clean_many("ingredients", [i.name for i in body.ingredients])
    moderation.require_clean_many("steps", body.steps)
    moderation.require_food("meal", [body.title], field="title")
    moderation.require_food("ingredient", [i.name for i in body.ingredients])


def _overview(body: RecipeIn) -> dict:
    return {
        "prep_minutes": body.prep_minutes,
        "cook_minutes": body.cook_minutes,
        "servings": body.servings,
        "calories_per_serving": body.calories_per_serving,
    }


def _ingredient_payload(recipe_id: str, body: RecipeIn) -> list[dict]:
    return [
        {"recipe_id": recipe_id, "name": ing.name, "quantity": ing.quantity, "unit": ing.unit, "position": i}
        for i, ing in enumerate(body.ingredients)
    ]


@router.post("", response_model=RecipeDetail, response_model_by_alias=True, status_code=201)
def create_recipe(body: RecipeIn, user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)):
    _check_content(body)
    try:
        recipe = db.table("recipes").insert(
            {"user_id": str(user_id), "title": body.title, "steps": body.steps, **_overview(body)}
        ).execute().data[0]
    except APIError as exc:
        raise _db_error(exc)
    try:
        db.table("recipe_ingredients").insert(_ingredient_payload(str(recipe["id"]), body)).execute()
    except APIError as exc:
        db.table("recipes").delete().eq("id", str(recipe["id"])).eq("user_id", str(user_id)).execute()  # undo
        raise _db_error(exc)
    return _detail(db, user_id, recipe)


@router.put("/{recipe_id}", response_model=RecipeDetail, response_model_by_alias=True)
def replace_recipe(
    recipe_id: UUID, body: RecipeIn, user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)
):
    _check_content(body)
    _own_recipe(db, user_id, recipe_id)
    old_ids = [str(r["id"]) for r in _ingredient_rows(db, [str(recipe_id)])[str(recipe_id)]]
    try:
        # Add the new ingredient rows FIRST, then remove the old ones, so a failure in the
        # middle can never leave the recipe with no ingredients.
        db.table("recipe_ingredients").insert(_ingredient_payload(str(recipe_id), body)).execute()
        if old_ids:
            db.table("recipe_ingredients").delete().in_("id", old_ids).execute()
        recipe = db.table("recipes").update(
            {
                "title": body.title,
                "steps": body.steps,
                **_overview(body),
                "updated_at": _now(),
            }
        ).eq("id", str(recipe_id)).eq("user_id", str(user_id)).execute().data[0]
    except APIError as exc:
        raise _db_error(exc)
    return _detail(db, user_id, recipe)


def _storage_path(url: Optional[str]) -> Optional[str]:
    marker = f"/{BUCKET}/"
    return url.split(marker, 1)[1].split("?")[0] if url and marker in url else None


def _remove_photo_file(db: Client, url: Optional[str]) -> None:
    path = _storage_path(url)
    if path:
        try:
            db.storage.from_(BUCKET).remove([path])
        except Exception:  # an orphaned file is harmless; never block the user over it
            pass


@router.delete("/{recipe_id}", status_code=204)
def delete_recipe(recipe_id: UUID, user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)):
    old_url = _own_recipe(db, user_id, recipe_id).get("image_url")
    db.table("recipes").delete().eq("id", str(recipe_id)).eq("user_id", str(user_id)).execute()
    _remove_photo_file(db, old_url)
    return Response(status_code=204)


# ---- sharing and saving -------------------------------------------------------------------
@router.post("/{recipe_id}/share", response_model=RecipeDetail, response_model_by_alias=True)
def share_recipe(recipe_id: UUID, user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)):
    """Puts your meal on the Shared Meals tab. Sharing again keeps the original share date.
    Limits (against spam): the meal needs at least MIN_INGREDIENTS different ingredients, and one
    account can have at most MAX_SHARED_MEALS meals shared at once (unshare one to free a slot)."""
    recipe = _own_recipe(db, user_id, recipe_id)
    if not recipe.get("is_shared"):
        rows = _ingredient_rows(db, [str(recipe_id)]).get(str(recipe_id), [])
        _require_enough_ingredients(_distinct_ingredients([r["name"] for r in rows]), action="share")
        shared_now = db.table("recipes").select("id").eq("user_id", str(user_id)).eq("is_shared", True).execute().data
        if len(shared_now) >= MAX_SHARED_MEALS:
            raise HTTPException(
                status_code=409,
                detail=f"You can share up to {MAX_SHARED_MEALS} meals at a time. Unshare one to share this one.",
            )
        recipe = db.table("recipes").update(
            {"is_shared": True, "shared_at": datetime.now(timezone.utc).isoformat()}
        ).eq("id", str(recipe_id)).eq("user_id", str(user_id)).execute().data[0]
    return _detail(db, user_id, recipe)


@router.delete("/{recipe_id}/share", response_model=RecipeDetail, response_model_by_alias=True)
def unshare_recipe(recipe_id: UUID, user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)):
    """Takes your meal off the Shared Meals tab. People who saved it stop seeing it (their saved
    row is kept, so it comes back if you share it again)."""
    recipe = _own_recipe(db, user_id, recipe_id)
    if recipe.get("is_shared"):
        recipe = db.table("recipes").update(
            {"is_shared": False, "shared_at": None}
        ).eq("id", str(recipe_id)).eq("user_id", str(user_id)).execute().data[0]
    return _detail(db, user_id, recipe)


@router.post("/{recipe_id}/save", response_model=RecipeDetail, response_model_by_alias=True)
def save_recipe(recipe_id: UUID, user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)):
    """Adds someone else's shared meal to your list. Nothing is copied: you see the owner's meal."""
    recipe = _viewable_recipe(db, user_id, recipe_id)
    if str(recipe["user_id"]) == str(user_id):
        raise HTTPException(status_code=400, detail="That meal is already yours.")
    already = db.table("saved_recipes").select("*").eq("user_id", str(user_id)).eq("recipe_id", str(recipe_id)).execute().data
    if not already:
        try:
            db.table("saved_recipes").insert(
                {"user_id": str(user_id), "recipe_id": str(recipe_id), "seen_at": _now()}
            ).execute()
        except APIError as exc:
            raise _db_error(exc)
    return _detail(db, user_id, recipe)


@router.post("/{recipe_id}/seen", status_code=204)
def mark_seen(recipe_id: UUID, user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)):
    """You looked at a meal you saved: its "updated" notification goes away until the owner edits it again.
    Does nothing for meals you have not saved."""
    db.table("saved_recipes").update({"seen_at": _now()}).eq("user_id", str(user_id)).eq("recipe_id", str(recipe_id)).execute()
    return Response(status_code=204)


@router.delete("/{recipe_id}/save", status_code=204)
def unsave_recipe(recipe_id: UUID, user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)):
    db.table("saved_recipes").delete().eq("user_id", str(user_id)).eq("recipe_id", str(recipe_id)).execute()
    return Response(status_code=204)


# ---- photo --------------------------------------------------------------------------------
@router.put("/{recipe_id}/photo", response_model=RecipeDetail, response_model_by_alias=True)
def set_photo(
    recipe_id: UUID, body: PhotoUpload, user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)
):
    old_url = _own_recipe(db, user_id, recipe_id).get("image_url")
    try:
        data = body.decode()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    moderation.require_safe_photo(data, body.content_type)  # rejects inappropriate photos (422)

    path = f"{user_id}/{recipe_id}-{uuid4().hex[:8]}.{EXTENSIONS[body.content_type]}"
    try:
        db.storage.from_(BUCKET).upload(path, data, {"content-type": body.content_type})
        url = db.storage.from_(BUCKET).get_public_url(path)
    except Exception:
        raise HTTPException(
            status_code=502,
            detail="Could not store the photo. Did you run backend/sql/schema.sql? It creates the recipe-photos bucket.",
        )
    # A new photo counts as a change, so people who saved the meal hear about it.
    updated = db.table("recipes").update({"image_url": url, "updated_at": _now()}).eq("id", str(recipe_id)).eq("user_id", str(user_id)).execute().data[0]
    _remove_photo_file(db, old_url)
    return _detail(db, user_id, updated)


@router.delete("/{recipe_id}/photo", response_model=RecipeDetail, response_model_by_alias=True)
def remove_photo(recipe_id: UUID, user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)):
    old_url = _own_recipe(db, user_id, recipe_id).get("image_url")
    updated = db.table("recipes").update({"image_url": None, "updated_at": _now()}).eq("id", str(recipe_id)).eq("user_id", str(user_id)).execute().data[0]
    _remove_photo_file(db, old_url)
    return _detail(db, user_id, updated)


# ---- "I cooked this" ----------------------------------------------------------------------
@router.post("/{recipe_id}/cook", response_model=CookResult, response_model_by_alias=True)
def cook(
    recipe_id: UUID, body: CookRequest, user_id: UUID = Depends(get_current_user_id), db: Client = Depends(get_supabase)
):
    """Uses up pantry items: each chosen item loses the amount used, and is removed when none is left.
    Only items that match one of this recipe's ingredients are accepted."""
    detail = _detail(db, user_id, _viewable_recipe(db, user_id, recipe_id))
    allowed = {str(m["id"]) for ing in detail["ingredients"] for m in ing["matches"]}

    wanted: dict[str, int] = {}
    for use in body.items:
        key = str(use.item_id)
        if key in allowed:
            wanted[key] = wanted.get(key, 0) + use.amount  # the same item listed twice adds up
    if not wanted:
        return CookResult(updated=0, removed=0)

    items = db.table("items").select("*").eq("user_id", str(user_id)).in_("id", list(wanted)).execute().data
    updated = removed = 0
    try:
        for item in items:
            left = item["quantity"] - wanted[str(item["id"])]
            if left <= 0:  # used all of it (or asked for more than there is)
                db.table("items").delete().eq("id", item["id"]).eq("user_id", str(user_id)).execute()
                removed += 1
            else:
                db.table("items").update({"quantity": left}).eq("id", item["id"]).eq("user_id", str(user_id)).execute()
                updated += 1
    except APIError as exc:
        raise _db_error(exc)
    return CookResult(updated=updated, removed=removed)
