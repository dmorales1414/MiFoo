import base64
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.db.client import get_auth_client_factory, get_supabase
from app.main import app
from app.services import auth as auth_service
from tests.fakes import FakeAuth, FakeAuthClient, FakeDB
from tests.test_auth import SIGNUP, bearer, signup

SOON = (date.today() + timedelta(days=2)).isoformat()
LATER = (date.today() + timedelta(days=60)).isoformat()

PASTA = {
    "title": "Garlic Pasta",
    "ingredients": [
        {"name": "spaghetti", "quantity": 8, "unit": "oz"},
        {"name": "garlic", "quantity": 3, "unit": "cloves"},
        {"name": "olive oil", "quantity": 2, "unit": "tbsp"},
    ],
    "steps": ["Boil the pasta.", "Fry the garlic.", "Toss together."],
}


@pytest.fixture
def world():
    db = FakeDB()
    fake = FakeAuth(db)
    auth_service.clear_token_cache()
    app.dependency_overrides[get_supabase] = lambda: db
    app.dependency_overrides[get_auth_client_factory] = lambda: (lambda: FakeAuthClient(fake))
    c = TestClient(app)
    h = bearer(signup(c))
    yield c, db, h
    app.dependency_overrides.clear()


def add_item(c, h, name, days=SOON, qty=1, category="packaged"):
    r = c.post("/items", headers=h, json={"itemName": name, "category": category, "expirationDate": days, "quantity": qty})
    assert r.status_code == 201, r.text
    return r.json()


def test_create_and_read_recipe(world):
    c, db, h = world
    r = c.post("/recipes", headers=h, json=PASTA)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["title"] == "Garlic Pasta" and body["steps"][1] == "Fry the garlic."
    assert [i["name"] for i in body["ingredients"]] == ["spaghetti", "garlic", "olive oil"]
    assert body["ingredientCount"] == 3 and body["ingredientsOwned"] == 0 and body["canMakeNow"] is False
    assert c.get(f"/recipes/{body['id']}", headers=h).json()["title"] == "Garlic Pasta"
    assert len(c.get("/recipes", headers=h).json()) == 1


@pytest.mark.parametrize("patch", [{"ingredients": []}, {"steps": ["  "]}, {"title": " "}])
def test_create_requires_all_parts(world, patch):
    c, _, h = world
    assert c.post("/recipes", headers=h, json={**PASTA, **patch}).status_code == 422


def test_requires_login(world):
    c, _, _ = world
    assert c.get("/recipes").status_code == 401
    assert c.post("/recipes", json=PASTA).status_code == 401
    assert c.get("/ingredients/suggest?q=le").status_code == 401


def test_pantry_matching_and_expiring(world):
    c, _, h = world
    add_item(c, h, "Spaghetti", LATER)
    add_item(c, h, "Garlic", SOON)
    rid = c.post("/recipes", headers=h, json=PASTA).json()["id"]
    d = c.get(f"/recipes/{rid}", headers=h).json()
    assert d["ingredientsOwned"] == 2 and d["canMakeNow"] is False
    assert d["usesExpiringSoon"] == ["Garlic"]
    by_name = {i["name"]: i for i in d["ingredients"]}
    assert by_name["garlic"]["inPantry"] and by_name["garlic"]["matches"][0]["expiringSoon"]
    assert not by_name["olive oil"]["inPantry"]
    add_item(c, h, "Olive Oil", LATER)
    assert c.get(f"/recipes/{rid}", headers=h).json()["canMakeNow"] is True


def test_list_is_recommended_order(world):
    c, _, h = world
    add_item(c, h, "Spinach", SOON)
    plain = c.post("/recipes", headers=h, json={**PASTA, "title": "Plain"}).json()
    spin = c.post("/recipes", headers=h, json={
        "title": "Spinach Soup", "ingredients": [{"name": "spinach", "quantity": 2, "unit": "cup"}, {"name": "garlic", "quantity": 1, "unit": None}, {"name": "olive oil", "quantity": 1, "unit": None}], "steps": ["Cook."]}).json()
    titles = [r["title"] for r in c.get("/recipes", headers=h).json()]
    assert titles == ["Spinach Soup", "Plain"], (titles, plain["id"], spin["id"])


def test_replace_recipe(world):
    c, db, h = world
    rid = c.post("/recipes", headers=h, json=PASTA).json()["id"]
    edit = {"title": "Better Pasta", "ingredients": [{"name": "penne", "quantity": 1.5, "unit": "cup"}, {"name": "garlic", "quantity": 1, "unit": None}, {"name": "basil", "quantity": 1, "unit": None}], "steps": ["Cook it."]}
    r = c.put(f"/recipes/{rid}", headers=h, json=edit)
    assert r.status_code == 200
    d = r.json()
    assert d["title"] == "Better Pasta" and [i["name"] for i in d["ingredients"]] == ["penne", "garlic", "basil"] and d["steps"] == ["Cook it."]
    assert len(db.tables["recipe_ingredients"]) == 3  # old rows gone


def test_recipes_are_private_to_their_owner(world):
    c, db, h = world
    rid = c.post("/recipes", headers=h, json=PASTA).json()["id"]
    other = bearer(signup(c, email="b@example.com", username="bob_b"))
    assert c.get("/recipes", headers=other).json() == []
    assert c.get(f"/recipes/{rid}", headers=other).status_code == 404
    assert c.put(f"/recipes/{rid}", headers=other, json=PASTA).status_code == 404
    assert c.delete(f"/recipes/{rid}", headers=other).status_code == 404
    assert c.put(f"/recipes/{rid}/photo", headers=other, json={"imageBase64": "AAAA"}).status_code == 404
    assert c.post(f"/recipes/{rid}/cook", headers=other, json={"items": []}).status_code == 404
    assert c.get(f"/recipes/{rid}", headers=h).status_code == 200


def test_delete_recipe(world):
    c, db, h = world
    rid = c.post("/recipes", headers=h, json=PASTA).json()["id"]
    assert c.delete(f"/recipes/{rid}", headers=h).status_code == 204
    assert c.get(f"/recipes/{rid}", headers=h).status_code == 404
    assert db.tables["recipes"] == []


def test_photo_upload_replace_and_remove(world):
    c, db, h = world
    rid = c.post("/recipes", headers=h, json=PASTA).json()["id"]
    png = base64.b64encode(b"\x89PNG fake bytes").decode()
    r = c.put(f"/recipes/{rid}/photo", headers=h, json={"imageBase64": png, "contentType": "image/png"})
    assert r.status_code == 200 and "/recipe-photos/" in r.json()["imageUrl"] and r.json()["imageUrl"].endswith(".png")
    assert len(db.storage.files) == 1
    first = next(iter(db.storage.files))
    assert first.startswith(db.tables["recipes"][0]["user_id"] + "/")

    r2 = c.put(f"/recipes/{rid}/photo", headers=h, json={"imageBase64": png})
    assert r2.status_code == 200 and len(db.storage.files) == 1 and first not in db.storage.files  # old file replaced

    assert c.put(f"/recipes/{rid}/photo", headers=h, json={"imageBase64": "!!not base64!!"}).status_code == 400
    assert c.put(f"/recipes/{rid}/photo", headers=h, json={"imageBase64": png, "contentType": "image/gif"}).status_code == 422

    assert c.delete(f"/recipes/{rid}/photo", headers=h).json()["imageUrl"] is None
    assert db.storage.files == {}
    c.put(f"/recipes/{rid}/photo", headers=h, json={"imageBase64": png})
    c.delete(f"/recipes/{rid}", headers=h)
    assert db.storage.files == {}  # deleting the recipe deletes its photo


def test_cook_uses_chosen_amounts_of_matching_items_only(world):
    c, db, h = world
    garlic = add_item(c, h, "Garlic", SOON, qty=5)
    oil = add_item(c, h, "Olive Oil", LATER, qty=1)
    pasta = add_item(c, h, "Spaghetti", LATER, qty=2)
    milk = add_item(c, h, "Milk", LATER, qty=2)  # not in the recipe
    rid = c.post("/recipes", headers=h, json=PASTA).json()["id"]
    use = lambda item, n: {"itemId": item["id"], "amount": n}
    r = c.post(f"/recipes/{rid}/cook", headers=h, json={"items": [use(garlic, 3), use(oil, 1), use(pasta, 9), use(milk, 1)]})
    assert r.status_code == 200 and r.json() == {"updated": 1, "removed": 2}  # asking for more than exists uses it all up
    left = {i["itemName"]: i["quantity"] for i in c.get("/items", headers=h).json()}
    assert left == {"Garlic": 2, "Milk": 2}
    assert c.post(f"/recipes/{rid}/cook", headers=h, json={"items": []}).json() == {"updated": 0, "removed": 0}
    assert c.post(f"/recipes/{rid}/cook", headers=h, json={"items": [use(garlic, 0)]}).status_code == 422


def test_cook_same_item_twice_adds_up(world):
    c, _, h = world
    garlic = add_item(c, h, "Garlic", SOON, qty=5)
    rid = c.post("/recipes", headers=h, json=PASTA).json()["id"]
    c.post(f"/recipes/{rid}/cook", headers=h, json={"items": [{"itemId": garlic["id"], "amount": 1}, {"itemId": garlic["id"], "amount": 2}]})
    assert c.get("/items", headers=h).json()[0]["quantity"] == 2


def test_ingredient_suggestions(world):
    c, _, h = world
    add_item(c, h, "Lemon Juice", LATER, qty=2)
    r = c.get("/ingredients/suggest?q=lemon", headers=h).json()
    assert r[0]["source"] == "pantry" and r[0]["name"] == "Lemon Juice" and "2 left" in r[0]["note"]
    assert any(s["name"] == "Fresh lemon" and s["note"] == "Juice or zest" and s["source"] == "common" for s in r)
    assert c.get("/ingredients/suggest?q=zzzzqq", headers=h).json() == []
    assert c.get("/ingredients/suggest?q=", headers=h).status_code == 422
    assert len(c.get("/ingredients/suggest?q=e", headers=h).json()) <= 8


# ---- overview ----------------------------------------------------------------------------
OVERVIEW = {"prepMinutes": 20, "cookMinutes": 50, "servings": "5 - 8", "caloriesPerServing": 160}


def test_overview_is_saved_and_optional(world):
    c, _, h = world
    plain = c.post("/recipes", headers=h, json=PASTA).json()
    assert plain["prepMinutes"] is None and plain["servings"] is None and plain["caloriesPerServing"] is None
    r = c.post("/recipes", headers=h, json={**PASTA, **OVERVIEW})
    assert r.status_code == 201, r.text
    body = r.json()
    assert (body["prepMinutes"], body["cookMinutes"], body["servings"], body["caloriesPerServing"]) == (20, 50, "5 - 8", 160)
    # replacing without the overview clears it; blank servings count as none
    again = c.put(f"/recipes/{body['id']}", headers=h, json={**PASTA, "servings": "  "}).json()
    assert again["prepMinutes"] is None and again["servings"] is None


@pytest.mark.parametrize(
    "typed, stored",
    [("4", "4"), ("5-8", "5 - 8"), ("5 -8", "5 - 8"), ("05 - 08", "5 - 8"), ("5 – 8", "5 - 8"), ("6 - 6", "6"), ("999", "999")],
)
def test_servings_are_tidied(world, typed, stored):
    c, _, h = world
    r = c.post("/recipes", headers=h, json={**PASTA, "servings": typed})
    assert r.status_code == 201, r.text
    assert r.json()["servings"] == stored


@pytest.mark.parametrize("typed", ["four", "4 people", "-4", "0", "0 - 4", "5 -", "5 8", "8 - 5", "1000", "5 - 8 - 10", "4.5"])
def test_servings_must_be_a_number_or_range(world, typed):
    c, _, h = world
    assert c.post("/recipes", headers=h, json={**PASTA, "servings": typed}).status_code == 422


@pytest.mark.parametrize("bad", [{"prepMinutes": -1}, {"cookMinutes": 99999}, {"caloriesPerServing": -5}, {"servings": "x" * 21}])
def test_overview_limits(world, bad):
    c, _, h = world
    assert c.post("/recipes", headers=h, json={**PASTA, **bad}).status_code == 422


# ---- sharing and saving ------------------------------------------------------------------
@pytest.fixture
def two(world):
    c, db, h = world
    other = bearer(signup(c, email="b@example.com", username="bob_b", displayName="Bob Baker"))
    return c, db, h, other


def make_shared(c, h, **extra):
    rid = c.post("/recipes", headers=h, json={**PASTA, **extra}).json()["id"]
    r = c.post(f"/recipes/{rid}/share", headers=h)
    assert r.status_code == 200 and r.json()["isShared"] is True
    return rid


def test_share_and_unshare_toggle_the_feed(two):
    c, db, h, other = two
    rid = c.post("/recipes", headers=h, json=PASTA).json()["id"]
    assert c.get("/recipes/shared", headers=other).json() == []  # not shared yet
    assert c.get(f"/recipes/{rid}", headers=other).status_code == 404

    assert c.post(f"/recipes/{rid}/share", headers=h).json()["isShared"] is True
    feed = c.get("/recipes/shared", headers=other).json()
    assert [m["id"] for m in feed] == [rid]
    assert feed[0]["isMine"] is False and feed[0]["authorName"] == "Daniel Morales" and feed[0]["isSaved"] is False
    assert c.get(f"/recipes/{rid}", headers=other).status_code == 200  # read-only view works

    assert c.delete(f"/recipes/{rid}/share", headers=h).json()["isShared"] is False
    assert c.get("/recipes/shared", headers=other).json() == []
    assert c.get(f"/recipes/{rid}", headers=other).status_code == 404


def test_feed_includes_your_own_marked_as_yours_and_searches_titles(two):
    c, _, h, other = two
    make_shared(c, h)
    make_shared(c, other, title="Tomato Soup")
    mine = c.get("/recipes/shared", headers=h).json()
    assert {m["title"]: m["isMine"] for m in mine} == {"Garlic Pasta": True, "Tomato Soup": False}
    assert [m["title"] for m in c.get("/recipes/shared?q=soup", headers=h).json()] == ["Tomato Soup"]
    assert c.get("/recipes/shared?q=zzz", headers=h).json() == []
    assert c.get("/recipes/shared?q=100%25", headers=h).json() == []  # % is a plain character, not a wildcard


def test_feed_pages(two):
    c, _, h, _ = two
    for n in range(3):
        make_shared(c, h, title=f"Meal {n}")
    assert len(c.get("/recipes/shared?limit=2", headers=h).json()) == 2
    assert len(c.get("/recipes/shared?limit=2&offset=2", headers=h).json()) == 1


def test_pantry_match_in_the_feed_uses_the_viewers_pantry(two):
    c, _, h, other = two
    make_shared(c, h)
    add_item(c, other, "Spaghetti", LATER)
    assert c.get("/recipes/shared", headers=other).json()[0]["ingredientsOwned"] == 1
    assert c.get("/recipes/shared", headers=h).json()[0]["ingredientsOwned"] == 0


def test_only_the_owner_can_share_edit_or_delete(two):
    c, _, h, other = two
    rid = make_shared(c, h)
    assert c.post(f"/recipes/{rid}/share", headers=other).status_code == 404
    assert c.delete(f"/recipes/{rid}/share", headers=other).status_code == 404
    assert c.put(f"/recipes/{rid}", headers=other, json=PASTA).status_code == 404
    assert c.delete(f"/recipes/{rid}", headers=other).status_code == 404
    assert c.put(f"/recipes/{rid}/photo", headers=other, json={"imageBase64": "AAAA"}).status_code == 404


def test_save_adds_a_reference_to_your_meals(two):
    c, db, h, other = two
    rid = make_shared(c, h, **OVERVIEW)
    r = c.post(f"/recipes/{rid}/save", headers=other)
    assert r.status_code == 200 and r.json()["isSaved"] is True and r.json()["isMine"] is False
    c.post(f"/recipes/{rid}/save", headers=other)  # saving twice is harmless
    assert len(db.tables["saved_recipes"]) == 1 and len(db.tables["recipes"]) == 1  # no copy was made

    mine = c.get("/recipes", headers=other).json()
    assert len(mine) == 1 and mine[0]["isSaved"] is True and mine[0]["authorName"] == "Daniel Morales"
    assert mine[0]["prepMinutes"] == 20
    # the owner sees how many people saved it
    assert c.get(f"/recipes/{rid}", headers=h).json()["saveCount"] == 1
    assert c.get("/recipes", headers=h).json()[0]["saveCount"] == 1

    assert c.delete(f"/recipes/{rid}/save", headers=other).status_code == 204
    assert c.get("/recipes", headers=other).json() == []
    assert c.get(f"/recipes/{rid}", headers=h).json()["saveCount"] == 0


def test_saved_meal_shows_an_update_until_the_saver_opens_it(two):
    c, _, h, other = two
    rid = make_shared(c, h)
    c.post(f"/recipes/{rid}/save", headers=other)
    assert c.get("/recipes", headers=other).json()[0]["hasUpdate"] is False

    assert c.put(f"/recipes/{rid}", headers=h, json={**PASTA, "title": "Garlic Pasta v2"}).status_code == 200
    mine = c.get("/recipes", headers=other).json()[0]
    assert mine["hasUpdate"] is True and mine["title"] == "Garlic Pasta v2" and mine["updatedAt"]
    assert c.get("/recipes", headers=h).json()[0]["hasUpdate"] is False  # never for the owner

    assert c.post(f"/recipes/{rid}/seen", headers=other).status_code == 204
    assert c.get("/recipes", headers=other).json()[0]["hasUpdate"] is False

    # a new photo is a change too
    png = base64.b64encode(b"\x89PNG fake bytes").decode()
    assert c.put(f"/recipes/{rid}/photo", headers=h, json={"imageBase64": png, "contentType": "image/png"}).status_code == 200
    assert c.get("/recipes", headers=other).json()[0]["hasUpdate"] is True


def test_cannot_save_your_own_or_an_unshared_meal(two):
    c, _, h, other = two
    own = make_shared(c, h)
    assert c.post(f"/recipes/{own}/save", headers=h).status_code == 400
    private = c.post("/recipes", headers=h, json=PASTA).json()["id"]
    assert c.post(f"/recipes/{private}/save", headers=other).status_code == 404


def test_unsharing_hides_saved_meals_and_sharing_again_brings_them_back(two):
    c, db, h, other = two
    rid = make_shared(c, h)
    c.post(f"/recipes/{rid}/save", headers=other)
    c.delete(f"/recipes/{rid}/share", headers=h)
    assert c.get("/recipes", headers=other).json() == []
    assert len(db.tables["saved_recipes"]) == 1  # the reference is kept
    c.post(f"/recipes/{rid}/share", headers=h)
    assert [m["id"] for m in c.get("/recipes", headers=other).json()] == [rid]


def test_deleting_a_shared_meal_removes_it_everywhere(two):
    c, db, h, other = two
    rid = make_shared(c, h)
    c.post(f"/recipes/{rid}/save", headers=other)
    assert c.delete(f"/recipes/{rid}", headers=h).status_code == 204
    assert c.get("/recipes", headers=other).json() == []
    assert c.get("/recipes/shared", headers=other).json() == []
    assert c.get(f"/recipes/{rid}", headers=other).status_code == 404


def test_saved_meals_count_for_suggestions_and_can_be_cooked(two):
    c, _, h, other = two
    rid = make_shared(c, h)
    c.post(f"/recipes/{rid}/save", headers=other)
    add_item(c, other, "Garlic", SOON)
    top = c.get("/recipes", headers=other).json()[0]
    assert top["usesExpiringSoon"] == ["Garlic"]
    item_id = c.get("/items", headers=other).json()[0]["id"]
    r = c.post(f"/recipes/{rid}/cook", headers=other, json={"items": [{"itemId": item_id, "amount": 1}]})
    assert r.status_code == 200 and r.json()["removed"] == 1  # uses the cook's own pantry


# ---- suggestions of shared meals you have not saved ---------------------------------------
def test_suggested_shared_meals(two):
    c, db, h, other = two
    add_item(c, other, "Garlic", SOON)
    rid = make_shared(c, h)  # PASTA uses garlic
    got = c.get("/recipes/suggested", headers=other).json()
    assert [m["id"] for m in got] == [rid] and got[0]["usesExpiringSoon"] == ["Garlic"]
    assert got[0]["authorName"] == "Daniel Morales" and got[0]["isSaved"] is False

    assert c.get("/recipes/suggested", headers=h).json() == []  # never your own meals

    assert c.post(f"/recipes/{rid}/save", headers=other).status_code in (200, 201)
    assert c.get("/recipes/suggested", headers=other).json() == []  # saved: it is in Your Meals now

    c.delete(f"/recipes/{rid}/save", headers=other)
    c.delete(f"/recipes/{rid}/share", headers=h)
    assert c.get("/recipes/suggested", headers=other).json() == []  # unshared: gone


def test_suggestions_skip_meals_that_do_not_fit_the_pantry(two):
    c, db, h, other = two
    make_shared(c, h)  # other has no pantry, so nothing fits
    assert c.get("/recipes/suggested", headers=other).json() == []
    assert c.get("/recipes/suggested", headers={}).status_code == 401


def test_shared_feed_best_sort_ranks_by_the_viewers_pantry(two):
    c, _, h, other = two
    # Oldest share fits the viewer's pantry perfectly; newer ones fit worse.
    make_shared(c, h, title="Pantry Pasta")
    make_shared(c, h, title="Mystery Stew", ingredients=[{"name": "dragonfruit", "quantity": 1, "unit": None}, {"name": "durian", "quantity": 1, "unit": None}, {"name": "lychee", "quantity": 1, "unit": None}])
    make_shared(c, h, title="Half Pasta", ingredients=[{"name": "garlic", "quantity": 1, "unit": None}, {"name": "dragonfruit", "quantity": 1, "unit": None}, {"name": "durian", "quantity": 1, "unit": None}])
    for name in ("Spaghetti", "Garlic", "Olive Oil"):
        add_item(c, other, name, LATER)
    newest = [m["title"] for m in c.get("/recipes/shared", headers=other).json()]
    assert newest[0] == "Half Pasta"  # newest first stays the default
    best = [m["title"] for m in c.get("/recipes/shared?sort=best", headers=other).json()]
    assert best == ["Pantry Pasta", "Half Pasta", "Mystery Stew"]
    # Paging keeps the ranking.
    page2 = [m["title"] for m in c.get("/recipes/shared?sort=best&limit=2&offset=2", headers=other).json()]
    assert page2 == ["Mystery Stew"]
    assert c.get("/recipes/shared?sort=nonsense", headers=other).status_code == 422


# ---- anti-spam limits ----------------------------------------------------------------------
def _meal(c, h, n_ingredients, title="Test Meal"):
    names = ["spaghetti", "garlic", "olive oil", "basil", "tomato", "onion"][:n_ingredients]
    ings = [{"name": n, "quantity": 1, "unit": None} for n in names]
    return c.post("/recipes", headers=h, json={"title": title, "ingredients": ings, "steps": ["Cook."]})


def test_a_meal_needs_at_least_three_different_ingredients(world):
    c, _, h = world
    for n in (1, 2):
        r = _meal(c, h, n)
        assert r.status_code == 422 and r.json()["field"] == "ingredients" and "at least 3" in r.json()["detail"]
    assert _meal(c, h, 3).status_code == 201
    # The same ingredient three times is still one ingredient.
    same = [{"name": n, "quantity": 1, "unit": None} for n in ("garlic", "Garlic", " garlic ")]
    assert c.post("/recipes", headers=h, json={"title": "Garlic", "ingredients": same, "steps": ["Cook."]}).status_code == 422
    # Editing a meal keeps the rule.
    rid = _meal(c, h, 3, "Edit Me").json()["id"]
    one = {"title": "Edit Me", "ingredients": [{"name": "garlic", "quantity": 1, "unit": None}], "steps": ["Cook."]}
    assert c.put(f"/recipes/{rid}", headers=h, json=one).status_code == 422


def test_an_account_can_share_at_most_five_meals(two):
    c, db, h, other = two
    ids = [_meal(c, h, 3, f"Meal {n}").json()["id"] for n in range(6)]
    for rid in ids[:5]:
        assert c.post(f"/recipes/{rid}/share", headers=h).status_code == 200
    r = c.post(f"/recipes/{ids[5]}/share", headers=h)
    assert r.status_code == 409 and "up to 5" in r.json()["detail"]
    # Sharing a meal that is already shared is fine, and does not use another slot.
    assert c.post(f"/recipes/{ids[0]}/share", headers=h).status_code == 200
    # Unsharing frees a slot.
    assert c.delete(f"/recipes/{ids[0]}/share", headers=h).status_code == 200
    assert c.post(f"/recipes/{ids[5]}/share", headers=h).status_code == 200
    # The limit is per account: someone else can still share.
    oid = _meal(c, other, 3, "Bob Meal").json()["id"]
    assert c.post(f"/recipes/{oid}/share", headers=other).status_code == 200


def test_old_small_meals_cannot_be_shared_or_suggested(two):
    c, db, h, other = two
    rid = _meal(c, h, 3, "Old Meal").json()["id"]
    # Simulate a meal made before the rule: drop its ingredients down to one.
    rows = [r for r in db.tables["recipe_ingredients"] if str(r["recipe_id"]) == str(rid)]
    for r in rows[1:]:
        db.tables["recipe_ingredients"].remove(r)
    r = c.post(f"/recipes/{rid}/share", headers=h)
    assert r.status_code == 422 and "at least 3" in r.json()["detail"]
    # Even if it was already shared, a 1-ingredient meal never shows up as a suggestion.
    for rec in db.tables["recipes"]:
        if str(rec["id"]) == str(rid):
            rec["is_shared"] = True
            rec["shared_at"] = "2026-10-01T00:00:00+00:00"
    add_item(c, other, rows[0]["name"], LATER)
    assert c.get("/recipes/suggested", headers=other).json() == []
