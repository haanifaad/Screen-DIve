"""Tests for Stage 4: hierarchical subgoals, adaptive turn budget, and Windows benchmark harness."""

from __future__ import annotations

import asyncio

from screendive.tasks import TaskStore
from tests.test_brain import _live


def test_task_store_subgoal_lifecycle_and_summary():
    store = TaskStore()
    t = store.add("Configure app", activate=True)
    sgs = store.add_subgoals(t.id, ["Open settings", "Toggle option", "Save"])
    assert len(sgs) == 3
    assert store.active_subgoal(t.id).title == "Open settings"
    assert store.has_pending_subgoals(t.id)
    assert "subgoal 1 [active]: Open settings" in store.summary()

    store.complete_subgoal(sgs[0].id)
    assert store.active_subgoal(t.id).title == "Toggle option"
    store.complete_subgoal(sgs[1].id)
    store.complete_subgoal(sgs[2].id)
    assert not store.has_pending_subgoals(t.id)


def test_brain_extends_turn_budget_when_subgoals_remain():
    store = TaskStore()
    t = store.add("Multi-step workflow", activate=True)
    store.add_subgoals(t.id, ["Step 1", "Step 2"])

    brain, provider, _, _ = _live(
        ["click 10 10\n", "click 20 20\n", 'done "complete"\n'],
        max_turns=2,
        max_turns_cap=6,
        verify_done=False,
    )
    brain.tasks = store
    result = asyncio.run(brain.run("Multi-step workflow"))
    assert result.status == "done"
    assert result.turns == 3
    assert len(provider.calls) == 3


def test_windows_offline_benchmark_suite_passes(monkeypatch):
    import sys
    from pathlib import Path

    import brain_host

    brain_host.as_brain_host(monkeypatch, "windows")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
    import bench_windows

    report = asyncio.run(bench_windows.run_offline_suite())
    assert report["total"] == 10
    assert report["passed"] == 10
    assert report["safety_passed"] == report["safety_checks"]
