"""Merge new content into the app's data. Usage: python3 tools/merge.py new.json
new.json: {"day": {"date": "YYYY-MM-DD", ...}, "cards": [...], "books": [...]}
Items with the same id are replaced; day lists are joined. Nothing is written if a check fails."""
import json, re, sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
CATS = {"wealth", "power", "philosophy", "body", "mind", "history"}
LISTS = ("news", "theories", "research", "articles", "connections")

new = json.loads(Path(sys.argv[1]).read_text())
day = new["day"]
date = day["date"]
errors = []
if not re.fullmatch(r"\d{4}-\d\d-\d\d", date):
    sys.exit(f"bad date: {date}")

path = DATA / f"{date}.json"
old = json.loads(path.read_text()) if path.exists() else {"day": {"date": date}, "cards": [], "books": []}
index = json.loads((DATA / "index.json").read_text())

for kind, need in (("cards", ("title", "hook", "body", "sources", "kind")), ("books", ("title", "author", "thesis", "ideas"))):
    for x in new.get(kind, []):
        i = x.get("id", "")
        if not re.fullmatch(r"[a-z0-9-]{3,80}", i):
            errors.append(f"{kind}: bad id {i!r}")
        errors += [f"{i}: missing {k}" for k in need if not x.get(k)]
        if x.get("cat") not in CATS:
            errors.append(f"{i}: bad cat {x.get('cat')!r}")
        if kind == "cards":
            x["day"] = date
        errors += [f"{i}: bad source url" for s in x.get("sources", []) if s.get("url") and not s["url"].startswith("https://")]

def joined(a, b):
    return list({x["id"]: x for x in a + b}.values())

out = {"day": {**old["day"], **{k: v for k, v in day.items() if v}},
       "cards": joined(old["cards"], new.get("cards", [])), "books": joined(old["books"], new.get("books", []))}
for k in LISTS:
    out["day"][k] = list(dict.fromkeys(day.get(k, []) + old["day"].get(k, [])))

cards, books = {c["id"] for c in out["cards"]}, {b["id"] for b in out["books"]}
for d in index["days"]:
    if d != date:
        books |= {b["id"] for b in json.loads((DATA / f"{d}.json").read_text())["books"]}
errors += [f"day lists unknown card {i}" for k in LISTS for i in out["day"][k] if i not in cards]
if out["day"].get("book") and out["day"]["book"] not in books:
    errors.append(f"day features unknown book {out['day']['book']}")
if errors:
    sys.exit("Nothing written:\n" + "\n".join(errors))

path.write_text(json.dumps(out, ensure_ascii=False, indent=1))
index["days"] = sorted(set(index["days"]) | {date})
(DATA / "index.json").write_text(json.dumps(index))
print(f"ok: {date} now has {len(out['cards'])} cards and {len(out['books'])} books")
