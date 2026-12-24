"""How good is the assistant? Tested only on messages it never learned from.

    python ai/report-helper/evaluate.py

Writes results.csv, one line per test message.
"""
import csv
from collections import Counter
from pathlib import Path

from nlp import REPORT, UNCLEAR, find_temperature, new_model, question_examples, read, softmax, type_examples

# The same limits as lib/assistant/understand.ts, chosen on the training examples
# (choose_limit.py). The questions limit was 0.50 in the first round (runs/1-...): it was
# raised after that test, so questions-test-2.csv was written afterwards as a fresh check.
SURE = {"type": 0.60, "question": 0.60}


def run(examples, texts):
    t, _, _ = find_temperature(*examples)
    model = new_model().fit(*examples)
    p = softmax(model.decision_function(texts) / t)
    return [(str(model.classes_[r.argmax()]), float(r.max())) for r in p]


def report(title, truth, found, sure):
    said = [label if p >= sure and label != UNCLEAR else None for label, p in found]
    n = len(truth)
    clear = [(a, b) for a, b in zip(truth, said) if a != UNCLEAR]
    right = sum(a == b for a, b in clear)
    unsure = sum(b is None for _, b in clear)
    print(f"\n{title}: {len(clear)} messages")
    print(f"  right {right} ({right / len(clear):.0%}), not sure {unsure} ({unsure / len(clear):.0%}), "
          f"wrong {len(clear) - right - unsure} ({(len(clear) - right - unsure) / len(clear):.0%})")
    print(f"  when it gives an answer, it is right {right / max(1, len(clear) - unsure):.0%} of the time")
    vague = [b for a, b in zip(truth, said) if a == UNCLEAR]
    if vague:
        print(f"  vague messages where it rightly said it was not sure: {sum(b is None for b in vague)} of {len(vague)}")
    if title.startswith("Breach"):
        for kind in sorted({a for a, _ in clear}):
            mine = [b for a, b in clear if a == kind]
            print(f"    {kind:22} right {mine.count(kind):2} of {len(mine)}, not sure {mine.count(None)}, wrong {len(mine) - mine.count(kind) - mine.count(None)}")
    wrong = Counter((a, b) for a, b in zip(truth, said) if b is not None and a != b)
    for (a, b), k in wrong.most_common(8):
        print(f"    mistake: {a} taken for {b}, {k} time{'s' if k > 1 else ''}")
    return said


if __name__ == "__main__":
    out = []
    def keep(name, texts, truth, found, said):
        out.extend([name, x, a, b or "not sure", f"{p:.2f}", "yes" if a == b or (a == UNCLEAR and b is None) else "no"]
                   for x, a, (_, p), b in zip(texts, truth, found, said))

    for name, file in (("Breach type, new test messages", "test.csv"), ("Breach type, earlier test (18 Dec)", "test-earlier.csv")):
        texts, truth = read(file)
        found = run(type_examples(), texts)
        keep(name, texts, truth, found, report(name, truth, found, SURE["type"]))

    incidents = read("test.csv")[0]
    files = (("Questions, first test", "questions-test.csv"), ("Questions, second test", "questions-test-2.csv"))
    asked = [(name, *read(file)) for name, file in files]
    found = run(question_examples(), [x for _, texts, _ in asked for x in texts] + incidents)
    seen = 0
    for name, texts, truth in asked:
        part, found = found[:len(texts)], found[len(texts):]
        keep(name, texts, truth, part, report(name, truth, part, SURE["question"]))
        seen += sum(label != REPORT for label, _ in part)
    print(f"\nReport or question? {sum(label == REPORT for label, _ in found)} of {len(incidents)} reports seen as reports, "
          f"{seen} of {sum(len(t) for _, t, _ in asked)} questions seen as questions")

    with open(Path(__file__).parent / "results.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["test", "message", "right answer", "assistant said", "how sure", "correct"])
        w.writerows(out)
