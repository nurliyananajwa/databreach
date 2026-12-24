"""The NLP model behind the AI assistant. Used by train.py and evaluate.py.

1. Clean the text        lower case, one kind of apostrophe
2. Break it into pieces  whole words, and groups of 3 to 5 letters inside each word, so
                         typos and Malay endings ("dicuri", "kecurian") still match
3. Turn pieces into numbers (TF-IDF): a piece that is rare in the examples counts for more
4. Logistic regression   learns from the examples which pieces point to which answer
5. Temperature           one number that makes "80% sure" mean right about 8 times in 10

Everything runs on this computer. No text is sent to any AI company.
"""
import csv
import json
import unicodedata
import warnings
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import make_pipeline, make_union

warnings.filterwarnings("ignore", category=FutureWarning)  # newer versions rename the C setting
DATA = Path(__file__).parent / "data"
UNCLEAR = "unclear"  # vague or unrelated messages: the assistant must say it is not sure
REPORT = "report"    # the message describes an incident, it is not a question


def clean(text):
    return unicodedata.normalize("NFKC", text).lower().replace("\u2019", "'").replace("\u2018", "'")


def read(name):
    with open(DATA / name, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    return [r["text"] for r in rows], [r["type"] for r in rows]


def type_examples():
    return read("train.csv")


def question_examples():
    """The questions, plus the incident descriptions as one extra group, "report"."""
    texts, labels = read("questions-train.csv")
    incidents = [t for t, kind in zip(*type_examples()) if kind != UNCLEAR]
    return texts + incidents, labels + [REPORT] * len(incidents)


def new_model():
    return make_pipeline(
        make_union(
            TfidfVectorizer(preprocessor=clean, sublinear_tf=True),
            TfidfVectorizer(preprocessor=clean, analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True),
        ),
        LogisticRegression(C=2, class_weight="balanced", max_iter=5000),
    )


def softmax(scores):
    e = np.exp(scores - scores.max(axis=1, keepdims=True))
    return e / e.sum(axis=1, keepdims=True)


def find_temperature(texts, labels):
    """Each example is scored by a model that did not learn from it (5 rounds)."""
    scores = cross_val_predict(new_model(), texts, labels, cv=StratifiedKFold(5, shuffle=True, random_state=1),
                               method="decision_function")
    names = sorted(set(labels))
    truth = np.array([names.index(x) for x in labels])
    options = np.linspace(0.1, 1.5, 141)
    loss = [-np.log(softmax(scores / t)[np.arange(len(truth)), truth] + 1e-12).mean() for t in options]
    t = float(options[int(np.argmin(loss))])
    return round(t, 2), softmax(scores / t), names


def export(model, temperature):
    """The trained model as plain data, so the app can use it in the browser without Python."""
    union, lr = model[0], model[1]
    out = {"labels": [str(c) for c in lr.classes_], "temperature": temperature,
           "bias": [round(float(b), 4) for b in lr.intercept_], "parts": []}
    start = 0
    for kind, (_, v) in zip(("word", "char"), union.transformer_list):
        terms = v.get_feature_names_out()
        w = lr.coef_[:, start:start + len(terms)].T
        start += len(terms)
        out["parts"].append({"kind": kind, "terms": [str(t) for t in terms],
                             "idf": [round(float(x), 3) for x in v.idf_],
                             "weights": [int(round(float(x) * 100)) for x in w.ravel()]})
    return out


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
