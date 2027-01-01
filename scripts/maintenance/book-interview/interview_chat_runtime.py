"""Monitor the actual stages of a local editing request."""
import subprocess
import time

from interview_test_worker import write
from interview_quality_review import read

QUEUE_TIMEOUT = 15 * 60
IDLE_LIMITS = {
    "loading": 180,
    "sources": 180,
    "prefill": 180,
    "generating": 90,
    "checking": 60,
}
PHASES = {
    "loading": "編集モデルの読み込み",
    "sources": "原稿と元発言の準備",
    "prefill": "編集モデルへの資料の読み込み",
    "generating": "回答の生成",
    "checking": "回答の確認",
}


def chat_clock():
    # Python 3.9 on macOS uses a process-local origin for time.monotonic().
    return time.clock_gettime(time.CLOCK_MONOTONIC)


class ChatStalled(TimeoutError):
    pass


def snapshot(job, now=None):
    now = chat_clock() if now is None else now
    queued = job["queued"]
    try:
        progress = read(job["progress"], {}) if job.get("progress") else {}
    except FileNotFoundError:
        progress = {}
    data = progress or job.get("initial") or {"phase": "queued", "at": queued, "since": queued, "timing": {}}
    return {**data,
            "elapsed": round(now - queued, 1),
            "sinceActivity": max(0, round(now - data["at"], 1))}


def begin(job, path, phase="loading"):
    now = chat_clock()
    initial = {"phase": phase, "at": now, "since": now,
               "timing": {"queued": round(now - job["queued"], 1)}}
    write(path, initial)
    job.update(progress=path, initial=initial)


def mark(path, phase, **counts):
    now = chat_clock()
    previous = read(path, {})
    timing = previous.get("timing", {})
    old_phase = previous.get("phase")
    since = previous.get("since", now)
    if phase != old_phase:
        if old_phase:
            timing[old_phase] = round(timing.get(old_phase, 0) + now - since, 1)
        since = now
    write(path, {"phase": phase, "at": now, "since": since, "timing": timing, **counts})


def timings(job):
    progress = snapshot(job)
    phase = progress["phase"]
    data = dict(progress.get("timing", {}))
    data[phase] = round(data.get(phase, 0) + chat_clock() - progress["since"], 1)
    return {**data, "elapsed": progress["elapsed"]}


def wait_for_output(process, output, job):
    while True:
        if output.is_file():
            return read(output)
        if process.poll() is not None:
            raise RuntimeError("編集モデルが回答を保存する前に停止しました。")
        state = snapshot(job)
        phase = state["phase"]
        if state["sinceActivity"] >= IDLE_LIMITS[phase]:
            raise ChatStalled(f'{PHASES[phase]}が{IDLE_LIMITS[phase]}秒間進まなかったため中断しました。')
        time.sleep(.25)


def stop_process(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=4)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
