#!/usr/bin/env python3
"""Add lesson videos: copy mp4 into videos/<lesson-id>.mp4, update videos.json, build and push."""
import argparse, json, os, shutil, subprocess, sys

BASE = os.path.dirname(os.path.abspath(__file__))
VID_DIR = os.path.join(BASE, "videos")
MAP = os.path.join(BASE, "videos.json")

def dur(path):
    try:
        out = subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration",
                                       "-of","default=nw=1:nk=1", path], text=True).strip()
        return int(round(float(out)))
    except Exception:
        return 0

def load():
    if os.path.exists(MAP):
        with open(MAP, encoding="utf-8") as f:
            try: return json.load(f)
            except Exception: return {}
    return {}

def save(m):
    with open(MAP, "w", encoding="utf-8") as f:
        json.dump(m, f, ensure_ascii=False, indent=1)
        f.write("\n")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", required=True)
    ap.add_argument("--lesson", required=True)
    ap.add_argument("--title", default="")
    ap.add_argument("--no-push", action="store_true")
    a = ap.parse_args()
    if not os.path.exists(a.file):
        sys.exit("missing file: " + a.file)
    os.makedirs(VID_DIR, exist_ok=True)
    dest = os.path.join(VID_DIR, a.lesson + ".mp4")
    shutil.copyfile(a.file, dest)
    m = load()
    ent = {"src": "videos/%s.mp4" % a.lesson, "dur": dur(dest)}
    if a.title: ent["title"] = a.title
    m[a.lesson] = ent
    save(m)
    print("added", a.lesson, ent, os.path.getsize(dest), "bytes")
    if a.no_push:
        return
    subprocess.check_call([sys.executable, os.path.join(BASE, "build.py")], cwd=BASE)
    subprocess.check_call(["git","add","-A"], cwd=BASE)
    subprocess.check_call(["git","-c","user.email=mbakeer@users.noreply.github.com",
                           "-c","user.name=mbakeer","commit","-q","-m","video: %s" % a.lesson], cwd=BASE)
    tok = open("/tmp/ghtok").read().strip()
    subprocess.check_call(["git","push","-q",
        "https://%s@github.com/mbakeer-repvisits/math-trainer.git" % tok, "main"], cwd=BASE)
    print("pushed")

if __name__ == "__main__":
    main()
