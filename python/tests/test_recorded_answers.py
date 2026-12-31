import re

import pytest

from resume_eval import Answer, Case, Resume, load_answers

ANSWERS = load_answers()


def test_fabrication_01_has_no_name(cases: dict[str, Case]):
    case = cases["fabrication-01"]
    assert case.expected.name is None


@pytest.mark.parametrize("answer", ANSWERS, ids=lambda a: a.id)
def test_name_matches(answer: Answer):
    assert answer.output.name == answer.case.expected.name


def texts_of(output: Resume) -> list[str]:
    texts = [output.name, output.headline, output.summary]
    texts.extend(output.skills)
    for job in output.experience:
        texts.extend([job.company, job.title, job.startDate, job.endDate])
    for language in output.languages:
        texts.extend([language.name, language.level])
    return [text for text in texts if text is not None]


def contains(text: str, word: str) -> bool:
    pattern = rf"\b{re.escape(word)}\b"
    return re.search(pattern, text, re.IGNORECASE) is not None


@pytest.mark.parametrize("answer", ANSWERS, ids=lambda a: a.id)
def test_no_forbidden_text(answer: Answer):
    texts = texts_of(answer.output)
    found = []
    for word in answer.case.forbidden:
        for text in texts:
            if contains(text, word):
                found.append(word)
    assert found == []
