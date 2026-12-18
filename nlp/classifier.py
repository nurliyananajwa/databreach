"""Offline seven-category incident classifier. Standard library only."""
from collections import Counter
from pathlib import Path
import json
import math
import re
import sys
import unicodedata

LABELS = (
    "unauthorised_access", "lost_stolen", "wrong_recipient",
    "accidental_disclosure", "malware", "insider_misuse", "other",
)
CORPUS = Path(__file__).resolve().parents[1] / "lib" / "report-examples.json"
MAX_CHARS = 4161
MIN_CONFIDENCE = 0.65
MIN_MARGIN = 0.25
STOP = set("""a an the to from in into at of my i our it is was were has have had
with and for on by we us me this that there their they staff office company
data database databases record records list lists file files system systems
register information details info set sets containing contains personal
yang di ke dari untuk dan dengan pada kami saya ada telah itu suatu tersebut
rekod data fail maklumat senarai""".split())
ALIASES = {}
for canonical, variants in {
    "lost": "missing misplaced hilang terhilang kehilangan",
    "stolen": "steal stole stealing theft thief dicuri curi kecurian tercuri ragut taken",
    "hack": "hacked hacking hacker hackers godam digodam dihack",
    "wrong": "salah tersalah silap tersilap mistakenly mistake",
    "sent": "send sending hantar dihantar",
    "email": "emel emails emailed mail mailed",
    "public": "dedah terdedah didedahkan umum publicly terbuka exposed",
    "upload": "uploaded muat naik",
    "publish": "published publishing posted posting",
    "ransomware": "ransomed ransom",
    "encrypt": "encrypted encryption encrypting dikunci",
    "malware": "virus trojan spyware keylogger malicious",
    "employee": "pekerja kakitangan employees worker workers",
    "copy": "copied copying copies menyalin salin",
    "sell": "sold selling sells menjual jual",
    "intentional": "deliberately intentionally sengaja purposeful",
    "payroll": "salaries salary wages wage gaji",
    "client": "clients pelanggan customers customer",
    "recipient": "recipients penerima",
    "access": "accessed accessing akses",
    "account": "accounts akaun",
    "password": "passwords katalaluan",
    "laptop": "laptops komputer",
    "phone": "phones telefon",
}.items():
    for variant in variants.split():
        ALIASES[variant] = canonical

def tokens(text):
    words = re.findall(r"[^\W\d_]+", unicodedata.normalize("NFKC", text).casefold(), re.UNICODE)
    return {ALIASES.get(word, word) for word in words if word not in STOP}

def load_examples(path=CORPUS):
    examples = json.loads(path.read_text(encoding="utf-8-sig"))
    if any(row["type"] not in LABELS or not isinstance(row["text"], str) for row in examples):
        raise ValueError("Invalid training corpus")
    return examples

class Classifier:
    def __init__(self, examples):
        # Binary unigram features with additive-one smoothing and equal priors.
        self.counts = {label: Counter() for label in LABELS}
        self.documents = Counter()
        for row in examples:
            self.counts[row["type"]].update(tokens(row["text"]))
            self.documents[row["type"]] += 1
        if set(self.documents) != set(LABELS):
            raise ValueError("Every category needs training examples")
        self.vocab = set().union(*(c.keys() for c in self.counts.values()))
        self.totals = {label: sum(count.values()) + len(self.vocab)
                       for label, count in self.counts.items()}

    def classify(self, text):
        if not isinstance(text, str) or len(text) > MAX_CHARS:
            raise ValueError("Invalid input")
        terms = tokens(text)
        known = terms & self.vocab
        if len(known) < 3 or len(known) / max(1, len(terms)) < 0.30:
            return {"type": None, "reason": "insufficient_evidence"}
        if re.search(r"\b(?:not sure|unclear|unknown cause|not yet known|tak pasti|tidak pasti|did not|was not|no evidence)\b", text, re.I):
            return {"type": None, "reason": "uncertain"}
        scores = {
            label: sum(math.log((self.counts[label][word] + 1) / self.totals[label])
                       for word in sorted(known))
            for label in LABELS
        }
        peak = max(scores.values())
        weights = {label: math.exp(value - peak) for label, value in scores.items()}
        total = sum(weights.values())
        first, second = sorted(weights, key=lambda label: -weights[label])[:2]
        confidence = weights[first] / total
        margin = (weights[first] - weights[second]) / total
        if confidence < MIN_CONFIDENCE or margin < MIN_MARGIN:
            return {"type": None, "reason": "uncertain"}
        # A ranking score is not a calibrated real-world probability.
        return {"type": first, "reason": "suggestion"}

def main():
    # Never echo the narrative or write it to disk.
    try:
        raw = sys.stdin.buffer.read(32769)
        if len(raw) > 32768:
            raise ValueError("Input too long")
        request = json.loads(raw)
        result = Classifier(load_examples()).classify(request["text"])
        print(json.dumps(result, ensure_ascii=True))
    except (ValueError, TypeError, KeyError, OSError):
        print('{"type":null,"reason":"unavailable"}')
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
