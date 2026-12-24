"""Shows how the breach type model reads one message, step by step.

    python ai/report-helper/explain.py "laptop syarikat kena curi semalam"
"""
import sys

import numpy as np

from nlp import clean, find_temperature, new_model, softmax, type_examples

text = sys.argv[1] if len(sys.argv) > 1 else "laptop syarikat kena curi semalam"
texts, labels = type_examples()
model, t = new_model().fit(texts, labels), find_temperature(texts, labels)[0]
union, lr = model[0], model[1]
words = union.transformer_list[0][1].build_analyzer()(text)
letters = union.transformer_list[1][1].build_analyzer()(text)
x, terms = union.transform([text]).toarray()[0], union.get_feature_names_out()
p = softmax(model.decision_function([text]) / t)[0]
best = int(p.argmax())
print("Message:         ", text)
print("1. Cleaned:      ", clean(text))
print("2. Whole words:  ", ", ".join(words))
print(f"   Letter groups: {len(letters)}, for example", ", ".join(repr(g) for g in letters if "cur" in g or "lap" in g))
print(f"3. {int((x > 0).sum())} of the {len(terms)} pieces the model knows are in this message")
print(f"4. Pieces that count most for {lr.classes_[best]}:")
for i in np.argsort(-x * lr.coef_[best])[:8]:
    print(f"     {terms[i].split('__')[1]!r:12} {x[i] * lr.coef_[best][i]:+.2f}")
print("5. How sure:     ", ", ".join(f"{lr.classes_[i]} {p[i]:.0%}" for i in p.argsort()[::-1][:3]))
