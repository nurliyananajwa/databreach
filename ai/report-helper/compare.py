"""Which method works best? Compares them on the training examples only (5 rounds, twice).

    python ai/report-helper/compare.py

The test messages are not used here, so they stay a fair exam for the chosen model.
"""
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.naive_bayes import ComplementNB, MultinomialNB
from sklearn.pipeline import make_pipeline, make_union

from nlp import clean, type_examples


def words(n=1):
    return TfidfVectorizer(preprocessor=clean, ngram_range=(1, n), sublinear_tf=True)


def letters():
    return TfidfVectorizer(preprocessor=clean, analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)


PIECES = {
    "whole words": lambda: words(),
    "words and word pairs": lambda: words(2),
    "groups of letters": lambda: letters(),
    "words and groups of letters": lambda: make_union(words(), letters()),
}
METHODS = {
    "Naive Bayes": lambda: MultinomialNB(alpha=0.1),
    "Complement Naive Bayes": lambda: ComplementNB(alpha=0.3),
    "Logistic regression, C=1": lambda: LogisticRegression(C=1, class_weight="balanced", max_iter=5000),
    "Logistic regression, C=2": lambda: LogisticRegression(C=2, class_weight="balanced", max_iter=5000),
    "Logistic regression, C=5": lambda: LogisticRegression(C=5, class_weight="balanced", max_iter=5000),
}

if __name__ == "__main__":
    texts, labels = type_examples()
    rows = []
    for p, pieces in PIECES.items():
        for m, method in METHODS.items():
            scores = [cross_val_score(make_pipeline(pieces(), method()), texts, labels, n_jobs=-1,
                                      cv=StratifiedKFold(5, shuffle=True, random_state=seed)).mean() for seed in (0, 1)]
            rows.append((float(np.mean(scores)), p, m))
    print(f"{len(texts)} training examples, {len(set(labels))} groups. Always guessing the biggest group: "
          f"{max(labels.count(x) for x in set(labels)) / len(labels):.1%}")
    for score, p, m in sorted(rows, reverse=True):
        print(f"{score:.1%}  {p} + {m}")
