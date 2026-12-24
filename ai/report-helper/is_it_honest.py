"""When the assistant is sure, is it right that often?  Reads results.csv (made by evaluate.py).

    python ai/report-helper/is_it_honest.py

Counts only messages where it suggested a breach type or answered a question.
"""
import csv
from pathlib import Path

rows = [r for r in csv.DictReader(open(Path(__file__).parent / "results.csv", encoding="utf-8")) if r["assistant said"] != "not sure"]
for title, start in (("Breach type, both tests", "Breach type"), ("Questions, both tests", "Questions")):
    mine = [r for r in rows if r["test"].startswith(start)]
    print(title)
    for words, lo, hi in (('"quite sure"   (90% or more)', 0.9, 1.01), ('"not certain"  (60% to 89%)', 0.6, 0.9)):
        band = [r for r in mine if lo <= float(r["how sure"]) < hi]
        right = sum(r["right answer"] == r["assistant said"] for r in band)
        print(f"  {words}: right {right} of {len(band)} ({right / len(band):.0%}); average score {sum(float(r['how sure']) for r in band) / len(band):.0%}")
