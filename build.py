#!/usr/bin/env python3
"""Build the static site: merge subject question files, validate, convert digits to Arabic-Indic."""
import json, os, re, sys

BASE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(BASE, "src")

AR = "٠١٢٣٤٥٦٧٨٩"
def to_ar(s):
    if not isinstance(s, str):
        return s
    return "".join(AR["0123456789".index(ch)] if ch in "0123456789" else ("−" if ch == "-" else ch) for ch in s)

def conv(obj):
    if isinstance(obj, str):
        return to_ar(obj)
    if isinstance(obj, list):
        return [conv(x) for x in obj]
    if isinstance(obj, dict):
        return {k: conv(v) for k, v in obj.items()}
    return obj

def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)

units = load(os.path.join(SRC, "units.json"))["units"]
subjects = load(os.path.join(SRC, "subjects.json"))["subjects"]

errors = []
questions = []

def check(q, tag):
    t = q.get("t")
    if t not in ("mc", "tf", "type"):
        errors.append(tag + ": bad type")
    if not q.get("q"):
        errors.append(tag + ": missing question text")
    if not q.get("e"):
        errors.append(tag + ": missing explanation")
    if t == "mc":
        o = q.get("o") or []
        if len(o) < 3:
            errors.append(tag + ": needs at least 3 options")
        if not isinstance(q.get("a"), int) or not (0 <= q["a"] < len(o)):
            errors.append(tag + ": bad answer index")
        if len(set(o)) != len(o):
            errors.append(tag + ": duplicate options")
    elif t == "tf":
        if not isinstance(q.get("a"), bool):
            errors.append(tag + ": tf answer must be true/false")
    else:
        a = str(q.get("a", "")).strip()
        if not a:
            errors.append(tag + ": typed answer missing")
        q["a"] = a

for s in subjects:
    sid = s["id"]
    if sid == "math":
        for u in units:
            qs = load(os.path.join(SRC, "u%d.json" % u["id"]))
            if len(qs) < 10:
                errors.append("unit %d has only %d questions" % (u["id"], len(qs)))
            for i, q in enumerate(qs):
                tag = "math-u%d q%d" % (u["id"], i + 1)
                check(q, tag)
                q["s"] = "math"
                q["u"] = u["id"]
                q["id"] = "math-%d-%d" % (u["id"], i + 1)
            questions.extend(qs)
    else:
        path = os.path.join(SRC, "s-%s.json" % sid)
        qs = load(path)
        if len(qs) < 10:
            errors.append("%s has only %d questions" % (sid, len(qs)))
        for i, q in enumerate(qs):
            tag = "%s q%d" % (sid, i + 1)
            check(q, tag)
            q["s"] = sid
            q["u"] = None
            q["id"] = "%s-%d" % (sid, i + 1)
        questions.extend(qs)

if errors:
    print("VALIDATION FAILED:")
    for e in errors:
        print(" -", e)
    sys.exit(1)

data = {
    "subjects": [dict(id=s["id"], name=s["name"], emoji=s["emoji"], color=s["color"], bg=s["bg"], tagline=s["tagline"]) for s in subjects],
    "units": [dict(id=u["id"], name=u["name"], short=u["short"]) for u in units],
    "questions": conv(questions),
}

with open(os.path.join(BASE, "questions.js"), "w", encoding="utf-8") as f:
    f.write("window.DATA = ")
    json.dump(data, f, ensure_ascii=False, indent=1)
    f.write(";\n")

per = {}
for q in questions:
    per[q["s"]] = per.get(q["s"], 0) + 1
# cache-bust the question bank on every build
import time as _t
hp = os.path.join(BASE, "index.html")
hs = open(hp, encoding="utf-8").read()
hs = re.sub(r"questions\.js\?v=\d+", "questions.js?v=%d" % int(_t.time()), hs)
open(hp, "w", encoding="utf-8").write(hs)

print("questions per subject:", per, "total:", len(questions))
print("wrote questions.js")
