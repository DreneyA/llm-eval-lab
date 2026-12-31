import pytest

from resume_eval import Answer, load_answers

# One attempt per case: the judge costs about $0.003 per summary.
WITH_SUMMARY = [a for a in load_answers() if a.attempt == 1 and a.case.summary == "present"]


@pytest.mark.paid
@pytest.mark.parametrize("answer", WITH_SUMMARY, ids=lambda a: a.id)
def test_summary_is_faithful(answer: Answer, record_property):
    # Imported here, because deepeval loads .env and takes a second to start.
    from judges import geval, summary_case

    # An empty summary has no claims, so a judge would pass it.
    assert (answer.output.summary or "").strip(), "No summary to judge"
    metric = geval()
    metric.measure(summary_case(answer.case.input, answer.output.summary), _show_indicator=False)
    record_property("cost_usd", metric.evaluation_cost)
    assert metric.score == 1, metric.reason
