"""Trains the two models and writes them where the app reads them.

    pip install -r ai/report-helper/requirements.txt
    python ai/report-helper/train.py

type-model      what kind of breach a description is about
question-model  whether a message is a report or a question, and which question
"""
import json
from pathlib import Path

from nlp import DATA, clean, export, find_temperature, new_model, question_examples, read, save, softmax, type_examples

APP = Path(__file__).resolve().parents[2] / "lib" / "assistant"


def train(name, examples):
    texts, labels = examples
    temperature, _, _ = find_temperature(texts, labels)
    model = new_model().fit(texts, labels)
    save(APP / f"{name}.json", export(model, temperature))
    print(f"{name}: learned from {len(texts)} examples in {len(set(labels))} groups, temperature {temperature}")
    return model, temperature


if __name__ == "__main__":
    checks = {}
    for name, examples, test in (("type-model", type_examples(), "test.csv"),
                                 ("question-model", question_examples(), "questions-test.csv")):
        model, t = train(name, examples)
        # The app repeats these answers in its own tests, to prove that the browser
        # version gives the same result as this one.
        texts = read(test)[0]
        p = softmax(model.decision_function(texts) / t)
        checks[name] = [{"text": x, "label": str(model.classes_[r.argmax()]), "p": round(float(r.max()), 3)}
                        for x, r in zip(texts, p)]
    save(DATA / "expected.json", checks)
