import pytest

from resume_eval import Case, load_cases


@pytest.fixture(scope="session")
def cases() -> dict[str, Case]:
    """The approved dev cases by id."""
    return load_cases()


def pytest_terminal_summary(terminalreporter) -> None:
    """Adds up the cost that the paid tests recorded."""
    reports = [r for group in terminalreporter.stats.values() for r in group if hasattr(r, "user_properties")]
    cost = sum(value for r in reports if r.when == "call" for name, value in r.user_properties if name == "cost_usd")
    if cost:
        terminalreporter.write_line(f"Judge cost: ${cost:.4f}")
