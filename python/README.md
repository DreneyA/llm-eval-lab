# The same checks in Python

pytest and DeepEval 4.3.7 on the golden dataset and on the answers that promptfoo recorded. The TypeScript function is not called from here, so both frameworks judge the same text.

```
py -3.13 -m venv python/.venv
python/.venv/Scripts/python.exe -m pip install -r python/requirements.txt

python/.venv/Scripts/python.exe -m pytest python/tests            # free, 188 tests
python/.venv/Scripts/python.exe -m pytest python/tests -m paid -n 4   # 28 judge calls, about $0.10
```

On Linux and macOS the interpreter is `python/.venv/bin/python`. The paid tests read `ANTHROPIC_API_KEY` from `.env` in the folder where they are started, so start them in the root of the repository. The free tests also run in CI, where only `requirements-test.txt` is installed; the paid ones do not.

| File | Purpose |
|---|---|
| `resume_eval.py` | Reads the dataset and a recorded run, checked with pydantic |
| `tests/test_recorded_answers.py` | Names and forbidden strings, plain `assert` |
| `tests/test_summary_judged.py` | Summary judged by G-Eval, only with `-m paid` |
| `judges.py`, `calibrate_judges.py` | DeepEval metrics and their comparison with human labels |

## DeepEval and promptfoo in this project

| | promptfoo 0.128.0 | DeepEval 4.3.7 |
|---|---|---|
| What it is | A runner: config, provider, cases and assertions | A library of metrics used from pytest |
| Calls the function under test | Yes, through a provider | No, the test does it; here it reads a recording |
| Repeats, pass rate threshold, HTML report | Built in | Not used here; pytest fails on any failed test |
| Exact checks | Assertions in the config | Plain `assert`; DeepEval adds nothing |
| Judge with our rules | Own provider, because the built-in one sends a temperature that claude-sonnet-5-6 rejects | G-Eval with evaluation steps. The price had to be given by hand, because the model is not in its list |
| Judge output | JSON schema enforced by the API | JSON parsed from text for this model |
| Text of the resume in the judge prompt | JSON string, our choice | Plain text, set by the G-Eval template |
| Agreement with the 20 human labels, second pass | 20/20 | 20/20 with our rules, 10/20 with the default FaithfulnessMetric |
| Cost of one verdict, measured | $0.0030 | $0.0032 G-Eval, $0.0119 FaithfulnessMetric (three calls) |
| Telemetry | On by default, turned off | On by default, turned off; its pytest plugin starts with every pytest run |

**What the comparison shows.** With the same model and the same rules both frameworks gave the same verdicts: 20 of 20 labelled summaries and 28 of 28 from the last run. The choice between them is about the workflow. promptfoo fits a gate over many cases with a pass rate. DeepEval fits a team that already has pytest and wants ready-made metrics, after checking what they measure. The default FaithfulnessMetric looks for contradictions, and this project needs to find facts that are not in the source. Numbers and details: `results/README.md`.
