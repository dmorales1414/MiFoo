from datetime import date, datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import Field, field_validator, model_validator

from app.schemas.base import CamelModel

# packaged: has an expiration date.
# produce / home_cooked / street_food: NO expiration date. They are tracked by how long they have
# been stored, with a reminder every week (produce) or every day (home cooked, street food).
ItemCategory = Literal["packaged", "produce", "home_cooked", "street_food"]
TIME_TRACKED_CATEGORIES = frozenset({"produce", "home_cooked", "street_food"})
# Days between "still good?" reminders for each time-tracked category (same numbers as the app:
# frontend/src/utils/expiry.ts STORED_INTERVAL_DAYS).
REMINDER_EVERY_DAYS = {"produce": 7, "home_cooked": 1, "street_food": 1}
# Where the item is kept. Shown as the Fridge / Freezer / Pantry tabs in the app.
ItemLocation = Literal["fridge", "freezer", "pantry"]


def _clean_classification(value):
    """"  ice   cream " -> "ice cream"; blank -> None (the app shows a fallback label)."""
    if not isinstance(value, str):
        return value
    cleaned = " ".join(value.split())
    return cleaned or None


class ItemBase(CamelModel):
    item_name: str = Field(min_length=1, max_length=200)
    category: ItemCategory
    # Packaged food needs an expiration date. Produce, home cooked and street food never have
    # one: they are tracked by how long they have been stored (date_added).
    expiration_date: Optional[date] = None
    quantity: int = Field(default=1, ge=1)
    location: ItemLocation = "pantry"
    # What kind of food it is, as the user describes it ("Ice Cream", "Produce", "Dairy").
    # Free text. The app picks `category` from it ("Produce" -> produce, "Home Cooked" -> home_cooked).
    classification: Optional[str] = Field(default=None, max_length=60)

    _clean_classification = field_validator("classification", mode="before")(_clean_classification)

    @model_validator(mode="after")
    def packaged_needs_expiration(self):
        if self.category == "packaged" and self.expiration_date is None:
            raise ValueError("expirationDate is required for packaged items")
        if self.category in TIME_TRACKED_CATEGORIES:
            self.expiration_date = None  # these never expire; they are tracked by time stored
        return self


class ItemCreate(ItemBase):
    """Body of POST /items. The server adds id, user_id and date_added."""


class ItemUpdate(CamelModel):
    """Body of PATCH /items/{id}. Every field optional."""

    item_name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    category: Optional[ItemCategory] = None
    expiration_date: Optional[date] = None
    quantity: Optional[int] = Field(default=None, ge=1)
    location: Optional[ItemLocation] = None
    classification: Optional[str] = Field(default=None, max_length=60)

    _clean_classification = field_validator("classification", mode="before")(_clean_classification)


class RemoveRequest(CamelModel):
    """Body of POST /items/{id}/remove: how many of this item were used up or thrown away."""

    amount: int = Field(ge=1, le=100000)


class Item(ItemBase):
    """A row of the `items` table (UML: Item)."""

    id: UUID
    user_id: UUID
    date_added: datetime


class RemoveResult(CamelModel):
    """`removed` is true when nothing was left and the item was deleted (`item` is then empty)."""

    removed: bool
    item: Optional[Item] = None
