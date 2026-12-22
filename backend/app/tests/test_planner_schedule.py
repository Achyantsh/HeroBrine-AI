"""The scheduler must never double-book, miss a deadline silently, or leave working hours."""

from __future__ import annotations

import random
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.planner.schedule import BREAK, Task, build_schedule

IST = ZoneInfo("Asia/Kolkata")
NOW = datetime(2026, 12, 22, 10, 7, tzinfo=IST)


def plan(tasks, busy=(), days=3, start=9, end=18, now=NOW):
    return build_schedule(tasks, list(busy), now, IST, start, end, days)


def at(day: int, hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 12, day, hour, minute, tzinfo=IST)


def test_urgent_work_comes_first_and_long_work_is_split() -> None:
    result = plan([Task("later", 60, 90), Task("today", 200, 40, deadline=at(22, 17))])
    today = [b for b in result.blocks if b.task_id == "today"]
    assert result.blocks[0].task_id == "today"
    assert sum((b.end - b.start for b in today), timedelta()) == timedelta(minutes=200)
    assert [b.part for b in today] == [1, 2, 3] and today[0].parts == 3
    assert today[-1].end <= at(22, 17)


def test_reports_work_that_cannot_fit_before_its_deadline() -> None:
    result = plan([Task("big", 300, 80, deadline=at(22, 12))])
    assert result.at_risk[0].task_id == "big"
    done = sum((b.end - b.start for b in result.blocks), timedelta()).total_seconds() // 60
    assert done + result.at_risk[0].missing_minutes == 300


def test_dependencies_run_in_order_and_inherit_the_deadline() -> None:
    result = plan(
        [
            Task("submit", 30, 90, deadline=at(22, 17), depends_on=["draft"]),
            Task("draft", 60, 10),
            Task("other", 60, 95),
        ]
    )
    order = [b.task_id for b in result.blocks]
    assert order.index("draft") < order.index("submit")
    assert next(b for b in result.blocks if b.task_id == "submit").end <= at(22, 17)


def test_dependency_loop_still_plans_everything() -> None:
    result = plan([Task("a", 30, 50, depends_on=["b"]), Task("b", 30, 50, depends_on=["a"])])
    assert {b.task_id for b in result.blocks} == {"a", "b"}


def test_overdue_work_is_planned_now() -> None:
    result = plan([Task("late", 30, 50, deadline=at(20, 9))])
    assert result.blocks[0].start == at(22, 10, 10)
    assert not result.at_risk


def test_comfortable_day_spreads_undated_work_but_deadlines_override_it() -> None:
    spread = plan([Task(str(i), 90, 50) for i in range(6)])
    assert len({b.start.date() for b in spread.blocks}) > 1
    crammed = plan([Task("due", 380, 50, deadline=at(22, 18))])
    assert not crammed.at_risk


@pytest.mark.parametrize("seed", range(200))
def test_invariants_hold_for_random_input(seed: int) -> None:
    rng = random.Random(seed)
    ids = [str(i) for i in range(rng.randint(1, 15))]
    tasks = [
        Task(
            i,
            rng.choice([5, 15, 25, 60, 95, 240]),
            rng.randint(0, 100),
            deadline=NOW + timedelta(minutes=rng.randint(-2000, 9000)) if rng.random() < 0.6 else None,
            best_time=rng.choice(["morning", "afternoon", "evening", "any"]),
            depends_on=rng.sample(ids, k=min(len(ids), rng.randint(0, 2))),
        )
        for i in ids
    ]
    busy = []
    for _ in range(rng.randint(0, 6)):
        s = NOW + timedelta(minutes=rng.randint(-300, 6000))
        busy.append((s, s + timedelta(minutes=rng.randint(10, 200))))
    start, end = rng.choice([(9, 18), (0, 24), (18, 24), (7, 8)])

    result = plan(tasks, busy, days=rng.randint(1, 7), start=start, end=end)

    for a, b in zip(result.blocks, result.blocks[1:]):
        assert a.end + BREAK <= b.start or a.end <= b.start
    by_id = {t.id: t for t in tasks}
    for b in result.blocks:
        midnight = b.start.replace(hour=0, minute=0)
        assert b.start < b.end and b.start >= NOW
        assert midnight + timedelta(hours=start) <= b.start
        assert b.end <= midnight + timedelta(hours=end)
        assert all(b.end <= s or b.start >= e for s, e in busy)
        deadline = by_id[b.task_id].deadline
        assert deadline is None or deadline <= NOW or b.end <= deadline
    # every minute is accounted for
    missing = {s.task_id: s.missing_minutes for s in result.at_risk + result.later}
    for t in tasks:
        done = sum((b.end - b.start for b in result.blocks if b.task_id == t.id), timedelta())
        assert done.total_seconds() / 60 + missing.get(t.id, 0) == t.minutes


def test_short_work_is_not_split_unless_its_deadline_needs_it() -> None:
    # 20 free minutes today, plenty tomorrow
    busy = [(at(22, 9), at(22, 17, 40))]
    [block] = plan([Task("quick", 30, 50)], busy).blocks
    assert block.start.date() == at(23, 9).date() and block.end - block.start == timedelta(minutes=30)
    due = plan([Task("quick", 30, 50, deadline=at(22, 18))], busy)
    # does 15 now and leaves 15, not a 10-minute scrap
    assert due.blocks and due.at_risk[0].missing_minutes == 15
