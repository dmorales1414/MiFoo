"""Inappropriate-language check that is hard to dodge.

better-profanity alone only catches the plain word and a few look-alike characters. People get
around it with mixed case plus separators ("fUc_K", "f.u.c.k"), spaced-out letters ("f u c k"),
repeated letters ("fuuuck"), masks ("f*ck") and number/symbol swaps ("sh1t", "b!tch").

So every text is first NORMALIZED, then checked in several views:
  1. Letters that look like others are swapped back (0->o, 1->i or l, 3->e, 4->a, 5->s, $->s ...).
  2. Separators inside a word are removed ("fUc_K" -> "fuck"); runs of single spaced letters are joined.
  3. A word is bad if it is on the word list, CONTAINS one of the strong stems (fuck, shit, cunt...),
     matches a stem once repeated letters are collapsed, or matches a stem with mask characters.

Some real cooking words are on the word list ("pot", "chicken breast", "jerk chicken"). Those are
only allowed in a COOKING CONTEXT ("use a large pot to boil", "pot roast"): the safe phrase is
removed first, and anything left over is still checked. "Let's do pot" has no cooking context, so
it is still blocked.
"""
from __future__ import annotations

import re
import unicodedata

from better_profanity import profanity

profanity.load_censor_words()
_WORDS: frozenset[str] = frozenset(str(w).lower() for w in profanity.CENSOR_WORDSET if " " not in str(w))

# ---- real foods / phrases that contain a flagged word -------------------------------------------
SAFE_PHRASES = (
    "spotted dick", "cock-a-leekie", "cock a leekie", "cockles", "cockle", "pussy willow", "faggots", "faggot",
    "shiitake", "shitake", "scunthorpe", "sex on the beach", "cocktail", "peacock", "hancock", "woodcock",
)

_PRE = (
    r"(?:a|an|the|your|my|our|this|that|another|each|one|two|large|big|small|medium|heavy|deep|tall|clean|"
    r"empty|hot|same|clay|cast[- ]iron|stock|soup|sauce|pasta|stew|steel|stainless|nonstick|non-stick|instant|"
    r"crock|cooking|boiling|dutch oven|pressure cooker|slow cooker|big|wide|shallow|lidded|covered)"
)
# Phrases where the flagged word is clearly the kitchen meaning. Applied to lowercase text.
SAFE_CONTEXT = tuple(
    re.compile(p, re.IGNORECASE)
    for p in (
        # a pot: "a large pot", "the pot", "in a pot", "use a deep pot", "hot pot", "stock pot"
        rf"\b(?:{_PRE}\s+){{1,3}}pots?\b",
        r"\b(?:hot|stock|crock|pressure|instant|clay|soup|tea|coffee|stew|sauce|cooking|one|big)[\s-]?pots?\b",
        # pot roast, pot pie, a pot of, pots and pans, pot lid / handle, pot on the stove ...
        r"\bpots?\s+(?:of|roast|pie|pies|lids?|handles?|and\s+pans?|on\s+the|over|with\s+(?:a\s+)?lid|stickers?)\b",
        r"\b(?:pots?\s+and\s+pans|pots,\s*pans)\b",
        # chicken breast, turkey breasts, boneless skinless breasts, breast fillets
        r"\b(?:chicken|turkey|duck|goose|poultry|hen|quail|pheasant|bone-in|boneless|skinless|skin-on|lamb|veal)\b[\w\s,-]{0,25}?\bbreasts?\b",
        r"\bbreasts?\s+(?:fillets?|cutlets?|meat|tenders?|halves|pieces|side)\b",
        # jerk chicken / jerk seasoning
        r"\bjerk(?:ed)?\s+(?:chicken|pork|seasoning|sauce|spice|rub|marinade|paste|shrimp|fish|tofu|style|beef)\b",
        r"\bjamaican\s+jerk\b",
        # screw on the lid
        r"\bscrew(?:ed)?[\s-]?(?:on|off|top|cap|the\s+lid|the\s+cap|lid)\b",
        r"\bnaked\s+(?:cake|burrito|bowl|burger|oats|juice|noodles|chicken|tacos?)\b",
        r"\bsuck(?:s|ed|ing)?\s+(?:the\s+)?(?:juice|marrow|out)\b",
    )
)
_SAFE_PHRASES = re.compile("|".join(re.escape(p) for p in SAFE_PHRASES), re.IGNORECASE)

# ---- stems: bad when they appear INSIDE a word (long and specific, so food words are safe) ----
STRONG_STEMS = (
    "fuck", "shit", "cunt", "bitch", "whore", "nigger", "nigga", "faggot", "asshole", "bastard",
    "dickhead", "motherf", "slut", "pussy", "cocksuck", "wanker", "twatt", "jackass", "dumbass", "bullsh",
)
# Short spellings that are only bad as a WHOLE word (as a stem they would catch real words).
EXACT_VARIANTS = frozenset(
    {"fuk", "fck", "fvck", "phuck", "phuk", "fuq", "fux", "sht", "shyt", "biatch", "btch", "cnt", "azz", "a55",
     "dik", "d1ck", "fag", "fags", "wtf", "stfu", "mf", "mofo", "af"} - {"af", "wtf", "stfu", "mf"}
)
# Used to match masked words like "f*ck", "sh*t", "b**ch".
MASKABLE = ("fuck", "shit", "cunt", "bitch", "whore", "slut", "dick", "cock", "pussy", "bastard", "asshole")

_LEET_A = str.maketrans({
    "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g",
    "@": "a", "$": "s", "!": "i", "+": "t", "|": "i", "€": "e", "£": "l", "¡": "i", "(": "c", "<": "c",
})
_LEET_B = str.maketrans({**{k: v for k, v in _LEET_A.items()}, "1": "l", "!": "l", "|": "l"})
_HOMOGLYPHS = str.maketrans({
    "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "у": "y", "і": "i", "ѕ": "s", "ј": "j", "к": "k",
    "ο": "o", "α": "a", "ν": "v", "ι": "i", "ε": "e", "ʜ": "h",
})
_INVISIBLE = re.compile("[​‌‍⁠﻿­]")
_SEPARATORS = re.compile(r"[._\-~^/\\|,;:=\"`]")
_MASKS = "*#%&?"


def _collapse(s: str) -> str:
    return re.sub(r"(.)\1+", r"\1", s)


_COLLAPSED_STEMS = tuple((_collapse(s), s) for s in STRONG_STEMS)


def _base(text: str) -> str:
    text = _INVISIBLE.sub("", text)
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c))
    return text.lower().translate(_HOMOGLYPHS)


def _strip_safe(text: str) -> str:
    text = _SAFE_PHRASES.sub(" ", text)
    for rx in SAFE_CONTEXT:
        text = rx.sub(" ", text)
    return text


def _join_spaced_letters(text: str) -> str:
    """"f u c k" and "f . u . c . k" -> "fuck" (only runs of 3+ single letters)."""
    def join(m: re.Match) -> str:
        return " " + re.sub(r"[^a-z]", "", m.group(0)) + " "
    return re.sub(r"(?<![a-z0-9])(?:[a-z](?:[\s._\-*,]+|(?![a-z0-9]))){3,}", join, text)


def _masked_match(word: str) -> bool:
    if not any(c in _MASKS for c in word) or word[0] in _MASKS and word[-1] in _MASKS:
        return False
    for target in MASKABLE:
        if len(word) != len(target):
            continue
        real = sum(1 for c in word if c not in _MASKS)
        if real >= 2 and all(c in _MASKS or c == t for c, t in zip(word, target)):
            return True
    return False


def _word_is_bad(word: str) -> bool:
    letters = re.sub(r"[^a-z]", "", word)  # also drops digits sneaked inside ("fu2ck")
    if word in _WORDS or letters in _WORDS or letters in EXACT_VARIANTS:
        return True
    if len(letters) >= 4:
        if any(stem in letters for stem in STRONG_STEMS):
            return True
        folded = _collapse(letters)
        if any(cs in folded for cs, _ in _COLLAPSED_STEMS):
            return True
    return _masked_match(word)


def _check(text: str) -> bool:
    cleaned = " ".join(text.split())
    if profanity.contains_profanity(cleaned):  # phrases and the plain cases
        return True
    joined = _join_spaced_letters(text)
    for token in joined.split():
        token = token.strip("'’")
        trimmed = re.sub(r"^[^a-z0-9*#%&?]+|[^a-z0-9*#%&?]+$", "", token)
        if not trimmed:
            continue
        # Separators inside a word are dropped ("f.u.c.k", "fUc_K"); the apostrophe is kept apart.
        compact = _SEPARATORS.sub("", trimmed)
        for candidate in {compact, trimmed}:
            if _word_is_bad(candidate):
                return True
    # Words broken up with spaces ("fu ck"): only for stems that cannot appear across real words.
    squashed = re.sub(r"[^a-z]", "", text)
    return any(s in squashed for s in ("fuck", "nigger", "nigga"))


def contains_profanity(text: str | None) -> bool:
    if not text or not text.strip():
        return False
    base = _strip_safe(_base(text))
    if _check(base):
        return True
    # Look-alike characters, once with 1/!/| meaning "i" and once meaning "l".
    for table in (_LEET_A, _LEET_B):
        swapped = base.translate(table)
        if swapped != base and _check(swapped):
            return True
    return False
