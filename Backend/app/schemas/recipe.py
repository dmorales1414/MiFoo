import base64
import binascii
import re
from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import Field, field_validator

from app.schemas.base import CamelModel

MAX_PHOTO_BYTES = 5 * 1024 * 1024
MAX_SERVINGS = 999
# Limits that stop spam (see README "Limits"): a meal needs at least this many DIFFERENT ingredients, and
# one account can have at most this many meals shared at once. The app has the same numbers in
# frontend/src/features/recipes/limits.ts.
MIN_INGREDIENTS = 3
MAX_SHARED_MEALS = 5


def _clean(value):
    return " ".join(value.split()) if isinstance(value, str) else value


# ---- what the app sends ------------------------------------------------------------------
class IngredientIn(CamelModel):
    name: str = Field(min_length=1, max_length=100)
    quantity: float = Field(gt=0, le=100000)
    unit: Optional[str] = Field(default=None, max_length=20)

    _clean_name = field_validator("name", "unit", mode="before")(_clean)

    @field_validator("unit")
    @classmethod
    def empty_unit_is_none(cls, v):
        return v or None

    @field_validator("quantity")
    @classmethod
    def at_most_two_decimals(cls, v):
        v = round(v, 2)  # the database column keeps 2 decimals
        if v <= 0:
            raise ValueError("quantity must be at least 0.01")
        return v


class RecipeIn(CamelModel):
    """Body of POST /recipes and PUT /recipes/{id}. A title, at least MIN_INGREDIENTS different
    ingredients and at least one step are required (the Create recipe screen enforces the same;
    the ingredient minimum is checked in the router so the message is friendly)."""

    title: str = Field(min_length=1, max_length=200)
    ingredients: list[IngredientIn] = Field(min_length=1, max_length=60)
    steps: list[str] = Field(min_length=1, max_length=60)
    # Overview (all optional): shown on the meal and on the Shared Meals cards.
    prep_minutes: Optional[int] = Field(default=None, ge=0, le=14400)
    cook_minutes: Optional[int] = Field(default=None, ge=0, le=14400)
    servings: Optional[str] = Field(default=None, max_length=20)  # text so "5 - 8" works
    calories_per_serving: Optional[int] = Field(default=None, ge=0, le=10000)

    _clean_title = field_validator("title", "servings", mode="before")(_clean)

    @field_validator("servings")
    @classmethod
    def servings_number_or_range(cls, v):
        """One number ("4") or a range ("5 - 8"), each 1 to 999, smaller first. Stored as "5 - 8".
        Same rule as parseServings in the app (features/recipes/overview.ts)."""
        if not v:
            return None
        text = re.sub("[‐-―−﹘﹣－]", "-", v)  # long dashes, minus sign
        m = re.fullmatch(r"(\d+) ?- ?(\d+)|(\d+)", text, re.ASCII)  # plain 0-9 only, like the app
        if not m:
            raise ValueError('servings must be a number like 4 or a range like 5 - 8')
        low, high = (int(m[1]), int(m[2])) if m[1] else (int(m[3]), int(m[3]))
        if not (1 <= low <= MAX_SERVINGS and 1 <= high <= MAX_SERVINGS):
            raise ValueError(f"servings must be between 1 and {MAX_SERVINGS}")
        if high < low:
            raise ValueError("put the smaller number first, like 5 - 8")
        return str(low) if low == high else f"{low} - {high}"

    @field_validator("steps", mode="before")
    @classmethod
    def clean_steps(cls, value):
        if not isinstance(value, list):
            return value
        steps = [" ".join(s.split()) for s in value if isinstance(s, str)]
        return [s for s in steps if s]  # blank steps are dropped

    @field_validator("steps")
    @classmethod
    def step_length(cls, value):
        if any(len(s) > 1000 for s in value):
            raise ValueError("A step can be at most 1000 characters.")
        return value


class PhotoUpload(CamelModel):
    image_base64: str = Field(min_length=1)
    content_type: Literal["image/jpeg", "image/png", "image/webp"] = "image/jpeg"

    def decode(self) -> bytes:
        try:
            raw = base64.b64decode(self.image_base64, validate=True)
        except (binascii.Error, ValueError):
            raise ValueError("The photo data is not valid base64.")
        if not raw:
            raise ValueError("The photo is empty.")
        if len(raw) > MAX_PHOTO_BYTES:
            raise ValueError("That photo is too large (5 MB maximum).")
        return raw


class CookItem(CamelModel):
    item_id: UUID
    amount: int = Field(ge=1, le=1000)  # how many of this item were used


class CookRequest(CamelModel):
    """Pantry items to use up when the user says "I cooked this", and how many of each."""

    items: list[CookItem] = Field(max_length=100)


# ---- what the app gets back --------------------------------------------------------------
class PantryMatch(CamelModel):
    id: UUID
    item_name: str
    quantity: int
    expiring_soon: bool


class IngredientOut(CamelModel):
    id: UUID
    name: str
    quantity: float
    unit: Optional[str] = None
    in_pantry: bool = False
    matches: list[PantryMatch] = []


class RecipeSummary(CamelModel):
    """One row of the Meals list / Home carousel."""

    id: UUID
    title: str
    image_url: Optional[str] = None
    created_at: datetime
    ingredient_count: int
    ingredients_owned: int  # how many ingredient lines have a matching item in the pantry
    can_make_now: bool  # every ingredient is in the pantry
    uses_expiring_soon: list[str] = []  # names of pantry items this recipe would use up
    matched_item_ids: list[UUID] = []  # ids of the stored items its ingredients match (Item Info screen)
    # Overview (any of these can be missing)
    prep_minutes: Optional[int] = None
    cook_minutes: Optional[int] = None
    servings: Optional[str] = None
    calories_per_serving: Optional[int] = None
    # Sharing
    is_shared: bool = False  # the owner shared it on the Shared Meals tab
    is_mine: bool = True  # false for someone else's meal that you saved or are browsing
    is_saved: bool = False  # you saved this shared meal to your list (only for meals that are not yours)
    author_name: Optional[str] = None  # who made it; null when it is yours
    save_count: int = 0  # how many other people saved your shared meal (only filled for your own)
    updated_at: Optional[datetime] = None  # last time the owner edited it (text, steps, overview or photo)
    has_update: bool = False  # a meal you saved that the owner changed since you last opened it


class RecipeDetail(RecipeSummary):
    steps: list[str]
    ingredients: list[IngredientOut]


class CookResult(CamelModel):
    updated: int
    removed: int


class IngredientSuggestion(CamelModel):
    name: str
    note: Optional[str] = None
    source: Literal["pantry", "common"]
    default_unit: Optional[str] = None
