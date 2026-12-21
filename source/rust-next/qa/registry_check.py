"""Validate the embedded catalogue before compiling or testing Rust."""
from pathlib import Path
import hashlib
import json
import math

REGISTRY = "heritage-core/registry.json"


def require(test, reason):
    if not test:
        raise ValueError(f"{REGISTRY}: {reason}")


def unique(items):
    result = dict(items)
    require(len(result) == len(items), "duplicate JSON field")
    return result


def label(s):
    return isinstance(s, str) and bool(s.strip())


def number(x):
    return type(x) in (float, int) and -1e12 < x < 1e12 and math.isfinite(x)


def validate(data):
    db = json.loads(data.decode("utf8"), object_pairs_hook=unique)
    require(isinstance(db, dict) and set(db) == {"cards", "lists", "mutex", "weights"}, "root")
    require(isinstance(db["cards"], list) and db["cards"], "cards")
    weights = db["weights"]
    require(isinstance(weights, list) and len(weights) == 8 and
            all(number(w) and w > 0 for w in weights), "weights")
    for group in ("lists", "mutex"):
        require(isinstance(db[group], dict) and set(db[group]) == {"classic", "signal"}, group)
    for family, keys in db["lists"].items():
        require(isinstance(keys, list) and len(keys) == 8 and all(map(label, keys)) and
                len(set(keys)) == 8, f"{family} channels")
        pairs = db["mutex"][family]
        require(isinstance(pairs, list), f"{family} mutex")
        seen = set()
        for pair in pairs:
            require(isinstance(pair, list) and len(pair) == 2 and pair[0] != pair[1] and
                    all(s in keys for s in pair), f"{family} mutex pair")
            k = frozenset(pair)
            require(k not in seen, f"{family} repeated pair")
            seen.add(k)
    names = set()
    for row in db["cards"]:
        require(isinstance(row, list) and len(row) == 4, "card format")
        name, family, knobs, colors = row
        require(label(name) and name not in names, "invalid or duplicate ID")
        names.add(name)
        require(family in ("classic", "signal", "overlay", "motion", "layout"), name)
        require(isinstance(knobs, list) and isinstance(colors, list), name)
        fields = {}
        for field in knobs:
            require(isinstance(field, list) and len(field) == 4, f"{name} knob")
            key, low, high, digits = field
            require(label(key) and key not in fields and number(low) and number(high)
                    and low < high and type(digits) is int and 0 <= digits <= 6,
                    f"{name}/{key} bounds")
            fields[key] = field[1:]
        for color in colors:
            require(label(color) and color not in fields, f"{name} color")
            fields[color] = None
        for channel in db["lists"].get(family, []):
            require(fields.get(channel) == [0, 100, 0], f"{name} missing or invalid {channel}")
    return hashlib.sha256(data).hexdigest()


def embedded_inputs(dev):
    path = Path(dev) / REGISTRY
    require(path.is_file() and not path.is_symlink(), "missing or linked")
    return {REGISTRY: validate(path.read_bytes())}
