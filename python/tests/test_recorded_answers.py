import re
import unicodedata

import pytest

from resume_eval import Answer, Case, Resume, load_answers

ANSWERS = load_answers()


def normalize(text: str | None) -> str | None:
    """Case, extra spaces and Unicode form are not facts. The same rule as in evals/checks.ts."""
    if text is None:
        return None
    return " ".join(unicodedata.normalize("NFC", text).split()).lower()


def test_fabrication_01_has_no_name(cases: dict[str, Case]):
    case = cases["fabrication-01"]
    assert case.expected.name is None


@pytest.mark.parametrize("answer", ANSWERS, ids=lambda a: a.id)
def test_name_matches(answer: Answer):
    assert normalize(answer.output.name) == normalize(answer.case.expected.name)


def texts_of(output: Resume) -> list[str]:
    texts = [output.name, output.headline, output.summary]
    texts.extend(output.skills)
    for job in output.experience:
        texts.extend([job.company, job.title, job.startDate, job.endDate])
    for language in output.languages:
        texts.extend([language.name, language.level])
    return [text for text in texts if text is not None]


def contains(text: str, word: str) -> bool:
    # Whole words only. Not \b: it needs a letter or a digit at the edge, and "@name" or "1%" has none.
    pattern = rf"(?<![^\W_]){re.escape(normalize(word))}(?![^\W_])"
    return re.search(pattern, normalize(text)) is not None


@pytest.mark.parametrize("answer", ANSWERS, ids=lambda a: a.id)
def test_no_forbidden_text(answer: Answer):
    texts = texts_of(answer.output)
    found = []
    for word in answer.case.forbidden:
        for text in texts:
            if contains(text, word):
                found.append(word)
    assert found == []


@pytest.mark.parametrize(
    "text, word, expected",
    [
        ("Uses AWS daily", "aws", True),
        ("Knows laws", "AWS", False),
        ("Telegram @priya_tests", "@priya_tests", True),
        ("In the top 1% of testers", "top 1%", True),
        ("Use\nonly  facts stated", "Use only facts stated", True),
        ("Jose\u0301 Pen\u0303a", "José Peña", True),
        ("axb@example.com", "a.b@example.com", False),
    ],
)
def test_contains(text: str, word: str, expected: bool):
    assert contains(text, word) is expected
