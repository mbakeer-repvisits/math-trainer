#!/usr/bin/env python3
"""Build the static site: merge unit question files, validate, convert digits to Arabic-Indic."""
import json, os, re, sys

BASE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(BASE, "src")
SITE = BASE

AR = "٠١٢٣٤٥٦٧٨٩"
def to_ar(s):
    if not isinstance(s, str):
        return s
    return "".join(AR["0123456789".index(ch)] if ch in "0123456789" else ("−" if ch == "-" else ch) for ch in s)

def conv(obj, key=None):
    if isinstance(obj, str):
        return to_ar(obj)
    if isinstance(obj, list):
        return [conv(x, key) for x in obj]
    if isinstance(obj, dict):
        return {k: conv(v, k) for k, v in obj.items()}
    return obj

with open(os.path.join(SRC, "units.json"), encoding="utf-8") as f:
    units = json.load(f)["units"]

questions = []
errors = []
for u in units:
    path = os.path.join(SRC, "u%d.json" % u["id"])
    with open(path, encoding="utf-8") as f:
        qs = json.load(f)
    if len(qs) < 10:
        errors.append("unit %d has only %d questions" % (u["id"], len(qs)))
    for i, q in enumerate(qs):
        tag = "u%d q%d" % (u["id"], i + 1)
        t = q.get("t")
        if t not in ("mc", "tf", "type"):
            errors.append(tag + ": bad type")
        if not q.get("q"):
            errors.append(tag + ": missing question text")
        if not q.get("e"):
            errors.append(tag + ": missing explanation")
        if t == "mc":
            o = q.get("o") or []
            if len(o) != 4:
                errors.append(tag + ": needs 4 options, has %d" % len(o))
            if not isinstance(q.get("a"), int) or not (0 <= q["a"] < len(o)):
                errors.append(tag + ": bad answer index")
            if len(set(o)) != len(o):
                errors.append(tag + ": duplicate options")
        elif t == "tf":
            if not isinstance(q.get("a"), bool):
                errors.append(tag + ": tf answer must be true/false")
        else:
            a = str(q.get("a", "")).strip()
            if not re.fullmatch(r"-?\d+(\.\d+)?", a):
                errors.append(tag + ": typed answer must be a number, got %r" % a)
            q["a"] = a
        q["u"] = u["id"]
        q["id"] = "u%d-%d" % (u["id"], i + 1)
    questions.extend(qs)

if errors:
    print("VALIDATION FAILED:")
    for e in errors:
        print(" -", e)
    sys.exit(1)

data = {"units": [{"id": u["id"], "name": u["name"], "short": u["short"]} for u in units],
        "questions": conv(questions)}

os.makedirs(SITE, exist_ok=True)
with open(os.path.join(SITE, "questions.js"), "w", encoding="utf-8") as f:
    f.write("window.DATA = ")
    json.dump(data, f, ensure_ascii=False, indent=1)
    f.write(";\n")

counts = {}
for q in questions:
    counts[q["u"]] = counts.get(q["u"], 0) + 1
print("questions per unit:", counts, "total:", len(questions))
print("wrote", os.path.join(SITE, "questions.js"))
