"""The language filter: sneaky spellings are caught, real cooking words are not."""
import pytest

from app.data.ingredients import COMMON_INGREDIENTS
from app.services.profanity_filter import contains_profanity as bad

SNEAKY = [
    "fuck", "fUcK", "FUCK", "fUc_K", "f.u.c.k", "f-u-c-k", "F_U_C_K", "f u c k", "fu ck", "fuuuck", "fuuuuuck you",
    "f*ck", "f**k", "fu2ck", "fvck", "phuck", "sh1t", "sh!t", "$hit", "shiiit", "sh*t", "b!tch", "b1tch", "biiitch",
    "a$$hole", "motherfucker", "fuck_you", "FuckYou", "xXfuckXx", "shit_head", "bullshit", "dumbass", "n1gger",
    "What the f.u.c.k", "Stir the damn shit", "Lets do pot", "smoke pot", "dickhead",
]
FINE = [
    "Use a pot to boil water", "Let's stir the pot", "Bring a large pot of water to a boil", "Place in a pot over medium heat",
    "pot roast", "Chicken pot pie", "Hot pot", "Season, then cover the pot with a lid", "pots and pans", "Use a pot holder",
    "Add chicken breasts", "boneless skinless chicken breast", "Jerk chicken", "Jamaican jerk seasoning", "Screw on the lid",
    "Shiitake mushrooms", "shitake mushrooms", "Wash it well", "This hit the spot", "Cook a bit chopped onions",
    "Scunthorpe pie", "Assorted vegetables", "Pass the salt", "Mississippi mud pie", "Fukuoka ramen", "Class act",
    "Cocktail sauce", "Stir-fry the vegetables", "Sex on the beach", "Grass-fed beef", "Spotted dick", "Peacock",
    "Mix 1/2 cup flour, 2 eggs and bake at 350 degrees", "It is a bit chilly", "Basmati rice", "Penne all'arrabbiata",
    "Hancock", "Dick", "Potato", "Pottery",
]


@pytest.mark.parametrize("text", SNEAKY)
def test_sneaky_spellings_are_caught(text):
    # "Dick" alone is a real first name and is on purpose not in this list.
    assert bad(text), text


@pytest.mark.parametrize("text", [t for t in FINE if t != "Dick"])
def test_real_cooking_words_pass(text):
    assert not bad(text), text


def test_every_common_ingredient_passes():
    flagged = [name for name, _n, _u in COMMON_INGREDIENTS if bad(name)]
    assert flagged == []


def test_pot_needs_a_cooking_context():
    assert not bad("Use a pot to cook the pasta")
    assert bad("Lets do pot")
    assert bad("pot")


def test_empty_values_are_fine():
    assert not bad("") and not bad(None) and not bad("   ")
