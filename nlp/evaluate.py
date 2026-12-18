"""Run: python -B nlp/evaluate.py (fictional, independent test descriptions)."""
from collections import Counter
from pathlib import Path
import json
import subprocess
import sys
import unittest

from classifier import Classifier, CORPUS, LABELS, MAX_CHARS, load_examples

BASE = Path(__file__).resolve().parent
CASES = json.loads((BASE / "holdout.json").read_text(encoding="utf-8"))
TRAINING = load_examples()
MODEL = Classifier(TRAINING)

def evaluate():
    matrix = Counter()
    for row in CASES:
        predicted = MODEL.classify(row["text"])["type"]
        matrix[(row["expected"], predicted)] += 1
    known = sum(n for (expected, _), n in matrix.items() if expected is not None)
    ambiguous = len(CASES) - known
    correct = sum(n for (expected, predicted), n in matrix.items() if expected is not None and predicted == expected)
    incorrect = sum(n for (expected, predicted), n in matrix.items() if predicted is not None and predicted != expected)
    classified = correct + incorrect
    abstained = len(CASES) - classified
    print(f"Training examples: {len(TRAINING)}; evaluation examples: {len(CASES)}")
    print(f"Correct classifications: {correct}/{known}; incorrect suggestions: {incorrect}")
    print(f"Coverage (all cases): {classified}/{len(CASES)}; abstentions: {abstained}")
    print(f"Precision among suggestions: {correct / max(1, classified):.1%}")
    print(f"Correct abstentions on unclear inputs: {matrix[(None, None)]}/{ambiguous}")
    print("Expected | predicted | count")
    for (expected, predicted), n in sorted(matrix.items(), key=lambda item: str(item[0])):
        print(f"{expected or 'unclear'} | {predicted or 'abstain'} | {n}")
    return matrix

class ClassifierTests(unittest.TestCase):
    def test_classes_and_no_duplicate_holdout(self):
        self.assertEqual(set(MODEL.documents), set(LABELS))
        train_text = {row["text"].strip().casefold() for row in TRAINING}
        self.assertFalse(train_text.intersection(row["text"].strip().casefold() for row in CASES))

    def test_ambiguous_and_unrelated(self):
        for row in CASES:
            if row["expected"] is None:
                with self.subTest(text=row["text"]):
                    self.assertIsNone(MODEL.classify(row["text"])["type"])

    def test_bounds(self):
        with self.assertRaises(ValueError):
            MODEL.classify("x" * (MAX_CHARS + 1))
        with self.assertRaises(ValueError):
            MODEL.classify(None)

    def test_subprocess_json_and_no_echo(self):
        text = "Ransomware encrypted the payroll drive and demanded a ransom."
        process = subprocess.run([sys.executable, "-I", "-B", str(BASE / "classifier.py")],
                                 input=json.dumps({"text": text}), text=True,
                                 capture_output=True, timeout=5)
        self.assertEqual(process.returncode, 0)
        self.assertEqual(json.loads(process.stdout)["type"], "malware")
        self.assertNotIn(text, process.stdout + process.stderr)

    def test_reproducible_and_valid(self):
        for row in CASES:
            result = MODEL.classify(row["text"])
            self.assertIn(result["type"], (*LABELS, None))
            self.assertEqual(result, MODEL.classify(row["text"]))

if __name__ == "__main__":
    evaluate()
    unittest.main(argv=[sys.argv[0]], verbosity=2)
