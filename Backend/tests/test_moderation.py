import pytest
from fastapi.testclient import TestClient

from app.db.client import get_auth_client_factory, get_supabase
from app.main import app
from app.services import auth as auth_service
from app.services import moderation
from tests.fakes import FakeAuth, FakeAuthClient, FakeDB
from tests.test_auth import bearer, signup
from tests.test_recipes import PASTA


@pytest.fixture
def world():
    db = FakeDB()
    fake = FakeAuth(db)
    auth_service.clear_token_cache()
    moderation.clear_cache()
    app.dependency_overrides[get_supabase] = lambda: db
    app.dependency_overrides[get_auth_client_factory] = lambda: (lambda: FakeAuthClient(fake))
    c = TestClient(app)
    yield c, bearer(signup(c))
    app.dependency_overrides.clear()


@pytest.fixture
def claude(monkeypatch):
    """Pretend Claude rejects these names; record which names it was asked about."""
    asked: list[list[str]] = []
    bad = {"blorptastic", "stapler", "xyzzy"}

    def fake(kind, names):
        asked.append(list(names))
        return {n for n in names if n.lower() in bad}

    monkeypatch.setattr(moderation, "_ask_claude", fake)
    return asked


ITEM = {"itemName": "Milk", "category": "packaged", "expirationDate": "2030-01-01", "quantity": 1}


def test_profanity_is_blocked_everywhere(world):
    c, h = world
    r = c.post("/recipes", headers=h, json={**PASTA, "title": "Holy shit soup"})
    assert r.status_code == 422 and "meal name" in r.json()["detail"]
    bad_ing = {**PASTA, "ingredients": [{"name": "fucking garlic", "quantity": 1, "unit": "cup"}]}
    assert "ingredients" in c.post("/recipes", headers=h, json=bad_ing).json()["detail"]
    assert "steps" in c.post("/recipes", headers=h, json={**PASTA, "steps": ["stir the damn shit"]}).json()["detail"]
    assert c.post("/items", headers=h, json={**ITEM, "itemName": "sh1t bread"}).status_code == 422
    assert c.post("/items", headers=h, json={**ITEM, "classification": "bitch food"}).status_code == 422
    rid = c.post("/recipes", headers=h, json=PASTA).json()["id"]
    assert c.put(f"/recipes/{rid}", headers=h, json={**PASTA, "title": "fuck pasta"}).status_code == 422
    assert c.patch("/me", headers=h, json={"displayName": "Mr Asshole"}).status_code == 422
    assert signup(c, email="z@example.com", username="fuck_you").status_code == 422


def test_real_foods_with_rude_looking_words_pass(world):
    c, h = world
    for title in ("Spotted Dick", "Cockles and Mussels", "Scunthorpe Sausage Bake"):
        assert c.post("/recipes", headers=h, json={**PASTA, "title": title}).status_code == 201


def test_unknown_ingredients_are_checked_in_one_call_and_cached(world, claude):
    c, h = world
    ok = {**PASTA, "ingredients": [{"name": "Gochujang", "quantity": 1, "unit": "tbsp"}, {"name": "Garlic", "quantity": 1, "unit": "cloves"}, {"name": "Rice", "quantity": 1, "unit": "cup"}]}
    assert c.post("/recipes", headers=h, json=ok).status_code == 201
    assert ["Gochujang"] in claude  # Garlic is a known food: never sent

    bad = {**PASTA, "ingredients": [{"name": "Blorptastic", "quantity": 1, "unit": "cup"}, {"name": "Garlic", "quantity": 1, "unit": None}, {"name": "Rice", "quantity": 1, "unit": None}]}
    r = c.post("/recipes", headers=h, json=bad)
    assert r.status_code == 422 and "Blorptastic" in r.json()["detail"] and "ingredient" in r.json()["detail"]
    calls = len(claude)
    assert c.post("/recipes", headers=h, json=bad).status_code == 422
    assert len(claude) == calls  # the answer was remembered


def test_meal_titles_and_pantry_items_must_be_food(world, claude):
    c, h = world
    assert c.post("/recipes", headers=h, json={**PASTA, "title": "Stapler"}).status_code == 422
    assert c.post("/recipes", headers=h, json={**PASTA, "title": "Grandma's Sunday Stew"}).status_code == 201
    r = c.post("/items", headers=h, json={**ITEM, "itemName": "Stapler"})
    assert r.status_code == 422 and "food item" in r.json()["detail"]
    assert c.post("/items", headers=h, json={**ITEM, "itemName": "Whole Milk"}).status_code == 201
    item_id = c.post("/items", headers=h, json={**ITEM, "itemName": "Butter"}).json()["id"]
    assert c.patch(f"/items/{item_id}", headers=h, json={"itemName": "Xyzzy"}).status_code == 422
    assert c.patch(f"/items/{item_id}", headers=h, json={"quantity": 3}).status_code == 200  # no name change: no check


def test_food_check_fails_open(world, monkeypatch):
    c, h = world
    monkeypatch.setattr(moderation, "_ask_claude", lambda kind, names: None)  # Claude unreachable
    assert c.post("/items", headers=h, json={**ITEM, "itemName": "Stapler"}).status_code == 201
    assert c.post("/items", headers=h, json={**ITEM, "itemName": "shit"}).status_code == 422  # profanity still blocked


def test_claude_helper_fails_open_without_a_key():
    assert moderation._ask_claude("item", ["Stapler"]) is None


def photo_body():
    import base64

    png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * 64).decode()
    return {"imageBase64": png, "contentType": "image/png"}


def test_photo_check(world, monkeypatch):
    c, h = world
    rid = c.post("/recipes", headers=h, json=PASTA).json()["id"]

    def reject(data, content_type):
        from fastapi import HTTPException

        raise HTTPException(status_code=422, detail="That photo can't be used")

    monkeypatch.setattr("app.routers.recipes.moderation.require_safe_photo", reject)
    r = c.put(f"/recipes/{rid}/photo", headers=h, json=photo_body())
    assert r.status_code == 422 and "photo" in r.json()["detail"]
    assert c.get(f"/recipes/{rid}", headers=h).json()["imageUrl"] is None


def test_photo_check_fails_open_and_flags(monkeypatch):
    class Res:
        def __init__(self, flagged): self.flagged = flagged
        def raise_for_status(self): pass
        def json(self): return {"results": [{"flagged": self.flagged}]}

    from app.core.config import get_settings
    monkeypatch.setattr(get_settings(), "openai_api_key", "sk-test")
    monkeypatch.setattr(moderation.httpx, "post", lambda *a, **k: Res(True))
    with pytest.raises(Exception) as e:
        moderation.require_safe_photo(b"x", "image/png")
    assert getattr(e.value, "status_code", None) == 422
    monkeypatch.setattr(moderation.httpx, "post", lambda *a, **k: Res(False))
    moderation.require_safe_photo(b"x", "image/png")  # clean photo passes

    def boom(*a, **k): raise RuntimeError("down")
    monkeypatch.setattr(moderation.httpx, "post", boom)
    moderation.require_safe_photo(b"x", "image/png")  # outage: allowed


# ---- sneaky spellings, field info, profile ----------------------------------------------------
def test_sneaky_spellings_are_blocked_in_names_and_recipes(world):
    c, h = world
    for name in ("fUc_K", "f.u.c.k", "fuuuck", "sh1t", "f u c k"):
        r = c.patch("/me", headers=h, json={"displayName": name})
        assert r.status_code == 422 and r.json()["field"] == "displayName", name
    r = c.patch("/me", headers=h, json={"username": "FuckYou99"})
    assert r.status_code == 422 and r.json()["field"] == "username"
    assert signup(c, email="y@example.com", username="b1tch_boy").status_code == 422
    assert signup(c, email="y@example.com", username="okay_user", displayName="f*cking idiot").status_code == 422
    # A normal change still works.
    assert c.patch("/me", headers=h, json={"displayName": "Dani M"}).status_code == 200


def test_pot_is_allowed_in_a_cooking_context_only(world):
    c, h = world
    ok = {**PASTA, "steps": ["Use a large pot to boil the pasta.", "Pour the sauce into the pot.", "Serve from the pot."]}
    assert c.post("/recipes", headers=h, json=ok).status_code == 201
    bad = {**PASTA, "steps": ["Boil the pasta.", "Lets do pot"]}
    r = c.post("/recipes", headers=h, json=bad)
    assert r.status_code == 422 and r.json()["field"] == "steps" and r.json()["index"] == 1


def test_rejections_say_which_field(world, claude):
    c, h = world
    r = c.post("/recipes", headers=h, json={**PASTA, "title": "fUck pasta"})
    assert r.json() == {"detail": "Please remove inappropriate language from the meal name.", "field": "title"}
    ings = [{"name": "garlic", "quantity": 1, "unit": None}, {"name": "sh1t", "quantity": 1, "unit": None}, {"name": "rice", "quantity": 1, "unit": None}]
    r = c.post("/recipes", headers=h, json={**PASTA, "ingredients": ings})
    assert r.json()["field"] == "ingredients" and r.json()["index"] == 1
    r = c.post("/recipes", headers=h, json={**PASTA, "steps": ["ok", "fine", "f_u_c_k this"]})
    assert r.json()["field"] == "steps" and r.json()["index"] == 2
    r = c.post("/items", headers=h, json={**ITEM, "itemName": "b!tch bread"})
    assert r.json()["field"] == "itemName"
    ings = [{"name": "garlic", "quantity": 1, "unit": None}, {"name": "Blorptastic", "quantity": 1, "unit": None}, {"name": "rice", "quantity": 1, "unit": None}]
    r = c.post("/recipes", headers=h, json={**PASTA, "ingredients": ings})
    assert r.status_code == 422 and r.json()["field"] == "ingredients" and r.json()["index"] == 1
    r = c.post("/items", headers=h, json={**ITEM, "itemName": "Blorptastic"})
    assert r.json()["field"] == "itemName" and "index" not in r.json()
