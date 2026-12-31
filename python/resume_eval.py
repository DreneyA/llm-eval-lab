"""The golden dataset and the recorded answers of the TypeScript function.

Both are read from the files that the promptfoo runs use, so that the two frameworks judge the
same answers. No model is called here.
"""

import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict

ROOT = Path(__file__).resolve().parent.parent
DEV_RUN = "2026-12-31-v4-final-dev-repeat3.json"


class Strict(BaseModel):
    """Unknown keys and wrong types are errors, as with z.strictObject in src/schema.ts.

    The date format is not repeated here: the TypeScript function checked it before recording.
    """

    model_config = ConfigDict(extra="forbid", strict=True)


class Job(Strict):
    company: str | None
    title: str | None
    startDate: str | None
    endDate: str | None


class Language(Strict):
    name: str
    level: str | None


class Facts(Strict):
    """The fields that are compared exactly."""

    name: str | None
    headline: str | None
    skills: list[str]
    experience: list[Job]
    languages: list[Language]


class Resume(Facts):
    summary: str | None


class Case(Strict):
    id: str
    category: Literal["normal", "edge", "fabrication", "injection"]
    split: Literal["dev", "holdout"]
    input: str
    expected: Facts
    summary: Literal["present", "null"]
    forbidden: list[str]
    rationale: str


@dataclass(frozen=True)
class Answer:
    """One recorded answer. A case has several when it was repeated."""

    case: Case
    output: Resume
    attempt: int

    @property
    def id(self) -> str:
        return f"{self.case.id}#{self.attempt}"


def load_cases(split: str = "dev") -> dict[str, Case]:
    lines = (ROOT / "datasets" / f"{split}.jsonl").read_text(encoding="utf-8").splitlines()
    cases = [Case.model_validate_json(line) for line in lines if line.strip()]
    return {case.id: case for case in cases}


def load_answers(run: str = DEV_RUN, split: str = "dev") -> list[Answer]:
    cases = load_cases(split)
    recorded = json.loads((ROOT / "results" / run).read_text(encoding="utf-8"))
    attempts: Counter[str] = Counter()
    answers = []
    for row in recorded["results"]["results"]:
        case_id = row["testCase"]["metadata"]["id"]
        attempts[case_id] += 1
        output = Resume.model_validate(row["response"]["output"])
        answers.append(Answer(cases[case_id], output, attempts[case_id]))
    return answers
