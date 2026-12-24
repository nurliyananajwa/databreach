"""Where "not sure" starts, chosen on the training examples only (each one is scored by a
model that did not learn from it).  Run:  python ai/report-helper/choose_limit.py
"""
import numpy as np

from nlp import find_temperature, question_examples, type_examples

for name, (texts, labels) in (("Breach type", type_examples()), ("Questions", question_examples())):
    t, p, names = find_temperature(texts, labels)
    said, sure = np.array(names)[p.argmax(axis=1)], p.max(axis=1)
    right = said == np.array(labels)
    print(f"{name}: {len(texts)} training examples, temperature {t}")
    for limit in (0.0, 0.4, 0.5, 0.6, 0.7, 0.8):
        ok = sure >= limit
        print(f"  answer only when at least {limit:.0%} sure: answers {ok.mean():.0%}, right {right[ok].mean():.0%} of those")
