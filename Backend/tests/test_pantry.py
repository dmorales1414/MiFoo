from datetime import date

from app.services.pantry import is_expiring_soon, matches_for, name_tokens, names_match, recommended_order

TODAY = date(2026, 11, 3)


def test_names_match_handles_plurals_and_descriptors():
    assert names_match("lemon", "Fresh Lemons")
    assert names_match("tomatoes", "Tomato")
    assert names_match("yogurt", "Greek Yogurt")
    assert names_match("whole wheat pasta", "Pasta")
    assert names_match("cherries", "cherry")
    assert not names_match("chicken broth", "Chicken Breast")
    assert not names_match("", "Milk")
    assert names_match("rice", "rice vinegar")  # known limit: shorter names match longer ones
    assert name_tokens("Hummus") == {"hummus"}


def test_expiring_soon_rules():
    assert is_expiring_soon({"expiration_date": "2026-11-05"}, TODAY)
    assert is_expiring_soon({"expiration_date": "2026-11-08"}, TODAY)
    assert not is_expiring_soon({"expiration_date": "2026-11-09"}, TODAY)
    assert is_expiring_soon({"expiration_date": "2026-11-01"}, TODAY)  # already expired counts
    # Produce, home cooked and street food never expire: however long they have been stored.
    for category in ("produce", "home_cooked", "street_food"):
        old = {"expiration_date": None, "category": category, "date_added": "2026-09-01T08:00:00+00:00"}
        assert not is_expiring_soon(old, TODAY)
        assert not is_expiring_soon({**old, "expiration_date": "2026-11-01"}, TODAY)  # even a leftover old date


def test_matches_put_expiring_first():
    items = [
        {"id": "a", "item_name": "Lemon", "quantity": 1, "category": "packaged", "expiration_date": "2026-12-01"},
        {"id": "b", "item_name": "Lemons", "quantity": 2, "category": "packaged", "expiration_date": "2026-11-04"},
    ]
    found = matches_for("lemon", items, TODAY)
    assert [m["id"] for m in found] == ["b", "a"]


def test_recommended_order():
    def s(name, owned, total, expiring, created):
        return {"title": name, "ingredients_owned": owned, "ingredient_count": total,
                "uses_expiring_soon": expiring, "created_at": created}
    out = recommended_order([
        s("old-complete", 3, 3, [], "2026-10-01"),
        s("uses-spinach", 1, 4, ["Spinach"], "2026-10-02"),
        s("new-complete", 3, 3, [], "2026-10-20"),
        s("nothing-owned", 0, 5, [], "2026-10-25"),
        s("half", 2, 4, [], "2026-10-26"),
    ])
    # Best pantry match first (newest wins a tie); a little expiring food never beats a much better fit.
    assert [r["title"] for r in out] == ["new-complete", "old-complete", "half", "uses-spinach", "nothing-owned"]


def test_expiring_food_breaks_close_calls_and_small_pantries_are_fair():
    def s(name, owned, total, expiring, created="2026-10-01"):
        return {"title": name, "ingredients_owned": owned, "ingredient_count": total,
                "uses_expiring_soon": expiring, "created_at": created}
    out = recommended_order([s("plain-3of4", 3, 4, []), s("expiring-3of4", 3, 4, ["Milk"])])
    assert [r["title"] for r in out] == ["expiring-3of4", "plain-3of4"]
    # A 1-ingredient meal with its only ingredient owned beats a 10-ingredient meal with 7 owned.
    out = recommended_order([s("big", 7, 10, []), s("tiny", 1, 1, [])])
    assert [r["title"] for r in out] == ["tiny", "big"]


def test_annotate_lists_matched_item_ids():
    from app.services.pantry import annotate
    items = [
        {"id": "a", "item_name": "Lemons", "quantity": 1, "category": "packaged", "expiration_date": "2026-12-01"},
        {"id": "b", "item_name": "Butter", "quantity": 1, "category": "packaged", "expiration_date": "2026-12-01"},
    ]
    rows = [
        {"id": "r1", "name": "lemon", "quantity": 1, "unit": None, "position": 0},
        {"id": "r2", "name": "flour", "quantity": 2, "unit": "cup", "position": 1},
    ]
    out = annotate({"id": "x", "title": "T", "created_at": "2026-10-01"}, rows, items, TODAY)
    assert out["matched_item_ids"] == ["a"]
