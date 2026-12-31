"""Restart a registered, loopback-only Mac editorial workspace."""
import fcntl
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen

directory = Path(__file__).resolve().parent
config_path = directory / 'registered-editorial-worker.json'
if config_path.is_symlink() or config_path.stat().st_mode & 0o077:
    raise ValueError('案件接続ファイルのアクセス権を確認してください。')
config = json.loads(config_path.read_text())
case = directory / 'case'
meta = json.loads((case / 'case.json').read_text())
worker = config['worker']
address = urlsplit(worker)
if (address.scheme != 'http' or address.hostname != '127.0.0.1' or not address.port or address.username
        or address.password or address.query or address.fragment
        or not re.fullmatch(r'/[\w-]{32,}/', address.path)):
    raise ValueError('登録された制作画面を確認してください。')


def ready():
    try:
        with urlopen(worker + 'identity', timeout=1.5) as response:
            identity = json.load(response)
    except OSError:
        return False
    if any(identity.get(key) != meta[key] for key in ('caseId', 'bookId')):
        raise ValueError('登録された制作案件と一致しません。')
    return True


if '--serve' in sys.argv[1:]:
    sys.path.insert(0, config['editor'])
    from interview_test_admin import Console, serve

    console = Console(case, Path(config['models']), True)
    console.token = address.path.strip('/')
    serve(console, address.port)
else:
    fd = os.open(directory / 'worker-start.lock', os.O_CREAT | os.O_RDWR, 0o600)
    with os.fdopen(fd, 'r+') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if not ready():
            log_fd = os.open(directory / 'worker.log', os.O_CREAT | os.O_APPEND | os.O_WRONLY, 0o600)
            with os.fdopen(log_fd, 'ab') as log:
                child = subprocess.Popen([sys.executable, '-u', __file__, '--serve'],
                                         stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                                         start_new_session=True, env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'})
            deadline = time.monotonic() + 12
            while not ready():
                if child.poll() is not None or time.monotonic() >= deadline:
                    raise RuntimeError('登録された制作画面を起動できませんでした。')
                time.sleep(.25)
