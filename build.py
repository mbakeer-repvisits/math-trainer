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

def convq(q):
    out = {}
    for k, v in q.items():
        out[k] = v if k in ("id", "l", "s", "u", "t", "f", "g") else conv(v)
    return out

def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)

units = load(os.path.join(SRC, "units.json"))["units"]
subjects = load(os.path.join(SRC, "subjects.json"))["subjects"]
_gfile = load(os.path.join(SRC, "grades.json"))
grades = _gfile["grades"]
grades_stages = _gfile.get("stages", [{"id": "primary", "name": "المرحلة الابتدائية", "emoji": "🌱"}, {"id": "prep", "name": "المرحلة الإعدادية", "emoji": "📘"}])
lessons = load(os.path.join(SRC, "lessons.json"))

errors = []
questions = []
extra_lessons = {}
for _n in ("g1-lessons.json", "g2-lessons.json", "g3-lessons.json", "g4-lessons.json", "g5-lessons.json", "g7-lessons.json", "g8-lessons.json", "g9-lessons.json"):
    _lp = os.path.join(SRC, _n)
    if os.path.exists(_lp):
        extra_lessons.update(load(_lp))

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
                q["l"] = "m%d" % u["id"]
                q["id"] = "math-%d-%d" % (u["id"], i + 1)
            questions.extend(qs)
    else:
        path = os.path.join(SRC, "s-%s.json" % sid)
        qs = load(path)
        if len(qs) < 10:
            errors.append("%s has only %d questions" % (sid, len(qs)))
        lids = [l["id"] for l in lessons.get(sid, [])]
        if not lids:
            errors.append("%s has no lessons" % sid)
        for i, q in enumerate(qs):
            tag = "%s q%d" % (sid, i + 1)
            check(q, tag)
            if q.get("l") not in lids:
                errors.append(tag + ": bad lesson tag %r" % q.get("l"))
            q["s"] = sid
            q["u"] = None
            q["id"] = "%s-%d" % (sid, i + 1)
        questions.extend(qs)

SUBIDS = {s["id"] for s in subjects}
GIDS = {g["id"] for g in grades}
for g in grades:
    for sid in g["subjects"]:
        if sid not in SUBIDS:
            errors.append("grade %s: unknown subject %r" % (g["id"], sid))
for q in questions:
    q.setdefault("g", "g6")
    if q["g"] not in GIDS:
        errors.append("question %s: unknown grade %r" % (q.get("id"), q["g"]))

# extra grade banks: src/g<grade>-<subject>.json
import glob as _glob
for path in sorted(_glob.glob(os.path.join(SRC, "g[0-9]-*.json"))):
    base = os.path.basename(path)[:-5]
    if base.endswith("-lessons"):
        continue
    gid, sid = base.split("-", 1)
    qs = load(path)
    lids = [l["id"] for l in extra_lessons.get("%s-%s" % (gid, sid), [])]
    for i, q in enumerate(qs):
        tag = "%s q%d" % (base, i + 1)
        if lids and q.get("l") not in lids:
            errors.append(tag + ": bad lesson tag %r" % q.get("l"))
        check(q, tag)
        q["g"] = gid
        q["s"] = sid
        q["u"] = None
        q.setdefault("l", None)
        q["id"] = "%s-%d" % (base, i + 1)
    questions.extend(qs)

if errors:
    print("VALIDATION FAILED:")
    for e in errors:
        print(" -", e)
    sys.exit(1)

data = {
    "subjects": [dict(id=s["id"], name=s["name"], emoji=s["emoji"], color=s["color"], bg=s["bg"], tagline=s["tagline"]) for s in subjects],
    "units": [dict(id=u["id"], name=u["name"], short=u["short"]) for u in units],
    "lessons": dict(
        {k: [dict(id=l["id"], name=l["name"], summary=l["summary"]) for l in v] for k, v in lessons.items()},
        **{k: [dict(id=l["id"], name=l["name"], summary=l["summary"]) for l in v] for k, v in extra_lessons.items()}
    ),
    "grades": [dict(id=g["id"], name=g["name"], short=g["short"], stage=g["stage"], subjects=g["subjects"]) for g in grades],
    "stages": grades_stages,
    "questions": [convq(q) for q in questions],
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

perl = {}
for q in questions:
    perl[q["l"]] = perl.get(q["l"], 0) + 1
empty = [l["id"] for v in lessons.values() for l in v if perl.get(l["id"], 0) == 0]
print("questions per subject:", per, "total:", len(questions))
print("empty lessons:", empty)
print("wrote questions.js")
