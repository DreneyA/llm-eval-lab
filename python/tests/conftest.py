import pytest

from resume_eval import Case, load_cases


@pytest.fixture(scope="session")
def cases() -> dict[str, Case]:
    """The approved dev cases by id."""
    return load_cases()
