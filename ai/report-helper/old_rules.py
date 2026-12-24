"""How the app's first Report helper (hand-written word rules, no AI) does on the same tests.

It was replaced by the trained model, so its code is read from the project's git history.
Needs git and Node 22 or newer.  Run:  python ai/report-helper/old_rules.py
"""
import csv, json, subprocess
from pathlib import Path

HERE, OLD = Path(__file__).parent, "3d66629"
show = lambda f: subprocess.check_output(["git", "show", f"{OLD}:lib/{f}"], cwd=HERE).decode("utf8")
read = lambda f: [(r["type"], r["text"]) for r in csv.DictReader(open(HERE / "data" / f, encoding="utf8"))]
TYPES = ["unauthorised_access", "lost_stolen", "wrong_recipient", "accidental_disclosure", "malware", "insider_misuse", "other"]

RUN = """
const { stripTypeScriptTypes } = require("node:module");
const { code, types, jobs } = JSON.parse(require("fs").readFileSync(0, "utf8"));
const js = stripTypeScriptTypes(code).replace(/^import .*$/gm, "").replace(/^export /gm, "");
console.log(JSON.stringify(jobs.map((j) => {
  const suggest = new Function("examples", "INCIDENT_TYPES", js + ";return suggestReport")(j.train, types);
  return j.texts.map((t) => suggest(t, []).type);
})));
"""
examples = {
    "its own 154 examples": json.loads(show("report-examples.json")),
    "the new training examples": [{"type": k, "text": t} for k, t in read("train.csv") if k != "unclear"],
}
tests = {"new test messages": read("test.csv"), "earlier test (18 Dec)": read("test-earlier.csv")}
jobs = [(e, t) for e in examples for t in tests]
payload = {"code": show("report-helper.ts"), "types": TYPES,
           "jobs": [{"train": examples[e], "texts": [x for _, x in tests[t]]} for e, t in jobs]}
out = json.loads(subprocess.check_output(["node", "--no-warnings", "-e", RUN], input=json.dumps(payload).encode()))
for (e, t), said in zip(jobs, out):
    clear = [(a, b) for (a, _), b in zip(tests[t], said) if a != "unclear"]
    vague = [b for (a, _), b in zip(tests[t], said) if a == "unclear"]
    right, unsure = sum(a == b for a, b in clear), sum(b is None for _, b in clear)
    print(f"Old rules with {e}, {t}: right {right}, not sure {unsure}, wrong {len(clear) - right - unsure}, of {len(clear)}"
          + (f"; vague messages left alone: {sum(b is None for b in vague)} of {len(vague)}" if vague else ""))
