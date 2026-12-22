"""Turns estimated tasks into time blocks.

The AI judges (effort, importance, order); this code does the arithmetic, so a
plan never double-books, runs past a deadline or lands outside working hours.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

Band = Literal["morning", "afternoon", "evening", "any"]
Interval = tuple[datetime, datetime]

MAX_BLOCK = timedelta(minutes=90)
MIN_BLOCK = timedelta(minutes=15)
# Shorter sittings are used only to finish a task or to save its deadline.
COMFORTABLE_BLOCK = timedelta(minutes=45)
BREAK = timedelta(minutes=10)
# Focused work per day before the planner prefers another day. Deadlines override it.
COMFORTABLE_DAY = timedelta(hours=5)

_BANDS: dict[str, tuple[int, int]] = {"morning": (0, 12), "afternoon": (12, 17), "evening": (17, 24)}


@dataclass
class Task:
    id: str
    minutes: int
    score: int  # 0-100, how much it matters
    deadline: datetime | None = None
    best_time: Band = "any"
    depends_on: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class Block:
    task_id: str
    start: datetime
    end: datetime
    part: int = 1
    parts: int = 1


@dataclass(frozen=True)
class Shortfall:
    task_id: str
    missing_minutes: int


@dataclass
class Schedule:
    blocks: list[Block]
    at_risk: list[Shortfall]  # won't be finished by the deadline
    later: list[Shortfall]  # no deadline pressure; carries over past these days
    free_minutes: dict[date, int]  # before anything was planned


def _round_up(moment: datetime, minutes: int = 5) -> datetime:
    extra = timedelta(
        minutes=moment.minute % minutes, seconds=moment.second, microseconds=moment.microsecond
    )
    return moment if not extra else moment - extra + timedelta(minutes=minutes)


def _subtract(slots: list[Interval], start: datetime, end: datetime) -> list[Interval]:
    result = []
    for s, e in slots:
        if end <= s or start >= e:
            result.append((s, e))
            continue
        if s < start:
            result.append((s, start))
        if end < e:
            result.append((end, e))
    return result


def _in_order(tasks: list[Task], now: datetime, horizon: datetime) -> list[tuple[Task, datetime]]:
    """Tasks with the date each must be done by, most pressing first.

    A task inherits the deadline of whatever depends on it. Dependency loops
    are ignored rather than trusted: the AI wrote them.
    """
    by_id = {t.id: t for t in tasks}

    def own_due(t: Task) -> datetime:
        if t.deadline is None:
            # important undated work shouldn't always lose to dated trivia
            return min(now + timedelta(days=2), horizon) if t.score >= 70 else horizon
        return max(t.deadline, now)

    due = {t.id: own_due(t) for t in tasks}
    for _ in tasks:  # settles after at most len(tasks) passes
        for t in tasks:
            for dep in t.depends_on:
                if dep in due:
                    due[dep] = min(due[dep], due[t.id])

    ordered: list[tuple[Task, datetime]] = []
    done: set[str] = set()
    waiting = sorted(tasks, key=lambda t: (due[t.id].date(), -t.score, due[t.id]))
    while waiting:
        ready = next(
            (t for t in waiting if all(d in done or d not in by_id or d == t.id for d in t.depends_on)),
            waiting[0],  # a loop: just take the most pressing one
        )
        waiting.remove(ready)
        done.add(ready.id)
        ordered.append((ready, due[ready.id]))
    return ordered


def build_schedule(
    tasks: list[Task],
    busy: list[Interval],
    now: datetime,
    zone: ZoneInfo,
    start_hour: int,
    end_hour: int,
    days: int,
) -> Schedule:
    now = now.astimezone(zone)
    dates = [now.date() + timedelta(days=i) for i in range(days)]

    free: dict[date, list[Interval]] = {}
    for day in dates:
        opens = datetime.combine(day, time(start_hour), zone)
        closes = datetime.combine(day, time(0), zone) + timedelta(hours=end_hour)
        opens = max(opens, _round_up(now))
        slots = [(opens, closes)] if opens < closes else []
        for s, e in busy:
            slots = _subtract(slots, s, e)
        free[day] = slots
    free_minutes = {
        day: int(sum(((e - s) for s, e in slots), timedelta()).total_seconds() // 60)
        for day, slots in free.items()
    }
    horizon = datetime.combine(dates[-1], time(0), zone) + timedelta(days=1)

    planned = dict.fromkeys(dates, timedelta())
    finished: dict[str, datetime] = {}
    blocks: list[Block] = []
    at_risk: list[Shortfall] = []
    later: list[Shortfall] = []

    for task, _ in _in_order(tasks, now, horizon):
        left = timedelta(minutes=max(task.minutes, 0))
        # An overdue task has no useful end limit: do it as soon as possible.
        limit = task.deadline if task.deadline and task.deadline > now else None
        earliest = max((finished[d] for d in task.depends_on if d in finished), default=now)
        mine: list[Interval] = []
        pressing = task.deadline is not None and task.deadline <= horizon

        # First pass keeps days comfortable; the second fills them to save a deadline.
        for cap in (COMFORTABLE_DAY, None):
            if cap is None and not pressing:
                break
            for day in dates:
                while left > timedelta():
                    room = MAX_BLOCK if cap is None else min(MAX_BLOCK, cap - planned[day])
                    smallest = min(MIN_BLOCK if cap is None else COMFORTABLE_BLOCK, left)
                    slot = _pick_slot(
                        free[day], left, smallest, room, earliest, limit, task.best_time
                    )
                    if slot is None:
                        break
                    start, end = slot
                    mine.append(slot)
                    left -= end - start
                    planned[day] += end - start
                    free[day] = _subtract(free[day], start - BREAK, end + BREAK)

        mine.sort()
        blocks += [
            Block(task.id, s, e, i, len(mine)) for i, (s, e) in enumerate(mine, start=1)
        ]
        if mine:
            finished[task.id] = mine[-1][1]
        if left > timedelta():
            missing = Shortfall(task.id, int(left.total_seconds() // 60))
            (at_risk if pressing else later).append(missing)

    blocks.sort(key=lambda b: b.start)
    return Schedule(blocks, at_risk, later, free_minutes)


def _pick_slot(
    slots: list[Interval],
    left: timedelta,
    smallest: timedelta,
    room: timedelta,
    earliest: datetime,
    limit: datetime | None,
    band: Band,
) -> Interval | None:
    """Earliest stretch of the day this task can use, in its preferred part of the day if possible."""
    if room < smallest:
        return None

    def first(low: int, high: int) -> Interval | None:
        for s, e in slots:
            midnight = s.replace(hour=0, minute=0, second=0, microsecond=0)
            start = max(s, earliest, midnight + timedelta(hours=low))
            end = min(e, midnight + timedelta(hours=high), limit or e)
            if end - start < smallest:
                continue
            length = min(end - start, left, room)
            # don't leave a scrap too short to be worth sitting down for
            if timedelta() < left - length < MIN_BLOCK:
                length = max(length - MIN_BLOCK, smallest)
            return start, start + length
        return None

    if band != "any" and (found := first(*_BANDS[band])):
        return found
    # end_hour can be 24, so allow the whole day
    return first(0, 24)
