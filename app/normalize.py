"""Object-name cleanup and synonyms. To add a synonym, edit SYNONYMS."""
import re

# canonical name -> other names that mean the same thing
SYNONYMS = {
    "keys": ["key", "keys", "car key", "car keys", "house key", "house keys", "key bunch", "bunch of keys", "keychain"],
    "phone": ["mobile", "mobile phone", "smartphone", "cell phone", "cellphone", "iphone"],
    "glasses": ["glasses", "spectacles", "eyeglasses", "reading glasses", "specs"],
    "medicine": ["medicine", "medicines", "tablet", "tablets", "pill", "pills", "medicine box", "pill box", "pillbox", "medication"],
    "wallet": ["purse", "billfold"],
    "remote control": ["remote", "tv remote"],
    "bag": ["handbag", "backpack", "shoulder bag"],
    "water bottle": ["bottle"],
    "cup": ["mug"],
    "laptop": ["notebook computer", "laptop computer"],
    "charger": ["phone charger", "charging cable"],
    "watch": ["wristwatch", "wrist watch"],
    "documents": ["document", "documents", "papers", "paperwork"],
}

_LOOKUP = {alias: name for name, aliases in SYNONYMS.items() for alias in [name, *aliases]}


def _singular(word: str) -> str:
    if len(word) > 3 and word.endswith("ies"):
        return word[:-3] + "y"
    if word.endswith(("sses", "xes", "ches", "shes")):
        return word[:-2]
    if len(word) > 2 and word.endswith("s") and not word.endswith(("ss", "us", "is")):
        return word[:-1]
    return word


def normalize_name(name: str) -> str:
    text = re.sub(r"\s+", " ", name.lower().replace("_", " ")).strip(" .,!?")
    text = re.sub(r"^(a|an|the|my) ", "", text)
    if not text:
        return ""
    if text in _LOOKUP:
        return _LOOKUP[text]
    *head, last = text.split(" ")
    singular = " ".join([*head, _singular(last)])
    return _LOOKUP.get(singular, singular)


def matches(item: str, query: str) -> bool:
    """True if a stored item name answers the search text (synonyms and partial typing)."""
    raw = re.sub(r"\s+", " ", query.lower()).strip()
    wanted = normalize_name(raw)
    if not wanted:
        return False
    if normalize_name(item) == wanted:
        return True
    # Partial typing, matched at the start of a word: "wal" finds "wallet".
    names = [item, *SYNONYMS.get(item, [])]
    return any(re.search(r"\b" + re.escape(raw), name) for name in names)
