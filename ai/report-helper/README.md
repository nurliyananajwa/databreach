# AI assistant (beta): how the model is trained and checked

Staff can write a breach report by chatting on **Report a breach**. Two small NLP models do the
understanding. They are trained here, in Python, and saved as plain numbers in `lib/assistant/`.
The app reads those numbers and does the prediction in the person's browser, so there is no AI
company, no AI server and no Python when the app runs.

| Model | Answers | Learns from |
|---|---|---|
| `type-model` | Which of the 7 breach types a description is about, or "unclear" | `data/train.csv` |
| `question-model` | Is this a report or a question, and which of 23 questions | `data/questions-train.csv` + `data/train.csv` |

## Run it again

```bash
pip install -r ai/report-helper/requirements.txt
python ai/report-helper/compare.py     # compares the methods, on training examples only
python ai/report-helper/choose_limit.py  # where "not sure" starts, on training examples only
python ai/report-helper/train.py       # trains both models, writes lib/assistant/*-model.json
python ai/report-helper/evaluate.py    # tests them on messages they never saw, writes results.csv
python ai/report-helper/is_it_honest.py  # when it says "quite sure", is it right that often?
python ai/report-helper/explain.py "laptop kena curi"   # how it reads one message, step by step
python ai/report-helper/old_rules.py   # the first, non-AI helper on the same tests
npm run test:unit                      # the browser version must give the same answers as Python
node scripts/test-assistant-privacy.cjs --build   # what happens to chat text (needs Playwright)
```

The saved output of each run is in `runs/`. Results were made with Python 3.13 and scikit-learn 1.10.

## Steps

1. **Clean**: lower case, one kind of apostrophe.
2. **Split**: whole words, and groups of 3 to 5 letters inside each word (helps with typos and Malay endings).
3. **Weigh (TF-IDF)**: a piece that is rare in the examples counts for more.
4. **Learn (logistic regression)**: which pieces point to which answer.
5. **Set the confidence (temperature)**: so that "80% sure" is right about 8 times in 10.
6. **Say "not sure" below 60%** (`SURE` in `lib/assistant/understand.ts` and `evaluate.py`), "not certain" up to 89%,
   "quite sure" from 90%. The assistant uses these words, not a percentage, because the tests are too small to prove an exact one.

## Data

Everything is fictional. The training, test and question examples were written by Claude (AI);
154 of the training examples come from the app's first helper (made with ChatGPT and extended with Claude,
14 to 17 December). `test-earlier.csv` was written on
18 December for an earlier experiment. Never add a real incident, name, IC number or email.

To add an example: put it in a training file, not a test file, then run train, evaluate and the unit tests.

## Limits

- Real staff may write differently from the test messages. Results on real messages are not known.
- It is weakest at malware (often sounds like hacking) and at "Other".
- It answers in Malay when the message is mostly Malay (`lib/assistant/words.ts`). The Malay wording was written by Claude
  and needs a check by a Malay speaker. The form itself is in English.
- It suggests. The person confirms, checks the form and presses Send report. It decides nothing about the law.
