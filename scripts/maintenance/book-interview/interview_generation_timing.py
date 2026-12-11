"""Monotonic per-stage timings for one local TEST generation."""
import hashlib
import json
import sys
import time

PHASES = {"transcribe", "speaker", "extract", "edit", "coverage"}
current = None


class GenerationTiming:
    def __init__(self, case, clock=time.monotonic):
        self.case = case
        self.path = case / "generation-timing.json"
        self.clock = clock
        options = case / "options.json"
        digest = hashlib.sha256(options.read_bytes()).hexdigest()
        try:
            previous = json.loads(self.path.read_text())
        except (OSError, json.JSONDecodeError):
            previous = {}
        can_resume = previous.get("status") == "paused" and previous.get("optionsHash") == digest
        self.entries = previous.get("phases", {}) if can_resume else {}
        self.identity = {"optionsMtimeNs": options.stat().st_mtime_ns, "optionsHash": digest}
        self.phase = None
        self.started = 0.0
        self.reused = False

    def enter(self, phase):
        if phase not in PHASES or self.phase == phase:
            return
        self.close_phase()
        self.phase = phase
        self.started = self.clock()
        self.reused = False
        self.save("running")

    def close_phase(self):
        if self.phase is None:
            return
        previous = self.entries.get(self.phase, {})
        if self.reused:
            self.entries[self.phase] = previous if "seconds" in previous else {"reused": True}
        else:
            elapsed = max(0, self.clock() - self.started)
            self.entries[self.phase] = {"seconds": round(previous.get("seconds", 0) + elapsed, 1)}

    def finish(self, status):
        self.close_phase()
        stopped = self.phase
        self.phase = None
        self.save(status, stopped if status in {"paused", "failed"} else None)

    def save(self, status, interrupted=None):
        tmp = self.path.with_suffix(".tmp")
        data = {**self.identity, "status": status, "active": self.phase, "interrupted": interrupted, "phases": self.entries}
        try:
            tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
            tmp.replace(self.path)
        except OSError as exc:
            print(f"工程時間を保存できませんでした: {exc}", file=sys.stderr)
